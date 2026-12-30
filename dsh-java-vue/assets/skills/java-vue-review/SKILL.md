---
name: java-vue-review
description: "Review a full-stack Java and Vue diff or pull request before merge: scope the change against the linked issue, verify the Java DTO to Vue TypeScript contract, then correctness, security, DDD boundary violations, tests, and migration safety, and return blocking and non-blocking findings with file:line plus an explicit merge verdict. Use for a specific diff, not a repo-wide audit. Also triggers on code review、PR review、代码评审、合并前检查。"
---

# Full-stack Java/Vue diff review

Review one pull request, branch, or staged diff and decide whether it can merge. The deliverable
is a review with a verdict: blocking findings that must be fixed, non-blocking suggestions, and
a final `BLOCK | APPROVE WITH SUGGESTIONS | APPROVE`. Default stance: contract first, diff-scoped,
verdict-oriented. This is not an audit; repo-wide archaeology and refactor planning are other
skills.

## When to use

- "Review this PR / branch / staged diff before merge."
- "Is this ready to merge?" / "What would block this?"
- "Check that the backend DTO and the frontend types still agree."
- "Second pair of eyes on a Java + Vue feature change."
- "Review this Vue 2 → 3 migration slice or this API shape change."

## When not to use

- A repo-wide assessment with severities, counts, and an architecture map → `java-vue-audit`.
- Producing or executing a multi-slice refactor plan → `java-vue-refactor`.
- Writing the fix itself → `vue-frontend` for the client, `java-backend` for the server.
- Designing new boundaries, aggregates, or context maps → `ddd-architecture`.
- Detecting versions, build tools, or frameworks only → `java-vue-stack`.
- The user needs the package overview → `java-vue`.

## Core principles

1. **Review the diff, not the repository.** Every finding must map to a changed line or to a line
   the diff makes wrong. Pre-existing issues go under `Out of scope`, not into the findings table.
2. **Contract first.** A Java DTO and the Vue TypeScript type are one contract. Drift between
   them blocks the merge even when both sides compile and the test suite is green.
3. **A verdict is a decision.** End with `BLOCK`, `APPROVE WITH SUGGESTIONS`, or `APPROVE`.
   "Looks fine, but here are three criticals" is not a verdict.
4. **Severity is consequence, not taste.** `critical`/`high` always block; `medium` blocks when
   it is a reachable `BUG`, `SEC`, `ARCH` boundary break, or contract issue; `low`/`info` suggest.
5. **Evidence or it is not a finding.** Cite `file:line` and a one-line evidence excerpt. Inferred
   claims carry `confidence: medium` plus the exact `verify` step, or move to `Open questions`.
6. **Minimal fix, author keeps ownership.** Propose the smallest correct change, not a rewrite.
7. **Do not re-teach the stack.** Link the rule or skill, state the consequence, move on.

## Workflow

### Phase 0 — Scope the diff and the linked issue

1. Read the PR description and the linked issue: intended behaviour, acceptance criteria, and
   stated non-goals. Mark the issue link as `UNKNOWN` if absent; ask rather than guessing intent.
2. Get the merge-base diff, not just the last commit:
   `git diff --stat origin/main...HEAD` and `git diff -U0 origin/main...HEAD`
   Use the repository's actual default branch when it is not `main`.
3. Read `git log --oneline origin/main..HEAD` to separate mechanical commits from behaviour
   changes, and detect unrelated refactors smuggled into the PR.
4. Run the deterministic floor and intersect it with the diff:
   `node ../../scripts/audit-scan.mjs --root . --format json --severity high`
   Keep a scanner finding only when its `file:line` is inside the changed hunks or is made wrong
   by them. Do not paste the catalogue; the review explains and prioritises.
5. Run `node ../../scripts/stack-detect.mjs --root . --format json` when versions decide migration
   safety (`vue2` vs `vue3`, Spring Boot 2 vs 3, Java 8 vs 17+).
