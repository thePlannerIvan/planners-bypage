# By-page 纯净文档契约（v2.0）

项目的逐页正文只有一份`纯净文档`：`<Project>/.planners/by-page.md`。它是磁盘零私有锚点的标准 Markdown 文档（带 `planners-doc/2` 文档头），经 [Planners Note](https://github.com/thePlannerIvan/planners-note) 审阅定稿，经 `planners-fact-check` 完成独立事实核查后，直接移交 `planners-board` 制作视觉画布。

- 起步模板：[`templates/by-page.md`](../templates/by-page.md)
- 完整样例：[`evals/fixtures/labbrand-by-page.md`](../evals/fixtures/labbrand-by-page.md)（4 章 4 页，含表、相对配图与页末出处）
- 薄内核结构门禁：[`scripts/check.mjs`](../scripts/check.mjs)

## 1. 文档头（`planners-doc/2`）

首行以 `---` 起止（容忍 UTF-8 BOM），声明三个固定标量字段（支持标准单/双引号与行尾 `#` 注释）：

```md
---
contract: planners-doc/2
doc: by-page
project: 某新消费品牌立项提案
---

# 一、开场
```

| 字段 | 约束 |
|---|---|
| `contract` | 固定为 `planners-doc/2` |
| `doc` | 固定为 `by-page`（上游 `storyline` 不套用本契约） |
| `project` | 非空项目名，`Planners-note` 与 `planners-board` 以此识别文档 |

未知字段触发非阻断告警 `front_matter_unknown`；正文直接从 `#` 章节起笔，不再重复文档总标题。

## 2. 层级与页内三段（正文 / 口播 / 制作）

| 写法 | 语义 |
|---|---|
| `#` | 章节（允许在首个 `##` 前写章节导语） |
| `##` | 页（交付时的一屏，全文至少包含一页，每页必须归属某个 `#` 章节） |
| `### 正文` | 必填且非空（扣除页末出处后须有实际内容）；观众直接看到的完整上屏文案、数据表、相对图片或行内 Mermaid 示意图 |
| `### 口播` | 可选（可留空或省略）；讲述补充与过渡 |
| `### 制作` | 可选（可留空或省略）；影响理解的图文关系、表达要求或素材说明（版式排版交由 `planners-board`） |
| `####`–`######` | 允许在 `### 正文` 内作非保留标题的子分层（保留名 `正文 / 口播 / 制作` 须保持三级 `###`） |

核心规则：
- 页身份由「所在章节 + 顺序 + 标题」决定，正文不写手工页号；`##` 本身即页边界。
- 页内首个 `###` 之前不得出现游离非空块；已出现的小节严格按 `正文 → 口播 → 制作` 排列，每段最多出现一次；三段之外的 `###` 标题（含 `### Sources`）一律拒收。
- **纯净文档零私有锚点**：磁盘正文始终保持标准 Markdown，门禁**显式拒收**代码围栏与行内代码之外任何泄露的 `<!-- b:... -->` 私有磁盘锚点（`private_anchor_leaked`）。
- **正文保持纯观众可见表达**：事实核查结论写入 `.planners/fact-audit.json` 与对话摘要，正文不加核查角标。
- **写作工艺回归 `slide-copy`**：结构门禁已全面解除对嵌套列表、水平分隔线 `---`、章节导语、正文低级子标题与非事实页无出处的机械禁令；信息密度、可扫读性与上屏表达由 `slide-copy` 守护。

## 3. `页末出处（Trailing Sources）`单行语法规则

`planners-bypage` 与 `planners-board` 共用同一无歧义确定性语法（零关键字启发式正则）：

1. 在单页内（代码围栏之外）以空行划分连续块；每一行均以 `>` 开头的连续块称为引用块。
2. 若引用块的首条非空引用内容（剥离前导空白与一个 `>` 后）匹配 `/^\[![A-Za-z0-9_-]+\]/`（如 `> [!NOTE]`、`> [!TIP]`、`> [!WARNING]`、`> [!IMPORTANT]`、`> [!CAUTION]`），则判定为**标准提示框 Callout**。
3. 从单页最后一个非空块向前扫描：
   - 遇到**非 Callout 的引用块** → 归为`页末出处（Trailing Sources）`并继续跨越空行向前扫描；
   - 一旦遇到**标准 Callout**或任意非引用块（标题、段落、列表、表格、代码围栏、分隔线）→ **立即停止**，此前全部块留在各自小节内。

写作约定：
- `### 制作` 中的制作提示与注意事项统一使用列表、段落或标准 `> [!TYPE]` Callout，使 Callout 稳定留在制作段内，不会滑入页末出处。
- **非事实页免强填出处**：封面页、章节过渡页、目录页与纯框架/纯观点页可留 `0` 条出处；含事实、数据或外部引用的页面须在页末给出可回源的 `>` 引用线索，真实性与完整性由 `planners-fact-check` 独立核查。

## 4. 行内 Mermaid 示意图与直接相对配图

- **行内 Mermaid 草图**：内容阶段不再编译外置 SVG 或维护旁路示意图清单。流程、机制与拓扑示意直接以内联 ```` ```mermaid ```` 围栏块写在 `### 正文`（或 `### 制作`）中：
  - `Planners-note` 在审阅界面按需实时预览；
  - `planners-fact-check` 的独立核查上下文在逐段核读时同步审查行内 Mermaid 源码中的标签与数字（关键定量主张须同时写入正文或表格，避免遗漏预扫）；
  - `planners-board` 据此在目标主题的视觉插槽中重绘最终矢量图。
- **无清单直接相对配图**：本地图片（位图或 SVG）直接以标准 Markdown `![说明](相对路径)`（支持 `<含空格路径>` 与可选标题）引用文档所在目录内（通常为 `assets/`）的真实文件。标准 Markdown 是贯穿 `Planners-note`、`planners-bypage` 与 `planners-board` 的唯一图片真源，零旁路图片清单。

## 5. 从 Storyline 原生展开

承接 `planners-proposal` 时，直接通读同一 `<Project>/.planners/` 下的 `storyline.md`、`project-memory.md` 与 [`templates/by-page.md`](../templates/by-page.md) 原生撰写 `by-page.md`，再经 `scripts/check.mjs` 验真：

- **按密度自由拆页 / 并页**：一页聚焦一个核心判断；拆页保留连贯标题并承接对应来源，并页或删页在 `project-memory.md` 中留痕说明对应关系，不动上游 `storyline.md` 与 `source-index.json`。
- **显式吸收 `### 依据与边界`**：逐条审视上游主线中的 `### 依据与边界` 限定，将面向观众的口径前提写进 `### 正文`，将视觉或呈现注意事项放入 `### 制作`（列表或 `> [!TYPE]` Callout）。

## 6. 证据、审阅与画布协作边界

- **证据与独立核查（`planners-fact-check`）**：来源台账 `<Project>/.planners/source-index.json`、二进制文档 `audit_companion` 抽取、独立核查报告 `.planners/fact-audit.json`（绑定最新 `by-page.md` 原始字节 SHA-256）与交付门禁的命令和契约版本以 `planners-fact-check` 自身说明为准（协同接缝见 [verification.md](../references/verification.md)）。
- **实时审阅（`Planners-note`）**：实时预览、行内 Mermaid 按需渲染、划词批注与非破坏性行内建议由 `Planners-note` 承接，所有打开与协作规程以 [Planners Note](https://github.com/thePlannerIvan/planners-note) 自身说明为准。
- **视觉画布（`planners-board`）**：定稿后直接移交 `by-page.md`、引用的相对 `assets/` 配图、`fact-audit.json` 与 `source-index.json`（交接细节见 [content-handoff.md](../references/content-handoff.md)）。

## 7. 薄内核确定性门禁（`scripts/check.mjs`）

```bash
node scripts/check.mjs "<Project>/.planners/by-page.md" [--text] [--help]
```

单文件零外部依赖、零子进程派生、不耦合编辑器内核。退出码：`0` 合规（允许告警）、`1` 不合规、`2` 参数或文件错误（任何未知或已退役参数均立即以退出码 `2` 报错）。

`scripts/check.mjs` 仅强制校验机器交接必需的 **5 条不变式**：

| 不变式 | 校验范围 | 错误码（与告警） |
|---|---|---|
| **1. 文档头** | 首行 `---` 起止、合法 `key: value` 标量、无重复键；`contract: planners-doc/2`、`doc: by-page`、非空 `project`（未知键发 `front_matter_unknown` 告警） | `front_matter_missing`、`front_matter_unclosed`、`front_matter_syntax`、`front_matter_duplicate`、`contract_version`、`doc_kind`、`project_required` |
| **2. 闭合代码围栏** | CommonMark 反引号（```` ``` ````+）与波浪线（`~~~`+）围栏须在 EOF 前匹配闭合；围栏内不参与标题、引用、锚点与图片扫描 | `code_unclosed` |
| **3. 章节 / 页 / 三段层级** | 至少 1 个 `##` 页且每页在 `#` 章内、标题非空；页内首个 `###` 前零游离块；必填非空 `### 正文`（扣除页末出处后非空）；`正文 → 口播 → 制作` 严格有序且唯一；拒收错级保留名（如 `#### 正文`）与未知 `###`（如 `### Sources`） | `heading_empty`、`page_without_chapter`、`document_without_pages`、`page_content_before_section`、`page_section_level`、`page_section_unknown`、`page_section_duplicate`、`page_section_order`、`page_section_missing`、`page_body_empty` |
| **4. 零私有磁盘锚点** | 显式拒收代码围栏与行内代码之外泄露的 `<!-- b:... -->` 编辑器私有锚点 | `private_anchor_leaked` |
| **5. 相对图片边界与实存** | 代码围栏与行内代码之外的每处 `![alt](target)` 须为相对路径、经词法路径与符号链接真实路径双重解析严格留在文档目录内，且为磁盘上存在的非空常规文件 | `image_not_relative`、`image_outside_doc_dir`、`image_missing`、`image_not_file`、`image_empty` |

标准 JSON 回执字段：`contract`、`valid`、`errors`、`warnings` 与 `checked`（`path`、`contract`、`doc`、`project`、`chapters`、`pages`、`pages_with_sections`、`source_blocks`、`images`）。

## 8. 门禁之外的边界

- 不评价文案质量、页面信息密度或语域——由 `slide-copy` 与人工审阅负责。
- 不核查数字真伪、引用合法性或非事实页是否需出处——由 `planners-fact-check` 负责。
- 不检查版式排版、视觉配色、图表渲染与 PPTX 导出——由 `planners-board` 负责。
