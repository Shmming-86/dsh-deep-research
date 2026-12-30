#!/usr/bin/env node
/**
 * javue git-check — read-only Git hygiene check.
 *
 * Verifies the working tree and the current branch against the practices the
 * `git-workflow` skill requires: commit after each verified slice, keep commits
 * and branches small, never commit secrets/generated output, use reviewable
 * commit messages, and stay close to the base branch.
 *
 * Usage:
 *   node scripts/git-check.mjs [--root <repo>] [--base <ref>]
 *       [--format json|markdown|summary] [--conventional]
 *       [--max-uncommitted <n>] [--max-commit-files <n>] [--max-commit-lines <n>]
 *       [--max-branch-commits <n>] [--max-branch-lines <n>] [--help]
 *
 * Exit codes: 0 = check completed (violations may exist); 2 = usage/repo error.
 */

import { existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'

import {
  UsageError,
  clip,
  mdCell,
  parseArgs,
} from './lib/util.mjs'

const SEVERITY_ORDER = { critical: 0, high: 1, medium: 2, low: 3, info: 4 }

const CONVENTIONAL =
  /^(?:feat|fix|docs|style|refactor|perf|test|build|ci|chore|revert)(?:\([a-z0-9._/-]+\))?!?: .+/i
const GENERATED_PATTERNS = [
  /(?:^|\/)node_modules\//,
  /(?:^|\/)target\//,
  /(?:^|\/)build\//,
  /(?:^|\/)dist\//,
  /(?:^|\/)coverage\//,
  /(?:^|\/)\.idea\//,
  /(?:^|\/)\.gradle\//,
  /(?:^|\/)\.DS_Store$/,
  /\.(?:class|log|jar|war|zip|tar|gz|tgz)$/i,
]
const SECRET_FILE_PATTERNS = [
  /(?:^|\/)\.env(?:\.|$)/,
  /(?:^|\/)(?:id_rsa|id_ed25519|id_dsa|id_ecdsa)$/,
  /\.(?:pem|key|p12|pfx|jks|keystore)$/i,
  /(?:^|\/)(?:credentials|secrets?)(?:\.[a-z0-9]+)?$/i,
]
const SECRET_CONTENT = [
  { id: 'aws-access-key', regex: /\bAKIA[0-9A-Z]{16}\b/ },
  { id: 'private-key', regex: /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/ },
  { id: 'github-token', regex: /\bgh[pousr]_[A-Za-z0-9]{36,}\b/ },
  { id: 'slack-token', regex: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/ },
  { id: 'google-api-key', regex: /\bAIza[0-9A-Za-z_-]{35}\b/ },
  { id: 'jwt', regex: /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/ },
  { id: 'assigned-password', regex: /\b(?:password|passwd|secret|token)\s*[:=]\s*["'][^"'\s]{6,}["']/i },
]

function git(root, args, options = {}) {
  const result = spawnSync('git', ['-C', root, ...args], {
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
    ...options,
  })
  return {
    status: result.status ?? 1,
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? '',
  }
}

function gitOrNull(root, args) {
  const result = git(root, args)
  return result.status === 0 ? result.stdout.trim() : null
}

function splitLines(text) {
  return text.split(/\r?\n/).map(line => line.trimEnd()).filter(line => line !== '')
}

function parseNumstat(text) {
  let files = 0
  let added = 0
  let deleted = 0
  for (const line of splitLines(text)) {
    const parts = line.split('\t')
    if (parts.length < 3) continue
    files += 1
    if (parts[0] !== '-') added += Number.parseInt(parts[0], 10) || 0
    if (parts[1] !== '-') deleted += Number.parseInt(parts[1], 10) || 0
  }
  return { files, added, deleted }
}

/** Parse porcelain v1 -z output into records. */
function parseStatus(root) {
  const result = git(root, ['status', '--porcelain=v1', '-z', '--untracked-files=all'])
  if (result.status !== 0) throw new Error(`git status failed: ${result.stderr.trim()}`)
  const records = []
  const tokens = result.stdout.split('\0')
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index]
    if (token.length < 4) continue
    const x = token[0]
    const y = token[1]
    const path = token.slice(3)
    records.push({ x, y, path })
    // Renames/copies include the original path as the next NUL token.
    if (x === 'R' || x === 'C') index += 1
  }
  return records
}

