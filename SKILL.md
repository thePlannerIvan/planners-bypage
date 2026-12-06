---
name: planners-bypage
description: 将已确认的 Storyline 或多源资料展开为适合编程 PPT 的完整逐页文案（.planners/by-page.md），补全审计底账并通过独立事实核查与编辑器审阅后交接下游制作。用于承接提案主线展开逐页正文、或从原始资料直接起草并交付可审计逐页稿。
---

# Planners Bypage

> 来源：阿祖不看 TVC · [demyth.info](https://demyth.info) · `Lawyif@163.com`。保留 Skill 的来源识别；最终客户交付物的署名按项目约定处理。

## 目标与判据（OKR）

- **目标（Objective）**：消化已确认的提案主线或原始多源资料，编写高信息密度、结构清晰且适合编程 PPT 的 `<Project>/.planners/by-page.md`，补全文档审计底账，经独立事实核查与 Planners-note 多轮审阅定稿后，直接交接 `planners-board`。
- **可观察判据（Key Results）**：
  - `<Project>/.planners/by-page.md`：按 [By-page 契约](contracts/by-page.md) 组织 `#` 章节、`##` 页、必填 `### 正文`（写清口径、单位、时间与限定；`### 口播` 与 `### 制作` 按需留空或省略）及页末 `>` 出处，运行 `check.mjs` 返回 `valid: true`（退出码 `0`）。正文保持纯观众可见表达与页末出处，核查结论单独写入 `.planners/fact-audit.json` 与对话摘要。
  - `<Project>/.planners/source-index.json`：登记全部来源、`provenance`（`primary` / `secondary` / `press` / `summary`，以一手或二手来源定论）与未读盲区，重点文档已提取 `audit_companion` 底账，通过 `planners-fact-check` 校验与盖章。
  - `<Project>/.planners/fact-audit.json`：由独立上下文的 `planners-fact-check` 核查产出，直调公共门禁 `validate-fact-audit.mjs --gate` 退出码为 `0`（人工确认且写明边界的 `accepted_with_caveat` 一致放行）。
  - **交付边界**：本阶段聚焦逐页文案、配图资产与事实可审计性；版式排布、SVG 画布制作与 PPTX 导出由 `planners-board` 承接。

## 工具（Tools）

`<B>` 为本 Skill 根目录，`<F>` 为 `planners-fact-check` 根目录，`<W>` 为 `planners-note` 根目录，`<D>` 为 `<Project>/.planners/by-page.md`。具体命令行参数统一以各脚本 `--help` 为准。

| 工具 | 用途与输入 | 调用时机（Seam） | 结果消费 |
|---|---|---|---|
| `node "<B>/scripts/import-storyline-doc.mjs"` | 进程内完整校验 `storyline.md` 并 1:1 转为 `by-page.md` 骨架（保留章节、页、主张、支撑、图/表与页末出处） | 承接 `planners-proposal` 且尚无 `by-page.md` 时 | 核对回执 `mapping` 与 `warnings`，沿用同一 `<Project>/.planners/` 展开全文 |
| `node "<B>/scripts/prepare-audit-sources.mjs"` | 校验来源元数据并并行提取 PDF/Office 纯文本底账，批量更新并盖章 `source-index.json` | 接手或建账后、独立事实核查前 | 确认退出码 `0` 与 `needs_blind_spots` 清单，补全对应盲区条目 |
| `node "<B>/scripts/render-diagrams.mjs"` | 全量校验 `source_id` 与清单后以 Mermaid 源确定性渲染 SVG 并同步 `by-page.assets.json` | 需要机制流或结构示意图时 | 目检产出 SVG 后登记 `visual_check`，并在 `by-page.md` 引用相对路径 |
| `node "<B>/scripts/check.mjs" "<D>"` | 单进程统一门禁：校验文档结构、三级小节、页末出处、`doc-assets/1` 清单及可选示意图与源一致性 | 生成或改写 `by-page.md` 后、打开编辑器前、核查及交接前 | 消费 JSON 回执的 `valid` / `errors` / `warnings`（退出码 `0` 方可继续） |
| `planners-fact-check`（`source-index.mjs`、`validate-source-index.mjs`、`validate-fact-audit.mjs --gate`） | 登记校验来源台账、执行独立事实核查并运行交付门禁 | 直接资料建账、补充来源与交付核查门禁时 | 门禁退出码 `0` 方可交付；遇到 `confirmed` / `no_source` 先修稿续检 |
| `planners-note`（`node "<W>/scripts/planners-note.mjs"`：`open` + `wait` / `surface` + `review_open` / `tasks` / `suggest`） | 在纯净 `.md` 上挂入实时审阅、监听 `cmdk` 与批注任务、推送内联建议 | `check.mjs` 与独立事实核查通过后 | 先用 `tasks --take` 读取任务与锚点，用 `suggest` 推送 `replace` / `flag` 建议（不直接覆写原文），完成后 `--complete` |
| 协作 Skill（按需调用） | `slide-copy`（锤炼页面结构与文案）、`planners-fact-check`（独立核查）；可选增强：`planners-method-wiki`（若已安装则检索 `## 页面表达结构`，未安装时直接跳过不阻断） | 构思页面表达、撰写文案或核查事实与口径时 | 按需引用方法与规则，核查代理复用规则遵循 `planners-fact-check` |

细节约定见 [职责与接口](references/architecture.md) · [交接与返修](references/content-handoff.md) · [事实核查接缝](references/verification.md) · [示意图渲染](references/diagram-lifecycle.md) · [图片与资产](references/image-lifecycle.md) · [来源阅读](references/source-reading.md)。

## 执行路线（Playbook）

### 中途重入（Mid-stream resumption）

开始前先检查 `<Project>/.planners/` 已有产物，直接定位对应步骤续接并沿用既有确认结论：
- 承接 `planners-proposal` 且已有 `.planners/storyline.md`、尚无 `.planners/by-page.md` → 沿用同一工作目录，从步骤 1 导入骨架并补底账起步；
- 从 `planners-board` 或原始资料直接进入、尚无 `source-index.json` → 在原项目建立 `<Project>/.planners/`，从步骤 1 建账与补底账起步；
- 已有 `by-page.md` 草稿需展开正文或补图 → 运行 `check.mjs` 定位缺口，从步骤 2 或步骤 3 续接；
- 收到审阅批注或 `planners-board` 返修请求 → 回到同一 `.planners/by-page.md` 从步骤 4 续接，改稿后重跑步骤 3 复核。

### 主线步骤

1. **接手建账、导入骨架与补全底账**
   - 承接上游时运行 `import-storyline-doc.mjs` 生成 `.planners/by-page.md` 骨架；直接来料时通过 `planners-fact-check` 的 `source-index.mjs` 建账。随后运行 `prepare-audit-sources.mjs` 为重点 PDF/Office 资料提取 `audit_companion` 纯文本底账并盖章。
   - **完成判据**：`by-page.md` 骨架（或项目工作目录）就绪，`source-index.json` 校验盖章通过且无未登记盲区。
2. **展开可编程 PPT 逐页正文与配图**
   - 若已安装可选增强 `planners-method-wiki`，可按需检索方法页的 `## 页面表达结构`（未安装时直接跳过、不阻断流程），并运用 `slide-copy` 展开每页内容，参照 [By-page 模板](templates/by-page.md) 与 [风格档案](templates/copy-style-profile.md) 写清口径、单位、时间与限定；需要示意图时用 `render-diagrams.mjs` 渲染 SVG 并同步 `by-page.assets.json`。生成或改稿后立即运行 `check.mjs`。
   - **完成判据**：`check.mjs` 返回 `valid: true`（退出码 `0`），每页具备完整 `### 正文`、合格可选小节、同步图资产及页末 `>` 出处。
3. **独立事实核查与交付门禁**
   - 调用独立上下文的 `planners-fact-check` 核查员（遵循该 Skill 的代理复用规则）对照 `source-index.json` 核查 `.planners/by-page.md`，产出 `.planners/fact-audit.json`，并在对话中向用户说明核查结论。存在已确认错误或无来源项时先修稿复核，再运行 `validate-fact-audit.mjs --gate`。
   - **完成判据**：`planners-fact-check/scripts/validate-fact-audit.mjs --gate` 退出码为 `0`（仅存已由人工确认边界的 `accepted_with_caveat` 时一致放行）。
4. **交付 `Planners-note` 实时审阅与返修**
   - `check.mjs` 与事实核查通过后按宿主环境打开 `planners-note`（DSH 用 `surface` + `review_open`；本地用 `open` + `wait`）。接到 `cmdk`、`notes` 或 `flag_verify` 任务时用 `tasks --take` 读取目标上下文与锚点，调用 `suggest` 推送 `replace` / `flag` 内联建议（保持磁盘 `.md` 纯净，由用户在界面点选采纳后自动保存）并完结任务；修改正文或来源后调用同一核查上下文续检更新 `fact-audit.json` 并复跑 `check.mjs`。
   - **完成判据**：最新稿件通过 `check.mjs` 与 `validate-fact-audit.mjs --gate`，`tasks` 无 `pending` / `claimed` 任务，且用户明确确认可交付下游（自动保存仅保存编辑态，不代表授权交接）。
5. **直接交接 `planners-board`**
   - 用户确认 `.planners/by-page.md` 定稿后，将 `<Project>/.planners/` 内的 `by-page.md`、`by-page.assets.json`、`assets/`、`fact-audit.json` 与 `source-index.json` 直接交给 `planners-board`。
   - **完成判据**：交付包文件齐备、图资产与文档指纹一致，最新 `check.mjs` 与 `validate-fact-audit.mjs --gate` 均以退出码 `0` 通过。
