#!/usr/bin/env node
/**
 * javue audit scanner.
 *
 * Deterministic, read-only scan of a Java/Spring Boot + Vue repository. It
 * reports only patterns it can point at: every finding carries file, line, and
 * a short evidence line. The scanner is the floor for the `java-vue-audit`
 * skill; semantic review adds what static rules cannot see.
 *
 * Usage:
 *   node scripts/audit-scan.mjs [--root <dir>] [--format json|markdown]
 *                               [--severity <level>] [--category <code>]
 *                               [--max-findings <n>] [--help]
 *
 * Exit codes: 0 = scan completed (findings may exist); 2 = usage/root error.
 */

import { statSync } from 'node:fs'
import { basename, resolve } from 'node:path'

import { detectStack } from './lib/detect.mjs'
import {
  SEVERITY_ORDER,
  UsageError,
  clip,
  compareFindings,
  countMatches,
  evidenceAt,
  lineAt,
  matchBrace,
  matchParen,
  mdCell,
  parseArgs,
  readText,
  stripComments,
  walkFiles,
} from './lib/util.mjs'

const CATEGORIES = ['BUG', 'SEC', 'PERF', 'ARCH', 'MAIN', 'TEST', 'FE', 'X']
const SEVERITIES = ['critical', 'high', 'medium', 'low', 'info']

/**
 * Rule catalog. The same ids are documented in
 * `assets/skills/java-vue-audit/references/rules.md`; keep both in sync.
 */
