import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

import { PROVIDER_NAME, SKILL_RANK, apply, inject, name } from '../src/index.js'

/** Capture the provider a Cordis context receives. */
function createFakeContext() {
  const registered = []
  const ctx = {
    skills: {
      registerProvider(create) {
        const provider = create({ signal: new AbortController().signal, invalidate() {} })
        registered.push(provider)
        return () => {}
      },
    },
  }
  return { ctx, registered }
}

const EXPECTED_SKILLS = [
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

test('exports the Cordis plugin identity', () => {
  assert.equal(name, 'java-vue-skill')
  assert.deepEqual(inject, ['skills'])
  assert.equal(PROVIDER_NAME, 'dsh-java-vue')
  assert.equal(SKILL_RANK, 600)
})

test('registers one provider with the eleven bundled skills', async () => {
  const { ctx, registered } = createFakeContext()
  apply(ctx)
  assert.equal(registered.length, 1)
  const provider = registered[0]
  assert.equal(provider.name, PROVIDER_NAME)
  const candidates = await provider.list({ cwd: process.cwd() })
  assert.deepEqual(candidates.map(candidate => candidate.name).sort(), EXPECTED_SKILLS)
  for (const candidate of candidates) {
    assert.equal(candidate.provider, PROVIDER_NAME)
    assert.equal(candidate.source, 'bundled')
    assert.equal(candidate.rank, SKILL_RANK)
    assert.deepEqual(candidate.invocation, { modelInvocable: true, userInvocable: true })
    assert.equal(candidate.resourceBase.kind, 'directory')
    assert.ok(existsSync(candidate.resourceBase.path), `resource base exists: ${candidate.resourceBase.path}`)
    assert.match(candidate.description, /[\u4e00-\u9fff]/u, 'description carries Chinese trigger words')
    assert.ok(candidate.description.length <= 500, `${candidate.name} description <= 500 chars`)
  }
})

test('loads every skill body and keeps the declared identity', async () => {
  const { ctx, registered } = createFakeContext()
  apply(ctx)
  const provider = registered[0]
  const candidates = await provider.list({ cwd: process.cwd() })
  for (const candidate of candidates) {
    const definition = await provider.get(candidate, { cwd: process.cwd(), signal: new AbortController().signal })
    assert.notEqual(definition, undefined)
    assert.equal(definition.name, candidate.name)
    assert.equal(definition.provider, PROVIDER_NAME)
    assert.ok(definition.content.length > 500, `${candidate.name} body is substantial`)
    assert.ok(definition.content.startsWith('#'), `${candidate.name} body starts with a heading`)
    assert.equal(Object.hasOwn(definition, 'rank'), false, 'loaded definitions do not leak provider rank')
    const file = readFileSync(`${candidate.resourceBase.path}/SKILL.md`, 'utf8')
    assert.ok(file.includes(candidate.description), 'catalog description matches the asset')
  }
})

test('rejects duplicate skill names in one asset root', () => {
  const dir = mkdtempSync(join(tmpdir(), 'javue-duplicate-'))
  try {
    for (const folder of ['one', 'two']) {
      mkdirSync(join(dir, folder), { recursive: true })
      writeFileSync(join(dir, folder, 'SKILL.md'), `---\nname: same-name\ndescription: "desc ${folder}"\n---\n# Body\n`)
    }
    const { ctx } = createFakeContext()
    assert.throws(() => apply(ctx, { assetRoot: dir }), /duplicate skill name "same-name"/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('rejects a load after the caller aborts', async () => {
  const { ctx, registered } = createFakeContext()
  apply(ctx)
  const provider = registered[0]
  const candidates = await provider.list({ cwd: process.cwd() })
  const controller = new AbortController()
  controller.abort()
  await assert.rejects(
    () => provider.get(candidates[0], { cwd: process.cwd(), signal: controller.signal }),
    error => error?.name === 'AbortError' || /abort/i.test(String(error)),
  )
})

test('rejects a relative or missing assetRoot', () => {
  const { ctx } = createFakeContext()
  assert.throws(() => apply(ctx, { assetRoot: 'relative/path' }), /must be absolute/)
  assert.throws(() => apply(ctx, { assetRoot: '/definitely/not/a/skill/root' }), /no SKILL.md files|ENOENT/)
  assert.throws(() => apply(ctx, { assetRoot: 42 }), /non-empty absolute path/)
})
