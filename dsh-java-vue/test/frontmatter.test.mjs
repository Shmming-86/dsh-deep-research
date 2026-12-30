import assert from 'node:assert/strict'
import { test } from 'node:test'

import { loadSkill, parseSkillMarkdown } from '../src/frontmatter.js'

test('parses plain, quoted, and block scalars', () => {
  const raw = `---
name: demo-skill
description: "A quoted description: with a colon"
whenToUse: plain value
metadata:
  version: "1"
---
# Body

Content here.
`
  const parsed = parseSkillMarkdown(raw, 'demo/SKILL.md')
  assert.equal(parsed.attributes.name, 'demo-skill')
  assert.equal(parsed.attributes.description, 'A quoted description: with a colon')
  assert.equal(parsed.attributes.whenToUse, 'plain value')
  assert.equal(parsed.body, '# Body\n\nContent here.')
})

test('parses literal and folded block scalars', () => {
  const literal = parseSkillMarkdown('---\nname: x\ndescription: |\n  line one\n  line two\n---\nbody\n')
  assert.equal(literal.attributes.description, 'line one\nline two')
  const folded = parseSkillMarkdown('---\nname: x\ndescription: >\n  line one\n  line two\n---\nbody\n')
  assert.equal(folded.attributes.description, 'line one line two')
})

test('strips a BOM and tolerates a missing trailing newline after frontmatter', () => {
  const parsed = parseSkillMarkdown('\ufeff---\nname: x\ndescription: y\n---')
  assert.equal(parsed.attributes.name, 'x')
  assert.equal(parsed.body, '')
})

test('rejects a document without frontmatter', () => {
  assert.throws(() => parseSkillMarkdown('# no frontmatter', 'x/SKILL.md'), /missing YAML frontmatter/)
})

test('loadSkill validates name, description, and body', () => {
  assert.throws(() => loadSkill('---\ndescription: y\n---\nbody', 'x/SKILL.md'), /no name/)
  assert.throws(() => loadSkill('---\nname: Bad_Name\ndescription: y\n---\nbody', 'x/SKILL.md'), /invalid skill name/)
  assert.throws(() => loadSkill('---\nname: good-name\n---\nbody', 'x/SKILL.md'), /no description/)
  assert.throws(() => loadSkill('---\nname: good-name\ndescription: y\n---\n  \n', 'x/SKILL.md'), /body is empty/)
  const skill = loadSkill(
    '---\nname: good-name\ndescription: y\nwhenToUse: z\n---\n# Title\n\ntext',
    'x/SKILL.md',
  )
  assert.deepEqual(skill, {
    name: 'good-name',
    description: 'y',
    whenToUse: 'z',
    content: '# Title\n\ntext',
  })
})

test('loadSkill enforces the DSH 0.4 catalog description cap of 500 characters', () => {
  const long = 'x'.repeat(501)
  assert.throws(
    () => loadSkill(`---\nname: good-name\ndescription: ${long}\n---\nbody`, 'x/SKILL.md'),
    /longer than 500 characters/,
  )
  const atLimit = 'x'.repeat(500)
  assert.equal(loadSkill(`---\nname: good-name\ndescription: ${atLimit}\n---\nbody`, 'x/SKILL.md').description.length, 500)
})

test('loadSkill omits an empty whenToUse', () => {
  const skill = loadSkill('---\nname: good-name\ndescription: y\nwhenToUse: \n---\nbody', 'x/SKILL.md')
  assert.equal(Object.hasOwn(skill, 'whenToUse'), false)
})
