# Demo — audit a legacy Java/Vue repository, then refactor it toward DDD

This walkthrough uses the two committed fixtures, so it runs offline and produces a
reproducible result.

- `test/fixtures/legacy-mvc/` — deliberately un-modernised full stack (Spring Boot 2.7 /
  Java 8 / Vue 3 written with Vue 2 idioms).
- `test/fixtures/ddd-modular/` — the same business slice in the target DDD layout
  (Spring Boot 3.3 / Java 17 / Vue 3 + TypeScript), which audits clean.

## 0. Install

```bash
# absolute path to this package
dsh plugin --profile web add link:/data/code/dsh-plugin/dsh-java-vue
dsh --profile web          # restart to load the provider
```

Or install from the Web UI: Plugins → install from a local directory → select this package,
then confirm the eleven skills (`java-vue*`, `java-backend`, `ddd-architecture`, `vue-frontend`, `git-workflow`, `naming-conventions`, `module-structure`)
appear in the skill catalog. In an agent session, the catalog message and `skill(name)` confirm
the provider is live; no restart of the page is needed.

## 1. Detect the stack

Ask the agent:

> Audit this repository: `/data/code/dsh-plugin/dsh-java-vue/test/fixtures/legacy-mvc`

The `java-vue` router loads `java-vue-stack` first. It runs:

```bash
node <skill-base>/../../scripts/stack-detect.mjs --root <repo> --format json
```

Expected facts (from the fixture): `project.kind = "fullstack"`, Maven, Java 8, Spring Boot
2.7.18, JPA + MySQL, Vue 3 + Vite + Vuex + Axios, DDD maturity `none`, backend layout `legacy`,
and risks STACK-001 (Boot 2.x EOL), STACK-005 (package-by-layer), STACK-010 (no tests).

## 2. Audit the existing code

The `java-vue-audit` skill runs:

```bash
node <skill-base>/../../scripts/audit-scan.mjs --root <repo> --format json --max-findings 300
```

Expected on `legacy-mvc`: ~45 deterministic findings, including:

| Severity | Rule | Example |
|---|---|---|
| critical | JV009 | SQL assembled by a `StringBuilder` with user input in `OrderService.searchOrders` |
| critical | JV012 | DB password in `application.yml` |
| critical | X001 | `VITE_API_TOKEN` in `frontend/.env` |
| high | JV001 / JV006 | controller injects `OrderRepository` and returns `OrderEntity` |
| high | JV007 | `catch (Exception e) { log.error(...) }` without rethrow |
| high | FE003 | `v-html="order.customerName"` |
| high | FE007 | `this.$set(...)` in a Vue 3 project |
| medium | JV003 / JV005 / JV013 / JV016 / JV017 / FE001 / FE004 / FE005 | god service, field injection, wildcard CORS, missing `@Valid`, N+1, Options API, 590-line SFC, keyless `v-for` |

The skill then adds semantic findings (boundary design, contract drift, missing tests) and
produces the report described in `assets/skills/java-vue-audit/SKILL.md`:

1. one-paragraph verdict,
2. stack summary,
3. findings table (`severity`, `ruleId`, `file:line`, evidence, why it matters),
4. top 5 root causes,
5. prioritised fix batches,
6. unknowns / verify list.

## 3. Review a specific change

For a pull request instead of a repository, ask:

> Review this diff before merge: <paste diff or path>

`java-vue-review` is diff-scoped: it checks the Java DTO ↔ Vue TypeScript contract, correctness,
security, DDD boundaries introduced by the change, tests, and returns a blocking / non-blocking
verdict. Repo-wide archaeology stays with `java-vue-audit`.

## 4. Plan and execute the DDD refactor

> Refactor `legacy-mvc` toward the DDD target layout, one slice at a time.

`java-vue-refactor` loads `ddd-architecture` when a boundary decision is missing, then:

1. **Characterization tests first** — pin the current behaviour of the slice being moved
   (`OrderController.create`, `OrderService.searchOrders`).
