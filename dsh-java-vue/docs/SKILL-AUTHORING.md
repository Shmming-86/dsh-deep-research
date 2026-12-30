# Skill authoring guide (internal)

This guide is the contract every `assets/skills/<name>/SKILL.md` in this package must follow.
It exists so eleven independently written skills read as one coherent product, and so the
model can move between them without relearning vocabulary.

## 1. File shape

```
assets/skills/<name>/
├── SKILL.md              # required, the loaded instruction body
└── references/           # optional, loaded only when SKILL.md tells the model to
    └── <topic>.md
```

The frontmatter is parsed by `src/frontmatter.js` and must be valid for both this provider and
the shipped `dsh-skill-filesystem` provider (so a skill can be copied to `.agents/skills/`):

```yaml
---
name: java-vue-audit
description: "One long line. Task triggers first, then bilingual trigger keywords. 200-500 chars."
whenToUse: "Optional second line; omit unless it adds a distinct trigger."
---
```

Rules:

- `name` is kebab-case, matches the directory name, and is the exact string used with `skill(...)`.
- `description` is one line, starts with an action verb, names the concrete artifacts
  (report, plan, patch), and ends with Chinese trigger words so a Chinese request selects it
  (e.g. `Also triggers on 存量代码审计、代码体检、生成重构方案。`).
- Keep the description under 500 characters: DSH 0.4 caps the catalog at 500 and the
  provider rejects longer descriptions instead of allowing silent truncation.
- No `license`, `metadata.version`, or vendor fields; they add no value here.

## 2. Body skeleton

Use this order. Omit a section only when it would be empty. Target 120–260 lines per skill.

```markdown
# <Human title>

One-paragraph purpose. State the deliverable and the default stance.

## When to use
- Concrete request shapes (user wording), not abstract capabilities.

## When not to use
- The nearest wrong skill, by exact name, and where to go instead.

## Core principles
1. ≤7 numbered rules. These are the non-negotiables that survive context pressure.

## Workflow
### Phase 0 — ...
Numbered steps. Every step says what to read, what to run, what to write, and how to know
it is done. Include the exact script command when a script exists:
`node <skill-base>/../scripts/stack-detect.mjs --root . --format json`

## Output contract
The exact section order and table columns the user must receive. Include a fenced template.

## Anti-patterns → corrections
| Anti-pattern | Why it hurts | Do instead |

## Red flags
- Self-checks that mean STOP, not "continue carefully". Keep to 5–8 bullets.

## Related skills
- `java-vue-refactor` — when the user wants the plan executed, not just written.
```

### Progressive disclosure

`SKILL.md` may contain at most a few large tables or checklists. Anything that is reference
material (rule catalogs, pattern catalogs, framework recipes, migration matrices) belongs in
`references/<topic>.md`, and SKILL.md must say exactly when to load it:

```markdown
Load `references/rules.md` when you need the full rule catalog; the scanner output already
carries `ruleId`, so load it only to explain or prioritise findings.
```

Do not create a reference file that SKILL.md never points to, and do not repeat its content
in the body.

## 3. Voice and language

- Body text is **English**. It is model instructions, not user documentation.
- Keep deliberate Chinese trigger words in the frontmatter `description` only.
- Output instruction: `Write the user-facing report in the user's language; keep code,
  identifiers, paths, rule ids, and Maven/npm coordinates in English.`
- Command lines are exact and copy-pasteable. Never invent flags; the scripts in
  `scripts/` are the source of truth (`node scripts/stack-detect.mjs --help`).
- Prefer concrete code snippets (Java 17/21, Vue 3 `<script setup lang="ts">`) over prose.

## 4. Shared vocabulary (must not drift)

Use these exact terms everywhere:

| Term | Meaning in this package |
|---|---|
| `stack profile` | JSON produced by `scripts/stack-detect.mjs` |
| `finding` | One audit result with `ruleId`, `severity`, `category`, `file`, `line`, `evidence` |
| `severity` | `critical \| high \| medium \| low \| info` (same five levels everywhere) |
| `category` | `BUG \| SEC \| PERF \| ARCH \| MAIN \| TEST \| FE \| X` |
| `confidence` | `high \| medium \| low`; low confidence requires a verify step before it is reported |
| `bounded context` | DDD strategic unit; maps 1:1 to a backend module and a frontend `domains/<name>` folder |
| `legacy layer` | pre-DDD `controller / service / repository / entity` package layout |
| `target layout` | the canonical layout in `docs/DDD-BASELINE.md`, section 3 |
| `characterization test` | a test that pins current behaviour before refactoring, even if imperfect |
| `slice` | the smallest behaviour-preserving refactoring step that ends in a green build |
| `verified slice` | a slice whose build/tests/lint gate passed and that is ready to commit |
| `commit gate` | the rule that a verified slice is committed immediately as one Conventional Commit |
| `git hygiene` | branch/commit/PR size, message format, secret/generated-file checks (`git-check`) |
| `naming rule` | `NAME-J-*` (Java) or `NAME-F-*` (frontend), with allowed/forbidden examples |
| `naming check` | read-only `scripts/naming-check.mjs`; its rule ids must exist in the naming references |
| `module rule` | `MOD-J-*` / `MOD-F-*` layout rules; `MOD-R-*` remediation rules |
| `module check` | read-only `scripts/module-check.mjs`; its rule ids must exist in the module references |

DDD is the default architecture. When a user explicitly rejects DDD, say what the fallback
(layered/transaction-script) loses and keep the module boundaries anyway.

## 5. Evidence discipline (applies to audit and review)

- Every finding cites `file:line` and a short evidence excerpt (≤160 chars, single line).
- A finding the model inferred rather than measured sets `confidence: medium|low` and includes
  a `verify` instruction that names the exact check.
- Never report a finding that the workspace cannot support. "Might be" is not a finding; put it
  under `Open questions`.
- The scanner's deterministic findings are the floor, not the ceiling. Semantic review adds
  findings the scanner cannot see (boundary design, invariants, N+1 across layers, contract
  drift), but does not pad the list.

## 6. Commit discipline (applies to every skill that edits code)

A skill that changes code must end at a **commit gate**: the verified slice is recorded as one
Conventional Commit in the same session, with the verification evidence in the report. Never
let a whole feature accumulate in the working tree. The rules live in `git-workflow`; other
skills reference it instead of restating it.

## 7. Reference behaviour to borrow (and not copy)

The package is designed after two families of public skills; keep the useful mechanics and
write original content:

- `obra/superpowers` — mandatory ordering of brainstorm → plan → execute, "red flags" and
  rationalization counters, verification-before-completion, failing-test-first.
- high-star Java/Vue skill collections (`jeffallan/claude-skills` Java Architect,
  `awesome-skills/code-review-skill`, community Spring Boot/Vue 3 review checklists) —
  framework-version-aware checklists, Spring layer recipes, Vue 3 composition patterns.

Do not copy text, and do not claim compatibility with those projects. Credit them in
`docs/REFERENCES.md` only.
