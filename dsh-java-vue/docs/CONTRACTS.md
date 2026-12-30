# Cross-skill contracts

This file pins the five machine-readable artifacts shared across the pack. The scripts are the
source of truth; if this document and `node scripts/<name>.mjs --help` disagree, the script wins
and this file must be fixed.

## 1. `scripts/stack-detect.mjs` — stack profile

```bash
node <skill-base>/../../scripts/stack-detect.mjs --root <repo> --format json
node <skill-base>/../../scripts/stack-detect.mjs --root <repo> --format markdown
```

Exit code is `0` when at least one Java or Vue project is detected, `2` when none is (the JSON
still reports `project.kind: "unknown"`). It never writes files. It reads only regular files
under `--root`, skips `node_modules`, `.git`, `target`, `build`, `dist`, `.gradle`, `coverage`.

Shape (stable keys; new keys may be added, existing keys keep their meaning):

```jsonc
{
  "tool": "javue-stack",
  "schemaVersion": "1",
  "generatedAt": "2026-11-09T06:00:00.000Z",
  "root": "/abs/path",
  "project": {
    "kind": "fullstack | backend | frontend | unknown",
    "name": "inferred",
    "modules": [{ "path": "backend", "kind": "backend", "build": "maven", "framework": "spring-boot", "version": "3.3.2" }]
  },
  "backend": {
    "build": "maven | gradle | null",
    "javaVersion": "17",
    "springBootVersion": "3.3.2",
    "modules": [{
      "path": "backend",
      "artifactId": "order-service",
      "frameworks": {
        "web": "spring-mvc", "persistence": ["jpa"], "database": ["mysql"],
        "messaging": ["kafka"], "security": ["spring-security"], "testing": ["junit5", "testcontainers"],
        "mapping": ["mapstruct"], "docs": ["springdoc"]
      },
      "layers": { "controller": 8, "service": 12, "repository": 9, "entity": 11, "domain": 0, "application": 0, "infrastructure": 0 },
      "ddd": { "layout": "legacy | partial | ddd", "confidence": "high | medium | low", "evidence": ["..."] }
    }],
    "aggregate": { "web": "spring-mvc", "persistence": ["jpa"], "javaVersion": "17", "springBootVersion": "3.3.2", "multiModule": false }
  },
  "frontend": {
    "framework": "vue2 | vue3 | null",
    "version": "3.5.13",
    "buildTool": "vite | vue-cli | webpack | null",
    "language": "typescript | javascript | null",
    "router": "vue-router@4 | null",
    "state": ["pinia"],
    "ui": ["element-plus"],
    "http": ["axios"],
    "testing": ["vitest"],
    "monorepo": false,
    "packages": [{ "path": "frontend", "name": "web", "vueVersion": "3.5.13", "buildTool": "vite" }]
  },
  "ddd": {
    "maturity": "none | emerging | partial | adopted",
    "score": 0,
    "detectedLayers": ["domain", "application"],
    "missingLayers": ["infrastructure"],
    "violations": [{ "kind": "domain-imports-framework", "file": "..." }],
    "evidence": ["..."]
  },
  "conventions": { "tests": "present | absent", "ci": "github-actions | gitlab | jenkins | none", "containers": "docker | none", "build": "mvn | gradle | pnpm | npm | yarn | none" },
  "risks": [{ "id": "STACK-001", "severity": "high", "title": "...", "evidence": "..." }],
  "nextSteps": ["run scripts/audit-scan.mjs --root <repo>"]
}
```

## 2. `scripts/audit-scan.mjs` — deterministic findings

```bash
node <skill-base>/../../scripts/audit-scan.mjs --root <repo> --format json
node <skill-base>/../../scripts/audit-scan.mjs --root <repo> --format markdown --severity high
node <skill-base>/../../scripts/audit-scan.mjs --root <repo> --format json --max-findings 120
```

Read-only. Exit `0` on a completed scan (even with findings), `2` on a usage/root error.
`--severity` filters to that level and above; `--category` accepts one of the shared categories.

Shape:

