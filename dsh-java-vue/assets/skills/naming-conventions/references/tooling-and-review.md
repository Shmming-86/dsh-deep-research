# Naming tooling, sources, and manual review

Companion to `naming-conventions/SKILL.md`. It records the authoritative sources and
versions, how to automate the decidable rules, and the review checklist for the rules a
machine cannot decide.

## 1. Sources and versions

| Source | Version / date | What it governs here |
|---|---|---|
| Java Language Specification, Java SE 21, §3.8 Identifiers and §6.1 Declarations | Java SE 21 (2023-09) | Legal identifier characters; `$` only for generated/legacy code; `_` restrictions; Unicode identifiers |
| Oracle "Code Conventions for the Java Programming Language", §9 Naming Conventions | Last revision 1999-04-20 (archived by Oracle) | Packages lowercase; classes nouns; interfaces capitalized; methods verbs lowerCamel; constants UPPER_SNAKE; one-character locals only for throwaway indices |
| Google Java Style Guide, §5 Naming | commit `a9c5f82b19811f1552d73df384a9f9d7c75ca16e`, accessed 2026-11-17 | ASCII identifiers; no prefixes/suffixes; package lowercase no underscore; UpperCamelCase classes; UPPER_SNAKE constants; type variables (`T`, `RequestT`); acronyms as words (`XmlHttpRequest`); test class ends `Test`; test methods may use `_` separators |
| Effective Java, 3rd edition, Item 68 "Adhere to generally accepted naming conventions" | 2018 | Packages reversed domain; classes/interfaces capitalized; methods/fields lowerCamel; constants UPPER_SNAKE; boolean methods `is`/`has`; field booleans omit `is`; type parameters `T,E,K,V,X,R,U,T1`; acronym capitalization |
| Vue.js Style Guide, Priority A/B/C | Vue 3.5.45 docs, accessed 2026-11-17 | Multi-word component names; PascalCase SFCs; prop/event casing; component-scoped styles; BEM/class-based scoping |
| eslint-plugin-vue | 10.12.1 | `vue/multi-word-component-names`, `vue/component-definition-name-casing`, `vue/prop-name-casing`, `vue/v-on-event-hyphenation`, `vue/attribute-hyphenation`, `vue/component-name-in-template-casing` |
| @typescript-eslint/naming-convention | typescript-eslint 8.73.0 | Formats (`camelCase`, `PascalCase`, `UPPER_CASE`, `strictCamelCase`), selectors, prefixes/suffixes, boolean/variable conventions |
| Airbnb JavaScript Style Guide (eslint-config-airbnb) | 19.0.4 | camelCase variables/functions; PascalCase constructors/classes; no leading/trailing underscores; descriptive names (avoid single letters); filename matches default export |
| Checkstyle naming checks | 14.4.0 | `PackageName`, `TypeName`, `ConstantName`, `MemberName`, `MethodName`, `ParameterName`, `LocalVariableName`, `TypeParameterName`, `AbbreviationAsWordInName` |
| eslint-plugin-vue docs | 10.12.1 | Vue-specific naming rule options and autofix capabilities |

Where the sources disagree, this pack chooses the stricter decidable rule and records it in
the tables in `java-naming.md` / `frontend-naming.md`. The local rule ids (`NAME-J-*`,
`NAME-F-*`) exist only in this package.

## 2. Automated read-only check

```bash
node <skill-base>/../../scripts/naming-check.mjs --root <repo> --format json
node <skill-base>/../../scripts/naming-check.mjs --root <repo> --format markdown
node <skill-base>/../../scripts/naming-check.mjs --root <repo> --format markdown --max-findings 100
```

Exit codes: `0` = scan completed (findings may exist); `2` = usage/root error. The checker is
read-only and reports `ruleId`, `severity`, `category`, `file`, `line`, `evidence`, `message`,
`fix`, and `confidence`.

Rule ids implemented by the checker:

| Checker rule | Checker scope |
|---|---|
| `NAME-J-001` | package format/segments/length/reverse-domain placeholder |
| `NAME-J-002` | type names: PascalCase, ASCII, length, acronym casing |
| `NAME-J-003` | role prefix/suffix, `I` prefix, `Impl`, `Entity` location, `Dto/Vo/Request/Response` location, vague suffixes |
| `NAME-J-004` | constants: `static final` UPPER_SNAKE, logger/log exception, enum constants |
| `NAME-J-005` | fields: lowerCamel, no prefixes, length, boolean `is` field |
| `NAME-J-006` | methods: lowerCamel, verb, boolean prefixes, no `get` boolean, length, vague names |
| `NAME-J-007` | parameters: lowerCamel, no single letters in public methods, length |
| `NAME-J-008` | locals/catch params: lowerCamel, allowed single letters, banned words, length |
| `NAME-J-009` | generic type parameters |
| `NAME-J-010` | test classes `Test`/`IT`, test method descriptive/banned names |
| `NAME-J-011` | boolean naming |
| `NAME-J-012` | annotation type naming |
| `NAME-F-001` | component file naming/multi-word |
| `NAME-F-002` | declared component name PascalCase/multi-word |
| `NAME-F-003` | composable file/function prefix |
| `NAME-F-004` | props camelCase + boolean prefixes |
| `NAME-F-005` | emits kebab-case, no `on` prefix |
| `NAME-F-006` | type/interface/enum/generic naming, `I` prefix, `Type` suffix |
| `NAME-F-007` | exported constants UPPER_SNAKE, local const camelCase |
| `NAME-F-008` | variables/functions camelCase, boolean prefixes, banned words, length |
| `NAME-F-009` | CSS class selectors and custom properties kebab-case/BEM |
| `NAME-F-010` | TS module file naming/test suffix |
| `NAME-F-011` | Pinia store factory/file/id naming |
| `NAME-F-012` | event handler prefixes (manual in most cases; checker validates `handle`/`on` where declared) |

