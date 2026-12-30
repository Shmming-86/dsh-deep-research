/**
 * Link the RUNNING DSH installation's peer packages into the workspace
 * `node_modules` so the plugin's bare imports resolve when it is loaded outside
 * a DSH profile, and so tests compile against the actual 0.4.0-rc.2 packages.
 *
 * Install root resolution (first match wins):
 *   1. `DSH_INSTALL_ROOT` — explicit override (e.g. an alternate install).
 *   2. `DSH_INSTALL_DIR`  — the running DSH installation (set by the DSH
 *      runtime / npx launcher, e.g.
 *      `/root/.npm/_npx/<hash>/node_modules/@deepseek-ai/dsh`).
 *   3. `dsh` executable on `PATH` — e.g. the npx layout
 *      `.../node_modules/.bin/dsh -> ../@deepseek-ai/dsh/lib/bin.js`; the helper
 *      resolves the executable and derives its `@deepseek-ai/dsh` package root
 *      from the package.json ancestry. Accepted ONLY when that package.json has
 *      `name: '@deepseek-ai/dsh'` and a `0.4.x` version (so an old globally
 *      installed `dsh` on PATH is rejected rather than silently used).
 *   4. `/usr/lib/node_modules/@deepseek-ai/dsh` — legacy fallback only when all
 *      of the above fail or are rejected.
 *
 * Package layout: the 0.4 npx install keeps its peers as SIBLINGS of `dsh`
 * (`<npx>/node_modules/@deepseek-ai/{dsh,dsh-tools,...}`), while the legacy
 * install nests them under `dsh/node_modules/@deepseek-ai/`. Both layouts are
 * resolved by {@link resolvePackagesRoot}.
 *
 * The plugin (`src/index.js`) imports `defineTool`/`validateJsonSchemaValue`
 * from `@deepseek-ai/dsh-tools` and schemastery from `@deepseek-ai/schemastery`.
 * Symlinking (never copying) keeps the tests bound to the installed package
 * code, so a version/layout mismatch fails loudly instead of silently testing a
 * stale copy. When a package cannot be found, the error cites every install-root
 * candidate that was tried and why each was rejected.
 *
 * Idempotent: an existing correct link is left untouched; a stale symlink (for
 * example one left pointing at an older install) is replaced; any real
 * directory/file at the destination is never removed.
 *
 * The created `node_modules/` tree is gitignored and is a runtime artifact, not
 * source.
 */

