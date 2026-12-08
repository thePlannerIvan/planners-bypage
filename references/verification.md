# 事实核查接缝

Bypage 不自建或重复实现核查逻辑；核查规则与独立核查员由 `planners-fact-check` 唯一主入口 `planners-fact-check/scripts/fact-check.mjs`（`ledger` / `surface` / `audit` / `gate`）拥有，Bypage 只负责准备核查输入与校验接缝输出。

## 准备与核查链路

1. **后台补全核查底稿与挂载可继承的分析结果**：
   - 承接 `planners-quali-box` 或 `planners-quanti-box` 成果时，先运行：
     ```bash
     node "<F>/scripts/fact-check.mjs" ledger import-analysis "<Project>/.planners/source-index.json" --from-analysis "<analysis-run-dir>" --stamp --strict-files
     ```
     将分析产出以可继承的分析结果（`verified_analysis`）挂载进来源台账，自动继承上游 `provenance` 上限与全部 `blind_spots[]`。
   - 对项目内已读且未生成核查底稿的 PDF / Office 文件运行：
     ```bash
     node "<B>/scripts/prepare-audit-sources.mjs" --source-index "<Project>/.planners/source-index.json"
     ```
     自动抽成纯文本核查底稿（`audit-sources/<source_id>.txt`）并记录 `derived_from_sha256`、`provenance`、`read_scope` 与文本哈希，同时原样保留已有 `verified_analysis` 条目。
2. **调用独立核查**：调用 `planners-fact-check`（不带作者推理的独立子代理上下文，代理复用规则按该 Skill 自身规定执行），先运行：
   ```bash
   node "<F>/scripts/fact-check.mjs" surface "<Project>/.planners/by-page.md" --source-index "<Project>/.planners/source-index.json" --out "<Project>/.planners/surface.json"
   ```
   生成带指纹的预扫结果（`surface.json`）与孤儿数字清单（含中文成数；自动消费 `verified_analysis` 结构化指标避免统计量误报，并排除 `summary` / `unread` / `excluded` 来源），再回读来源原文产出事实核查报告 `<Project>/.planners/fact-audit.json`（唯一有效版本 `fact-audit/1.1.0`）。
3. **交付门禁（Gate）**：
   ```bash
   node "<F>/scripts/fact-check.mjs" gate "<Project>/.planners/fact-audit.json"
   ```
   公共门禁直接验证：
   - 严格校验 `fact-audit/1.1.0` 契约，并连带验证来源台账 `source-index.json` 自身合法（非空、有效 `provenance`、盲区配齐、哈希有效及 `verified_analysis` 完整继承上游盲区与来源等级上限）；
   - `artifact.sha256` 是否与当前 `by-page.md` 的**标准原始字节 SHA-256**一致（以磁盘原始字节计算，任何改动即失效，须续检）；
   - 预扫结果 `surface_sha256`、孤儿数字（含中文成数）逐条交待、`derived` 算式脚本复算、`index_sha256` 与禁止引用 `summary` 作证据；
   - 是否存在未裁决项（`pending`）或交付阻塞项（`confirmed` / `no_source`）；人工确认且说明边界的 `accepted_with_caveat` 一致放行。

## 交付与正文规范

- `by-page.md` 正文保持纯观众可见表达，核查结论统一写在 `.planners/fact-audit.json` 与对用户的汇报摘要中。
- 对外交付给 `planners-board` 时，只使用 `fact-check.mjs gate` 退出码为 `0` 的最新事实核查报告（`fact-audit/1.1.0`）。
