/**
 * Fake cordis context for offline unit tests of `@shmming/dsh-deep-research` on
 * DSH 0.4.0-rc.2.
 *
 * It provides exactly the two seams the plugin injects:
 *   - `ctx.tools.register(tool)`  — records the compiled tool definition.
 *   - `ctx.subagents.startActivation(spec)` — scripted child activations,
 *     modelled on the DSH 0.4 seam:
 *       * the spec is FLAT: `{ provider, label, delivery, signal, prompt, parent,
 *         agentOptions? }` — a legacy `request` wrapper or `outputSchema` key is
 *         rejected by the fake (guard: those were removed in 0.3.0-rc.4);
 *       * the call is async and returns `{ childId, name, messageId, result,
 *         dispose }` after a macrotask tick;
 *       * `result` is `{ stopReason, output: ContentBlock[], diagnostic? }` —
 *         there is no `structured` channel. Planner/researcher respond with ONE
 *         JSON object as their final assistant TEXT (see structuredResult).
 *
 * Scripts are matched by child label and/or prompt substring. A script supplies
 * the child's result directly, from a function (sync or async), or as {@link DEFER}
 * (result stays pending until dispose()/release — needed for cancellation tests).
 *
 * Recorded per activation: `provider`, `label`, `delivery`, `signal`, `prompt`,
 * `promptText`, `parent`, `agentOptions`, `model`, `spec`, `specKeys`, and after
 * settlement `stopReason` / `diagnostic` / `output` / `outputText`, plus
 * concurrency high-water (activations whose result has not settled) and per
 * activation disposal counts.
 *
 * No timers are left behind: deferred activations settle when disposed.
 */

/** Sentinel returned by a script to keep the activation's result pending. */
export const DEFER = Symbol.for('fake-context.defer')

/** Label pattern for research children: `研究·第<round>轮·<i>`. */
export const RESEARCH_LABEL = /^研究·第\d+轮·\d+$/

/** Promise-based sleep used to force observable overlap between activations. */
export function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

/**
 * Poll `predicate` until it is truthy or `timeout` elapses.
 * @param {() => boolean | Promise<boolean>} predicate
 * @param {{ timeout?: number, interval?: number, message?: string }} [options]
 */
export async function waitFor(predicate, options = {}) {
  const timeout = options.timeout ?? 1000
  const interval = options.interval ?? 5
  const deadline = Date.now() + timeout
  for (;;) {
    if (await predicate()) return
    if (Date.now() >= deadline) {
      throw new Error(options.message ?? `waitFor timed out after ${timeout}ms`)
    }
    await delay(interval)
  }
}

/**
 * Race a promise against a timeout so a broken implementation fails loudly
 * instead of hanging the test suite.
 * @template T
 * @param {Promise<T>} promise
 * @param {number} ms
 * @param {string} label
 * @returns {Promise<T>}
 */
