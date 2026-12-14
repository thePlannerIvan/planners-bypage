# 覆盖表：`2026-12-14-v2-0-thin-structural-gate-and-pure-markdown-handoff.md`

规格的每一节都要有负责它的票。改动规格时同步更新本表；`_maintenance/check-spec-coverage.mjs` 会拿它与规格正文对账，缺一节即报错退出。

| 规格节 | 负责的票 |
|---|---|
| A. Retiring Content-Stage Mermaid→SVG Compilation (`diagram-manifest` / `pele`) | #01, #02, #04 |
| B. Syntactic `Trailing Sources` Alignment & Deleting the 35-Keyword Heuristic | #01, #03, #04 |
| C. Retiring `import-storyline-doc` Scaffolding | #02, #04, #05 |
| D. Thin Structural Handoff `Gate` (~120–150 L) & Returning Craft to `slide-copy` | #01, #02, #04 |
| E. Retiring `by-page.assets.json` (`doc-assets/1`) Completely | #01, #02, #03, #05, #06 |
| F. Relocating `audit_companion` Extraction & Purging Dead Assets | #02, #04, #05, #06 |
| G. Cross-Skill Coordination, Editor Ergonomics & Library Hygiene | #03, #04, #05, #06 |
| A. Retiring Content-Stage Mermaid→SVG Compilation (`diagram-manifest` & `pele`) | #01, #02, #04 |
| B. Unambiguous Syntactic `Trailing Sources` Rule (Shared by `planners-bypage` and `planners-board`) | #01, #03, #04 |
| D. Thin Structural Handoff `Gate` (`check`, ~120–150 L) | #01, #02, #04 |
| G. Cross-Skill Coordination Boundaries & Playbook Sync | #03, #04, #05, #06 |

## 不在实现范围

模板自带章节（Problem Statement / Solution / User Stories / Implementation Decisions / Testing Decisions / Out of Scope / Further Notes）由验收标准与整体规格边界承接，不单独挂票。
