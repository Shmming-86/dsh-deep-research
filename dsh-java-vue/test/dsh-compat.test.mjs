import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const manifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))

test('manifest declares the DSH 0.4 compatibility range and bundle resources', () => {
  assert.equal(manifest.engines.dsh, '^0.4.0-rc.2')
  assert.equal(manifest.engines.node, '^22.19.0 || >=24.0.0')
  assert.equal(manifest.dsh.bundle.patch, './cordis.patch.yml')
  assert.equal(manifest.icon, './icon.svg')
  for (const key of ['./cordis.patch.yml', './icon', './locale/*.json', './package.json', '.']) {
    assert.ok(Object.hasOwn(manifest.exports, key), `exports declares ${key}`)
  }
  for (const entry of ['assets', 'docs', 'locale', 'icon.svg', 'cordis.patch.yml', 'src']) {
    assert.ok(manifest.files.includes(entry), `files includes ${entry}`)
  }
  for (const file of ['cordis.patch.yml', 'icon.svg', 'locale/en.json', 'locale/zh.json']) {
    assert.ok(existsSync(fileURLToPath(new URL(`../${file}`, import.meta.url))), `missing ${file}`)
  }
})

test('locale metadata explains usage and limitations in both languages', () => {
  for (const locale of ['en', 'zh']) {
    const meta = JSON.parse(readFileSync(new URL(`../locale/${locale}.json`, import.meta.url), 'utf8')).meta
    assert.ok(typeof meta.title === 'string' && meta.title.length > 0)
    assert.ok(typeof meta.description === 'string' && meta.description.length > 80)
    assert.match(meta.description, /skill/i, 'description names the skill tool')
    assert.match(meta.description, /read-only|只读/i, 'description states the scanner limit')
    assert.doesNotMatch(meta.description, /https?:\/\/|<\/?[a-z]/i, 'description is plain text without links or markup')
  }
})

test('the compatibility document exists and is packaged', () => {
  const doc = new URL('../docs/DSH-COMPAT.md', import.meta.url)
  assert.ok(existsSync(doc))
  const text = readFileSync(doc, 'utf8')
  assert.match(text, /0\.4\.0-rc\.2/)
  assert.match(text, /ctx\.skills\.registerProvider/)
  assert.match(text, /upgrade/i)
})
