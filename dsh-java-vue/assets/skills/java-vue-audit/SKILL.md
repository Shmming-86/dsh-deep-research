---
name: java-vue-audit
description: "Audit existing Java/Spring Boot and Vue code and produce a prioritised report: run the deterministic scanner for rule-based findings, then review semantics the scanner cannot see (DDD boundaries, invariants, contract drift, security, tests), with severity, file:line evidence, and fix direction. Use for 存量代码体检、代码审计、问题排查、技术债评估, or before planning a refactor. Read-only: this skill reports, it does not edit. Also triggers on 代码审计、代码体检、技术债、问题清单、静态扫描。"
whenToUse: "The user wants to know what is wrong with an existing codebase (or a module) and asks for findings, a report, or a technical-debt assessment without editing code."
---

# Legacy code audit

Deliver a report the user can act on: **what is wrong, where, why it matters, and what to fix
first**. The deterministic scanner gives a repeatable floor; your review adds the semantics a
regex cannot see. Audit is **read-only** — no edits, no dependency changes, no formatter runs.

## When to use

- The user asks "what is wrong", "audit this", "体检", "技术债评估", or wants a report before
  deciding whether to refactor.
- A refactor needs a baseline: findings and priorities before any code changes.
- A specific module or layer must be assessed without scanning the whole repository.

Do not use it for a diff-only review (`java-vue-review`), for editing code (`java-vue-refactor`),
or for architecture design with no existing code (`ddd-architecture`).

## Workflow

### Phase 0 — Scope and load the profile

1. Confirm the audit scope: whole repo, backend, frontend, or a module list. If the user says
   "the project", default to the whole repo but group findings by area.
2. Run or read a stack profile first (`java-vue-stack`). If one exists from this session, reuse
   it; otherwise:

```bash
node <skill-base>/../../scripts/stack-detect.mjs --root <repo> --format json
```

3. Note what the scan cannot see: generated/vendored code, runtime configuration, database
   state, deployment topology, team conventions. Declare these as out of scope.

### Phase 1 — Deterministic scan

```bash
node <skill-base>/../../scripts/audit-scan.mjs --root <repo> --format json --max-findings 300
```

Useful filters for triage:

```bash
node <skill-base>/../../scripts/audit-scan.mjs --root <repo> --format markdown --severity high
node <skill-base>/../../scripts/audit-scan.mjs --root <repo> --format json --category SEC
node <skill-base>/../../scripts/naming-check.mjs --root <repo> --format json
node <skill-base>/../../scripts/module-check.mjs --root <repo> --format json
```

`naming-check` is a separate rule set (`NAME-J-*`, `NAME-F-*`); merge its findings into the
`MAIN`/`ARCH` rows and never duplicate them with semantic naming comments. `module-check`
(`MOD-J-*`/`MOD-F-*`) adds structural findings: global layer folders, cross-context internals,
cycles, shared dumping grounds, and flat frontend trees.

The scanner reports only patterns it can point at. Read `references/rules.md` when you need the
full catalogue, thresholds, and the exact confirmation step for a rule. Do not explain a rule
from memory if the reference disagrees.

Done when: findings are collected, duplicates collapsed, and every scanner finding has been
read in context (open the file; do not report from the evidence string alone).

### Phase 2 — Semantic review (the part the scanner cannot do)

Review by risk area, not file by file. For each area, ask the questions below and add findings
only when you can cite `file:line`.

**Domain and boundaries (`ARCH`)**

- Is there a bounded context map, explicit or accidental? Which contexts are tangled?
- Do domain objects carry behaviour, or are services/controllers making all decisions?
- Are invariants enforced in one place? Find a rule duplicated between validation, service, and
  database.
- Do repositories expose query methods that encode domain rules (`findByStatusAndAmountGreater…`)?
- Does a transaction span multiple aggregates, remote calls, or file I/O?
- Is one aggregate loaded and saved via several entry points with different invariants?

**Correctness (`BUG`)**

- Null/optional handling at boundaries; primitive wrapper traps (`Long` vs `long`).
- Money and dates: `double`, timezone, daylight-saving, inclusive/exclusive ranges.
- Concurrency: read-modify-write without optimistic locking; non-idempotent retries; shared
  mutable state in singletons.
- Error handling: swallowed exceptions, error messages leaking internals, partial writes.
- Batch/reporting paths that bypass validation used by the request path.

**Security (`SEC`)**

- Authorization checked in the UI only, or on some endpoints only.
- Mass assignment: request body bound to an entity/domain object.
- SQL/JPQL injection, `${}` in MyBatis, string-built queries, dynamic sort/column parameters.
- Secrets in source/config; tokens in web storage; `v-html`; open redirect/CORS; SSRF.
- Dependency versions with known CVEs (report the exact coordinate, not "outdated").

**Performance (`PERF`)**

- N+1 across layers, not only inside loops: serializers triggering lazy loads, per-item API
  calls in the frontend.
- Missing pagination on list endpoints; `SELECT *`; unbounded `findAll()`.
- Missing indexes is a database fact — report only when a query and schema are both visible.

**Frontend (`FE`)**

- Components owning transport, business formatting, and store mutations.
- Contract drift: Java DTO fields vs TypeScript types vs actual API responses; enum casing;
  date format; error envelope; nullability; pagination shape.
- Async state: missing loading/error/empty; race conditions on rapid navigation.
- Rendering: keyless `v-for`, `v-html`, giant components, Options API in a Vue 3 codebase.

**Naming (`MAIN`/`ARCH`)**

