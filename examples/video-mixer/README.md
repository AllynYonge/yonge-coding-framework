# 本地视频混剪示例

用户创建工程、编排卡槽、填入素材并导出 MP4。打开[单元索引](.pmcoder/specs/index.md)可以查看两个页面的原型和两个服务的主规范。[首次交付](.pmcoder/changes/archive/2026-10-25-local-video-mixer-mvp/change.md)记录了基础流程，[工程重命名与复制](.pmcoder/changes/archive/2026-10-25-project-rename-copy/change.md)展示了如何用增量规范修订已有单元。

在 PMCoder 仓库根目录执行下面的命令。先查看归档目标，再对照当前工程数据服务的重命名规则和引入该规则的变更。

```sh
node bin/pmcoder.mjs change list --root examples/video-mixer
node bin/pmcoder.mjs change show project-rename-copy --root examples/video-mixer
node bin/pmcoder.mjs context 重命名工程 --source spec --root examples/video-mixer
node bin/pmcoder.mjs context 重命名工程 --change project-rename-copy --root examples/video-mixer
```

校验链接、索引和四个活跃单元时，专项工具的 `--root` 指向规范工作区。

```sh
node bin/pmcoder.mjs tool main check-specs --root examples/video-mixer/.pmcoder
node bin/pmcoder.mjs tool architecture check-baseline --root examples/video-mixer/.pmcoder
```
