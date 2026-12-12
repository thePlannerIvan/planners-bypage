# Planners Bypage

[![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-2563eb)](LICENSE)
[![Node](https://img.shields.io/badge/node-%3E%3D20-339933)](https://nodejs.org)
[![Tests](https://github.com/thePlannerIvan/planners-bypage/actions/workflows/validate.yml/badge.svg)](https://github.com/thePlannerIvan/planners-bypage/actions/workflows/validate.yml)

**把定好调的提案主线或杂乱的一堆原始资料，写成适合排版的完整 PPT 逐页文案，过一遍独立事实核查，再让你在实时编辑器里逐句审阅定稿，直接交给视觉画布工作台出图出 PPT。**

> 作者：阿祖不看 TVC（小红书同名）· [demyth.info](https://demyth.info) · [Lawyif@163.com](mailto:Lawyif@163.com)

---

<p align="center">
  <a href="https://demyth.info/skills/#planners-bypage" title="在 Planner's Desk 展厅查看完整说明与安装">
    <img src="https://demyth.info/skills/media/planners-bypage-preview-v1.webp" alt="Planners Bypage 产品交互演示：主线展开为逐页上屏稿" width="100%" />
  </a>
</p>

<p align="center">
  <em>主线展开为逐页上屏稿：自动追源防错，直交画布制作 · <a href="https://demyth.info/skills/#planners-bypage">在 Planner's Desk 展厅查看完整说明与安装 ↗</a></em>
</p>

## 一句话看懂：它帮你做什么

从“有方向、有资料”到“真正开始做 PPT 页面”，中间隔着最耗神的两步：**把每页写成口径一致、适合上屏的短句与配图说明**，以及**逐页核对数字与来源有没有写偏**。

**Planners Bypage** 把这两步做成一条可审计的流水线：

```text
已确认的提案主线 或 原始研究资料（PDF / Word / 调研文档）
  → 1. 提取重点报告核查底稿并标清未读盲区，把主线导入成逐页骨架
  → 2. 按幻灯片原生文案标准展开每页正文、口播与制作说明，按需渲染结构示意图
  → 3. 交给独立上下文的事实核查员逐页回源核对数字、时间与口径
  → 4. 打开实时编辑器让你用红绿修订与划词批注打磨定稿
  → 5. 打包正文、图资产与事实核查报告，直接交接视觉画布工作台制作 PPT
```

- **写给“要上屏的页面”，不写流水账**：强制区分屏幕上给人 3 秒扫读的正文、演讲口播与排版制作说明，拒绝提词器式长段落。
- **不自己放水**：文稿写完后必须过独立上下文的事实核查门禁，所有数字与引用回到原始资料对质。

---

## 什么时候选我 vs 选别的 Skill

| 你的当下需求 | 用哪个 Skill | 分工 |
| --- | --- | --- |
| 已经对齐策略主线（或直接带着资料），要展开成每页具体文案、配图并完成事实核查 | **本 Skill (`planners-bypage`)** | 负责逐页正文编写、示意图生成、独立事实核查与审阅定稿 |
| 还在消化 Brief 和调研，要先讨论策略方向、排出逐页主张骨架 | [`planners-proposal`](https://github.com/thePlannerIvan/planners-proposal) | 负责前置策略研讨与主线骨架共创，定稿后交给我展开 |
| 逐页文案和事实核查已搞定，要做视觉排版、图表插槽或导出可编辑 PPTX | [`planners-board`](https://github.com/thePlannerIvan/planners-board) | 承接我的定稿包，负责 SVG 视觉画布制作与 PPTX / PDF 导出 |
| 只需要单点打磨几页已有 PPT 的标题链和文案语感，不走资料核查流 | [`slide-copy`](https://github.com/thePlannerIvan/slide-copy) | 纯文案规范，轻量改写单页句子与标题链（本 Skill 会自动调用它） |

---

## 30 秒上手与安装

### 方式一：通用 Agent 平台（Claude Code / Codex / Antigravity / Cursor，零插件本地浏览器即用）

**安装提示词（直接发给你的 Agent）**：

```text
请帮我安装 planners-bypage Skill 及它的配套工具：使用 npx skills add 依次安装 planners-review-core、planners-note、planners-fact-check、slide-copy 和 planners-bypage。
```

或自己手动在终端运行以下命令（需 Node.js 20+）：

```bash
# 必需配套底座与文案规范
npx skills add https://github.com/thePlannerIvan/planners-review-core --skill planners-review-core -y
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
先提取资料核查底稿、按幻灯片规范写完每页正文并做好独立事实核查，再打开编辑器让我批注定稿，准备交接给 planners-board。
```

---

<details>
<summary>开发者说明：CLI、契约细节、目录结构与测试（普通用户可忽略）</summary>

### 工作区产物（`<Project>/.planners/`）

- `by-page.md`：逐页正文（遵循 [contracts/by-page.md](contracts/by-page.md)，必填 `### 正文` 与页末 `>` 出处，按需含 `### 口播` / `### 制作`）
- `by-page.assets.json` 与 `assets/`：`doc-assets/1` 图资产与 Mermaid 渲染示意图清单
- `source-index.json` 与 `fact-audit.json`：来源台账（`source-index/3.0.0`，只读兼容 `2.1.0`）与事实核查报告（`fact-audit/1.1.0`）

*(说明：若环境装有可选开源方法引擎 [`planners-methods`](https://github.com/thePlannerIvan/planners-methods) 且已绑定知识包，展开逐页正文前会优先按目录挑读相关页面表达与方法页；未安装或未绑定时直接跳过，不设门禁、不阻断流程。)*

### CLI 校验与工具链

```bash
# 检查依赖模组解析（planners-note / planners-review-core / planners-fact-check）
node scripts/lib/planners-modules.mjs --check

# 导入 storyline.md 为同目录 by-page.md 骨架（亦支持显式 --storyline <in> --output <out>）
node scripts/import-storyline-doc.mjs "<Project>/.planners/storyline.md"

# 提取重点 PDF/Office 核查底稿（audit_companion）并更新 source-index.json
node scripts/prepare-audit-sources.mjs --source-index "<Project>/.planners/source-index.json"

# 校验结构、图资产清单与示意图一致性
node scripts/check.mjs "<Project>/.planners/by-page.md"

# 执行独立事实核查交付门禁（严格 fact-audit/1.1.0）
node "<planners-fact-check>/scripts/fact-check.mjs" gate "<Project>/.planners/fact-audit.json"
```

### 目录结构

```text
planners-bypage/
├── SKILL.md
├── contracts/                 # by-page.md 与 diagram-manifest 契约
├── templates/                 # by-page 模板与文案风格档案
├── references/                # 架构、交接返修、核查接缝、示意图与图片生命周期
├── scripts/
│   ├── import-storyline-doc.mjs
│   ├── prepare-audit-sources.mjs
│   ├── render-diagrams.mjs
│   ├── check.mjs
│   └── lib/
└── evals/                     # structure / fact-audit / diagrams / bypage-doc 回归测试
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
- [Planners Board](https://github.com/thePlannerIvan/planners-board) —— 承接定稿逐页稿制作 SVG 画布与导出 PPTX
- [Planners Note](https://github.com/thePlannerIvan/planners-note) —— 纯净无锚点 Markdown 协作编辑器
- [Planners Fact Check](https://github.com/thePlannerIvan/planners-fact-check) —— 来源台账与独立事实核查底座
- [Slide Copy](https://github.com/thePlannerIvan/slide-copy) —— 商业幻灯片原生标题链与页面文案规范
- [Planners Methods](https://github.com/thePlannerIvan/planners-methods) —— 开源工作方法 Wiki 引擎与便携知识包（可选增强）

## English Summary

Planners Bypage turns an approved storyline or raw source pack into slide-ready page copy (`by-page.md`). It extracts audit companions, runs an isolated fact-checking gate, opens an anchor-free editor for human review, and hands off a verified content and asset bundle directly to Planners Board.