const RULES = {
  JV001: {
    title: 'Controller depends on a repository directly',
    severity: 'high',
    category: 'ARCH',
    confidence: 'high',
    message: 'The web layer bypasses the application/domain boundary and couples HTTP to persistence.',
    dddImpact: 'Breaks the interfaces → application → domain dependency direction.',
    refactorHint: 'Introduce an application query/command handler; the controller calls that handler only.',
    verify: 'Confirm it is not an intentionally thin read-only endpoint outside the DDD boundary.',
  },
  JV002: {
    title: 'Business logic lives in the controller',
    severity: 'high',
    category: 'ARCH',
    confidence: 'medium',
    message: 'A controller method contains branching and a substantial body, so a use case is implemented in the web layer.',
    dddImpact: 'Use-case orchestration and domain rules never reach the application/domain layers.',
    refactorHint: 'Extract a command/query handler; keep binding, validation, and response mapping in the controller.',
    verify: 'Read the method: if it only maps/validates and delegates, it is not this finding.',
  },
  JV003: {
    title: 'God service / oversized class',
    severity: 'medium',
    category: 'MAIN',
    confidence: 'high',
    message: 'The class owns too much behaviour, which makes tests slow and changes risky.',
    dddImpact: 'Multiple use cases and likely multiple contexts are fused into one class.',
    refactorHint: 'Split by use case into application handlers; move rules into aggregates/domain services.',
    verify: 'Check the size threshold against the method count; a generated class can be legitimately large.',
  },
  JV004: {
    title: 'Long method',
    severity: 'low',
    category: 'MAIN',
    confidence: 'high',
    message: 'The method exceeds 80 lines, so one change requires re-reading many concerns.',
    dddImpact: 'Usually mixes orchestration, rules, and persistence in one block.',
    refactorHint: 'Extract intention-named private methods, then move business parts into the domain.',
    verify: 'Confirm the lines are logic, not a long literal/annotation or generated data.',
  },
  JV005: {
    title: 'Field injection used for a dependency',
    severity: 'medium',
    category: 'MAIN',
    confidence: 'high',
    message: 'Field injection hides required dependencies and prevents plain-unit-test construction.',
    dddImpact: 'Makes application/domain services harder to test in isolation.',
    refactorHint: 'Use constructor injection with final fields; keep one constructor.',
    verify: 'A framework-managed field that is genuinely optional may be intentional.',
  },
  JV006: {
    title: 'Persistence entity at the HTTP boundary',
    severity: 'high',
    category: 'ARCH',
    confidence: 'high',
    message: 'An @Entity type is imported or referenced by the web layer, leaking persistence into the API contract.',
    dddImpact: 'The aggregate/entity is serialised as an API contract; invariants and schema become coupled.',
    refactorHint: 'Map the entity to a response DTO in the interfaces layer; never serialise the entity.',
    verify: 'Check whether the referenced type is an entity or a DTO that merely has a similar name.',
  },
  JV007: {
    title: 'Exception swallowed',
    severity: 'high',
    category: 'BUG',
    confidence: 'high',
    message: 'A catch block logs or ignores the failure without rethrowing or handling it, hiding errors.',
    dddImpact: 'Domain/application failures disappear before reaching the boundary.',
    refactorHint: 'Translate to a domain/application error or rethrow; log with context once at the boundary.',
    verify: 'Empty cleanup catches for close() may be acceptable; check the resource lifecycle.',
  },
  JV008: {
    title: 'System.out / printStackTrace instead of logging',
    severity: 'low',
    category: 'MAIN',
    confidence: 'high',
    message: 'Direct console output bypasses the logging pipeline and loses correlation/levels.',
    dddImpact: 'Observability gap: failures are not traceable per use case.',
    refactorHint: 'Use the project logging facade with context; let the boundary handle user-facing errors.',
    verify: 'CLI tooling may legitimately print to stdout.',
  },
  JV009: {
    title: 'SQL built by string concatenation',
    severity: 'critical',
    category: 'SEC',
    confidence: 'high',
    message: 'A SQL statement is concatenated with values, opening SQL injection and preventing plan reuse.',
    dddImpact: 'Persistence concerns leak into application code and bypass repository adapters.',
    refactorHint: 'Use parameter binding/MyBatis #{}; move the query into the infrastructure adapter.',
    verify: 'Concatenation of trusted static fragments only (no user value) is lower risk.',
  },
  JV010: {
    title: 'SELECT * query',
    severity: 'low',
    category: 'PERF',
    confidence: 'high',
    message: 'SELECT * transfers columns the caller does not need and breaks on schema change.',
    dddImpact: 'The adapter leaks table shape instead of exposing an explicit read model.',
    refactorHint: 'Project only the columns the read model needs.',
    verify: 'A diagnostic/importer query may intentionally need all columns.',
  },
  JV011: {
    title: 'Domain layer imports a framework',
    severity: 'high',
    category: 'ARCH',
    confidence: 'high',
    message: 'A domain package imports Spring/JPA/Jackson/MyBatis, coupling business rules to infrastructure.',
    dddImpact: 'Destroys the inward dependency rule; domain cannot be tested without the framework.',
    refactorHint: 'Move framework annotations/types to infrastructure adapters; keep domain POJOs/records.',
    verify: 'Check whether the package is truly domain (not a DTO/entity package named domain).',
  },
  JV012: {
    title: 'Hardcoded credential or secret',
    severity: 'critical',
    category: 'SEC',
    confidence: 'high',
    message: 'A secret-looking literal is committed in source or configuration.',
    dddImpact: 'Configuration security is outside the domain, but the leak blocks safe deployment.',
    refactorHint: 'Move to env/secret manager; rotate the exposed value; add a config check.',
    verify: 'Exclude placeholders and local-default passwords deliberately documented for dev.',
  },
  JV013: {
    title: 'Permissive CORS configuration',
    severity: 'medium',
    category: 'SEC',
    confidence: 'high',
    message: 'Wildcard CORS with credentials or for authenticated APIs exposes cross-origin data.',
    dddImpact: 'Boundary security weakened; the API can be called from any origin.',
    refactorHint: 'Allow explicit trusted origins per environment; never combine wildcard with credentials.',
    verify: 'Public read-only APIs may intentionally be CORS-open.',
  },
  JV014: {
    title: 'Legacy date API',
    severity: 'low',
    category: 'MAIN',
    confidence: 'high',
    message: 'SimpleDateFormat/Date/Calendar are mutable or not thread-safe; use java.time.',
    dddImpact: 'Domain invariants around time become fragile; formatting leaks into domain code.',
    refactorHint: 'Use java.time (Instant/LocalDate/Duration) and inject a Clock for testability.',
    verify: 'A legacy library boundary may force the old type; isolate the conversion.',
  },
  JV015: {
    title: 'TODO/FIXME markers',
    severity: 'info',
    category: 'MAIN',
    confidence: 'high',
    message: 'Unresolved markers indicate deferred decisions or known defects.',
    dddImpact: 'Often marks an incomplete boundary or missing test.',
    refactorHint: 'Convert to an issue with owner and remove the marker, or resolve it now.',
    verify: 'Markers in vendored/generated code can be ignored.',
  },
  JV016: {
    title: '@RequestBody without @Valid',
    severity: 'medium',
    category: 'BUG',
    confidence: 'high',
    message: 'The request body is accepted without bean validation, so invalid input reaches the application.',
    dddImpact: 'Invariants are enforced late or not at all; adapters must defend themselves.',
    refactorHint: 'Add @Valid and explicit constraints; keep cross-field rules in the aggregate.',
    verify: 'Custom argument resolvers may validate elsewhere.',
  },
  JV017: {
    title: 'Repository call inside a loop (N+1)',
    severity: 'medium',
    category: 'PERF',
    confidence: 'medium',
    message: 'A repository/DAO call is executed per iteration, producing N+1 queries.',
    dddImpact: 'Read-model assembly happens in application code instead of one intentional query.',
    refactorHint: 'Batch-load by ids, use a join/fetch query, or a dedicated read port.',
    verify: 'The loop may iterate a tiny fixed set; confirm with query logging.',
  },
  JV018: {
    title: '@Transactional on a private/protected method',
    severity: 'medium',
    category: 'BUG',
    confidence: 'high',
    message: 'Spring proxies do not apply transactions to non-public methods, so the annotation silently does nothing.',
    dddImpact: 'The use-case transaction boundary is ineffective; partial writes can persist.',
    refactorHint: 'Put @Transactional on the public application handler method.',
    verify: 'Self-invocation through a proxy may still be intentional but is fragile.',
  },
  JV019: {
    title: 'Anemic entity',
    severity: 'low',
    category: 'ARCH',
    confidence: 'medium',
    message: 'The entity has fields and accessors but no behaviour, so invariants must be enforced elsewhere.',
    dddImpact: 'Domain model carries data but not rules; logic drifts into services/controllers.',
    refactorHint: 'Move invariant-preserving operations onto the aggregate; make setters intentional.',
    verify: 'A read-model/DTO with @Entity may be a deliberate mapping shortcut.',
  },
  JV020: {
    title: 'Reverse layer dependency',
    severity: 'low',
    category: 'ARCH',
    confidence: 'medium',
    message: 'A lower layer imports a higher layer (e.g. entity/model importing repository or controller).',
    dddImpact: 'Violates the dependency rule and creates cycles.',
    refactorHint: 'Invert with a domain port or move the shared type to the correct layer.',
    verify: 'Check whether the import is a test-only helper or a shared primitive.',
  },
  JV021: {
    title: 'javax.* import in a Spring Boot 3 project',
    severity: 'high',
    category: 'BUG',
    confidence: 'high',
    message: 'Spring Boot 3 migrated to jakarta.*; javax.* servlet/persistence imports fail at compile or runtime.',
    dddImpact: 'Blocks the upgrade path and often signals unfinished migration.',
    refactorHint: 'Replace javax.* with jakarta.* (servlet, validation, persistence) and re-run the build.',
    verify: 'Some libraries still package javax annotations; check the dependency documentation.',
  },
  JV022: {
    title: 'MyBatis ${} substitution',
    severity: 'critical',
    category: 'SEC',
    confidence: 'high',
    message: 'MyBatis resolves ${} by string substitution, not parameter binding, enabling SQL injection.',
    dddImpact: 'Persistence adapter bypasses typed parameters and exposes SQL structure.',
    refactorHint: 'Use #{} for values; whitelist identifiers for dynamic column/table names.',
    verify: 'A trusted constant identifier may be acceptable, but must be whitelisted.',
  },
  JV023: {
    title: 'Map<String, Object> API contract',
    severity: 'info',
    category: 'ARCH',
    confidence: 'high',
    message: 'An untyped map crosses the HTTP boundary, so the contract is invisible to clients and compilers.',
    dddImpact: 'No explicit response model; frontend/backend contract drift is inevitable.',
    refactorHint: 'Return a typed response record/DTO, even for small payloads.',
    verify: 'Generic admin/debug endpoints may intentionally accept maps.',
  },
  JV024: {
    title: '@RequestMapping without an HTTP method',
    severity: 'info',
    category: 'SEC',
    confidence: 'medium',
    message: 'The handler accepts every HTTP method, widening the attack surface unintentionally.',
    dddImpact: 'No effect on domain boundaries, but weakens the interface contract.',
    refactorHint: 'Use @GetMapping/@PostMapping or set method = RequestMethod.X explicitly.',
    verify: 'Class-level @RequestMapping paths are fine; this checks handler methods only.',
  },
  FE001: {
    title: 'Options API in a Vue 3 project',
    severity: 'medium',
    category: 'MAIN',
    confidence: 'high',
    message: 'The component uses the Options API while the project targets Vue 3, splitting the codebase into two idioms.',
    dddImpact: 'Logic reuse across a domain module becomes harder; behaviour is trapped in component options.',
    refactorHint: 'Convert to <script setup lang="ts"> with composables; migrate one component per slice.',
    verify: 'Legacy components may be intentionally deferred; announce a migration order.',
  },
  FE002: {
    title: 'Direct HTTP call inside a component/view',
    severity: 'high',
    category: 'ARCH',
    confidence: 'high',
    message: 'The component calls axios/fetch directly, bypassing the domain API layer (the frontend ACL).',
    dddImpact: 'URLs, DTO mapping, and error handling leak into presentation; contract drift is unmanaged.',
    refactorHint: 'Move the call into domains/<context>/api with typed functions; components consume that API.',
    verify: 'A tiny prototype page may call fetch directly; check the project convention.',
  },
  FE003: {
    title: 'v-html binding',
    severity: 'high',
    category: 'SEC',
    confidence: 'high',
    message: 'v-html renders raw HTML; user-controlled content becomes an XSS vector.',
    dddImpact: 'Presentation trusts unvalidated input directly.',
    refactorHint: 'Render text with interpolation; sanitise with a maintained library if HTML is required.',
    verify: 'Static, build-time HTML may be safe; trace the value source.',
  },
  FE004: {
    title: 'Oversized Vue component',
    severity: 'medium',
    category: 'MAIN',
    confidence: 'high',
    message: 'The component exceeds 400 lines, mixing layout, state, and business behaviour.',
    dddImpact: 'A view owns behaviour that belongs in composables/store/domain API.',
    refactorHint: 'Split presentational components; extract composables and API calls first.',
    verify: 'Large but purely declarative templates can be acceptable.',
  },
  FE005: {
    title: 'v-for without a stable key',
    severity: 'medium',
    category: 'BUG',
    confidence: 'high',
    message: 'Rendering a list without :key causes incorrect reuse and stale DOM state.',
    dddImpact: 'Presentation bug, no domain impact.',
    refactorHint: 'Use a stable domain id as :key.',
    verify: 'The key may be provided on a nested element; check the whole tag.',
  },
  FE006: {
    title: 'v-if and v-for on the same element',
    severity: 'medium',
    category: 'MAIN',
    confidence: 'high',
    message: 'Vue evaluates v-for before v-if on the same node, so the condition runs per item and intent is ambiguous.',
    dddImpact: 'Presentation logic confusion; filtering should happen in the computed layer.',
    refactorHint: 'Filter in a computed property or wrap the loop in a <template v-if>.',
    verify: '',
  },
  FE007: {
    title: 'Vue.set/$set in a Vue 3 project',
    severity: 'high',
    category: 'BUG',
    confidence: 'high',
    message: 'Vue 3 reactivity does not require Vue.set; the API is removed for arrays and unsupported in many builds.',
    dddImpact: 'State updates silently fail after upgrade.',
    refactorHint: 'Use reactive/ref assignment; replace Vue.set with a normal property update.',
    verify: '',
  },
  FE008: {
    title: 'Vue 2 filters in a Vue 3 project',
    severity: 'medium',
    category: 'MAIN',
    confidence: 'high',
    message: 'Filters are removed in Vue 3, so templates using them fail.',
    dddImpact: 'Formatting logic must move to computed/composable utilities.',
    refactorHint: 'Replace filters with computed properties or formatting functions.',
    verify: '',
  },
  FE009: {
    title: 'Explicit any in TypeScript',
    severity: 'low',
    category: 'MAIN',
    confidence: 'high',
    message: 'Explicit any disables the type checker at a boundary where contract drift matters.',
    dddImpact: 'Weakens the API/DTO contract and hides nullability.',
    refactorHint: 'Use unknown + narrowing, a typed DTO, or a generic with a constraint.',
    verify: '',
  },
  FE010: {
    title: 'Hardcoded absolute API base URL',
    severity: 'medium',
    category: 'MAIN',
    confidence: 'medium',
    message: 'An absolute backend URL is embedded in frontend source instead of environment configuration.',
    dddImpact: 'The API layer cannot adapt per environment; deployment coupling.',
    refactorHint: 'Read base URL from import.meta.env / a single http client module.',
    verify: 'A documentation/demo URL may be intentional.',
  },
  FE011: {
    title: 'console/debugger left in source',
    severity: 'low',
    category: 'MAIN',
    confidence: 'high',
    message: 'Console output and debugger statements leak internals and are usually accidental.',
    dddImpact: 'Observability is not wired through a logger.',
    refactorHint: 'Remove, or use the project logger with a level.',
    verify: '',
  },
  FE012: {
    title: 'God Pinia store',
    severity: 'medium',
    category: 'ARCH',
    confidence: 'medium',
    message: 'The store exceeds 300 lines or 15 actions, owning several domains of state.',
    dddImpact: 'Cross-context state is coupled in one global store.',
    refactorHint: 'Split stores per bounded context/use case; keep async ownership in the store.',
    verify: '',
  },
  FE013: {
    title: 'Array index used as :key',
    severity: 'medium',
    category: 'PERF',
    confidence: 'high',
    message: 'Index keys break list identity on insert/reorder and hide state bugs.',
    dddImpact: 'Presentation bug only.',
    refactorHint: 'Use a stable id from the domain model.',
    verify: '',
  },
  FE014: {
    title: 'Legacy event bus / $root event usage',
    severity: 'medium',
    category: 'MAIN',
    confidence: 'high',
    message: 'Global event buses make data flow untraceable and are removed from the Vue 3 instance API.',
    dddImpact: 'Cross-context communication is implicit; boundaries blur.',
    refactorHint: 'Use a typed store, props/emits, or an explicit shared event module.',
    verify: '',
  },
  FE015: {
    title: 'Duplicated axios instance creation in components',
    severity: 'medium',
    category: 'MAIN',
    confidence: 'high',
    message: 'Creating an HTTP client per component duplicates interceptors, base URL, and error handling.',
    dddImpact: 'The API layer is not centralised; error normalisation drifts.',
    refactorHint: 'Create one client in shared/lib/http and use it from domains/*/api.',
    verify: '',
  },
  FE016: {
    title: 'Auth token stored in web storage',
    severity: 'low',
    category: 'SEC',
    confidence: 'medium',
    message: 'Tokens in localStorage/sessionStorage are readable by any XSS payload.',
    dddImpact: 'Session handling should be an infrastructure concern, not component code.',
    refactorHint: 'Prefer httpOnly secure cookies; if storage is required, document the XSS tradeoff.',
    verify: '',
  },
  FE017: {
    title: 'eval / new Function',
    severity: 'high',
    category: 'SEC',
    confidence: 'high',
    message: 'Dynamic code execution enables injection and breaks CSP.',
    dddImpact: 'Security boundary violation.',
    refactorHint: 'Replace with a data-driven mapping or a safe parser.',
    verify: '',
  },
  FE018: {
    title: 'innerHTML assignment',
    severity: 'high',
    category: 'SEC',
    confidence: 'high',
    message: 'Assigning to innerHTML turns any user-controlled value into markup.',
    dddImpact: 'Security boundary violation.',
    refactorHint: 'Use textContent/interpolation or a sanitizer with an allow-list.',
    verify: '',
  },
  FE019: {
    title: 'target="_blank" without rel="noopener"',
    severity: 'low',
    category: 'SEC',
    confidence: 'high',
    message: 'The opened page can access window.opener in older browsers.',
    dddImpact: 'Security hardening.',
    refactorHint: 'Add rel="noopener noreferrer" (or use a router link for internal navigation).',
    verify: '',
  },
  X001: {
    title: 'Secret exposed through frontend env variable',
    severity: 'critical',
    category: 'SEC',
    confidence: 'high',
    message: 'A VITE_/VUE_APP_/NUXT_PUBLIC_ variable that looks like a secret is bundled into client JavaScript.',
    dddImpact: 'Backend credentials become public; any API contract relying on them is compromised.',
    refactorHint: 'Remove the value, rotate it, and move the call behind a backend endpoint.',
    verify: 'Confirm the variable name is not a public, non-secret setting.',
  },
}

