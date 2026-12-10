# 事实核查接缝

Bypage 不重复实现核查逻辑；核查规则与独立核查员由 `planners-fact-check` 唯一主入口 `planners-fact-check/scripts/fact-check.mjs`（`ledger` / `surface` / `audit` / `gate`）拥有。前置台账建账、挂载 `verified_analysis` 与抽取核查底稿（`audit_companion`）见 [来源阅读与盲区登记](source-reading.md)。

## 独立核查与双终态收口

1. **隔离派单（独立核查上下文）**：将本 Skill 产出的 `.planners/by-page.md`、已校验盖章的 `.planners/source-index.json` 与 `.planners/fact-audit.json` 输出路径移交独立上下文的 `planners-fact-check`（不传递作者推理或预期答案；改稿续检时的代理复用规则遵循 `planners-fact-check`）。
2. **预扫与整段语义回源**：核查员运行 `fact-check.mjs surface` 生成带指纹的预扫结果（`surface.json`），逐条交待孤儿数字并对每段含事实主张的正文逐句回读原文，产出 `.planners/fact-audit.json`（唯一有效版本 `fact-audit/1.1.0`，以标准原始字节 SHA-256 绑定 `by-page.md`）。
3. **双终态验收**：
   - **终态 1（首轮/返修轮检出 `confirmed` 或 `no_source`）**：独立核查员如实落盘 `fact-audit.json` 与修改指引，运行 `node "<F>/scripts/fact-check.mjs" audit "<Project>/.planners/fact-audit.json"` 确认退出码 `0` 后交回作者修稿（绝不施压核查员为过 `gate` 而降级错误）。作者修稿后重跑 `check.mjs` 并重入核查上下文基于最新 `surface` 复核。
   - **终态 2（复核清零，终审放行）**：全部错误修清（或由人工确认边界标记 `accepted_with_caveat`）后，运行：
     ```bash
     node "<F>/scripts/fact-check.mjs" audit "<Project>/.planners/fact-audit.json"
     node "<F>/scripts/fact-check.mjs" gate "<Project>/.planners/fact-audit.json"
     ```
     两条命令均返回退出码 `0` 方可放行（校验 `fact-audit/1.1.0`、来源台账合法性、标准原始字节 SHA-256、预扫指纹与规范内容哈希、孤儿数字、算式复算、禁止引用 `unverified_summary`/`unread`/`excluded` 与零未解错误）。

## 交付与正文规范

- `by-page.md` 正文保持纯观众可见表达，核查结论统一写在 `.planners/fact-audit.json` 与对用户的汇报摘要中。
- 对外交付给 `planners-board` 时，只使用 `fact-check.mjs gate` 退出码为 `0` 的最新事实核查报告（`fact-audit/1.1.0`）。
