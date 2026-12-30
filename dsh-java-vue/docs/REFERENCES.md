# Design references

This package is original work. It is **not** a fork, port, or repackaging of any other skill
pack, and it claims no compatibility or endorsement. The projects below influenced *mechanics*
and *coverage*, never wording or content.

## Skill mechanics

### obra/superpowers — <https://github.com/obra/superpowers>

Borrowed conceptually:

- **Mandatory ordering**: understand/brainstorm → plan → execute → verify, with an explicit
  gate before editing code. This package's `java-vue-audit` → `java-vue-refactor` handoff and
  the "characterization test before refactor" rule follow that idea.
- **Red-flag self-checks** and **rationalization counters**: short "STOP if…" sections instead
  of long generic advice.
- **Verification before completion**: a change is not done until a command proves it. The
  `java-vue-refactor` completion gate requires build/test/lint evidence.
- **Progressive disclosure**: a small router skill, detailed task skills, and reference files
  loaded on demand.

Not borrowed: any instruction text, repository layout, command set, or branding. This package
uses the DeepSeek Harness skill format (frontmatter `name`/`description`, provider registration
through `ctx.skills.registerProvider`, directory resource bases).

### DeepSeek Harness skill format

- `dsh-skill` registry and `dsh-skill-filesystem` provider contract: a skill is a directory with
  `SKILL.md`, YAML frontmatter, and an on-demand body. See the DSH package documentation shipped
  with the harness (`@deepseek-ai/dsh-skill`).
- Bundled provider pattern (`dsh-skill-office`, `dsh-skill-badge`): read assets at registration,
  expose a provider with `list()`/`get()`, and give each skill a directory resource base.

## Java / Spring content

- **jeffallan/claude-skills — Java Architect**
  <https://github.com/jeffallan/claude-skills> — framework-version-aware Java checklists and
  architecture-oriented review structure. Used as a coverage benchmark for `java-backend` and
  `java-vue-review`; no text reused.
- **Spring Boot reference documentation** <https://docs.spring.io/spring-boot/reference/> —
  transaction semantics, validation, `ProblemDetail`, testing slices, and the Spring Boot 3
  `jakarta.*` migration.
- **ArchUnit** <https://www.archunit.org/> — dependency-direction rules for the domain layer.
- **RFC 7807 / Problem Details** <https://www.rfc-editor.org/rfc/rfc7807> — the error envelope
  referenced by the backend skill.
- **Martin Fowler — Bounded Context, Aggregate, Anti-Corruption Layer**
  <https://martinfowler.com/bliki/BoundedContext.html> and the P of EAA catalog — the DDD
  vocabulary used in `ddd-architecture`.

## Vue content

- **Vue 3 style guide** <https://vuejs.org/style-guide/> — component naming, props/emits
  contracts, template rules.
- **Vue 3 Composition API FAQ** <https://vuejs.org/guide/extras/composition-api-faq.html> and
  `<script setup>` docs <https://vuejs.org/api/sfc-script-setup.html>.
- **Pinia** <https://pinia.vuejs.org/> — setup stores, state ownership.
- **Vue Router** <https://router.vuejs.org/> — lazy routes, guards.
- **Vitest** <https://vitest.dev/> and **Vue Test Utils** <https://test-utils.vuejs.org/>.

## Review checklists

- **awesome-skills/code-review-skill** <https://github.com/awesome-skills/code-review-skill> —
  a review-structure reference spanning Vue 3 and several ecosystems. This package borrows the
  idea of severity-mapped, file:line-bound review findings and a merge verdict; no checklist
  text is copied.

## Explicit non-claims

- No affiliation with, or endorsement by, the projects above.
- No copied skill instructions, prompts, or code. Framework API snippets are written from the
  official documentation.
- The Java/Vue rule ids (`JV001`, `FE001`, `X001`) are local to this package and have no
  meaning outside it.


## Git / source-control content

The `git-workflow` skill and `git-check.mjs` encode widely published Git practices; the wording,
thresholds, and rule ids are this package's own.

- **Conventional Commits 1.0.0** — <https://www.conventionalcommits.org/en/v1.0.0/>: message
  grammar (`type(scope): description`), breaking-change markers, and the link to SemVer.
- **Google Engineering Practices — Small CLs** —
  <https://google.github.io/eng-practices/review/developer/small-cls.html>: one self-contained
  change per CL, tests in the same CL, ~100 lines is a reasonable size, 1000 lines is usually
  too large, split refactors from features.
- **Trunk Based Development** — <https://trunkbaseddevelopment.com/>: short-lived feature
  branches, frequent integration, release from trunk, feature flags/branch by abstraction for
  long changes.
