# Bypage 技术说明

[返回使用指南](README.md)

## 活动工作区产物（`<Project>/.planners/`）

- `by-page.md`：逐页正文`纯净文档`（遵循 [contracts/by-page.md](contracts/by-page.md) 与 [templates/by-page.md](templates/by-page.md)，必填非空 `### 正文`、可选 `### 口播` / `### 制作`、行内 Mermaid 代码块、Callout 排除型`页末出处（Trailing Sources）`、磁盘零私有锚点）
- `assets/`：由 `by-page.md` 通过相对路径引用的本地配图，例如 `assets/cover.png`
- `source-index.json` 与 `fact-audit.json`：`来源台账（Source Index）`与`事实核查报告（Fact Audit）`（具体命令与契约版本以 [`planners-fact-check`](https://github.com/thePlannerIvan/planners-fact-check) 自身说明为准）

*(说明：若环境装有可选开源方法引擎 [`planners-methods`](https://github.com/thePlannerIvan/planners-methods) 且已绑定知识包，展开逐页正文前会优先按目录挑读相关页面表达与方法页；未安装或未绑定时静默跳过，不设门禁、不阻断流程。)*

## 跨 Skill 指针委派与本仓唯一 CLI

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

## 目录结构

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

## 回归测试

```bash
npm test
```

## English Summary

Planners Bypage natively turns an approved storyline or raw source pack into slide-ready pure-Markdown page copy (`by-page.md`) with inline Mermaid sketches, direct relative images, and Callout-aware trailing sources. It validates machine-handoff invariants through a thin zero-dependency gate (`scripts/check.mjs`), delegates companion extraction and isolated fact auditing to Planners Fact Check, refines interactively in Planners Note, and hands off a manifestless content bundle directly to Planners Board.
