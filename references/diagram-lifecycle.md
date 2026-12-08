# 图片资产与示意图生命周期

所有图片与示意图资产统一随 `<Project>/.planners/by-page.md` 存储、登记和校验。

## 一、图片资产落点与登记（`doc-assets/1`）

1. **存放路径**：所有项目图片与生成的示意图 SVG 存放在 `<Project>/.planners/assets/`（或相对 `by-page.md` 的可达子目录），正文以标准 Markdown 图片语法（`![说明](assets/<图名>)`）引用。
2. **清单同步与三边校验**：`render-diagrams.mjs` 传入 `--assets` 时自动同步同目录下的 `by-page.assets.json`（`doc-assets/1`，记录 `path`、`kind`、`sha256`、`bytes` 与 `alt`）；由 `scripts/check.mjs` 与 `planners-note` 的 `validate-assets` 校验三边一致。
3. **正文决定采用**：只要图片出现在 `### 正文` 或 `### 制作` 中且清单哈希一致，交付 `planners-board` 时 `board.py init` 会直接抓取对应本地文件。
4. **视觉与来源底线**：
   - 未经人工或程序目检确认内容与出处一致的图片，不得放进最终交付；
   - 原图有清晰度或隐私遮挡需求时保留原始版本于资料源目录，`.planners/assets/` 存放配图版本并在 `source-index.json` 标注来源。

## 二、Mermaid 示意图渲染与终审校验（`diagram-manifest/1.0.0`）

需要机制流、归因拆解或结构对照示意图时，使用 Mermaid 文字源通过 `pele@1.6.0` 渲染确定性 SVG，契约见 [`contracts/diagram-manifest.schema.json`](../contracts/diagram-manifest.schema.json)，样例模板见 [`templates/diagram-manifest.json`](../templates/diagram-manifest.json)：

1. 查看支持图型：
   ```bash
   node "<B>/scripts/render-diagrams.mjs" --types
   ```
2. 编写 `<Project>/.planners/diagram-manifest.json`：
   - `output` 默认写向 `assets/<asset_id>.svg`（与 `.planners/by-page.md` 相对引用一致）；
   - **每张图必填 `source_id`**：指向 `source-index.json` 对应来源，确保图内表述可回查；
   - `visual_check` 初始为 `pending`，生成后必须实际查看 SVG 视觉效果再标记 `passed`（带 `method` 与 `notes`）。
3. 渲染与终审一致性校验：
   ```bash
   node "<B>/scripts/render-diagrams.mjs" --manifest "<Project>/.planners/diagram-manifest.json" --assets "<Project>/.planners/by-page.assets.json" --copy "<Project>/.planners/by-page.md"
   node "<B>/scripts/check.mjs" "<Project>/.planners/by-page.md" --manifest "<Project>/.planners/diagram-manifest.json" --assets "<Project>/.planners/by-page.assets.json" --final --check-render
   ```
   - `render-diagrams.mjs` 先校验全部输入与 `source_id` 存在性后才写盘，字节变化时自动重置 `visual_check` 并同步 `by-page.assets.json`。
   - `check.mjs --final --check-render` 单进程核对结构、图片引用、`visual_check: passed` 与重渲染字节一致性。
