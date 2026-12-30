# Audit rule catalogue

Reference for `java-vue-audit`. The scanner ids below are final; `scripts/audit-scan.mjs`
implements them and the audit skill's report uses the same ids. A scanner finding is
**evidence**, not a verdict: confirm it in context before reporting.

Severity: `critical` (exploitable/data-loss) > `high` (correctness/contract) >
`medium` (maintainability/architecture) > `low` > `info`.
Category: `BUG | SEC | PERF | ARCH | MAIN | TEST | FE | X`.

## Java / Spring rules

| Rule | Sev / Cat | Detection | Confirm | Fix direction |
|---|---|---|---|---|
| JV001 | high / ARCH | Controller imports/injects a `*Repository` or `*Dao` | Open the controller: is persistence called directly? | Extract an application query/command handler |
| JV002 | high / ARCH | Controller method contains branching **and** a direct repository call | Does the method decide business state, not just map? | Move the decision into a handler/aggregate |
| JV003 | medium / MAIN | Service class > 500 lines, > 25 methods, or ≥ 8 methods and > 120 lines | Count responsibilities, not only methods | Split by use case; move rules to domain |
| JV004 | low / MAIN | Method body > 80 lines | Is the length logic or generated data? | Extract intention-named methods |
| JV005 | medium / MAIN | `@Autowired`/`@Resource`/`@Inject` on a field | Is the dependency required? | Constructor injection with `final` |
| JV006 | high / ARCH | Controller references a `*Entity` type (excluding `ResponseEntity` etc.) | Is it a JPA entity or a same-named DTO? | Map to a response DTO in `interfaces` |
| JV007 | high / BUG | Empty catch, or catch that only logs/prints without rethrow | Is the swallowed failure a write? | Translate or rethrow; log once at boundary |
| JV008 | low / MAIN | `System.out`/`System.err`/`printStackTrace` | Is this CLI/test code? | Use the logging facade |
| JV009 | critical / SEC | SQL statement string concatenated, or `sql.append` chain on a SQL `StringBuilder` | Trace the concatenated value to user input | Parameter binding, MyBatis `#{}`, port/adapter |
| JV010 | low / PERF | `SELECT *` in a query | Does the caller need all columns? | Project the read model's columns |
| JV011 | high / ARCH | A `domain` package imports Spring/Hibernate/JPA/Jackson/MyBatis | Is the package really domain? | Move annotations/types to infrastructure |
| JV012 | critical / SEC | Quoted secret-looking literal in source; unquoted value in config | Is it a placeholder/rotated value? | Rotate, move to env/secret manager, add a check |
| JV013 | medium / SEC | `@CrossOrigin("*")` or wildcard `allowedOrigins` | Is the API public and read-only? | Explicit trusted origins per environment |
| JV014 | low / MAIN | `new Date()`, `SimpleDateFormat`, `Calendar` | Is a legacy API forcing the type? | `java.time` + injected `Clock` |
| JV015 | info / MAIN | `TODO`/`FIXME`/`HACK` markers | Is it owned or stale? | Convert to an issue, remove marker |
| JV016 | medium / BUG | `@RequestBody` without `@Valid`/`@Validated` | Custom resolver? | Add `@Valid` + constraints; cross-field in aggregate |
| JV017 | medium / PERF | Repository/DAO call inside `for`/`while` | Confirm with SQL logging | Batch load / join fetch / read port |
| JV018 | medium / BUG | `@Transactional` on private/protected method | Is it called through a proxy? | Public handler method owns the boundary |
| JV019 | low / ARCH | `@Entity` with ≥ 4 fields and no behaviour method | Is it a read-model mapping? | Move invariants onto the aggregate |
| JV020 | low / ARCH | Repository imports controller/service; domain imports controller/service | Test-only? | Invert via a domain port |
| JV021 | high / BUG | Boot ≥ 3 project imports `javax.*` | Does the library still require javax? | Replace with `jakarta.*`, rebuild |
| JV022 | critical / SEC | MyBatis mapper uses `${...}` | Is the value an identifier from a whitelist? | `#{}` for values; whitelist identifiers |
| JV023 | info / ARCH | Controller returns `Map<String, Object>` | Internal/admin endpoint? | Typed response record |
| JV024 | info / SEC | Handler `@RequestMapping` without `method=` | Is the broad mapping intentional? | `@GetMapping`/`@PostMapping` etc. |

