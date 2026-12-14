# 06: Cross-Box E2E Migration, Test-Count Baseline Refresh, and Full Library Gate Verification

**What to build:** Migrate the library-level cross-box end-to-end suite off retired `prepare-audit-sources` and `doc-assets/1` manifests, refresh the managed test-count guard for `planners-bypage`'s lean v2.0 suites, and verify the entire coordinated skill graph passes every regression suite and the library validation gate cleanly.

**Blocked by:** #03 (Align Planners Board Intake and Text Guard with Manifestless By-Page, Callout-Aware Trailing Sources, and Inline Mermaid), #04 (Rewrite SKILL.md, Pure-Markdown Contract, References, and Pointer-Decoupled Playbook Hygiene), #05 (Migrate Cross-Skill Evals (Editor Coexistence, Fact-Audit v4, Structure) and Standalone CI)

**Status:** done

- [x] Update the library-level cross-box end-to-end test (`test_data_boxes_e2e`) to invoke `planners-fact-check` `ledger extract` (`source-index/4.0.0`) instead of the retired `planners-bypage` companion extractor and remove `by-page.assets.json` (`doc-assets/1`) fixtures from its `by-page.md` → `planners-board` handoff verification.
- [x] Update the managed `planners-bypage` suite configuration in the library test-count guard (removing the retired `evals/diagrams` directory) and run every impacted suite (`planners-bypage`, `planners-board`, `planners-methods`, `data_boxes_e2e`, and `validate_library` unit tests) to 100% pass.
- [x] Explicitly refresh the library test-count baseline via its sanctioned `--update-baseline --run` flow once all coordinated suites are green, confirming `planners-bypage` maintains healthy non-zero file, discovered, and run-passed watermarks.
- [x] Run the full library validation gate (`validate_library` with `--json`) and confirm `ok: true` with `0` hard errors (zero public-hygiene leaks, zero adapter parity drift, zero shared-primitive drift, zero test-count regressions), keeping all edits strictly inside the source skills library without running local runtime sync or pushing to public GitHub remotes.
