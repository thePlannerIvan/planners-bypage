# <img src="assets/planners-desk.svg" width="32" height="32" alt="" /> Planners Bypage

[![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-2563eb)](LICENSE)
[![Node](https://img.shields.io/badge/node-%3E%3D20-339933)](https://nodejs.org)
[![Tests](https://github.com/thePlannerIvan/planners-bypage/actions/workflows/validate.yml/badge.svg)](https://github.com/thePlannerIvan/planners-bypage/actions/workflows/validate.yml)

Bypage 负责 Proposal 的逐页撰写。确认主线后，Proposal 会接着调用它。已有大纲的用户仍可直接使用独立的 Bypage。

> 用 $planners-bypage 读取当前目录的 outline.md 和访谈记录.md，展开为逐页稿，核对来源后打开审阅。

准备大纲和原始材料，使用 Node.js 20+。在 .planners/by-page.md 查看正文。独立核查需要干净会话。Review Core 用于浏览器审阅，DSH 侧栏可选。

## 安装

> 请在当前项目用 npx skills add 从 github.com/thePlannerIvan 下的同名仓库安装 planners-review-core、planners-note、planners-fact-check、slide-copy、planners-bypage，确认助手能读取每个 SKILL.md。

```sh
npx skills add https://github.com/thePlannerIvan/planners-review-core --skill planners-review-core -y
npx skills add https://github.com/thePlannerIvan/planners-note --skill planners-note -y
npx skills add https://github.com/thePlannerIvan/planners-fact-check --skill planners-fact-check -y
npx skills add https://github.com/thePlannerIvan/slide-copy --skill slide-copy -y
npx skills add https://github.com/thePlannerIvan/planners-bypage --skill planners-bypage -y
```

从项目目录运行，需要 npx。若助手未识别名称，核对安装位置并新开会话。DeepSeek Harness 用户可在 [Planners Form](https://github.com/thePlannerIvan/planners-form) 勾选本工具。

[Planner’s Desk](https://demyth.info/skills/#planners-bypage) · 阿祖不看 TVC · [demyth.info](https://demyth.info) · [Lawyif@163.com](mailto:Lawyif@163.com)

[技术说明](TECHNICAL.md) · [使用规则](SKILL.md)

## 品牌边界、开源协议与商业合作

- **许可协议**：以 [AGPL-3.0-only](LICENSE) 发布，可商业使用；修改版或通过网络提供的服务须公开对应源码。
- **署名边界**：过程文档与审阅界面保留来源识别，默认不得写入客户最终 PPT；详见 [NOTICE](NOTICE) 与 [TRADEMARK.md](TRADEMARK.md)。
- **商业支持**：企业提案流水线定制、私有部署或闭源授权，请联系 `Lawyif@163.com` 或访问 [demyth.info](https://demyth.info)，详见 [COMMERCIAL.md](COMMERCIAL.md)。

## 相关项目

[Proposal](https://github.com/thePlannerIvan/planners-proposal) · [Board](https://github.com/thePlannerIvan/planners-board) · [Note](https://github.com/thePlannerIvan/planners-note) · [Fact Check](https://github.com/thePlannerIvan/planners-fact-check) · [Slide Copy](https://github.com/thePlannerIvan/slide-copy) · [Methods](https://github.com/thePlannerIvan/planners-methods)
