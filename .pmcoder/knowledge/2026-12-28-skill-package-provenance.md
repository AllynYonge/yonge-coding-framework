---
doc_type: knowledge
title: 验证技能安装包的资料来源
domain: engineering
tags: [pitfall, npm, distribution]
component: [pmcoder, pmcoder-architecture]
language: javascript
status: active
created: 2026-12-28
evidence: [test/skills.test.mjs, lib/skills.mjs, package.json]
---

# 技能安装包的资料来源

## 背景

M3 · 技能分发。源码仓库与 npm 包都可能含有同一份通用文档的实体副本。安装器依据技能根目录的 `.pmcoder-files.json` 判定哪些文件由同步生成。

## 要点

发布包需要同时包含实体副本和对应的摘要索引。按目录选择 references 等资源时，技能根目录的索引须单独纳入 npm 的 files 清单。检查文件内容之外，还要核对解析后的来源路径。

## 示例

在装好依赖的仓库根目录使用 Node.js 24 验证打包内容与四宿主分发。解包目录复用本地依赖。

```sh
set -eu
d=$(mktemp -d)
pkg=$(npm pack --silent --pack-destination "$d")
tar -xzf "$d/$pkg" -C "$d"
ln -s "$PWD/node_modules" "$d/package/node_modules"
PMCODER_TEST_PACKAGE="$d/package" node --test test/skills.test.mjs
(cd "$d/package" && node --input-type=module -e '
import assert from "node:assert/strict"
import { join } from "node:path"
import { assets, skillsRoot } from "./lib/skills.mjs"
const path = "references/artifact-scope.md"
assert.equal(assets("architecture").get(path), join(skillsRoot, "pmcoder", path))')
```

## 踩坑记录

漏打摘要索引时，同路径副本会被视为自有资料。仅比较文档字节无法发现来源差异，源码与解包目录中的资料枚举顺序也可能不同。

## 适用边界

适用于使用摘要区分自有文件和受管副本的技能。独立安装的依赖完整性需另验。