- **Chris Beams, "How to Write a Git Commit Message"** — <https://cbea.ms/git-commit/>: the
  seven rules (blank line, 50-char subject, imperative, no period, 72-char body, why not how).
- **Git reference: `git-commit`** — <https://git-scm.com/docs/git-commit>: commit mechanics,
  `--amend`, trailers, hooks, and the published-history caveat.
- **GitHub Docs: secret scanning** —
  <https://docs.github.com/en/code-security/concepts/secret-security/secret-scanning> and
  **protected branches** —
  <https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches>:
  push protection, review/status-check requirements, and no-force-push defaults.
- **Semantic Versioning** — <https://semver.org/>: release tags and the commit-type mapping.

What is borrowed conceptually: small reviewable changes, commit-message structure, trunk-based
short-lived branches, protected main, secret scanning, and release tags. No text or rule id is
copied from those sources.


## Naming content

The `naming-conventions` skill cites explicit versions so a team can reproduce a decision.
The full table is in
`assets/skills/naming-conventions/references/tooling-and-review.md`; primary sources:

- **Java Language Specification, Java SE 21**, §3.8 Identifiers and §6.1 Declarations — legal
  identifier characters and the `$`/`_` restrictions.
- **Oracle Code Conventions for the Java Programming Language**, §9 Naming Conventions, last
  revised 1999-04-20 (archived) — package/type/method/constant casing.
- **Google Java Style Guide**, §5 Naming (commit `a9c5f82b19811f1552d73df384a9f9d7c75ca16e`) —
  ASCII identifiers, acronym-as-words, `T`/`RequestT`, test naming.
- **Effective Java, 3rd edition (2018), Item 68** — typographical and grammatical naming
  conventions, boolean `is`/`has`, type parameters.
- **Vue.js 3.5.45 Style Guide** — multi-word component names, prop/event casing, scoped styles.
- **eslint-plugin-vue 10.12.1** and **typescript-eslint 8.73.0** — executable naming rules.
- **Airbnb JavaScript Style Guide / eslint-config-airbnb 19.0.4** — camelCase, PascalCase,
  no underscore prefixes, descriptive names.
- **Checkstyle 14.4.0 naming checks** — Java Checkstyle configuration reference.

The local rule ids (`NAME-J-*`, `NAME-F-*`) are this package's own and have no meaning outside
it. No text is copied; the tables are original summaries with examples.


## Module / directory architecture content

The `module-structure` skill cites explicit versions in
`assets/skills/module-structure/references/tooling-and-review.md`; primary sources:

- **Clean Architecture** — Robert C. Martin, article 2012-08-13 / book 2017 — the Dependency
  Rule and framework independence.
- **Hexagonal Architecture (Ports & Adapters)** — Alistair Cockburn, 2005-09-04 — inside/outside
  boundaries and replaceable adapters.
- **Screaming Architecture** — Robert C. Martin, 2011-09-30 — top-level structure names the
  business, not the framework.
- **Domain-Driven Design** — Eric Evans (2003); **Implementing Domain-Driven Design** — Vaughn
  Vernon (2013) — bounded contexts, context maps, modules.
- **Spring Modulith 2.2.0** — application modules, internal API packages, verification.
- **ArchUnit 1.5.1** — layered/onion architecture, slices free of cycles.
- **Maven Standard Directory Layout** (last published 2026-11-27) — standard source roots.
- **Feature-Sliced Design v2.1** — frontend layers/slices/segments, public API, downward imports.
- **dependency-cruiser 18.8.0** / **eslint-plugin-boundaries 7.4.5** — frontend import-boundary
  enforcement.

No text is copied; rule ids and tables are this package's own.


## DSH 0.4 compatibility sources

- DeepSeek Harness 0.4.0-rc.1 release notes —
  <https://github.com/deepseek-ai/deepseek-harness/releases/tag/dsh-v0.4.0-rc.1> (2026-12-27):
  the 0.4 series; upgrade guides apply to plugin authors.
- Installed DSH 0.4.0-rc.2 docs: `$DSH_INSTALL_DIR/docs/upgrade-guide/README.md` and the
  `v0.4.0-rc.2`, `v0.4.0-alpha.*`, `v0.3.*` guides (reviewed in `docs/DSH-COMPAT.md`).
- `@deepseek-ai/dsh-skill@0.4.0-rc.2` — `SkillProvider`, `SkillLookupOptions` (including
  `signal`, `host`), `BUNDLED_SKILL_RANK = 600`.
- `@deepseek-ai/dsh-tool-skill@0.4.0-rc.2` — `DEFAULT_CATALOG_DESCRIPTION_MAX_LENGTH = 500`.
- `@deepseek-ai/dsh-package-manifest@0.4.0-rc.2` — `engines.dsh`, `dsh.bundle`, display
  metadata and detail-document rules.