/** Resolve the comparison base: explicit flag, then common trunk names. */
function resolveBase(root, requested) {
  if (requested !== undefined) {
    const verified = gitOrNull(root, ['rev-parse', '--verify', '--quiet', requested])
    if (verified === null) throw new UsageError(`--base "${requested}" is not a valid ref`)
    return requested
  }
  for (const candidate of ['origin/main', 'origin/master', 'main', 'master']) {
    if (gitOrNull(root, ['rev-parse', '--verify', '--quiet', candidate]) !== null) return candidate
  }
  return null
}

/** Parse commits on base..HEAD with per-commit file/line stats. */
function collectCommits(root, base) {
  const result = git(root, [
    'log',
    '--format=@@@%H\x1f%s\x1f%ct',
    '--numstat',
    `${base}..HEAD`,
  ])
  if (result.status !== 0) return []
  const commits = []
  let current = null
  for (const line of result.stdout.split(/\r?\n/)) {
    if (line.startsWith('@@@')) {
      const [sha, subject, timestamp] = line.slice(3).split('\x1f')
      current = { sha, subject, timestamp: Number.parseInt(timestamp, 10), files: 0, added: 0, deleted: 0 }
      commits.push(current)
      continue
    }
    if (current === null || line.trim() === '') continue
    const parts = line.split('\t')
    if (parts.length < 3) continue
    current.files += 1
    if (parts[0] !== '-') current.added += Number.parseInt(parts[0], 10) || 0
    if (parts[1] !== '-') current.deleted += Number.parseInt(parts[1], 10) || 0
  }
  return commits
}

function inProgressOperations(gitDir) {
  const flags = [
    ['merge', 'MERGE_HEAD'],
    ['rebase', 'rebase-merge'],
    ['rebase', 'rebase-apply'],
    ['cherry-pick', 'CHERRY_PICK_HEAD'],
    ['revert', 'REVERT_HEAD'],
    ['bisect', 'BISECT_LOG'],
  ]
  return flags.filter(([, file]) => existsSync(join(gitDir, file))).map(([name]) => name)
}

function readSmallFile(path, maxBytes = 200 * 1024) {
  try {
    const data = readFileSync(path)
    return data.length > maxBytes ? data.subarray(0, maxBytes).toString('utf8') : data.toString('utf8')
  } catch {
    return undefined
  }
}

/** Test fixtures may deliberately contain fake secrets; they are not deployable config. */
function isFixturePath(path) {
  return /(?:^|\/)(?:test|tests|fixtures|__fixtures__|examples?)\//i.test(path) || /\.(?:example|sample|demo|fixture)$/i.test(path)
}

function makeFinding(id, severity, title, detail, fix) {
  return { id, severity, title, detail, fix }
}

/**
 * Run the git check.
 * @param {string} root - repository root.
 * @param {object} limits - thresholds and flags.
 */