const JAVA_CONTROLLER_SEGMENTS = new Set(['controller', 'controllers', 'web', 'rest', 'api', 'endpoint', 'endpoints'])
const JAVA_SERVICE_SEGMENTS = new Set(['service', 'services', 'usecase', 'usecases'])
const JAVA_REPOSITORY_SEGMENTS = new Set(['repository', 'repositories', 'dao', 'mapper', 'mappers', 'persistence'])
const JAVA_DOMAIN_SEGMENTS = new Set(['domain', 'domains'])

/** Build the immutable part of a finding from the rule catalog. */
function findingFor(ruleId, file, line, evidence, extra = {}) {
  const rule = RULES[ruleId]
  if (rule === undefined) throw new Error(`unknown rule id ${ruleId}`)
  return {
    ruleId,
    title: rule.title,
    severity: rule.severity,
    category: rule.category,
    confidence: rule.confidence,
    file: file.rel,
    line,
    evidence: clip(evidence),
    message: rule.message,
    dddImpact: rule.dddImpact,
    refactorHint: rule.refactorHint,
    ...(rule.verify === '' ? {} : { verify: rule.verify }),
    ...extra,
  }
}

/** A per-file emitter that de-duplicates and caps repetitions of one rule. */
function createEmitter(file, raw, stripped, findings, caps = {}) {
  const counts = new Map()
  return (ruleId, index, extra = {}) => {
    const cap = caps[ruleId] ?? 1
    const current = counts.get(ruleId) ?? 0
    if (current >= cap) return
    counts.set(ruleId, current + 1)
    findings.push(findingFor(ruleId, file, lineAt(stripped, index), evidenceAt(raw, index), extra))
  }
}

