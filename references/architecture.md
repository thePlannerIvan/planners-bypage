# Bypage 的职责与接口

日常执行以 [SKILL.md](../SKILL.md) 为准；本文件仅记录跨模块职责边界与统一工作区布局。

| 所属方 | 职责与接口 |
|---|---|
| `planners-proposal` | 交付 `<Project>/.planners/` 内的纯净 `storyline.md`、`project-memory.md` 与轻量 `source-index.json` |
| `planners-bypage` | 原生通读主线或原始资料展开 PPT 逐页正文 `.planners/by-page.md`，通过薄内核门禁 `scripts/check.mjs` 守护 5 条机器交接不变式，协调核查与审阅并直接移交下游 |
| `slide-copy` / `planners-methods` | 提供商业幻灯片上屏文案规范与可选工作方法目录检索（Catalog-First，起稿前优先挑读 `expression` 与方法页）；未安装或未绑定知识包时静默跳过，不设门禁 |
| `planners-fact-check` | 统一拥有`来源台账（Source Index）`维护、`verified_analysis` 挂载、重点 PDF/Office `核查底稿（audit_companion）`抽取、`独立核查上下文`审计与交付门禁（具体命令与契约版本以 `planners-fact-check` 为准） |
| `Planners-note` | 协议无关的通用纯净 Markdown 实时协作编辑器：按需预览行内 Mermaid、旁路锚定、活跃批注任务队列、原子唤醒与非破坏性行内建议（具体命令与会话规程以 `Planners-note` 为准） |
| `planners-board` | 直接入库无清单 `by-page.md`、相对 `assets/` 图片、`fact-audit.json` 与 `source-index.json`，共享同一 Callout 排除型`页末出处（Trailing Sources）`规则，并将行内 Mermaid 草图重绘为主题矢量视觉插槽后按需导出 PPTX / PDF |

## 架构收敛原则

- **统一工作区**：`storyline.md`、`project-memory.md`、`by-page.md`、`source-index.json`、`fact-audit.json` 及直接相对引用的 `assets/` 图片全部落在同一 `<Project>/.planners/` 目录内。
- **薄内核单真源**：`scripts/check.mjs` 单文件零外部依赖、零子进程派生、不耦合编辑器内核；标准 Markdown `![alt](rel-path)` 是跨环节唯一图片真源，零旁路图资产或示意图清单。
