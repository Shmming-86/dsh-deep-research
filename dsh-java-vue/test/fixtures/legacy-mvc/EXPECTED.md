# legacy-mvc — expected scanner results

This fixture is a deliberately un-modernised full-stack slice. It exists so `stack-detect.mjs`
and `audit-scan.mjs` have stable input with known anti-patterns, and so `docs/DEMO.md` can show
what a realistic report looks like without inventing a repository.

Every `file:line` below was verified with `grep -n` against the committed content (commands at
the end). Line numbers are claims: if a file changes, update the claim. Rule ids and
severities are the deterministic `java-vue-audit` catalog (JV* = Java/backend, FE* = frontend,
X* = cross-stack).

The fixture contains no binaries and is not buildable by design. All hosts, credentials and
tokens are fake.

## 1. Stack profile (what `stack-detect.mjs` should report)

Expected shape, values derived from the files themselves:

```jsonc
{
  "project": { "kind": "fullstack", "name": "legacy-mvc" },
  "backend": {
    "build": "maven",
    "javaVersion": "8",              // pom.xml property java.version = 1.8
    "springBootVersion": "2.7.18",   // backend/pom.xml:10
    "modules": [{
      "path": "backend",
      "artifactId": "legacy-order-api",
      "layers": { "controller": 1, "service": 1, "repository": 1, "entity": 1, "domain": 0, "application": 0, "infrastructure": 0 },
      "ddd": { "layout": "legacy", "confidence": "high" }
    }]
  },
  "frontend": {
    "framework": "vue3",
    "version": "3.4.x",              // frontend/package.json:12
    "buildTool": "vite",
    "language": "javascript",
    "state": ["vuex"],
    "http": ["axios"]
  },
  "ddd": { "maturity": "none", "detectedLayers": [], "missingLayers": ["domain", "application", "infrastructure", "interfaces"] },
  "conventions": { "tests": "absent", "build": "maven" }
}
```

`sourceRoot` discovery should find `backend/src/main/java` and count 6 Java files
(application, controller, service, repository, entity, DTO — the DTO is not a layer).
The frontend is a single package with a Vue 3 shell written in Options API.

## 2. Expected findings

### Backend

| # | Anti-pattern | file:line | Evidence (single line) | Rule |
|---|---|---|---|---|
| B1 | Controller injects a repository directly | `backend/src/main/java/com/acme/legacy/controller/OrderController.java:32` | `private OrderRepository orderRepository;` | JV001 (high/ARCH) |
| B2 | Business logic in the controller | `OrderController.java:57-63` | `create()` validates the amount, sets `status`, then saves | JV002 (high/ARCH) |
| B3 | God service | `backend/src/main/java/com/acme/legacy/service/OrderService.java:1-166` | 10 public methods, reporting + search + export + status refresh in one class | JV003 (medium/MAIN) |
| B4 | Field injection | `OrderController.java:31-32`, `OrderService.java:28-29` | `@Autowired` on `private` fields | JV005 (medium/MAIN) |
| B5 | JPA entity at the HTTP boundary | `OrderController.java:3,38,47,57,67` | `public OrderEntity create(@RequestBody OrderEntity order)` | JV006 (high/ARCH) |
| B6 | Swallowed exception | `OrderService.java:113-115,123-125,136-138` | `catch (Exception e) { log.error("export failed", e); }` | JV007 (high/BUG) |
| B7 | `System.out` output | `OrderController.java:39,62`, `OrderService.java:57,91,140` | `System.out.println("search sql: " + sql);` | JV008 (low/MAIN) |
| B8 | SQL built by string concatenation | `OrderService.java:83-89` | `sql.append(" AND customer_name LIKE '%").append(keyword).append("%'")` | JV009 (critical/SEC) |
| B9 | `SELECT *` | `OrderService.java:83`, `backend/src/main/java/com/acme/legacy/repository/OrderRepository.java:20` | `new StringBuilder("SELECT * FROM orders WHERE 1=1")` | JV010 (low/PERF) |
| B10 | Hardcoded database password | `backend/src/main/resources/application.yml:12` | `password: LegacyDemo_Passw0rd_2023` | JV012 (critical/SEC) |
| B11 | Permissive CORS | `OrderController.java:26` | `@CrossOrigin("*")` | JV013 (medium/SEC) |
| B12 | Legacy date API | `backend/src/main/java/com/acme/legacy/entity/OrderEntity.java:10,36`, `OrderService.java:15,98,111` | `new SimpleDateFormat("yyyy-MM-dd HH:mm:ss")` | JV014 (low/MAIN) |
| B13 | TODO marker | `OrderController.java:55` | `// TODO: replace the entity with OrderDto once the mapper exists.` | JV015 (info/MAIN) |
| B14 | `@RequestBody` without `@Valid` | `OrderController.java:57` | `create(@RequestBody OrderEntity order)` | JV016 (medium/BUG) |
| B15 | Repository call inside a loop (N+1) | `OrderService.java:66-67,100-101` | `for (Long orderId : orderIds) { orderRepository.findById(orderId) ... }` | JV017 (medium/PERF) |
| B16 | Anemic entity | `OrderEntity.java:38-100` | getters/setters only; no behaviour, no invariants | JV019 (low/ARCH) |
| B17 | `Map<String,Object>` response contract | `OrderController.java:78,83` | `public Map<String, Object> customerReport(...)` | JV023 (info/ARCH) |
| B18 | Method mapping without HTTP verb | `OrderController.java:82` | `@RequestMapping("/{id}/history")` | JV024 (info/SEC) |

