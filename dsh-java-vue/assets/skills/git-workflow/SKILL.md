---
name: git-workflow
description: "Manage Git source control for Java + Vue work: commit every verified slice immediately instead of accumulating one large change, keep commits atomic and reviewable, use Conventional Commits, short-lived trunk-based branches, protected main, secret scanning, small PRs, release tags and changelog. Use when committing, branching, preparing a PR, or when a feature slice has just passed acceptance. Also triggers on Git 提交、提交规范、分支管理、版本管理、代码入库、PR 规范、commit message。"
whenToUse: "Code has just passed a verification gate and must be committed, or the user asks about branching, commit messages, PR size, release tags, or repository hygiene."
---

# Git workflow — commit each verified slice, never one giant drop

Git is the project's audit trail. A feature is not "done" because it compiles; it is done when
it is **verified, committed as one coherent change, and reviewable**. Commit at every verified
boundary — do not let a whole feature accumulate in the working tree and land as one 2,000-line
commit.

This skill governs the commit/branch/PR/release loop. It does not replace the build gate: the
`java-vue-refactor` (or backend/frontend) skill proves the slice, this skill records it.

## When to use

- A slice/feature just passed build, tests, and lint and is ready to record.
- Starting work that needs a branch, or preparing/pushing a PR.
- The user asks about commit messages, commit size, branch strategy, release tags, or how to
  roll back.
- You are about to run `git add`, `git commit`, `git push`, `git rebase`, or `git tag`.

Do not use it to decide *what* to change (`java-vue-refactor`), to review a diff
(`java-vue-review`), or to report findings (`java-vue-audit`).

## Core rules

1. **Commit at every verified boundary.** When a feature version or refactor slice passes its
   acceptance gate, commit it in the same working session. A working tree with more than
   ~20 changed files or ~800 changed lines is a red flag, not a convenient checkpoint.
2. **One logical change per commit.** Code, its tests, and the docs that must change together
   form one commit. A behaviour change and a refactor are **separate** commits; formatting-only
   changes are separate too.
3. **Verify before committing, not after.** Run the slice's build/test/lint (and the targeted
   scanner check) first; the commit records a known-good state. Never commit "to see if CI
   passes" on a shared branch.
4. **Message explains intent.** Use Conventional Commits: `<type>(<scope>): <description>`.
   Subject ≤72 characters (target 50), imperative mood, no trailing period; body explains
   *why* and the trade-off, footers reference issues. "fix", "update", "wip" are not messages.
5. **Short-lived branches, trunk-based.** Branch from `main`, keep it under ~15 commits and
   ~1–2 days, rebase/merge the trunk before review, and never force-push a shared branch.
   `main` is protected: no direct pushes, review + green checks required.
6. **Never commit secrets or output.** No `.env`, keys, tokens, credentials, `target/`,
   `node_modules/`, `dist/`, build artifacts, large binaries, or IDE state. `.gitignore` first;
   scan the staged diff; rotate anything that ever leaked.
7. **Small PRs and reversible releases.** Prefer ≤400 changed lines per PR (hard ceiling
   ~1000); use tags/CHANGELOG for releases; revert shared history with `git revert`, not a
   rewrite.

## Workflow

### Phase 0 — Pre-flight (before any commit)

```bash
git status --short --branch
node <skill-base>/../../scripts/git-check.mjs --root <repo> --base main --conventional
```

Decide: which changed files belong to the current verified slice? Everything else stays
uncommitted or goes to the next slice. Do not stage by directory if the directory mixes
concerns. If the branch is `main`/`master`, create a short-lived branch first:

```bash
git switch -c feat/<ticket>-<slug>        # or fix/..., refactor/..., chore/...
```

### Phase 1 — Commit boundaries during work

Plan the commit series before writing, mirroring the slice plan:

| Work | Commit type | Example |
|---|---|---|
| Characterization tests first | `test` | `test(order): pin place-order behaviour` |
| Pure move/extract, same behaviour | `refactor` | `refactor(order): extract PlaceOrderHandler` |
| New behaviour | `feat` | `feat(order): reject orders above credit limit` |
| Bug fix | `fix` | `fix(order): keep status on partial payment` |
| Build/deps/CI | `build` / `ci` | `build: upgrade Spring Boot to 3.3.5` |
| Docs | `docs` | `docs(order): document the order lifecycle` |

Stage selectively (`git add -p`, `git add <paths>`), not `git add .`. After each commit:
`git status` must show only the next slice's work.

### Phase 2 — Acceptance gate → commit (the critical rule)

A feature version is "验收通过" only when all of these passed **before** the commit:

```bash
# backend
mvn -q verify
# frontend
pnpm lint && pnpm test
# targeted scanner (the rules this slice was supposed to fix)
node <skill-base>/../../scripts/audit-scan.mjs --root <repo> --format json --severity high
```

