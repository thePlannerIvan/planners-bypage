# Planners Bypage v2.0 Spec: Thin Structural Gate, Inline Mermaid, Manifestless Assets, and Pure Markdown Handoff

- **Status**: ready-for-agent
- **Related Glossary**: [GLOSSARY.md](../../GLOSSARY.md)
- **Related ADRs**: [ADR-0001](../adr/0001-pure-markdown-three-section-bypage-protocol-and-unified-gate.md), [ADR-0002](../adr/0002-thin-structural-gate-inline-mermaid-and-manifestless-assets.md)

---

## Problem Statement

1. **Premature content-stage Mermaid→SVG compilation bloats `planners-bypage` with 1,062 lines of fragile rendering and manifest machinery**: Authors who want a simple process or topology sketch during slide-copy review must maintain a separate `diagram-manifest/1.0.0` JSON file, install an out-of-band pinned external package (`pele@1.6.0`), run a dedicated render command, track `visual_check` state resets, and reconcile SVG text-drift tokens—even though `Planners-note` already previews inline fenced Mermaid live on demand, `planners-fact-check` can read inline diagram text directly in the manuscript, and `planners-board` redraws final visuals into themed `Visual Slot`s anyway.
2. **A 35-keyword heuristic regex for `Trailing Sources` creates false rejections, forces fabricated citations, and drifts from `planners-board`**: Checking whether a trailing `>` blockquote is a "real" source using a 35-keyword Chinese/English regex (`SOURCE_INDICATOR_RE`) plus blank-line/prefix traps breaks on minor typos or ordinary source titles, forces authors to invent fake sources on covers, transitions, and pure opinion slides, and disagrees with `planners-board`'s simpler trailing-quote splitter (which also lacks Callout exclusion).
3. **The `import-storyline-doc` scaffolder duplicates upstream Storyline rules and silently drops evidence caveats**: Maintaining a mechanical 1:1 Storyline-to-By-page converter duplicates `planners-proposal`'s validation rules across repositories, requires brittle literal-escaping regex patches (`escapeLiteralClaim`), silently drops `### 依据与边界` blocks during import, and outputs rigid 1:1 skeletons that agents immediately have to split, merge, and rewrite by information density.
4. **A duplicated 674-line outline parser enforces editorial bans while silently tolerating leaked disk anchors**: `check` carries a full copied `markdown-outline` parser that hard-blocks legitimate Markdown constructs (nested lists, horizontal rules `---`, chapter introductory text, and source-free non-factual slides), yet silently strips leaked `<!-- b:... -->` private disk anchors instead of rejecting pure-Markdown contract violations.
5. **The `doc-assets/1` (`by-page.assets.json`) sidecar asset manifest creates redundant dual-truth friction**: Now that `Planners-note` has evicted `validate-assets` and `doc-assets/1`, requiring a sidecar `by-page.assets.json` alongside `by-page.md` forces authors and scripts to synchronize hashes, byte sizes, and obsolete `anchors: []` / `replaced_from_sha256` fields that duplicate the standard `![alt](rel-path)` references already present in `by-page.md` and re-hashed into `source_assets.json` by `planners-board` intake.
6. **Duplicate `audit_companion` extraction and dead templates/dependency declarations clutter the skill**: Binary PDF/Office text-layer extraction (`prepare-audit-sources`) duplicates `Source Index` metadata validation outside `planners-fact-check` (which now owns `ledger extract` on `source-index/4.0.0` and `fact-audit/2.0.0`), while an unreferenced style-profile template and an unused `planners-review-core` required module check remain active.

---

## Solution

Deliver a coordinated v2.0 architecture cleanup grounded in **Thin Core, Rich Data** and **Agent-First Ergonomics** (per `ADR-0002`), turning `planners-bypage` into a lean pure-Markdown `Domain Protocol` backed by a ~120–150 line deterministic handoff `Gate`:

