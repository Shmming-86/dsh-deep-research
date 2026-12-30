/**
 * Minimal YAML frontmatter reader for bundled SKILL.md files.
 *
 * The bundled skills are authored in this repository, so the parser supports a
 * deliberately small subset of YAML: top-level `key: value` pairs with plain,
 * single-quoted, double-quoted, literal (`|`) and folded (`>`) scalars. Nested
 * mappings (for example `metadata:`) are accepted but ignored — the provider
 * only needs `name`, `description`, `whenToUse`. This keeps the plugin free of
 * runtime dependencies while remaining source-compatible with the shipped
 * filesystem skill provider, which parses full YAML.
 */

const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/
const KEY_LINE = /^([A-Za-z0-9_-]+):[ \t]*(.*)$/

/** Kebab-case skill name, same rule as the Host registry. */
export const SKILL_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

/** DSH 0.4 truncates catalog descriptions at 500 UTF-16 code units; reject at authoring time. */
export const MAX_SKILL_DESCRIPTION_LENGTH = 500

function unquoteDouble(value) {
  return value
    .slice(1, -1)
    .replace(/\\(["\\/bfnrt])/g, (_, ch) => ({ '"': '"', '\\': '\\', '/': '/', b: '\b', f: '\f', n: '\n', r: '\r', t: '\t' })[ch])
}

function parseScalar(raw) {
  const value = raw.trim()
  if (value.startsWith('"') && value.endsWith('"') && value.length >= 2) return unquoteDouble(value)
  if (value.startsWith("'") && value.endsWith("'") && value.length >= 2) {
    return value.slice(1, -1).replaceAll("''", "'")
  }
  // A plain scalar may carry a trailing comment; ` #` is the YAML comment form.
  return value.replace(/[ \t]+#.*$/u, '').trim()
}

function parseBlockScalar(lines, index, style) {
  const collected = []
  let cursor = index
  while (cursor < lines.length) {
    const line = lines[cursor]
    if (line.trim() === '') {
      collected.push('')
      cursor += 1
      continue
    }
    if (!/^[ \t]/.test(line)) break
    collected.push(line.replace(/^[ \t]+/, ''))
    cursor += 1
  }
  while (collected.length > 0 && collected[collected.length - 1] === '') collected.pop()
  return {
    value: style === '|' ? collected.join('\n') : collected.join(' ').replace(/[ \t]+/g, ' ').trim(),
    next: cursor,
  }
}

/**
 * Parse a SKILL.md document.
 * @param {string} raw - file contents.
 * @param {string} [file] - path used in error messages.
 * @returns {{ attributes: Record<string, string>, body: string }}
 */
export function parseSkillMarkdown(raw, file = 'SKILL.md') {
  const text = raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw
  const match = FRONTMATTER.exec(text)
  if (match === null) throw new Error(`java-vue-skill: ${file}: missing YAML frontmatter`)
  const lines = match[1].split(/\r?\n/)
  /** @type {Record<string, string>} */
  const attributes = {}
  let index = 0
  while (index < lines.length) {
    const line = lines[index]
    if (line.trim() === '' || line.trimStart().startsWith('#')) {
      index += 1
      continue
    }
    // Nested mapping or sequence: not needed by the provider, skipped.
    if (/^[ \t]/.test(line) || line.trimStart().startsWith('- ')) {
      index += 1
      continue
    }
    const pair = KEY_LINE.exec(line)
    if (pair === null) {
      index += 1
      continue
    }
    const key = pair[1]
    const rest = pair[2].trim()
    if (rest === '|' || rest === '>') {
      const block = parseBlockScalar(lines, index + 1, rest)
      attributes[key] = block.value
      index = block.next
      continue
    }
    attributes[key] = parseScalar(rest)
    index += 1
  }
  const body = text.slice(match[0].length).trim()
  return { attributes, body }
}

/**
 * Parse and validate one bundled skill.
 * @param {string} raw - SKILL.md contents.
 * @param {string} file - absolute path used for diagnostics and as `path`.
 * @returns {{ name: string, description: string, whenToUse?: string, content: string }}
 */
export function loadSkill(raw, file) {
  const { attributes, body } = parseSkillMarkdown(raw, file)
  const name = attributes.name
  if (name === undefined || name === '') throw new Error(`java-vue-skill: ${file}: frontmatter has no name`)
  if (!SKILL_NAME.test(name)) throw new Error(`java-vue-skill: ${file}: invalid skill name "${name}"`)
  const description = attributes.description
  if (description === undefined || description.trim() === '') {
    throw new Error(`java-vue-skill: ${file}: frontmatter has no description`)
  }
  if (description.length > MAX_SKILL_DESCRIPTION_LENGTH) {
    throw new Error(`java-vue-skill: ${file}: description is longer than ${MAX_SKILL_DESCRIPTION_LENGTH} characters`)
  }
  if (body === '') throw new Error(`java-vue-skill: ${file}: skill body is empty`)
  const skill = { name, description, content: body }
  if (attributes.whenToUse !== undefined && attributes.whenToUse !== '') skill.whenToUse = attributes.whenToUse
  return skill
}
