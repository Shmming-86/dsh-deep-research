import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const SCRIPT = join(ROOT, 'scripts', 'git-check.mjs')

function git(cwd, args) {
  const result = spawnSync('git', ['-C', cwd, ...args], {
    encoding: 'utf8',
    env: { ...process.env, GIT_AUTHOR_NAME: 'Test', GIT_AUTHOR_EMAIL: 'test@example.com', GIT_COMMITTER_NAME: 'Test', GIT_COMMITTER_EMAIL: 'test@example.com' },
  })
  assert.equal(result.status, 0, `git ${args.join(' ')} failed: ${result.stderr}`)
  return result.stdout.trim()
}

function check(cwd, args = []) {
  const result = spawnSync(process.execPath, [SCRIPT, '--root', cwd, '--format', 'json', ...args], {
    encoding: 'utf8',
    maxBuffer: 20 * 1024 * 1024,
  })
  return { status: result.status, stderr: result.stderr, value: result.stdout ? JSON.parse(result.stdout) : undefined }
}

function makeRepo() {
  const dir = mkdtempSync(join(tmpdir(), 'javue-git-'))
  git(dir, ['init', '-b', 'main'])
  git(dir, ['config', 'user.name', 'Test'])
  git(dir, ['config', 'user.email', 'test@example.com'])
  writeFileSync(join(dir, '.gitignore'), 'target/\nnode_modules/\n.env*\n')
  writeFileSync(join(dir, 'README.md'), '# demo\n')
  git(dir, ['add', '.gitignore', 'README.md'])
  git(dir, ['commit', '-m', 'chore: initialize repository'])
  return dir
}