export function checkGit(root, limits) {
  const inside = git(root, ['rev-parse', '--is-inside-work-tree'])
  if (inside.status !== 0 || inside.stdout.trim() !== 'true') {
    throw new UsageError(`not a git work tree: ${root}`)
  }
  const gitDir = resolve(root, git(root, ['rev-parse', '--git-dir']).stdout.trim())
  const branch = git(root, ['branch', '--show-current']).stdout.trim() || '(detached HEAD)'
  const base = resolveBase(root, limits.base)
  const mergeBase = base === null ? null : gitOrNull(root, ['merge-base', base, 'HEAD'])
  const status = parseStatus(root)
  const findings = []

  const staged = status.filter(record => record.x !== ' ' && record.x !== '?')
  const unstaged = status.filter(record => record.y !== ' ' && record.x !== '?')
  const untracked = status.filter(record => record.x === '?')
  const conflicts = status.filter(record => ['U', 'A', 'D'].includes(record.x) && ['U', 'A', 'D'].includes(record.y))
  const changedPaths = [...new Set(status.map(record => record.path))]

  // Working tree diff size (tracked + untracked estimate).
  const unstagedStat = parseNumstat(git(root, ['diff', '--numstat']).stdout)
  const stagedStat = parseNumstat(git(root, ['diff', '--cached', '--numstat']).stdout)
  let untrackedLines = 0
  for (const record of untracked.slice(0, 500)) {
    const text = readSmallFile(join(root, record.path), 256 * 1024)
    if (text !== undefined) untrackedLines += text.split('\n').length
  }
  const workingLines = unstagedStat.added + unstagedStat.deleted + stagedStat.added + stagedStat.deleted + untrackedLines
  const workingFiles = changedPaths.length

  if (conflicts.length > 0) {
    findings.push(
      makeFinding(
        'GIT-WIP-002',
        'critical',
        'Unresolved merge conflicts',
        `${conflicts.length} conflicted path(s): ${conflicts.slice(0, 5).map(record => record.path).join(', ')}`,
        'Resolve conflicts, run the verification commands, then commit the resolution.',
      ),
    )
  }

  if (workingFiles > limits.maxUncommitted || workingLines > limits.maxUncommittedLines) {
    findings.push(
      makeFinding(
        'GIT-WIP-001',
        'high',
        'Too much uncommitted work',
        `${workingFiles} changed file(s), ~${workingLines} line(s) not committed (limits: ${limits.maxUncommitted} files / ${limits.maxUncommittedLines} lines)`,
        'Commit the verified slice now. Split the rest into the next logical commits; do not accumulate a full feature in the working tree.',
      ),
    )
  } else if (workingFiles > 0) {
    findings.push(
      makeFinding(
        'GIT-WIP-003',
        'info',
        'Working tree has uncommitted changes',
        `${workingFiles} file(s), ~${workingLines} line(s); this is fine only while the slice is still being verified.`,
        'Run the build/test gate, then commit with a Conventional Commit message.',
      ),
    )
  }

  const operations = inProgressOperations(gitDir)
  if (operations.length > 0) {
    findings.push(
      makeFinding(
        'GIT-WIP-004',
        'high',
        'Git operation in progress',
        `Detected: ${[...new Set(operations)].join(', ')}.`,
        'Finish or abort the operation before starting another change set.',
      ),
    )
  }

  // Secret-like files staged or untracked.
  const sensitive = changedPaths.filter(
    path => !isFixturePath(path) && SECRET_FILE_PATTERNS.some(pattern => pattern.test(path)),
  )
  if (sensitive.length > 0) {
    findings.push(
      makeFinding(
        'GIT-SEC-001',
        'critical',
        'Secret-like file is staged/untracked',
        sensitive.slice(0, 8).join(', '),
        'Remove it from the index, add it to .gitignore, rotate any exposed value, and re-check the diff.',
      ),
    )
  }

  // Secret content in the staged diff and suspicious untracked files. The diff is
  // read per file so test fixtures containing fake keys do not raise a finding.
  const stagedPaths = git(root, ['diff', '--cached', '--name-only', '-z']).stdout.split('\0').filter(Boolean)
  const contentTargets = [
    ...stagedPaths
      .filter(path => !isFixturePath(path))
      .slice(0, 200)
      .map(path => ({ path, text: git(root, ['diff', '--cached', '-U0', '--', path]).stdout })),
    ...untracked
      .filter(record => !isFixturePath(record.path) && SECRET_FILE_PATTERNS.some(pattern => pattern.test(record.path)))
      .slice(0, 10)
      .map(record => ({ path: record.path, text: readSmallFile(join(root, record.path)) ?? '' })),
  ]
  for (const target of contentTargets) {
    const hit = SECRET_CONTENT.find(entry => entry.regex.test(target.text))
    if (hit === undefined) continue
    findings.push(
      makeFinding(
        'GIT-SEC-002',
        'critical',
        'Secret-like content detected before commit',
        `Pattern "${hit.id}" matched in ${target.path}.`,
        'Do not commit. Remove/rotate the secret, use env/secret manager, and enable push protection/secret scanning.',
      ),
    )
    break
  }

  // Generated output staged or untracked.
  const generated = changedPaths.filter(path => GENERATED_PATTERNS.some(pattern => pattern.test(path)))
  if (generated.length > 0) {
    findings.push(
      makeFinding(
        'GIT-GEN-001',
        'high',
        'Generated/build output in the change set',
        generated.slice(0, 8).join(', '),
        'Add the path to .gitignore, remove it from the index (git rm --cached), and commit source plus lockfiles only.',
      ),
    )
  }

  if (!existsSync(join(root, '.gitignore'))) {
    findings.push(
      makeFinding(
        'GIT-HYG-001',
        'medium',
        'No .gitignore',
        'The repository root has no .gitignore.',
        'Add build output, IDE files, local env files, and logs before the next commit.',
      ),
    )
  }

  // Branch relationship.
  let ahead = 0
  let behind = 0
  let branchDiff = { files: 0, added: 0, deleted: 0 }
  if (base !== null) {
    ahead = Number.parseInt(gitOrNull(root, ['rev-list', '--count', `${base}..HEAD`]) ?? '0', 10) || 0
    behind = Number.parseInt(gitOrNull(root, ['rev-list', '--count', `HEAD..${base}`]) ?? '0', 10) || 0
    if (mergeBase !== null) branchDiff = parseNumstat(git(root, ['diff', '--numstat', `${mergeBase}..HEAD`]).stdout)
    if (behind > 0) {
      findings.push(
        makeFinding(
          'GIT-SYNC-001',
          'medium',
          'Branch is behind the base',
          `${behind} commit(s) behind ${base}; merge/rebase before opening or updating the PR.`,
          `git fetch origin && git rebase ${base} (or merge ${base}), resolve conflicts, re-run verification.`,
        ),
      )
    }
    if (ahead > limits.maxBranchCommits || branchDiff.added + branchDiff.deleted > limits.maxBranchLines) {
      findings.push(
        makeFinding(
          'GIT-SIZE-002',
          'high',
          'Branch is too large for one review',
          `${ahead} commit(s), ${branchDiff.files} file(s), ~${branchDiff.added + branchDiff.deleted} changed line(s) vs ${base} (limits: ${limits.maxBranchCommits} commits / ${limits.maxBranchLines} lines)`,
          'Split the work into stacked/smaller PRs or commit boundaries; land the independent slices first.',
        ),
      )
    }
  }

  // Per-commit size and message checks.
  const commits = base === null ? [] : collectCommits(root, base)
  for (const commit of commits) {
    if (commit.files > limits.maxCommitFiles || commit.added + commit.deleted > limits.maxCommitLines) {
      findings.push(
        makeFinding(
          'GIT-SIZE-001',
          'high',
          `Commit ${commit.sha.slice(0, 8)} is too large`,
          `"${clip(commit.subject, 90)}" changes ${commit.files} file(s), ~${commit.added + commit.deleted} lines (limits: ${limits.maxCommitFiles} files / ${limits.maxCommitLines} lines)`,
          'Split it into atomic commits: refactor-only, tests, then behaviour. Use `git reset --soft HEAD~1` and stage selectively.',
        ),
      )
    }
    if (limits.conventional) {
      if (!CONVENTIONAL.test(commit.subject)) {
        findings.push(
          makeFinding(
            'GIT-MSG-001',
            'medium',
            `Commit ${commit.sha.slice(0, 8)} does not follow Conventional Commits`,
            `"${clip(commit.subject, 90)}"`,
            'Use `<type>(<scope>): <description>` (feat/fix/refactor/test/docs/chore/…); see the git-workflow skill.',
          ),
        )
      }
      if (commit.subject.length > 72) {
        findings.push(
          makeFinding(
            'GIT-MSG-002',
            'low',
            `Commit ${commit.sha.slice(0, 8)} subject is too long`,
            `${commit.subject.length} characters (hard limit 72, target 50).`,
            'Shorten the subject and move explanation into the body.',
          ),
        )
      }
      if (/\.$/.test(commit.subject)) {
        findings.push(
          makeFinding(
            'GIT-MSG-003',
            'low',
            `Commit ${commit.sha.slice(0, 8)} subject ends with a period`,
            clip(commit.subject, 90),
            'Remove the trailing period.',
          ),
        )
      }
    }
  }

  if (branch === 'main' || branch === 'master' || branch === 'trunk') {
    if (workingFiles > 0) {
      findings.push(
        makeFinding(
          'GIT-BRANCH-001',
          'medium',
          'Work in progress directly on the trunk',
          `Current branch is "${branch}" with ${workingFiles} uncommitted file(s).`,
          'Create a short-lived feature branch (`git switch -c feat/<ticket>-<slug>`), commit there, and open a PR.',
        ),
      )
    }
  }

  findings.sort(
    (left, right) =>
      (SEVERITY_ORDER[left.severity] ?? 9) - (SEVERITY_ORDER[right.severity] ?? 9) ||
      left.id.localeCompare(right.id),
  )
  const bySeverity = Object.fromEntries(['critical', 'high', 'medium', 'low', 'info'].map(level => [level, 0]))
  for (const finding of findings) bySeverity[finding.severity] += 1

  return {
    tool: 'javue-git-check',
    schemaVersion: '1',
    generatedAt: new Date().toISOString(),
    root,
    ok: findings.every(finding => finding.severity !== 'critical' && finding.severity !== 'high'),
    branch,
    base,
    mergeBase,
    ahead,
    behind,
    workingTree: {
      files: workingFiles,
      lines: workingLines,
      staged: staged.length,
      unstaged: unstaged.length,
      untracked: untracked.length,
      conflicts: conflicts.length,
      paths: changedPaths.slice(0, 50),
    },
    branchDiff,
    commitCount: commits.length,
    limits,
    findings,
    summary: {
      findings: findings.length,
      bySeverity,
      conventionalChecked: limits.conventional,
    },
  }
}

