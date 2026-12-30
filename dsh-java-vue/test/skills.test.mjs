import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

import { loadSkill } from '../src/frontmatter.js'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const SKILLS_DIR = join(ROOT, 'assets', 'skills')
const EXPECTED = [
  'ddd-architecture',
  'git-workflow',
  'java-backend',
  'java-vue',
  'java-vue-audit',
  'java-vue-refactor',
  'java-vue-review',
  'java-vue-stack',
  'module-structure',
  'naming-conventions',
  'vue-frontend',
]

const SKILLS = EXPECTED.map(name => {
  const dir = join(SKILLS_DIR, name)
  const file = join(dir, 'SKILL.md')
  const skill = loadSkill(readFileSync(file, 'utf8'), file)
  return { name, dir, file, skill }
})

test('all eleven skills exist with a parseable SKILL.md', () => {
  const names = readdirSync(SKILLS_DIR).filter(entry => statSync(join(SKILLS_DIR, entry)).isDirectory()).sort()
  assert.deepEqual(names, EXPECTED)
  for (const { name, skill } of SKILLS) {
    assert.equal(skill.name, name)
    assert.ok(skill.description.length >= 120, `${name}: description is trigger-rich`)
    assert.ok(skill.description.length <= 500, `${name}: description fits the catalog cap`)
    assert.match(skill.description, /[\u4e00-\u9fff]/u, `${name}: description carries Chinese triggers`)
  }
  const descriptions = SKILLS.map(({ skill }) => skill.description)
  assert.equal(new Set(descriptions).size, descriptions.length, 'descriptions are unique')
})

test('skill bodies stay in the progressive-disclosure budget', () => {
  for (const { name, skill } of SKILLS) {
    const lines = skill.content.split('\n').length
    assert.ok(lines >= 60, `${name}: body has substance (${lines} lines)`)
    assert.ok(lines <= 320, `${name}: body stays under the hard cap (${lines} lines)`)
    assert.match(skill.content, /^# /, `${name}: body starts with an H1`)
    assert.match(skill.content, /## When to use/, `${name}: has a when-to-use section`)
    assert.match(skill.content, /## Related skills/, `${name}: links related skills`)
  }
})

test('every referenced resource file exists', () => {
  for (const { name, dir, skill } of SKILLS) {
    const referenced = [...skill.content.matchAll(/references\/([a-z0-9-]+\.md)/gi)].map(match => match[1])
    for (const file of new Set(referenced)) {
      assert.ok(existsSync(join(dir, 'references', file)), `${name}: references/${file} exists`)
    }
    const referencesDir = join(dir, 'references')
    if (existsSync(referencesDir)) {
      const files = readdirSync(referencesDir).filter(file => file.endsWith('.md'))
      for (const file of files) {
        assert.ok(referenced.includes(file), `${name}: references/${file} is pointed to from SKILL.md`)
      }
    }
  }
})

test('related skill names are real', () => {
  for (const { name, skill } of SKILLS) {
    for (const candidate of ['java-vue', 'java-vue-stack', 'java-vue-audit', 'java-vue-refactor', 'java-vue-review', 'java-backend', 'vue-frontend', 'ddd-architecture', 'git-workflow', 'naming-conventions', 'module-structure']) {
      if (skill.content.includes(`\`${candidate}\``) || skill.content.includes(` ${candidate} `)) {
        assert.ok(EXPECTED.includes(candidate), `${name}: mentions the real skill ${candidate}`)
      }
    }
  }
})

test('script and docs paths resolve from the skill resource base', () => {
  for (const { name, skill } of SKILLS) {
    if (/scripts\/(?:stack-detect|audit-scan)\.mjs/.test(skill.content)) {
      assert.ok(skill.content.includes('../../scripts/'), `${name}: script paths are relative to the skill base`)
      assert.equal(/[^./]\.\.\/scripts\//.test(skill.content), false, `${name}: no one-level ../scripts/ path`)
    }
    if (/DDD-BASELINE\.md/.test(skill.content)) {
      assert.equal(
        /(?<!<skill-base>\/\.\.\/\.\.\/docs\/)DDD-BASELINE\.md/.test(skill.content),
        false,
        `${name}: baseline references use <skill-base>/../../docs/`,
      )
    }
  }
})

test('the README names every skill', () => {
  for (const file of ['README.md', 'README.zh.md']) {
    const text = readFileSync(join(ROOT, file), 'utf8')
    for (const name of EXPECTED) assert.ok(text.includes(`\`${name}\``), `${file}: mentions ${name}`)
  }
})

test('the rule catalogue covers every scanner rule id', () => {
  const rules = readFileSync(join(SKILLS_DIR, 'java-vue-audit', 'references', 'rules.md'), 'utf8')
  const scanned = readFileSync(join(ROOT, 'scripts', 'audit-scan.mjs'), 'utf8')
  const ids = new Set([...scanned.matchAll(/\b((?:JV|FE|X)\d{3}):\s*\{/g)].map(match => match[1]))
  assert.ok(ids.size >= 40, `scanner exposes ${ids.size} rule ids`)
  for (const id of ids) assert.ok(rules.includes(id), `rules.md documents ${id}`)
})

test('the naming rule catalogue covers every checker rule id', () => {
  const checker = readFileSync(join(ROOT, 'scripts', 'naming-check.mjs'), 'utf8')
  const ids = new Set([...checker.matchAll(/'((?:NAME-(?:J|F)-\d{3}))':\s*\{/g)].map(match => match[1]))
  assert.ok(ids.size >= 20, `checker exposes ${ids.size} naming rule ids`)
  const docs =
    readFileSync(join(SKILLS_DIR, 'naming-conventions', 'references', 'java-naming.md'), 'utf8') +
    readFileSync(join(SKILLS_DIR, 'naming-conventions', 'references', 'frontend-naming.md'), 'utf8')
  for (const id of ids) assert.ok(docs.includes(id), `naming docs mention ${id}`)
})

test('the module rule catalogue covers every checker rule id', () => {
  const checker = readFileSync(join(ROOT, 'scripts', 'module-check.mjs'), 'utf8')
  const ids = new Set([...checker.matchAll(/'((?:MOD-(?:J|F)-\d{3}))':\s*\{/g)].map(match => match[1]))
  assert.ok(ids.size >= 15, `checker exposes ${ids.size} module rule ids`)
  const docs =
    readFileSync(join(SKILLS_DIR, 'module-structure', 'references', 'java-module-rules.md'), 'utf8') +
    readFileSync(join(SKILLS_DIR, 'module-structure', 'references', 'frontend-module-rules.md'), 'utf8')
  for (const id of ids) assert.ok(docs.includes(id), `module docs mention ${id}`)
})

test('the fixtures carry the expectations used by the tests', () => {
  for (const fixture of ['legacy-mvc', 'ddd-modular']) {
    const file = join(ROOT, 'test', 'fixtures', fixture, 'EXPECTED.md')
    assert.ok(existsSync(file), `${fixture}/EXPECTED.md exists`)
    assert.ok(readFileSync(file, 'utf8').length > 500, `${fixture}/EXPECTED.md is substantive`)
  }
})
