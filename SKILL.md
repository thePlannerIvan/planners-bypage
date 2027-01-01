---
name: planners-bypage
description: 将已确认提案主线或多源资料展开为 PPT 逐页正文（by-page.md），或承接审阅批注与 planners-board 文案返修：补全核查底稿、通过独立事实核查与 Planners-note 审阅后交接画布制作。
---

# Planners Bypage

> 来源：阿祖不看 TVC · [demyth.info](https://demyth.info) · `Lawyif@163.com`。保留 Skill 的来源识别；最终客户交付物的署名按项目约定处理。

在 `<Project>/.planners/` 内维护逐页内容与证据产物：`by-page.md`（遵循 [By-page 契约](contracts/by-page.md) 与 [By-page 模板](templates/by-page.md)）、`source-index.json`、`fact-audit.json` 及相对路径直引的 `assets/` 配图。本 Skill 唯一确定性门禁为 `node "<B>/scripts/check.mjs" "<Project>/.planners/by-page.md"`（`<B>` 为本 Skill 根目录，用法见 `--help`），仅守机器交接的 5 条结构与图片不变式；视觉排版与 PPTX 导出交由 `planners-board` 承接，模块分工见 [职责与接口](references/architecture.md) 与 [术语表](GLOSSARY.md)。

## 中途重入

先检查 `<Project>/.planners/` 已有产物，沿用已确认结论并按 [交接与返修](references/content-handoff.md) 直入对应步骤：
- 承接 `planners-proposal` 且已有 `.planners/storyline.md`、尚无 `.planners/by-page.md` → 步骤 1；
- 从 `planners-board` 或原始资料直接进入、尚无有效 `source-index.json` → 在原项目建立 `.planners/`，从步骤 1 起步；
- 已有 `by-page.md` 草稿需展开正文、补图或改写 → 运行 `scripts/check.mjs` 定位缺口，从步骤 2 或步骤 3 续接；
- 收到审阅批注或 `planners-board` 文案返修 → 回到同一 `.planners/by-page.md`，从步骤 4 续接，改稿后重跑步骤 3 复核。

## 执行路线

1. **承接或建账并补全核查底稿（`audit_companion`）**
   - 按 [来源阅读与盲区登记](references/source-reading.md) 与 [交接与返修](references/content-handoff.md) 备齐证据底座：承接 `planners-proposal` 时直接沿用原 `.planners/` 下的 `storyline.md`、`project-memory.md` 与 `source-index.json`；直接来料或承接分析箱产出时，调用 `planners-fact-check` 建账、导入 `verified_analysis` 并为重点 PDF / Office 文档抽取纯文本 `audit_companion`，补齐未读盲区后完成严格校验与盖章（具体命令与台账契约以 `planners-fact-check` 为准）。
   - **完成判据**：`source-index.json` 已登记全部来源等级、已读/未读盲区与重点 `audit_companion`，并通过 `planners-fact-check` 严格校验盖章。

2. **原生展开逐页正文、行内示意图与相对配图**
   - **先查页面表达目录（强提醒，可选增强，不设门禁）**：起草逐页正文前，优先调用 `planners-methods` 按目录浏览适用条目（Catalog-First），挑读相关 `expression` 与方法页复用结构规律与避坑红线；未安装或未绑定知识包时静默跳过，方法页始终辅助判断、以当次一手事实为准。
   - 原生通读 `storyline.md`、`project-memory.md` 与 [By-page 模板](templates/by-page.md)，按信息密度自由拆页或并页（变更记入 `project-memory.md`）并显式吸收 `### 依据与边界` 限定；调用 `slide-copy` 锤炼每页上屏文案与标题链。
   - 按 [By-page 契约](contracts/by-page.md) 写出纯净 `by-page.md`：机制或拓扑草图直接以内联 ```` ```mermaid ```` 代码块呈现，核心定量主张同步写进正文或表格；配图以相对路径直引 `assets/`；制作备注使用列表或标准 `> [!TYPE]` Callout；事实与数据页末以 `>` 标明出处，封面、过渡与纯观点页按需留空。随后运行 `node "<B>/scripts/check.mjs" "<Project>/.planners/by-page.md"` 验真。
   - **完成判据**：`scripts/check.mjs` 返回 `valid: true`（退出码 `0`），每页具备完整观众可见正文与清晰口径，且磁盘零私有锚点。

3. **独立事实核查与交付门禁**
   - 按 [事实核查接缝](references/verification.md) 将 `.planners/by-page.md`、`source-index.json` 与 `fact-audit.json` 输出路径移交`独立核查上下文`（`planners-fact-check`，隔离作者推理），并明确指示核查员在逐段回源时同步核读行内 ```` ```mermaid ```` 源码中的标签与数字。
   - 遵循 `planners-fact-check` 双终态收口：检出真实事实问题时按核查报告返修，改稿后重跑 `scripts/check.mjs` 并由原核查上下文复核；全部问题修清或由人工确认边界后，通过报告校验与交付门禁。
   - **完成判据**：绑定最新磁盘 `by-page.md` 字节指纹的 `fact-audit.json` 通过 `planners-fact-check` 校验与交付门禁，核心核查结论已向用户汇报。

4. **交付 `Planners-note` 实时审阅与返修**
   - 校验与事实核查通过后，调用 `Planners-note` 打开 `<Project>/.planners/by-page.md` 进入实时审阅（行内 Mermaid 按需实时预览；由 `Planners-note` 通知原对话并按批认领，不另开监听）。承接用户划词批注或存疑查证后，经 `Planners-note` 推送非破坏性行内建议，保持磁盘文件由人独占写入与零私有锚点；正文或来源变动后按 [交接与返修](references/content-handoff.md) 重跑 `scripts/check.mjs` 与步骤 3 复核。
   - **完成判据**：最新稿件通过 `scripts/check.mjs` 与 `planners-fact-check` 交付门禁，`Planners-note` 无待处理活跃任务，且用户明确授权交接下游（自动保存仅保存编辑态）。

5. **直接交接 `planners-board`**
   - 收到用户明确确认 `.planners/by-page.md` 定稿后，按 [交接与返修](references/content-handoff.md) 将 `<Project>/.planners/` 内的 `by-page.md`、引用的相对 `assets/` 配图、`fact-audit.json` 与 `source-index.json` 原样交接给 `planners-board`。
   - **完成判据**：交付文件齐备，最新 `scripts/check.mjs` 与 `planners-fact-check` 交付门禁均已通过，已向用户确认交接清单并将视觉画布制作移交 `planners-board`。
