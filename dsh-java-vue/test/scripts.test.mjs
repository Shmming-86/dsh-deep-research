import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const LEGACY = 'test/fixtures/legacy-mvc'
const DDD = 'test/fixtures/ddd-modular'

function run(script, args) {
  const result = spawnSync(process.execPath, [`scripts/${script}`, ...args], {
    cwd: ROOT,
    encoding: 'utf8',
    maxBuffer: 20 * 1024 * 1024,
  })
  return result
}

function json(script, args) {
  const result = run(script, args)
  assert.equal(result.status, 0, result.stderr)
  return { result, value: JSON.parse(result.stdout) }
}

test('stack-detect reports the legacy full-stack fixture', () => {
  const { value } = json('stack-detect.mjs', ['--root', LEGACY, '--format', 'json'])
  assert.equal(value.tool, 'javue-stack')
  assert.equal(value.project.kind, 'fullstack')
  assert.equal(value.backend.build, 'maven')
  assert.equal(value.backend.javaVersion, '8')
  assert.equal(value.backend.springBootVersion, '2.7.18')
  assert.equal(value.backend.modules[0].ddd.layout, 'legacy')
  assert.equal(value.frontend.framework, 'vue3')
  assert.equal(value.frontend.buildTool, 'vite')
  assert.deepEqual(value.frontend.state, ['vuex'])
  assert.equal(value.ddd.maturity, 'none')
  assert.equal(value.ddd.score, 0)
  assert.ok(value.risks.some(risk => risk.id === 'STACK-001'))
  assert.ok(value.risks.some(risk => risk.id === 'STACK-005'))
  assert.ok(value.risks.some(risk => risk.id === 'STACK-010'))
})

test('stack-detect reports the clean DDD fixture as adopted', () => {
  const { value } = json('stack-detect.mjs', ['--root', DDD, '--format', 'json'])
  assert.equal(value.project.kind, 'fullstack')
  assert.match(value.backend.springBootVersion, /^3\.3\./)
  assert.equal(value.backend.javaVersion, '17')
  assert.equal(value.ddd.maturity, 'adopted')
  assert.equal(value.ddd.violations.length, 0)
  assert.ok(value.ddd.detectedLayers.includes('domain'))
  assert.ok(value.ddd.detectedLayers.includes('application'))
  assert.equal(value.frontend.language, 'typescript')
  assert.deepEqual(value.frontend.state, ['pinia'])
})

test('stack-detect exits 2 when no Java or Vue project is found', () => {
  const result = run('stack-detect.mjs', ['--root', 'test/fixtures/not-a-project', '--format', 'json'])
  assert.equal(result.status, 2)
  const value = JSON.parse(result.stdout)
  assert.equal(value.project.kind, 'unknown')
})

