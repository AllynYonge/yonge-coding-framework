---
name: preferences-schema
description: pmcoder-poc 的 EXTEND.md 字段说明
---

# 偏好配置字段

## 字段表

| 字段 | 类型 | 默认值 | 等价环境变量 | 说明 |
|------|------|--------|--------------|------|
| `version` | 整数 | `1` | — | 配置格式版本，写在第一行。不是 1 时执行器报错 |
| `library_dir` | 字符串 \| null | `~/.yonge/.yonge-skills/pmcoder-poc/library` | `PMCODER_POC_LIBRARY_DIR` | 验证库位置，写绝对路径或以 `~` 开头的路径。改位置前先用 `library migrate` 迁移已有存档 |

`null` 表示未设置，使用默认值列的值。

## 最小示例

可直接使用默认验证库。需要固定位置时，在项目或用户主目录的 `.yonge/.yonge-skills/pmcoder-poc/EXTEND.md` 写入配置，项目文件优先。仅指定配置版本的示例：

```yaml
---
version: 1
---
```

## 常见覆盖示例

把验证库放进同步盘或团队共享目录：

```yaml
---
version: 1
library_dir: ~/Documents/poc-library
---
```

## 密钥

实验用到的密钥写在各主题的 `.pmcoder/poc/{主题}/.env`。

## 写法限制

执行器只接受以下写法，其余情况直接报错，不会被静默忽略：

- 开头 YAML 的 `version` 必须是整数 1
- 字段值只能是字符串或 `null`，不支持数组和嵌套对象
- 密钥类字段（`*_api_key`、`*_secret`、`*_token`、`*_password` 等）直接报错
- 路径不能是相对路径

其它说明：

- 未知字段会在命令输出的 `warnings` 中提示，并被忽略
- 开头 YAML 之后的正文不参与解析
- 优先级：`--library` 参数 > EXTEND.md > 进程环境变量 > 项目 `.env` > 用户 `.env` > 默认值。EXTEND.md 写了 `library_dir` 时，环境变量 `PMCODER_POC_LIBRARY_DIR` 不生效