/** Candidate Java methods with their measured body size. */
function javaMethods(stripped) {
  const methods = []
  const regex =
    /(?:^|[;}\n])\s*((?:(?:public|protected|private|static|final|synchronized|abstract|native|default|strictfp)\s+)+)(?:<[^>{};]*>\s*)?([\w.$<>\[\], ?]+?)\s+(\w+)\s*\(/g
  let match
  while ((match = regex.exec(stripped)) !== null) {
    const openParen = stripped.indexOf('(', match.index + match[0].length - 1)
    if (openParen === -1) continue
    const closeParen = matchParen(stripped, openParen)
    if (closeParen === -1) continue
    let cursor = closeParen + 1
    while (cursor < stripped.length && stripped[cursor] !== '{' && stripped[cursor] !== ';') cursor += 1
    if (stripped[cursor] !== '{') continue
    const closeBrace = matchBrace(stripped, cursor)
    if (closeBrace === -1) continue
    methods.push({
      name: match[3],
      signatureIndex: match.index + match[0].indexOf(match[3]),
      body: stripped.slice(cursor + 1, closeBrace),
      lines: lineAt(stripped, closeBrace) - lineAt(stripped, cursor) + 1,
    })
    regex.lastIndex = closeBrace
  }
  return methods
}

function classBody(stripped) {
  const match = /(?:public\s+)?(?:abstract\s+|final\s+)?(?:class|enum|record)\s+\w+[^{]*\{/.exec(stripped)
  if (match === null) return null
  const open = stripped.indexOf('{', match.index)
  const close = matchBrace(stripped, open)
  if (close === -1) return null
  return { index: match.index, body: stripped.slice(open + 1, close), lines: lineAt(stripped, close) - lineAt(stripped, open) + 1 }
}

/** Scan one Java file. */
function scanJavaFile(file, raw, stack, findings) {
  const stripped = stripComments(raw, 'java')
  const pkg = /\bpackage\s+([A-Za-z_][\w.]*)\s*;/.exec(stripped)?.[1] ?? ''
  const segments = new Set(pkg.split('.'))
  const isTest = /\/src\/test\//.test(file.rel) || basename(file.rel, '.java').endsWith('Test')
  const isController = [...JAVA_CONTROLLER_SEGMENTS].some(segment => segments.has(segment)) || /Controller$/.test(basename(file.rel, '.java'))
  const isService = [...JAVA_SERVICE_SEGMENTS].some(segment => segments.has(segment)) || /Service$/.test(basename(file.rel, '.java'))
  const isRepositoryLayer = [...JAVA_REPOSITORY_SEGMENTS].some(segment => segments.has(segment))
  const isDomain = [...JAVA_DOMAIN_SEGMENTS].some(segment => segments.has(segment))
  const className = basename(file.rel, '.java')
  // A persistence model (JPA/DO/PO in an infrastructure package) is expected to
  // be anemic: the aggregate holds behaviour, the persistence row holds columns.
  const isPersistenceModel =
    /(?:Jpa|JpaEntity|Do|PO|Po|DbEntity|DataEntity)$/.test(className) ||
    /\/(?:infrastructure|persistence|dao|mapper)\//.test(`/${file.rel}`)
  const emit = createEmitter(file, raw, stripped, findings, { JV004: 5, JV015: 1, JV017: 3, JV024: 3 })

  const first = regex => regex.exec(stripped)

  // JV001 — controller depending on persistence.
  if (isController) {
    const match =
      first(/\bimport\s+[\w.]*\.(?:repository|repositories|dao|persistence)\.[\w.*]+\s*;/) ??
      first(/\b[A-Z]\w*(?:Repository|Dao)\s+\w+\s*[;,)=]/) ??
      first(/\b(?:private|protected|public)\s+(?:final\s+)?[A-Z]\w*(?:Repository|Dao)\s+\w+/)
    if (match !== null) emit('JV001', match.index)
  }

  // JV002 — business logic in a controller method: branching plus a direct
  // persistence call means a use case is being implemented in the web layer.
  if (isController) {
    for (const method of javaMethods(stripped)) {
      const branches = countMatches(method.body, /\b(?:if|for|while|switch)\s*\(/g)
      const persistence = /\b\w+(?:Repository|Mapper|Dao)\.\w+\s*\(/.test(method.body)
      if (branches >= 1 && persistence) {
        emit('JV002', method.signatureIndex, { evidence: `method ${method.name}(): ${branches} branch(es) plus a direct repository call` })
        break
      }
    }
  }

  // JV003 — god service.
  if (isService) {
    const body = classBody(stripped)
    const methods = javaMethods(stripped)
    const oversized = body !== null && body.lines > 500
    const wide = methods.length > 25 || (methods.length >= 8 && (body?.lines ?? 0) > 120)
    if (body !== null && (oversized || wide)) {
      emit('JV003', body.index, { evidence: `class body ${body.lines} lines, ${methods.length} methods` })
    }
  }

  // JV004 — long method.
  for (const method of javaMethods(stripped)) {
    if (method.lines > 80 && !isTest) emit('JV004', method.signatureIndex)
  }

  // JV005 — field injection.
  const fieldInjection = first(
    /@(?:Autowired|Resource|Inject)(?:\([^)]*\))?[ \t]*(?:\r?\n[ \t]*)?(?:private|protected|public)\s+(?![\w.$<>\[\], ?]+\s*\()[\w.$<>\[\], ?]+?\s+\w+\s*;/,
  )
  if (fieldInjection !== null) emit('JV005', fieldInjection.index)

  // JV006 — entity crossing the HTTP boundary.
  if (isController) {
    const entity = first(/(?<![A-Za-z])(?!ResponseEntity\b|HttpEntity\b|RequestEntity\b|MultipartEntity\b|ByteArrayEntity\b)[A-Z]\w*Entity\b/)
    if (entity !== null) emit('JV006', entity.index)
  }

  // JV007 — swallowed exception.
  const catchRegex = /catch\s*\(\s*(?:Exception|Throwable)\s+(\w+)\s*\)\s*\{/g
  let catchMatch
  while ((catchMatch = catchRegex.exec(stripped)) !== null) {
    const open = stripped.indexOf('{', catchMatch.index)
    const close = matchBrace(stripped, open)
    if (close === -1) continue
    const body = stripped.slice(open + 1, close).trim()
    if (body === '') {
      emit('JV007', catchMatch.index, { evidence: 'empty catch block' })
      break
    }
    const logOnly =
      !/\bthrow\b/.test(body) &&
      /(?:\.printStackTrace\s*\(|\b(?:log|logger)\.\w+\s*\()/.test(body) &&
      body.split('\n').filter(line => line.trim() !== '').length <= 2
    if (logOnly) {
      emit('JV007', catchMatch.index, { evidence: 'catch block logs and continues without handling' })
      break
    }
  }

  // JV008 — console output / printStackTrace.
  const consoleMatch = first(/System\.(?:out|err)\.print|\.printStackTrace\s*\(/)
  if (consoleMatch !== null) emit('JV008', consoleMatch.index)
  // JV009 — SQL concatenation. A bare keyword is not enough: the string must
  // look like a statement, or a SQL StringBuilder must be appended to.
  const sqlStatement = first(
    /"[^"\n]*\b(?:select\s+[\w* ,.]+\s+from|delete\s+from|update\s+\w+\s+set|insert\s+into)\b[^"\n]*"\s*\+/i,
  )
  const sqlBuilder =
    /\b(?:StringBuilder|StringBuffer)\s+(?:sql|query|jpql|hql)\b/i.test(stripped) &&
    /\b(?:sql|query|jpql|hql)\.append\s*\(\s*"[^"]*\b(?:select|from|where|and|or|order\s+by|like|update|delete|insert)\b/i.test(stripped)
  const sqlConcat =
    sqlStatement ??
    (sqlBuilder ? first(/\b(?:sql|query|jpql|hql)\.append\s*\(/i) : null) ??
    first(/@Query\s*\([^)]*"\s*\+/)
  if (sqlConcat !== null) emit('JV009', sqlConcat.index)

  // JV010 — SELECT *.
  const selectStar = first(/\bselect\s+\*/i)
  if (selectStar !== null) emit('JV010', selectStar.index)

  // JV011 — domain imports a framework.
  if (isDomain && !isTest) {
    const frameworkImport = first(
      /\bimport\s+(?:org\.springframework|org\.hibernate|jakarta\.persistence|javax\.persistence|com\.baomidou|com\.fasterxml)/,
    )
    if (frameworkImport !== null) emit('JV011', frameworkImport.index)
  }

  // JV013 — permissive CORS.
  const cors = first(/@CrossOrigin\s*\([^)]*"\*"|allowedOrigins\s*\(\s*"\*"|allowedOriginPatterns\s*\(\s*"\*"/)
  if (cors !== null) emit('JV013', cors.index)

  // JV014 — legacy date API.
  const legacyDate = first(/new\s+SimpleDateFormat|new\s+Date\s*\(\s*\)|Calendar\.getInstance/)
  if (legacyDate !== null) emit('JV014', legacyDate.index)

  // JV015 — TODO markers (comments are stripped, so count raw lines).
  const todoLines = raw.split('\n').filter(line => /\b(?:TODO|FIXME|HACK)\b/.test(line))
  if (todoLines.length > 0) {
    const index = raw.indexOf(todoLines[0].trim().slice(0, 12))
    emit('JV015', Math.max(0, index), { evidence: `${todoLines.length} marker(s); first: ${clip(todoLines[0], 120)}` })
  }

  // JV016 — @RequestBody without @Valid.
  if (isController) {
    const requestBodyRegex = /@RequestBody\b/g
    let bodyMatch
    while ((bodyMatch = requestBodyRegex.exec(stripped)) !== null) {
      const before = stripped.slice(Math.max(0, bodyMatch.index - 120), bodyMatch.index)
      if (!/@Valid(?:ated)?\b/.test(before)) {
        emit('JV016', bodyMatch.index)
        break
      }
    }
  }

  // JV017 — repository call inside a loop.
  const loopRegex = /\b(?:for|while)\s*\([^)]*\)\s*\{/g
  let loopMatch
  while ((loopMatch = loopRegex.exec(stripped)) !== null) {
    const open = stripped.indexOf('{', loopMatch.index)
    const close = matchBrace(stripped, open)
    if (close === -1) continue
    const body = stripped.slice(open + 1, close)
    if (/\b\w+(?:Repository|Mapper|Dao)\.\w+\s*\(/.test(body) || /\.(?:find|query|select|load|count|exists)\w*\s*\(/.test(body)) {
      emit('JV017', loopMatch.index)
    }
  }

  // JV018 — @Transactional on a non-public method.
  const transactionalPrivate = first(/@Transactional\b[\s\S]{0,200}?(?:private|protected)\s+[\w.$<>\[\], ?]+\s+\w+\s*\(/)
  if (transactionalPrivate !== null) emit('JV018', transactionalPrivate.index)

  // JV019 — anemic entity (not a deliberate persistence model).
  if (!isTest && !isPersistenceModel && /@Entity\b/.test(stripped)) {
    const body = classBody(stripped)
    if (body !== null) {
      const fieldCount = countMatches(body.body, /\n\s*(?:private|protected)\s+(?:final\s+)?[\w.$<>\[\], ?]+\s+\w+\s*;/g)
      const methodNames = [...body.body.matchAll(/\b(?:public|protected)\s+[\w.$<>\[\], ?]+\s+(\w+)\s*\(/g)].map(match => match[1])
      const behaviour = methodNames.filter(name => !/^(?:get|set|is|toString|equals|hashCode|canEqual|builder|toBuilder)\w*$/.test(name))
      if (fieldCount >= 4 && behaviour.length === 0) emit('JV019', body.index)
    }
  }

  // JV020 — reverse layer dependency.
  if (isRepositoryLayer) {
    const reverse = first(/\bimport\s+[\w.]*\.(?:controller|controllers|service|services|usecase|usecases)\.[\w.*]+\s*;/)
    if (reverse !== null) emit('JV020', reverse.index)
  } else if (isDomain && !isTest) {
    const reverse = first(/\bimport\s+[\w.]*\.(?:controller|controllers|service|services)\.[\w.*]+\s*;/)
    if (reverse !== null) emit('JV020', reverse.index)
  }

  // JV021 — javax imports in a Spring Boot 3 project.
  const bootMajor = Number.parseInt(String(stack.backend?.springBootVersion ?? '').split('.')[0], 10)
  if (Number.isInteger(bootMajor) && bootMajor >= 3) {
    const javaxImport = first(/\bimport\s+javax\./)
    if (javaxImport !== null) emit('JV021', javaxImport.index)
  }

  // JV023 — untyped map response.
  if (isController) {
    const mapResponse = first(/(?:public|protected)\s+Map\s*<\s*String\s*,\s*Object\s*>\s+\w+\s*\(/)
    if (mapResponse !== null) emit('JV023', mapResponse.index)
  }

  // JV024 — handler @RequestMapping without method.
  if (isController) {
    const mappingRegex = /@RequestMapping\s*\(([^)]*)\)/g
    let mapping
    while ((mapping = mappingRegex.exec(stripped)) !== null) {
      const after = stripped.slice(mapping.index + mapping[0].length, mapping.index + mapping[0].length + 160)
      if (/\bmethod\s*=/.test(mapping[1])) continue
      if (!/^\s*(?:\)\s*)?(?:\r?\n\s*)*(?:@\w+[^\n]*\s*)*(?:public|protected)\s+[\w.$<>\[\], ?]+\s+\w+\s*\(/.test(after)) continue
      emit('JV024', mapping.index)
    }
  }
}

/** Extract the inline <script> and <template> blocks of a .vue file. */
function vueBlocks(raw) {
  const script = /<script\b[^>]*>([\s\S]*?)<\/script>/i.exec(raw)
  const template = /<template\b[^>]*>([\s\S]*?)<\/template>/i.exec(raw)
  return {
    script: script === null ? '' : script[1],
    scriptOffset: script === null ? 0 : script.index + script[0].indexOf('>') + 1,
    template: template === null ? raw : template[1],
    templateOffset: template === null ? 0 : template.index + template[0].indexOf('>') + 1,
  }
}

/** Apply script-level Vue rules to a JS/TS/Vue script block. */
function scanFrontendCode(file, raw, code, offset, stack, findings, caps) {
  const stripped = stripComments(code, 'js')
  const emit = createEmitter(file, raw, stripped, findings, caps)
  const at = index => offset + index
  const framework = stack.frontend?.framework
  const language = stack.frontend?.language
  const isVue = file.ext === '.vue'
  const isApiLayer = /\/(?:api|services|shared\/lib)\//.test(file.rel)
  const first = regex => regex.exec(stripped)

  // FE001 — Options API in a Vue 3 project.
  if (framework === 'vue3' && (isVue || file.ext === '.js')) {
    const options = first(/\bexport\s+default\s*\{|\bdata\s*\(\s*\)\s*\{|\bmethods\s*:\s*\{|\bcomputed\s*:\s*\{/)
    if (options !== null) emit('FE001', at(options.index))
  }

  // FE002 — direct HTTP in a component/view.
  if (isVue && !isApiLayer && /\/(?:components|views|pages)\//.test(file.rel)) {
    const http = first(
      /\baxios\s*\.\s*(?:get|post|put|delete|patch|request|create)\s*\(|(?<![.\w])fetch\s*\(|\b(?:http|api|request)\s*\.\s*(?:get|post|put|delete|patch)\s*\(/,
    )
    if (http !== null) emit('FE002', at(http.index))
  }

  // FE007 — Vue.set/$set in Vue 3.
  if (framework === 'vue3') {
    const vueSet = first(/\bVue\.set\s*\(|\$set\s*\(/)
    if (vueSet !== null) emit('FE007', at(vueSet.index))
    const filters = first(/\bfilters\s*:\s*\{/)
    if (filters !== null) emit('FE008', at(filters.index))
  }

  // FE009 — explicit any.
  if (language === 'typescript' && /\.(?:ts|tsx)$/.test(file.rel)) {
    const anyType = first(/:\s*any\b|\bas\s+any\b|<any>/)
    if (anyType !== null) emit('FE009', at(anyType.index))
  }

  // FE010 — hardcoded base URL.
  const hardcoded = first(/(?:baseURL|baseUrl|API_BASE_URL|VITE_API_URL|apiBaseUrl)\s*[:=]\s*['"][^'"]*https?:\/\/[^'"]*['"]/)
  if (hardcoded !== null) emit('FE010', at(hardcoded.index))

  // FE011 — console/debugger.
  const consoleMatch = first(/console\.(?:log|debug|info)\s*\(|\bdebugger\b/)
  if (consoleMatch !== null) emit('FE011', at(consoleMatch.index))

  // FE012 — god store.
  if (/\/(?:stores?|store)\//.test(file.rel) || /\bdefineStore\s*\(/.test(stripped)) {
    const actionCount = countMatches(stripped, /\b(?:async\s+)?function\s+\w+\s*\(|\b\w+\s*:\s*async\s*\(|\b\w+\s*\([^)]*\)\s*\{/g)
    const lines = code.split('\n').length
    if (lines > 300 || actionCount > 20) {
      emit('FE012', 0, { evidence: `${lines} lines, ~${actionCount} function-like definitions` })
    }
  }

  // FE014 — legacy event bus.
  const bus = first(/\$(?:on|off)\s*\(|new\s+Vue\s*\(|\beventBus\b/)
  if (bus !== null) emit('FE014', at(bus.index))

  // FE015 — duplicated axios client.
  if (isVue) {
    const client = first(/\baxios\.create\s*\(/)
    if (client !== null) emit('FE015', at(client.index))
  }

  // FE016 — token in web storage.
  const storage = first(/(?:localStorage|sessionStorage)\s*\.\s*(?:setItem|getItem)\s*\(\s*['"`][^'"`]*token/i)
  if (storage !== null) emit('FE016', at(storage.index))

  // FE017 / FE018 — dynamic code and innerHTML.
  const dynamicCode = first(/\beval\s*\(|new\s+Function\s*\(/)
  if (dynamicCode !== null) emit('FE017', at(dynamicCode.index))
  const innerHtml = first(/\.innerHTML\s*=/)
  if (innerHtml !== null) emit('FE018', at(innerHtml.index))
}

/** Scan one .vue file: template rules plus the script block rules. */
function scanVueFile(file, raw, stack, findings) {
  const blocks = vueBlocks(raw)
  const strippedAll = stripComments(raw, 'js')
  const emit = createEmitter(file, raw, strippedAll, findings, { FE005: 5, FE006: 5, FE013: 5, FE019: 5 })

  // FE003 — v-html.
  const vHtml = /v-html\s*=/.exec(raw)
  if (vHtml !== null) emit('FE003', vHtml.index)

  // FE004 — oversized component.
  const lineCount = raw.split('\n').length
  if (lineCount > 400) emit('FE004', 0, { evidence: `${lineCount} lines` })

  // FE005/FE006/FE013/FE019 — template tag rules.
  const tagRegex = /<[A-Za-z][^<>]*>/g
  let tag
  while ((tag = tagRegex.exec(blocks.template)) !== null) {
    const text = tag[0]
    const index = blocks.templateOffset + tag.index
    if (/\bv-for\s*=/.test(text) && !/(?::key|v-bind:key)\s*=/.test(text)) emit('FE005', index)
    if (/\bv-for\s*=/.test(text) && /\bv-if\s*=/.test(text)) emit('FE006', index)
    if (/(?::key|v-bind:key)\s*=\s*["'](?:index|i|idx)["']/.test(text)) emit('FE013', index)
    if (/\btarget\s*=\s*["']_blank["']/.test(text) && !/\brel\s*=\s*["'][^"']*(?:noopener|noreferrer)/.test(text)) emit('FE019', index)
  }

  scanFrontendCode(file, raw, blocks.script, blocks.scriptOffset, stack, findings, { FE001: 1, FE002: 2, FE009: 3, FE011: 1 })
  scanTodo(file, raw, strippedAll, findings)
}

/** Shared TODO scan for frontend source. */
function scanTodo(file, raw, stripped, findings) {
  const todoLines = raw.split('\n').filter(line => /\b(?:TODO|FIXME|HACK)\b/.test(line))
  if (todoLines.length === 0) return
  const emit = createEmitter(file, raw, stripped, findings)
  emit('JV015', Math.max(0, raw.indexOf(todoLines[0].trim().slice(0, 12))), {
    evidence: `${todoLines.length} marker(s); first: ${clip(todoLines[0], 120)}`,
  })
}

/** Scan a JavaScript/TypeScript source file (not inside .vue). */
function scanScriptFile(file, raw, stack, findings) {
  scanFrontendCode(file, raw, raw, 0, stack, findings, { FE001: 1, FE002: 2, FE009: 3, FE011: 1 })
  scanTodo(file, raw, stripComments(raw, 'js'), findings)
}

const SECRET_PATTERN =
  /(?<![A-Za-z0-9_])(password|passwd|pwd|secret|token|api[_-]?key|access[_-]?key|private[_-]?key)\s*[:=]\s*(?:"([^"\n]{4,})"|'([^'\n]{4,})'|([^\s"'#;,)]{4,}))/giu
const SECRET_PLACEHOLDERS = /^(?:\$\{|\$\(|changeme|change-me|example|your[-_]|xxx|\*{3,}|null|none|env\(|<|secret$)/i

/** Scan source/config text for a committed secret (JV012). */
function scanSecrets(file, raw, findings, mode = 'source') {
  if (/\/src\/test\/|\.test\.|\.spec\.|__tests__|fixtures\//.test(file.rel)) return
  for (const match of raw.matchAll(SECRET_PATTERN)) {
    const quoted = match[2] ?? match[3]
    const value = quoted ?? match[4] ?? ''
    // In source code only a quoted literal is a secret; an unquoted match is a
    // variable assignment or a call (for example `const token = localStorage...`).
    if (mode === 'source' && quoted === undefined) continue
    if (SECRET_PLACEHOLDERS.test(value)) continue
    if (/^\$|^(?:localStorage|sessionStorage|process\.|import\.meta|env\.|getenv|System\.getenv|config\.)/.test(value)) continue
    findings.push(findingFor('JV012', file, lineAt(raw, match.index), evidenceAt(raw, match.index)))
    break
  }
}

/** Scan a MyBatis mapper XML for `${}` substitution (JV022). */
function scanMybatisFile(file, raw, findings) {
  if (!/<mapper\b/i.test(raw)) return
  const match = /\$\{[^}]*\}/.exec(raw)
  if (match !== null) findings.push(findingFor('JV022', file, lineAt(raw, match.index), evidenceAt(raw, match.index)))
}

/** Scan a frontend env file for a bundled secret (X001). */
function scanEnvFile(file, raw, findings) {
  const match =
    /^\s*(?:VITE|VUE_APP|NUXT_PUBLIC)_[A-Z0-9_]*(?:SECRET|TOKEN|KEY|PASSWORD|PASS|CREDENTIAL|PRIVATE)[A-Z0-9_]*\s*=\s*['"]?([^\s'"#]+)/m.exec(raw)
  if (match === null) return
  if (SECRET_PLACEHOLDERS.test(match[1])) return
  findings.push(findingFor('X001', file, lineAt(raw, match.index), evidenceAt(raw, match.index)))
}

/**
 * Scan one repository.
 * @param {string} root - absolute root.
 * @param {ReturnType<import('./lib/util.mjs').walkFiles>['files']} files
 * @param {object} stack - stack profile from `detectStack`.
 */
export function scanRepository(root, files, stack) {
  const findings = []
  let filesScanned = 0
  for (const file of files) {
    const raw = readText(file.abs)
    if (raw === undefined) continue
    if (file.ext === '.java') {
      filesScanned += 1
      scanJavaFile(file, raw, stack, findings)
      scanSecrets(file, raw, findings, 'source')
    } else if (file.ext === '.vue') {
      filesScanned += 1
      scanVueFile(file, raw, stack, findings)
      scanSecrets(file, raw, findings, 'source')
    } else if (['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs'].includes(file.ext)) {
      filesScanned += 1
      scanScriptFile(file, raw, stack, findings)
      scanSecrets(file, raw, findings, 'source')
    } else if (file.ext === '.xml') {
      filesScanned += 1
      scanMybatisFile(file, raw, findings)
      if (/(?:mybatis|mapper)/i.test(file.rel)) scanMybatisFile(file, raw, findings)
      scanSecrets(file, raw, findings, 'source')
    } else if (['.yml', '.yaml', '.properties'].includes(file.ext)) {
      filesScanned += 1
      scanSecrets(file, raw, findings, 'config')
    } else if (file.base.startsWith('.env')) {
      filesScanned += 1
      scanEnvFile(file, raw, findings)
    }
  }
  findings.sort(compareFindings)
  return {
    tool: 'javue-audit',
    schemaVersion: '1',
    generatedAt: new Date().toISOString(),
    root,
    stack: {
      backend: stack.backend !== null,
      frontend: stack.frontend !== null,
      springBootVersion: stack.backend?.springBootVersion ?? null,
      javaVersion: stack.backend?.javaVersion ?? null,
      frontendFramework: stack.frontend?.framework ?? null,
    },
    filesScanned,
    findings,
  }
}

/** Count findings into the summary shape. */
function summarize(findings, filesScanned, truncated, totalBeforeFilter) {
  const bySeverity = Object.fromEntries(SEVERITIES.map(level => [level, 0]))
  const byCategory = Object.fromEntries(CATEGORIES.map(code => [code, 0]))
  const byRule = new Map()
  for (const finding of findings) {
    bySeverity[finding.severity] = (bySeverity[finding.severity] ?? 0) + 1
    byCategory[finding.category] = (byCategory[finding.category] ?? 0) + 1
    byRule.set(finding.ruleId, (byRule.get(finding.ruleId) ?? 0) + 1)
  }
  return {
    filesScanned,
    findings: findings.length,
    totalBeforeFilter,
    bySeverity,
    byCategory,
    byRule: [...byRule.entries()]
      .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))
      .map(([ruleId, count]) => ({ ruleId, count })),
    truncated,
  }
}

/** Render findings as Markdown. */
export function renderMarkdown(report) {
  const lines = []
  lines.push(`# Code audit — ${report.root}`)
  lines.push('')
  lines.push(`- Files scanned: ${report.summary.filesScanned}`)
  lines.push(`- Findings: ${report.summary.findings} of ${report.summary.totalBeforeFilter}`)
  lines.push(
    `- Severity: ${SEVERITIES.map(level => `${level} ${report.summary.bySeverity[level] ?? 0}`).join(' · ')}`,
  )
  lines.push(
    `- Categories: ${CATEGORIES.filter(code => (report.summary.byCategory[code] ?? 0) > 0)
      .map(code => `${code} ${report.summary.byCategory[code]}`)
      .join(' · ')}`,
  )
  if (report.summary.truncated) lines.push('- **Truncated** by --max-findings; raise the cap or filter by severity.')
  lines.push('')
  if (report.summary.byRule.length > 0) {
    lines.push('## Top rules')
    lines.push('')
    lines.push('| Rule | Count | Title |')
    lines.push('|---|---|---|')
    for (const entry of report.summary.byRule.slice(0, 10)) {
      lines.push(`| ${entry.ruleId} | ${entry.count} | ${mdCell(RULES[entry.ruleId]?.title ?? '')} |`)
    }
    lines.push('')
  }
  lines.push('## Findings')
  lines.push('')
  if (report.findings.length === 0) {
    lines.push('No deterministic findings. Run the semantic review from the `java-vue-audit` skill before concluding the code is clean.')
    lines.push('')
    return lines.join('\n')
  }
  lines.push('| Severity | Rule | Location | Evidence | Why it matters |')
  lines.push('|---|---|---|---|---|')
  for (const finding of report.findings) {
    lines.push(
      `| ${finding.severity} | ${finding.ruleId} ${mdCell(finding.title)} | ${mdCell(finding.file)}:${finding.line} | ${mdCell(finding.evidence)} | ${mdCell(finding.message)} |`,
    )
  }
  lines.push('')
  lines.push('Each finding also carries `dddImpact`, `refactorHint`, and optional `verify` in JSON output.')
  lines.push('')
  return lines.join('\n')
}

const HELP = `javue-audit — deterministic Java/Vue code audit (read-only)

Usage:
  node scripts/audit-scan.mjs [options]

Options:
  --root <dir>           Repository root to scan (default: current directory)
  --format <format>      json (default), markdown, or summary
  --severity <level>     Minimum severity: critical|high|medium|low|info
  --category <code>      Only one category: BUG|SEC|PERF|ARCH|MAIN|TEST|FE|X
  --max-findings <n>     Cap reported findings (default: 300)
  --help                 Show this help

Findings are sorted by severity, then rule id, then file, then line. The JSON
shape is documented in docs/CONTRACTS.md; rule descriptions in
assets/skills/java-vue-audit/references/rules.md.

Exit codes:
  0  scan completed (findings may exist)
  2  usage error or unreadable root
`

function main(argv) {
  const { values } = parseArgs(argv, {
    flags: { root: 'string', format: 'string', severity: 'string', category: 'string', 'max-findings': 'string' },
    defaults: { root: '.', format: 'json', 'max-findings': '300' },
  })
  if (values.help === true) {
    process.stdout.write(HELP)
    return 0
  }
  if (!['json', 'markdown', 'summary'].includes(values.format)) {
    throw new UsageError(`--format must be json, markdown, or summary, got "${values.format}"`)
  }
  if (values.severity !== undefined && !SEVERITIES.includes(values.severity)) {
    throw new UsageError(`--severity must be one of ${SEVERITIES.join(', ')}`)
  }
  if (values.category !== undefined && !CATEGORIES.includes(values.category)) {
    throw new UsageError(`--category must be one of ${CATEGORIES.join(', ')}`)
  }
  const maxFindings = Number.parseInt(values['max-findings'], 10)
  if (!Number.isInteger(maxFindings) || maxFindings <= 0) throw new UsageError('--max-findings must be a positive integer')
  const root = resolve(values.root)
  let stat
  try {
    stat = statSync(root)
  } catch {
    throw new UsageError(`root is not readable: ${root}`)
  }
  if (!stat.isDirectory()) throw new UsageError(`root is not a directory: ${root}`)

  const walk = walkFiles(root, { maxFiles: 30000 })
  const stack = detectStack(root, walk.files, { skipped: walk.skipped, truncated: walk.truncated })
  const report = scanRepository(root, walk.files, stack)

  let findings = report.findings
  if (values.severity !== undefined) {
    const minimum = SEVERITY_ORDER[values.severity]
    findings = findings.filter(finding => (SEVERITY_ORDER[finding.severity] ?? 9) <= minimum)
  }
  if (values.category !== undefined) findings = findings.filter(finding => finding.category === values.category)
  const totalBeforeFilter = report.findings.length
  const truncated = findings.length > maxFindings || walk.truncated
  findings = findings.slice(0, maxFindings)
  const reportWithSummary = {
    ...report,
    summary: summarize(findings, report.filesScanned, truncated, totalBeforeFilter),
    findings,
  }

  if (values.format === 'markdown') process.stdout.write(`${renderMarkdown(reportWithSummary)}\n`)
  else if (values.format === 'summary') {
    process.stdout.write(
      `${JSON.stringify({ summary: reportWithSummary.summary, stack: reportWithSummary.stack, root }, null, 2)}\n`,
    )
  } else process.stdout.write(`${JSON.stringify(reportWithSummary, null, 2)}\n`)
  return 0
}

try {
  process.exitCode = main(process.argv.slice(2))
} catch (error) {
  if (error instanceof UsageError) {
    process.stderr.write(`javue-audit: ${error.message}\n\n`)
    process.stderr.write(HELP)
  } else {
    process.stderr.write(`javue-audit: unexpected failure: ${error?.stack ?? error}\n`)
  }
  process.exitCode = 2
}
