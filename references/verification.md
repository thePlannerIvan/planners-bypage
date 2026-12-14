# 事实核查接缝

`planners-bypage` 不重复实现事实核查引擎；预扫、独立核查规则、报告校验与交付门禁全部由 `planners-fact-check` 拥有（具体子命令、参数与报告契约版本以 `planners-fact-check` 自身说明为准）。前置来源建账、`verified_analysis` 继承与 `audit_companion` 抽取见 [来源阅读与盲区登记](source-reading.md)。

## 独立核查与双终态收口

1. **隔离派单（`独立核查上下文`）**：
   - 仅向 `planners-fact-check` 的`独立核查上下文`移交 `.planners/by-page.md`、已校验盖章的 `.planners/source-index.json` 与 `.planners/fact-audit.json` 输出路径，隔离作者推理与预期结论；改稿续检时的核查代理复用规则遵循 `planners-fact-check`。
2. **预扫、整段语义回源与行内 Mermaid 核查纪律**：
   - 核查员通过 `planners-fact-check` 对最新 `by-page.md` 执行确定性数字预扫，交待全部孤儿数字，并对每一段含事实主张的正文逐句回读原文，落盘以原始字节 SHA-256 绑定当前 `by-page.md` 的 `.planners/fact-audit.json`。
   - **行内 ```` ```mermaid ```` 核查纪律（跨 Skill 关键接缝）**：确定性数字预扫默认跳过所有围栏代码块，仅写在 ```` ```mermaid ```` 块中的数字不会自动触发孤儿数字条目。因此双方须同时守住两端纪律：
     - **作者端**：所有关键定量主张、比例、金额、年份与核心口径必须落在页面`正文`段落或 Markdown `表格`中，避免只写在 Mermaid 草图里；
     - **核查端**：明确指示`独立核查上下文`在逐段回源阅读时，主动核读每一处行内 ```` ```mermaid ```` 源码中的节点标签、关系方向、数字与限定口径，将其纳入事实核查发现。
3. **双终态验收**：
   - **终态 1（首轮或返修轮检出真实事实错误）**：独立核查员如实落盘 `fact-audit.json` 与修改指引，通过 `planners-fact-check` 报告校验后交回作者修稿（绝不施压核查员降级掩盖错误）。作者改稿后先跑 `scripts/check.mjs` 复验结构与相对图片，再由原`独立核查上下文`基于最新稿件复核。
   - **终态 2（复核清零，终审放行）**：全部真实错误修清（或由人工明确裁定受限口径为 `accepted_with_caveat` 并写明边界理由）后，通过 `planners-fact-check` 的报告校验与交付门禁（两者均返回退出码 `0`），方可进入审阅确认或交接下游。

## 正文与交付约束

- `by-page.md` 正文始终保持纯观众可见表达；核查结论与待改项只留在 `.planners/fact-audit.json` 与对用户的对话摘要中，不在正文插入核查角标。
- 交付给 `planners-board` 时，只使用绑定最新磁盘 `by-page.md` 字节指纹且已通过 `planners-fact-check` 交付门禁的 `fact-audit.json`。
