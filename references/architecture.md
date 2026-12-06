# Bypage 的职责与接口

日常执行以 [SKILL.md](../SKILL.md) 为准；本文件维护与相邻模块的职责边界。

| 所属方 | 职责与接口 |
|---|---|
| `planners-proposal` | 交付 `<Project>/.planners/` 内的 `storyline.md`、`project-memory.md` 与轻量 `source-index.json`（`source-index/2.1.0`） |
| `planners-bypage` | 把 Storyline 或原始资料写成适合编程 PPT 的 `.planners/by-page.md`；后台运行 `prepare-audit-sources.mjs` 补齐底账；协同核查并交接 |
| `slide-copy` / `planners-method-wiki` | 分别提供幻灯片文案写法与 `## 页面表达结构`（Markdown Wiki，可选增强：若已安装则查询，未安装时跳过不阻断）；具体方法由独立 Skill 提供 |
| `planners-fact-check` | 统一拥有 `source-index/2.1.0` 写入校验接口与独立事实核查 `--gate` 门禁，产出 `.planners/fact-audit.json`（`fact-audit/1.1.0`） |
| `planners-note` | 独立、协议无关的通用 Markdown 协作编辑器（`planners-note/1` 与 `doc-assets/1` 校验），包含 CodeMirror 6 实时预览前端、旁路模糊锚定、三路合并、50 份版本历史、会话租约唤醒与行内 `replace`/`flag` 建议；经 `review-backend.json` 接入 `planners-review-core` |
| `planners-board` | 通过 `board.py init --source "<Project>/.planners/by-page.md"` 直接解析逐页正文、素材与核查结果，制作 SVG 画布与导出 PPTX/PDF |

## 架构收敛原则

- 新项目统一工作区：`storyline.md`、`by-page.md`、`by-page.assets.json`、`source-index.json`、`fact-audit.json`、`diagram-manifest.json` 与 `assets/` 全在同一 `<Project>/.planners/` 下。
- 已退役：旧版 `.bypage-work/`、独立 `asset-manifest.json`（`1.1.0`）、旧 `page-architecture.json` 适配层与自建审阅 HTML 页。
