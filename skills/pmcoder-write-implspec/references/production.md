# 在原型中复用生产组件

仅当项目提供静态渲染命令时使用。单元目录的 `components.json` 按组件名记录源码和渲染结果，路径相对项目根目录。

```json
{"card":{"files":["src/Card.tsx"],"html":"dist/card.html"}}
```

在原型中用 `data-production="card"` 标出位置。将 `config` 设为映射文件的绝对路径，从项目根目录执行以下命令，末尾换成项目实际的渲染命令。

```sh
node "$SKILL_DIR/scripts/production.mjs" "$SCHEMA_DIR" "$config" npm run render:components
```

源码或静态 HTML 变化后重新渲染。直接构建时附加 `--components "$config"`，动态工作流的 advance 会自动读取映射。检查独立 HTML 的视觉和布局，交互行为在运行中的应用里验证。
