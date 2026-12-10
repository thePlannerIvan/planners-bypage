# 来源阅读与盲区登记

所有多源项目资料的定位、已读范围（`read_scope`）、未读缺口（`gap_scope`）、来源等级（`provenance`）与可继承的分析结果（`verified_analysis`）一律使用公共底座 `planners-fact-check` 的 **`source-index/3.0.0`** 契约（只读兼容既有 `source-index/2.1.0` 台账并输出弃用提示），登记于来源台账 `<Project>/.planners/source-index.json`。文件级 `source_id` 统一遵循安全字符集 `^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$`（不含冒号、斜杠与 `..`）。

## 两阶段接力原则

1. **承接、建账或挂载分析箱产出**：
   - 若 `<Project>/.planners/source-index.json` 已由 `planners-proposal` 建立，直接沿用；
   - 直接从原始资料起步时，通过 `node "<F>/scripts/fact-check.mjs" ledger`（`init` / `register` / `register-batch` / `blind-spot` / `stamp`）建账，保留已有 `blind_spots`；
   - 承接 `planners-quali-box` 或 `planners-quanti-box` 产出时，运行 `node "<F>/scripts/fact-check.mjs" ledger import-analysis "<Project>/.planners/source-index.json" --from-analysis "<analysis-run-dir>" --stamp --strict-files`，以 `verified_analysis` 挂载可继承的分析结果，按最差兜底自动签发 `verified_derived`（若上游混入 `unverified_summary` 则降级锁定为 `unverified_summary`，绝不混源洗白）并跨多层递归继承全部 `blind_spots[]`。
2. **补全核查底稿（`audit_companion`）**：
   - 运行 `node "<B>/scripts/prepare-audit-sources.mjs" --source-index "<Project>/.planners/source-index.json"`，为重点 PDF / Office 文档抽取按页或版面保留的纯文本核查底稿（`.planners/audit-sources/<source_id>.txt`），同时原样保留 `verified_analysis` 条目，以便 `planners-fact-check` 逐页回查；
   - 确保每条非 `unread`/`excluded` 来源都标注了血统式三值 `provenance`（`source` 原始输入资料 / `verified_derived` 经分析箱门禁核验且仅配对 `verified_analysis` 的加工产物 / `unverified_summary` 无原件支撑的摘要，仅作检索线索、严禁作结论证据）与诚实的 `coverage`（`full` / `partial` / `sampled` / `excluded` / `unread`）；`partial` 与 `sampled` 须分离填写 `coverage.read_scope` 与 `blind_spots[].gap_scope`；`unread` 与 `excluded` 跳过读盘算哈希且须填写 `reason` 与 `impact_if_incomplete`（严禁充当证据或分析上游）。
3. **直调底座复验与盖章**：补全 `needs_blind_spots` 或补读未读盲区后，必须重跑 `node "<F>/scripts/fact-check.mjs" ledger validate "<Project>/.planners/source-index.json" --strict-files --stamp` 确认退出码 `0`。