test('stack-detect renders markdown and rejects a bad root', () => {
  const result = run('stack-detect.mjs', ['--root', LEGACY, '--format', 'markdown'])
  assert.equal(result.status, 0)
  assert.match(result.stdout, /# Stack profile/)
  assert.match(result.stdout, /## DDD maturity/)
  const bad = run('stack-detect.mjs', ['--root', 'missing-directory'])
  assert.equal(bad.status, 2)
  assert.match(bad.stderr, /not readable/)
})

test('audit-scan reports deterministic findings on the legacy fixture', () => {
  const { value } = json('audit-scan.mjs', ['--root', LEGACY, '--format', 'json'])
  assert.equal(value.tool, 'javue-audit')
  assert.ok(value.findings.length >= 35, `expected at least 35 findings, got ${value.findings.length}`)
  const ids = new Set(value.findings.map(finding => finding.ruleId))
  for (const expected of ['JV001', 'JV009', 'JV012', 'JV019', 'JV003', 'FE001', 'FE003', 'FE007', 'X001']) {
    assert.ok(ids.has(expected), `expected rule ${expected} to fire`)
  }
  assert.equal(ids.has('JV021'), false, 'javax.* is correct on Spring Boot 2.7')
  for (const finding of value.findings) {
    assert.ok(finding.ruleId.startsWith('JV') || finding.ruleId.startsWith('FE') || finding.ruleId.startsWith('X'))
    assert.ok(finding.file.length > 0)
    assert.ok(Number.isInteger(finding.line) && finding.line > 0)
    assert.ok(finding.evidence.length > 0)
    assert.ok(finding.message.length > 0)
    assert.ok(['critical', 'high', 'medium', 'low', 'info'].includes(finding.severity))
    assert.ok(['BUG', 'SEC', 'PERF', 'ARCH', 'MAIN', 'TEST', 'FE', 'X'].includes(finding.category))
  }
  // CRITICAL findings must be useful and not the old false positive (a log line).
  const sql = value.findings.find(finding => finding.ruleId === 'JV009')
  assert.match(sql.evidence, /append|select|insert|update|delete/i)
  const summaryTotal = Object.values(value.summary.bySeverity).reduce((sum, count) => sum + count, 0)
  assert.equal(summaryTotal, value.findings.length)
  assert.equal(value.summary.truncated, false)
})

test('audit-scan produces zero findings on the clean DDD fixture', () => {
  const { value } = json('audit-scan.mjs', ['--root', DDD, '--format', 'json'])
  assert.deepEqual(value.findings, [])
  assert.equal(value.summary.findings, 0)
})

test('audit-scan filters by severity and category', () => {
  const critical = json('audit-scan.mjs', ['--root', LEGACY, '--format', 'json', '--severity', 'critical']).value
  assert.ok(critical.findings.length > 0)
  assert.ok(critical.findings.every(finding => finding.severity === 'critical'))
  const security = json('audit-scan.mjs', ['--root', LEGACY, '--format', 'json', '--category', 'SEC']).value
  assert.ok(security.findings.length > 0)
  assert.ok(security.findings.every(finding => finding.category === 'SEC'))
  const none = json('audit-scan.mjs', ['--root', DDD, '--format', 'json', '--severity', 'critical']).value
  assert.deepEqual(none.findings, [])
})

test('audit-scan caps findings and marks the report truncated', () => {
  const { value } = json('audit-scan.mjs', ['--root', LEGACY, '--format', 'json', '--max-findings', '3'])
  assert.equal(value.findings.length, 3)
  assert.equal(value.summary.truncated, true)
  assert.ok(value.summary.totalBeforeFilter > 3)
})

test('audit-scan is deterministic apart from the timestamp', () => {
  const first = json('audit-scan.mjs', ['--root', LEGACY, '--format', 'json']).value
  const second = json('audit-scan.mjs', ['--root', LEGACY, '--format', 'json']).value
  assert.deepEqual(first.findings, second.findings)
  assert.deepEqual(first.summary, second.summary)
})

test('audit-scan renders markdown, prints summary, and validates options', () => {
  const markdown = run('audit-scan.mjs', ['--root', LEGACY, '--format', 'markdown', '--severity', 'high'])
  assert.equal(markdown.status, 0)
  assert.match(markdown.stdout, /# Code audit/)
  assert.match(markdown.stdout, /## Findings/)
  const summary = run('audit-scan.mjs', ['--root', LEGACY, '--format', 'summary'])
  assert.equal(summary.status, 0)
  assert.ok(JSON.parse(summary.stdout).summary.findings > 0)
  assert.equal(run('audit-scan.mjs', ['--format', 'xml']).status, 2)
  assert.equal(run('audit-scan.mjs', ['--severity', 'apocalyptic']).status, 2)
  assert.equal(run('audit-scan.mjs', ['--category', 'NOPE']).status, 2)
})

test('both CLIs print help and exit 0', () => {
  for (const script of ['stack-detect.mjs', 'audit-scan.mjs']) {
    const result = run(script, ['--help'])
    assert.equal(result.status, 0, result.stderr)
    assert.match(result.stdout, /Usage:/)
  }
})