1. **Retire Content-Stage Mermaid→SVG Compilation (`diagram-manifest` & `pele`)**: Delete the entire Mermaid→SVG rendering, validation, schema, and template subsystem. Keep content-stage diagrams inline as standard fenced ```` ```mermaid ```` blocks inside `by-page.md`—rendered live on demand by `Planners-note`, audited inline by `planners-fact-check`'s independent context, and transformed into final themed vector slots by `planners-board`.
2. **Keep `Trailing Sources` (`>`) Aesthetic with One Unambiguous Syntactic Rule Shared with `planners-board`**: Delete the 35-keyword `SOURCE_INDICATOR_RE` heuristic and mandatory per-page source requirement. Adopt one identical syntactic rule in both `planners-bypage` and `planners-board`: contiguous trailing `>` blockquote blocks at the end of a page (outside code fences) are `Trailing Sources`, **EXCEPT** standard Callouts (`> [!TYPE] ...`), which remain content of the preceding section (such as `### 制作`). Authors write production hints as lists or `> [!TYPE]` Callouts rather than bare trailing `>` quotes; factual-page source coverage and legality are governed by prompt discipline and `planners-fact-check`.
3. **Retire `import-storyline-doc` Scaffolding**: Delete the Storyline importer script so agents read `storyline.md`, `project-memory.md`, and the `by-page` template natively—splitting or merging pages freely by information density and explicitly carrying `### 依据与边界` caveats into body prose or `### 制作` notes—then validate via `check`.
4. **Slim `check` to a Thin Structural Handoff `Gate` (~120–150 L); Return Copy Craft to `slide-copy`**: Replace the duplicated 674-line `markdown-outline` parser with a focused single-file structural checker enforcing ONLY the 5 real machine-handoff invariants required by `Planners-note` and `planners-board` (valid frontmatter, closed code fences, `#` → `##` → required non-empty `### 正文` + ordered unique optional `### 口播`/`### 制作` with zero stray blocks before first `###`, **explicit rejection** of leaked `<!-- b:... -->` disk anchors, and document-directory-contained non-empty relative Markdown images). Lift all rigid editorial bans on nested lists, horizontal rules, chapter intros, and non-factual pages without sources, returning writing craft cleanly to `slide-copy`.
5. **Retire `by-page.assets.json` (`doc-assets/1`) Completely**: Make standard Markdown `![alt](rel-path)` inside `by-page.md` the sole source of truth for images across `Planners-note`, `planners-bypage`, and `planners-board`, eliminating all `doc-assets/1` manifest validators and sibling manifest hard gates across `planners-bypage` and `planners-board`.
6. **Relocate `audit_companion` Extraction to `planners-fact-check` & Purge Dead Assets**: Retire `prepare-audit-sources` in favor of `planners-fact-check` `ledger extract` (`source-index/4.0.0`) and `fact-audit/2.0.0` (`audit init` / `audit` / `gate`), remove the unreferenced style-profile template and unused `planners-review-core` required module check, and align any remaining module resolution cleanly with shared primitives (or remove if zero production callers remain).

---

## User Stories

### A. Retiring Content-Stage Mermaid→SVG Compilation (`diagram-manifest` / `pele`)

1. As a strategist drafting a process flow or conceptual topology inside `by-page.md`, I want to write a standard fenced ```` ```mermaid ```` code block directly inline without creating a `diagram-manifest.json`, installing `pele@1.6.0`, running a separate render script, or updating `visual_check` flags, so that sketching mechanisms during copy review takes seconds instead of minutes.
2. As a reviewer reading `by-page.md` in `Planners-note`, I want inline fenced ```` ```mermaid ```` blocks to preview live on demand without needing pre-baked SVG assets or `doc-assets/1` sync, so that I can review both diagram logic and slide wording in one place.
3. As an independent auditor running `planners-fact-check`, I want diagram labels, relationships, and caveats to live inline inside `by-page.md` rather than hidden inside external compiled SVGs, so that I can audit diagram semantics alongside the surrounding slide prose in one manuscript pass.
4. As a designer handing a finalized `by-page.md` into `planners-board`, I want `planners-board` to interpret inline Mermaid drafts cleanly and compile final themed vectors via its own `Visual Slot`s without inheriting hard-baked content-stage SVG styling, so that every diagram matches the chosen deck `Theme`.
5. As a maintainer of `planners-bypage`, I want all `diagram-manifest/1.0.0` rendering, validation, JSON Schema, template, doc, eval, and `check` CLI flags (`--manifest`, `--source-index`, `--final`, `--check-render`) completely deleted, so that zero external npm package lookup or dead diagram-compilation code remains.

### B. Syntactic `Trailing Sources` Alignment & Deleting the 35-Keyword Heuristic

6. As an author writing factual slide copy, I want to continue placing clean, quiet `>` source citations at the very end of a page without adding a noisy `### Sources` heading, so that `by-page.md` remains scannable and calm to read.
7. As an author citing an unusual report title or brief shorthand (without matching a hardcoded list of 35 Chinese/English keywords), I want `check` never to reject my trailing `>` source via a brittle keyword regex, so that legitimate citations never trigger false failures.
8. As an author writing a cover slide, section divider, agenda, or pure strategy-framing slide with no empirical claims, I want `check` to pass cleanly with zero `Trailing Sources` rather than forcing me to fabricate placeholder citations, while factual pages continue to be held to strict source discipline by prompt guidance and `planners-fact-check`.
9. As an author adding a visual or editorial callout at the end of `### 制作` or `### 正文` using standard Callout syntax (`> [!NOTE] ...`, `> [!TIP] ...`, multi-line `> [!WARNING]\n> ...`), I want BOTH `planners-bypage` `check` and `planners-board` intake to treat that Callout as part of its preceding section—never misclassifying it as `Trailing Sources`—so that production reminders never leak into slide footnotes.
10. As an author who writes a `> [!NOTE]` Callout inside `### 制作` followed by a blank line and a real trailing `> 来源：...` citation, I want BOTH `planners-bypage` and `planners-board` to keep the Callout inside `### 制作` and extract ONLY the subsequent non-Callout blockquote block(s) as `Trailing Sources`, so that mixed pages parse identically across the pipeline.
11. As an author who accidentally leaves `### 正文` empty except for a trailing `>` source citation, I want `check` to strip `Trailing Sources` first and reject the page with `page_body_empty`, so that a source line can never masquerade as slide body copy.

