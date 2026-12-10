---
name: planners-bypage
description: 将已确认提案主线或多源资料展开为 PPT 逐页正文（by-page.md），或承接审阅批注与 planners-board 文案返修：补全核查底稿、通过独立事实核查与 Planners-note 审阅后交接画布制作。
---

# Planners Bypage

> 来源：阿祖不看 TVC · [demyth.info](https://demyth.info) · `Lawyif@163.com`。保留 Skill 的来源识别；最终客户交付物的署名按项目约定处理。

## 目标与判据（OKR）

- **目标（Objective）**：消化已确认提案主线或原始多源资料，编写高信息密度、适合排版的 PPT 逐页正文 `<Project>/.planners/by-page.md`，补全核查底稿（`audit_companion`），经独立事实核查与 Planners-note 多轮审阅定稿后直接交接 `planners-board`。
- **可观察判据（Key Results）**：
  - `<Project>/.planners/by-page.md`：符合 [By-page 契约](contracts/by-page.md)（`#` 章节、`##` 页、必填 `### 正文`、可选 `### 口播`/`### 制作` 及页末 `>` 出处），正文保持纯观众可见表达（核查结论仅留 `.planners/fact-audit.json` 与对话摘要）。
  - `<Project>/.planners/source-index.json`：来源台账（Source Index，`source-index/3.0.0`）登记全部来源、血统式三值来源等级（`source` / `verified_derived` / `unverified_summary`）、已读/未读盲区与分析箱可继承的分析结果（`verified_analysis`），重点二进制文档已抽取核查底稿（`audit_companion`）并完成校验盖章。
  - `<Project>/.planners/fact-audit.json`：由独立上下文 `planners-fact-check` 产出并绑定当前 `by-page.md` 原始字节 SHA-256；最终放行前零未解事实错误。
  - **交付边界**：本阶段聚焦逐页文案、配图资产与事实可审计性；版式排布、SVG 画布制作与 PPTX 导出由 `planners-board` 承接。

## 工具（Tools）

`<B>` 为本 Skill 根目录，`<F>` 为 `planners-fact-check` 根目录，`<W>` 为 `planners-note` 根目录，`<M>` 为 `planners-methods` 根目录，`<D>` 为 `<Project>/.planners/by-page.md`。完整参数以各脚本 `--help` 为准。

| 工具 | 用途与输入 | 调用时机（Seam） | 结果消费 |
|---|---|---|---|
| `node "<B>/scripts/import-storyline-doc.mjs"` | 校验 `storyline.md` 并 1:1 转为 `by-page.md` 骨架 | 承接 `planners-proposal` 且尚无 `by-page.md` 时 | 核对 `mapping` 与 `warnings`，沿用同一 `<Project>/.planners/` 展开全文 |
| `node "<B>/scripts/prepare-audit-sources.mjs"` | 校验来源元数据、并行抽取 PDF/Office 核查底稿（`audit_companion`）并盖章 `source-index.json` | 接手或建账后、独立事实核查前 | 确认退出码 `0` 并按 `needs_blind_spots` 补全盲区后再复验台账 |
| `node "<B>/scripts/render-diagrams.mjs"` | 校验清单与 `source_id` 后以 Mermaid 源确定性渲染 SVG 并同步 `by-page.assets.json` | 需要机制流或结构示意图时 | 目检产出 SVG 后更新 `visual_check: passed`，在正文引用相对路径 |
| `node "<B>/scripts/check.mjs" "<D>"` | 单进程校验文档结构、三级小节、页末出处、`doc-assets/1` 清单及示意图一致性（含 `--final --check-render`） | 起草/改写 `by-page.md` 后、打开编辑器前、核查及交接前 | 消费 JSON `valid` / `errors` / `warnings`（退出码 `0` 方可继续） |
| `node "<F>/scripts/fact-check.mjs"`（`ledger` / `surface` / `audit` / `gate`） | 维护来源台账（含 `ledger import-analysis` 挂载 `verified_analysis`）、生成预扫结果、校验核查报告与交付门禁（规程见 `planners-fact-check`） | 建账、导入分析箱成果、独立核查与终审放行时 | 首轮发现真错误以 `audit == 0` 交回作者返修；终审须 `audit == 0` 且 `gate == 0` 放行 |
| `node "<W>/scripts/planners-note.mjs"`（`open` / `wait` / `surface` / `tasks` / `suggest`） | 在纯净文档上实时审阅、承接统一`批注`（划词 / `⌘K`）与 `flag_verify` 任务并推送行内建议（用法见 `planners-note`） | `check.mjs` 与独立事实核查通过后 | `tasks --take` 领任务 → `suggest` 推建议（不直接覆写磁盘）→ `tasks --complete` 结项 |
| `node "<M>/scripts/methods.mjs"`（可选增强，不设门禁） | 优先 `list` 扫目录挑读 `expression` 与方法页，按需 `query` 查词；未安装或未绑定时自动跳过 | 展开逐页正文与复杂图表骨架前 | 挑读相关页复用结构规律与避坑红线 |
| 协作 Skill（按需调用） | `slide-copy`（页面结构与文案规范）、`planners-fact-check`（独立事实核查） | 撰写文案或核查事实与口径时 | 遵循各自契约，核查代理复用规则见 `planners-fact-check` |

模块职责边界见 [职责与接口](references/architecture.md)。

## 执行路线（Playbook）

### 中途重入

开始前先检查 `<Project>/.planners/` 已有产物，按 [交接与返修](references/content-handoff.md) 直接定位步骤续接并沿用已有确认结论：
- 承接 `planners-proposal` 且已有 `.planners/storyline.md`、尚无 `.planners/by-page.md` → 沿用同一工作目录，从步骤 1 导入骨架并补全核查底稿起步；
- 从 `planners-board` 或原始资料直接进入、尚无 `source-index.json` → 在原项目建立 `<Project>/.planners/`，从步骤 1 建账与补全核查底稿起步；
- 已有 `by-page.md` 草稿需展开正文或补图 → 运行 `check.mjs` 定位缺口，从步骤 2 或步骤 3 续接；
- 收到审阅批注或 `planners-board` 返修请求 → 回到同一 `.planners/by-page.md` 从步骤 4 续接，改稿后重跑步骤 3 复核。

### 主线步骤

1. **接手建账、导入骨架与补全核查底稿**
   - 按 [交接与返修](references/content-handoff.md) 与 [来源阅读与盲区登记](references/source-reading.md) 建好工作区：承接上游时运行 `import-storyline-doc.mjs` 生成 `.planners/by-page.md` 骨架；直接来料或承接分析箱时通过 `fact-check.mjs ledger` 建账或用 `ledger import-analysis` 挂载 `verified_analysis`。随后运行 `prepare-audit-sources.mjs` 抽取重点 PDF/Office 核查底稿（`audit_companion`）；若回执报出 `needs_blind_spots` 或后续补读了未读盲区，补齐盲区条目后**必须重跑 `node "<F>/scripts/fact-check.mjs" ledger validate "<Project>/.planners/source-index.json" --strict-files --stamp`**。
   - **完成判据**：`by-page.md` 骨架（或项目目录）就绪，所有 `needs_blind_spots` 与补读更新均已落账，且最新 `fact-check.mjs ledger validate --strict-files --stamp` 退出码为 `0`。
2. **展开适合排版的 PPT 逐页正文与配图**
   - **先查页面表达目录（强提醒，不设门禁）**：展开逐页正文和复杂图表骨架前，运行 `<M>` 目录检索（`planners-methods/scripts/methods.mjs list --applies-to bypage --optional --text`），按需读相关 `expression` 与方法页复用结构规律与避坑红线（未安装或未绑定时自动跳过；方法页不替代一手事实）。
   - 运用 `slide-copy` 展开每页内容，参照 [By-page 模板](templates/by-page.md)（及可选项目文案风格档案 [copy-style-profile.md](templates/copy-style-profile.md)）写清口径、单位、时间与限定。需要配图或示意图时必读 [图片与示意图生命周期](references/diagram-lifecycle.md) 与 [diagram-manifest.schema.json](contracts/diagram-manifest.schema.json)，用 `render-diagrams.mjs` 渲染 SVG 并实际目检后标记 `visual_check: passed`，随后运行 `check.mjs`（含示意图时加 `--manifest "<Project>/.planners/diagram-manifest.json" --assets "<Project>/.planners/by-page.assets.json" --final --check-render`）。
   - **完成判据**：`check.mjs` 返回 `valid: true`（退出码 `0`；若含示意图则 `--final --check-render` 通过且全部 `visual_check: passed`），每页具备完整 `### 正文`、同步图资产及页末 `>` 出处。
3. **独立事实核查与交付门禁**
   - 按 [事实核查接缝](references/verification.md) 调用独立上下文的 `planners-fact-check`（不带作者推理）对照 `source-index.json` 核查 `.planners/by-page.md`，产出 `.planners/fact-audit.json` 并向用户汇报核查结论。遵循 `planners-fact-check` 分支 B 双终态：
     - **检出真实错误（`confirmed` / `no_source`）**：独立核查员如实产出通过 `fact-check.mjs audit`（退出码 `0`）的核查报告并交回作者修稿，不施压放行 `gate`；作者改稿后重跑 `check.mjs` 并由同一核查上下文基于最新 `surface` 复核；
     - **复核清零放行**：全部错误已修清（或由人工确认边界标记 `accepted_with_caveat`）后，运行 `fact-check.mjs audit` 与 `fact-check.mjs gate`。
   - **完成判据**：最新 `by-page.md` 对应的 `fact-check.mjs audit` 与 `node "<F>/scripts/fact-check.mjs" gate "<Project>/.planners/fact-audit.json"` 均返回退出码 `0`。
4. **交付 `Planners-note` 实时审阅与返修**
   - 校验与事实核查通过后，按 `planners-note` 规程打开编辑器（DSH 侧栏用 `surface` + `review_open`；本地后台运行 `open --session <id> --open` 并用同一 `--session <id>` 后台挂载 `wait`，每轮完结后重挂 `wait`）。收到统一`批注`（`notes`）或 `flag_verify` 任务时经 `tasks --take` 领取并调用 `suggest` 推送 `replace` / `flag` 行内建议，完成后 `tasks --complete`；正文或来源变动后按 [交接与返修](references/content-handoff.md) 重跑步骤 3 复核并复验 `check.mjs`。
   - **完成判据**：最新稿件通过 `check.mjs` 与 `fact-check.mjs gate`，`tasks` 无 `pending` / `claimed` 任务，且用户明确确认可交付下游（自动保存仅保存编辑态，不代表授权交接）。
5. **直接交接 `planners-board`**
   - 用户确认 `.planners/by-page.md` 定稿后，按 [交接与返修](references/content-handoff.md) 将 `<Project>/.planners/` 内的 `by-page.md`、`by-page.assets.json`、`assets/`、`fact-audit.json` 与 `source-index.json` 原样交给 `planners-board`。
   - **完成判据**：交付包文件齐备、图资产与文档原始字节指纹一致，最新 `check.mjs`（含示意图时带 `--final --check-render`）与 `fact-check.mjs gate` 均以退出码 `0` 通过。