6. Run the git hygiene check on the branch and read the commit series:
   `node ../../scripts/git-check.mjs --root . --base origin/main --conventional`
   Flag commits that are oversized, messages that do not state intent, mixed refactor+feature
   commits, generated files or secrets, and a branch that is stale relative to its base.
7. Run the naming check and intersect it with the diff:
   `node ../../scripts/naming-check.mjs --root . --format json`
   Report only `NAME-J-*`/`NAME-F-*` findings whose `file:line` is in the changed hunks, plus
   names introduced by the diff. Public API/property/event/DB renames are breaking changes.
8. Run the module boundary check and intersect it with the diff:
   `node ../../scripts/module-check.mjs --root . --format json`
   Block new global-layer placement, cross-context internal imports, context cycles, shared
   dumping, or cross-domain deep imports introduced by the diff.
9. If the diff exceeds roughly 800 changed lines, review by risk area (contract, security, state,
   migration) and say in the report that line-by-line approval is not what happened. A PR over
   ~400 changed lines is a review comment, not an approval.
10. Done when you can state base/head, issue intent, stacks touched, files by area, commit/PR
    hygiene, naming, module boundaries, and what "correct" must mean for this diff.

### Phase 1 — Contract review: Java DTO ↔ Vue TypeScript

Build a contract table and mark every surface `OK`, `DRIFT`, or `N/A`. Check at least:

| Surface | What to verify |
|---|---|
| Field names | Jackson naming strategy vs TS properties; no silent `snake_case`/`camelCase` mismatch |
| Types | `Long`/snowflake ids over 2^53 serialised as string; `UUID`; `BigDecimal` money as string or minor units |
| Nullability | `@NotNull`/optional vs TS `?`/`null`; `Optional` not serialised as `{ present }` |
| Enums | Jackson enum `name()` vs TS union; unknown-value fallback on the client |
| Dates and times | `LocalDate` date-only vs `Instant`/`OffsetDateTime`; ISO-8601, zone, no `new Date('yyyy-MM-dd')` traps |
| Pagination | Spring `Page` shape (`content`/`number`/`totalElements`) vs TS model; mapping in the ACL |
| Errors | RFC 7807 or custom envelope vs one `ApiError`; validation field errors; status codes |
| Status codes | 201 + `Location` on create, 204 with no body on delete, 409/422 consistency |
| Schema source | OpenAPI generated types vs hand-written DTO types; both sides changed together |

A wire change must be additive (new optional field) or versioned; rename/removal/type change is
`high` and blocking without a compatibility plan. Done when every surface has a status with
evidence, not "looks fine". For the full per-stack checklist, severity mapping, and comment
phrasing, load `references/review-checklist.md`.

### Phase 2 — Correctness and edge cases

1. Trace the changed path end-to-end: request → controller/handler → domain → response → API
   module → store → view. Name where it breaks on failure.
2. Check null/empty, slow/failed/partial responses, duplicate submit and races, pagination
   boundaries, timezone boundaries, transaction boundary and idempotency, expired auth.
3. Check the UI state contract introduced by the diff: loading, error, empty, and content;
   stale-response guard; retry path.
4. Stay inside the diff. If the trace needs unmodified code to fail, record `confidence: low`
   and the exact check, not a finding.
5. Done when at least one failure path is reasoned about or explicitly marked unverified.

### Phase 3 — Security

1. **Authorization, not just authentication.** Every new or changed endpoint needs an authz check;
   test tenant/ownership scoping for IDOR when an id comes from the client.
2. **Injection.** SQL/JPQL concatenation, MyBatis `${}` vs `#{}`, URL/path interpolation, log
   injection, unsafe deserialisation.
3. **XSS.** `v-html`, `innerHTML`, `eval`/`new Function`, user-controlled `href`/`src`, HTML
   sanitisation only with a maintained library and only where markup is genuinely required.
