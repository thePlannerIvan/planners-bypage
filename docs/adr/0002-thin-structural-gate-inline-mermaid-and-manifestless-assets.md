---
status: accepted
references: ./0001-pure-markdown-three-section-bypage-protocol-and-unified-gate.md
---

# Thin Core 结构交接门禁、原生行内 Mermaid、去旁路资产清单与证据抽取收口

随着 `Planners-note` 具备按需 Mermaid 实时预览、`planners-fact-check` v4.0 收口 `source-index/4.0.0` 与文本层抽取、以及 `planners-board` 拥有可换肤视觉插槽，`planners-bypage` 原有逾两千行脚本逐渐显露为过度建设的脚手架与脆弱启发式：自建 1,062 行内容阶段 Mermaid→SVG 编译子系统（强制外置钉死版本 `pele@1.6.0` 与 `diagram-manifest`）；维护 35 个中英文关键字正则猜测`页末出处（Trailing Sources）`（易误伤且逼迫封面/过渡/纯观点页编造出处）；跨仓复制 Storyline 规则维护 `import-storyline-doc` 脚手架（带字面转义补丁并静默丢弃 `### 依据与边界`）；复制 674 行 `markdown-outline` 解析器以硬报错封禁嵌套列表、水平分隔线与章节导语，却又静默剥离泄露的 `<!-- b:... -->` 私有磁盘锚点；继续要求与纯 Markdown 重复的 `doc-assets/1` 旁路图资产清单（`by-page.assets.json`）；并在仓内重复实现 `prepare-audit-sources` 抽取脚本，同时残留零引用的风格档案模板与多余的 `planners-review-core` 必选依赖声明。

因此按 **Thin Core, Rich Data** 与 **Agent-First Ergonomics** 确立六项不可逆架构裁决（取代原内容阶段 SVG 编译裁决，面向 v2.0 协同落地）：

1. **彻底退役内容阶段 Mermaid→SVG 编译子系统（`diagram-manifest` 与外置 `pele`）**：删除整套示意图渲染、清单 Schema、模板与目检状态机。内容阶段示意图直接以标准围栏 Mermaid 代码块（` ```mermaid `）留在 `by-page.md` 正文内：`Planners-note` 审阅期按需实时预览，`planners-fact-check` 独立核查上下文直接审验行内图表文字与数字，最终出版级可换肤矢量图统一交由下游 `planners-board` 的视觉插槽生成。
2. **保留`页末出处（Trailing Sources）`视觉美学，删除 35 词启发式正则并与 `planners-board` 对齐单行语法规则**：保留单页末尾连续 `>` 引用块的干净可读形式，彻底删除 35 词中英文 `SOURCE_INDICATOR_RE` 关键字猜测与每页必填出处的硬阻断。两端共用唯一无歧义语法规则：**页末连续的 `>` 引用块（代码围栏之外）即为`页末出处（Trailing Sources）`，唯独排除标准提示框 Callout（`> [!TYPE] ...`）**——Callout 始终归属前序小节内容（例如 `### 制作`）；制作备注统一以列表或标准 Callout 书写，不再在末尾写裸 `>` 引用。事实页的来源完整与合法性交由写作提示词纪律与 `planners-fact-check` 守护，不再强迫封面、过渡或纯观点页编造出处。
3. **彻底退役 `import-storyline-doc` 机械脚手架导入器**：删除 Storyline 到 By-page 的格式转换脚本，消除跨仓重复的 Storyline 校验规则、`escapeLiteralClaim` 转义补丁以及静默丢弃 `### 依据与边界` 的数据失真。Agent 原生通读 `storyline.md`、`项目记忆（Project Memory）`与逐页模板，按信息密度自由拆页、并页并显式处理证据边界，落盘后经薄内核 `check` 门禁验真。
4. **将 `check` 收口为 ~120–150 行薄内核机器交接`门禁（Gate）`，写作工艺回归 `slide-copy`**：删除 674 行重复的 `markdown-outline` 解析器，解除对嵌套列表、水平分隔线 `---`、章节导语、正文内低级子标题与非事实页空出处的编辑风格硬禁令；同时废除对旧磁盘锚点的静默剥离垫片。`check` 仅守 `Planners-note` 与 `planners-board` 真正依赖的 **5 条确定性机器交接不变式**：
   1. 合法文档头（`contract`、`doc: by-page`、非空 `project`）；
   2. 全部代码围栏正确闭合；
   3. `#` 章 → `##` 页（至少一页）→ 必填非空 `### 正文`（扣除`页末出处（Trailing Sources）`后非空）、可选 `### 口播` / `### 制作` 严格按序且无重复、页内首个 `###` 之前零游离块；
   4. **显式拒收**任何泄露在代码围栏与行内代码之外的 `<!-- b:... -->` 私有磁盘锚点；
   5. 所有相对 Markdown 图片引用（`![alt](rel-path)`）经规范路径与符号链接真实路径双重解析严格留在文档目录内，且在磁盘上作为非空常规文件实际存在。
   页面信息密度、列表层级克制与上屏表达规范全部回归 `slide-copy` 提示词层。
