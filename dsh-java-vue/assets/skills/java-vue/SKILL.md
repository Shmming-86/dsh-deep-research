---
name: java-vue
description: "Route a Java + Vue full-stack request: detect the current tech stack, audit legacy code, review a diff, or refactor toward DDD. Use for any task that spans a Spring Boot backend and a Vue frontend, or that asks to inspect, modernise, or design a full-stack codebase. Also triggers on 全栈开发、Java+Vue、技术栈识别、存量代码审计、代码重构、架构设计、DDD。"
whenToUse: "The request crosses Java/Spring Boot and Vue, or the correct specialised skill is not obvious yet."
---

# Java + Vue full-stack routing

This pack covers one job: understand a Java + Vue codebase, find what is wrong, and change it
safely. Every specialised skill assumes the **DDD baseline** in `<skill-base>/../../docs/DDD-BASELINE.md`
(address it relative to this package) unless the user explicitly chooses another architecture.

Load exactly one specialised skill after routing. Do not load the whole pack.

## When to use

- The user asks for something that spans a Spring Boot backend and a Vue frontend.
- The user says "look at / audit / improve / refactor this project" and the right specialised
  skill is not obvious from the request alone.
- The user is unsure where to start; this skill chooses the pipeline and the first command.

Do not use it for a single-layer task that names its skill (`java-backend`, `vue-frontend`) or
for a diff-only review (`java-vue-review`).

## Route the request

| The user asks for | Load |
|---|---|
| "What stack is this? What versions? Is it monolith/monorepo?" | `java-vue-stack` |
| "Find problems / audit / 体检 / 存量代码有什么问题 / give me a report" | `java-vue-audit` |
| "Review this PR / diff / 合并前检查" | `java-vue-review` |
| "Commit / branch / PR / release / Git 规范 / 提交代码" | `git-workflow` |
| "Name a package/class/method/component/prop/event / 命名规范" | `naming-conventions` |
| "Module/directory boundaries, package layout, split a module, 模块划分/目录结构/代码整改" | `module-structure` |
| "Refactor / modernise / migrate to DDD / fix this architecture" (edit code) | `java-vue-refactor` |
| "Design the architecture / split contexts / model this domain" (no code yet) | `ddd-architecture` |
| "Write or fix a Spring endpoint / handler / aggregate / adapter / test" | `java-backend` |
| "Write or fix a Vue page / component / store / API module / test" | `vue-frontend` |

Routing rules:

- A request that starts with "look at this repo" is **audit**, not refactor. Audit first; ask
  before editing.
- A request that only touches one layer loads the layer skill, not the full pipeline.
- A request to "make it better" without specifics: run the detect → audit pipeline, present
  the report, then ask which batch to execute.
- If the user names a different architecture (hexagonal, clean, MVC), keep this pack's audit
  rules but map the target layout to theirs instead of forcing DDD terminology.

## Default pipeline

```text
java-vue-stack   → stack profile (versions, modules, DDD maturity, risks)
java-vue-audit   → deterministic findings + semantic review + prioritised report
java-vue-refactor→ characterization tests, slice plan, execution, verification
java-vue-review  → optional diff-scoped gate before merge
git-workflow     → one commit per verified slice; branch/PR/release hygiene
naming-conventions → decidable naming rules + read-only naming-check
module-structure → context-first modules, boundary checks, remediation plan
```

Scripts live at `<skill-base>/../../scripts/` and are read-only:

```bash
node <skill-base>/../../scripts/stack-detect.mjs --root <repo> --format json
node <skill-base>/../../scripts/audit-scan.mjs --root <repo> --format json --severity high
```

## Non-negotiables

1. **Evidence before claims.** A finding needs `file:line` and evidence. A risk needs a command
   result or a cited source line. Never invent versions or defects.
2. **Audit is read-only.** `stack-detect.mjs` and `audit-scan.mjs` write nothing. Do not edit
   code during an audit; present the report and ask.
3. **DDD is the default, not a religion.** If the codebase is a small CRUD app, say so and
   recommend the smallest structure that pays for itself. Never force a package rename without
   a behaviour-preserving plan and tests.
4. **Refactor in vertical slices.** One slice ends with a green build and a stated proof. No
   big-bang rewrites, no "while I was there" changes.
5. **User language for prose.** Write reports and plans in the user's language; keep code,
   identifiers, paths, commands, rule ids, and Maven/npm coordinates in English.
6. **Stop at ambiguity.** If the target architecture, the deployment boundary, or the desired
   behaviour is unclear, ask one focused question before editing code.
7. **Commit every verified slice.** After a feature version passes its build/test/lint gate,
   commit it immediately as one Conventional Commit (`git-workflow`); never accumulate a whole
   feature into one large drop.
8. **Names are hard rules.** Apply `naming-conventions` before writing a signature or
   component; run `naming-check.mjs` before review. Renames of public API, props, events, or
   DB columns are breaking changes and need their own verified slice.
9. **Structure is owned.** New code enters the target context/domain, not a global layer
   folder; run `module-check.mjs` before review and never hide a cycle in `common`/`shared`.

## Output contract

Every routed task ends with a compact structured result:

```markdown
## Verdict
One paragraph: what this repository is, what state it is in, and what to do next.

## Evidence
- stack profile: <path or inline summary>
- audit report: <path or inline summary>
- tests/build run: <command and result>

## Next step
The single next action, and which skill executes it.
```

## Related skills

- `java-vue-stack` — detection only.
- `java-vue-audit` — findings and report.
- `java-vue-refactor` — planned execution.
- `java-vue-review` — diff/PR verdict.
- `git-workflow` — commit cadence, Conventional Commits, branches, PR size, releases.
- `naming-conventions` — packages, classes, methods, components, props/emits, CSS, and the checker.
- `module-structure` — module/directory layout, dependency/cycle checks, and remediation plan.
- `java-backend`, `vue-frontend` — layer-level implementation.
- `ddd-architecture` — boundary and modeling decisions.
