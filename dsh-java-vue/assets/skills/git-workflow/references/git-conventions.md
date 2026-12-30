# Git conventions and recipes

Reference for `git-workflow`. Load when the team needs a concrete convention, a command
recipe, or the rationale behind a rule. Sources are listed at the end.

## 1. Conventional Commits (the message format)

```
<type>[optional scope][!]: <description>

[optional body]

[optional footer(s)]
```

| Type | Use for | SemVer effect |
|---|---|---|
| `feat` | a new capability | MINOR |
| `fix` | a bug fix | PATCH |
| `refactor` | behaviour-preserving restructure | none |
| `perf` | performance improvement | none |
| `test` | tests only | none |
| `docs` | documentation only | none |
| `build` | build system/dependencies | none |
| `ci` | CI configuration | none |
| `chore` | maintenance | none |
| `style` | formatting, no behaviour | none |
| `revert` | revert a previous commit | depends |

Rules: type lowercase; scope optional noun (`order`, `web`, `api`); `!` or a
`BREAKING CHANGE:` footer marks a breaking change; description imperative, no period;
subject ≤72 (target 50); body wrapped at 72; one blank line between subject and body;
footers like `Refs: #123`, `Reviewed-by:`.

Examples:

```text
feat(order): reject orders above credit limit

The aggregate checks available credit inside place(). The controller
stays thin and the handler maps CreditExceeded to 422.

Refs: #481
```

```text
refactor(order): extract PlaceOrderHandler

Pure move: the controller now calls one application handler. Behaviour
is pinned by the characterization tests added in the previous commit.
```

```text
fix(api)!: return 409 for duplicate order numbers

BREAKING CHANGE: clients that relied on 500 must handle 409.
```

## 2. Branch names

| Prefix | Use | Example |
|---|---|---|
| `feat/` | feature | `feat/ORD-142-credit-limit` |
| `fix/` | bug fix | `fix/ORD-151-null-amount` |
| `refactor/` | behaviour-preserving change | `refactor/order-context` |
| `chore/` | tooling/deps | `chore/spring-boot-3-3` |
| `docs/` | documentation | `docs/order-lifecycle` |
| `hotfix/` | production fix from a tag | `hotfix/1.4.1-payment` |

Prefix with the ticket/issue key when the team has one. Keep branches short-lived
(≤2 days) and delete after merge.

## 3. Command recipes

### Inspect before committing

```bash
git status --short --branch
git diff --stat                 # unstaged
git diff --cached --stat        # staged
git diff --cached               # the actual staged content, read it
node scripts/git-check.mjs --root . --base main --conventional
```

### Stage selectively

```bash
git add -p src/main/java/...     # review each hunk
git add tests/...                # tests belong with the change
git restore --staged <path>      # unstage a mistake
git restore <path>               # discard unstaged changes (destructive)
```

### Commit

```bash
git commit -m "feat(order): reject orders above credit limit" -m "<why, wrapped at 72>"
git log -1 --stat                # verify what was actually committed
```

### Split an oversized commit that is still local

```bash
git reset --soft HEAD~1          # keep changes staged
git restore --staged .           # unstage all, then stage the first slice
# repeat: stage -> commit -> stage -> commit
```

### Sync with trunk

```bash
git fetch origin
git rebase origin/main           # prefer rebase for a private branch
# if conflict: resolve, git add <files>, git rebase --continue
git rebase --abort               # or abort and merge instead
```

Never `git push --force` a shared branch; if a rebase is unavoidable, use
`--force-with-lease` and coordinate with reviewers.

### Push and open a PR

```bash
git push -u origin HEAD
# PR body: what / why / verification commands and result / risk and rollback / refs
```

### Merge policy

- **Squash merge**: noisy WIP history in a feature branch; the squashed commit still follows
  Conventional Commits.
- **Merge commit**: stacked slices whose individual commits should stay in history.
- Pick one per repository and state it in `CONTRIBUTING.md`; do not mix per PR.

### Release

```bash
git switch main && git pull --ff-only
git tag -a v1.4.0 -m "v1.4.0"
git push origin v1.4.0
```

Update `CHANGELOG.md` from commit types: `feat` → Added, `fix` → Fixed, `BREAKING CHANGE` →
Changed with migration notes. `fix` → patch, `feat` → minor, breaking → major.

### Rollback

```bash
git revert <sha>                 # safe for shared history
git revert -m 1 <merge-sha>      # revert a merge, keeping the first parent
```

Do not `git reset --hard` a branch others use. If a secret was committed: rotate it first,
then purge history with the team's approved tool, then force-push coordinated branches.

## 4. Repository hygiene

- `.gitignore` first: `target/`, `build/`, `dist/`, `node_modules/`, `.idea/`, `.vscode/`,
  `.env*`, `*.log`, coverage, OS files, local databases.
- `.gitattributes`: normalize line endings (`* text=auto`), mark binaries and generated files.
- Never commit local secrets or TLS material; use env vars or a secret manager.
- Enable secret scanning / push protection where available; add a pre-commit hook or CI job
  that scans the staged diff.
- Avoid committing generated code unless the project deliberately tracks it; document why.
- Keep the default branch clean: delete merged branches, prune remotes.

## 5. Hooks and CI that enforce the rules

Suggested (adapt to the repository; do not add hooks that the team did not agree to):

| Gate | Tool | What it checks |
|---|---|---|
| commit-msg | commitlint (`@commitlint/config-conventional`) | type/scope/format |
| pre-commit | secret scanner, formatter/linter | no secrets, no generated files, format |
| pre-push | build + unit tests | slice is green |
| CI on PR | build, tests, lint, scanner, `git-check` | review gate; branch protection requires it |
| protected branch | GitHub/GitLab branch rules | no direct push, review approval, required checks, no force push |

## 6. Adoption checklist for an existing repository

- [ ] `.gitignore` covers build output, IDE files, env files, logs.
- [ ] `CONTRIBUTING.md` states branch naming, commit format, merge policy, PR size.
- [ ] `main` is protected with review + required checks (and no force push).
- [ ] commit-msg + secret-scanning hooks or CI gates are enabled.
- [ ] `git-check.mjs` runs in CI on pull requests and fails on `critical`/`high` findings.
- [ ] release tags + `CHANGELOG.md` are maintained.
- [ ] the team agrees on one merge strategy and a PR size target (~400 lines).

## 7. Sources

- Conventional Commits 1.0.0 — <https://www.conventionalcommits.org/en/v1.0.0/>
- Google Engineering Practices: Small CLs —
  <https://google.github.io/eng-practices/review/developer/small-cls.html>
- Trunk Based Development — <https://trunkbaseddevelopment.com/>
- Chris Beams, "How to Write a Git Commit Message" — <https://cbea.ms/git-commit/>
- Git reference: `git-commit` — <https://git-scm.com/docs/git-commit>
- GitHub Docs: secret scanning — <https://docs.github.com/en/code-security/concepts/secret-security/secret-scanning>
- GitHub Docs: protected branches —
  <https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches>
- Semantic Versioning — <https://semver.org/>