2. **Bounded-context map** — `order` is the first context; `reporting` and `csv-export` are
   separate behaviours inside the same service today.
3. **Strangler slices** — one vertical slice per step, each ending green:

   | Slice | Move | Proof |
   |---|---|---|
   | 1 | `OrderEntity` → `domain/model/Order` aggregate with `place()`, `cancel()` | domain unit tests, no Spring imports |
   | 2 | `OrderRepository` → domain port + `JpaOrderRepository` adapter | @DataJpaTest for the adapter |
   | 3 | controller calls `PlaceOrderHandler` / `OrderQueryHandler`; DTO response mapping | @WebMvcTest + handler tests |
   | 4 | SQL builder → MyBatis/JPA parameter binding with a read port | query test, no concatenation |
   | 5 | frontend `domains/order/{api,model,stores,components,views}`; remove axios from components | Vitest per store/component, Playwright for the page |
   | 6 | delete legacy packages, enforce ArchUnit rule in CI | `mvn verify` green |

4. **Completion gate** — build, tests, lint, and the scanner report must be attached. The
   refactor report lists what is intentionally not migrated yet (for example the CSV export
   endpoint may stay as a query handler for one release).

Reference target: `docs/DDD-BASELINE.md`; migration recipes:
`assets/skills/java-vue-refactor/references/refactor-playbook.md`.

## 5. Check naming before review

The `naming-conventions` skill turns identifiers into hard rules. The checker is read-only:

```bash
node <skill-base>/../../scripts/naming-check.mjs --root <repo> --format json
node <skill-base>/../../scripts/naming-check.mjs --root <repo> --format markdown
```

`legacy-mvc` reports `NAME-F-001` (`BigOrderComponent.vue`) and `NAME-J-003`
(`OrderEntity` in the domain-ish entity package) as examples; the clean reference
`ddd-modular` reports zero. Before a commit, fix new/renamed identifiers and run the manual
checklist in `references/tooling-and-review.md` §5 (domain language, role intent, boolean
polarity). Checkstyle/ESLint configs are in `references/checkstyle-naming.xml` and
`references/eslint-naming.config.mjs`.

## 6. Check module structure and plan the remediation

```bash
node <skill-base>/../../scripts/module-check.mjs --root <repo> --format markdown
node <skill-base>/../../scripts/module-check.mjs --root <repo> --format json
```

`legacy-mvc` reports `MOD-J-001` (package-by-layer) and `MOD-F-001` (flat frontend);
`ddd-modular` reports zero. The `module-structure` skill turns those findings into a context
map, dependency graph, and slice plan; `references/remediation-playbook.md` defines the
remediation rules (`MOD-R-*`). Each slice ends with `module-check` clean for the touched scope,
the ArchUnit/Spring Modulith or frontend boundary guard green, and one Git commit.

## 7. Commit each verified slice (Git gate)

After a slice passes `mvn verify` / `pnpm test`, commit it **immediately** instead of accumulating
the whole refactor. The `git-workflow` skill drives this; the check is read-only:

```bash
node <skill-base>/../../scripts/git-check.mjs --root <repo> --base main --conventional
git add <slice paths>
git commit -m "refactor(order): move place-order into an application handler" -m "<why; wrap at 72>"
```

Expected flow across the slices from step 4: one `test:` commit for the characterization tests,
then one commit per vertical slice (`refactor:`, `feat:` where behaviour was added), each with its
tests. A verified slice left uncommitted fails the refactor completion gate. When the branch is
reviewed, `git-check` also reports commit message/PR size issues to fix before merge.

## 8. Confirm the clean reference

```bash
node <skill-base>/../../scripts/audit-scan.mjs --root test/fixtures/ddd-modular --format json
# expected: "findings": 0
node <skill-base>/../../scripts/module-check.mjs --root test/fixtures/ddd-modular --format json
# expected: "findings": 0
```

Run the package's own test suite:

```bash
cd dsh-java-vue && node --test test/*.test.mjs
```
