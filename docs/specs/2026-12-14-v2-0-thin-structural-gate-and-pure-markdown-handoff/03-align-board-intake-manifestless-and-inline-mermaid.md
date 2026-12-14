# 03: Align Planners Board Intake and Text Guard with Manifestless By-Page, Callout-Aware Trailing Sources, and Inline Mermaid

**What to build:** Coordinate `planners-board`'s `by-page.md` intake (`init` and `sync-upstream`) and `Text Guard` with `planners-bypage` v2.0 so pure-Markdown decks without `by-page.assets.json`, with Callouts in `### 制作`, and with inline ```` ```mermaid ```` blocks inside `### 正文` ingest and guard cleanly end-to-end (leaving `fact-audit/2.0.0` validation to `planners-fact-check`'s coordinated update).

**Blocked by:** #01 (Thin 5-Invariant Structural Gate and Syntactic Callout-Aware Trailing Sources)

**Status:** done

- [x] Retire the `doc-assets/1` (`by-page.assets.json`) sibling manifest gate from `planners-board` intake: remove `validate_sibling_assets_manifest` (`required=True`) from `init` and `sync-upstream`, remove `assets_manifest` from `upstream_binding`, remove any opportunistic `planners-note validate-assets` subprocess probe, and delete the `doc-assets/1` manifest validator while retaining the pure Markdown non-prose masking and relative/symlink path-containment helpers used by Markdown normalization and `Text Guard`.
- [x] Enforce a non-empty regular-file check on local relative Markdown images referenced in `by-page.md` during `planners-board` normalization so missing, path-escaping, symlink-escaping, or 0-byte images fail loudly before writing `source_assets.json`.
- [x] Align `planners-board`'s trailing-source splitter with `planners-bypage`'s exact 1-line syntactic rule: fence-aware backward walk across contiguous trailing `>` blockquote blocks at the end of a page, stopping immediately at any standard Callout (`> [!TYPE] ...`, single-line or multi-line) or non-blockquote block so Callouts stay inside `### 制作` / `### 正文` / `### 口播` instead of leaking into `sources`.
- [x] Make `planners-board`'s `by-page.md` parser fence-aware so `#`, `##`, and `###` lines inside fenced code blocks (such as inline ```` ```mermaid ````) never split chapters, pages, or sections.
- [x] Strip fenced code blocks inside `Text Guard`'s baseline clause extraction (`manuscript_text`) so inline ```` ```mermaid ```` syntax placed inside `### 正文` never triggers false `baseline_copy_missing` hard errors when `planners-board` renders the diagram through a themed `Visual Slot`.
- [x] Sync `planners-board`'s intake/guard tests, workflow documentation, evals, and ADR/spec cross-references that previously mandated `doc-assets/1` alongside `by-page.md`, and verify the full `planners-board` unit and intake test suite passes cleanly.
