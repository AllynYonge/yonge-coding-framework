# 变更命令契约

创建时按 schema 选择输入。命名模板用 --include 选 ID，路径映射直接提供文件依赖，Auto 等待 change schema 提交完整定义。

change show 返回已选 artifacts、运行时 dependencies 和进度。活跃命名模板另返 candidates 供重判条件。scope 按当前模板核对必需项与依赖，模板缺失时报 SCHEMA 并指出路径。拒绝调整时保持文件原样。

Auto 的 change schema 接受按 ID 声明的依赖或已编译的文件依赖。修订同时提交上次查询的 schemaRevision，冲突报 CONFLICT。缺语义判断报 SCHEMA_DECISION，必需类型缺失报 ARTIFACT_REQUIRED。验收与发布共用快照并重判实际路径。