```jsonc
{
  "tool": "javue-audit",
  "schemaVersion": "1",
  "generatedAt": "...",
  "root": "/abs/path",
  "stack": { "backend": true, "frontend": true, "springBootVersion": "3.3.2", "javaVersion": "17", "frontendFramework": "vue3" },
  "summary": {
    "filesScanned": 214,
    "findings": 37,
    "totalBeforeFilter": 37,
    "bySeverity": { "critical": 0, "high": 4, "medium": 19, "low": 14, "info": 0 },
    "byCategory": { "BUG": 1, "SEC": 2, "PERF": 3, "ARCH": 12, "MAIN": 15, "TEST": 2, "FE": 2, "X": 0 },
    "byRule": [{ "ruleId": "JV001", "count": 4 }],
    "truncated": false
  },
  "findings": [{
    "ruleId": "JV001",
    "title": "Controller depends on a repository directly",
    "severity": "high",
    "category": "ARCH",
    "confidence": "high",
    "file": "backend/src/main/java/com/acme/order/OrderController.java",
    "line": 42,
    "evidence": "private final OrderRepository orderRepository;",
    "message": "The web layer bypasses the application/domain boundary.",
    "dddImpact": "Breaks interfaces → application → domain dependency direction.",
    "refactorHint": "Extract an application query/command handler; inject it in the controller.",
    "verify": "Confirm the repository call is not a read-only lookup deliberately allowed by the team."
  }],
  "notes": ["java source root not found under backend/; scanned 0 java files"]
}
```

Rules:

- `severity` ∈ `critical|high|medium|low|info`; `category` ∈ `BUG|SEC|PERF|ARCH|MAIN|TEST|FE|X`.
- `confidence` is `high` for structural patterns (a parsed import, annotation, or declared type)
  and `medium` for heuristics (loop/append/branch shapes). Semantic reviews may add `low`
  findings manually; a `medium`/`low` finding must not be promoted to a fact without its
  `verify` step.
- `evidence` is a single line, ≤160 characters, trimmed.
- Findings are sorted by severity, then rule id, then file, then line.
- `--format markdown` prints a summary plus a findings table with the same data.
`summary.totalBeforeFilter` counts findings before `--severity`/`--category`/`--max-findings`
so a filtered report is distinguishable from a clean scan. The stack profile's `scans` object
(`filesScanned`, `javaFiles`, `vueFiles`, `skipped`, `truncated`) reports scan coverage.


## 3. `scripts/git-check.mjs` — repository hygiene before commit

```bash
node <skill-base>/../../scripts/git-check.mjs --root <repo> --base main --conventional
node <skill-base>/../../scripts/git-check.mjs --root <repo> --format markdown
node <skill-base>/../../scripts/git-check.mjs --root <repo> --format summary
```

Read-only. Exit `0` when the check completes (findings may exist); exit `2` for a usage error or
a directory that is not a Git work tree. `--conventional` enables commit-format validation;
size thresholds are configurable (`--max-uncommitted`, `--max-uncommitted-lines`,
`--max-commit-files`, `--max-commit-lines`, `--max-branch-commits`, `--max-branch-lines`).

```jsonc
{
  "tool": "javue-git-check",
  "schemaVersion": "1",
  "generatedAt": "...",
  "root": "/abs/path",
  "ok": false,
  "branch": "feat/order-credit-limit",
  "base": "main",
  "mergeBase": "<sha>",
  "ahead": 3,
  "behind": 0,
  "workingTree": {
    "files": 22, "lines": 940,
    "staged": 4, "unstaged": 2, "untracked": 16, "conflicts": 0,
    "paths": ["..."]
  },
  "branchDiff": { "files": 12, "added": 320, "deleted": 40 },
  "commitCount": 3,
  "limits": { "conventional": true, "maxUncommitted": 20, "maxCommitFiles": 30, "maxCommitLines": 800, "maxBranchCommits": 15, "maxBranchLines": 1500 },
  "findings": [{
    "id": "GIT-WIP-001",
    "severity": "high",
    "title": "Too much uncommitted work",
    "detail": "22 changed file(s), ~940 line(s) not committed ...",
    "fix": "Commit the verified slice now. Split the rest ..."
  }],
  "summary": { "findings": 1, "bySeverity": { "critical": 0, "high": 1, "medium": 0, "low": 0, "info": 0 }, "conventionalChecked": true }
}
```