export function renderMarkdown(report) {
  const lines = []
  lines.push(`# Git check — ${report.branch}`)
  lines.push('')
  lines.push(`- Repository: \`${report.root}\``)
  lines.push(`- Base: ${report.base ?? '(no trunk ref found)'} · ahead ${report.ahead} / behind ${report.behind}`)
  lines.push(
    `- Working tree: ${report.workingTree.files} file(s), ~${report.workingTree.lines} line(s) (staged ${report.workingTree.staged}, unstaged ${report.workingTree.unstaged}, untracked ${report.workingTree.untracked})`,
  )
  lines.push(`- Commits on branch: ${report.commitCount}; branch diff: ${report.branchDiff.files} file(s), ~${report.branchDiff.added + report.branchDiff.deleted} line(s)`)
  lines.push(`- Result: ${report.ok ? '**no blocking git issues**' : '**blocking git issues**'}`)
  lines.push('')
  if (report.findings.length === 0) {
    lines.push('No git hygiene findings. Commit the verified slice and keep the branch short-lived.')
    lines.push('')
    return lines.join('\n')
  }
  lines.push('| Severity | Id | Finding | Detail | Fix |')
  lines.push('|---|---|---|---|---|')
  for (const finding of report.findings) {
    lines.push(
      `| ${finding.severity} | ${finding.id} | ${mdCell(finding.title)} | ${mdCell(finding.detail)} | ${mdCell(finding.fix)} |`,
    )
  }
  lines.push('')
  lines.push('Run the verification gate before committing: build + tests + lint must pass.')
  lines.push('')
  return lines.join('\n')
}