Notes:

- The scanner may report the first import/injection/annotation line for a finding (B1 at
  `OrderController.java:4`, B4 at `:31`, B14 at `:57`) instead of the exact call site; the
  report should read the finding in context.
- B1 and B5 fire on the same class as B2/B14; the scanner may report several findings for
  `OrderController.java`. That is expected, not a duplicate bug.
- B8 and B9 both point at the query builder around `OrderService.java:83`; JV009 is the severe
  one and the demo should prioritise it.
- B15 has two independent loops: report building (`buildOrderSummaries`) and CSV export.

### Frontend

| # | Anti-pattern | file:line | Evidence (single line) | Rule |
|---|---|---|---|---|
| F1 | Options API in a Vue 3 project | `frontend/src/components/BigOrderComponent.vue:148`, `frontend/src/views/OrderList.vue:44`, `frontend/src/App.vue:15` | `export default { name: ..., data() { ... } }` | FE001 (medium/MAIN) |
| F2 | Direct axios inside a component/view | `BigOrderComponent.vue:135,253,279`, `OrderList.vue:61` | `const http = axios.create({ baseURL: API_BASE })` then `await http.get('/orders')` | FE002 (high/ARCH) |
| F3 | `v-html` with server-supplied content | `BigOrderComponent.vue:74,82,120` | `v-html="selectedOrder.remark"` | FE003 (high/SEC) |
| F4 | Oversized single-file component | `BigOrderComponent.vue:1-590` | 590-line SFC (template + Options API + styles) | FE004 (medium/MAIN) |
| F5 | `v-for` without `:key` | `BigOrderComponent.vue:20,66`, `OrderList.vue:27` | `<tr v-for="order in pagedOrders">` with no `:key` | FE005 (medium/BUG) |
| F6 | `v-if` and `v-for` on the same element | `BigOrderComponent.vue:66-67` | `<tr v-for="order in pagedOrders" v-if="order.amount > 0">` | FE006 (medium/MAIN) |
| F7 | Vue 2 mutation API in Vue 3 | `BigOrderComponent.vue:319` | `this.$set(this.selectedOrder, 'remark', this.remarkDraft)` | FE007 (high/BUG) |
| F8 | Vue 2 `filters` option | `BigOrderComponent.vue:151` (used at `:75,112`) | `filters: { currency(value) { ... } }` | FE008 (medium/MAIN) |
| F9 | Hardcoded absolute API URL | `BigOrderComponent.vue:133`, `OrderList.vue:42`, `frontend/src/store/index.js:4`, `frontend/.env:2` | `const API_BASE = 'http://localhost:8080/api'` | FE010 (medium/MAIN) |
| F10 | `console.*` left in production code | `BigOrderComponent.vue:234,240,256,259,269,281,283,298,300,324,326,356`, `OrderList.vue:64,72`, `store/index.js:35,40,43` | `console.log('orders loaded', response.data)` | FE011 (low/MAIN) |
| F11 | `axios.create()` duplicated per module | `BigOrderComponent.vue:135`, `OrderList.vue:42`, `store/index.js:6` | three independently configured clients in one app | FE015 (medium/MAIN) |
| F12 | Token read from `localStorage` | `BigOrderComponent.vue:239`, `store/index.js:34` | `const token = localStorage.getItem('token')` | FE016 (low/SEC) |
| X1 | VITE_* env var that looks like a secret | `frontend/.env:3` | `VITE_API_TOKEN=FAKE_DEMO_TOKEN_0000000000` | X001 (critical/SEC) |

Notes:

- F4 depends on the scanner's line threshold (>400 lines). The file is 590 lines.
- F1 will fire on all three `.vue` files; `App.vue` and `OrderList.vue` are only 40/105 lines,
  so the report should not label them "oversized" (F4 is `BigOrderComponent.vue` only).
