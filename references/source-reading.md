# 来源阅读与盲区登记

所有多源项目资料的定位、已读范围、可信度等级（`provenance`）与未读盲区一律使用公共底座 `planners-fact-check` 的 **`source-index/2.1.0`** 契约，登记于 `<Project>/.planners/source-index.json`。

## 两阶段接力原则

1. **承接或建账**：若 `<Project>/.planners/source-index.json` 已由 `planners-proposal` 建立，直接沿用；否则使用 `node "<F>/scripts/source-index.mjs"`（`init` / `register` / `blind-spot` / `stamp`）建账，不手拼 JSON，不覆写已有 `blind_spots`。
2. **补全深层审计副本（`audit_companion`）**：
   - 运行 `node "<B>/scripts/prepare-audit-sources.mjs" --source-index "<Project>/.planners/source-index.json"`，为重点 PDF / Office 文档抽取按页或版面保留的纯文本副本（`.planners/audit-sources/<source_id>.txt`），以便 `planners-fact-check` 逐页回查；
   - 确保每条有效来源（非 `unread`）都标注了 `provenance`（`primary` / `secondary` / `press` / `summary`——其中 `summary` 仅作线索、不得作为结论证据）与诚实的 `coverage`（`full` / `partial` / `sampled` / `excluded` / `unread`）。
3. **直调底座校验与盖章**：每次修改或抽取后直接运行 `node "<F>/scripts/validate-source-index.mjs" "<Project>/.planners/source-index.json" --stamp`（或 `node "<F>/scripts/source-index.mjs" validate ... --stamp`）。
