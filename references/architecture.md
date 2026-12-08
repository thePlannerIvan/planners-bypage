# Bypage 的职责与接口

日常执行以 [SKILL.md](../SKILL.md) 为准；本文件维护与相邻模块的职责边界。

| 所属方 | 职责与接口 |
|---|---|
| `planners-proposal` | 交付 `<Project>/.planners/` 内的 `storyline.md`、`project-memory.md` 与轻量 `source-index.json`（`source-index/2.1.0`） |
| `planners-bypage` | 把 Storyline 或原始资料写成适合编程 PPT 的 `.planners/by-page.md`；后台运行 `prepare-audit-sources.mjs` 补齐底账；协同核查并交接 |
| `slide-copy` / `planners-methods` | 分别提供幻灯片文案写法与可选的工作方法图谱消费（优先运行 `planners-methods/scripts/methods.mjs list --applies-to bypage --optional --text` 通览目录挑选 `expression` 与相关方法页直读，按需辅以 `planners-methods/scripts/methods.mjs query --applies-to bypage --optional` 定向查词；未安装或未绑定知识包时跳过不阻断、无硬门禁）；具体方法由独立 Skill 提供 |
| `planners-fact-check` | 统一拥有唯一深模块 CLI `planners-fact-check/scripts/fact-check.mjs`（`ledger` 含 `import-analysis` 挂载 `verified_analysis`、`surface`、`audit`、`gate`），产出并把关严格 `fact-audit/1.1.0` 核查文件 `.planners/fact-audit.json`（标准原始字节 SHA-256） |
| `planners-note` | 独立、协议无关的通用 Markdown 协作编辑器（`planners-note/1` 与 `doc-assets/1` 校验），包含 CodeMirror 6 实时预览前端、旁路模糊锚定、三路合并、50 份版本历史、会话租约唤醒与行内 `replace`/`flag` 建议；经 `review-backend.json` 接入 `planners-review-core` |
| `planners-board` | 通过 `board.py init --source "<Project>/.planners/by-page.md"` 直接解析逐页正文、素材与核查结果，制作 SVG 画布与导出 PPTX/PDF |

## 架构收敛原则

- 新项目统一工作区：`storyline.md`、`by-page.md`、`by-page.assets.json`、`source-index.json`、`fact-audit.json`、`diagram-manifest.json` 与 `assets/` 全在同一 `<Project>/.planners/` 下。
- 已退役：旧版 `.bypage-work/`、独立 `asset-manifest.json`（`1.1.0`）、旧 `page-architecture.json` 适配层与自建审阅 HTML 页。
