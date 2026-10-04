# 参考示例

> 示例中的技能名为虚构示意，实际技能名由步骤 1 动态探测确定。

## 示例 1: CLI 工具 — 按操作分组（含增强输出结构）

场景：批量文件操作工具，支持 copy、move、rename 三个子命令。

````markdown
# 批量文件操作工具 实现计划
**目标：** 实现支持 copy/move/rename 三个子命令的批量文件操作 CLI 工具
**范围边界：** 包含三个子命令的核心逻辑、错误处理、配置支持；不包含 GUI、远程文件系统
**输入依据：** `specs/file-ops/spec.md`, `specs/file-ops/test-spec.md`
**代码库上下文：** Node.js + TypeScript，已有 commander 参数解析模式，无已有实现
**分组策略：** 操作边界（按子命令分组）+ 横切关注点后置
**风险/假设：** 跨分区 move 依赖 OS 原子性保证（Linux/macOS 支持，Windows 需 fallback）

## 文件结构/影响面

| 类别 | 文件路径 | 职责说明 |
|------|----------|----------|
| 新增 | `src/index.ts` | CLI 入口与子命令路由 |
| 新增 | `src/types.ts` | 核心类型定义 |
| 新增 | `src/utils/fs.ts` | 文件系统工具层 |
| 新增 | `src/commands/copy.ts` | Copy 子命令 |
| 新增 | `src/commands/move.ts` | Move 子命令 |
| 新增 | `src/commands/rename.ts` | Rename 子命令 |
| 新增 | `src/config.ts` | 配置文件支持 |
| 测试 | `tests/commands/*.test.ts` | 各子命令单元测试 |
| 测试 | `tests/integration.test.ts` | 跨子命令集成测试 |
| 验证入口 | `npm test` | 测试运行命令 |

## 1. 核心结构与类型定义

涉及文件：`src/index.ts`, `src/types.ts`, `src/utils/fs.ts`
完成标志：CLI 入口可运行，`--help` 输出子命令列表

- [ ] 1.1 创建项目骨架与 CLI 入口（沿用项目已有的参数解析模式，子命令路由）
- [ ] 1.2 定义核心类型（FileOperation、OperationResult、配置结构）
- [ ] 1.3 实现文件系统工具层（路径解析、冲突检测、dry-run 支持），调用 <匹配的后端技能> 完成

## 2. Copy 子命令

涉及文件：`src/commands/copy.ts`, `tests/commands/copy.test.ts`
完成标志：copy 子命令单元测试全部通过

- [ ] 2.1 实现 copy 操作核心逻辑（单文件/批量、覆盖策略）
- [ ] 2.2 添加 copy 的 glob 模式匹配与过滤
- [ ] 2.3 测试 copy 操作（单元测试模式），调用 <匹配的测试技能> 技能完成（覆盖正常路径、冲突处理、dry-run）
  运行：`npm test -- --grep "copy"`
  预期：所有 copy 相关测试通过，覆盖正常/冲突/dry-run 场景
  失败时检查：测试输出中的断言错误信息，确认文件系统 mock 是否正确

## 3. Move 子命令

涉及文件：`src/commands/move.ts`, `tests/commands/move.test.ts`
完成标志：move 子命令单元测试全部通过

- [ ] 3.1 实现 move 操作核心逻辑（原子移动、跨分区处理）
- [ ] 3.2 添加 move 的回滚机制（批量失败时部分回滚）
- [ ] 3.3 测试 move 操作（单元测试模式），调用 <匹配的测试技能> 技能完成
  运行：`npm test -- --grep "move"`
  预期：所有 move 相关测试通过，含跨分区 fallback 场景
  失败时检查：跨分区测试是否正确模拟了不同文件系统

## 4. Rename 子命令

涉及文件：`src/commands/rename.ts`, `tests/commands/rename.test.ts`
完成标志：rename 子命令单元测试全部通过

- [ ] 4.1 实现 rename 操作核心逻辑（单文件/批量重命名）
- [ ] 4.2 添加 rename 的模式替换（正则、序号、日期模板）
- [ ] 4.3 测试 rename 操作（单元测试模式），调用 <匹配的测试技能> 技能完成
  运行：`npm test -- --grep "rename"`
  预期：所有 rename 相关测试通过
  失败时检查：正则模式替换的边界用例

## 5. 共享关注点

涉及文件：`src/errors.ts`, `src/logger.ts`, `src/config.ts`
完成标志：错误消息用户友好，配置文件可加载

- [ ] 5.1 添加统一错误处理与用户友好的错误消息
- [ ] 5.2 实现操作日志与进度报告
- [ ] 5.3 添加配置文件支持（默认配置、用户配置合并）

