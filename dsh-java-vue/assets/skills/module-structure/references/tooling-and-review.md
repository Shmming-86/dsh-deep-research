# Module tooling, sources, and review

Companion to `module-structure/SKILL.md`. It records the authoritative sources and versions,
the automated/manual split, and the checks that keep boundaries from rotting.

## 1. Sources and versions

| Source | Version / date | What it contributes |
|---|---|---|
| Clean Architecture — Robert C. Martin | Article 2012-08-13; book 2017 | The Dependency Rule: source dependencies point inward; frameworks/DB are details |
| Hexagonal Architecture (Ports & Adapters) — Alistair Cockburn | Original article 2005-09-04 (v0.9) | Inside/outside asymmetry; ports + adapters; application testable without UI/DB |
| Screaming Architecture — Robert C. Martin | 2011-09-30 | Top-level structure should scream business use cases, not frameworks/layers |
| Domain-Driven Design — Eric Evans | 2003 | Bounded contexts, context map, anti-corruption layer |
| Implementing Domain-Driven Design — Vaughn Vernon | 2013 | Context relationships, modules, events, practical modeling |
| Spring Modulith reference | 2.2.0 (2026 docs) | Application modules, internal API packages, `ApplicationModules.verify()` |
| ArchUnit | 1.5.1 (2026) | Layered/onion rules, slices free of cycles, dependency checks |
| Maven Standard Directory Layout | Last published 2026-11-27 | `src/main/java`, `src/test/java`, resources, `target` |
| Google Java Style Guide — source file structure | commit `a9c5f82b19811f1552d73df384a9f9d7c75ca16e` | One top-level class per file; package declaration; standard file structure |
| Feature-Sliced Design (FSD) | v2.1 (2026 docs) | Frontend layers, slices, segments, public API, downward imports only |
| Vue.js Style Guide | Vue 3.5.45 docs | SFC/component conventions that the domain layout must respect |
| dependency-cruiser | 18.8.0 | Frontend/module dependency graph and forbidden-dependency rules |
| eslint-plugin-boundaries | 7.4.5 | ESLint element/type boundary rules for TS/Vue imports |

The local rule ids (`MOD-J-*`, `MOD-F-*`, `MOD-R-*`) are this package's own and have no meaning
outside it. The tables are original summaries, not copied text.

## 2. Automated check

```bash
node <skill-base>/../../scripts/module-check.mjs --root <repo> --format json
node <skill-base>/../../scripts/module-check.mjs --root <repo> --format markdown
node <skill-base>/../../scripts/module-check.mjs --root <repo> --format summary
```

Read-only. Exit `0` if the scan completes (findings may exist); exit `2` for usage/root errors.
The output has:

- `backend`: contexts (name, package, files, layers), legacy layout flag, cross-context edges;
- `frontend`: src root, domain contexts (files, segments), edges;
- `findings`: `ruleId`, `severity`, `category`, `file`, `line`, `evidence`, `message`, `fix`;
- `summary`: counts by severity/rule.

Rule ids implemented:

| Rule | Checks |
|---|---|
| `MOD-J-001` | global controller/service/repository/entity layer packages |
| `MOD-J-002` | context missing expected layers |
| `MOD-J-003` | domain/layer dependency direction and framework imports |
| `MOD-J-004` | cross-context import of domain/infrastructure/internal types |
| `MOD-J-005` | context dependency cycle |
| `MOD-J-006` | shared/common dumping ground or shared→context import |
| `MOD-J-007` | package vs source path mismatch |
| `MOD-J-008` | Java source outside `src/main/java` / `src/test/java` |
| `MOD-J-009` | context size over the review budget |
| `MOD-F-001` | flat frontend layers (`components/views/stores/api`) |
| `MOD-F-002` | domain missing `api`/`model` |
| `MOD-F-003` | cross-domain deep import |
| `MOD-F-004` | frontend domain cycle |
| `MOD-F-005` | shared→domain import or domain→utils/common/helpers |
| `MOD-F-006` | frontend domain size over the review budget |
| `MOD-F-007` | mixed context roots (`domains/features/modules`) |

Not automated: bounded-context correctness, ownership, the right module split, build-module
extraction decisions, public-surface intent, and the FSD alternative. Use the manual checklist
in §6.

## 3. Java enforcement

### ArchUnit (works with plain JUnit 5)

Add a test under `src/test/java/<base>/architecture/ModuleStructureTest.java`. The exact
pattern depends on the base package; adapt `com.acme`:

