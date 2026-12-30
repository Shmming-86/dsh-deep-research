# Technology signals and compatibility checks

Reference for `java-vue-stack`. Load when the stack profile needs interpretation, when a
version combination decides the migration order, or when the scanner's heuristics look wrong.

## 1. Version compatibility gates

| Combination | Verdict | Consequence |
|---|---|---|
| Spring Boot 2.7 + Java 8 | supported but end-of-life | Boot 2.7 OSS support ended 2023-11; migration to 3.x needs Java 17+ and `javax` → `jakarta` |
| Spring Boot 2.7 + Java 11/17 | works | can migrate Boot and Java separately; do Boot first or Java first, not both in one slice |
| Spring Boot 3.x + Java 17/21 | supported | baseline for this pack |
| Spring Boot 3.x + `javax.*` imports | **broken** | compile/runtime failure; `jakarta.*` required (servlet, validation, persistence, annotation) |
| Spring Boot 3.x + Java 8/11 | **broken** | Boot 3 requires 17+ |
| Spring Cloud release train mismatched to Boot | risky | Spring Cloud must match the Boot minor (release-train compatibility table) |
| SNAPSHOT/RC dependencies | risky | pin or isolate before a refactor |
| Vue 2.7 + `@vue/composition-api` | legacy bridge | migration to Vue 3 possible in slices; Composition API code already exists |
| Vue 2.x (any) | **end-of-life** (2023-12-31) | security fixes stop; plan migration |
| Vue 3 + Vuex 4 | works, but legacy idiom | prefer Pinia for new code; migrate stores per context |
| Vue 3 + Element UI | **incompatible** | Element UI is Vue 2; Element Plus is the Vue 3 line |
| Vue 3 + vue-router 3 | **incompatible** | Vue 3 needs vue-router 4 |
| Vue 3 + `@vue/cli-service` (webpack) | works | Vite migration is optional, not required for correctness |
| Nuxt 2 | Vue 2 / EOL | Nuxt 3 is a rewrite, not a dependency bump |
| Nuxt 3 | Vue 3 + Vite | treat `domains/<context>` layout as optional; Nuxt has its own directory conventions |

## 2. What each signal means

### Backend

- **`web: spring-mvc` vs `spring-webflux`**: MVC is blocking/servlet; WebFlux is reactive. Do
  not mix blocking JPA calls inside a WebFlux pipeline without `boundedElastic`; treat the
  choice as architectural, not cosmetic.
- **`persistence: jpa`**: entities + repositories; aggregate mapping and lazy loading matter.
  **`mybatis`/`mybatis-plus`**: SQL-first; mapper XML becomes the audit target (`${}` injection,
  `SELECT *`, missing pagination).
- **`persistence: jdbc`**: explicit SQL; check transaction boundary and row mapping.
- **`security: spring-security`**: authorization rules live in config and method annotations;
  a legacy `WebSecurityConfigurerAdapter` means Boot 2 idiom.
- **`messaging: kafka`**: outbox/idempotency concerns; an audit should check dual-write.
- **`batch: true`**: long transactions; separate from request-path use cases.
- **`cloud: true`**: service discovery/config; version alignment with Boot is mandatory.
- **`mapping: mapstruct`**: DTO mapping generated; if absent, mapping is manual and duplicated.

### Frontend

- **`buildTool: vite`**: `import.meta.env.VITE_*`; code-splitting by dynamic import.
  **`vue-cli`**: `process.env.VUE_APP_*`; webpack config in `vue.config.js`.
- **`state: pinia`**: setup stores; **`vuex`**: mutations/actions split — migration changes
  call sites, so do it per domain.
- **`ui`**: element-plus (Vue 3) vs element-ui (Vue 2) is a hard compatibility line.
- **`http: axios`**: interceptor configuration is the natural home of the API layer; if no
  single client exists, the audit should flag it.
- **`language: typescript`** with `strict: false` is only half a signal; check `tsconfig.json`.
- **`testing: vitest|jest|cypress|playwright`**: unit/component vs e2e; a Playwright-only setup
  has no fast feedback for refactors.

## 3. Monorepo and multi-module handling

- **Maven multi-module**: the parent POM owns versions; child modules own sources. Report every
  module with Java files, and resolve inherited versions from the parent.
- **Gradle multi-project**: read `settings.gradle(.kts)` `include(...)`; versions often come
  from `buildSrc`, a version catalog (`libs.versions.toml`), or a plugin block.
- **pnpm/npm/yarn workspaces**: every `package.json` under the workspace can be an app or a
  library. Only Vue-bearing packages are frontend apps; a design-system package may have Vue as
  a peer dependency and should not be counted as an app.
- **Backend + frontend in one repo**: `project.kind = fullstack`. Look for a shared contract
  artifact (OpenAPI file, generated TS types). If none exists, contract drift is a top risk.
- **Nested unrelated projects**: if two apps do not share a build, report them separately and
  ask which one is in scope; do not average versions.

## 4. Interpreting DDD evidence

The scanner's maturity score is a heuristic. Trust these signals in order:

1. **Domain layer purity** — the strongest signal. `domain` packages with no framework imports
   and real behaviour methods mean tactical DDD is present.
2. **Application layer** — command/query handlers with transaction boundaries, not a single
   `XxxService` per entity.
3. **Ports and adapters** — repository interfaces declared in `domain` (or `application`) and
   implemented in `infrastructure`; if `JpaRepository` is injected everywhere, it is not DDD.
4. **Context boundaries** — package-by-context first, then layers. A pure package-by-layer tree
   with `domain` renamed on top is not a bounded context.
5. **Frontend domains** — `domains/<context>` with an API module. A `components/` + `views/`
   tree with global stores is not aligned.

If signals conflict, report the lower maturity and name the evidence. Do not upgrade maturity
because of folder names alone.

## 5. Risk catalogue emitted by the scanner

| Id | Meaning | Default next action |
|---|---|---|
| STACK-001 | Spring Boot 2.x EOL | plan Boot 3 + Java 17 migration |
| STACK-002 | Boot 3 with `javax.*` imports | fix namespace before anything else |
| STACK-003 | Boot 3 with Java < 17 | upgrade the toolchain |
| STACK-004 | Java < 17 on Boot 2.x | schedule Java upgrade |
| STACK-005 | package-by-layer without domain | DDD refactor candidate |
| STACK-006 | DDD dependency violations | fix boundaries before adding features |
| STACK-007 | Vue 2 EOL | Vue 3 migration plan |
| STACK-008 | frontend without TypeScript | optional, low priority |
| STACK-009 | multiple state libraries | converge on one per context |
| STACK-010 | no tests | add a characterization test before any refactor |

Treat these as inputs to the audit's prioritisation, not as user-facing defect claims: the
audit skill turns them into findings with file evidence.