Then commit with a message that stands alone in history:

```bash
git add <slice paths>
git commit -m "feat(order): reject orders above credit limit" -m "The aggregate now checks the customer's available credit
inside place(). Controllers stay thin; the handler maps the
domain error to 422. Tests cover the boundary values and the
existing happy path."
```

Commit immediately after this gate. If the user says "continue with the next slice", the
previous slice must already be committed. If a commit is still uncommitted at the end of the
session, say so explicitly in the handoff.

### Phase 3 — Push and PR

```bash
git fetch origin
git rebase origin/main          # resolve, re-run the gate
node <skill-base>/../../scripts/git-check.mjs --root <repo> --base origin/main --conventional --format markdown
git push -u origin HEAD
```

PR description: what changed, why, how verified (commands + result), risk/rollback, and the
linked issue. Keep the PR one reviewable unit; if it grew past ~400 lines or mixes refactor
with behaviour, split it before review.

### Phase 4 — Merge and release

- Follow the repository's merge policy consistently: squash for noisy WIP history, merge commit
  for stacked slices. Never rewrite a published branch.
- Merge only after review + required checks + branch protection pass.
- Tag releases with SemVer (`v1.4.0`) and update `CHANGELOG.md`; `fix` → patch, `feat` → minor,
  `BREAKING CHANGE` → major.
- Delete the merged branch; fetch/prune to keep the local repo clean.

### Phase 5 — Rollback and hotfix

- Revert a bad merge on a shared branch with `git revert <merge-sha>` (do not reset published
  history).
- Hotfix from the release tag/branch into `main`, then cherry-pick/merge forward as the team
  policy requires; still commit small and verify.
- If a secret was committed: rotate it first, then remove it from history with the team's
  approved tooling; assume it is compromised.

## Commit message contract

```text
<type>(<scope>): <imperative summary, ≤72 chars, no period>

Why this change is needed, what was wrong before, and the trade-off.
Wrap at 72 characters. Omit "how" when the diff explains it.

Refs: #123
BREAKING CHANGE: <what breaks and the migration>
```

Types: `feat`, `fix`, `refactor`, `test`, `docs`, `perf`, `build`, `ci`, `chore`, `style`,
`revert` (see `references/git-conventions.md`). One commit may use `!` for a breaking change:
`feat(api)!: remove the v1 order endpoint`.

## Size and cadence limits

| Item | Target | Hard warning | Why |
|---|---|---|---|
| Uncommitted working tree | ≤10 files / ≤300 lines | >20 files / >800 lines | Risk of one giant drop; hard to review or roll back |
| One commit | ≤10 files / ≤300 lines | >30 files / >800 lines | Atomic and revertible |
| Branch / PR | ≤400 changed lines, ≤15 commits | >1000 lines, >15 commits | Review quality and merge conflicts |
| Branch age | ≤2 working days | >1 week | Merge hell, stale context |
| Subject line | ≤50 chars | >72 chars | Readability, tooling assumptions |

Thresholds are configurable in `git-check.mjs`; the defaults are deliberately conservative.
Large mechanical changes (generated code, file deletes) may be exempted deliberately and noted
in the PR.

## Output contract

When you commit or prepare a commit, report:

```markdown
## Git checkpoint
- Branch: <name> (base: <ref>, ahead N / behind M)
- Commit: <short sha> `<subject>`
- Includes: <files/area>, tests: <test files>
- Verified before commit: `<commands>` → pass/fail
- Working tree after commit: clean / N files left for the next slice
- Next: push + PR / next slice / stop and hand off
```

Never claim a commit exists without a `git log -1 --stat`-style verification.

## Red flags

- "I'll commit everything at the end" / a feature is done but still uncommitted → commit now.
- `git add .` or `git add -A` without reading `git status` → stage explicitly.
- One commit contains feature + refactor + formatting + dependency upgrade → split.
- Commit message `fix`, `update`, `changes`, `wip`, or a past-tense subject → rewrite before push.
- `git commit --amend` / `rebase` / `push --force` on a branch someone else may have pulled.
- `.env`, `target/`, `node_modules/`, `dist/`, keys, or logs in the diff → stop and clean.
- A PR over ~400 lines or touching unrelated modules → split before requesting review.
- Direct commit on `main`, or a merge without review/checks → protected-branch violation.
- A feature branch older than 2 days with no rebase → sync and re-verify.

## Related skills

- `java-vue-refactor` — produces the verified slices this skill records; its completion gate
  requires a commit per slice.
- `java-vue-review` — reviews the resulting PR; checks commit hygiene and PR size.
- `java-vue-audit` — read-only findings; never commits.
- `java-backend`, `vue-frontend` — implement the slice; commit only after their verification.
- `java-vue` — routes a request that is only about Git to this skill.
