#!/usr/bin/env node
/**
 * javue stack detector.
 *
 * Reports the Java/Spring Boot and Vue stack of a repository, its module
 * layout, DDD maturity, and the risks that matter before any refactor. Read
 * only: it never writes to the scanned repository.
 *
 * Usage:
 *   node scripts/stack-detect.mjs [--root <dir>] [--format json|markdown]
 *                                 [--max-files <n>] [--help]
 *
 * Exit codes: 0 = a Java or Vue project was detected; 2 = usage error or no
 * project detected (the JSON still reports `project.kind: "unknown"`).
 */

import { statSync } from 'node:fs'
import { resolve } from 'node:path'

import { detectStack, renderStackMarkdown } from './lib/detect.mjs'
import { UsageError, parseArgs, walkFiles } from './lib/util.mjs'

const HELP = `javue-stack — detect the Java/Vue stack of a repository (read-only)

Usage:
  node scripts/stack-detect.mjs [options]

Options:
  --root <dir>         Repository root to scan (default: current directory)
  --format <format>    json (default) or markdown
  --max-files <n>      Safety cap on scanned files (default: 30000)
  --help               Show this help

Output:
  JSON: the stack profile described in docs/CONTRACTS.md (schemaVersion 1).
  Markdown: a human-readable brief with backend, frontend, DDD, and risks.

Exit codes:
  0  Java and/or Vue project detected
  2  usage error, unreadable root, or no project detected
`

function main(argv) {
  const { values } = parseArgs(argv, {
    flags: { root: 'string', format: 'string', 'max-files': 'string' },
    defaults: { root: '.', format: 'json', 'max-files': '30000' },
  })
  if (values.help === true) {
    process.stdout.write(HELP)
    return 0
  }
  if (values.format !== 'json' && values.format !== 'markdown') {
    throw new UsageError(`--format must be "json" or "markdown", got "${values.format}"`)
  }
  const maxFiles = Number.parseInt(values['max-files'], 10)
  if (!Number.isInteger(maxFiles) || maxFiles <= 0) throw new UsageError('--max-files must be a positive integer')
  const root = resolve(values.root)
  let stat
  try {
    stat = statSync(root)
  } catch {
    throw new UsageError(`root is not readable: ${root}`)
  }
  if (!stat.isDirectory()) throw new UsageError(`root is not a directory: ${root}`)

  const walk = walkFiles(root, { maxFiles })
  const profile = detectStack(root, walk.files, { skipped: walk.skipped, truncated: walk.truncated })
  if (values.format === 'markdown') {
    process.stdout.write(`${renderStackMarkdown(profile)}\n`)
  } else {
    process.stdout.write(`${JSON.stringify(profile, null, 2)}\n`)
  }
  return profile.project.kind === 'unknown' ? 2 : 0
}

try {
  process.exitCode = main(process.argv.slice(2))
} catch (error) {
  if (error instanceof UsageError) {
    process.stderr.write(`javue-stack: ${error.message}\n\n`)
    process.stderr.write(HELP)
    process.exitCode = 2
  } else {
    process.stderr.write(`javue-stack: unexpected failure: ${error?.stack ?? error}\n`)
    process.exitCode = 2
  }
}