### C. Retiring `import-storyline-doc` Scaffolding

12. As an agent expanding a confirmed `storyline.md` into `by-page.md`, I want to read `storyline.md`, `project-memory.md`, and the `by-page` template directly and author `by-page.md` natively—freely splitting dense claims across multiple slides, merging thin slides, and intentionally weaving `### 依据与边界` caveats into body prose or `### 制作`—without running an intermediate 1:1 converter script.
13. As a maintainer of `planners-bypage`, I want `import-storyline-doc` and its duplicated Storyline validation and `escapeLiteralClaim` regex logic completely retired, so that Storyline syntax rules have a single owner in `planners-proposal` and never drift across repositories.

### D. Thin Structural Handoff `Gate` (~120–150 L) & Returning Craft to `slide-copy`

14. As an agent validating `by-page.md` before `Planners-note` review or `planners-board` handoff, I want `check` to verify valid YAML frontmatter (`contract: planners-doc/2`, `doc: by-page`, non-empty `project`, closed `---`, no duplicate keys) so that malformed headers or mismatched `doc: storyline` files fail fast with clear error codes.
15. As an agent writing code examples or inline ```` ```mermaid ```` diagrams in `by-page.md`, I want `check` to verify that every backtick or tilde code fence is properly closed before EOF and ignore headings, image patterns, blockquotes, and comments inside fenced blocks, so that unclosed fences never corrupt downstream parsing.
16. As an agent preparing `by-page.md` for `planners-board` intake, I want `check` to enforce the exact structural hierarchy required by machine intake—at least one `##` page, every `##` page inside a `#` chapter, non-empty chapter/page titles, required non-empty `### 正文` (after removing `Trailing Sources`), optional `### 口播` and `### 制作` in canonical `正文 → 口播 → 制作` order with no duplicates, no unknown `###` section headings (including `### Sources`), no wrong-level `正文`/`口播`/`制作` headings (`#### 正文`), and zero stray blocks before the first `###` inside a page—so that no slide content is ever silently dropped by `planners-board`.
17. As a maintainer enforcing the `纯净文档` contract, I want `check` to **explicitly reject** any leaked `<!-- b:... -->` private disk anchor outside fenced code blocks and inline code spans (instead of silently stripping it), so that editor-private anchor contamination is caught immediately at the gate.
18. As an author referencing local images via `![alt](rel-path)` in `### 正文` or `### 制作`, I want `check` to verify directly against disk that every image reference (outside code fences and inline code) is a relative path staying strictly inside the document directory (via both lexical resolution and symlink realpath containment) and points to an existing, non-empty regular file, so that broken, empty, or path-escaping images are caught without any sidecar manifest.
19. As an author writing structured slide copy with nested bullet lists, horizontal dividers (`---`), chapter introductory notes before the first `##` page, or `####` sub-headings inside `### 正文`, I want `check` to accept valid standard Markdown cleanly while `slide-copy` governs slide density, scannability, and writing craft via prompt discipline, so that mechanical parser bans never interrupt legitimate authoring.

### E. Retiring `by-page.assets.json` (`doc-assets/1`) Completely

20. As an author pasting or dropping images into `by-page.md` via `Planners-note` or saving local figures into `assets/`, I want Markdown `![alt](rel-path)` inside `by-page.md` to be the single source of truth with zero `by-page.assets.json` file to create, sync, or debug, so that image handoff is zero-friction.
21. As a user initializing or re-syncing a `planners-board` project from `by-page.md` (`board init --source` / `board sync-upstream`), I want `planners-board` to extract, containment-check, non-empty-check, and hash local images directly from `by-page.md` into its own `source_assets.json` without requiring or validating a sibling `by-page.assets.json` (`doc-assets/1`), so that manifestless pure-Markdown handoff works end to end.
22. As a maintainer of `planners-bypage`, I want the `--assets` CLI flag and `doc-assets/1` validation module completely deleted so that passing retired flags fails fast with exit code `2` and zero `doc-assets/1` code remains.

### F. Relocating `audit_companion` Extraction & Purging Dead Assets

23. As a strategist preparing PDF or Office sources for fact verification, I want `planners-bypage` to delegate binary text-layer extraction directly to `planners-fact-check` (`ledger extract` on `source-index/4.0.0`) and retire its duplicate `prepare-audit-sources` script, so that one engine owns companion extraction and ledger stamping across all skills.
24. As an agent running independent fact verification on `by-page.md`, I want `planners-bypage`'s playbook, references, and evals updated to `planners-fact-check` v4.0 (`source-index/4.0.0`, `surface`, `audit init`, `fact-audit/2.0.0` `findings[]` / `orphan_notes[]`, and `gate`), including explicit guidance to verify inline ```` ```mermaid ```` text during paragraph-by-paragraph independent reading, so that the fact-check handoff is seamless and leaves zero audit blind spots.
25. As a maintainer keeping `planners-bypage` lean and honest, I want the unreferenced `copy-style-profile` template deleted and the unused `planners-review-core` required module check removed—aligning module resolution cleanly with shared primitives (or removing the adapter if zero production callers remain)—so that zero dead templates or phantom dependencies linger.

