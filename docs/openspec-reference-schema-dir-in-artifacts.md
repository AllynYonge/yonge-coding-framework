# 在 artifact 里引用 schema 目录路径

> OpenSpec 2.4.1 的 `yonge` 分支支持工件指令的 `schemaDir` 字段。以实际指令输出为准。详见「方式四」。

## 路径解析规则

看 `ArtifactSchema` 的边界就清楚：

- `instruction` 是纯文本透传。`substituteVariables()` 在整个 artifact 链路上一次都没被调用（它只存在于 `src/core/archive-outputs/`）。
- `template` 相对于当前 schema 的 `templates/` 解析，`loadTemplateFromDir()` 检查路径边界。
- 工件指令通过 `schemaDir` 给出目录；归档脚本中的 `{schemaDir}` 由 CLI 展开。

## 四种可行方式

### 方式一：`instruction` 里让 agent 自己查（最稳）

```yaml
artifacts:
  - id: specs
    instruction: |
      本 schema 自带参考材料在 schema 目录下的 `reference/` 里。先定位 schema 目录：
      ```bash
      openspec schema which pmcoder-spec-driven --json
      ```
      读其中的 `path` 字段，再按需读取 `<path>/reference/*.md`。
```

`schemaWhichCommand()` 的 `--json` 输出（实跑）：

```json
{
  "name": "spec-driven",
  "source": "package",
  "path": "/path/to/schemas/spec-driven",
  "shadows": []
}
```

好处是自动适配三级解析（项目级 / 用户级 / 包内置），schema 被 fork 到别处也不失效。代价是多一次命令调用。

### 方式二：写进 `config.yaml` 的 `context`

路径在项目里稳定时，直接当项目事实注入：

```yaml
# openspec/config.yaml
context: |
  本项目使用自建 schema：openspec/schemas/pmcoder-spec-driven/
  其中 reference/ 存放写作规范，按需读取。
```

这是 `context` 的正当用法——它专门负责注入项目背景事实，且默认对所有工件生效。缺点是把目录位置写死，schema 换成用户级或包内置时失效。

### 方式三：模板里写相对路径 + 说明基准

`template` 从 schema 的 `templates/` 加载，所以模板里可以标注相对于 schema 目录的路径：

```markdown
<!-- templates/specs.md -->
<!-- 参考材料：schema 目录下的 reference/writing-rules.md -->
```

这里不会有任何机制把它解析成绝对路径，纯属提示。要么配合方式一使用，要么前提是 agent 已知 schema 目录。

### 方式四：使用工件指令的 `schemaDir`（推荐）

每个 artifact 的指令信封现在都会带一个 `<schemaDir>` 块，内容是当前生效 schema 目录的绝对路径：

```xml
<schemaDir>
/path/to/openspec/schemas/pmcoder-spec-driven
</schemaDir>
```

`--json` 模式下对应顶层字段 `schemaDir`：

```json
{
  "artifactId": "proposal",
  "schemaName": "pmcoder-spec-driven",
  "schemaDir": "/path/to/openspec/schemas/pmcoder-spec-driven",
  "changeDir": "…"
}
```

直接在 `instruction` 里指路即可：

```yaml
artifacts:
  - id: specs
    instruction: |
      参考材料在 schema 目录的 reference/ 下。
      从 <schemaDir> 块读取目录，再按需读 reference/*.md。
```

目录来自变更实际使用的预设或 schema，支持项目、用户和内置目录。

实现要点（供改造或排查参考）：

| 位置 | 改动 |
|:---|:---|
| `ArtifactInstructions` | `schemaDir: string` |
| `generateInstructions()` | 直接返回加载模板所用的 `context.schemaDir` |
| `printInstructionsText()` | 在 `<task>` 之后、`<project_context>` 之前渲染块 |
| `ENVELOPE_TAGS`（`references.ts`） | 必须加入 `'schemaDir'`，否则内容里的 `</schemaDir>` 不会中和 |

最后一条容易漏：新建信封块的同时不同步扩充 `ENVELOPE_TAGS`，等于给 repo 内可控文本开了一个伪造信封的口子。

**为什么不叫 `<schema>`：** 这个名字会和 XML Schema 的根元素 `\<schema xmlns="...">` 撞车。`escapeEnvelopeTags()` 的取舍就是只中和固定词汇、不无脑转义尖括号，一旦 `schema` 进入白名单，任何写 XML Schema 文档的仓库内容都会被错误转义。`schemaDir` 是 OpenSpec 专有词，不撞任何常见格式，而且与 JSON 字段同名，两个输出面口径一致。

## 选型速查

| 场景 | 选哪个 |
|:---|:---|
| 工件指令提供目录 | 方式四（`<schemaDir>` / `schemaDir`） |
| 按名称查询独立 schema | 方式一（`schema which --json`） |
| 路径固定、希望内容直接进提示词 | 方式二（`config.yaml` 的 `context`） |
| 只想给作者留个线索 | 方式三（模板注释） |

预设可包含同名 schema，应以本次变更返回的目录为准。
