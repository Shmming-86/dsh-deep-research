/**
 * Offline unit tests for `@shmming/dsh-deep-research` on DSH 0.4.0-rc.2.
 *
 * Run: cd /data/code/dsh-plugin && node --test test/
 *
 * The tool definition is compiled by the *real* `defineTool` /
 * `validateJsonSchemaValue` from the RUNNING 0.4.0-rc.2 installation (resolved
 * via `DSH_INSTALL_DIR`; see helpers/link-deps.mjs), and children are served by
 * a scripted fake `ctx.subagents.startActivation` that models the DSH 0.4 flat
 * seam (helpers/fake-context.mjs). Planner/researcher roles return ONE JSON
 * object in their final assistant text — there is no `outputSchema`/`structured`
 * channel in 0.4 — and the plugin extracts + validates it.
 *
 * Zero network / model API calls; no test may hang (blocking awaits are wrapped).
 */

import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, realpathSync } from 'node:fs'
import { join, resolve, sep } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

import {
  DEFER,
  RESEARCH_LABEL,
  createFakeContext,
  delay,
  errorResult,
  makeExec,
  runTool,
  structuredResult,
  textResult,
  waitFor,
  withTimeout,
} from './helpers/fake-context.mjs'
import {
  FALLBACK_DSH_INSTALL_ROOT,
  ensureLinked,
  resolveDshInstallRoot,
  resolvePackagesRoot,
} from './helpers/link-deps.mjs'
import { loadPlugin } from './helpers/load-plugin.mjs'

const {
  plugin,
  dshTools,
  versions,
  manifest,
  toolchain,
  installRoot,
  installSource,
  packagesRoot,
} = await loadPlugin()
const { validateJsonSchemaValue } = dshTools

/** Top-level keys the flat DSH 0.4 activation spec may carry. */
const ALLOWED_SPEC_KEYS = new Set([
  'provider',
  'label',
  'delivery',
  'signal',
  'prompt',
  'parent',
  'agentOptions',
  'name',
  'cwd',
  'agentPreset',
  'maxDepth',
  'childId',
])

/** Apply the plugin on a fresh fake context and return it (ctx.tool is the tool). */
function setup(config = {}, options = {}) {
  const ctx = createFakeContext(options)
  plugin.apply(ctx, config)
  return ctx
}

/** The registered tool of a fake context. */
function tool(ctx) {
  return ctx.tool
}

/** Planner child result: JSON object as final text (bare by default). */
function plannerResult(overrides = {}, options = {}) {
  return structuredResult({
    scope: '测试答案空间',
    dimensions: ['维度一'],
    questions: [{ question: '规划问题一', dimension: '维度一' }],
    coverage_gaps: [],
    ...overrides,
  }, options)
}

/** Researcher child result: JSON object as final text (bare by default). */
function researcherResult({ confirmed = [], uncertain = [], gaps = [] } = {}, options = {}) {
  return structuredResult({ confirmed, uncertain, gaps }, options)
}

/** Contract accounting identity for research questions. */
function assertAccounting(result) {
  assert.equal(
    result.completed + result.failed + result.skipped,
    result.subquestions,
    'completed + failed + skipped must equal subquestions',
  )
}

/** Assert a canonical value satisfies the registered output schema. */
function assertOutputValid(toolDef, value) {
  const violations = validateJsonSchemaValue(toolDef.output.schema, value, '')
  assert.deepEqual(violations, [], `output violates the declared schema: ${JSON.stringify(violations)}`)
}

/**
 * Assert every activation recorded the frozen 0.4 flat-spec contract:
 * no legacy `request` wrapper / `outputSchema`, flat prompt/parent/agentOptions.
 */
function assertActivationRequests(ctx, exec, provider = 'spawn') {
  assert.equal(ctx.legacySpecs.length, 0, 'no activation spec may carry legacy request/outputSchema keys')
  for (const record of ctx.activations) {
    const where = `${record.label}:`
    assert.equal(record.provider, provider, `${where} provider`)
    assert.equal(record.delivery, 'caller', `${where} delivery`)
    assert.equal(record.signal, exec.signal, `${where} signal must be exec.signal`)
    assert.equal(record.parent, exec.agent, `${where} parent must be exec.agent at top level`)
    assert.equal(record.spec.parent, exec.agent, `${where} spec.parent`)
    assert.deepEqual(
      record.prompt,
      [{ type: 'text', text: record.promptText }],
      `${where} prompt must be one flat text block`,
    )
    assert.deepEqual(record.spec.prompt, record.prompt, `${where} spec.prompt`)
    assert.ok(!Object.hasOwn(record.spec, 'request'), `${where} legacy request wrapper is forbidden`)
    assert.ok(!Object.hasOwn(record.spec, 'outputSchema'), `${where} outputSchema was removed in DSH 0.4`)
    for (const key of record.specKeys) {
      assert.ok(ALLOWED_SPEC_KEYS.has(key), `${where} unexpected activation spec key "${key}"`)
    }
  }
}

/** Assert a planner/researcher prompt asks for ONE JSON object with the role fields. */
function assertPromptAsksForJson(text, fields, role) {
  assert.match(text, /JSON/, `${role} prompt must mention JSON`)
  assert.match(text, /一个\s*JSON\s*对象/, `${role} prompt must ask for exactly one JSON object`)
  assert.match(
    text,
    /(不要|勿|不得)[^。\n]{0,20}(其他文字|其他内容|额外)/,
    `${role} prompt must forbid any extra text`,
  )
  for (const field of fields) {
    assert.ok(text.includes(field), `${role} prompt must mention the schema field "${field}"`)
  }
}

// ── Registration ─────────────────────────────────────────────────────────────

