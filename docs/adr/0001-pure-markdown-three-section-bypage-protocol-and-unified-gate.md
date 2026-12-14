---
status: accepted
---

# 纯 Markdown 页内三段逐页协议与零内联徽章审阅分工

`planners-bypage` 彻底退役自定义审阅网页、行内事实核查徽章与跨仓自动安装脚本，收敛为挂载在 `Planners-note` 之上的纯 Markdown `领域协议`：

1. **纯净三段式页面契约**：每页以必选「正文」与可选「口播」「制作」三段承载完整交付信息，磁盘文件全程保持零私有锚点的`纯净文档`，并保留页末连续引用块作为轻盈可读的`页末出处（Trailing Sources）`视觉约定（具体薄内核语法边界见 `ADR-0002`）。
2. **零内联核查徽章污染，改由独立核查与旁路建议闭环**：不在正文中插入任何 `[已核]` 等污染排版与字数的核查标记；`来源台账（Source Index）`、`核查底稿（audit_companion）`抽取、`预扫结果（Pre-scan Result）`与独立上下文`事实核查报告（Fact Audit）`统一由 `planners-fact-check` 拥有，发现存疑或改写项通过 `Planners-note` 的 `存疑标记（flag）` / `修订建议（replace）` 呈现并由创作者点选落盘。

## Considered Options

- **保留独立逐页审阅 HTML 生成器或在正文内写入核查状态标签（否决）**：自建独立审阅网页与 `Planners-note` 重复建设且丢失所见即所得直接改字体验；内联标签会污染下游 `planners-board` 导入的上屏文案。

## Consequences

- `逐页正文（By-page Copy）`在 `Planners-note` 审阅定稿后无需任何导出清洗即可直接被 `planners-board` 解析入库，且每页上屏事实与数字受独立上下文事实核查硬门禁保护。
