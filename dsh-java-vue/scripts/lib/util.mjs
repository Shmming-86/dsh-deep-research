/**
 * Shared, dependency-free helpers for the bundled scanners.
 *
 * Both `stack-detect.mjs` and `audit-scan.mjs` are read-only CLIs: they walk a
 * repository, never write to it, and emit either JSON or Markdown on stdout.
 * Nothing here may import a package that is not part of Node's standard library.
 */

import { readdirSync, readFileSync, statSync } from 'node:fs'
import { basename, extname, join, relative, sep } from 'node:path'

/** Directories that never contain first-party source of interest. */
export const DEFAULT_IGNORED_DIRS = new Set([
  '.git',
  '.hg',
  '.svn',
  '.idea',
  '.vscode',
  'node_modules',
  'target',
  'build',
  'dist',
  'out',
  'coverage',
  '.gradle',
  '.mvn',
  'vendor',
  '.next',
  '.nuxt',
  '.output',
  '.cache',
  '.pnpm-store',
  '.venv',
  'venv',
  '__pycache__',
])

/** Suffixes treated as text source files. */
export const CODE_EXTENSIONS = new Set([
  '.java',
  '.kt',
  '.kts',
  '.groovy',
  '.vue',
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.json',
  '.xml',
  '.yml',
  '.yaml',
  '.properties',
  '.md',
  '.html',
  '.css',
  '.scss',
])

/** Convert an absolute path to a workspace-relative POSIX path. */
export function toRel(root, abs) {
  const value = relative(root, abs)
  return value === '' ? '.' : value.split(sep).join('/')
}

/**
 * Walk a directory tree without following symlinks.
 *
 * @param {string} root - absolute directory to scan.
 * @param {{ maxFiles?: number, maxFileBytes?: number, ignoredDirs?: Set<string> }} [options]
 * @returns {{ root: string, files: Array<{ rel: string, abs: string, ext: string, size: number, base: string }>, skipped: { symlinks: number, tooLarge: number, unreadable: number }, truncated: boolean }}
 */
export function walkFiles(root, options = {}) {
  const maxFiles = options.maxFiles ?? 30000
  const maxFileBytes = options.maxFileBytes ?? 1_500_000
  const ignoredDirs = options.ignoredDirs ?? DEFAULT_IGNORED_DIRS
  const files = []
  const skipped = { symlinks: 0, tooLarge: 0, unreadable: 0 }
  let truncated = false
  /** @type {string[]} */
  const stack = [root]
  while (stack.length > 0) {
    const dir = stack.pop()
    let entries
    try {
      entries = readdirSync(dir, { withFileTypes: true })
    } catch {
      skipped.unreadable += 1
      continue
    }
    entries.sort((left, right) => (left.name < right.name ? -1 : left.name > right.name ? 1 : 0))
    for (const entry of entries) {
      const abs = join(dir, entry.name)
      if (entry.isSymbolicLink()) {
        skipped.symlinks += 1
        continue
      }
      if (entry.isDirectory()) {
        if (ignoredDirs.has(entry.name)) continue
        stack.push(abs)
        continue
      }
      if (!entry.isFile()) continue
      const ext = extname(entry.name)
      if (!CODE_EXTENSIONS.has(ext) && !isWellKnownFile(entry.name)) continue
      let size = 0
      try {
        size = statSync(abs).size
      } catch {
        skipped.unreadable += 1
        continue
      }
      if (size > maxFileBytes) {
        skipped.tooLarge += 1
        continue
      }
      files.push({ rel: toRel(root, abs), abs, ext, size, base: basename(abs) })
      if (files.length >= maxFiles) {
        truncated = true
        break
      }
    }
    if (truncated) break
  }
  files.sort((left, right) => (left.rel < right.rel ? -1 : left.rel > right.rel ? 1 : 0))
  return { root, files, skipped, truncated }
}

function isWellKnownFile(name) {
  return (
    name === 'pom.xml' ||
    name === 'build.gradle' ||
    name === 'build.gradle.kts' ||
    name === 'settings.gradle' ||
    name === 'settings.gradle.kts' ||
    name === 'package.json' ||
    name === 'pnpm-workspace.yaml' ||
    name === 'pnpm-lock.yaml' ||
    name === 'package-lock.json' ||
    name === 'yarn.lock' ||
    name === 'bun.lockb' ||
    name === 'tsconfig.json' ||
    name === 'Dockerfile' ||
    name === 'Jenkinsfile' ||
    name.startsWith('.env') ||
    name === 'application.yml' ||
    name === 'application.yaml' ||
    name === 'application.properties' ||
    name === '.gitlab-ci.yml'
  )
}

/** Read one file as UTF-8, returning `undefined` when unreadable. */
export function readText(abs) {
  try {
    return readFileSync(abs, 'utf8')
  } catch {
    return undefined
  }
}

/** Return a 1-based line number for a character offset. */
export function lineAt(text, index) {
  if (index <= 0) return 1
  let line = 1
  const end = Math.min(index, text.length)
  for (let cursor = 0; cursor < end; cursor += 1) if (text.charCodeAt(cursor) === 10) line += 1
  return line
}

