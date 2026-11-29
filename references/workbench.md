# By-page 文字工作台操作

适用于在独立 CodeMirror 6 文字工作台（`planners-doc-workbench`）审阅、拖拽重排和逐块修改 `.planners/by-page.md`。文档格式见 [By-page 格式](../contracts/by-page.md)；公共工作台契约见 `planners-doc-workbench` 的 `contracts/planners-doc.md`、`contracts/planners-doc-task.md`、`contracts/planners-doc-notes.md`、`contracts/planners-doc-diff.md`。

`<B>` 为本 Skill 根目录，`<W>` 为 `planners-doc-workbench` 根目录，`<D>` 为 `<Project>/.planners/by-page.md`，`<S>` 为 `doc-surface.mjs` 输出的专属子桶表面路径 `<Project>/.planners/.doc-workbench/by-page-<hash6>/review-surface.json`（与同目录 `storyline.md` 按文档分桶隔离，互不覆写）。

## 1. 先校验，再按宿主模式打开

```bash
node "<B>/scripts/validate-bypage-doc.mjs" "<D>" [--assets "<Project>/.planners/by-page.assets.json"]
```

- **DSH 侧栏模式（插件在场时）**：
  ```bash
  node "<W>/scripts/doc-surface.mjs" "<D>" --json
  ```
  读取回执里的 `surfacePath`（`<S>`）后调用 `review_open` 打开侧栏标签（同目录 `storyline.md` 另有独立子桶，互不覆写）。`doc-workbench/1` 由 `planners-review-core` 通过 `planners-doc-workbench/review-backend.json` 自动发现并桥接唤醒。第一次打开会为缺锚点的块（含所有 `H1`–`H6` 标题块）补写 `<!-- b:... -->` 并生成/更新 `by-page.assets.json`（`doc-assets/1`）。
- **Antigravity / 本地独立宿主模式（无 DSH 插件时）**：
  ```bash
  node "<W>/scripts/doc-workbench.mjs" "<D>" --session "<conversation_id>" --open
  # 后台启动会话租约唤醒监听（收到提交即输出 task + diff 并退出）
  node "<W>/scripts/doc-wait.mjs" "<D>" --session "<conversation_id>"
  ```
  工作台实行**单文档单活跃会话租约**（新会话接管时旧 `doc-wait` 干净退出且旧页面弹出接管提示；无活跃监听时提交降级到本地收件箱 `doc-inbox.mjs`）。长驻服务启动后通过 `GET /api/doc` 验证读出 `pages` / `blocks` 即可将 URL 交给用户，不在用户操作期间轮询。
- **统一标题块、交互与干净导出**：所有 `H1`–`H6` 标题与正文段落均带锚点可编辑/批注，支持左侧目录树拖拽整节搬运、`Alt+↑/↓` 调序、图片预览与换图、页末出处折叠；需要无锚点纯 Markdown 副本时运行 `node "<W>/scripts/doc-workbench.mjs" export "<D>" --clean [--out <clean.md>]`。

## 2. 接手批注与处理 `task.diff`

1. **取回任务**：
   - DSH：`node "<W>/scripts/doc-command.mjs" "<S>" tasks`
   - Antigravity：`doc-wait.mjs` 退出输出的 JSON 已包含 `task` 与 `diff`；无监听或离线时读 `.doc-workbench/by-page-<hash6>/inbox/`（`node "<W>/scripts/doc-inbox.mjs" list "<D>"` / `take "<D>"`）或 `GET /api/tasks`。
2. **先看 `task.diff`**：用户在工作台里直接增、删、改顺序后才提交批注时，`task` 会携带结构差异摘要（`diff`）。**先尊重人的最新页序与删增决定**，再围绕带锚点的块提交局部改稿，不恢复旧顺序。
3. **加锁、局部回写与完成**：
   - DSH：`claim <task_id>` → `patch`（stdin，仅 `replace` / `delete` / `insert_after` 三原语，含标题块）→ `complete <task_id>`。
   - 本地：`POST /api/task/claim` → `POST /api/patch` → `POST /api/task/complete`。
   - 正文与来源被修改后，在关闭前或交付前务必重跑 `validate-bypage-doc.mjs` 并通知 `planners-fact-check` 复核受影响页与整稿。
4. **待核对冲突（`conflicts`）**：双方同时改动同一块时，工作台跳过覆盖并保留两个版本，交由用户在界面裁决（`mine` / `model` / `discard`），不代人拍板。
5. **自动保存边界**：工作台无手动保存按钮；自动保存不等于授权交付给 `$planners-ppt-hell`。