Not automated: ubiquitous language/glossary, pinyin detection, role-intent choice (whether a
name should be `Policy` vs `Service`), test-description quality, template casing (use
`eslint-plugin-vue`), and CSS scoping strategy.

## 3. Checkstyle configuration example

`references/checkstyle-naming.xml` is a minimal, runnable Checkstyle config for the Java side.
Wire it with the Maven Checkstyle plugin (version 3.6.0 or newer supports Checkstyle 10+):

```xml
<plugin>
  <groupId>org.apache.maven.plugins</groupId>
  <artifactId>maven-checkstyle-plugin</artifactId>
  <version>3.6.0</version>
  <configuration>
    <configLocation>${project.basedir}/config/checkstyle-naming.xml</configLocation>
    <includeTestSourceDirectory>true</includeTestSourceDirectory>
    <failOnViolation>true</failOnViolation>
  </configuration>
</plugin>
```

Checkstyle covers `NAME-J-001/002/004/005/006/007/009/012` partially. It cannot express the
role suffix/location rules (`NAME-J-003`), boolean semantics (`NAME-J-011`), test-method
intent (`NAME-J-010`), or ubiquitous language (`NAME-J-013`) — use `naming-check.mjs` and the
manual checklist for those.

## 4. ESLint configuration example

`references/eslint-naming.config.mjs` is a flat-config example for ESLint 9+/10 and
typescript-eslint 8.x. It enforces:

- variables/functions/params camelCase; types PascalCase; constants UPPER_SNAKE where exported;
- no `I` prefix for interfaces; no `Type` suffix;
- boolean-like names with `is/has/can/should` (via `types: ['boolean']` selector);
- `vue/multi-word-component-names`, component definition name casing, prop name casing,
  `v-on` event hyphenation, attribute hyphenation, component name casing in templates.

Install the matching major versions (`eslint`, `typescript-eslint` 8.x, `eslint-plugin-vue`
10.x) and adjust the file patterns. Lint is not a substitute for the checker: ESLint does not
see Java, file names, or CSS selectors; run both.

## 5. Manual review checklist

Use this when the checker is clean but the names can still be wrong:

- [ ] **Domain language:** every name uses the glossary term; no synonyms or pinyin; the same
      concept is named identically in Java, TypeScript, API fields, and DB columns.
- [ ] **Role intent:** `Policy` vs `Service` vs `Handler` reflects responsibility; no
      `Manager`/`Helper`/`Util` used to avoid a decision.
- [ ] **Boolean polarity:** no negative names (`isNotReady`, `nonEmpty` only if domain term);
      the positive form is used in `if`.
- [ ] **Abbreviations:** only approved ones (`id`, `url`, `http`, `api`, `dto`, `vo`); acronyms
      are words (`OrderId`, `ApiError`, `HttpClient`).
- [ ] **Suffix placement:** `Request`/`Response` only at the HTTP boundary; `Dto`/`Vo` not used
      for entities; `Entity` only in persistence; `Impl` not added for a new implementation.
- [ ] **Component/file match:** file name = documented component name; multi-word; no
      `Component`/`Common`/`My` filler.
- [ ] **Event contract:** emit names kebab-case; `update:modelValue` used for `v-model`;
      handler names `handleX`; callback props `onX`.
- [ ] **Unit/format:** units in names (`timeoutMillis`, `pageSize`); money/date types explicit.
- [ ] **Consistency:** the repository has one convention (camelCase vs kebab-case files,
      enum vs const-object, BEM vs utility classes); a deviation is documented.
- [ ] **Migration honesty:** existing violations in touched code are either fixed in the same
      slice or listed as follow-ups; no mass rename without tests.

## 6. Migration policy (do not break the build for style)

1. New code follows all hard rules immediately.
2. Existing code is renamed only when touched by a behaviour slice, or in a separate
   refactor-only commit with tests proving behaviour is unchanged.
3. Public API/JSON field renames are breaking changes: update both stacks and the contract
   test in one slice, or keep a compatibility alias.
4. Do not rename persisted database columns/entities without a migration plan; map at the
   persistence boundary instead.
5. Document deliberate exceptions in the repository (for example an `ADR` or a
   `docs/naming-exceptions.md`) with owner and expiry.

## 7. Checker limitations and false positives

- Regex-based: it can mistake a field declared with unusual formatting, a local variable with
  a complex generic type, or a generated/test builder name.
- It does not know whether a class is a value object, DTO, or entity beyond package heuristics;
  `NAME-J-003` is a heuristic and needs a human decision.
- Test fixtures and generated sources are scanned; exclude them with `--ignore` when needed.
- Framework contract exports such as Cordis `name`/`inject` are exempt from the exported-constant
  rule (`NAME-F-007`); they are not application constants.
- A clean checker run is not a naming review: run the manual checklist in §5.
