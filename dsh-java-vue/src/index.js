/**
 * @shmming/dsh-java-vue-skill — bundled Java + Vue full-stack skill provider.
 *
 * Compatible with DSH 0.4 (`engines.dsh: ^0.4.0-rc.2`). It uses only the
 * stable `ctx.skills.registerProvider` seam and Node built-ins.
 *
 * The plugin registers eleven skills with `ctx.skills`:
 *
 *   java-vue            router: what this pack is and which skill to load
 *   java-vue-stack      deterministic tech-stack detection protocol
 *   java-vue-audit      legacy-code audit: scanner + semantic review -> report
 *   java-vue-refactor   DDD-first, behaviour-preserving refactoring execution
 *   java-vue-review     diff/PR review with a blocking verdict
 *   git-workflow        commit cadence, Conventional Commits, branch/PR/release rules
 *   naming-conventions  decidable Java/Vue naming rules and naming-check
 *   module-structure    context-first module/directory rules and remediation
 *   java-backend        Java/Spring Boot engineering mechanics
 *   vue-frontend        Vue 3/TypeScript engineering mechanics
 *   ddd-architecture    strategic and tactical DDD decisions
 *
 * Skills are read from `assets/skills/<name>/SKILL.md`; each one's resource base
 * is its own directory, so loading a skill also tells the model where its
 * reference files and the bundled scanner scripts live
 * (`<base>/../../scripts/`). The provider has no runtime dependencies: it only
 * uses Node built-ins, so it loads in any profile whose root composition
 * provides the skill registry.
 *
 * @module @shmming/dsh-java-vue-skill
 */

import { readdirSync, readFileSync, statSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { isAbsolute, join, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

import { loadSkill } from './frontmatter.js'

/** Cordis plugin identity used by loader diagnostics. */
export const name = 'java-vue-skill'

/** The only service this plugin needs. */
export const inject = ['skills']

/** Registry provider name (must not be the reserved `runtime`). */
export const PROVIDER_NAME = 'dsh-java-vue'

/** Rank shared by bundled providers; lower ranks win duplicate names. */
export const SKILL_RANK = 600

/** Default skill root, packaged beside `src/`. */
const DEFAULT_ASSET_ROOT = fileURLToPath(new URL('../assets/skills/', import.meta.url))

/** The default skill directory list is packaged with the plugin. */
function toPosix(path) {
  return path.split(sep).join('/')
}

/**
 * Discover skill directories containing a SKILL.md.
 * @param {string} assetRoot - absolute skills directory.
 * @returns {Array<{ directory: string, file: string }>}
 */
function discoverSkills(assetRoot) {
  const entries = readdirSync(assetRoot, { withFileTypes: true })
    .filter(entry => entry.isDirectory())
    .map(entry => entry.name)
    .sort()
  const found = []
  for (const entry of entries) {
    const directory = join(assetRoot, entry)
    const file = join(directory, 'SKILL.md')
    try {
      if (!statSync(file).isFile()) continue
    } catch {
      continue
    }
    found.push({ directory, file })
  }
  if (found.length === 0) throw new Error(`java-vue-skill: no SKILL.md files under ${assetRoot}`)
  return found
}

/**
 * Register the bundled skill provider.
 * @param {import('@deepseek-ai/cordis').Context} ctx - context carrying `ctx.skills`.
 * @param {{ assetRoot?: string }} [config] - optional external asset root.
 */
export function apply(ctx, config = {}) {
  const configured = config?.assetRoot
  if (configured !== undefined && (typeof configured !== 'string' || configured.length === 0)) {
    throw new Error('java-vue-skill: assetRoot must be a non-empty absolute path')
  }
  if (configured !== undefined && !isAbsolute(configured)) {
    throw new Error('java-vue-skill: assetRoot must be absolute')
  }
  const assetRoot = configured ?? DEFAULT_ASSET_ROOT

  // Parse every skill once at registration: a malformed asset fails the plugin
  // load with a path-bearing error instead of surfacing later as a failed
  // catalog observation. The body is re-read on every `get`, so edits are live.
  // Duplicate names are rejected here because the registry hides later
  // duplicates within one provider instead of reporting the collision.
  const seenNames = new Map()
  const candidates = discoverSkills(assetRoot).map(({ directory, file }) => {
    const parsed = loadSkill(readFileSync(file, 'utf8'), file)
    const previous = seenNames.get(parsed.name)
    if (previous !== undefined) {
      throw new Error(`java-vue-skill: duplicate skill name "${parsed.name}" in ${previous} and ${file}`)
    }
    seenNames.set(parsed.name, file)
    return {
      name: parsed.name,
      description: parsed.description,
      ...(parsed.whenToUse === undefined ? {} : { whenToUse: parsed.whenToUse }),
      invocation: { modelInvocable: true, userInvocable: true },
      provider: PROVIDER_NAME,
      source: 'bundled',
      rank: SKILL_RANK,
      resourceBase: { kind: 'directory', path: toPosix(directory) },
      path: toPosix(file),
      locator: file,
    }
  })

  const provider = {
    name: PROVIDER_NAME,
    list: () => Promise.resolve(candidates),
    async get(candidate, options) {
      const { rank: _rank, locator, ...summary } = candidate
      const file = typeof locator === 'string' ? locator : summary.path
      if (typeof file !== 'string') throw new Error(`java-vue-skill: provider candidate "${candidate.name}" has no file locator`)
      const raw = await readFile(file, { encoding: 'utf8', signal: options?.signal })
      const parsed = loadSkill(raw, file)
      if (parsed.name !== candidate.name) {
        throw new Error(`java-vue-skill: skill file ${file} now declares "${parsed.name}", expected "${candidate.name}"`)
      }
      return {
        ...summary,
        name: parsed.name,
        description: parsed.description,
        ...(parsed.whenToUse === undefined ? {} : { whenToUse: parsed.whenToUse }),
        content: parsed.content,
        path: toPosix(file),
      }
    },
  }

  ctx.skills.registerProvider(() => provider)
}

export { loadSkill, parseSkillMarkdown, MAX_SKILL_DESCRIPTION_LENGTH, SKILL_NAME } from './frontmatter.js'
