# 产物快照

每个变更保存 schema 和 artifacts。命名模板与 Auto 以实例 ID 为键，路径映射和额外的文件以相对路径为键。每项保存唯一 output 及直接前置路径 deps。保留适用的 required、skill、template、instruction、validate。依赖不得越界、有环或覆盖保留文件。

Auto 实例保留 reason、consumer、注册类型 type、选定来源 source 和适用的 unit。将占位符展开到 output。顶层 decisions 只记录语义条件判断。修订摘要只绑定已编译清单与判断。

已有历史记录保留在原目录。列表隔离不支持的格式，验收须有有效的内联清单。模板、注册表和候选条件由项目或安装包提供。