4. **Secrets and exposure.** Committed keys, `VITE_*` values (public in the bundle), tokens in
   web storage, PII in logs, debug endpoints, wildcard CORS with credentials.
5. **Other reachable surfaces.** CSRF for cookie auth, file upload validation, SSRF via a
   client-supplied URL, mass assignment from DTO to entity, new dependency risk.
6. Exploitable findings are `critical`/`high` and block. Mark each surface checked or `N/A`.
   Done when the security section is filled, not implied.

### Phase 4 — DDD boundary violations introduced by the diff

1. Backend: controller branches on business state or calls a repository, entity serialised at the
   HTTP boundary, cross-context imports or JPA relations, framework imports under `domain`,
   `@Transactional` in the wrong layer.
2. Frontend: `axios`/`fetch` in a component, cross-domain deep imports, god store, business rules
   in templates, `model/` importing Pinia/router.
3. Report only violations this diff introduces or worsens; a pre-existing wart is a follow-up.
4. Map each to the rule it breaks (`interfaces → application → domain`; `domains/<c>` is a
   context) and cite the checklist reference for depth instead of restating DDD theory.
5. Done when the report says "none introduced" or lists them with evidence.

### Phase 5 — Tests and migration safety

1. New behaviour needs a test that would fail without the change; a changed endpoint needs a
   contract/slice test; a changed async surface needs a failure-state test.
2. Migration safety: additive vs breaking API, DB migration reversibility/backfill/locks,
   feature flag or dual-read where a rollout spans deploys, page-per-page Vue 2/3 coexistence,
   no removed behaviour without a replacement.
3. CI: state whether typecheck and tests ran and passed. If you did not run them, write
   `not run`; never present an assumption as verification.
4. Missing test for a critical changed path is `high` (blocking); for a risky edge path,
   `medium` (blocking only when a reachable `BUG`/`SEC` consequence is shown).
5. Done when the report shows test evidence per changed use case and a rollback sentence.

### Phase 6 — Style and maintainability

Naming, formatting, dead code, commented-out code, file size, duplication, stale logging. These
are `low`/`info` and never block. Group them into one suggestion block instead of ten comments.

## Verdict rule

Blocking findings require a fix before merge. A finding is blocking when any of these is true:

- `severity` is `critical` or `high`;
- any contract surface is `DRIFT`, or a wire change is breaking without versioning;
- a `SEC` finding is reachable (authz gap, injection, XSS, exposed secret);
- the build, typecheck, or tests fail in the diff's scope, or a central claim cannot be verified;
- a changed critical path has no test (`high`).

Everything else is a suggestion. `medium` is blocking only when a reachable failure path makes it
`BUG`, `SEC`, `ARCH` boundary break, or contract-impacting; otherwise it is a non-blocking
suggestion. Map to the verdict:

- **BLOCK** — at least one blocking finding, or an unverified change to a critical contract.
- **APPROVE WITH SUGGESTIONS** — zero blocking findings, at least one non-blocking suggestion.
- **APPROVE** — no findings, or `info`-only.

After fixes, re-review only the changed hunks and the surfaces they touch. Do not reopen resolved
items without new evidence.

## Output contract

Write the report in the user's language; keep code, identifiers, paths, rule ids, and Maven/npm
coordinates in English.