5. **彻底退役 `by-page.assets.json`（`doc-assets/1` 旁路图资产清单）**：标准 Markdown `![alt](rel-path)` 成为贯穿 `Planners-note`（粘贴/拖拽落盘与预览）、`planners-bypage`（目录边界与非空实存门禁）与 `planners-board`（入库直接提取相对图片、校验路径边界并算哈希写入自有 `source_assets.json`）的唯一图片真源。配合 `Planners-note` 已剥离 `validate-assets`，同步清除 `planners-bypage` 与 `planners-board` 中全部 `doc-assets/1` 清单校验及强依赖门禁。
6. **将`核查底稿（audit_companion）`抽取收归 `planners-fact-check` 并清扫死资产**：删除仓内重复的 `prepare-audit-sources` 脚本，改直调 `planners-fact-check` 的 `ledger extract`（`source-index/4.0.0`）与 `fact-audit/2.0.0`（`audit init` / `audit` / `gate`）；删除零引用的文案风格档案模板（`copy-style-profile`）并移除多余的 `planners-review-core` 必选模块检查，使剩余模块解析与共享原语保持整洁一致（若无生产脚本依赖则可按需精简）。

## Considered Options

- **继续在 `planners-bypage` 内维护 `pele@1.6.0` 编译 SVG 与 `diagram-manifest`（否决）**：内容阶段的示意图核心诉求是审阅期快速沟通逻辑并在画布阶段按主题重绘；强绑外置版本化渲染器与 `text_drift` / `visual_check` 旁路状态机增加了千余行高维护负担代码，且最终进入 `planners-board` 后仍需按目标主题重做视觉插槽，属于典型的过早编译。
- **用显式标题块（如 `### 出处`）取代页末 `>` 引用块（否决）**：`>` 页末出处在阅读与审阅体验上远比额外三级标题轻盈；既有的痛点并非来自 `>` 语法本身，而是来自 35 词启发式正则与强制每页填出处。改为「页末连续 `>` 均为出处，仅排除标准 `> [!TYPE]` Callout」后，兼顾了极简阅读美感与零启发式机器确定性。
- **仅在 `Planners-note` 移除 `validate-assets`，但在 `planners-bypage` 与 `planners-board` 继续强制保留 `by-page.assets.json`（否决）**：磁盘上的 `by-page.md` 已经显式写明相对图片路径，`planners-board` 入库也会重新读取磁盘字节并写入自有 `source_assets.json`；保留旁路 `doc-assets/1` 清单只会制造纯手工或脚本维护的双真源同步摩擦，且已无任何编辑期消费者。
- **继续保留 `import-storyline-doc` 并在其中补齐 `### 依据与边界` 搬运（否决）**：逐页展开天然需要按信息密度拆页与并页，1:1 机械搬运只能产出需要立即重写的大段骨架，却迫使本仓长期维护一套重复的 Storyline 解析与转义规则；让 Agent 直接阅读主线与项目记忆原生写作更简洁且零信息丢失。

## Consequences

- `planners-bypage` 从重型多子系统（~3,000+ 行生产脚本）收口为单一职责的薄内核纯 Markdown `领域协议`（~120–150 行结构门禁 + 清晰提示词与契约），零外置 npm 依赖、零旁路清单、零启发式误报。
- **跨 Skill 协调同步边界**：
  - `planners-board`：移除入库与 `sync-upstream` 对 `by-page.assets.json`（`doc-assets/1`）的 `required=True` 校验（保留纯 Markdown 图片路径边界与非空校验直入 `source_assets.json`）；对齐完全一致的 Callout 排除型`页末出处（Trailing Sources）`拆分逻辑；令 `parse_bypage_doc` 具备代码围栏感知，并在 `Text Guard` 基线句提取中剥离代码围栏，防止正文内的行内 ` ```mermaid ` 语法被误判为漏印上屏文案。
  - `planners-fact-check`：`planners-bypage` 全面切换至 `source-index/4.0.0`、`ledger extract` 与 `fact-audit/2.0.0`（`audit init` / `audit` / `gate`）；因预扫默认屏蔽代码围栏，核查指引须明确提醒独立核查上下文逐段核读行内 ` ```mermaid ` 源码中的标签与数字（同时指引作者将核心定量主张写入正文或表格）。
  - `planners-proposal`：更新交接文档中指向已退役 `import-storyline-doc` 的指引，改为 Agent 原生读取主线与项目记忆展开逐页正文。
  - `Planners-note`：协作规程与集成评测全面同步 原对话主动投递、Note 原子认领与备用 `wait`、精简 `suggest`、活跃 `tasks`、按需 Mermaid 预览与薄公开 ESM 接缝（零 `validate-assets`、零旁路 `doc-assets/1`）。
