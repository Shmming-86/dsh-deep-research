/**
 * Type surface for `@shmming/dsh-java-vue-skill`.
 *
 * The package is a Cordis plugin that registers skill assets with the Host
 * skill registry. It has no runtime dependency on DSH packages: the provider
 * is a plain object, so the plugin loads in any root composition that
 * provides `ctx.skills`.
 */
import type { Context } from '@deepseek-ai/cordis'

/** Cordis plugin identity used by loader diagnostics. */
export declare const name: 'java-vue-skill'

/** Services the plugin injects. */
export declare const inject: readonly ['skills']

/** Registry provider name. */
export declare const PROVIDER_NAME: 'dsh-java-vue'

/** Rank of the bundled candidates (matches the shipped bundled-skill rank). */
export declare const SKILL_RANK: 600

/** Options accepted by `apply`. */
export interface Config {
  /**
   * Absolute directory containing the skill folders. Defaults to the packaged
   * `assets/skills/` directory; packaged applications may externalise it.
   */
  assetRoot?: string
}

/**
 * Register the bundled skill provider.
 * @param ctx - context carrying `ctx.skills`.
 * @param config - optional asset-root override.
 */
export declare function apply(ctx: Context, config?: Config): void

/** Parsed SKILL.md frontmatter and body. */
export interface ParsedSkill {
  attributes: Record<string, string>
  body: string
}

/** DSH 0.4 catalog description cap; longer descriptions are rejected at load time. */
export declare const MAX_SKILL_DESCRIPTION_LENGTH: 500

/** Parse one SKILL.md text into frontmatter attributes and body. */
export declare function parseSkillMarkdown(raw: string, file?: string): ParsedSkill

/** Load and validate one skill file; throws on malformed frontmatter. */
export declare function loadSkill(raw: string, file: string): {
  name: string
  description: string
  whenToUse?: string
  content: string
}