export function withTimeout(promise, ms, label) {
  let timer
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label}: timed out after ${ms}ms`)), ms)
  })
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer))
}

/** Build a tool execution context (`exec`) with a real AbortSignal. */
export function makeExec(options = {}) {
  const controller = new AbortController()
  const signal = options.signal ?? controller.signal
  return {
    agent: Object.hasOwn(options, 'agent') ? options.agent : { id: 'fake-parent-agent' },
    signal,
    controller: options.signal === undefined ? controller : undefined,
  }
}

/** Invoke a registered tool definition through the real `defineTool` wrapper. */
export function runTool(tool, args, exec = makeExec()) {
  return tool.execute(args, exec)
}

/** Turn a plain string into the ContentBlock[] shape providers return. */
export function textBlocks(text) {
  return [{ type: 'text', text }]
}

/**
 * A text child result.
 * @param {string} text - final assistant text.
 * @param {{ stopReason?: string, diagnostic?: string, output?: Array<{type: string, text: string}> }} [options]
 */
export function textResult(text, options = {}) {
  return {
    stopReason: options.stopReason ?? 'completed',
    output: options.output ?? textBlocks(text),
    ...(options.diagnostic === undefined ? {} : { diagnostic: options.diagnostic }),
  }
}

/**
 * Wrap a JSON document the way a child might emit it in its final text.
 * @param {string} json - serialized JSON.
 * @param {{ mode?: 'bare' | 'fenced' | 'prose', language?: string, prefix?: string, suffix?: string }} [options]
 * @returns {string}
 */
export function wrapJsonText(json, options = {}) {
  const mode = options.mode ?? 'bare'
  if (mode === 'bare') return json
  if (mode === 'fenced') {
    const language = options.language ?? 'json'
    const prefix = options.prefix ?? ''
    const suffix = options.suffix ?? ''
    return prefix + '```' + language + '\n' + json + '\n```' + suffix
  }
  if (mode === 'prose') {
    const prefix = options.prefix ?? '以下是最终结果：\n'
    const suffix = options.suffix ?? '\n以上为全部内容。'
    return prefix + json + suffix
  }
  throw new TypeError(`fake structuredResult: unknown mode ${String(mode)}`)
}

/**
 * A successful structured-role child result: the JSON object is emitted as the
 * child's final assistant TEXT (DSH 0.4 has no `structured` channel).
 *
 * `mode` selects the text envelope the parser must tolerate:
 *   - `'bare'`   — `{...}` (default)
 *   - `'fenced'` — ```` ```json\n{...}\n``` ````
 *   - `'prose'`  — `前言\n{...}\n后记`
 * `stopReason` / `diagnostic` pass through so non-completed outcomes can be
 * scripted with an otherwise valid JSON payload.
 *
 * @param {unknown} value - the object to serialize as JSON.
 * @param {{
 *   mode?: 'bare' | 'fenced' | 'prose',
 *   language?: string,
 *   prefix?: string,
 *   suffix?: string,
 *   jsonText?: string,
 *   stopReason?: string,
 *   diagnostic?: string,
 * }} [options]
 */
export function structuredResult(value, options = {}) {
  const json = options.jsonText ?? JSON.stringify(value)
  return textResult(wrapJsonText(json, options), options)
}

/**
 * A failed child result (default stopReason `'error'`); for other non-completed
 * stop reasons pass `{ stopReason: 'max-tokens' | 'refusal' | 'aborted' }`.
 * @param {string} [diagnostic]
 * @param {{ stopReason?: string, output?: Array<{type: string, text: string}> }} [options]
 */
export function errorResult(diagnostic, options = {}) {
  return {
    stopReason: options.stopReason ?? 'error',
    output: options.output ?? [],
    ...(diagnostic === undefined ? {} : { diagnostic }),
  }
}

/** Legacy spec keys removed from the 0.4 seam; the fake rejects them. */
const LEGACY_SPEC_KEYS = ['request', 'outputSchema']

/**
 * Create a fake cordis context.
 * @param {{
 *   logger?: boolean,
 *   defaultText?: string,
 *   publicationDelayMs?: number,
 * }} [options] - `logger: true` adds a recording `ctx.logger`; by default no
 *   logger exists at all, which the implementation must tolerate. The seam is
 *   modelled faithfully as async: `startActivation` resolves after a tick (the
 *   real `SubagentRuntime.startActivation` returns `Promise<SubagentActivation>`).
 */
export function createFakeContext(options = {}) {
  const publicationDelayMs = options.publicationDelayMs ?? 1
  /** @type {Array<Record<string, unknown>>} */
  const registrations = []
  /** @type {any[]} */
  const activations = []
  /** @type {any[]} */
  const scripts = []
  /** @type {any[]} */
  const events = []
  /** @type {any[]} */
  const logs = []
  /** @type {any[]} */
  const legacySpecs = []
  const accessed = { workflows: 0, workflowEngine: 0 }

  let active = 0
  let highWater = 0
  let activationSeq = 0

  const matchScript = (script, record) => {
    if (script.provider !== undefined && script.provider !== record.provider) return false
    if (script.label !== undefined) {
      const matched = typeof script.label === 'string'
        ? script.label === record.label
        : script.label instanceof RegExp && script.label.test(record.label)
      if (!matched) return false
    }
    if (script.promptIncludes !== undefined) {
      const needles = Array.isArray(script.promptIncludes) ? script.promptIncludes : [script.promptIncludes]
      if (!needles.every(needle => record.promptText.includes(needle))) return false
    }
    return true
  }

  /** Default result when no script matches: role-aware, never hangs the run. */
  const defaultResult = (record) => {
    if (record.label === '规划') {
      return structuredResult({
        scope: '默认答案空间',
        dimensions: ['默认维度'],
        questions: [{ question: '默认问题', dimension: '默认维度' }],
        coverage_gaps: [],
      })
    }
    if (RESEARCH_LABEL.test(record.label)) {
      return structuredResult({
        confirmed: [{ claim: '默认结论', source: 'https://example.test/default', confidence: 'high' }],
        uncertain: [],
        gaps: [],
      })
    }
    return textResult(options.defaultText ?? '默认子代理文本输出')
  }

  const startActivation = async (spec) => {
    if (spec === null || typeof spec !== 'object' || Array.isArray(spec)) {
      throw new TypeError('fake startActivation requires an activation spec object')
    }
    // DSH 0.4 guard: the old { request: {...} } wrapper and outputSchema were
    // removed by the 0.3.0-rc.4 seam change. Reject them loudly so a regression
    // to the 0.2/0.3 seam fails every run instead of being silently tolerated.
    for (const key of LEGACY_SPEC_KEYS) {
      if (Object.hasOwn(spec, key)) {
        legacySpecs.push({ key, spec })
        throw new TypeError(
          `fake startActivation: DSH 0.4 takes a flat spec; legacy "${key}" key is not allowed `
          + '(removed in dsh-subagent 0.4 — pass prompt/parent/agentOptions at top level)',
        )
      }
    }
    if (typeof spec.provider !== 'string') throw new TypeError('fake startActivation: spec.provider must be a string')
    if (typeof spec.label !== 'string') throw new TypeError('fake startActivation: spec.label must be a string')
    if (!Array.isArray(spec.prompt)) throw new TypeError('fake startActivation: spec.prompt must be a ContentBlock[]')
    // The real seam publishes the child asynchronously; a synchronous fake would
    // mask an implementation that forgets to `await`. Always yield a macrotask.
    await delay(publicationDelayMs)

    const seq = ++activationSeq
    const id = `fake-child-${seq}`
    const name = typeof spec.name === 'string' && spec.name.length > 0 ? spec.name : id
    const messageId = `fake-message-${seq}`
    const prompt = spec.prompt
    const record = {
      id,
      seq,
      name,
      messageId,
      provider: spec.provider,
      label: spec.label,
      delivery: spec.delivery,
      signal: spec.signal,
      prompt,
      promptText: prompt
        .filter(block => block?.type === 'text')
        .map(block => block.text ?? '')
        .join('\n'),
      parent: spec.parent,
      agentOptions: spec.agentOptions,
      model: spec.agentOptions?.model,
      spec,
      specKeys: Object.keys(spec),
      startedAt: Date.now(),
      result: undefined,
      activation: undefined,
      settled: false,
      settledAt: undefined,
      disposed: false,
      disposeCount: 0,
      stopReason: undefined,
      diagnostic: undefined,
      output: undefined,
      outputText: undefined,
      response: undefined,
    }

    let resolveResult
    let rejectResult
    const resultPromise = new Promise((resolve, reject) => {
      resolveResult = resolve
      rejectResult = reject
    })
    record.result = resultPromise
    record.release = (value) => {
      if (record.settled) return
      resolveResult(value)
    }
    record.fail = (error) => {
      if (record.settled) return
      rejectResult(error)
    }

    const settle = (value) => {
      if (record.settled) return false
      record.settled = true
      record.settledAt = Date.now()
      record.stopReason = value?.stopReason
      record.diagnostic = value?.diagnostic
      record.output = value?.output
      record.outputText = Array.isArray(value?.output)
        ? value.output.filter(block => block?.type === 'text').map(block => block.text ?? '').join('')
        : undefined
      active -= 1
      events.push({ type: 'settle', id: record.id, label: record.label, value })
      return true
    }
    resultPromise.then(
      value => settle(value),
      () => settle(undefined),
    )

    active += 1
    if (active > highWater) highWater = active
    activations.push(record)
    events.push({ type: 'start', id: record.id, label: record.label })

    const matching = scripts.filter(script => matchScript(script, record))
    // Later scripts override earlier ones for the same child.
    const script = matching.length > 0 ? matching[matching.length - 1] : undefined
    const respond = script === undefined ? defaultResult : script.respond

    const settleFromScript = async () => {
      try {
        const outcome = typeof respond === 'function' ? await respond(record) : respond
        if (outcome === DEFER) return
        record.response = outcome ?? defaultResult(record)
        record.release(record.response)
      } catch (error) {
        record.response = { stopReason: 'error', output: [], diagnostic: String(error?.message ?? error) }
        record.release(record.response)
      }
    }
    void settleFromScript()

    // DSH 0.4 activation handle: { childId, name, messageId?, result, dispose }.
    const activation = {
      childId: record.id,
      name: record.name,
      messageId: record.messageId,
      result: resultPromise,
      dispose: async () => {
        record.disposeCount += 1
        if (record.disposed) return
        record.disposed = true
        events.push({ type: 'dispose', id: record.id, label: record.label })
        // A real provider's dispose() tears the child down and settles its run
        // (aborted); a deferred script must do the same or the caller's
        // `await activation.result` could never resume.
        record.release({ stopReason: 'aborted', output: [] })
        await Promise.resolve()
      },
    }
    record.activation = activation
    return activation
  }

  const ctx = {
    tools: {
      register(tool) {
        registrations.push(tool)
        events.push({ type: 'register', name: tool?.name })
        return () => {
          const index = registrations.indexOf(tool)
          if (index >= 0) registrations.splice(index, 1)
        }
      },
    },
    subagents: {
      startActivation,
    },
    registrations,
    activations,
    events,
    logs,
    legacySpecs,
    accessed,
    /** Register a scripted child responder. */
    script(matcher, respond) {
      const entry = matcher instanceof RegExp || typeof matcher === 'string'
        ? { label: matcher, respond }
        : { ...matcher }
      if (entry.respond === undefined) throw new TypeError('fake ctx.script requires a respond value or function')
      scripts.push(entry)
      return entry
    },
    /** First (and normally only) registered tool definition. */
    get tool() {
      return registrations[0]
    },
    get highWater() {
      return highWater
    },
    get activeCount() {
      return active
    },
    get activationCount() {
      return activations.length
    },
    get disposalCount() {
      return activations.reduce((sum, record) => sum + record.disposeCount, 0)
    },
    labelCount(label) {
      return activations.filter(record => record.label === label).length
    },
    activationLabels() {
      return activations.map(record => record.label)
    },
    /** Release any still-pending fake result (test cleanup only; not counted). */
    disposeAll() {
      for (const record of activations) {
        if (!record.settled) record.release({ stopReason: 'aborted', output: [] })
      }
    },
  }

  Object.defineProperty(ctx, 'workflows', {
    configurable: true,
    enumerable: false,
    get() {
      accessed.workflows += 1
      return undefined
    },
  })
  Object.defineProperty(ctx, 'workflowEngine', {
    configurable: true,
    enumerable: false,
    get() {
      accessed.workflowEngine += 1
      return undefined
    },
  })

  if (options.logger === true) {
    ctx.logger = {
      debug: (...args) => logs.push(['debug', ...args]),
      info: (...args) => logs.push(['info', ...args]),
      warn: (...args) => logs.push(['warn', ...args]),
      error: (...args) => logs.push(['error', ...args]),
    }
  }

  return ctx
}