```markdown
# Review: <PR title> (<base>...<head>)
**Verdict: BLOCK | APPROVE WITH SUGGESTIONS | APPROVE**
Blocking: <n> (critical <n>, high <n>) · Non-blocking: <n> · Files reviewed: <n>

## Scope
- Linked issue / intent: <link or UNKNOWN>
- Stacks touched: <Java backend / Vue frontend / both>
- Risk areas reviewed: contract, correctness, security, DDD, tests/migration

## Contract check
| Surface | Backend | Frontend | Status |
|---|---|---|---|
| order id | Long serialised as number | `id: number` | DRIFT |
| pagination | Spring Page | `Page<T>` | OK |

## Findings
| # | Severity | Category | File:line | Issue | Why it blocks / matters | Fix |
|---|---|---|---|---|---|---|
| 1 | high | BUG | `web/src/.../OrderView.vue:42` | `Long` id goes through `Number()` | ids above 2^53 silently change | keep the wire string |

## Git hygiene
- Branch/base: <name> vs <base>, ahead N / behind M
- Commits: <n>; `git-check` blocking findings: <none / list>
- Commit messages: <Conventional Commits / drift at sha>
- PR size: <changed lines>; split needed: <yes/no>

## Naming
- `naming-check` findings intersecting the diff: <none / list rule ids>
- Public API/props/events/DB renames: <none / list and both stacks updated>

## Module boundaries
- `module-check` findings intersecting the diff: <none / list rule ids>
- New code placed in the target context/domain: <yes / exceptions>
- Cross-context imports/cycles introduced: <none / list>

## Verified
- `<typecheck command>` → pass / fail / not run
- `<test command>` → pass / fail / not run
- `audit-scan` filtered to changed files → <n> findings, triaged
- Contract: <checked against controller/DTO + TS type, or "no runtime payload available">

## Open questions
- <inference that needs a runtime check, with the exact verify step>

## Out of scope (follow-ups)
- <pre-existing issue> → `java-vue-audit` (assess) / `java-vue-refactor` (plan and execute)
```

## Anti-patterns → corrections

| Anti-pattern | Why it hurts | Do instead |
|---|---|---|
| Style nits while contract drift is unmentioned | Priority inversion; ships a broken client | Contract and security first, style last |
| Reporting pre-existing defects as PR findings | Diff becomes unreviewable; author is blamed | Put them under `Out of scope` |
| "This is wrong" with no scenario | Author cannot act or reproduce | `file:line` + failure scenario + minimal fix |
| Demanding a rewrite in a review | Scope explosion; review becomes design work | Smallest fix now; refactor plan separately |
| Approving because CI is green | Tests may not cover the wire or the failure path | Read the diff and verify the contract yourself |
| Reviewing a huge diff line by line | Fatigue and missed criticals | Flag size; review by risk area |
| Re-teaching framework or DDD in comments | Noise; hides the actionable part | Link the rule/skill; one-line consequence |
| Copying scanner output as findings | Duplicates noise without prioritisation | Keep only diff-intersecting findings and explain them |

## Red flags

- Any finding without `file:line` and evidence.
- A `critical` or `high` finding with an `APPROVE` verdict.
- The contract section never names a field, shape, or status code.
- The linked issue was not read, or intent is guessed.
- Most blocking findings are style, or most findings are pre-existing code.
- A suggested fix is a full-file rewrite.
- "Tests pass" is written without running them or naming the command.
- A wire field changed but only one stack was touched.
- The PR is one giant commit or mixes refactor + feature + formatting; say so before approving.
- Names violate `naming-conventions` or rename a public field/prop/event without both stacks
  and a contract test; that is blocking even if the code works.
- New code is added to a global layer/folder, a context imports another context's internals, or
  the diff introduces a domain cycle/deep import → blocking architecture finding.
- A verified commit series is missing: the change is still uncommitted or the branch is stale.

## Related skills

- `java-vue-audit` — repo-wide findings, severity counts, architecture and debt assessment.
- `java-vue-refactor` — turn review findings into an executable, slice-by-slice plan.
- `vue-frontend` — frontend patterns and tests for the requested fix.
- `java-backend` — backend patterns, transactions, and validation for the requested fix.
- `ddd-architecture` — boundary and aggregate rationale before flagging a violation.
- `java-vue-stack` — version and build detection when migration safety depends on it.
- `git-workflow` — commit cadence, Conventional Commits, branch and PR size rules.
- `naming-conventions` — rule table and `naming-check` for names introduced by the diff.
- `module-structure` — module/directory rules and `module-check` for placement/boundary findings.
- `java-vue` — the package overview and skill routing.