## 6. 集成验证

涉及文件：`tests/integration.test.ts`
完成标志：集成测试通过，CLI 端到端可用

- [ ] 6.1 测试跨子命令集成场景（API 集成测试模式），调用 <匹配的测试技能> 技能完成（覆盖组合操作、边界场景）
  运行：`npm test -- --grep "integration"`
  预期：组合操作场景全部通过
  失败时检查：子命令间共享状态是否正确隔离
- [ ] 6.2 验证 CLI 端到端流程（执行各子命令，检查输出与退出码）
  运行：`node dist/index.js copy ./src ./backup --dry-run`
  预期：dry-run 输出预期操作列表，退出码 0
  失败时检查：CLI 参数解析是否正确传递到子命令

## 待确认问题/阻塞项

无待确认项。

## 执行建议

组 2/3/4 可并行执行，组 5 在任意子命令完成后即可开始。
````

---

## 示例 2: 复杂后端系统 — 按模块分组（简洁格式）

场景：广告归因系统，包含数据采集、归因匹配、报表生成三个独立模块。示例省略计划头部和文件结构表（实际输出中必须包含）。

```markdown
## 1. 共享基础设施

涉及文件：`src/models/`, `src/utils/`, `migrations/`
完成标志：数据库迁移成功，共享工具层可导入

- [ ] 1.1 配置项目结构与依赖（数据库、消息队列、缓存）
- [ ] 1.2 创建共享数据模型（Event、Attribution、Campaign 实体与迁移）
- [ ] 1.3 实现公共工具层（ID 生成、时间处理、日志框架）

## 2. 数据采集模块 (data-collection)

涉及文件：`src/collection/`, `tests/collection/`
完成标志：事件接收端点可接受请求，单元测试通过

- [ ] 2.1 实现 SDK 事件接收端点（事件验证、去重）(API-001)
- [ ] 2.2 实现事件标准化处理器（多平台格式统一）(SVC-001)
- [ ] 2.3 实现事件持久化与消息发布（复用已有的消息发布抽象）
- [ ] 2.4 测试数据采集模块（单元测试模式），调用 <匹配的测试技能> 技能完成（含边界场景）
  运行：`npm test -- --grep "collection"`
  预期：所有采集模块测试通过
  失败时检查：事件去重逻辑和消息发布 mock

## 3. 归因匹配模块 (attribution-matching) [依赖: 2]

涉及文件：`src/attribution/`, `tests/attribution/`
完成标志：归因引擎单元测试通过

- [ ] 3.1 实现 last-click 归因引擎 (SVC-002)
- [ ] 3.2 实现 multi-touch 归因引擎 (SVC-002)
- [ ] 3.3 实现归因窗口管理（过期清理、窗口配置）
- [ ] 3.4 测试归因匹配引擎（单元测试模式），调用 <匹配的测试技能> 技能完成（含多种归因场景）

## 4. 报表生成模块 (reporting) [依赖: 3]

涉及文件：`src/reporting/`, `tests/reporting/`
完成标志：报表 API 可返回聚合数据

- [ ] 4.1 实现报表数据聚合服务（按 Campaign/渠道/时间维度）(SVC-003)
- [ ] 4.2 实现报表 API 端点（查询、过滤、导出）(API-002)
- [ ] 4.3 测试报表模块（单元测试模式），调用 <匹配的测试技能> 技能完成

## 5. 跨模块集成测试

涉及文件：`tests/integration/`
完成标志：全链路集成测试通过

- [ ] 5.1 测试事件采集→归因匹配→报表生成全链路（API 集成测试模式），调用 <匹配的测试技能> 技能完成
  运行：`npm run test:integration`
  预期：全链路场景通过，含消息传递验证
  失败时检查：模块间消息格式是否一致
- [ ] 5.2 测试异常场景（API 集成测试模式），调用 <匹配的测试技能> 技能完成（消息丢失、重复事件、归因冲突）
```

---

## 示例 3: 全栈单功能 — 按关注点分组（前端优先，简洁格式）

场景：登录页面，涉及前端表单、后端认证、数据库用户表、会话管理。示例省略计划头部和文件结构表（实际输出中必须包含）。

