---
name: ddd-architecture
description: "Design and refactor architecture with Domain-Driven Design: bounded contexts, context maps, aggregates and invariants, domain events, repository ports, anti-corruption layers, and modular-monolith boundaries, plus the decision tree and sequencing for moving a legacy MVC codebase to DDD. Use when the user asks how to split a system, model a domain, place a boundary, size an aggregate, or plan a DDD refactor before code changes. Also triggers on DDD、领域驱动、领域建模、限界上下文、架构设计、重构架构。"
whenToUse: "A modeling or boundary decision must be made before code is written, or a migration must be sequenced before anyone edits packages."
---

# DDD architecture design

Decide boundaries, models, and migration order before code moves. The deliverable is a context
map, a per-context aggregate design, and a sequenced slice plan that a backend skill can execute.
Default stance: a modular monolith with enforced boundaries; DDD only where the domain complexity
earns it; incremental slices, never a big-bang package rename.

`<skill-base>/../../docs/DDD-BASELINE.md` is the source of truth for the target layout (§3), legacy mapping (§2), context
mapping (§5), and the definition of done for a slice (§6). This skill decides; it does not carry
Spring recipes — those are in `java-backend`.

## When to use

- "How should we split this monolith?" / "Where does this feature belong?"
- "Model this domain", "find the aggregates", "why is this entity 2,000 lines?"
- "Plan a DDD refactor of this legacy MVC repo" — design phase, before `java-vue-refactor`.
- "Should this become a microservice?" — deployment-boundary decision.
- "The same order/stock/payment rule is implemented three times."
- Greenfield: "define the bounded contexts before we start."

## When not to use

- `java-backend` — Spring mechanics of a decided design: endpoints, transactions, N+1, tests.
- `java-vue-refactor` — executing an accepted migration plan, slice by slice.
- `java-vue-audit` — deterministic evidence about the current state, no design.
- `java-vue-review` — diff-scoped review of an implementation.
- `java-vue-stack` — only detecting the stack profile.
- `vue-frontend` — frontend implementation; this skill only maps contexts to `domains/<name>`.
- `java-vue` — routing when the request spans backend and frontend.

## Core principles

1. **Boundaries beat layers.** A bounded context is the unit: one backend module and one frontend `domains/<name>` folder (DDD-BASELINE §3–§4). Contexts matter more than layer names.
2. **Complexity earns DDD.** Transaction-script is a legitimate answer for CRUD. Use strategic DDD where teams/terms conflict, tactical DDD where invariants exist; say what the fallback loses. If the user explicitly rejects DDD, state what is given up (invariant protection, enforced boundaries) and keep the module/context boundaries anyway.
3. **One aggregate = one consistency boundary = one transaction.** Cross-aggregate consistency is eventual and expressed by domain events (DDD-BASELINE §1).
4. **Model the language.** Ubiquitous-language terms become type and method names. A term with two meanings marks a context boundary — not a shared entity.
5. **The first artifact is a context map, not a package tree.** Migrate by behaviour-preserving slices that end in a green build (DDD-BASELINE §5).
6. **Integrate through published contracts.** ACL, port, or event at every boundary; no shared mutable tables and no cross-context JPA relations.
7. **Modular monolith by default.** Microservices need independent-deployment pressure (team ownership, scaling, release cadence) — not "we do DDD" as the reason.

## Workflow

### Phase 0 — Facts before models (20 minutes)

```bash
node ../../scripts/stack-detect.mjs --root <repo> --format json
node ../../scripts/audit-scan.mjs --root <repo> --format json --severity high
```

Read `ddd.maturity`, `ddd.score`, `ddd.violations`, `backend.modules[].layers`, the module count,
and the `ARCH` findings. Done when you can name the largest context-shaped package, its coupling
hotspots, and whether the current layout is `legacy | partial | ddd`. If only a verbal description
is available, write every assumption into the report — do not present inferred boundaries as facts.

### Phase 1 — 30-minute context identification (before drawing anything)