test('registration: real defineTool compiles the tool on 0.4 and the exports match the contract', () => {
  assert.equal(plugin.name, 'dsh-deep-research')
  assert.deepEqual(plugin.inject, ['tools', 'subagents'])
  assert.equal(typeof plugin.apply, 'function')
  assert.equal(typeof dshTools.defineTool, 'function')
  assert.equal(typeof validateJsonSchemaValue, 'function')

  // The toolchain must be the RUNNING 0.4.0-rc.2 install, not a stale 0.2/0.3 copy.
  assert.match(versions['dsh-tools'], /^0\.4\./, 'dsh-tools must be 0.4.x')
  assert.match(versions['dsh-subagent'], /^0\.4\./, 'dsh-subagent must be 0.4.x')
  assert.match(versions['schemastery'], /^3\.21\./, 'schemastery must be 3.21.x')
  assert.match(versions['cordis'], /^4\.3\./, 'cordis must be 4.3.x')
  assert.equal(
    toolchain.matchesInstall,
    true,
    `defineTool must come from the running 0.4 install; resolved ${toolchain.resolvedPath}, expected under ${toolchain.expectedDir}`,
  )
  assert.ok(
    installSource === 'DSH_INSTALL_DIR' || installSource === 'DSH_INSTALL_ROOT' || installSource === 'PATH',
    `tests must run against the running install (got source ${installSource})`,
  )

  // Migrated package manifest.
  assert.equal(manifest.name, '@shmming/dsh-deep-research')
  assert.equal(manifest.version, '0.3.0')
  assert.equal(manifest.engines.dsh, '^0.4.0-rc.2')
  assert.equal(manifest.engines.node, '^24.22.3 || >=26.13.1')
  assert.match(manifest.peerDependencies['@deepseek-ai/dsh-tools'], /0\.4\.0-rc\.2/)
  assert.match(manifest.peerDependencies['@deepseek-ai/dsh-subagent'], /0\.4\.0-rc\.2/)
  assert.match(manifest.peerDependencies['@deepseek-ai/schemastery'], /3\.21\.0/)
  assert.match(manifest.peerDependencies['@deepseek-ai/cordis'], /4\.3\.0/)

  // Config is a real schemastery schema carrying the contract defaults.
  assert.equal(typeof plugin.Config, 'function')
  assert.ok(plugin.Config['~standard'] !== undefined, 'Config must be a schemastery schema')
  const defaults = plugin.Config({})
  assert.equal(defaults.childProvider, 'spawn')
  assert.equal(defaults.maxParallel, 4)
  assert.equal(defaults.maxTotalAgents, 32)

  const ctx = setup()
  assert.equal(ctx.registrations.length, 1, 'apply must register exactly one tool')
  const toolDef = ctx.tool
  assert.equal(toolDef.name, 'deep_research')

  // Parameters were compiled by the real defineTool: topic is the only required one.
  assert.equal(toolDef.parameters.type, 'object')
  assert.deepEqual(toolDef.parameters.required, ['topic'])
  assert.deepEqual(
    Object.keys(toolDef.parameters.properties).sort(),
    ['depth', 'purpose', 'questions', 'review', 'synthesize', 'topic'],
  )
  assert.equal(toolDef.parameters.properties.topic.type, 'string')
  assert.equal(toolDef.parameters.properties.depth.type, 'number')
  assert.equal(toolDef.parameters.properties.synthesize.type, 'boolean')
  assert.equal(toolDef.parameters.properties.review.type, 'boolean')

  // Output schema: object-rooted, closed, exactly the contract fields.
  const schema = toolDef.output.schema
  assert.equal(schema.type, 'object')
  assert.equal(schema.additionalProperties, false)
  assert.deepEqual(
    Object.keys(schema.properties).sort(),
    ['completed', 'failed', 'ok', 'report', 'review', 'rounds', 'skipped', 'subquestions'],
  )
  assert.deepEqual([...schema.required].sort(), ['ok', 'report'])
  assert.equal(schema.properties.ok.type, 'boolean')
  assert.equal(schema.properties.report.type, 'string')
  for (const key of ['rounds', 'subquestions', 'completed', 'failed', 'skipped']) {
    assert.equal(schema.properties[key].type, 'number', `${key} must be a number`)
  }

  // A canonical contract value validates; an unknown field does not.
  const canonical = { ok: true, report: 'r', rounds: 1, subquestions: 1, completed: 1, failed: 0, skipped: 0 }
  assertOutputValid(toolDef, canonical)
  assert.deepEqual(validateJsonSchemaValue(schema, canonical, ''), [])
  assert.ok(validateJsonSchemaValue(schema, { ok: true, report: 'r', unknownField: 1 }, '').length > 0)

  // render(): report, plus review when present; failure text names the tool.
  assert.deepEqual(toolDef.output.render({ topic: 't' }, { ok: true, report: 'REPORT' }), [
    { type: 'text', text: 'REPORT' },
  ])
  assert.deepEqual(toolDef.output.render({ topic: 't' }, { ok: true, report: 'REPORT', review: 'REVIEW' }), [
    { type: 'text', text: 'REPORT\n\nREVIEW' },
  ])
  assert.match(toolDef.output.render({ topic: 't' }, { ok: false, report: 'boom' })[0].text, /deep_research/)

  // Removed workflow APIs must not be touched; a logger-less ctx is fine.
  assert.equal(ctx.accessed.workflows, 0, 'plugin must not use ctx.workflows')
  assert.equal(ctx.accessed.workflowEngine, 0, 'plugin must not use ctx.workflowEngine')
})

// ── Test helper: install resolution / linking ────────────────────────────────

test('helper: link-deps resolves DSH_INSTALL_ROOT > DSH_INSTALL_DIR > PATH dsh (0.4) > legacy fallback and links idempotently', () => {
  const pick = result => ({ root: result.root, source: result.source })
  assert.deepEqual(
    pick(resolveDshInstallRoot({ DSH_INSTALL_ROOT: '/explicit/root', DSH_INSTALL_DIR: '/running/dsh' })),
    { root: resolve('/explicit/root'), source: 'DSH_INSTALL_ROOT' },
  )
  assert.deepEqual(
    pick(resolveDshInstallRoot({ DSH_INSTALL_DIR: '/running/dsh' })),
    { root: resolve('/running/dsh'), source: 'DSH_INSTALL_DIR' },
  )

  // PATH-derived: a `dsh` executable that belongs to the running 0.4 package is
  // accepted and its @deepseek-ai/dsh package root is derived from the package ancestry.
  const fromPath = resolveDshInstallRoot({}, { findDsh: () => installRoot })
  assert.equal(fromPath.source, 'PATH')
  assert.equal(fromPath.root, resolve(installRoot))
  assert.equal(fromPath.dshBinary, installRoot)
  assert.ok(
    fromPath.attempts.some(attempt => attempt.source === 'PATH' && attempt.version !== undefined && attempt.rejected === undefined),
    'the accepted PATH candidate records the package version',
  )

  // No dsh executable on PATH -> legacy fallback; attempts record the PATH miss and the fallback.
  const noPath = resolveDshInstallRoot({}, { findDsh: () => undefined })
  assert.deepEqual(pick(noPath), { root: FALLBACK_DSH_INSTALL_ROOT, source: 'fallback' })
  assert.ok(noPath.attempts.some(attempt => attempt.source === 'PATH' && /no dsh executable/.test(attempt.rejected)))
  assert.ok(noPath.attempts.some(attempt => attempt.source === 'fallback' && attempt.root === FALLBACK_DSH_INSTALL_ROOT))

  // A dsh executable belonging to a non-0.4 package (the legacy 0.2/0.3 install) is rejected.
  if (existsSync(join(FALLBACK_DSH_INSTALL_ROOT, 'package.json'))) {
    const legacy = JSON.parse(readFileSync(join(FALLBACK_DSH_INSTALL_ROOT, 'package.json'), 'utf8'))
    if (typeof legacy.version === 'string' && !/^0\.4\./.test(legacy.version)) {
      const rejected = resolveDshInstallRoot({}, { findDsh: () => FALLBACK_DSH_INSTALL_ROOT })
      assert.equal(rejected.source, 'fallback', 'an old dsh version on PATH must not win')
      assert.ok(
        rejected.attempts.some(attempt =>
          attempt.source === 'PATH'
          && typeof attempt.rejected === 'string'
          && attempt.rejected.includes(legacy.version)),
        'the rejected PATH candidate cites the version it found',
      )
    }
  }

  // Live PATH lookup: in this environment `dsh` on PATH is the running 0.4 npx install.
  const live = resolveDshInstallRoot({ PATH: process.env.PATH ?? '' })
  if (live.source === 'PATH') {
    assert.equal(realpathSync(live.root), realpathSync(installRoot), 'PATH-resolved dsh must be the running install')
    assert.ok(live.dshBinary !== undefined && live.attempts.some(attempt => attempt.source === 'PATH' && attempt.version !== undefined))
  } else {
    assert.ok(live.attempts.some(attempt => attempt.source === 'PATH'), 'the PATH lookup must be recorded even when it falls back')
  }

  // This run resolves the running 0.4 install (nested legacy or npx sibling layout).
  assert.notEqual(installSource, 'fallback', 'tests must run against the running install, not the legacy fallback')
  if (process.env.DSH_INSTALL_ROOT !== undefined && process.env.DSH_INSTALL_ROOT.trim().length > 0) {
    assert.equal(installSource, 'DSH_INSTALL_ROOT')
    assert.equal(installRoot, resolve(process.env.DSH_INSTALL_ROOT.trim()))
  } else if (process.env.DSH_INSTALL_DIR !== undefined && process.env.DSH_INSTALL_DIR.trim().length > 0) {
    assert.equal(installSource, 'DSH_INSTALL_DIR', 'default must follow the running DSH_INSTALL_DIR')
    assert.equal(installRoot, resolve(process.env.DSH_INSTALL_DIR.trim()))
  }
  assert.ok(existsSync(join(packagesRoot, 'dsh-tools', 'package.json')), `no dsh-tools under ${packagesRoot}`)
  assert.equal(resolvePackagesRoot(installRoot), packagesRoot, 'nested/sibling package layout must resolve')

  const first = ensureLinked()
  const second = ensureLinked()
  assert.equal(second.created.length, 0, 'ensureLinked must be idempotent (no links created twice)')
  assert.equal(second.replaced.length, 0, 'ensureLinked must not re-point already-correct links')
  assert.equal(second.existing.length, 4)
  assert.equal(first.created.length + first.replaced.length + first.existing.length, 4)
  const realPackagesRoot = realpathSync(packagesRoot)
  for (const link of second.existing) {
    const real = realpathSync(link)
    assert.ok(real.startsWith(realPackagesRoot + sep), `${link} resolves to ${real}, outside ${realPackagesRoot}`)
  }
})

