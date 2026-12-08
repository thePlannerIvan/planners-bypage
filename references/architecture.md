# Bypage 的职责与接口

日常执行以 [SKILL.md](../SKILL.md) 为准；本文件维护与相邻模块的职责边界。

| 所属方 | 职责与接口 |
|---|---|
| `planners-proposal` | 交付 `<Project>/.planners/` 内的 `storyline.md`、`project-memory.md` 与轻量 `source-index.json`（`source-index/2.1.0`） |
| `planners-bypage` | 把 Storyline 或原始资料写成适合排版的 PPT 逐页正文 `.planners/by-page.md`；后台运行 `prepare-audit-sources.mjs` 补齐核查底稿（`audit_companion`）；协同独立事实核查并交接 |
| `slide-copy` / `planners-methods` | 分别提供幻灯片文案规范与可选工作方法检索（按 [SKILL.md](../SKILL.md) 展开正文前优先用 `list` 扫目录挑读 `expression` 与相关方法页，按需辅以 `query` 查词；未安装或未绑定时自动跳过，不设门禁） |
| `planners-fact-check` | 统一通过 `planners-fact-check/scripts/fact-check.mjs` 管理来源台账（含 `import-analysis` 挂载可继承的分析结果 `verified_analysis`）、预扫结果、独立事实核查报告 `.planners/fact-audit.json`（`fact-audit/1.1.0`，标准原始字节 SHA-256）与交付门禁（Gate） |
| `planners-note` | 独立、协议无关的通用 Markdown 协作编辑器（含 `doc-assets/1` 资产校验、基于 ProseMirror 的所见即所得前端、旁路锚定、三路合并、版本历史、会话租约唤醒与行内 `replace`/`flag` 建议）；经 `review-backend.json` 接入 `planners-review-core`，详细契约见 [Planners Note](https://github.com/thePlannerIvan/planners-note) |
| `planners-board` | 通过 `board.py init --source "<Project>/.planners/by-page.md"` 直接解析逐页正文、素材与核查结果，制作 SVG 画布与导出 PPTX/PDF |

## 架构收敛原则

- 新项目统一工作区：`storyline.md`、`by-page.md`、`by-page.assets.json`、`source-index.json`、`fact-audit.json`、`diagram-manifest.json` 与 `assets/` 全在同一 `<Project>/.planners/` 下。
