# <img src="assets/planners-desk.svg" width="32" height="32" alt="" /> Planners Bypage

[![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-2563eb)](LICENSE)
[![Node](https://img.shields.io/badge/node-%3E%3D20-339933)](https://nodejs.org)
[![Tests](https://github.com/thePlannerIvan/planners-bypage/actions/workflows/validate.yml/badge.svg)](https://github.com/thePlannerIvan/planners-bypage/actions/workflows/validate.yml)

**把定好调的提案主线或杂乱的一堆原始资料，原生写成适合排版的纯净 PPT 逐页正文，过一遍独立事实核查，再让你在实时编辑器里逐句审阅定稿，无清单直接交给视觉画布工作台出图出 PPT。**

> [Planner’s Desk](https://demyth.info/skills/) · 作者：阿祖不看 TVC（小红书同名）· [demyth.info](https://demyth.info) · [Lawyif@163.com](mailto:Lawyif@163.com)

---

<p align="center">
  <a href="https://demyth.info/skills/#planners-bypage" title="在 Planner's Desk 展厅查看完整说明与安装">
    <img src="https://demyth.info/skills/media/planners-bypage-preview-v4.webp" alt="Planners Bypage 产品交互演示：主线展开为逐页上屏稿" width="100%" />
  </a>
</p>

<p align="center">
  <em>主线展开为逐页上屏稿：自动追源防错，直交画布制作 · <a href="https://demyth.info/skills/#planners-bypage">在 Planner's Desk 展厅查看完整说明与安装 ↗</a></em>
</p>

## 一句话看懂：它帮你做什么

从“有方向、有资料”到“真正开始做 PPT 页面”，中间隔着最耗神的两步：**把每页写成口径一致、适合上屏的短句与配图说明**，以及**逐页核对数字与来源有没有写偏**。

**Planners Bypage** 把这两步收敛成一条轻量可审计的纯 Markdown 流水线：

```text
已确认的提案主线（storyline.md + project-memory.md）或 原始研究资料（PDF / Word / 调研文档）
  → 1. 通过 planners-fact-check 补全重点文档核查底稿（audit_companion）并标清未读盲区
  → 2. 按 slide-copy 规范原生展开每页正文、可选口播与制作说明（流程草图直写行内 Mermaid，配图相对路径直引），过薄内核 scripts/check.mjs 门禁
  → 3. 交给 planners-fact-check 独立核查上下文逐页回源核对数字、表格口径与行内 Mermaid 源码
  → 4. 在 Planners-note 实时编辑器中按需预览 Mermaid，用红绿修订与划词批注打磨定稿
  → 5. 将纯净 by-page.md、相对 assets/ 配图与事实核查报告无清单直交 planners-board 制作 PPT
```

- **写给“要上屏的页面”，不写流水账**：清晰区分给观众 3 秒扫读的 `### 正文`、可选 `### 口播` 与 `### 制作`（制作提示用列表或标准 `> [!TYPE]` Callout，事实页末以 `>` 标明出处，封面/过渡/纯观点页免强填出处）。
- **零过早编译、零旁路清单**：机制草图直接以内联 Mermaid 留在正文里实时预览并交由下游按主题重绘；本地配图以标准 Markdown 相对路径为唯一真源。
- **不自己放水**：文稿写完后必须过 `planners-fact-check` 独立上下文事实核查门禁，数字、口径与行内 Mermaid 源码一律回源对质。

---

## 什么时候选我 vs 选别的 Skill

| 你的当下需求 | 用哪个 Skill | 分工 |
| --- | --- | --- |
| 已经对齐策略主线（或直接带着资料），要展开成每页具体文案、行内草图、相对配图并完成事实核查 | **本 Skill (`planners-bypage`)** | 负责逐页正文编写、薄内核结构交接门禁、独立事实核查协同与审阅定稿 |
| 还在消化 Brief 和调研，要先讨论策略方向、排出逐页主张骨架 | [`planners-proposal`](https://github.com/thePlannerIvan/planners-proposal) | 负责前置策略研讨与主线骨架共创，定稿后交给我原生展开 |
| 逐页文案和事实核查已搞定，要做视觉排版、主题图表插槽或导出可编辑 PPTX | [`planners-board`](https://github.com/thePlannerIvan/planners-board) | 承接我的无清单定稿包，负责 SVG 视觉画布制作与 PPTX / PDF 导出 |
| 只需要单点打磨几页已有 PPT 的标题链和文案语感，不走资料核查流 | [`slide-copy`](https://github.com/thePlannerIvan/slide-copy) | 纯文案规范，轻量改写单页句子与标题链（本 Skill 会自动调用它） |

---

## 30 秒上手与安装

### 方式一：通用 Agent 平台（Claude Code / Codex / Antigravity / Cursor，零插件本地浏览器即用）

**安装提示词（直接发给你的 Agent）**：

```text
请帮我安装 planners-bypage Skill 及它的配套工具：使用 npx skills add 依次安装 planners-note、planners-fact-check、slide-copy 和 planners-bypage。
```

或自己手动在终端运行以下命令（需 Node.js 20+）：

```bash
# 必需配套底座与文案规范
npx skills add https://github.com/thePlannerIvan/planners-note --skill planners-note -y
npx skills add https://github.com/thePlannerIvan/planners-fact-check --skill planners-fact-check -y
npx skills add https://github.com/thePlannerIvan/slide-copy --skill slide-copy -y

# 本 Skill
npx skills add https://github.com/thePlannerIvan/planners-bypage --skill planners-bypage -y
```

### 方式二：DSH（DeepSeek Harness 桌面端）用户（可选增强：原生右侧栏体验）

如果你使用 DeepSeek Harness（DSH），可以通过一键安装器 [Planners Form](https://github.com/thePlannerIvan/planners-form) 在设置页勾选安装 `planners-bypage`（自动一并勾选配套底座），并配合 [DSH Review Dock](https://github.com/thePlannerIvan/dsh-review-dock) 获得原生右侧栏审阅体验；没有 DSH 也不影响任何功能，所有审阅界面会自动在本地浏览器打开。

### 装完怎么对 AI 开口？（直接复制）

```text
使用 $planners-bypage 承接当前项目里的提案主线（或参考资料）：
先通过 planners-fact-check 补全核查底稿、按幻灯片规范原生写完每页正文并做好独立事实核查，再在 Planners-note 打开让我批注定稿，准备交接给 planners-board。
```

---

<details>
<summary>开发者说明：工作区产物、薄内核门禁、目录结构与测试（普通用户可忽略）</summary>

### 活动工作区产物（`<Project>/.planners/`）

- `by-page.md`：逐页正文`纯净文档`（遵循 [contracts/by-page.md](contracts/by-page.md) 与 [templates/by-page.md](templates/by-page.md)，必填非空 `### 正文`、可选 `### 口播` / `### 制作`、行内 Mermaid 代码块、Callout 排除型`页末出处（Trailing Sources）`、磁盘零私有锚点）
- `assets/`：由 `by-page.md` 直接以相对 Markdown 路径 `![alt](rel-path)` 引用的本地配图（零旁路图片清单）
- `source-index.json` 与 `fact-audit.json`：`来源台账（Source Index）`与`事实核查报告（Fact Audit）`（具体命令与契约版本以 [`planners-fact-check`](https://github.com/thePlannerIvan/planners-fact-check) 自身说明为准）

*(说明：若环境装有可选开源方法引擎 [`planners-methods`](https://github.com/thePlannerIvan/planners-methods) 且已绑定知识包，展开逐页正文前会优先按目录挑读相关页面表达与方法页；未安装或未绑定时静默跳过，不设门禁、不阻断流程。)*

### 跨 Skill 指针委派与本仓唯一 CLI

[SKILL.md](SKILL.md) 通过上下文指针按阶段协同各专业底座，不抄录兄弟命令参数或台账契约版本号：
- 证据登记、`verified_analysis` 导入、`audit_companion` 抽取、独立核查与交付门禁交由 [`planners-fact-check`](https://github.com/thePlannerIvan/planners-fact-check)；
- 纯净 Markdown 实时编辑、行内 Mermaid 按需预览与非破坏性红绿修订交由 [`Planners-note`](https://github.com/thePlannerIvan/planners-note)；
- 视觉画布排版、主题矢量插槽重绘与 PPTX / PDF 导出交由 [`planners-board`](https://github.com/thePlannerIvan/planners-board)。

本仓仅保留薄内核结构门禁与只读依赖自检两条本地命令：

```bash
# 1. 只读检查必需兄弟模组解析（planners-note / planners-fact-check，以及可选 planners-methods）
node scripts/lib/planners-modules.mjs --check

# 2. 单文件薄内核门禁：校验 5 条机器交接不变式（文档头 / 闭合围栏 / 三段层级 / 零私有锚点 / 相对图片边界与实存）
node scripts/check.mjs "<Project>/.planners/by-page.md"
```

### 目录结构

```text
planners-bypage/
├── SKILL.md                           # 精简指令入口与跨 Skill 上下文指针
├── GLOSSARY.md                        # 领域词表与规范术语
├── contracts/by-page.md               # by-page.md v2.0 纯净文档契约与 5 条机器不变式
├── templates/by-page.md               # 起步模板（含零出处框架页、Callout 与行内 Mermaid 示例）
├── references/                        # 职责接口、交接返修、来源盲区与核查接缝（含 Mermaid 核查纪律）
├── agents/openai.yaml                 # Agent 界面展示与默认提示词元数据
├── docs/                              # 架构决策记录（ADR）与规格说明
├── scripts/
│   ├── check.mjs                      # 单文件零外部依赖薄内核结构交接门禁
│   ├── check.test.mjs                 # 门禁、契约与指针卫生单元测试
│   └── lib/planners-modules.mjs       # 只读兄弟模组解析自检适配器
└── evals/                             # structure / fact-audit / bypage-doc 集成回归测试
```

### 回归测试

```bash
npm test
```

</details>

---

## 品牌边界、开源协议与商业合作

- **许可协议**：以 [AGPL-3.0-only](LICENSE) 发布，可商业使用；修改版或通过网络提供的服务须公开对应源码。
- **署名边界**：过程文档与审阅界面保留来源识别，默认不得写入客户最终 PPT；详见 [NOTICE](NOTICE) 与 [TRADEMARK.md](TRADEMARK.md)。
- **商业支持**：企业提案流水线定制、私有部署或闭源授权，请联系 `Lawyif@163.com` 或访问 [demyth.info](https://demyth.info)，详见 [COMMERCIAL.md](COMMERCIAL.md)。

## 相关项目

- [Planners Proposal](https://github.com/thePlannerIvan/planners-proposal) —— 前置商业提案策略共创与 Storyline 主线
- [Planners Board](https://github.com/thePlannerIvan/planners-board) —— 承接无清单定稿逐页稿制作 SVG 画布与导出 PPTX
- [Planners Note](https://github.com/thePlannerIvan/planners-note) —— 纯净无锚点 Markdown 协作编辑器（支持行内 Mermaid 按需预览）
- [Planners Fact Check](https://github.com/thePlannerIvan/planners-fact-check) —— 来源台账、核查底稿抽取与独立事实核查底座
- [Slide Copy](https://github.com/thePlannerIvan/slide-copy) —— 商业幻灯片原生标题链与页面文案规范
- [Planners Methods](https://github.com/thePlannerIvan/planners-methods) —— 开源工作方法 Wiki 引擎与便携知识包（可选增强）

## English Summary

Planners Bypage natively turns an approved storyline or raw source pack into slide-ready pure-Markdown page copy (`by-page.md`) with inline Mermaid sketches, direct relative images, and Callout-aware trailing sources. It validates machine-handoff invariants through a thin zero-dependency gate (`scripts/check.mjs`), delegates companion extraction and isolated fact auditing to Planners Fact Check, refines interactively in Planners Note, and hands off a manifestless content bundle directly to Planners Board.