- FE002 is about the *component* calling the transport; the Vuex store also calls axios
  (`store/index.js:39,49`) — that is a related architectural finding but is not FE002 by
  definition.

## 3. Deliberately absent (do not expect these)

| Rule | Why it should not fire |
|---|---|
| JV004 (long method) | No single method exceeds 80 lines; the size problem is the class, not a method. |
| JV011 (domain imports framework) | There is no `domain` package; this repo uses package-by-layer (`controller/service/repository/entity/dto`). |
| JV018 (`@Transactional` on non-public method) | The fixture has no transaction annotations at all. |
| JV020 (reverse layer dependency) | Packages depend one way only: controller → service/repository, service → repository, repository → entity. |
| JV021 (`javax.*` in Spring Boot 3) | Spring Boot 2.7 correctly uses `javax.persistence`; the Boot 3 migration is not in scope for this fixture. |
| JV022 (MyBatis `${}`) | The fixture uses JPA/JPQL and native queries, not MyBatis. |
| FE009 (`any` in TS) | The frontend is JavaScript, not TypeScript. |
| FE012 (Pinia god store) | State lives in a Vuex store; FE012 is Pinia-specific. |
| FE013 (index as `:key`) | There are no keys at all (that is F5, not FE013). |
| FE014 (legacy event bus) | No `$on`/`$off`/`$root` usage. |
| FE017/FE018 (`eval`, `innerHTML` assignment) | The fixture uses template `v-html` (FE003), not JavaScript sinks. |
| FE019 (`target=_blank` without `rel`) | No external links in the fixture. |

## 4. Semantic findings the deterministic scanner should NOT claim

These are real problems in the fixture but need reasoning, so they belong to the audit skill's
semantic pass (low/medium confidence with a `verify` step), not to `audit-scan.mjs`:

- `OrderDto` is defined but never used; the HTTP contract leaks `OrderEntity` field names.
- `updateStatus` returns `null` when the order is missing (line 68-72), which becomes a 200
  with an empty body instead of a 404.
- `OrderEntity` `remark` is exposed to the browser and rendered with `v-html`; the pair is the
  actual XSS path, not either file alone.
- `ddl-auto: update` and `show-sql: true` are enabled in a config that points at a production
  host (`legacy-db.internal`).
- The frontend store and `BigOrderComponent` duplicate order-loading logic; no loading/error
  model is shared.
- There are no tests anywhere in the fixture (`conventions.tests: "absent"`).

## 5. How these claims were verified

```bash
cd test/fixtures/legacy-mvc

grep -n '@CrossOrigin' backend/src/main/java/com/acme/legacy/controller/OrderController.java
grep -n '@RequestBody' backend/src/main/java/com/acme/legacy/controller/OrderController.java
grep -n 'catch (Exception' backend/src/main/java/com/acme/legacy/service/OrderService.java
grep -n 'SELECT \*\|LIKE' backend/src/main/java/com/acme/legacy/service/OrderService.java
grep -n 'for (Long orderId : orderIds)' backend/src/main/java/com/acme/legacy/service/OrderService.java
grep -n 'password' backend/src/main/resources/application.yml
grep -n 'v-html\|v-for\|console\.\|localStorage\|\$set' frontend/src/components/BigOrderComponent.vue
grep -n 'http://localhost:8080' -r frontend
grep -n 'VITE_API_TOKEN' frontend/.env
wc -l frontend/src/components/BigOrderComponent.vue backend/src/main/java/com/acme/legacy/service/OrderService.java
```

The fixture makes no claim about the total number of findings; totals depend on the scanner's
dedupe policy. `EXPECTED.md` pins locations, severities and rule ids only.


## 6. Expected naming check

`naming-check.mjs` should report at least:

| Rule | Location | Why |
|---|---|---|
| NAME-F-001 | `frontend/src/components/BigOrderComponent.vue` | `Component` filler suffix, not a role noun |
| NAME-J-003 | `backend/src/main/java/com/acme/legacy/entity/OrderEntity.java` | `Entity` in a domain-ish entity package, not an infrastructure persistence model |

The fixture is deliberately legacy; these are naming debt, not scanner bugs. Do not rename the
fixture just to silence the check; use it to demonstrate the reported violations.


## 7. Expected module-structure check

| Rule | Location | Why |
|---|---|---|
| `MOD-J-001` | `backend/src/main/java/com/acme/legacy/controller/...` | backend uses global controller/service/repository/entity layer packages |
| `MOD-F-001` | `frontend/src/components`, `frontend/src/views`, `frontend/src/store` | frontend uses global technical folders, not `src/domains/<context>` |

These are the structural debt examples for the remediation demo; do not "fix" the fixture by
moving folders without following the slice plan.