import { execFileSync } from 'node:child_process'
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  rmSync,
  statSync,
  symlinkSync,
} from 'node:fs'
import { delimiter, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

/** Absolute path of the plugin checkout (`test/helpers/` -> repo root). */
export const WORKSPACE_ROOT = fileURLToPath(new URL('../../', import.meta.url))

/** Legacy installation path, used only when every other candidate fails. */
export const FALLBACK_DSH_INSTALL_ROOT = '/usr/lib/node_modules/@deepseek-ai/dsh'

/** Package name the derived/PATH candidate must declare. */
export const DSH_PACKAGE_NAME = '@deepseek-ai/dsh'

/** Versions of the running installation accepted from a PATH-derived candidate. */
export const RUNNING_DSH_VERSION = /^0\.4\./

/** Peer packages the plugin needs at module-load time. */
export const LINKED_PACKAGES = Object.freeze(['dsh-tools', 'dsh-subagent', 'schemastery', 'cordis'])

/** Read `<dir>/package.json`; undefined when missing or unparseable. */
function readPackageManifest(dir) {
  try {
    const manifest = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'))
    return manifest !== null && typeof manifest === 'object' ? manifest : undefined
  } catch {
    return undefined
  }
}

/**
 * Locate the `dsh` executable on `PATH`.
 * Prefers `command -v dsh` (what a user shell resolves); falls back to a manual
 * PATH scan when `sh` is unavailable. Honors an injected `PATH` for tests.
 * @param {Record<string, string | undefined>} [env]
 * @returns {string | undefined} path to the executable (may be a symlink).
 */
function findDshOnPath(env = process.env) {
  const envPath = typeof env.PATH === 'string' ? env.PATH : ''
  if (envPath.length > 0) {
    try {
      const found = execFileSync('sh', ['-c', 'command -v dsh'], {
        encoding: 'utf8',
        env: { ...process.env, PATH: envPath },
        stdio: ['ignore', 'pipe', 'ignore'],
      }).trim()
      if (found.length > 0) return found
    } catch {
      // `sh` missing or `command -v dsh` failed: try the manual PATH scan.
    }
  }
  for (const entry of envPath.split(delimiter)) {
    if (entry.length === 0) continue
    const candidate = join(entry, 'dsh')
    if (existsSync(candidate)) return candidate
  }
  return undefined
}

/**
 * Inspect a `dsh` executable (symlink, script, package dir, …) and derive the
 * `@deepseek-ai/dsh` installation root it belongs to by walking up its package
 * ancestry. A symlink such as `node_modules/.bin/dsh -> ../@deepseek-ai/dsh/lib/bin.js`
 * resolves to the package directory whose `package.json` names it.
 * @param {string} binaryPath
 * @returns {{ root: string, version: string, accepted: boolean } | undefined}
 */
function inspectDshCandidate(binaryPath) {
  const starts = []
  try {
    starts.push(realpathSync(binaryPath)) // follow .bin symlinks to the real file/dir
  } catch {
    // dangling symlink or missing file: try the literal path below
  }
  starts.push(binaryPath)
  for (const start of starts) {
    let stat
    try {
      stat = statSync(start)
    } catch {
      continue
    }
    let dir = stat.isDirectory() ? start : dirname(start)
    for (;;) {
      const manifest = readPackageManifest(dir)
      if (manifest?.name === DSH_PACKAGE_NAME) {
        const version = typeof manifest.version === 'string' ? manifest.version : ''
        return { root: dir, version, accepted: RUNNING_DSH_VERSION.test(version) }
      }
      const parent = dirname(dir)
      if (parent === dir) break
      dir = parent
    }
  }
  return undefined
}

/**
 * Resolve the DSH installation root from an environment-like object.
 * Order: `DSH_INSTALL_ROOT` override > `DSH_INSTALL_DIR` (running install) >
 * `dsh` on PATH (accepted only for `@deepseek-ai/dsh` 0.4.x) > legacy fallback.
 * @param {Record<string, string | undefined>} [env]
 * @param {{ findDsh?: () => string | undefined }} [options] - `findDsh` overrides
 *   the PATH lookup (tests inject it for deterministic candidate checks).
 * @returns {{
 *   root: string,
 *   source: 'DSH_INSTALL_ROOT' | 'DSH_INSTALL_DIR' | 'PATH' | 'fallback',
 *   attempts: Array<{ source: string, root?: string, binary?: string, version?: string, rejected?: string }>,
 *   dshBinary?: string,
 * }}
 */
export function resolveDshInstallRoot(env = process.env, options = {}) {
  const attempts = []
  const override = typeof env.DSH_INSTALL_ROOT === 'string' ? env.DSH_INSTALL_ROOT.trim() : ''
  if (override.length > 0) {
    const root = resolve(override)
    attempts.push({ source: 'DSH_INSTALL_ROOT', root })
    return { root, source: 'DSH_INSTALL_ROOT', attempts }
  }
  const running = typeof env.DSH_INSTALL_DIR === 'string' ? env.DSH_INSTALL_DIR.trim() : ''
  if (running.length > 0) {
    const root = resolve(running)
    attempts.push({ source: 'DSH_INSTALL_DIR', root })
    return { root, source: 'DSH_INSTALL_DIR', attempts }
  }

  // PATH-derived candidate: derive the package root from the `dsh` executable.
  const findDsh = typeof options.findDsh === 'function' ? options.findDsh : () => findDshOnPath(env)
  let binary
  try {
    binary = findDsh()
  } catch {
    binary = undefined
  }
  if (typeof binary === 'string' && binary.length > 0) {
    const candidate = inspectDshCandidate(binary)
    if (candidate !== undefined && candidate.accepted) {
      attempts.push({ source: 'PATH', binary, root: candidate.root, version: candidate.version })
      return { root: candidate.root, source: 'PATH', attempts, dshBinary: binary }
    }
    attempts.push({
      source: 'PATH',
      binary,
      ...(candidate === undefined ? {} : { root: candidate.root, version: candidate.version }),
      rejected: candidate === undefined
        ? `no ${DSH_PACKAGE_NAME} package found from ${binary}`
        : `found ${DSH_PACKAGE_NAME} ${candidate.version || '(unknown version)'}, expected 0.4.x`,
    })
  } else {
    attempts.push({ source: 'PATH', rejected: 'no dsh executable found on PATH' })
  }

  attempts.push({ source: 'fallback', root: FALLBACK_DSH_INSTALL_ROOT })
  return { root: FALLBACK_DSH_INSTALL_ROOT, source: 'fallback', attempts }
}

/**
 * Locate the `@deepseek-ai` package scope directory that holds the peer packages
 * for an installation root (nested or sibling layout).
 * @param {string} root - DSH installation root.
 * @returns {string} the scope directory (best candidate when nothing matches).
 */
export function resolvePackagesRoot(root) {
  const candidates = [
    join(root, 'node_modules', '@deepseek-ai'), // legacy nested layout
    dirname(root), // 0.4 npx sibling layout: <scope>/dsh -> <scope>
  ]
  for (const candidate of candidates) {
    if (LINKED_PACKAGES.every(name => existsSync(join(candidate, name, 'package.json')))) {
      return candidate
    }
  }
  return candidates[0]
}

const resolution = resolveDshInstallRoot()

/** DSH installation root in effect for this test run. */
export const DSH_INSTALL_ROOT = resolution.root

/** Which env/PATH/fallback selected {@link DSH_INSTALL_ROOT}. */
export const DSH_INSTALL_SOURCE = resolution.source

/** Every install-root candidate that was considered and why it was rejected. */
export const DSH_INSTALL_ATTEMPTS = resolution.attempts

/** PATH-derived `dsh` executable, when that candidate selected the root. */
export const DSH_DISCOVERED_BINARY = resolution.dshBinary

/** Directory holding the published @deepseek-ai peer packages of the installation. */
export const INSTALL_PACKAGES_ROOT = resolvePackagesRoot(DSH_INSTALL_ROOT)

/** Workspace scope directory that receives the links. */
export const WORKSPACE_PACKAGES_ROOT = join(WORKSPACE_ROOT, 'node_modules', '@deepseek-ai')

/** Human-readable list of every tried install-root candidate, for loud errors. */
export function describeInstallCandidates(attempts = DSH_INSTALL_ATTEMPTS) {
  return attempts.map((attempt) => {
    const location = attempt.root !== undefined ? ` -> ${attempt.root}` : ''
    const binary = attempt.binary !== undefined ? ` (binary: ${attempt.binary})` : ''
    const rejected = attempt.rejected !== undefined ? ` [rejected: ${attempt.rejected}]` : ''
    return `${attempt.source}${location}${binary}${rejected}`
  }).join('; ')
}

/**
 * Ensure every required peer package is resolvable from the workspace, pointing
 * at the installation selected by `DSH_INSTALL_ROOT` > `DSH_INSTALL_DIR` >
 * PATH-derived `dsh` (0.4.x) > legacy fallback.
 * @param {{ packages?: readonly string[] }} [options] - package subset override.
 * @returns {{ created: string[], existing: string[], replaced: string[], target: string, packagesRoot: string }}
 *   what was added, already linked, and re-pointed from a stale symlink.
 */
export function ensureLinked(options = {}) {
  const packages = options.packages ?? LINKED_PACKAGES
  const created = []
  const existing = []
  const replaced = []

  for (const name of packages) {
    const target = join(INSTALL_PACKAGES_ROOT, name)
    if (!existsSync(join(target, 'package.json'))) {
      throw new Error(
        `dsh-deep-research test helper: DSH package not found: ${target}. `
        + `Install-root candidates tried: ${describeInstallCandidates()}. `
        + `Active root: ${DSH_INSTALL_ROOT} (via ${DSH_INSTALL_SOURCE}). `
        + 'Set DSH_INSTALL_ROOT or DSH_INSTALL_DIR to the running DSH installation.',
      )
    }

    const link = join(WORKSPACE_PACKAGES_ROOT, name)
    mkdirSync(dirname(link), { recursive: true })

    let stat = null
    try {
      stat = lstatSync(link)
    } catch (error) {
      if (error?.code !== 'ENOENT') throw error
    }

    if (stat !== null) {
      if (!stat.isSymbolicLink()) {
        throw new Error(
          `dsh-deep-research test helper: refusing to replace non-symlink ${link}; ` +
            'remove it manually if it is a stale copy of the package',
        )
      }
      const current = resolve(dirname(link), readlinkSync(link))
      if (current === resolve(target)) {
        existing.push(link)
        continue
      }
      // Stale link (e.g. still pointing at the legacy 0.2/0.3 install): re-point it.
      rmSync(link, { force: true })
      replaced.push(link)
    }

    symlinkSync(target, link, 'dir')
    created.push(link)
  }

  return { created, existing, replaced, target: INSTALL_PACKAGES_ROOT, packagesRoot: INSTALL_PACKAGES_ROOT }
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = ensureLinked()
  console.log(
    `install root: ${DSH_INSTALL_ROOT} (${DSH_INSTALL_SOURCE}`
    + `${DSH_DISCOVERED_BINARY === undefined ? '' : `; dsh binary: ${DSH_DISCOVERED_BINARY}`})\n`
    + `packages root: ${result.packagesRoot}\n`
    + `candidates: ${describeInstallCandidates()}\n`
    + `linked packages: ${result.created.length} created, ${result.replaced.length} re-pointed, ${result.existing.length} already present`,
  )
}