```markdown
## 1. 项目设置

涉及文件：`.env`, `package.json`
完成标志：依赖安装完成，环境变量可读取

- [ ] 1.1 配置认证相关依赖（JWT 库、密码哈希、会话存储）
- [ ] 1.2 配置环境变量（JWT 密钥、会话过期时间、OAuth 配置）

## 2. 登录页面（Mock 数据）

涉及文件：`src/pages/Login.tsx`, `src/store/auth.ts`, `src/router/guard.ts`
完成标志：登录页面可渲染，Mock 登录流程可走通

- [ ] 2.1 实现登录表单组件（输入验证、错误提示、Loading 状态），使用 Mock 认证响应
- [ ] 2.2 实现认证状态管理（Token 存储、自动刷新、登出清理），使用 Mock Token
- [ ] 2.3 实现路由守卫（未认证重定向、登录后跳转），使用 Mock 认证状态

## 3. 数据层

涉及文件：`src/models/User.ts`, `migrations/`, `src/repos/UserRepo.ts`
完成标志：User 表迁移成功，Repository CRUD 可用

- [ ] 3.1 创建 User 数据模型与迁移脚本（含密码哈希字段）
- [ ] 3.2 实现 User Repository（查询、创建、密码验证）

## 4. 认证服务

涉及文件：`src/services/auth.ts`, `src/services/jwt.ts`, `src/services/session.ts`
完成标志：认证服务单元测试通过

- [ ] 4.1 实现密码认证服务（登录验证、密码哈希比对），调用 <匹配的后端技能> 完成
- [ ] 4.2 实现 JWT Token 服务（签发、验证、刷新）
- [ ] 4.3 实现会话管理（创建、销毁、过期处理）

## 5. 安全与中间件

涉及文件：`src/middleware/auth.ts`, `src/middleware/security.ts`
完成标志：中间件可拦截未认证请求

- [ ] 5.1 实现认证中间件（Token 验证、路由保护）
- [ ] 5.2 添加安全防护（登录限流、CSRF 保护、密码强度校验）

## 6. API 端点与前后端集成

涉及文件：`src/routes/auth.ts`, `src/pages/Login.tsx`
完成标志：前端使用真实 API 完成登录流程

- [ ] 6.1 实现登录 API 端点（POST /auth/login）
- [ ] 6.2 实现 Token 刷新端点（POST /auth/refresh）
- [ ] 6.3 实现登出端点（POST /auth/logout）
- [ ] 6.4 替换前端 Mock 为真实 API 调用，验证全链路

## 7. 测试与验证

涉及文件：`tests/`
完成标志：所有测试通过，E2E 登录流程可走通

- [ ] 7.1 测试认证服务（单元测试模式），调用 <匹配的测试技能> 技能完成（覆盖正常登录、密码错误、账户锁定）
  运行：`npm test -- --grep "auth"`
  预期：认证服务测试全部通过
  失败时检查：密码哈希比对逻辑
- [ ] 7.2 测试 API 端点（API 集成测试模式），调用 <匹配的测试技能> 技能完成（含 Token 生命周期）
- [ ] 7.3 测试登录全链路流程（E2E 测试模式），调用 <匹配的测试技能> 技能完成（表单提交→认证→跳转→会话保持→登出）
  运行：`npx playwright test login.spec.ts`
  预期：E2E 测试通过，截图无异常
  失败时检查：Playwright trace 文件和网络请求日志
```

---

## 示例 4: 全栈功能 frontend-preview 模式 — 仅前端页面与 Mock 数据

场景：与示例 3 相同的登录功能，但使用 `--mode frontend-preview`，仅生成前端页面和 Mock 数据任务，快速验证 UI/UX 效果。

````markdown
# 登录功能 实现计划
**目标：** 实现登录页面的前端交互与视觉效果，使用 Mock 数据模拟后端响应
**模式：** frontend-preview — 仅包含前端页面与 Mock 数据层，排除后端服务、数据库、API 实现
**范围边界：** 包含登录表单、认证状态管理、路由守卫、Mock API 响应；不包含后端认证服务、数据库、JWT 实现
**输入依据：** `specs/login/spec.md`, `specs/login/interface-design.md`
**代码库上下文：** React + TypeScript + Tailwind CSS，Vite 构建，已有基础路由配置
**分组策略：** 技术层边界（脚手架 → Mock 层 → 共享组件 → 页面实现 → 验证）
**风险/假设：** Mock 数据基于接口规约设计，后续集成时需替换为真实 API 调用

## 文件结构/影响面

| 类别 | 文件路径 | 职责说明 |
|------|----------|----------|
| 新增 | `src/mocks/handlers.ts` | MSW 请求处理器（模拟认证 API） |
| 新增 | `src/mocks/data/auth.json` | Mock 认证响应数据 |
| 新增 | `src/mocks/browser.ts` | MSW 浏览器 worker 配置 |
| 新增 | `src/pages/Login.tsx` | 登录页面组件 |
| 新增 | `src/components/LoginForm.tsx` | 登录表单组件 |
| 新增 | `src/store/auth.ts` | 认证状态管理 |
| 修改 | `src/router/index.tsx` | 添加登录路由与守卫 |
| 验证入口 | `npm run dev` | 启动开发服务器查看页面 |

