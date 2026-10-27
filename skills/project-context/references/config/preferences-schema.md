---
name: preferences-schema
description: project-context 的 EXTEND.md 字段说明
---

# 偏好配置字段

## 字段表

| 字段 | 类型 | 默认值 | 等价环境变量 | 说明 |
|------|------|--------|--------------|------|
| `version` | 整数 | `1` | — | 配置格式版本。高于技能支持的版本时报错 |
| `directories` | 字符串列表 | 无（必填） | — | 要索引的目录。相对路径按项目根目录（`--root`，默认当前目录）解析，项目外的目录写绝对路径或以 `~` 开头的路径；必须是已存在的目录。目录可以互相嵌套，重叠部分只索引一次 |
| `embedding.model` | 字符串 \| null | `qllama/bge-m3:q4_k_m` | — | Ollama 中的向量模型名。更换后，下一次 hybrid 检索会给所有片段重新生成向量 |
| `embedding.url` | 字符串 \| null | `http://127.0.0.1:11434` | — | Ollama 服务地址 |
| `embedding.min_similarity` | 数字 \| null | `0.35` | — | 余弦相似度低于此值的向量候选不参与排序。默认值按 bge-m3 设定，换模型后根据实际检索结果调整 |

`null` 表示未设置，使用默认值列的值。本技能没有等价环境变量，优先级为：CLI 参数 > EXTEND.md > 内置默认值。

## 最小示例

最少写这些就能运行：

```yaml
---
version: 1
directories:
  - openspec/specs/knowledge
---
```

## 常见覆盖示例

同时检索主规范和项目外的设计文档：

```yaml
---
version: 1
directories:
  - openspec/specs/knowledge
  - openspec/specs/features
  - ~/Documents/design-docs
---
```

## 密钥

本技能的配置不涉及密钥。

## 索引位置

索引固定为 `<项目根目录>/.yonge/.yonge-skills/.project-context/index.db`，每个项目一份。EXTEND.md 保存在用户级时，`directories` 里的相对路径也按当前项目解析。该目录下自动生成的 `.gitignore` 会忽略索引文件，项目级 EXTEND.md 可以提交到仓库。

## 写法限制

解析器只支持 YAML 的一个子集。以下写法会直接报错，不会被静默忽略：

- flow 映射（`{a: 1}`）、多行字符串（`|` / `>`）、锚点与别名
- Tab 缩进、同层缩进不一致、重复的键
- 密钥类字段（`*_api_key`、`*_secret`、`*_token`、`*_password` 等）

其它说明：

- `directories` 用逐行 `- item`，或行内 `[a, b]`
- 值可以带引号也可以不带；`null`、`~`、留空都表示未设置
- 未加引号的值里，空格后的 `#` 起算注释
- 未知字段会给出警告并被忽略，警告出现在检索输出的 `config.warnings` 中
- front matter 之后的正文不参与解析
