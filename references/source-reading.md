# 来源阅读与盲区登记

所有多源项目资料的定位、`来源等级（Provenance）`、`已读范围（read_scope）`、`未读缺口（gap_scope）`、`可继承的分析结果（verified_analysis）`与二进制文档`核查底稿（audit_companion）`抽取，统一交由公共证据底座 `planners-fact-check` 维护于 `<Project>/.planners/source-index.json`（具体命令行参数、子命令与台账契约版本以 `planners-fact-check` 自身说明为准）。

## 两阶段证据接力原则

1. **承接、建账或挂载分析箱产出**：
   - 承接 `planners-proposal` 且 `<Project>/.planners/source-index.json` 已存在时，直接沿用原台账并保留既有 `blind_spots`；
   - 直接从原始资料起步时，调用 `planners-fact-check` 建账并登记全部来源；
   - 承接 `planners-quali-box` 或 `planners-quanti-box` 产出时，通过 `planners-fact-check` 挂载 `verified_analysis`：按最差兜底守住血统上限（上游混入 `unverified_summary` 时锁定为 `unverified_summary`，绝不混源洗白）并跨多层递归继承全部 `blind_spots`。
2. **通过 `planners-fact-check` 抽取核查底稿（`audit_companion`）与登记盲区**：
   - 对重点 PDF / Office 二进制材料，直接调用 `planners-fact-check` 的伴生稿抽取能力生成按页或版面保留的纯文本 `audit_companion`（同时原样保留 `verified_analysis` 条目），供后续预扫与`独立核查上下文`精确回源；
   - 确保每条非 `unread` / `excluded` 来源都标注了血统式三值 `provenance`：
     - `source`：原始输入资料；
     - `verified_derived`：经分析箱门禁核验且配对 `verified_analysis` 的加工产物；
     - `unverified_summary`：无原件支撑的二手摘要，仅作检索线索，严禁充当结论证据。
   - 诚实填写 `coverage`（`full` / `partial` / `sampled` / `excluded` / `unread`）：`partial` 与 `sampled` 须分离记录 `read_scope` 与对应 `blind_spots` 中的 `gap_scope`；`unread` 与 `excluded` 须写明原因与影响且不充当证据上游。
3. **严格校验与指纹盖章**：
   - 每次补齐盲区条目、抽取 `audit_companion` 或补读未读范围后，通过 `planners-fact-check` 执行严格文件校验与盖章，确认退出码为 `0` 后再进入独立事实核查。