function withRepo(fn) {
  const dir = makeRepo()
  try {
    return fn(dir)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

test('passes a clean feature branch with a Conventional Commit', () => {
  withRepo(dir => {
    git(dir, ['switch', '-c', 'feat/core'])
    writeFileSync(join(dir, 'feature.txt'), 'hello\n')
    git(dir, ['add', 'feature.txt'])
    git(dir, ['commit', '-m', 'feat(core): add feature file'])
    const { status, value } = check(dir, ['--base', 'main', '--conventional'])
    assert.equal(status, 0)
    assert.equal(value.tool, 'javue-git-check')
    assert.equal(value.branch, 'feat/core')
    assert.equal(value.ahead, 1)
    assert.equal(value.workingTree.files, 0)
    assert.equal(value.ok, true, JSON.stringify(value.findings))
  })
})

test('flags too much uncommitted work', () => {
  withRepo(dir => {
    git(dir, ['switch', '-c', 'feat/big-wip'])
    for (let index = 0; index < 25; index += 1) writeFileSync(join(dir, `file-${index}.txt`), 'x\n')
    const { value } = check(dir, ['--base', 'main'])
    assert.equal(value.ok, false)
    assert.ok(value.findings.some(finding => finding.id === 'GIT-WIP-001'))
  })
})

test('flags an oversized commit', () => {
  withRepo(dir => {
    git(dir, ['switch', '-c', 'feat/giant'])
    for (let index = 0; index < 35; index += 1) {
      writeFileSync(join(dir, `file-${index}.txt`), 'x\n')
      git(dir, ['add', `file-${index}.txt`])
    }
    git(dir, ['commit', '-m', 'feat(core): add many files'])
    const { value } = check(dir, ['--base', 'main'])
    assert.ok(value.findings.some(finding => finding.id === 'GIT-SIZE-001'))
  })
})

test('flags secret-like files and content before commit', () => {
  withRepo(dir => {
    git(dir, ['switch', '-c', 'feat/secret'])
    writeFileSync(join(dir, '.env'), 'AWS_ACCESS_KEY_ID=AKIAIOSFODNN7EXAMPLE\n')
    git(dir, ['add', '-f', '.env'])
    const { value } = check(dir, ['--base', 'main'])
    assert.equal(value.ok, false)
    const ids = value.findings.map(finding => finding.id)
    assert.ok(ids.includes('GIT-SEC-001'), `expected GIT-SEC-001 in ${ids}`)
    assert.ok(ids.includes('GIT-SEC-002'), `expected GIT-SEC-002 in ${ids}`)
  })
})

test('does not flag fake secrets inside test fixtures', () => {
  withRepo(dir => {
    git(dir, ['switch', '-c', 'feat/fixture'])
    mkdirSync(join(dir, 'test', 'fixtures', 'demo'), { recursive: true })
    writeFileSync(join(dir, 'test', 'fixtures', 'demo', '.env'), 'AWS_ACCESS_KEY_ID=AKIAIOSFODNN7EXAMPLE\n')
    git(dir, ['add', '-f', 'test/fixtures/demo/.env'])
    const { value } = check(dir, ['--base', 'main'])
    const ids = value.findings.map(finding => finding.id)
    assert.equal(ids.includes('GIT-SEC-001'), false, `unexpected GIT-SEC-001: ${ids}`)
    assert.equal(ids.includes('GIT-SEC-002'), false, `unexpected GIT-SEC-002: ${ids}`)
  })
})

test('flags generated output in the change set', () => {
  withRepo(dir => {
    git(dir, ['switch', '-c', 'feat/generated'])
    mkdirSync(join(dir, 'target'), { recursive: true })
    writeFileSync(join(dir, 'target', 'App.class'), 'binary-ish\n')
    git(dir, ['add', '-f', 'target/App.class'])
    const { value } = check(dir, ['--base', 'main'])
    assert.ok(value.findings.some(finding => finding.id === 'GIT-GEN-001'))
  })
})

test('validates Conventional Commits only when asked', () => {
  withRepo(dir => {
    git(dir, ['switch', '-c', 'feat/message'])
    writeFileSync(join(dir, 'x.txt'), 'x\n')
    git(dir, ['add', 'x.txt'])
    git(dir, ['commit', '-m', 'add a thing'])
    const plain = check(dir, ['--base', 'main']).value
    assert.equal(plain.findings.some(finding => finding.id === 'GIT-MSG-001'), false)
    const conventional = check(dir, ['--base', 'main', '--conventional']).value
    assert.ok(conventional.findings.some(finding => finding.id === 'GIT-MSG-001'))
    assert.equal(conventional.summary.conventionalChecked, true)
  })
})

test('detects a merge conflict marker state without crashing', () => {
  withRepo(dir => {
    git(dir, ['switch', '-c', 'feat/conflict'])
    writeFileSync(join(dir, 'README.md'), '# changed\n')
    git(dir, ['add', 'README.md'])
    git(dir, ['commit', '-m', 'docs: change readme'])
    // Create a fake in-progress merge marker: the check must report it read-only.
    writeFileSync(join(dir, '.git', 'MERGE_HEAD'), 'deadbeef\n')
    const { status, value } = check(dir, ['--base', 'main'])
    assert.equal(status, 0)
    assert.ok(value.findings.some(finding => finding.id === 'GIT-WIP-004'))
  })
})

test('rejects a directory that is not a git repository', () => {
  const dir = mkdtempSync(join(tmpdir(), 'javue-nogit-'))
  try {
    writeFileSync(join(dir, 'a.txt'), 'a\n')
    const result = spawnSync(process.execPath, [SCRIPT, '--root', dir, '--format', 'json'], { encoding: 'utf8' })
    assert.equal(result.status, 2)
    assert.match(result.stderr, /not a git work tree/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('prints markdown and summary reports', () => {
  withRepo(dir => {
    git(dir, ['switch', '-c', 'feat/report'])
    writeFileSync(join(dir, 'a.txt'), 'a\n')
    git(dir, ['add', 'a.txt'])
    git(dir, ['commit', '-m', 'feat(report): add report file'])
    const markdown = spawnSync(process.execPath, [SCRIPT, '--root', dir, '--base', 'main', '--format', 'markdown'], {
      encoding: 'utf8',
    })
    assert.equal(markdown.status, 0)
    assert.match(markdown.stdout, /# Git check/)
    assert.match(markdown.stdout, /Result:/)
    const summary = spawnSync(process.execPath, [SCRIPT, '--root', dir, '--base', 'main', '--format', 'summary'], {
      encoding: 'utf8',
    })
    assert.equal(summary.status, 0)
    assert.equal(JSON.parse(summary.stdout).ok, true)
  })
})