### G. Cross-Skill Coordination, Editor Ergonomics & Library Hygiene

26. As an agent opening `by-page.md` in `Planners-note` v2.0 for human review, I want `planners-bypage`'s collaboration playbook and evals to use v2.0 ergonomics—atomic local `wait` wake-and-claim (zero redundant `tasks --take` in local mode), concise canonical `suggest`, active-only `tasks`, automatic lazy Mermaid preview (zero `--mermaid` / reload rituals), and `Planners-note`'s thin public ESM API seam in integration evals—so that review loops are fast and decoupled from editor internals.
27. As a user handing off a `by-page.md` containing an inline ```` ```mermaid ```` block in `### 正文` to `planners-board`, I want `planners-board`'s `parse_bypage_doc` to stay fence-aware and its `Text Guard` baseline extraction to exclude fenced code blocks so that Mermaid syntax lines never corrupt page splitting or cause false `baseline_copy_missing` hard errors when rendered through a themed `Visual Slot`.
28. As a library maintainer running repository validation, I want `planners-bypage`'s `SKILL.md` (40–60 lines, `writing-for-agents` positive discipline), slimmed `contracts/` and `references/`, `GLOSSARY.md`, `ADR-0001..0002`, `evals/`, coordinated cross-skill tests, and library hygiene checks (`validate_library`) to pass with zero hard errors and an explicitly refreshed library test-count baseline after retiring obsolete suites.

---

## Implementation Decisions

### A. Retiring Content-Stage Mermaid→SVG Compilation (`diagram-manifest` & `pele`)
- Completely remove the content-stage Mermaid rendering and verification subsystem:
  - Retire the diagram renderer CLI, diagram render library, diagram validation library, `diagram-manifest/1.0.0` JSON Schema, `diagram-manifest` template, `diagram-lifecycle` reference doc, and diagram eval/unit test suites.
  - Remove `--manifest`, `--source-index`, `--final`, and `--check-render` from `check` CLI flags and help text.
  - Document inline fenced ```` ```mermaid ```` blocks cleanly in the `by-page` contract and `SKILL.md`: authors place conceptual/flow/topology sketches inline as standard ```` ```mermaid ```` fences; `Planners-note` renders live previews on demand; `planners-fact-check` audits inline diagram text as part of the manuscript; `planners-board` produces final themed vectors via its `Visual Slot`s.

### B. Unambiguous Syntactic `Trailing Sources` Rule (Shared by `planners-bypage` and `planners-board`)
- Delete `SOURCE_INDICATOR_RE`, `PRODUCTION_QUOTE_PREFIX_RE`, `isNonSourceProductionQuote`, and the `page_sources_empty` / `page_sources_not_at_end` rules completely.
- Adopt one single deterministic syntactic grammar shared identically by `planners-bypage` `check` and `planners-board` intake:
  1. Partition a page's lines (outside fenced code blocks) into contiguous blocks separated by blank lines; a **blockquote block** is a maximal contiguous sequence of non-blank lines each matching `/^[ \t]*>/`.
  2. A blockquote block is a **standard Callout** iff its first non-empty quoted line (stripping leading whitespace and one `>`) matches `/^\[![A-Za-z0-9_-]+\]/` (case-insensitive Callout type such as `[!NOTE]`, `[!TIP]`, `[!WARNING]`, `[!IMPORTANT]`, `[!CAUTION]`).
  3. Walk backward from the last non-blank block of the page:
     - If the block is a non-Callout blockquote block → classify it as `Trailing Sources` and continue walking backward across preceding blank lines.
     - On hitting a standard Callout blockquote block OR any non-blockquote block (heading, paragraph, list, table, code fence, horizontal rule) → **STOP immediately**.
  4. All remaining blocks before the stopping point stay inside their respective section (`### 正文`, `### 口播`, or `### 制作`).
- Authoring discipline:
  - Production hints inside `### 制作` use standard lists, paragraphs, or `> [!TYPE]` Callouts—never bare trailing `>` quotes.
  - A page may legitimately have `0` `Trailing Sources` (covers, transitions, agenda, pure framing/opinion slides). Source presence and provenance legality for factual claims are enforced by prompt discipline and `planners-fact-check`, never by `check`.

### C. Retiring `import-storyline-doc` Scaffolding
- Delete the Storyline-to-By-page importer CLI and its unit test suite completely.
- Update handoff guidance (`SKILL.md`, `contracts/by-page.md`, `references/content-handoff.md`) so when continuing from `planners-proposal`, the agent reads `storyline.md`, `project-memory.md`, and the `by-page` template directly, splits or merges pages freely according to information density (recording deliberate splits/merges in `project-memory.md`), explicitly handles `### 依据与边界` caveats rather than dropping them, and verifies the authored `by-page.md` through `check`.