```java
package com.acme.architecture;

import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;
import static com.tngtech.archunit.library.dependencies.SlicesRuleDefinition.slices;

import com.tngtech.archunit.junit.AnalyzeClasses;
import com.tngtech.archunit.junit.ArchTest;
import com.tngtech.archunit.lang.ArchRule;

@AnalyzeClasses(packages = "com.acme")
class ModuleStructureTest {

  @ArchTest
  static final ArchRule domainIsPlain = noClasses()
      .that().resideInAPackage("..domain..")
      .should().dependOnClassesThat()
      .resideInAnyPackage(
          "org.springframework..",
          "jakarta.persistence..",
          "..infrastructure..");

  @ArchTest
  static final ArchRule contextsHaveNoCycles = slices()
      .matching("com.acme.(*)..")
      .should().beFreeOfCycles();

  @ArchTest
  static final ArchRule interfacesDoNotTouchPersistence = noClasses()
      .that().resideInAPackage("..interfaces..")
      .should().dependOnClassesThat()
      .resideInAnyPackage("..repository..", "..entity..", "..dao..", "..mapper..");
}
```

Dependency: `com.tngtech.archunit:archunit-junit5:1.5.1` (test scope). The slice pattern's
capture (`(*)`) is the context segment; verify it against your base package before enabling.

### Spring Modulith (when the app uses it)

Declare application modules and add one verification test:

```java
@Test
void verifiesModuleStructure() {
  ApplicationModules.of(Application.class).verify();
}
```

Spring Modulith 2.2.0 rejects references to another module's internal packages and checks the
module dependency graph. Use it for `MOD-J-004`/`MOD-J-011`; use ArchUnit for layer and cycle
checks the app does not express as Modulith modules.

### CI gate

Run the boundary test with the normal test suite (no separate tool needed). If the legacy code
cannot pass yet, add explicit temporary exceptions in the test, commit the guard, and shrink the
list every slice. A guard with permanent broad exceptions is not a guard.

## 4. Frontend enforcement

Recommended options (choose one, not both):

- **eslint-plugin-boundaries 7.4.5** — define element types for `app`, `shared`, `domain`,
  domain `api`/`internal`; allow `app → any`, `domain → shared`, same-domain internals, and the
  target domain's `api`; forbid `shared → domain` and deep cross-domain imports. Run with
  `--max-warnings 0`.
- **dependency-cruiser 18.8.0** — enforce the same graph on `.ts` modules and acyclic domains;
  add a `no-circular` rule for `src/domains`.
- **Vue SFC**: ensure the chosen tool parses `.vue` imports (eslint-plugin-boundaries works
  through the Vue parser; dependency-cruiser needs a Vue-capable parser/resolver). Do not claim a
  boundary is enforced if `.vue` files are skipped.

Minimum CI rules:

1. `shared` must not depend on `domains`.
2. `domains/A` may depend on `domains/B` only through `domains/B/api/**` (or explicit
   `index.ts`).
3. No circular dependencies under `src/domains`.
4. `app` may depend on anything; no domain may depend on `app`.

## 5. Manual review checklist

- [ ] Every context/domain has an owner and a one-paragraph contract (published API, routes,
      state).
- [ ] The context map and directory tree agree; no orphan folder or empty module.
- [ ] Public surface: only application ports/use cases and interfaces DTOs cross a context;
      entities/repositories/stores stay internal.
- [ ] Shared contains only stable primitives/generic UI/lib; no domain logic.
- [ ] Build modules (if any) follow contexts/deployables, not technical layers.
- [ ] Tests mirror contexts; characterization tests exist for moved slices.
- [ ] Boundary guard fails on a reintroduced edge; exception list is shrinking.
- [ ] Frontend context-root convention is consistent; routes are domain-owned.
- [ ] Size-budget breaches have a split plan.
- [ ] Exceptions are documented with owner and expiry.

## 6. Migration and exception policy

1. New code follows the target layout immediately.
2. Existing code is moved only in a verified slice (`remediation-playbook.md`); no big-bang.
3. Public API/route changes are breaking changes and get their own slice with both stacks
   updated.
4. Build-module extraction comes after package boundaries are stable and tested.
5. A deliberate exception (for example a legacy context that must stay in one package for a
   release) is recorded in an ADR/module doc with an expiry; it is not hidden in the checker.
6. Do not introduce `shared`/`common` to break a cycle; invert the dependency or split the
   context.

## 7. Limitations and false positives

- `module-check` analyses paths, package declarations, and imports; it does not compile or use
  bytecode. It can miss reflective/dynamic dependencies and annotation-processor-generated code.
- Context detection requires the DDD layer segment (`domain`/`application`/`infrastructure`/
  `interfaces`). A context with a different layer naming may be under-detected; map your names
  in the reference or use package-by-context first.
- Frontend alias resolution covers `@/` and `~/`; other aliases need an adapter. SFC template
  imports and dynamic imports are not all resolved.
- Size budgets are review thresholds, not architecture truths.
- A clean checker is not a clean design: run the manual checklist and validate the context map
  with `ddd-architecture`.