Rule ids: `GIT-WIP-001` (uncommitted size), `GIT-WIP-002` (conflicts), `GIT-WIP-003` (clean
tree, info), `GIT-WIP-004` (operation in progress), `GIT-SEC-001/002` (secret-like file/content),
`GIT-GEN-001` (generated output), `GIT-HYG-001` (no `.gitignore`), `GIT-SYNC-001` (behind base),
`GIT-SIZE-001/002` (commit/branch too large), `GIT-MSG-001/002/003` (Conventional Commits,
subject length, trailing period), `GIT-BRANCH-001` (work on trunk). Test fixtures containing
fake secrets are exempt from the secret scan; real `.env`/key files are not.


## 4. `scripts/naming-check.mjs` — identifier naming rules

```bash
node <skill-base>/../../scripts/naming-check.mjs --root <repo> --format json
node <skill-base>/../../scripts/naming-check.mjs --root <repo> --format markdown
node <skill-base>/../../scripts/naming-check.mjs --root <repo> --format summary
```

Read-only. Exit `0` when the scan completes (findings may exist); exit `2` for a usage error or
an unreadable root. Rule ids are `NAME-J-*` (Java) and `NAME-F-*` (frontend); the full tables
live in `assets/skills/naming-conventions/references/java-naming.md` and
`frontend-naming.md`.

```jsonc
{
  "tool": "javue-naming",
  "schemaVersion": "1",
  "generatedAt": "...",
  "root": "/abs/path",
  "filesScanned": 214,
  "findings": [{
    "ruleId": "NAME-J-002",
    "title": "Type name is not UpperCamelCase/ASCII/acronym-safe",
    "severity": "medium",
    "category": "MAIN",
    "confidence": "high",
    "file": "backend/src/main/java/com/acme/order/OrderDTO.java",
    "line": 12,
    "evidence": "public class OrderDTO {",
    "message": "Types use UpperCamelCase with acronyms treated as words ...",
    "fix": "Rename to OrderDto; acronyms are words (Dto/Vo/Http/Url/Id)."
  }],
  "summary": {
    "findings": 1,
    "totalBeforeFilter": 1,
    "truncated": false,
    "bySeverity": { "medium": 1 },
    "byRule": [{ "ruleId": "NAME-J-002", "count": 1 }]
  }
}
```

The checker is regex/brace based and deliberately conservative. It reports line evidence and a
fix for every finding; semantic rules (ubiquitous language, role intent, test-description
quality, template casing) remain manual or are delegated to Checkstyle/ESLint. See
`references/tooling-and-review.md` for the automated/manual split.


## 5. `scripts/module-check.mjs` — module and directory boundaries

```bash
node <skill-base>/../../scripts/module-check.mjs --root <repo> --format json
node <skill-base>/../../scripts/module-check.mjs --root <repo> --format markdown
node <skill-base>/../../scripts/module-check.mjs --root <repo> --format summary
```

Read-only. Exit `0` when the scan completes (findings may exist); exit `2` for a usage error or
an unreadable root. Rule ids: `MOD-J-*` (Java) and `MOD-F-*` (frontend); migration rules
`MOD-R-*` are documented in the remediation playbook, not emitted by the checker.

```jsonc
{
  "tool": "javue-modules",
  "schemaVersion": "1",
  "generatedAt": "...",
  "root": "/abs/path",
  "backend": {
    "contexts": [{ "name": "order", "package": "com.acme.order", "files": 12, "layers": ["application", "domain", "infrastructure", "interfaces"] }],
    "legacy": false,
    "edges": [{ "from": "order", "to": ["billing"] }]
  },
  "frontend": {
    "root": "frontend/src",
    "contexts": [{ "name": "order", "files": 9, "segments": ["api", "components", "model", "stores", "views"] }],
    "edges": []
  },
  "findings": [{
    "ruleId": "MOD-J-004",
    "title": "Cross-context access to internal types",
    "severity": "high",
    "category": "ARCH",
    "confidence": "high",
    "file": "backend/.../order/application/PlaceOrderHandler.java",
    "line": 4,
    "evidence": "order imports billing.domain.model.Invoice",
    "message": "A context imports another context's domain/entity/repository/infrastructure types ...",
    "fix": "Expose an application service/port or an interfaces DTO ..."
  }],
  "summary": { "findings": 1, "bySeverity": { "high": 1 }, "byRule": [{ "ruleId": "MOD-J-004", "count": 1 }] }
}
```

`--max-findings` caps output and sets `summary.truncated`. The checker analyses paths, package
declarations, and imports; it does not compile or inspect bytecode. Semantic decisions (is this
really one context, should a build module be extracted) remain manual.
