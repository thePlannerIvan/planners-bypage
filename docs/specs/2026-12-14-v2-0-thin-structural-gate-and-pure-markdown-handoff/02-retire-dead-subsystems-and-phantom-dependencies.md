# 02: Retire Content-Stage Diagram Compilation, Storyline Importer, Duplicate Companion Extractor, Doc-Assets Manifest, and Dead Assets

**What to build:** Remove all retired runtime subsystems, sidecar schemas, dead templates, phantom dependencies, and obsolete fixtures/tests from `planners-bypage` so the skill ships strictly as a lean pure-Markdown `Domain Protocol` backed by its single thin structural `Gate`.

**Blocked by:** #01 (Thin 5-Invariant Structural Gate and Syntactic Callout-Aware Trailing Sources)

**Status:** done

- [x] Completely delete the content-stage Mermaid→SVG compilation subsystem: diagram renderer CLI, diagram rendering and validation libraries, `diagram-manifest/1.0.0` JSON Schema, `diagram-manifest` template, diagram lifecycle reference doc, and diagram eval and unit test suites (zero `pele` lookup or diagram-manifest references remain in active code or docs).
- [x] Completely delete the mechanical Storyline-to-By-page scaffolder (`import-storyline-doc`) and its unit test suite, eliminating duplicated Storyline validation and literal-escaping hacks.
- [x] Completely delete the duplicate binary text-layer extractor (`prepare-audit-sources`) and its standalone unit test suite (delegated to `planners-fact-check` `ledger extract`).
- [x] Completely delete the obsolete parser/rule/manifest helper modules (`markdown-outline` and its unit test, `bypage-rules`, `doc-assets`, and unused CLI utility helpers) plus the fixture sidecar `*.assets.json` (`doc-assets/1`) file.
- [x] Delete the unreferenced style-profile template (`copy-style-profile`).
- [x] Remove the unused `planners-review-core` required module check from the read-only module-resolution adapter—leaving required `['planners-note', 'planners-fact-check']` and optional `['planners-methods']` with the canonical shared resolution engine intact—and update the adapter unit test, package test scripts, and multi-suite runner to drop all deleted suites cleanly.
- [x] All remaining unit tests and adapter self-checks inside `planners-bypage` pass with zero broken imports or missing-file errors.
