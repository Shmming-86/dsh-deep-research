/**
 * Load the plugin under test together with the *real* `defineTool` /
 * `validateJsonSchemaValue` from the RUNNING DSH 0.4.0-rc.2 installation.
 *
 * Why dynamic imports: ESM resolves every static import (including the plugin's
 * bare `@deepseek-ai/...` specifiers) during the link phase, before any module
 * body runs. The workspace symlinks (which must point at the 0.4 install selected
 * by `DSH_INSTALL_DIR` / `DSH_INSTALL_ROOT`) therefore have to exist before the
 * plugin module graph is linked — so the link step lives in a helper that is
 * awaited *before* the plugin is dynamically imported.
 *
 * The returned `toolchain` object records where `@deepseek-ai/dsh-tools` actually
 * resolved from, so the suite can prove it compiled against the installed 0.4
 * package and not a stale 0.2/0.3 copy.
 */

import { readFileSync, realpathSync } from 'node:fs'
import { join, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  DSH_INSTALL_ROOT,
  DSH_INSTALL_SOURCE,
  INSTALL_PACKAGES_ROOT,
  ensureLinked,
} from './link-deps.mjs'

/** Absolute path of the plugin manifest under test. */
export const PLUGIN_MANIFEST_PATH = fileURLToPath(new URL('../../package.json', import.meta.url))

/** Read the plugin manifest (`package.json`) under test. */
export function readPluginManifest() {
  return JSON.parse(readFileSync(PLUGIN_MANIFEST_PATH, 'utf8'))
}

/** Read the installed versions of the peer packages the plugin compiles against. */
function installedVersions() {
  const versions = {}
  for (const name of ['dsh-tools', 'dsh-subagent', 'schemastery', 'cordis']) {
    const manifest = JSON.parse(readFileSync(join(INSTALL_PACKAGES_ROOT, name, 'package.json'), 'utf8'))
    versions[name] = manifest.version
  }
  return versions
}

/** Resolve which `@deepseek-ai/dsh-tools` the workspace bare import actually loads. */
function resolveToolchain() {
  const resolvedUrl = import.meta.resolve('@deepseek-ai/dsh-tools')
  const resolvedPath = realpathSync(fileURLToPath(resolvedUrl))
  const expectedDir = realpathSync(join(INSTALL_PACKAGES_ROOT, 'dsh-tools'))
  return {
    resolvedUrl,
    resolvedPath,
    expectedDir,
    matchesInstall: resolvedPath === expectedDir || resolvedPath.startsWith(expectedDir + sep),
  }
}

let pluginPromise

/**
 * Link peer deps to the running 0.4 install, then import the plugin and the
 * real tool machinery.
 * @returns {Promise<{
 *   plugin: Record<string, unknown>,
 *   dshTools: Record<string, unknown>,
 *   schemastery: unknown,
 *   versions: Record<string, string>,
 *   manifest: Record<string, any>,
 *   links: { created: string[], existing: string[], replaced: string[] },
 *   installRoot: string,
 *   installSource: string,
 *   packagesRoot: string,
 *   toolchain: { resolvedUrl: string, resolvedPath: string, expectedDir: string, matchesInstall: boolean },
 * }>}
 */
export async function loadPlugin() {
  // Resolve/re-point the workspace symlinks BEFORE the plugin graph is linked.
  const links = ensureLinked()
  const toolchain = resolveToolchain()

  pluginPromise ??= (async () => {
    const plugin = await import('../../src/index.js')
    const dshTools = await import('@deepseek-ai/dsh-tools')
    const schemasteryModule = await import('@deepseek-ai/schemastery')
    return {
      plugin,
      dshTools,
      schemastery: schemasteryModule.default ?? schemasteryModule,
      versions: installedVersions(),
      manifest: readPluginManifest(),
      links,
      installRoot: DSH_INSTALL_ROOT,
      installSource: DSH_INSTALL_SOURCE,
      packagesRoot: INSTALL_PACKAGES_ROOT,
      toolchain,
    }
  })()
  return pluginPromise
}

/** Absolute path of the plugin entry under test. */
export const PLUGIN_ENTRY = new URL('../../src/index.js', import.meta.url).href