// ── Test helper: fake seam guard ─────────────────────────────────────────────

test('helper: the fake 0.4 seam rejects legacy request/outputSchema specs', async () => {
  const ctx = createFakeContext()
  const signal = new AbortController().signal
  const base = {
    provider: 'spawn',
    label: 'x',
    delivery: 'caller',
    signal,
    prompt: [{ type: 'text', text: 'hi' }],
    parent: { id: 'p' },
  }
  await assert.rejects(
    ctx.subagents.startActivation({ ...base, request: { prompt: base.prompt, parent: base.parent } }),
    /request/,
    'a legacy request wrapper must be rejected',
  )
  await assert.rejects(
    ctx.subagents.startActivation({ ...base, outputSchema: { type: 'object' } }),
    /outputSchema/,
    'a legacy outputSchema key must be rejected',
  )
  assert.equal(ctx.activationCount, 0, 'legacy specs must never be published')
  assert.equal(ctx.legacySpecs.length, 2)
})

// ── Execute with an explicit question list ───────────────────────────────────

test('execute with questions: planner skipped, one researcher per question, synthesizer runs', async () => {
  const ctx = setup()
  ctx.script({
    label: RESEARCH_LABEL,
    respond: () => researcherResult({ confirmed: [{ claim: '证据甲', source: 'https://a.test', confidence: 'high' }] }),
  })
  ctx.script({ label: '综合', respond: () => textResult('综合报告MARK') })
  const exec = makeExec()

  const result = await runTool(tool(ctx), { topic: '测试主题', questions: '1. 问题甲\n2、问题乙' }, exec)

  assert.equal(result.ok, true)
  assert.equal(result.rounds, 1)
  assert.equal(result.subquestions, 2)
  assert.equal(result.completed, 2)
  assert.equal(result.failed, 0)
  assert.equal(result.skipped, 0)
  assert.equal(result.review, undefined)
  assertAccounting(result)
  assertOutputValid(ctx.tool, result)

  assert.equal(ctx.labelCount('规划'), 0, 'questions given -> planner must be skipped')
  assert.deepEqual(ctx.activationLabels(), ['研究·第1轮·1', '研究·第1轮·2', '综合'])

  assertActivationRequests(ctx, exec)
  const researchers = ctx.activations.filter(record => RESEARCH_LABEL.test(record.label))
  assert.equal(researchers.length, 2, 'exactly one researcher child per question')
  assert.ok(
    researchers.every(record => /一个\s*JSON\s*对象/.test(record.promptText)),
    'researchers are asked for one JSON object (0.4 has no outputSchema channel)',
  )
  assert.equal(researchers.filter(record => record.promptText.includes('问题甲')).length, 1)
  assert.equal(researchers.filter(record => record.promptText.includes('问题乙')).length, 1)
  assert.ok(researchers.every(record => !record.promptText.includes('1. 问题甲')))
  assert.ok(researchers.every(record => !record.promptText.includes('2、问题乙')))

  // Report structure from the contract: the synthesized report leads, the raw
  // evidence (with its own header) is appended as an appendix.
  assert.match(result.report, /^综合报告MARK/, 'the synthesized report leads the result')
  assert.match(result.report, /## 附录：原始证据状态/, 'the raw evidence is appended as an appendix')
  assert.ok(
    result.report.includes('# 测试主题 — 深度研究中间结果（证据状态）'),
    'the appendix carries the evidence header',
  )
  assert.match(result.report, /问题甲/)
  assert.match(result.report, /问题乙/)
  assert.match(result.report, /证据甲/)

  // render() must surface the report (no review requested).
  assert.equal(ctx.tool.output.render({ topic: '测试主题' }, result)[0].text, result.report)

  // Every activation is disposed exactly once once execute resolves.
  await waitFor(() => ctx.activations.every(record => record.disposed), { timeout: 500 })
  assert.equal(ctx.disposalCount, ctx.activations.length)
  assert.ok(ctx.activations.every(record => record.disposeCount === 1))
})

// ── Adaptive loop ────────────────────────────────────────────────────────────

test('adaptive loop: a high-priority gap becomes a second-round follow-up child', async () => {
  const ctx = setup()
  ctx.script({
    label: RESEARCH_LABEL,
    respond: record => record.promptText.includes('缺口ALPHA')
      ? researcherResult()
      : researcherResult({ gaps: [{ aspect: '缺口ALPHA', priority: 'high' }] }),
  })
  ctx.script({ label: '综合', respond: () => textResult('综合报告') })
  const exec = makeExec()

  const result = await runTool(tool(ctx), { topic: '测试主题', questions: '问题甲' }, exec)

  assert.equal(result.rounds, 2, 'a high-priority gap must trigger a second research round')
  assert.equal(result.subquestions, 2, 'the follow-up question is a research question')
  assert.equal(result.completed, 2)
  assert.equal(result.failed, 0)
  assert.equal(result.skipped, 0)
  assertAccounting(result)
  assertOutputValid(ctx.tool, result)

  assert.deepEqual(ctx.activationLabels(), ['研究·第1轮·1', '研究·第2轮·1', '综合'])
  const followUp = ctx.activations.find(record => record.label === '研究·第2轮·1')
  assert.match(followUp.promptText, /缺口ALPHA/, 'the follow-up prompt targets the reported gap')
  assert.match(followUp.promptText, /一个\s*JSON\s*对象/, 'the follow-up child is also asked for JSON')
  assert.match(result.report, /缺口ALPHA/, 'the follow-up question appears in the report')

  await waitFor(() => ctx.activations.every(record => record.disposed), { timeout: 500 })
  assert.equal(ctx.disposalCount, ctx.activations.length)
})

// ── Planner path ─────────────────────────────────────────────────────────────

test('planner path: JSON-in-text planner contract, blind-spot recon, answer space in report', async () => {
  const ctx = setup()
  // Fenced JSON: the planner prompt forbids fences, but the parser tolerates them.
  ctx.script({
    label: '规划',
    respond: () => plannerResult({
      scope: 'SCOPE_MARK_答案空间',
      dimensions: ['背景', '技术'],
      questions: [{ question: '规划问题P1', dimension: '背景', keywords: 'kw', acceptance: 'acc' }],
      coverage_gaps: ['盲区G1'],
    }, { mode: 'fenced' }),
  })
  ctx.script({ label: RESEARCH_LABEL, respond: () => researcherResult() })
  ctx.script({ label: '综合', respond: () => textResult('综合报告') })
  const exec = makeExec()

  const result = await runTool(tool(ctx), { topic: '规划主题', purpose: '支撑决策PURPOSE' }, exec)

  // The planner prompt carries the answer-space instructions + the JSON contract.
  assert.equal(ctx.labelCount('规划'), 1)
  const plannerRecord = ctx.activations.find(record => record.label === '规划')
  assert.match(plannerRecord.promptText, /规划主题/)
  assert.match(plannerRecord.promptText, /PURPOSE/, 'purpose is part of the answer-space definition')
  assertPromptAsksForJson(
    plannerRecord.promptText,
    ['scope', 'dimensions', 'questions', 'question', 'dimension', 'keywords', 'acceptance', 'coverage_gaps'],
    'planner',
  )
  assert.ok(!Object.hasOwn(plannerRecord.spec, 'outputSchema'), 'planner must not request outputSchema on 0.4')

  // coverage_gaps become blind-spot reconnaissance questions, in the same round.
  const researchers = ctx.activations.filter(record => RESEARCH_LABEL.test(record.label))
  assert.equal(researchers.length, 2, 'planned question + blind-spot recon')
  assert.ok(researchers.some(record => record.promptText.includes('规划问题P1')))
  assert.ok(
    researchers.some(record => record.promptText.includes('盲区G1') && record.promptText.includes('盲区假设')),
    'blind spot must be queued as a recon question, never silently dropped',
  )
  assert.equal(result.rounds, 1)
  assert.equal(result.subquestions, 2)
  assert.equal(result.completed, 2)
  assert.equal(result.skipped, 0)
  assertAccounting(result)
  assertOutputValid(ctx.tool, result)
  assertActivationRequests(ctx, exec)

  // The planner's answer space is preserved in the report.
  assert.match(result.report, /研究答案空间/)
  assert.match(result.report, /SCOPE_MARK_答案空间/)
  assert.match(result.report, /盲区G1/)

  await waitFor(() => ctx.activations.every(record => record.disposed), { timeout: 500 })
  assert.equal(ctx.disposalCount, ctx.activations.length)
})

// ── Concurrency bound ────────────────────────────────────────────────────────

test('maxParallel: 6 questions with maxParallel 2 never exceed 2 concurrent children but all get studied', async () => {
  const ctx = setup({ maxParallel: 2 })
  ctx.script({
    label: RESEARCH_LABEL,
    respond: async () => {
      // Hold the activation open so overlap is observable.
      await delay(10)
      return researcherResult({ confirmed: [{ claim: '结论', source: 'https://x.test', confidence: 'high' }] })
    },
  })
  ctx.script({ label: '综合', respond: () => textResult('综合报告') })
  const questions = ['问题1', '问题2', '问题3', '问题4', '问题5', '问题6'].join('\n')
  const exec = makeExec()

  const result = await runTool(tool(ctx), { topic: '并行主题', questions }, exec)

  assert.ok(ctx.highWater <= 2, `maxParallel violated: high-water was ${ctx.highWater}`)
  assert.equal(ctx.highWater, 2, 'the test must actually observe concurrency (2)')
  const researchers = ctx.activations.filter(record => RESEARCH_LABEL.test(record.label))
  assert.equal(researchers.length, 6, 'every question must be studied across rounds')
  for (const question of ['问题1', '问题2', '问题3', '问题4', '问题5', '问题6']) {
    assert.equal(researchers.filter(record => record.promptText.includes(question)).length, 1, `${question} researched once`)
  }
  assert.equal(result.rounds, 3, '6 questions at 2 per round take 3 rounds (depth 2 allows depth+1=3)')
  assert.equal(result.subquestions, 6)
  assert.equal(result.completed, 6)
  assert.equal(result.failed, 0)
  assert.equal(result.skipped, 0)
  assertAccounting(result)
  assertActivationRequests(ctx, exec)

  await waitFor(() => ctx.activations.every(record => record.disposed), { timeout: 500 })
  assert.equal(ctx.disposalCount, ctx.activations.length)
})

// ── Hard budget cap ──────────────────────────────────────────────────────────

test('maxTotalAgents: hard cap respected, remaining questions reported as skipped', async () => {
  const ctx = setup({ maxTotalAgents: 3 })
  ctx.script({ label: RESEARCH_LABEL, respond: () => researcherResult() })
  ctx.script({ label: '综合', respond: () => textResult('综合报告') })
  const questions = ['问题1', '问题2', '问题3', '问题4', '问题5', '问题6'].join('\n')
  const exec = makeExec()

  const result = await runTool(tool(ctx), { topic: '预算主题', questions }, exec)

  assert.ok(ctx.activations.length <= 3, `maxTotalAgents overrun: ${ctx.activations.length} activations started with cap 3`)
  assert.ok(result.skipped > 0, 'unconsumed questions must be reported as skipped, never silent')
  assert.equal(result.subquestions, 6)
  assert.equal(result.failed, 0)
  assert.equal(result.completed, 6 - result.skipped)
  assertAccounting(result)
  assert.equal(result.ok, true)
  assert.ok(result.report.length > 0)
  assertOutputValid(ctx.tool, result)
  assertActivationRequests(ctx, exec)

  const researchers = ctx.activations.filter(record => RESEARCH_LABEL.test(record.label))
  assert.equal(researchers.length, result.completed + result.failed, 'every started researcher is accounted for')
})

// ── Async seam ───────────────────────────────────────────────────────────────

test('seam: plugin awaits the Promise-returning startActivation and succeeds', async () => {
  // publicationDelayMs makes the helper return the activation only on a later
  // tick, exactly like SubagentRuntime.startActivation's Promise.
  const ctx = setup({}, { publicationDelayMs: 2 })
  ctx.script({ label: '规划', respond: () => plannerResult() })
  ctx.script({
    label: RESEARCH_LABEL,
    respond: () => researcherResult({ confirmed: [{ claim: '证据', source: 'https://s.test', confidence: 'high' }] }),
  })
  ctx.script({ label: '综合', respond: () => textResult('综合报告') })
  const exec = makeExec()

  const result = await runTool(tool(ctx), { topic: '异步 seam 主题' }, exec)

  assert.equal(result.ok, true, 'the run must succeed when startActivation returns a Promise')
  assert.deepEqual(ctx.activationLabels(), ['规划', '研究·第1轮·1', '综合'])
  assert.equal(ctx.activationCount, 3)
  assert.match(result.report, /综合报告/)
  assertActivationRequests(ctx, exec)
  await waitFor(() => ctx.activations.every(record => record.disposed), { timeout: 500 })
  assert.equal(ctx.disposalCount, ctx.activationCount, 'every activation disposed exactly once')
  assert.ok(ctx.activations.every(record => record.disposeCount === 1))
})

// ── Cancellation ─────────────────────────────────────────────────────────────

test('cancellation: abort mid-run rejects with the abort reason and disposes every activation', async () => {
  const ctx = setup({ maxParallel: 2 })
  ctx.script({ label: RESEARCH_LABEL, respond: () => DEFER })
  const controller = new AbortController()
  const abortReason = new Error('TEST_ABORT_REASON')
  const exec = makeExec({ signal: controller.signal })

  const unhandled = []
  const onUnhandled = error => unhandled.push(error)
  process.on('unhandledRejection', onUnhandled)
  try {
    const promise = runTool(tool(ctx), { topic: '取消主题', questions: '问题1\n问题2' }, exec)
    await waitFor(() => ctx.activations.length >= 1, { timeout: 1000, message: 'no child activation started' })
    assert.ok(ctx.activations.every(record => record.signal === controller.signal), 'signal forwarded to every child')

    controller.abort(abortReason)

    const outcome = await withTimeout(
      promise.then(value => ({ value }), error => ({ error })),
      2000,
      'deep_research did not settle after abort',
    )
    assert.ok(outcome.error !== undefined, 'the tool call must reject on abort, not resolve')
    assert.equal(outcome.error, abortReason, 'the tool call must reject with the abort reason')

    await waitFor(() => ctx.activations.every(record => record.disposed), {
      timeout: 1000,
      message: 'an activation was not disposed after abort',
    })
    assert.equal(ctx.disposalCount, ctx.activations.length)
    assert.ok(ctx.activations.every(record => record.disposeCount === 1), 'dispose() must not be called twice per activation')

    await delay(25) // let any stray unhandled rejection surface
    assert.deepEqual(unhandled, [], 'abort must not produce unhandled rejections')
  } finally {
    process.off('unhandledRejection', onUnhandled)
    ctx.disposeAll()
  }
})

test('cancellation during activation publication rejects with the abort reason', async () => {
  // The seam is still publishing the child when the abort lands: it cannot be
  // observed by an abort listener attached after `await startActivation`.
  const ctx = setup({ maxParallel: 1 }, { publicationDelayMs: 20 })
  ctx.script({ label: RESEARCH_LABEL, respond: () => DEFER })
  const controller = new AbortController()
  const abortReason = new Error('TEST_PUBLICATION_ABORT')
  const exec = makeExec({ signal: controller.signal })
  const abortTimer = setTimeout(() => controller.abort(abortReason), 5)

  const unhandled = []
  const onUnhandled = error => unhandled.push(error)
  process.on('unhandledRejection', onUnhandled)
  try {
    const outcome = await withTimeout(
      runTool(tool(ctx), { topic: '发布期取消', questions: '问题1' }, exec)
        .then(value => ({ value }), error => ({ error })),
      2000,
      'deep_research did not settle after abort-during-publication',
    )
    assert.ok(outcome.error !== undefined, 'abort during publication must reject the tool call')
    assert.equal(outcome.error, abortReason)

    await waitFor(() => ctx.activations.every(record => record.disposed), {
      timeout: 1000,
      message: 'activation published after abort was not disposed',
    })
    assert.equal(ctx.disposalCount, ctx.activationCount)
    assert.ok(ctx.activations.every(record => record.disposeCount === 1))
    await delay(25)
    assert.deepEqual(unhandled, [], 'abort during publication must not produce unhandled rejections')
  } finally {
    clearTimeout(abortTimer)
    process.off('unhandledRejection', onUnhandled)
    ctx.disposeAll()
  }
})

// ── Error isolation ──────────────────────────────────────────────────────────

test('error isolation: a failed researcher is marked failed while the report is still produced', async () => {
  const ctx = setup()
  ctx.script({
    label: RESEARCH_LABEL,
    respond: record => record.promptText.includes('问题ERR')
      ? errorResult('模拟失败')
      : researcherResult({ confirmed: [{ claim: '证据OK', source: 'https://ok.test', confidence: 'high' }] }),
  })
  ctx.script({ label: '综合', respond: () => textResult('综合报告') })

  const result = await runTool(tool(ctx), { topic: '错误主题', questions: '问题OK\n问题ERR' }, makeExec())

  assert.equal(result.ok, true, 'one failed child must not fail the whole tool call')
  assert.equal(result.completed, 1)
  assert.equal(result.failed, 1)
  assert.equal(result.skipped, 0)
  assert.equal(result.rounds, 1)
  assertAccounting(result)
  assertOutputValid(ctx.tool, result)
  assert.match(result.report, /问题ERR/, 'the failed question still gets a section')
  assert.match(result.report, /该子问题研究失败/, 'the section is marked failed')
  assert.match(result.report, /停止原因：error/, 'failure detail carries the stop reason')
  assert.match(result.report, /模拟失败/, 'failure detail carries the provider diagnostic')
  assert.match(result.report, /证据OK/, 'successful evidence is preserved')
  assert.equal(ctx.activations.find(record => record.label === '研究·第1轮·2').stopReason, 'error')
})

test('planner failure rejects the tool call and starts no research child', async () => {
  const ctx = setup()
  ctx.script({ label: '规划', respond: () => errorResult('planner boom') })

  await assert.rejects(runTool(tool(ctx), { topic: '规划失败主题' }, makeExec()), error => {
    assert.match(error.message, /规划/)
    assert.match(error.message, /停止原因：error/, 'the stop reason is appended')
    assert.match(error.message, /诊断：planner boom/, 'the diagnostic is appended')
    return true
  })
  assert.equal(ctx.labelCount('规划'), 1)
  assert.equal(ctx.activations.filter(record => RESEARCH_LABEL.test(record.label)).length, 0)
})

test('planner completed without a JSON object rejects the tool call', async () => {
  const ctx = setup()
  ctx.script({ label: '规划', respond: () => textResult('不是 JSON') })

  await assert.rejects(runTool(tool(ctx), { topic: '规划无结构' }, makeExec()), error => {
    assert.match(error.message, /规划/)
    assert.match(error.message, /结构化输出无效/, 'the parse error is appended')
    assert.match(error.message, /未找到可解析的 JSON 对象/)
    return true
  })
  assert.equal(ctx.activations.filter(record => RESEARCH_LABEL.test(record.label)).length, 0)
})

test('planner returning zero questions rejects', async () => {
  const ctx = setup()
  ctx.script({ label: '规划', respond: () => plannerResult({ questions: [] }) })

  await assert.rejects(runTool(tool(ctx), { topic: '规划零问题' }, makeExec()), /规划.*结构化子问题|结构化子问题/)
  assert.equal(ctx.activations.filter(record => RESEARCH_LABEL.test(record.label)).length, 0)
})

// ── JSON-in-text extraction variants ─────────────────────────────────────────

test('json extraction: bare, fenced and prose-wrapped researcher JSON are accepted', async () => {
  const variants = [
    { name: 'bare', options: { mode: 'bare' } },
    { name: 'bare-pretty', options: { mode: 'bare' }, pretty: true },
    { name: 'fenced', options: { mode: 'fenced', language: 'json' } },
    { name: 'fenced-no-lang', options: { mode: 'fenced', language: '' } },
    { name: 'prose', options: { mode: 'prose' } },
    { name: 'prose-fenced', options: { mode: 'fenced', language: 'json', prefix: '结果如下：\n', suffix: '\n结束。' } },
  ]
  for (const variant of variants) {
    const ctx = setup()
    ctx.script({
      label: RESEARCH_LABEL,
      respond: () => {
        const value = { confirmed: [{ claim: `证据-${variant.name}`, source: 'https://x.test', confidence: 'high' }], uncertain: [], gaps: [] }
        return structuredResult(value, {
          ...variant.options,
          ...(variant.pretty === true ? { jsonText: JSON.stringify(value, null, 2) } : {}),
        })
      },
    })
    ctx.script({ label: '综合', respond: () => textResult('综合报告') })

    const result = await runTool(tool(ctx), { topic: '提取主题', questions: '问题甲' }, makeExec())

    assert.equal(result.ok, true, `${variant.name}: run ok`)
    assert.equal(result.completed, 1, `${variant.name}: researcher JSON must be accepted`)
    assert.equal(result.failed, 0, `${variant.name}: no failed section`)
    assert.match(result.report, new RegExp(`证据-${variant.name}`), `${variant.name}: evidence rendered`)
    assert.equal(ctx.activations.find(r => RESEARCH_LABEL.test(r.label)).stopReason, 'completed')
  }
})

test('json extraction: braces and escaped quotes inside JSON strings are handled', async () => {
  const ctx = setup()
  const claim = '含 {花括号} 与 "引号" 以及 \\ 反斜杠 的结论'
  const source = 'https://x.test/a{b}/c?q="quoted"'
  ctx.script({
    label: RESEARCH_LABEL,
    respond: () => {
      const json = JSON.stringify({ confirmed: [{ claim, source, confidence: 'high' }], uncertain: [], gaps: [] })
      // Decoy brace group before the real object: the scan must skip it.
      return textResult('说明 {这不是 JSON} 以下是结果：\n' + json + '\n以上为全部内容。')
    },
  })
  ctx.script({ label: '综合', respond: () => textResult('综合报告') })

  const result = await runTool(tool(ctx), { topic: '转义主题', questions: '问题甲' }, makeExec())

  assert.equal(result.completed, 1, 'the balanced-brace scan must respect strings/escapes')
  assert.equal(result.failed, 0)
  assert.ok(result.report.includes(claim), 'claim with braces and escaped quotes survives intact')
  assert.ok(result.report.includes(source), 'source with braces and quotes survives intact')
})

test('json extraction: a non-object JSON root (array/null/scalar) is rejected', async () => {
  const cases = [
    { name: 'array-with-object', text: '[{"confirmed":[{"claim":"c","source":"s"}]}]', reason: /根节点必须是对象（实际为 array）/ },
    { name: 'array-of-scalars', text: '["confirmed","gaps"]', reason: /根节点必须是对象（实际为 array）/ },
    { name: 'null', text: 'null', reason: /根节点必须是对象（实际为 null）/ },
    { name: 'string', text: '"confirmed"', reason: /根节点必须是对象（实际为 string）/ },
    { name: 'number', text: '42', reason: /根节点必须是对象（实际为 number）/ },
    { name: 'boolean', text: 'true', reason: /根节点必须是对象（实际为 boolean）/ },
    { name: 'empty', text: '', reason: /最终回复为空/ },
  ]
  for (const testCase of cases) {
    const ctx = setup()
    ctx.script({ label: RESEARCH_LABEL, respond: () => textResult(testCase.text) })
    ctx.script({ label: '综合', respond: () => textResult('综合报告') })

    const result = await runTool(tool(ctx), { topic: '根节点主题', questions: '问题甲' }, makeExec())

    assert.equal(result.ok, true, `${testCase.name}: run ok`)
    assert.equal(result.completed, 0, `${testCase.name}: a non-object JSON root is not evidence`)
    assert.equal(result.failed, 1, `${testCase.name}: the question is a failed section`)
    assert.match(result.report, /该子问题研究失败/, `${testCase.name}: section marked failed`)
    assert.match(result.report, testCase.reason, `${testCase.name}: failure reason names the problem`)
    const record = ctx.activations.find(r => RESEARCH_LABEL.test(r.label))
    assert.equal(record.stopReason, 'completed', `${testCase.name}: child itself completed; parsing failed`)
  }
})

test('json extraction: a leading JSON array for the planner rejects the call', async () => {
  const ctx = setup()
  ctx.script({
    label: '规划',
    // A valid planner object wrapped in an array: whole-reply root is an array -> reject.
    respond: () => textResult('[{"scope":"S","dimensions":["d"],"questions":[{"question":"q","dimension":"d"}],"coverage_gaps":[]}]'),
  })

  await assert.rejects(runTool(tool(ctx), { topic: '规划数组主题' }, makeExec()), error => {
    assert.match(error.message, /规划/)
    assert.match(error.message, /根节点必须是对象（实际为 array）/)
    return true
  })
  assert.equal(ctx.activations.filter(record => RESEARCH_LABEL.test(record.label)).length, 0)
})

// ── Invalid schema payloads ──────────────────────────────────────────────────

test('invalid schema: researcher JSON missing a required field is isolated as a failed section', async () => {
  const ctx = setup()
  ctx.script({
    label: RESEARCH_LABEL,
    respond: record => record.promptText.includes('问题无效')
      // confirmed[].source is required by RESEARCHER_SCHEMA.
      ? structuredResult({ confirmed: [{ claim: '无来源结论' }], uncertain: [], gaps: [] })
      : researcherResult({ confirmed: [{ claim: '有效证据', source: 'https://ok.test', confidence: 'high' }] }),
  })
  ctx.script({ label: '综合', respond: () => textResult('综合报告') })

  const result = await runTool(tool(ctx), { topic: '无效 schema 主题', questions: '问题有效\n问题无效' }, makeExec())

  assert.equal(result.ok, true, 'schema-invalid child is isolated, not fatal')
  assert.equal(result.completed, 1)
  assert.equal(result.failed, 1)
  assert.equal(result.skipped, 0)
  assertAccounting(result)
  assertOutputValid(ctx.tool, result)
  assert.match(result.report, /该子问题研究失败/)
  assert.match(result.report, /结构化输出无效/)
  assert.match(result.report, /schema/)
  assert.match(result.report, /source/, 'the violation names the missing field')
  assert.match(result.report, /有效证据/, 'the valid sibling evidence is preserved')
})

test('invalid schema: planner JSON missing coverage_gaps rejects with the reason', async () => {
  const ctx = setup()
  ctx.script({
    label: '规划',
    respond: () => structuredResult({
      scope: 'S',
      dimensions: ['d'],
      questions: [{ question: 'q', dimension: 'd' }],
      // coverage_gaps intentionally absent: required by PLANNER_SCHEMA.
    }),
  })

  await assert.rejects(runTool(tool(ctx), { topic: '规划缺字段主题' }, makeExec()), error => {
    assert.match(error.message, /规划/)
    assert.match(error.message, /结构化输出无效/)
    assert.match(error.message, /coverage_gaps/)
    return true
  })
  assert.equal(ctx.activations.filter(record => RESEARCH_LABEL.test(record.label)).length, 0)
})

// ── Non-completed stop reasons ───────────────────────────────────────────────

test('non-completed stopReason: valid researcher JSON under max-tokens/refusal is a failed section', async () => {
  const ctx = setup()
  ctx.script({
    label: RESEARCH_LABEL,
    respond: record => researcherResult(
      { confirmed: [{ claim: '部分证据', source: 'https://s.test', confidence: 'high' }], uncertain: [], gaps: [] },
      { stopReason: record.promptText.includes('问题max') ? 'max-tokens' : 'refusal' },
    ),
  })
  ctx.script({ label: '综合', respond: () => textResult('综合报告') })

  const result = await runTool(tool(ctx), { topic: '停止原因主题', questions: '问题max\n问题refuse' }, makeExec())

  assert.equal(result.ok, true)
  assert.equal(result.completed, 0, 'valid JSON text under a non-completed stopReason is not evidence')
  assert.equal(result.failed, 2)
  assert.equal(result.skipped, 0)
  assertAccounting(result)
  assertOutputValid(ctx.tool, result)
  assert.match(result.report, /该子问题研究失败/)
  assert.match(result.report, /停止原因：max-tokens/)
  assert.match(result.report, /停止原因：refusal/)
  assert.deepEqual(
    ctx.activations.filter(record => RESEARCH_LABEL.test(record.label)).map(record => record.stopReason),
    ['max-tokens', 'refusal'],
  )
})

test('non-completed stopReason: planner refusal rejects even with valid JSON text', async () => {
  const ctx = setup()
  ctx.script({
    label: '规划',
    respond: () => plannerResult({}, { stopReason: 'refusal', diagnostic: 'policy decline' }),
  })

  await assert.rejects(runTool(tool(ctx), { topic: '拒绝主题' }, makeExec()), error => {
    assert.match(error.message, /规划/)
    assert.match(error.message, /停止原因：refusal/)
    assert.match(error.message, /诊断：policy decline/)
    return true
  })
  assert.equal(ctx.activations.filter(record => RESEARCH_LABEL.test(record.label)).length, 0)
})

// ── Flat 0.4 spec shape + prompt regression ──────────────────────────────────

test('flat seam specs: no request/outputSchema keys, parent and prompt at top level', async () => {
  const ctx = setup()
  ctx.script({ label: '规划', respond: () => plannerResult() })
  ctx.script({ label: RESEARCH_LABEL, respond: () => researcherResult() })
  ctx.script({ label: '综合', respond: () => textResult('综合报告') })
  ctx.script({ label: '审查', respond: () => textResult('审查意见') })
  const exec = makeExec()

  await runTool(tool(ctx), { topic: 'seam 形状主题', review: true }, exec)

  assert.deepEqual(ctx.activationLabels(), ['规划', '研究·第1轮·1', '综合', '审查'])
  assert.equal(ctx.activationCount, 4)
  assertActivationRequests(ctx, exec)
  for (const record of ctx.activations) {
    assert.ok(!Object.hasOwn(record.spec, 'request'), 'spec must not nest a legacy request object')
    assert.ok(!Object.hasOwn(record.spec, 'outputSchema'), 'spec must not carry outputSchema')
    assert.ok(!Object.hasOwn(record, 'request'), 'fake record has no request bucket')
    assert.equal(record.parent, exec.agent, 'parent is a top-level spec field')
    assert.deepEqual(record.prompt, [{ type: 'text', text: record.promptText }], 'prompt is a top-level spec field')
    assert.ok(!Object.hasOwn(record.spec, 'agentOptions'), 'no model override configured -> no agentOptions')
    // The fake activation handle mirrors dsh-subagent 0.4: { childId, name, messageId, result, dispose }.
    assert.deepEqual(Object.keys(record.activation).sort(), ['childId', 'dispose', 'messageId', 'name', 'result'])
    assert.equal(record.activation.childId, record.id)
    assert.equal(record.activation.name, record.name)
  }
})

test('prompts: planner and researcher ask for one JSON object with the role schema fields', async () => {
  const ctx = setup()
  ctx.script({ label: '规划', respond: () => plannerResult() })
  ctx.script({ label: RESEARCH_LABEL, respond: () => researcherResult() })
  ctx.script({ label: '综合', respond: () => textResult('综合报告') })

  await runTool(tool(ctx), { topic: '提示词主题' }, makeExec())

  const plannerPrompt = ctx.activations.find(record => record.label === '规划').promptText
  const researcherPrompt = ctx.activations.find(record => RESEARCH_LABEL.test(record.label)).promptText
  assertPromptAsksForJson(plannerPrompt, ['scope', 'dimensions', 'questions', 'question', 'dimension', 'keywords', 'acceptance', 'coverage_gaps'], 'planner')
  assertPromptAsksForJson(researcherPrompt, ['confirmed', 'claim', 'source', 'confidence', 'uncertain', 'point', 'reason', 'gaps', 'aspect', 'priority'], 'researcher')
  // No legacy structured-output tool instruction leaked into the 0.4 prompts.
  assert.ok(!/structured_output|outputSchema|结构化输出工具\s*提交/.test(plannerPrompt), 'planner prompt must not reference the removed structured-output tool')
  assert.ok(!/structured_output|outputSchema|结构化输出工具\s*提交/.test(researcherPrompt), 'researcher prompt must not reference the removed structured-output tool')
})

// ── Validation ───────────────────────────────────────────────────────────────

test('validation: blank topic and out-of-range depth are rejected before any activation', async () => {
  const ctx = setup()

  await assert.rejects(runTool(tool(ctx), { topic: '   ' }, makeExec()), /topic/)
  await assert.rejects(runTool(tool(ctx), { topic: 't', depth: 4 }, makeExec()), /dsh-deep-research:/)
  await assert.rejects(runTool(tool(ctx), { topic: 't', depth: 0 }, makeExec()), /dsh-deep-research:/)
  assert.equal(ctx.activations.length, 0, 'validation must happen before any child activation')
})

test('validation: execute without exec.agent rejects before any activation', async () => {
  const ctx = setup()
  const signal = new AbortController().signal

  await assert.rejects(ctx.tool.execute({ topic: 't' }, { signal }), /agent/)
  assert.equal(ctx.activations.length, 0)
})

test('questions parsing: leading "1." / "1、" numbering markers are stripped', async () => {
  const ctx = setup()
  ctx.script({ label: RESEARCH_LABEL, respond: () => researcherResult() })
  ctx.script({ label: '综合', respond: () => textResult('综合报告') })

  await runTool(tool(ctx), { topic: '解析主题', questions: '1. 问题甲\n2、问题乙\n\n   \n' }, makeExec())

  const researchers = ctx.activations.filter(record => RESEARCH_LABEL.test(record.label))
  assert.equal(researchers.length, 2, 'blank lines must not create questions')
  assert.ok(researchers.some(record => record.promptText.includes('问题甲')))
  assert.ok(researchers.some(record => record.promptText.includes('问题乙')))
  assert.ok(researchers.every(record => !record.promptText.includes('1. 问题甲')))
  assert.ok(researchers.every(record => !record.promptText.includes('2、问题乙')))
})

// ── synthesize / review flags ────────────────────────────────────────────────

test('review: true runs the reviewer and returns its text in result.review', async () => {
  const ctx = setup()
  ctx.script({ label: RESEARCH_LABEL, respond: () => researcherResult() })
  ctx.script({ label: '综合', respond: () => textResult('综合报告') })
  ctx.script({ label: '审查', respond: () => textResult('审查意见MARK') })

  const result = await runTool(tool(ctx), { topic: '审查主题', questions: '问题甲', review: true }, makeExec())

  assert.equal(ctx.labelCount('审查'), 1)
  assert.equal(typeof result.review, 'string')
  assert.match(result.review, /审查意见MARK/)
  assertOutputValid(ctx.tool, result)
  assert.equal(
    ctx.tool.output.render({ topic: '审查主题' }, result)[0].text,
    `${result.report}\n\n${result.review}`,
  )
})

test('synthesize: false skips the synthesizer and returns evidence only', async () => {
  const ctx = setup()
  ctx.script({
    label: RESEARCH_LABEL,
    respond: () => researcherResult({ confirmed: [{ claim: '证据甲', source: 'https://a.test', confidence: 'high' }] }),
  })

  const result = await runTool(tool(ctx), { topic: '证据主题', questions: '问题甲', synthesize: false }, makeExec())

  assert.equal(ctx.labelCount('综合'), 0, 'synthesize:false must not start a synthesizer child')
  assert.equal(result.ok, true)
  assert.equal(result.review, undefined)
  // Contract: without synthesis the evidence markdown itself is the report.
  assert.ok(result.report.startsWith('# 证据主题 — 深度研究中间结果（证据状态）'))
  assert.ok(!result.report.includes('## 附录：原始证据状态'), 'no appendix without a synthesized report')
  assert.match(result.report, /问题甲/)
  assert.match(result.report, /证据甲/)
  assertAccounting(result)
  assertOutputValid(ctx.tool, result)
})

// ── Config forwarding + validation ───────────────────────────────────────────

test('config: childProvider and role model overrides are forwarded in flat activation specs', async () => {
  const ctx = setup({
    childProvider: 'fork',
    plannerModel: 'planner-m',
    researcherModel: 'researcher-m',
    synthesizerModel: 'synth-m',
  })
  ctx.script({ label: '规划', respond: () => plannerResult() })
  ctx.script({ label: RESEARCH_LABEL, respond: () => researcherResult() })
  ctx.script({ label: '综合', respond: () => textResult('综合报告') })
  const exec = makeExec()

  await runTool(tool(ctx), { topic: '配置主题' }, exec)

  assertActivationRequests(ctx, exec, 'fork')
  const planner = ctx.activations.find(record => record.label === '规划')
  assert.equal(planner.model, 'planner-m')
  assert.deepEqual(planner.agentOptions, { model: 'planner-m' })
  assert.deepEqual(planner.spec.agentOptions, { model: 'planner-m' }, 'agentOptions.model is top-level in the spec')
  for (const record of ctx.activations.filter(item => RESEARCH_LABEL.test(item.label))) {
    assert.equal(record.model, 'researcher-m', 'research children use researcherModel')
    assert.deepEqual(record.spec.agentOptions, { model: 'researcher-m' })
  }
  const synth = ctx.activations.find(record => record.label === '综合')
  assert.equal(synth.model, 'synth-m')
  assert.deepEqual(synth.spec.agentOptions, { model: 'synth-m' })
})

test('config: reviewerModel falls back to synthesizerModel when unset', async () => {
  const ctx = setup({ synthesizerModel: 'synth-m' })
  ctx.script({ label: RESEARCH_LABEL, respond: () => researcherResult() })
  ctx.script({ label: '综合', respond: () => textResult('综合报告') })
  ctx.script({ label: '审查', respond: () => textResult('审查意见') })

  await runTool(tool(ctx), { topic: '回退主题', questions: '问题甲', review: true }, makeExec())

  const reviewer = ctx.activations.find(record => record.label === '审查')
  assert.equal(reviewer.model, 'synth-m')
  assert.deepEqual(reviewer.spec.agentOptions, { model: 'synth-m' })
  assert.equal(ctx.activations.find(record => record.label === '综合').model, 'synth-m')
})

test('Config validation: invalid maxParallel / maxTotalAgents are rejected before registration', () => {
  for (const config of [
    { maxParallel: 0 },
    { maxParallel: -1 },
    { maxParallel: 1.5 },
    { maxTotalAgents: 0 },
    { maxTotalAgents: -2 },
  ]) {
    const ctx = createFakeContext()
    assert.throws(
      () => plugin.apply(ctx, config),
      error => error instanceof Error && error.message.startsWith('dsh-deep-research:'),
      `expected a dsh-deep-research: error for ${JSON.stringify(config)}`,
    )
    assert.equal(ctx.registrations.length, 0, 'nothing may be registered when config is invalid')
  }
})

// ── Test helper: loud install-root diagnostics ───────────────────────────────

test('helper: a missing install candidate fails loudly citing every tried root', () => {
  const linkDepsCli = fileURLToPath(new URL('./helpers/link-deps.mjs', import.meta.url))
  // An explicit override that does not exist: ensureLinked must fail before touching links.
  const result = spawnSync(process.execPath, [linkDepsCli], {
    env: { ...process.env, DSH_INSTALL_ROOT: '/nonexistent/dsh-install', DSH_INSTALL_DIR: '' },
    encoding: 'utf8',
  })
  assert.notEqual(result.status, 0, 'a missing install candidate must exit non-zero')
  assert.match(result.stderr, /DSH package not found/)
  assert.match(result.stderr, /Install-root candidates tried:/)
  assert.match(result.stderr, /DSH_INSTALL_ROOT -> \/nonexistent\/dsh-install/)
  assert.match(result.stderr, /Set DSH_INSTALL_ROOT or DSH_INSTALL_DIR/)
})
