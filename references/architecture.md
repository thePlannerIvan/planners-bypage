# Bypage 的职责与接口

日常执行以 [SKILL.md](../SKILL.md) 为准；本文件仅记录模块间职责边界。

| 所属方 | 职责与接口 |
|---|---|
| `planners-proposal` | 交付 `<Project>/.planners/` 内的 `storyline.md`、`project-memory.md` 与轻量 `source-index.json` |
| `planners-bypage` | 展开 PPT 逐页正文 `.planners/by-page.md`、运行 `prepare-audit-sources.mjs` 补齐核查底稿（`audit_companion`），协同独立事实核查并交接 |
| `slide-copy` / `planners-methods` | 提供幻灯片文案规范与可选工作方法检索（起稿前优先用 `list` 扫目录挑读 `expression` 与方法页）；未安装或未绑定时自动跳过，不设门禁 |
| `planners-fact-check` | 经 `fact-check.mjs` 管理来源台账（含 `import-analysis` 挂载 `verified_analysis`）、预扫结果、独立事实核查报告 `.planners/fact-audit.json` 与交付门禁 |
| `planners-note` | 协议无关的通用 Markdown 协作编辑器（`doc-assets/1` 资产校验、旁路锚定、统一批注队列、会话租约与行内 `replace`/`flag` 建议） |
| `planners-board` | 通过 `board.py init --source "<Project>/.planners/by-page.md"` 解析逐页正文、素材与核查结果，制作 SVG 画布并按需导出 PPTX/PDF |

## 架构收敛原则

- 新项目统一工作区：`storyline.md`、`by-page.md`、`by-page.assets.json`、`source-index.json`、`fact-audit.json`、`diagram-manifest.json` 与 `assets/` 全在同一 `<Project>/.planners/` 下。