- Check `naming-check` findings and the manual rules: domain glossary terms, role suffixes
  (`Request`/`Response`/`Dto`/`Vo`/`Entity`), boolean polarity, abbreviations, component/prop/
  event names, CSS classes.
- A name that lies about its role (an entity DTO, a `Manager` with no responsibility) is an
  `ARCH` finding, not a style nit.

**Structure (`ARCH`)**

- Global layer packages/folders (`controller/service/repository/entity`, `components/views/stores`)
  instead of context modules; missing context segments; orphan folders.
- Cross-context imports of entities/repositories/infrastructure; cycles between contexts/domains;
  `shared`/`common` used to hide coupling.
- Wrong package/path alignment, source outside `src/main/java`, frontend domains missing
  `api`/`model`, deep imports across domains.
- Use `module-check` findings as the floor; confirm each in the tree before reporting.

**Testability (`TEST`)**

- No test at the layer being changed; only e2e tests; tests asserting implementation details.
- Build cannot run tests (missing profile, container dependency, flaky external service).

Add each semantic finding with `confidence: medium|low` and an explicit `verify` step when you
could not confirm it. Never pad the list to look thorough.

### Phase 3 — Validate and prioritise

For each finding decide:

1. **Is it real?** Open the file and confirm. Drop scanner findings that are false positives
   for this codebase (for example a deliberately CORS-open public API) and say why in a
   "dismissed" appendix.
2. **What is the blast radius?** Security/correctness > data loss > architecture > maintainability.
3. **What is the cheapest proof?** A test, a query log, a reproduction, or a config diff.
4. **What must be fixed together?** Group findings that share one root cause into a batch.

Priority order:

| Priority | Meaning | Typical findings |
|---|---|---|
| P0 — this week | exploitable or data-corrupting | hardcoded secrets, SQL injection, auth bypass, swallowed write failures |
| P1 — this sprint | correctness/contract risk | missing validation, N+1 on hot path, entity at HTTP boundary, contract drift |
| P2 — next | architecture that blocks change | controller→repository, god service, anemic domain, Options API sprawl |
| P3 — backlog | maintainability | long methods, TODOs, console logs, naming |

### Phase 4 — Write the report

Use the output contract. Keep it readable: the user should be able to stop after the verdict and
still know the top three actions.

## Output contract

```markdown
## Verdict
2–4 sentences: stack, DDD maturity, overall health, and the single most important risk.

## Scope and evidence
- Repository: <root>
- Scanned: <files> files; stack profile: <link/summary>
- Commands: stack-detect, audit-scan (with filters)
- Out of scope: <generated code, runtime, DB, deployment>

## Findings
| # | Severity | Category | Rule | Location | Evidence | Why it matters |
|---|---|---|---|---|---|---|
| 1 | critical | SEC | JV012 | path:line | `password: ...` | committed credential |

## Root causes
1. <one sentence> — <supporting findings #1, #7, #12>
2. ...

## Fix batches
| Batch | Goal | Findings | Change sketch | Proof |
|---|---|---|---|---|
| A | remove secrets | #1,#2 | rotate + env/secret manager | grep clean, app boots |
| B | protect write path | #3,#5 | validation + handler boundary | characterization test |

## Dismissed / needs verify
- <rule id> at <file:line>: dismissed because <reason>.
- <finding>: needs <exact check>.

## Suggested next step
`java-vue-refactor` for batch A, or `java-vue-review` for a specific diff.
```

Rules for the table:

- One row per finding. `Location` must be `file:line`. `Evidence` is a short quoted line, not a
  paraphrase.
- `Severity` uses `critical|high|medium|low|info`; `Category` uses `BUG|SEC|PERF|ARCH|MAIN|TEST|FE|X`.
- Group by severity, then by category; do not order by file.

## Boundaries

- **Do not edit code during an audit.** If a fix is obvious, describe it; the refactor skill
  executes it.
- **Do not claim runtime facts** the repo cannot prove (actual query counts, production config,
  real traffic). Mark them as verify steps.
- **Do not turn style preferences into findings.** Formatting, naming, and import order are
  not defects unless they cause a real risk.
- **Do not report secrets verbatim** in the final answer. Show the key and mask the value
  (`password: ***`), then tell the user to rotate it.
- **Do not rely on the scanner alone.** A clean scan is not a clean audit; always run Phase 2.
- **Audit never commits or edits.** Record the state; fixes and Git checkpoints belong to
  `java-vue-refactor` + `git-workflow`.

## Red flags

- Findings count grows because one root cause is repeated per file → collapse into one row with
  multiple locations.
- A "critical" finding is unverifiable from the repository → demote to verify.
- The user asks for a fix while you are still auditing → finish the report verdict first, then
  ask to proceed with a named batch.
- The scanner reports `truncated: true` → raise `--max-findings`, filter by severity, and say
  the audit is partial.
- Naming findings are dismissed as "style" without checking role/location/boolean polarity →
  run the `naming-conventions` manual checklist before dismissing.
- No tests exist and the user wants a refactor → make "add one characterization test" the first
  fix batch.

## Related skills

- `java-vue-stack` — profile first when versions/layout are unknown.
- `java-vue-refactor` — executes a chosen batch with tests and verification.
- `java-vue-review` — diff-scoped review for a specific change.
- `java-backend`, `vue-frontend` — layer-specific fix guidance.
- `ddd-architecture` — when the root cause is a boundary decision, not a defect.
- `git-workflow` — how the resulting fixes get committed (one verified slice per commit).
- `naming-conventions` — decidable naming rules and `naming-check` for the `MAIN`/`ARCH` rows.
- `module-structure` — module/directory rules, cycles, and the remediation plan for structural findings.
