# PMCoder 交付清单

依据 change.md 与已确认的 Q1–Q22，使用 Node.js 24，在独立项目执行 npm test 和安装验收。核对现有专业能力与调用路径。

- [x] 1. 宿主受管入口与专业方法分发
  文件：lib/hosts.mjs, test/hosts.test.mjs
  依赖：无（可并行）
- [x] 2. 知识与有效规范动态检索
  文件：lib/context.mjs, test/context.test.mjs
  依赖：无（可并行）
- [x] 3. 六领域能力声明与按动作加载
  文件：skills/, lib/skills.mjs, test/skills.test.mjs
  依赖：无（可并行）
- [x] 4. 变更管理、影响分析、证据绑定和发布
  文件：bin/, lib/gate.mjs, lib/changes.mjs, lib/project.mjs, test/cli.test.mjs, package.json
  依赖：无（可并行）
- [x] 5. 全局安装、使用入口、场景验收及独立复核
  依赖：1, 2, 3, 4

## 验证记录

Node.js 24 下 npm test 覆盖根提交、基线校验、按检查复用证据、独立复核批次、并行发布、指引发现与软链安装。测试结果见 change.md 中 npm:test 对应的验收日志。仓库同步及专项工具验证使用 sync-skills.mjs --test。独立安装 npm 包后对四个宿主分别单装 18 个动作，核实主技能资料、专业方法、更新与诊断。跨宿主模型自然语言调用质量和成本尚待在统一模型环境中测量。
