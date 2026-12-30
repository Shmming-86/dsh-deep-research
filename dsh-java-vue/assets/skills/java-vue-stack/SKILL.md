---
name: java-vue-stack
description: "Detect the current Java/Spring Boot and Vue stack of a repository and produce a machine-readable stack profile: build tool, versions, modules, frameworks, package layout, DDD maturity, test/CI conventions, and upgrade risks. Use before any audit or refactor, when the user asks what stack a project uses, or when versions and module boundaries are unclear. Also triggers on 技术栈识别、项目栈识别、用了什么框架、版本升级评估、DDD 成熟度。"
whenToUse: "The repository's frameworks, versions, module layout, or DDD maturity are unknown or disputed, and later decisions depend on them."
---

# Stack detection

Produce a **stack profile**: what the repository is built with, where the modules are, how far
it is from the DDD target layout, and which version risks will shape any refactor. The scanner
is deterministic; your job is to corroborate, explain, and flag uncertainty — not to guess.
Load `references/technology-signals.md` when a version combination, a monorepo layout, or a
DDD-evidence question needs interpretation; the body below is the procedure.

## When to use

- Before an audit or refactor, to establish versions, modules, and DDD maturity.
- The user asks "what stack is this", "which framework/version", "can we upgrade", or disputes
  the current architecture.
- A change request depends on whether the codebase is Boot 2 or 3, Vue 2 or 3, single or
  multi-module.

Do not use it as a substitute for an audit (`java-vue-audit`) or for runtime facts it cannot see.

## Workflow

### Phase 1 — Run the deterministic scan

```bash
node <skill-base>/../../scripts/stack-detect.mjs --root <repo> --format json
```

Exit `0` means a Java and/or Vue project was detected; exit `2` means no project or a bad
`--root` (the JSON still reports `project.kind: "unknown"`). Use `--format markdown` when the
user wants a brief rather than JSON. Add `--max-files` only when a scan is truncated.

Done when you have the JSON and can name: `project.kind`, backend build/versions, frontend
framework/version, `ddd.maturity`, and the risk ids.

### Phase 2 — Corroborate the load-bearing facts

The scanner is heuristic; verify the facts that will drive decisions:

| Fact | Corroborate by reading |
|---|---|
| Spring Boot version | `pom.xml` parent / `dependencyManagement`, or the Boot Gradle plugin version |
| Java version | `java.version`, `maven.compiler.*`, Gradle `JavaLanguageVersion` |
| Persistence | `spring-boot-starter-data-jpa` / MyBatis / MyBatis-Plus in build files |
| Vue major | `package.json` `vue`, lockfile, `vue-router` major, `vite` vs `@vue/cli-service` |
| Module/context map | `pom.xml` `<modules>`, workspaces, `pnpm-workspace.yaml`, top-level directories |
| DDD layout | package segments under `src/main/java`; `tools/` or `client/` noise can mislead |
| Tests | `src/test/java`, `*.test.ts`, test scripts in `package.json` |

If a value is inherited (child POM without a version) the scanner resolves the parent; if it
still says `null`, report "undetected" rather than inventing a version.

### Phase 3 — Explain the profile

Produce the output contract below. Keep the JSON available (write it to a file or include the
key facts) so `java-vue-audit` and `java-vue-refactor` do not need to rescan.

Flag low-confidence conclusions explicitly:

- `project.kind` when build files are ambiguous or multiple unrelated apps share a repo.
- `frontend.framework` when there are no Vue deps but `.vue` files exist (`vue-unknown`).
- `ddd.maturity` when packages are named `domain` but still import Spring.
- `dd.*` versions when a BOM or parent manages them and the scanner reports `null`.

### Phase 4 — Decide the next skill

- Any `critical`/`high` risk or `ddd.maturity != adopted` → load `java-vue-audit` next, not the
  refactor skill. The audit turns risks into situated findings.
- A clean repo with a specific change request → load `java-backend` / `vue-frontend` directly.
- Unclear business boundaries → load `ddd-architecture` before planning any move.

## Output contract

```markdown
## Stack profile
| Area | Value | Evidence |
|---|---|---|
| Project kind | fullstack / backend / frontend | <files> |
| Backend | Maven/Gradle, Java X, Spring Boot Y | <file:line> |
| Persistence / messaging | ... | <dependency> |
| Frontend | Vue X, Vite/CLI, TS/JS, state, UI, HTTP | <package.json:line> |
| Modules | <paths> | <pom/workspace> |
| DDD maturity | none / emerging / partial / adopted (score N/100) | <package evidence> |
| Tests / CI / containers | ... | <paths> |

## Risks
| Id | Severity | Risk | Why it matters |
|---|---|---|---|

## Confidence
- High: <facts measured directly>
- Needs verify: <facts the scanner could only infer, and the exact check to run>

## Next step
<one of: java-vue-audit | ddd-architecture | java-backend | vue-frontend>, and why.
```

Write prose in the user's language. Keep the JSON profile in English.

## Anti-patterns → corrections

| Anti-pattern | Why it hurts | Do instead |
|---|---|---|
| Reporting the Spring Boot version from a random `<version>` tag | POMs contain many versions; the parent/BOM is authoritative | Read the parent/BOM/plugin version explicitly |
| Treating `package.json` at the monorepo root as "the frontend" | Root manifests are often tooling-only | Inspect each workspace package; report all Vue packages |
| Calling a package `domain` proof of DDD | Legacy code often renames folders | Check imports: `domain` must not import Spring/JPA |
| Assuming Vue 3 from `vue@^3` while the code uses Options API | Version and idiom are different facts | Report framework version and note the Options API count |
| Guessing a version the scanner returned `null` for | Wrong versions produce wrong migration plans | Say "managed by BOM/parent" or "undetected" |
| Scanning a repo with `node_modules`/`target` committed | Noise and slow scans | Rely on the scanner's ignore list; report `truncated` if hit |

## Red flags

- Build file and source disagree (Boot 3 import but Boot 2.7 POM) → report both and make the
  mismatch a top risk; do not pick one silently.
- `ddd.maturity: adopted` with zero tests → the layout is cosmetic; say so.
- Multiple frontend packages with different Vue majors → a migration is already in progress;
  ask which package is in scope.
- Java version below 17 with Spring Boot 3 in the dependency tree → the project cannot compile;
  escalate before any refactor.
- No `src/test` and no test dependency → every change is unverified; audit must include a test
  bootstrap slice.

## Related skills

- `java-vue-audit` — next step for any non-clean profile.
- `ddd-architecture` — when boundaries are the question, not the versions.
- `java-vue-refactor` — when the profile is understood and a migration is accepted.
- `java-backend`, `vue-frontend` — layer-level changes after detection.
