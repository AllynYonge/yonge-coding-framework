# 本地视频混剪示例

用户创建工程、编排卡槽、填入素材并导出 MP4。这个示例只包含 PMCoder 工作区产物，不含应用源码。

打开[单元索引](.pmcoder/specs/index.md)可以查看两个页面的原型和两个服务的主规范。[首次交付](.pmcoder/changes/archive/2026-12-28-local-video-mixer-mvp/change.md)记录了基础流程，[工程重命名与复制](.pmcoder/changes/archive/2026-12-28-project-rename-copy/change.md)展示了如何用增量规范修订已有单元。

## 目录

| 路径 | 内容 |
|---|---|
| [AGENTS.md](AGENTS.md) | `pmcoder init` 写入的宿主指引 |
| [.pmcoder/config.yaml](.pmcoder/config.yaml) | 项目默认 Schema、验收规则与检查入口 |
| [.pmcoder/schemas/](.pmcoder/schemas) | 初始化补齐的 `default` 与五份场景预设 |
| [.pmcoder/specs/](.pmcoder/specs) | 单元索引、接口契约、数据模型与四个单元的主规范 |
| [.pmcoder/knowledge/](.pmcoder/knowledge) | 有实测依据的项目经验 |
| [.pmcoder/changes/archive/](.pmcoder/changes/archive) | 两份已发布变更的产物、计划与证据 |
| [.pmcoder/checks/specs.mjs](.pmcoder/checks/specs.mjs) | 项目检查入口，核对规范与知识文档 |

## 命令

在 PMCoder 仓库根目录执行下面的命令。先查看归档目标，再对照当前工程数据服务的重命名规则和引入该规则的变更。

```sh
node bin/pmcoder.mjs change list --root examples/video-mixer
node bin/pmcoder.mjs change show project-rename-copy --root examples/video-mixer
node bin/pmcoder.mjs context 重命名工程 --source spec --root examples/video-mixer
node bin/pmcoder.mjs context 重命名工程 --change project-rename-copy --root examples/video-mixer
node bin/pmcoder.mjs context 渲染中 --source knowledge --root examples/video-mixer
```

核对影响范围和已有验收证据时，`--root` 指向示例项目。

```sh
node bin/pmcoder.mjs check --change project-rename-copy --root examples/video-mixer
```

校验链接、索引和四个活跃单元时，专项工具的 `--root` 指向规范工作区。

```sh
node bin/pmcoder.mjs tool main check-specs --root examples/video-mixer/.pmcoder
node bin/pmcoder.mjs tool architecture check-baseline --root examples/video-mixer/.pmcoder
```