const HELP = `javue git-check — read-only Git hygiene check

Usage:
  node scripts/git-check.mjs [options]

Options:
  --root <dir>              Repository root (default: current directory)
  --base <ref>              Trunk ref to compare against (default: origin/main, origin/master, main, master)
  --format <format>         json (default), markdown, or summary
  --conventional            Validate commit subjects against Conventional Commits
  --max-uncommitted <n>     Max changed files in the working tree (default: 20)
  --max-uncommitted-lines <n>  Max changed lines in the working tree (default: 800)
  --max-commit-files <n>    Max files in one commit (default: 30)
  --max-commit-lines <n>    Max changed lines in one commit (default: 800)
  --max-branch-commits <n>  Max commits on one branch before review (default: 15)
  --max-branch-lines <n>    Max changed lines on one branch before review (default: 1500)
  --help                    Show this help

Checks: uncommitted size, merge conflicts, in-progress operations, secret-like
files/content, generated output, missing .gitignore, branch size/divergence,
per-commit size, optional Conventional Commits, work directly on trunk.

Exit codes: 0 = check completed; 2 = usage error or not a git work tree.
`

function main(argv) {
  const { values } = parseArgs(argv, {
    flags: {
      root: 'string',
      base: 'string',
      format: 'string',
      conventional: 'boolean',
      'max-uncommitted': 'string',
      'max-uncommitted-lines': 'string',
      'max-commit-files': 'string',
      'max-commit-lines': 'string',
      'max-branch-commits': 'string',
      'max-branch-lines': 'string',
    },
    defaults: {
      root: '.',
      format: 'json',
      conventional: false,
      'max-uncommitted': '20',
      'max-uncommitted-lines': '800',
      'max-commit-files': '30',
      'max-commit-lines': '800',
      'max-branch-commits': '15',
      'max-branch-lines': '1500',
    },
  })
  if (values.help === true) {
    process.stdout.write(HELP)
    return 0
  }
  if (!['json', 'markdown', 'summary'].includes(values.format)) {
    throw new UsageError(`--format must be json, markdown, or summary, got "${values.format}"`)
  }
  const readInt = (key, fallback) => {
    const value = Number.parseInt(values[key], 10)
    if (!Number.isInteger(value) || value < 0) throw new UsageError(`--${key} must be a non-negative integer`)
    return value
  }
  const limits = {
    base: values.base,
    conventional: values.conventional === true,
    maxUncommitted: readInt('max-uncommitted', 20),
    maxUncommittedLines: readInt('max-uncommitted-lines', 800),
    maxCommitFiles: readInt('max-commit-files', 30),
    maxCommitLines: readInt('max-commit-lines', 800),
    maxBranchCommits: readInt('max-branch-commits', 15),
    maxBranchLines: readInt('max-branch-lines', 1500),
  }
  const root = resolve(values.root)
  const report = checkGit(root, limits)
  if (values.format === 'markdown') process.stdout.write(`${renderMarkdown(report)}\n`)
  else if (values.format === 'summary') {
    process.stdout.write(`${JSON.stringify({ ok: report.ok, branch: report.branch, base: report.base, summary: report.summary, findings: report.findings.map(finding => ({ id: finding.id, severity: finding.severity, title: finding.title })) }, null, 2)}\n`)
  } else process.stdout.write(`${JSON.stringify(report, null, 2)}\n`)
  return 0
}

try {
  process.exitCode = main(process.argv.slice(2))
} catch (error) {
  if (error instanceof UsageError) {
    process.stderr.write(`javue-git-check: ${error.message}\n\n`)
    process.stderr.write(HELP)
  } else {
    process.stderr.write(`javue-git-check: unexpected failure: ${error?.stack ?? error}\n`)
  }
  process.exitCode = 2
}