### D. Thin Structural Handoff `Gate` (`check`, ~120–150 L)
- Delete the duplicated 674-line `markdown-outline` parser, its unit test suite, `bypage-rules`, and `doc-assets` helper module, replacing them with a single focused structural checker (~120–150 lines) that enforces ONLY the **5 real machine-handoff invariants**:

| Invariant | Enforced Rules | Error Codes |
|---|---|---|
| **1. Frontmatter** | Leading `---` (BOM-tolerant) closed by `---`; valid `key: value` scalars (supporting quoted YAML scalars safely, no duplicate keys); `contract === "planners-doc/2"`, `doc === "by-page"`, non-empty `project` (unknown keys emit non-blocking `front_matter_unknown` warning) | `front_matter_missing`, `front_matter_unclosed`, `front_matter_syntax`, `front_matter_duplicate`, `contract_version`, `doc_kind`, `project_required` |
| **2. Closed Code Fences** | CommonMark backtick (```` ``` ````+) and tilde (`~~~`+) fences (0–3 leading spaces; backtick info string contains no backtick) must close with matching fence character and length `>=` opener before EOF; contents inside fences are opaque to heading, quote, anchor, and image scanning | `code_unclosed` |
| **3. Chapter / Page / Section Hierarchy** | `# <Chapter>` (non-empty) → `## <Page>` (non-empty, must occur inside a `#` chapter, at least one `##` page in the document) → inside each page: zero stray non-blank content before first `###`; required non-empty `### 正文` (measured **after** stripping `Trailing Sources`); optional `### 口播` and `### 制作` in strict canonical order `正文 → 口播 → 制作` with no duplicates; reject wrong-level `正文`/`口播`/`制作` (`#### 正文` etc.) and reject unknown `### <Other>` (including `### Sources`, with hint pointing to trailing `>` quotes); `####`–`######` sub-headings with non-reserved titles inside `### 正文` are permitted | `heading_empty`, `page_without_chapter`, `document_without_pages`, `page_content_before_section`, `page_section_level`, `page_section_unknown`, `page_section_duplicate`, `page_section_order`, `page_section_missing`, `page_body_empty` |
| **4. Zero Private Disk Anchors** | **Explicitly reject** any leaked `<!-- b:... -->` comment (`<!--\s*b:[A-Za-z0-9_.-]+\s*-->`) appearing outside fenced code blocks and inline code spans—zero silent stripping | `private_anchor_leaked` |
| **5. Direct Relative Image Containment & Existence** | Every standard Markdown image `![alt](target)` (including `<angle bracket>` paths and optional title, outside fenced code blocks and inline code spans) must use a relative path (rejecting URL schemes, `//`, leading `/`, `\`, `~`), resolve lexically AND via `realpathSync` strictly inside the document's directory (`dirname(by-page.md)`), and exist on disk as a regular file with `size > 0` | `image_not_relative`, `image_outside_doc_dir`, `image_missing`, `image_not_file`, `image_empty` |

- **Explicitly Lifted Editorial Bans** (NO longer errors or warnings):
  - Nested lists (`  - sub-item`), horizontal rules (`---`) inside sections, chapter introductory prose between `# Chapter` and the first `## Page`, inline/block standard Markdown formatting, and `0`-source pages (covers/transitions/opinion slides).
  - Copy density, scannability, list discipline, and slide rhetoric live strictly in `slide-copy` (prompt layer).
- **Slim CLI Surface & Canonical JSON Receipt**:
  - Command: `check <by-page.md> [--text] [--help]` (exit `0` = valid, `1` = validation error, `2` = CLI argument / unreadable file error; unknown flags including retired `--assets` / `--manifest` / `--source-index` / `--final` / `--check-render` fail fast with exit `2`).
  - Canonical JSON receipt shape:
    ```json
    {
      "contract": "planners-doc/2",
      "valid": true,
      "errors": [],
      "warnings": [],
      "checked": {
        "path": "<abs-path>",
        "contract": "planners-doc/2",
        "doc": "by-page",
        "project": "<project>",
        "chapters": 4,
        "pages": 4,
        "pages_with_sections": 4,
        "source_blocks": 11,
        "images": 2
      }
    }
    ```
  - Preserve `realpathSync` symlink-safe direct-entry detection and zero subprocess spawning (`spawnSync`) / zero `Planners-note` runtime coupling inside `check`.

### E. Retiring `by-page.assets.json` (`doc-assets/1`) Completely
- Remove all `doc-assets/1` manifest loading, schema/hash verification, `anchors: []`, and `replaced_from_sha256` code from `planners-bypage`, along with fixture `*.assets.json` files.
- Pure Markdown `![alt](rel-path)` inside `by-page.md` is the sole image handoff contract across all three stages:
  1. `Planners-note`: pastes/drops validated images directly into `<doc-dir>/assets/` and serves them with directory/symlink containment and SVG sandboxing.
  2. `planners-bypage` `check`: enforces Invariant 5 (relative path, lexical + symlink containment inside `<doc-dir>`, regular file, non-empty bytes).
  3. `planners-board` intake (`init` / `sync-upstream`): directly parses Markdown image refs from `by-page.md`, enforces directory/symlink containment and non-empty file existence, hashes bytes, and writes its own `_internal/source/source_assets.json`.

### F. Relocating `audit_companion` Extraction & Purging Dead Assets
- Delete `prepare-audit-sources` and its standalone unit test suite completely.
- Route all `Source Index` management and binary text-layer extraction directly to `planners-fact-check`:
  - `fact-check ledger init|register|remove|blind-spot|extract|import-analysis|validate` on `source-index/4.0.0`.
  - Independent audit via `fact-check surface` (`fact-surface/2.0.0`), `fact-check audit init`, `fact-check audit`, and `fact-check gate` (`fact-audit/2.0.0`).
- Delete the unreferenced `copy-style-profile` template completely.
- Remove unused `'planners-review-core'` from required module checks; since zero production scripts in `planners-bypage` invoke cross-skill scripts once `prepare-audit-sources` is retired, either keep the lightweight read-only module-resolution adapter strictly for `--check` dependency self-diagnostics (`['planners-note', 'planners-fact-check']` + optional `['planners-methods']`, synced cleanly with the canonical engine body) and eval discovery, OR remove the runtime adapter cleanly if test helpers resolve sibling skills directly—deciding one clean option consistently across README/evals with zero `planners-review-core` phantom dependency.

### G. Cross-Skill Coordination Boundaries & Playbook Sync
- **`planners-board` (Coordinated Manifestless & Syntactic Alignment)**:
  1. Remove `validate_sibling_assets_manifest` (`required=True`) from `init` and `sync-upstream`, remove `assets_manifest` from `upstream_binding`, and delete the `doc-assets/1` manifest validator function (while **retaining** the Markdown non-prose masking and relative/symlink path containment helpers still used by Markdown image normalization and `Text Guard`, adding a non-empty file size guard on `by-page.md` images).
  2. Update `_split_trailing_sources` to match `planners-bypage`'s exact 1-line syntactic rule (fence-aware backward scan across contiguous trailing `>` blockquote blocks, stopping immediately at any standard `> [!TYPE]` Callout block so Callouts stay inside `### 制作` / `### 正文` / `### 口播`).
  3. Make `parse_bypage_doc` fence-aware so `#` / `##` / `###` lines inside fenced code blocks never corrupt chapter/page/section boundaries, and update `Text Guard`'s `manuscript_text` clause extraction to strip fenced code blocks (so inline ```` ```mermaid ```` blocks inside `### 正文` never trigger false `baseline_copy_missing` hard errors when `planners-board` replaces them with themed `Visual Slot` diagrams).
  4. Sync `planners-board`'s intake tests, workflow docs, evals, and ADR/v2.0 spec notes where `doc-assets/1` was previously mandated alongside `by-page.md`.
- **`planners-fact-check` (v4.0 Consumption & Inline Mermaid Audit Seam)**:
  1. `planners-bypage` consumes `source-index/4.0.0`, `ledger extract`, `surface` (`fact-surface/2.0.0`), `audit init`, `audit`, and `gate` (`fact-audit/2.0.0`).
  2. **Inline Mermaid Audit Discipline**: Because `fact-check surface` masks fenced code blocks during deterministic Arabic-number pre-scan, figures written exclusively inside a ```` ```mermaid ```` block do not emit `Orphan Number` entries automatically. `planners-bypage`'s verification reference and `SKILL.md` therefore instruct authors to state key quantitative claims in prose/tables and explicitly direct the `Independent Audit Context` to read and verify inline ```` ```mermaid ```` labels and numbers during paragraph-by-paragraph auditing.
- **`Planners-note` (v2.0 Collaboration Ergonomics & ESM Seam)**:
  1. Update `planners-bypage`'s collaboration playbook to v2.0 ergonomics: atomic local `wait` wake-and-claim (eliminating redundant local `tasks --take`), concise canonical `suggest`, active-only `tasks`, live lazy Mermaid preview with zero `--mermaid` or reload rituals, and zero `validate-assets`.
  2. Migrate `planners-bypage`'s integration eval off deep internal `Planners-note` module imports onto `Planners-note`'s thin public ESM API seam, removing the obsolete `validate-assets` assertion.
- **`planners-proposal` (Storyline Handoff Alignment)**:
  1. Update any handoff instructions in `planners-proposal` pointing to the retired `import-storyline-doc` script so downstream handoff instructs agents to read `storyline.md` + `project-memory.md` directly.
- **Library Maintenance (`_maintenance`)**:
  1. Update cross-box E2E tests (`test_data_boxes_e2e`) to invoke `planners-fact-check` `ledger extract` instead of retired `prepare-audit-sources` and remove `by-page.assets.json` (`doc-assets/1`) fixtures.
  2. Explicitly refresh the library test-count baseline after retiring obsolete diagram, importer, `prepare-audit-sources`, and `markdown-outline` suites.
- **Docs, Playbook & Evals Sync (`writing-for-agents` Discipline)**:
  - Rewrite `SKILL.md` (40–60 lines, concise progressive disclosure, positive wording, sharp trigger pointers), update `contracts/by-page.md` (pure Markdown 5-invariant contract, syntactic Callout vs `Trailing Sources` rule, inline Mermaid, manifestless images), prune/update `references/` (delete `diagram-lifecycle`, update `architecture`, `content-handoff`, `source-reading`, `verification`), refresh `templates/by-page.md`, `README.md`, `agents/openai.yaml`, and `evals/evals.json`.

---

## Testing Decisions

We test **observable external behavior at high-level public seams**—never private helper internals. No new test seams are required; all v2.0 behaviors are verified through three existing seams:

1. **Thin `check` CLI Gate & Skill Hygiene Seam** (prior art: existing `check` unit suite and `structure` eval suite):
   - *All 5 Machine-Handoff Invariants*: Verify valid template and sample fixtures pass (exit `0`) with exact counts; verify frontmatter errors (`front_matter_missing`, `front_matter_unclosed`, `contract_version`, `doc_kind` rejecting `storyline`, `project_required`, duplicate keys); verify unclosed backtick/tilde code fences fail (`code_unclosed`) while headings/quotes/images/anchors inside closed fences are ignored; verify hierarchy errors (`page_without_chapter`, `document_without_pages`, `page_content_before_section`, `page_section_missing`, `page_section_level` on `#### 正文`, `page_section_unknown` on `### Sources` / typos, `page_section_duplicate`, `page_section_order`, `page_body_empty` including a body followed only by trailing `>` sources); verify **explicit rejection** (`private_anchor_leaked`) of `<!-- b:... -->` anchors outside fences/inline code (and no false positive inside code fences or inline code spans); verify relative image checks (`image_not_relative` for URLs/absolute paths, `image_outside_doc_dir` for `../` and symlink escapes, `image_missing`, `image_not_file`, `image_empty` for 0-byte files).
   - *Syntactic `Trailing Sources` & Lifted Bans*: Verify trailing non-Callout `>` blockquotes count as `Trailing Sources` regardless of wording (no 35-keyword heuristic); verify trailing `> [!NOTE]` / multi-line Callouts stay in their section and do NOT count as `Trailing Sources`; verify a Callout followed by a blank line and trailing `>` source keeps the Callout in `### 制作` and extracts only the trailing source; verify `0`-source pages (cover/transition/opinion), nested lists, horizontal rules `---`, chapter intros, `####` sub-headings inside `### 正文`, and inline ```` ```mermaid ```` fences all pass cleanly.
   - *Retired Surface & Hygiene*: Verify retired flags (`--assets`, `--manifest`, `--source-index`, `--final`, `--check-render`) exit `2`; verify retired scripts/schemas/templates/docs are deleted; verify zero `spawnSync`, zero `Planners-note` coupling in `check`, and zero forbidden glossary terms across active docs, ADRs, and scripts.
2. **Cross-Skill Pure-Markdown Editor & Fact-Audit Seam** (prior art: existing `bypage-doc` and `fact-audit` eval suites):
   - *`Planners-note` v2.0 Integration*: Through `Planners-note`'s thin public ESM API seam + CLI, verify pure-Markdown loading (including inline ```` ```mermaid ```` blocks and relative images with zero `by-page.assets.json`), zero disk anchor writes, note submission, atomic local `wait` / `tasks`, concise `suggest` push & accept writeback, same-directory `storyline.md` + `by-page.md` coexistence, and post-sync `check` pass.
   - *`planners-fact-check` v4.0 Integration*: Verify `source-index/4.0.0`, `ledger extract`, `surface` (`fact-surface/2.0.0`), `audit init`, `audit`, and `gate` (`fact-audit/2.0.0` `findings[]` + `orphan_notes[]`), raw-byte SHA-256 tamper detection, `accepted_with_caveat` human approval, and `verified_analysis` end-to-end inheritance.
3. **Downstream `planners-board` Intake Parity & Library Gate Seam** (prior art: `planners-board` intake/guard tests, cross-box E2E suite, and `validate_library`):
   - Verify `planners-board` `init` and `sync-upstream` ingest manifestless `by-page.md` (with `fact-audit/2.0.0` and relative images, zero `by-page.assets.json`), extract identical `Trailing Sources` vs Callout splits as `planners-bypage`, parse fenced ```` ```mermaid ```` blocks inside `### 正文` without corrupting sections or tripping `Text Guard` `baseline_copy_missing`, and reject path-escaping or empty images.
   - Verify cross-box E2E passes without `prepare-audit-sources` or `doc-assets/1`, `validate_library` passes with zero hard errors, and the library test-count baseline is explicitly refreshed.

---

## Out of Scope

- Adding any alternative CLI diagram compiler (`pele`, `mmdc`, Playwright/Chromium SVG baking, or sidecar diagram manifest) back into `planners-bypage`.
- Enforcing slide copywriting density, sentence length, bullet count, list nesting depth, or mandatory citations on non-factual slides inside deterministic parser scripts (owned by `slide-copy` and `planners-fact-check`).
- Retaining backward-compatibility shims or migration scripts for `doc-assets/1`, `diagram-manifest/1.0.0`, `import-storyline-doc`, `prepare-audit-sources`, or legacy `<!-- b:... -->` disk anchors.
- Changing `planners-doc/2` frontmatter field names (`contract`, `doc`, `project`), modifying `planners-proposal`'s independent Storyline validator, or changing `planners-fact-check`'s core fenced-code-block masking policy (documented explicitly as a semantic-audit responsibility; optional Mermaid-aware pre-scan may be evaluated independently later).
- Running local runtime skill sync or pushing to public GitHub repositories (deferred until full cross-skill implementation and verification pass and the user explicitly approves publishing).

---

## Further Notes

- **Coordinated Rollout Order**: Because `planners-bypage` v2.0 interlocks directly with `planners-fact-check` v4.0, `Planners-note` v2.0, and `planners-board` v2.0, implement in lockstep:
  1. Complete `planners-fact-check` v4.0 (`source-index/4.0.0`, `ledger extract`, `audit init`, `fact-audit/2.0.0`) and `Planners-note` v2.0 (thin public ESM seam, lazy Mermaid, atomic `wait`, concise `suggest`, `validate-assets` eviction).
  2. Implement `planners-bypage` v2.0 (replace `check` with thin ~120–150 L structural gate; delete `diagram-*`, `doc-assets`, `markdown-outline`, `bypage-rules`, `import-storyline-doc`, `prepare-audit-sources`, `copy-style-profile`; trim `planners-review-core`; rewrite `SKILL.md`, `contracts/by-page.md`, `references/`, `README.md`, templates, fixtures, and evals/tests).
  3. Coordinate `planners-board` v2.0 intake & `Text Guard` alignment (remove `required=True` `doc-assets/1` gate; align Callout-excluding `_split_trailing_sources`; make `parse_bypage_doc` fence-aware; strip fenced code blocks in `Text Guard` `manuscript_text`; sync `planners-board` docs/ADRs/spec/tests).
  4. Sync `planners-proposal` handoff docs (drop `import-storyline-doc` reference) and `_maintenance/test_data_boxes_e2e.mjs` (drop `prepare-audit-sources` & `doc-assets/1`).
  5. Run full cross-skill suites + `validate_library`, then explicitly refresh the library test-count baseline via its sanctioned update flow.
- **Key Cross-Skill Edge Cases Captured During Specifying**:
  - **`planners-fact-check` `surface` Masks Fenced Code Blocks**: `surface` skips all fenced code blocks (including ```` ```mermaid ````) when enumerating Arabic numbers. Consequently, any numeric figure placed *only* inside a ```` ```mermaid ```` block will not appear in `surface.json`'s `unmatched_in_sources[]`. `planners-bypage` closes this seam by instructing authors to carry key quantitative figures in prose/tables and explicitly instructing the `Independent Audit Context` to read and audit inline Mermaid source blocks during paragraph-by-paragraph verification.
  - **`planners-board` `parse_bypage_doc` & `Text Guard` vs Inline Mermaid Fences**: Currently `planners-board`'s `parse_bypage_doc` scans `#`/`##`/`###` without fence tracking, and `Text Guard`'s `manuscript_text` only masks fences while stripping images—leaving raw Mermaid syntax tokens inside confirmed baseline clauses, which would trigger false `baseline_copy_missing` hard errors on slides containing inline ```` ```mermaid ```` inside `### 正文`. Making `parse_bypage_doc` fence-aware and stripping fenced code blocks in `manuscript_text` closes both defects cleanly.
  - **`planners-board` `_split_trailing_sources` vs Callout Exclusion & Shared Helpers**: `planners-board`'s current `_split_trailing_sources` walks backward over all `>` lines without excluding `> [!TYPE]` Callouts and without fence awareness; updating it to the identical block-level Callout-exclusion rule guarantees 100% parity with `planners-bypage` `check`. Also, when deleting `planners-board`'s `doc-assets/1` manifest validator, keep its pure Markdown masking and relative/symlink containment helpers (`mask_markdown_non_prose`, `resolve_inside`, `real_path_inside`) because Markdown image normalization and `Text Guard` still depend on them.
  - **Earlier v2.0 Spec Notes in Sibling Repos**: `planners-board` (`ADR-0009`/`ADR-0010`/v2.0 spec) and `Planners-note` (v2.0 spec) were drafted prior to `planners-bypage`'s decision to retire `doc-assets/1` completely and still reference standalone `doc-assets/1` validation in `planners-board` / `planners-bypage`; reconcile those cross-references during coordinated implementation.
  - **Existing Test Reference to Deleted `ADR-0002`**: `planners-bypage`'s current forbidden-term test in `check.test.mjs` hardcodes the retired `0002-deterministic-content-stage-diagram-rendering-and-source-binding.md` filename and will be refreshed alongside the rest of `check.test.mjs` when implementation begins.
- **Test-Count Baseline & Publishing Discipline**: Retiring the diagram rendering/validation suite, Storyline importer suite, `prepare-audit-sources` suite, and `markdown-outline` suite legitimately reduces `planners-bypage`'s test file and case counts; refresh the library test-count baseline via its sanctioned update flow only after the full cross-skill suite passes, and keep all edits inside the source library until the user approves runtime sync or public repository push.
