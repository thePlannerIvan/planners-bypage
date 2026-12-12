---
status: accepted
references: ./0001-pure-markdown-three-section-bypage-protocol-and-unified-gate.md
---

# 内容阶段确定性示意图编译、合法来源绑定与防手改漂移门禁

商业提案在逐页正文阶段常需表达流程机制或逻辑拓扑，若仅把原始 Mermaid 代码块留给下游，既无法在 `Planners-note` 审阅期保证跨环境一致的出版视觉，也会因外部矢量图文字脱离 Markdown 正文而形成事实核查盲区。为此做出三项架构裁决：

1. **内容阶段确定性编译与目录限域落盘**：在 `planners-bypage` 内部将结构化 Mermaid 源码确定性编译为烘焙了主题色阶与字体的独立 SVG 资产，输出路径严格限域在清单所在文档资产目录之内，严禁越界覆写外部路径。
2. **强制绑定合法可读`来源标识（source_id）`堵死核查后门**：由于事实预扫针对 Markdown 正文运行，每张`内容示意图（Content Diagram）`必须在清单中显式绑定`来源台账（Source Index）`内真实可读且非 `unverified_summary`、非未读、非排除的有效 `source_id`，禁止无依据或二次摘要材料借示意图绕过事实`门禁（Gate）`。
3. **单向源码真源与`视觉目检（Visual Check）`字节联动**：清单中的图表源码为唯一真源；校验器同时比对重渲染摘要与图内文本词元子集，拦截任何手工偷改 SVG 导致的图文分裂，且只要源码或渲染字节发生变更，`视觉目检（Visual Check）`通过标记即自动重置，强制重新目检确认后方可终检放行。

## Considered Options

- **允许作者或模型直接手工编辑编译后的示意图 SVG（否决）**：重跑渲染时会瞬间冲掉手改内容，或造成清单源码与实际展示图形长期两张皮；确需自由矢量编排的页面应交由下游 `planners-board` 的视觉插槽承担。
- **示意图仅校验 `source_id` 存在于来源台账而不核查来源等级与覆盖态（否决）**：会让 `unverified_summary`、未读或已排除来源成为向幻灯片注入未核实断言的漏网通道。

## Consequences

- `内容示意图（Content Diagram）`在 `Planners-note`、独立浏览器与下游 `planners-board` 中获得一致的视觉呈现，并纳入与正文同等严格的证据血统闭环。