/** Extract the trimmed text of the line containing `index`, clipped. */
export function evidenceAt(text, index, maxLength = 160) {
  const start = text.lastIndexOf('\n', Math.max(0, index - 1)) + 1
  let end = text.indexOf('\n', index)
  if (end === -1) end = text.length
  const line = text.slice(start, end).trim()
  return line.length > maxLength ? `${line.slice(0, maxLength - 1)}…` : line
}

/**
 * Replace comments with spaces while preserving every newline and character
 * offset. Handles `//`, `/* *\/` and string literals so comment markers inside
 * strings survive. Java text blocks are treated as strings.
 *
 * @param {string} text - source text.
 * @param {'java' | 'js'} language - comment dialect.
 * @returns {string} same-length text where comment characters are spaces
 */
export function stripComments(text, language = 'java') {
  const chars = text.split('')
  let state = 'code'
  let quote = ''
  for (let index = 0; index < text.length; index += 1) {
    const ch = text[index]
    const next = text[index + 1]
    if (state === 'code') {
      if (ch === '/' && next === '/') {
        state = 'line-comment'
        chars[index] = ' '
        chars[index + 1] = ' '
        index += 1
        continue
      }
      if (ch === '/' && next === '*') {
        state = 'block-comment'
        chars[index] = ' '
        chars[index + 1] = ' '
        index += 1
        continue
      }
      if (ch === '"' || ch === "'" || (ch === '`' && language === 'js')) {
        state = 'string'
        quote = ch
      }
      continue
    }
    if (state === 'line-comment') {
      if (ch === '\n') {
        state = 'code'
      } else {
        chars[index] = ' '
      }
      continue
    }
    if (state === 'block-comment') {
      if (ch === '*' && next === '/') {
        chars[index] = ' '
        chars[index + 1] = ' '
        index += 1
        state = 'code'
      } else if (ch !== '\n') {
        chars[index] = ' '
      }
      continue
    }
    // state === 'string'
    if (ch === '\\') {
      index += 1
      continue
    }
    if (ch === quote) state = 'code'
  }
  return chars.join('')
}

/** Index of the matching closing brace for the opening brace at `open`. */
export function matchBrace(text, open) {
  let depth = 0
  for (let index = open; index < text.length; index += 1) {
    const ch = text[index]
    if (ch === '{') depth += 1
    else if (ch === '}') {
      depth -= 1
      if (depth === 0) return index
    }
  }
  return -1
}

/** Index of the matching closing paren for the opening paren at `open`. */
export function matchParen(text, open) {
  let depth = 0
  for (let index = open; index < text.length; index += 1) {
    const ch = text[index]
    if (ch === '(') depth += 1
    else if (ch === ')') {
      depth -= 1
      if (depth === 0) return index
    }
  }
  return -1
}

/** A stable ordering for findings: severity first, then location. */
export const SEVERITY_ORDER = { critical: 0, high: 1, medium: 2, low: 3, info: 4 }

/** Compare findings for deterministic output. */
export function compareFindings(left, right) {
  return (
    (SEVERITY_ORDER[left.severity] ?? 9) - (SEVERITY_ORDER[right.severity] ?? 9) ||
    left.ruleId.localeCompare(right.ruleId) ||
    left.file.localeCompare(right.file) ||
    left.line - right.line
  )
}

/** Truncate a single-line string to `max` characters. */
export function clip(value, max = 160) {
  const line = String(value).replace(/\s+/g, ' ').trim()
  return line.length > max ? `${line.slice(0, max - 1)}…` : line
}

/**
 * Parse `--flag value` / `--flag=value` / `--boolean` arguments for a small CLI.
 * @param {string[]} argv - arguments after the script name.
 * @param {{ flags?: Record<string, 'string' | 'boolean'>, defaults?: Record<string, unknown> }} spec
 */
export function parseArgs(argv, spec = {}) {
  const flags = spec.flags ?? {}
  const values = { ...(spec.defaults ?? {}) }
  const positionals = []
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    if (arg === '--help' || arg === '-h') {
      values.help = true
      continue
    }
    if (!arg.startsWith('-')) {
      positionals.push(arg)
      continue
    }
    const equals = arg.indexOf('=')
    const key = equals === -1 ? arg.slice(2) : arg.slice(2, equals)
    const kind = flags[key]
    if (kind === undefined) throw new UsageError(`unknown option --${key}`)
    if (kind === 'boolean') {
      values[key] = true
      continue
    }
    const value = equals === -1 ? argv[(index += 1)] : arg.slice(equals + 1)
    if (value === undefined || value.startsWith('--')) throw new UsageError(`option --${key} requires a value`)
    values[key] = value
  }
  return { values, positionals }
}

/** A CLI usage error; the entry point prints it and exits 2. */
export class UsageError extends Error {}

/** Count occurrences of a regular expression in a string. */
export function countMatches(text, regex) {
  const flags = regex.flags.includes('g') ? regex.flags : `${regex.flags}g`
  return [...text.matchAll(new RegExp(regex.source, flags))].length
}

/** Read a boolean-ish config value from JSON output. */
export function bool(value) {
  return value === true
}

/** Build a percent string without IEEE surprises. */
export function percent(part, total) {
  if (total <= 0) return '0%'
  const value = Math.round((part / total) * 100)
  return `${value}%`
}

/** Escape a Markdown table cell. */
export function mdCell(value) {
  return String(value ?? '').replaceAll('|', '\\|').replace(/\r?\n/g, ' ')
}

/** Re-exported for script authors. */
export { basename, extname, join, sep }