## Vue / frontend rules

| Rule | Sev / Cat | Detection | Confirm | Fix direction |
|---|---|---|---|---|
| FE001 | medium / MAIN | `export default {}`, `data()`, `methods:`, `computed:` in a Vue 3 project | Is it a deliberate legacy deferral? | `<script setup lang="ts">` + composables |
| FE002 | high / ARCH | Component/view calls `axios.*`, `fetch(`, `axios.create`, or a local `http/.api.` client | Is the file really presentation-layer? | Move to `domains/<context>/api` |
| FE003 | high / SEC | `v-html` binding | Is the content user-controlled? | Interpolation; sanitizer if HTML needed |
| FE004 | medium / MAIN | Single-file component > 400 lines | Declarative template only? | Split components; extract composables/API |
| FE005 | medium / BUG | `v-for` tag without `:key` | Key on a nested element? | Stable domain id as key |
| FE006 | medium / MAIN | `v-if` and `v-for` on the same element | Intent unclear | Filter in `computed` or wrap in `<template v-if>` |
| FE007 | high / BUG | `Vue.set`/`$set` in a Vue 3 project | Vue 2 code not yet migrated | Normal reactive assignment |
| FE008 | medium / MAIN | `filters:` option in a Vue 3 project | Filters removed in Vue 3 | `computed`/formatting function |
| FE009 | low / MAIN | Explicit `any`/`as any` in TypeScript | Boundary with untyped input | `unknown` + narrowing or typed DTO |
| FE010 | medium / MAIN | Absolute URL assigned to a base-URL setting | Environment-specific? | `import.meta.env` + one http client |
| FE011 | low / MAIN | `console.log/debug/info`, `debugger` | Development-only file? | Remove or use a logger |
| FE012 | medium / ARCH | Store > 300 lines or > 20 actions | How many contexts own state? | Split stores per context/use case |
| FE013 | medium / PERF | `:key="index"` / `:key="i"` | Static list? | Stable id |
| FE014 | medium / MAIN | `$on`/`$off`, `new Vue(`, `eventBus` | Vue 3 removal | Typed store, props/emits, or explicit bus module |
| FE015 | medium / MAIN | `axios.create` in a component | Prototype? | One client in `shared/lib/http` |
| FE016 | low / SEC | Token read/written via `localStorage`/`sessionStorage` | Threat model | httpOnly secure cookie preferred |
| FE017 | high / SEC | `eval(`/`new Function(` | Any user input reaching it | Data-driven mapping or safe parser |
| FE018 | high / SEC | `.innerHTML =` | User-controlled value | `textContent`/interpolation/sanitizer |
| FE019 | low / SEC | `target="_blank"` without `noopener` | Internal router link? | `rel="noopener noreferrer"` |

## Cross-stack rule

| Rule | Sev / Cat | Detection | Confirm | Fix direction |
|---|---|---|---|---|
| X001 | critical / SEC | `.env*` key matching `VITE_*`/`VUE_APP_*`/`NUXT_PUBLIC_*` with a secret-sounding suffix and a real value | Is the value a public setting? | Remove, rotate, call a backend endpoint instead |

## Scanner mechanics

- `--severity <level>` keeps that level **and above**; `--category <code>` keeps exactly one
  category; `--max-findings <n>` caps output (default 300) and sets `summary.truncated`.
- Findings are sorted by severity, rule id, file, line. `confidence` is `high` for structural
  patterns and `medium` for heuristics; never promote `medium` to a fact without the confirm step.
- Output shape is pinned in `docs/CONTRACTS.md`; `--format markdown` is for the user-facing
  summary, `--format json` for further processing.
- The scanner skips `node_modules`, `.git`, `target`, `build`, `dist`, `.gradle`, `coverage`,
  and files over 1.5 MB; it does not follow symlinks. If `summary.truncated` is true, the audit
  is partial — say so.

## What the scanner intentionally does not detect

- Domain invariants, aggregate sizing, context boundaries (semantic).
- Contract drift between a Java DTO and a TypeScript type (compare by hand; see review skill).
- Actual N+1 query counts, missing indexes, runtime configuration, production traffic.
- Vulnerable dependency versions (run the project's dependency scanner; report coordinates).
- Test quality (coverage theatre, flaky tests).
- Anything in generated, vendored, or excluded directories.

For all of these, the audit skill's Phase 2 review is the tool.