1. **Nouns (5 min).** Entity/table names, route paths, UI menus, permission strings — one flat list.
2. **Verbs (5 min).** Use-case names and endpoint paths (`POST /orders/{id}/cancel` → "cancel order").
3. **Cluster (10 min).** Group nouns+verbs sharing (a) lifecycle, (b) data ownership, (c) rules, (d) change cadence. Each cluster is a candidate context.
4. **Name (5 min).** Business term, never technical: `Billing`, not `PaymentService`; `Fulfilment`, not `OrderUtils`. Two clusters that insist on the same term with different rules are two contexts — keep both names qualified (`Order` in Sales vs `Order` in Billing).
5. **Validate (5 min).** A candidate must own its writes, have a distinguishable language, and change without a coordinated release. Reject clusters that are just screens or technical layers.
6. **Map (5 min).** One relation per pair (shared kernel, customer/supplier, conformist, ACL, separate ways), direction, sync vs async. A typical monolith produces 3–7 contexts; 20 means the clusters are layers in disguise.

Done when each context maps 1:1 to a backend module and a frontend `domains/<name>` folder, and
the map is a table another engineer could implement.

### Phase 2 — Event storming lite (60–90 minutes, one session)

1. **Timeline.** One sticky per domain event, past tense (`OrderPlaced`, `PaymentCaptured`), left to right. Events only — no commands yet.
2. **Commands.** For each event, the command that triggers it and its actor (user, scheduler, external system).
3. **Aggregates.** Circle command+event pairs that must be consistent together; each circle is an aggregate candidate named by noun.
4. **Policies.** "Whenever X then Y" — these become event handlers/sagas, never direct service calls across contexts.
5. **Hotspots.** Ambiguous terms, conflicting rules, missing events, manual workarounds — these are questions for the domain expert, not code to be written around.

Done when every command has an owner aggregate, every event has a producer and at least one
consumer/policy, and hotspots are listed as open questions.

### Phase 3 — Aggregate and invariant design

- Size by invariant: the smallest set of objects that must be consistent in one transaction. Rules that must hold simultaneously → one aggregate; consistency that can lag → separate aggregates plus an event.
- Prefer small aggregates (one root, a few entities, value objects). Large aggregates mean lock contention, long transactions, and slow tests.
- Every invariant is a sentence with a pass/fail test: `assertThatThrownBy(() -> order.cancel()).isInstanceOf(OrderShippedException.class)`.
- Reference other aggregates by id; load them through ports only when a command actually needs them.
- Events are past-tense records carrying the facts consumers need: aggregate id, business data, occurrence time — never entity references.
- Per use case, name the single aggregate modified and the side effects that run after commit.

Done when each aggregate has 2–6 invariants written as testable sentences plus its emitted
events. If an aggregate has 12 invariants, it is two aggregates.

### Phase 4 — Context map and integration choices

| Relation | Use when | Artifact |
|---|---|---|
| Shared kernel | A true value object (`Money`, `OrderId`) used by 3+ contexts | Immutable types in `shared/`; otherwise duplicate |
| Customer/supplier | Upstream can plan for downstream needs | Upstream publishes an application port/API; downstream consumes it |
| Conformist | Upstream will not adapt | Downstream ACL maps the upstream DTO; no domain leak |
| Anti-corruption layer | Legacy or vendor model differs from the domain | `infrastructure/external/<upstream>` adapter + mapping tests |
| Separate ways | No immediate integration need | Keep packages apart; duplicate small types instead of coupling |

Rules: synchronous calls for queries and commands that need an immediate answer; domain events
for side effects and cross-context consistency; each integration has a contract test and an
explicit failure mode (timeout, retry, dead letter). Contexts map to frontend `domains/<name>`
folders — hand implementation to `vue-frontend`.

### Phase 5 — Legacy MVC → DDD: decide, then sequence

```text
Is the domain actually complex (rules beyond CRUD, multiple invariants, frequent rule changes)?
├─ no  → layered / transaction-script is fine; keep module boundaries, document the fallback
└─ yes → time and ownership for a staged migration?
   ├─ no  → tactical only: extract aggregates in the 1–2 hottest services; leave the layout
   └─ yes → strategic first: Phase 1–4 context map
       ├─ boundaries contested → run event storming (Phase 2); do not rename packages yet
       └─ boundaries agreed → migrate one context at a time, one slice at a time
           ├─ tests exist → characterization tests, then strangler slices
           └─ no tests   → add characterization tests at the HTTP boundary first (hard blocker)
```

Sequencing rules:

1. Never start with a package rename. Start with the context map and one vertical slice in the highest-change, lowest-coupling context.
2. One context at a time; inside it one use case per slice; every slice ends green (DDD-BASELINE §6).
3. Keep the external contract; route legacy → new behind a facade, then delete the old path in the same slice.
4. Move invariants before moving classes — a relocated anemic entity is only a renamed one.
5. Do not introduce microservices during the refactor unless independent-deployment pressure is already proven.
6. Stop signals: a table mutated by two contexts, no tests and no budget to add them, rules only one person understands → freeze the slice, report, escalate.

Done when the plan names the order of contexts, the first three slices, the rollback point, and
what intentionally stays legacy.

### Phase 6 — Produce the design artifact

Return the sections below. Load `references/pattern-catalog.md` when you need the trigger, shape,
failure mode, and test signal for a specific tactical pattern (aggregate, value object, event,
repository port, domain service, ACL, specification, read model/CQRS-lite).

## Output contract

```markdown
## Domain design
1. Scope and facts — repo, stack profile, current layout, DDD maturity, assumptions
2. Context map — table: context | responsibility | owned data | language | owner
3. Integration — relation per pair, sync/async, contract, ACL needed, failure mode
4. Aggregates — per context: root, invariants as testable sentences, events, repository port
5. Migration plan — decision (full/tactical/none), context order, first three slices, rollback, what stays legacy
6. Open questions — event-storming hotspots and assumptions to validate with the domain expert
```

## Decision table

| Situation | DDD scope | First artifact | Avoid |
|---|---|---|---|
| CRUD admin/config panel | none | module boundary + thin CRUD | aggregates, events |
| Rules in one aggregate, one team | tactical | aggregate + value objects + repository port | context-map ceremony |
| Several teams, overlapping terms | strategic | context map + context owners | shared entities |
| Legacy monolith, high change | strategic + tactical | context map, then slice plan | big-bang rename |
| Vendor/external model | ACL only | adapter + mapping tests | vendor types in the domain |
| Event-driven integration | strategic + events | event catalog + outbox | dual writes |
| Read-heavy reporting | CQRS-lite | read model + projections | loading aggregates for lists |
| "Make it microservices" | neither | deployment-pressure analysis | distributed monolith |

## Anti-patterns → corrections

| Anti-pattern | Why it hurts | Do instead |
|---|---|---|
| Anemic entity moved into `domain/model` | Rename without modelling; invariants still elsewhere | Move the invariants and behaviour first |
| God aggregate over order+payment+stock | Lock contention, long transactions, coupled releases | Split by invariant; event for cross-aggregate consistency |
| Bounded context = layer or technical service | Wrong boundary, same coupling renamed | Name by business capability and owned data |
| Shared database table across contexts | Hidden coupling, simultaneous releases | Each context owns its writes; contracts/events |
| Domain event carries an entity or is a CRUD notice | Leaks internals, forces consumer changes | Event = immutable facts, ids only |
| Microservices as a DDD outcome | Distributed monolith | Modular monolith first; split on proven pressure |
| Big-bang package rename | No green build, no learning, no rollback | Behaviour-preserving slices |
| `JpaRepository` exposed to application | Persistence model becomes the domain model | Repository port per aggregate root |
| "We do DDD" on pure CRUD | Cost with no benefit | Transaction script + module boundaries |

## Red flags

- You cannot state an invariant as one sentence with a pass/fail test.
- Two contexts need one table's columns consistent in real time — the boundary is wrong.
- A "bounded context" has 15+ entities or shares entities with another context.
- The plan's first step is "rename packages to domain/application/infrastructure".
- A domain event references a JPA entity or the full aggregate.
- The design requires distributed transactions.
- The user asks for microservices but cannot name a deployment or release-cadence reason.

## Related skills

- `java-backend` — Spring mechanics of the decided layout: endpoints, transactions, persistence, tests.
- `java-vue-refactor` — execute the sequenced migration with rollback points.
- `java-vue-audit` — evidence for the current state and `ARCH` findings.
- `java-vue-review` — review the implementation diff against this design.
- `java-vue-stack` — the stack profile that feeds Phase 0.
- `vue-frontend` — `domains/<name>` implementation behind each context.
- `module-structure` — the physical package/directory rules and the remediation plan for the decided contexts.
- `java-vue` — full-stack routing.
