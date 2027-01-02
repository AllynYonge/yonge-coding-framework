# 任务计划示例

以下示例可直接用作任务清单。受管计划写在变更目录的 `plan.md`，用 `truss tool plan check-plan <变更目录>` 校验。

## CLI：共享验证依据

```markdown
# 让配置检查支持 YAML 注释

- [ ] 1. 使用项目的 YAML 库读取配置，保留引号中的井号。
- [ ] 2. 补充合法输入与语法错误的回归测试。

## 验证

运行 npm test；含注释的配置应正常读取，非法 YAML 返回非零退出码与文件位置。
```

## 框架重构：分组与文件边界

```markdown
# 统一配置来源

共享约束：保持命令行参数、配置文件格式与退出码兼容（关联模式：`cli-automation-contract`）；公共读取器统一维护在 `src/config.ts`，按「CLI 参数 > 环境变量 > 配置文件 > 默认值」优先级合并。

## 1. 公共读取器

- [ ] 1.1 实现并测试读取器
  文件：src/config.ts, tests/config.test.ts
  验证：运行 `npm test -- tests/config.test.ts`，覆盖四级优先级、引号内 `#` 保留与缺必填项报错。

## 2. 接入 [依赖: 1]

- [ ] 2.1 接入 CLI
  文件：src/cli.ts
  依赖：无（可并行）
- [ ] 2.2 接入预览工具
  文件：src/preview.ts
  依赖：无（可并行）
- [ ] 2.3 比较两个入口的结果，更新使用说明
  依赖：2.1, 2.2
  文件：README.md

## 验证

运行 npm test；同一份配置传给两个入口，输出的生效值相同。缺失必填项时均报告字段名。
```

## 业务系统：需要精确定位时增加引用

```markdown
## 1. 退款结果页

- [ ] 1.1 实现退款状态显示
  文件：src/refund.tsx, tests/refund.test.tsx
  引用：units/order-view-refund/spec.md :: "Refund.status", testcase.md :: "TC-ST.1"
  验证：运行组件测试，处理中状态禁用重复提交。
- [ ] 1.2 还原结果页并检查交互
  依赖：1.1
  引用：units/order-view-refund/prototype.html :: "PAGE-001@pending"
  验证：按约定视口对照原型，确认状态可读、操作无重叠。
```