## 1. 项目依赖与 Mock 基础设施

涉及文件：`package.json`, `src/mocks/browser.ts`, `src/mocks/handlers.ts`, `src/mocks/data/auth.json`
完成标志：MSW 启动后可拦截 `/api/auth/*` 请求并返回 Mock 响应

- [ ] 1.1 配置 Mock 依赖（安装 MSW，初始化 service worker）
- [ ] 1.2 创建 Mock 数据文件（登录成功响应、Token 刷新响应、登录失败响应），注释标注对应接口规范路径 → specs/login/interface-design.md :: "POST /auth/login"
- [ ] 1.3 实现 MSW 请求处理器（拦截 POST /auth/login、POST /auth/refresh、POST /auth/logout） → specs/login/interface-design.md :: "认证接口"
- [ ] 1.4 验证 Mock 服务可正常拦截请求（启动开发服务器，在控制台确认 MSW 激活）
  运行：启动开发服务器，打开浏览器控制台
  预期：控制台输出 `[MSW] Mocking enabled`，fetch `/api/auth/login` 返回 Mock 数据
  失败时检查：MSW service worker 是否正确注册，public 目录下是否有 mockServiceWorker.js

## 2. 共享 UI 组件

涉及文件：`src/components/LoginForm.tsx`, `src/components/FormInput.tsx`
完成标志：表单组件可独立渲染，输入验证反馈正常

- [ ] 2.1 实现表单输入组件（标签、输入框、错误提示、Tailwind 样式） → specs/login/spec.md :: "LoginForm.email"
- [ ] 2.2 实现登录表单组件（邮箱/密码输入、客户端验证、提交按钮、Loading 状态） → specs/login/spec.md :: "LoginForm.submit", specs/login/prototype.html :: "PAGE-001@submitting"

## 3. 登录页面与状态管理

涉及文件：`src/pages/Login.tsx`, `src/store/auth.ts`, `src/router/index.tsx`
完成标志：登录页面可渲染，Mock 登录流程可走通（输入→提交→跳转）

- [ ] 3.1 实现认证状态管理（Token 存储、登录/登出 action、认证状态查询），使用 Mock Token → specs/login/spec.md :: "状态流转"
- [ ] 3.2 实现登录页面（组合表单组件、调用 Mock API、处理成功/失败响应、Tailwind 布局） → specs/login/spec.md :: "E-LF-01", specs/login/prototype.html :: "PAGE-001@default"
- [ ] 3.3 实现路由守卫（未认证重定向到登录页、登录后跳转回原页面），使用 Mock 认证状态 → specs/login/spec.md :: "页面生命周期与系统事件"

## 4. 前端验证

涉及文件：无新增
完成标志：所有页面交互流程走通，视觉效果符合预期

- [ ] 4.1 验证登录页面渲染与样式（启动开发服务器，检查页面布局、响应式适配、Tailwind 样式）
  运行：`npm run dev`，访问 `/login`
  预期：登录表单居中显示，输入框和按钮样式正确，移动端适配正常
  失败时检查：Tailwind 配置是否正确加载，组件 className 是否生效
- [ ] 4.2 验证登录交互流程（输入验证→提交→Loading→成功跳转 / 失败提示）
  运行：在登录页输入测试账号，点击登录
  预期：Loading 状态显示，Mock 登录成功后跳转到首页；输入错误密码时显示错误提示
  失败时检查：MSW handler 是否正确匹配请求，状态管理是否正确更新
- [ ] 4.3 验证路由守卫（未登录访问受保护页面→重定向到登录页→登录后跳回）
  运行：清除 Token 后直接访问 `/dashboard`
  预期：自动跳转到 `/login`，登录成功后跳回 `/dashboard`
  失败时检查：路由守卫的认证状态判断逻辑

## 待确认问题/阻塞项

无待确认项。

## 执行建议

组 1 完成后，组 2 和组 3.1 可并行。组 4 在组 3 全部完成后执行。

## 后续衔接
**当前模式：** frontend-preview — 已覆盖前端页面、Mock 数据层、路由与状态管理
**未覆盖层：** 后端认证服务、数据库 User 模型、JWT/会话管理、安全中间件
**建议后续：** 使用 `--mode full` 或 `--mode backend-only` 补全后端实现，再执行集成任务替换 Mock
**衔接点：** 将 `src/mocks/handlers.ts` 中的 Mock 响应替换为真实 API 调用，移除 MSW 开发依赖
````
