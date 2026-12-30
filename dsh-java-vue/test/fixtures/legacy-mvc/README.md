# legacy-mvc fixture (intentionally bad)

A frozen, deliberately un-modernised full-stack slice used by the scanner tests and by the
walkthrough in `docs/DEMO.md`. It is **not buildable**: the tree contains text sources only —
no `target/`, no jars, no `node_modules`, no lockfiles.

The layout mirrors a package-by-layer Spring Boot 2.7 application (Java 8,
`com.acme.legacy`) plus a Vue 3 + Vuex + axios SPA that still uses the Options API. The
point of the fixture is to be realistic enough that every finding a scanner reports has a
believable cause, and stable enough that `EXPECTED.md` can cite exact `file:line` locations.

Everything here is fake: host names, credentials, tokens and customer names are placeholders.
Do not deploy this code and do not "fix" the anti-patterns — the fixture exists so the
scanner can find them. Expected findings are enumerated in `EXPECTED.md`.
