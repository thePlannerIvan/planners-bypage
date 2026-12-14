# 交接、独立入口与返修

## 上游入口：原生承接 Storyline vs 直接来料

1. **从 `planners-proposal` 原生交接**：
   - 直接沿用同一 `<Project>/.planners/` 内的 `storyline.md`、`project-memory.md` 与 `source-index.json`。
   - 原生通读 `storyline.md`、`project-memory.md` 与 [`templates/by-page.md`](../templates/by-page.md) 撰写 `by-page.md`，按页面信息密度自由拆页或并页（所有拆页、并页与删页决策写入 `project-memory.md` 留痕，不动上游主线与台账）。
   - 逐条审视上游 `### 依据与边界` 限定：面向观众的口径前提写入 `### 正文`，呈现或素材提醒放入 `### 制作`（列表或标准 `> [!TYPE]` Callout）。
2. **直接从资料进入（不要求 Proposal）**：
   - 当从 `planners-board` 或用户直接带原始资料触发时，在原项目目录（若已存在则**恢复原目录**）建立 `<Project>/.planners/`；
   - 调用 `planners-fact-check` 建立 `source-index.json`、按需导入分析箱 `verified_analysis` 并抽取重点 PDF / Office `audit_companion`，随后直接撰写 `by-page.md`，无需先补 Proposal 交接物。

## 下游交接：无清单直接交付 `planners-board`

用户明确确认定稿后，将 `<Project>/.planners/` 内的四类现行产物原样交给 `planners-board`：

- `by-page.md`：通过 `scripts/check.mjs`（`valid: true`，退出码 `0`）；必填非空 `### 正文`，可选 `### 口播` / `### 制作` 按序留空或省略；流程/拓扑草图以内联 ```` ```mermaid ```` 呈现；制作提示用列表或标准 `> [!TYPE]` Callout；事实页末以 `>` 标明出处、封面/过渡/纯观点页按需留空；正文纯观众可见且磁盘零私有锚点。
- `assets/` 相对配图：与 `by-page.md` 中 `![alt](rel-path)` 一一对应、严格留在文档目录内且为非空常规文件，零旁路图资产清单。
- `fact-audit.json`：绑定当前磁盘 `by-page.md` 原始字节 SHA-256，且通过 `planners-fact-check` 报告校验与交付门禁（零未解错误；带限定接受项须由人工裁定并附边界理由）。
- `source-index.json`：通过 `planners-fact-check` 严格校验与盖章的最新`来源台账（Source Index）`。

`planners-board` 直接消费上述纯净文件，自主解析分章、页序、三段内容、Callout 排除型`页末出处（Trailing Sources）`、相对配图哈希与行内 Mermaid 视觉插槽（入库与同步命令以 `planners-board` 自身说明为准）。

## PPT 返修回到 Bypage

当 `planners-board` 阶段发现文案逻辑、口径或关键数字需修订时：
- **恢复原目录**：回到**同一 Bypage 正式稿**（`<Project>/.planners/by-page.md`）修订，保持单一真源；
- 改写正文或更新来源后，先跑 `scripts/check.mjs` 复验结构与图片边界，再按 [事实核查接缝](verification.md) 调用**同一核查员续检**更新 `fact-audit.json` 并通过交付门禁；
- 经 `Planners-note` 实时审阅或用户明确确认后，重新交给 `planners-board` 同步对应页。
