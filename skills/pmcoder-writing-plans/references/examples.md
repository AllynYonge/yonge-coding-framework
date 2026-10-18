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

- [ ] 1.1 定义核心类型（FileOperation、OperationResult、配置结构）
  文件：`src/types.ts`
  依赖：无（可并行）
  引用：specs/file-ops/spec.md :: "核心数据结构"
- [ ] 1.2 创建项目骨架与 CLI 入口（沿用项目已有的参数解析模式，注册子命令路由）
  文件：`src/index.ts`
  依赖：1.1
  引用：specs/file-ops/spec.md :: "CLI 入口与参数"
- [ ] 1.3 实现文件系统工具层（路径解析、冲突检测、dry-run 支持、glob 模式匹配与过滤）
  文件：`src/utils/fs.ts`
  依赖：1.1
  引用：specs/file-ops/spec.md :: "文件系统工具"
  技能：<匹配的后端技能>

## 2. Copy 子命令 [依赖: 1]

涉及文件：`src/commands/copy.ts`, `tests/commands/copy.test.ts`
完成标志：copy 子命令单元测试全部通过

- [ ] 2.1 实现 copy 子命令完整逻辑（单文件/批量复制、覆盖策略、glob 过滤与 dry-run 调用）
  文件：`src/commands/copy.ts`
  依赖：无（可并行）
  引用：specs/file-ops/spec.md :: "Copy 子命令"
- [ ] 2.2 测试 copy 操作（单元测试模式，覆盖正常路径、冲突处理、dry-run）
  文件：`tests/commands/copy.test.ts`
  依赖：2.1
  引用：specs/file-ops/test-spec.md :: "TC-COPY"
  技能：<匹配的测试技能>
  验证：运行 `npm test -- --grep "copy"`，预期所有 copy 相关测试通过；失败时检查测试输出中的断言错误信息并确认文件系统 mock 是否正确

## 3. Move 子命令 [依赖: 1]

涉及文件：`src/commands/move.ts`, `tests/commands/move.test.ts`
完成标志：move 子命令单元测试全部通过

- [ ] 3.1 实现 move 子命令完整逻辑（原子移动、跨分区处理、批量失败时部分回滚机制）
  文件：`src/commands/move.ts`
  依赖：无（可并行）
  引用：specs/file-ops/spec.md :: "Move 子命令"
- [ ] 3.2 测试 move 操作（单元测试模式，含跨分区 fallback 与回滚场景）
  文件：`tests/commands/move.test.ts`
  依赖：3.1
  引用：specs/file-ops/test-spec.md :: "TC-MOVE"
  技能：<匹配的测试技能>
  验证：运行 `npm test -- --grep "move"`，预期所有 move 相关测试通过；失败时检查跨分区测试是否正确模拟了不同文件系统

## 4. Rename 子命令 [依赖: 1]

涉及文件：`src/commands/rename.ts`, `tests/commands/rename.test.ts`
完成标志：rename 子命令单元测试全部通过

- [ ] 4.1 实现 rename 子命令完整逻辑（单文件/批量重命名、正则/序号/日期模板模式替换）
  文件：`src/commands/rename.ts`
  依赖：无（可并行）
  引用：specs/file-ops/spec.md :: "Rename 子命令"
- [ ] 4.2 测试 rename 操作（单元测试模式）
  文件：`tests/commands/rename.test.ts`
  依赖：4.1
  引用：specs/file-ops/test-spec.md :: "TC-RENAME"
  技能：<匹配的测试技能>
  验证：运行 `npm test -- --grep "rename"`，预期所有 rename 相关测试通过；失败时检查正则模式替换的边界用例

## 5. 共享关注点 [依赖: 2, 3, 4]

涉及文件：`src/errors.ts`, `src/logger.ts`, `src/config.ts`
完成标志：错误消息用户友好，配置文件可加载

- [ ] 5.1 实现统一错误处理与用户友好的错误消息
  文件：`src/errors.ts`
  依赖：无（可并行）
  引用：specs/file-ops/spec.md :: "错误处理"
- [ ] 5.2 实现操作日志与进度报告
  文件：`src/logger.ts`
  依赖：无（可并行）
  引用：specs/file-ops/spec.md :: "日志与输出"
- [ ] 5.3 实现配置文件支持（默认配置、用户配置合并）
  文件：`src/config.ts`
  依赖：无（可并行）
  引用：specs/file-ops/spec.md :: "配置文件"

## 6. 集成验证 [依赖: 5]

涉及文件：`tests/integration.test.ts`, `src/index.ts`
完成标志：集成测试通过，CLI 端到端可用

- [ ] 6.1 测试跨子命令集成场景（API 集成测试模式，覆盖组合操作、边界场景）
  文件：`tests/integration.test.ts`
  依赖：无（可并行）
  引用：specs/file-ops/test-spec.md :: "TC-INTEGRATION"
  技能：<匹配的测试技能>
  验证：运行 `npm test -- --grep "integration"`，预期组合操作场景全部通过；失败时检查子命令间共享状态是否正确隔离
- [ ] 6.2 验证 CLI 端到端流程（执行各子命令，检查输出与退出码）
  文件：`src/index.ts`, `src/commands/copy.ts`, `src/commands/move.ts`, `src/commands/rename.ts`
  依赖：6.1
  验证：运行 `node dist/index.js copy ./src ./backup --dry-run`，预期 dry-run 输出预期操作列表且退出码为 0；失败时检查 CLI 参数解析是否正确传递到子命令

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

涉及文件：`package.json`, `src/models/entities.ts`, `migrations/001_init.sql`, `src/utils/common.ts`
完成标志：数据库迁移成功，共享工具层可导入

- [ ] 1.1 配置项目结构与依赖（数据库、消息队列、缓存）
  文件：`package.json`, `src/config/infra.ts`
  依赖：无（可并行）
- [ ] 1.2 创建共享数据模型（Event、Attribution、Campaign 实体与迁移）
  文件：`src/models/entities.ts`, `migrations/001_init.sql`
  依赖：1.1
  引用：specs/data-model.md :: "核心实体定义"
- [ ] 1.3 实现公共工具层（ID 生成、时间处理、日志框架）
  文件：`src/utils/common.ts`
  依赖：1.1
  引用：specs/architecture.md :: "公共工具层"

## 2. 数据采集模块 (data-collection) [依赖: 1]

涉及文件：`src/collection/endpoint.ts`, `src/collection/normalizer.ts`, `src/collection/publisher.ts`, `tests/collection/collection.test.ts`
完成标志：事件接收端点可接受请求，单元测试通过

- [ ] 2.1 实现事件标准化处理器（多平台格式统一）(SVC-001)
  文件：`src/collection/normalizer.ts`
  依赖：无（可并行）
  引用：specs/collection/spec.md :: "SVC-001"
- [ ] 2.2 实现事件持久化与消息发布（复用已有的消息发布抽象）
  文件：`src/collection/publisher.ts`
  依赖：无（可并行）
  引用：specs/collection/spec.md :: "事件持久化"
- [ ] 2.3 实现 SDK 事件接收端点（事件验证、去重，调用标准化与发布服务）(API-001)
  文件：`src/collection/endpoint.ts`
  依赖：2.1, 2.2
  引用：specs/collection/api.md :: "API-001"
- [ ] 2.4 测试数据采集模块（单元测试模式，含边界场景）
  文件：`tests/collection/collection.test.ts`
  依赖：2.1, 2.2, 2.3
  引用：specs/collection/test-spec.md :: "TC-COLLECTION"
  技能：<匹配的测试技能>
  验证：运行 `npm test -- --grep "collection"`，预期所有采集模块测试通过；失败时检查事件去重逻辑和消息发布 mock

## 3. 归因匹配模块 (attribution-matching) [依赖: 2]

涉及文件：`src/attribution/last-click.ts`, `src/attribution/multi-touch.ts`, `src/attribution/window.ts`, `tests/attribution/attribution.test.ts`
完成标志：归因引擎单元测试通过

- [ ] 3.1 实现归因窗口管理（过期清理、窗口配置）
  文件：`src/attribution/window.ts`
  依赖：无（可并行）
  引用：specs/attribution/spec.md :: "归因窗口管理"
- [ ] 3.2 实现 last-click 归因引擎 (SVC-002)
  文件：`src/attribution/last-click.ts`
  依赖：3.1
  引用：specs/attribution/spec.md :: "SVC-002"
- [ ] 3.3 实现 multi-touch 归因引擎 (SVC-002)
  文件：`src/attribution/multi-touch.ts`
  依赖：3.1
  引用：specs/attribution/spec.md :: "SVC-002"
- [ ] 3.4 测试归因匹配引擎（单元测试模式，含多种归因场景）
  文件：`tests/attribution/attribution.test.ts`
  依赖：3.2, 3.3
  引用：specs/attribution/test-spec.md :: "TC-ATTRIBUTION"
  技能：<匹配的测试技能>
  验证：运行 `npm test -- --grep "attribution"`，预期归因测试全部通过；失败时检查归因窗口过期边界条件

## 4. 报表生成模块 (reporting) [依赖: 3]

涉及文件：`src/reporting/aggregator.ts`, `src/reporting/endpoint.ts`, `tests/reporting/reporting.test.ts`
完成标志：报表 API 可返回聚合数据

- [ ] 4.1 实现报表数据聚合服务（按 Campaign/渠道/时间维度）(SVC-003)
  文件：`src/reporting/aggregator.ts`
  依赖：无（可并行）
  引用：specs/reporting/spec.md :: "SVC-003"
- [ ] 4.2 实现报表 API 端点（查询、过滤、导出）(API-002)
  文件：`src/reporting/endpoint.ts`
  依赖：4.1
  引用：specs/reporting/api.md :: "API-002"
- [ ] 4.3 测试报表模块（单元测试模式）
  文件：`tests/reporting/reporting.test.ts`
  依赖：4.1, 4.2
  引用：specs/reporting/test-spec.md :: "TC-REPORTING"
  技能：<匹配的测试技能>
  验证：运行 `npm test -- --grep "reporting"`，预期报表聚合与过滤测试全部通过；失败时检查时间维度聚合时区处理

## 5. 跨模块集成测试 [依赖: 4]

涉及文件：`tests/integration/pipeline.test.ts`, `tests/integration/fault.test.ts`
完成标志：全链路集成测试通过

- [ ] 5.1 测试事件采集→归因匹配→报表生成全链路（API 集成测试模式）
  文件：`tests/integration/pipeline.test.ts`
  依赖：无（可并行）
  引用：specs/test-spec.md :: "TC-E2E-PIPELINE"
  技能：<匹配的测试技能>
  验证：运行 `npm run test:integration`，预期全链路场景通过（含消息传递验证）；失败时检查模块间消息格式是否一致
- [ ] 5.2 测试异常场景（API 集成测试模式，覆盖消息丢失、重复事件、归因冲突）
  文件：`tests/integration/fault.test.ts`
  依赖：无（可并行）
  引用：specs/test-spec.md :: "TC-E2E-FAULT"
  技能：<匹配的测试技能>
  验证：运行 `npm run test:integration -- --grep "fault"`，预期异常幂等与冲突场景全部通过；失败时检查重复事件幂等键生成逻辑
```

---

## 示例 3: 全栈单功能 — 按关注点分组（前端优先，简洁格式）

场景：登录页面，涉及前端表单、后端认证、数据库用户表、会话管理。示例省略计划头部和文件结构表（实际输出中必须包含）。

```markdown
## 1. 项目设置

涉及文件：`.env.example`, `package.json`
完成标志：依赖安装完成，环境变量可读取

- [ ] 1.1 配置认证相关依赖（JWT 库、密码哈希、会话存储）
  文件：`package.json`
  依赖：无（可并行）
- [ ] 1.2 配置环境变量模板（JWT 密钥、会话过期时间、OAuth 配置）
  文件：`.env.example`, `src/config/env.ts`
  依赖：无（可并行）

## 2. 登录页面（Mock 数据） [依赖: 1]

涉及文件：`src/pages/Login.tsx`, `src/store/auth.ts`, `src/router/guard.ts`
完成标志：登录页面可渲染，Mock 登录流程可走通

- [ ] 2.1 实现认证状态管理（Token 存储、自动刷新、登出清理，使用 Mock Token）
  文件：`src/store/auth.ts`
  依赖：无（可并行）
  引用：specs/login/spec.md :: "状态流转"
- [ ] 2.2 实现登录表单与页面组件（输入验证、错误提示、Loading 状态，使用 Mock 认证响应）
  文件：`src/pages/Login.tsx`
  依赖：2.1
  引用：specs/login/spec.md :: "LoginForm.submit"
- [ ] 2.3 实现路由守卫（未认证重定向、登录后跳转，使用 Mock 认证状态）
  文件：`src/router/guard.ts`
  依赖：2.1
  引用：specs/login/spec.md :: "页面生命周期与系统事件"

## 3. 数据层 [依赖: 1]

涉及文件：`src/models/User.ts`, `migrations/001_users.sql`, `src/repos/UserRepo.ts`
完成标志：User 表迁移成功，Repository CRUD 可用

- [ ] 3.1 创建 User 数据模型与迁移脚本（含密码哈希字段）
  文件：`src/models/User.ts`, `migrations/001_users.sql`
  依赖：无（可并行）
  引用：specs/login/data-model.md :: "User 实体"
- [ ] 3.2 实现 User Repository（查询、创建、密码验证）
  文件：`src/repos/UserRepo.ts`
  依赖：3.1
  引用：specs/login/data-model.md :: "UserRepository"

## 4. 认证服务 [依赖: 3]

涉及文件：`src/services/auth.ts`, `src/services/jwt.ts`, `src/services/session.ts`
完成标志：认证服务可签发 Token 并管理会话

- [ ] 4.1 实现 JWT Token 服务（签发、验证、刷新）
  文件：`src/services/jwt.ts`
  依赖：无（可并行）
  引用：specs/login/service-spec.md :: "JWT 服务"
- [ ] 4.2 实现会话管理（创建、销毁、过期处理）
  文件：`src/services/session.ts`
  依赖：无（可并行）
  引用：specs/login/service-spec.md :: "会话管理"
- [ ] 4.3 实现密码认证服务（登录验证、密码哈希比对，调用 JWT 与会话服务）
  文件：`src/services/auth.ts`
  依赖：4.1, 4.2
  引用：specs/login/service-spec.md :: "密码认证服务"
  技能：<匹配的后端技能>

## 5. 安全与中间件 [依赖: 4]

涉及文件：`src/middleware/auth.ts`, `src/middleware/security.ts`
完成标志：中间件可拦截未认证请求

- [ ] 5.1 实现认证中间件（Token 验证、路由保护）
  文件：`src/middleware/auth.ts`
  依赖：无（可并行）
  引用：specs/login/service-spec.md :: "认证中间件"
- [ ] 5.2 实现安全防护中间件（登录限流、CSRF 保护、密码强度校验）
  文件：`src/middleware/security.ts`
  依赖：无（可并行）
  引用：specs/login/service-spec.md :: "安全防护"

## 6. API 端点与前后端集成 [依赖: 2, 5]

涉及文件：`src/routes/auth.ts`, `src/pages/Login.tsx`, `src/store/auth.ts`
完成标志：前端使用真实 API 完成登录流程

- [ ] 6.1 实现认证 API 端点（POST /auth/login、POST /auth/refresh、POST /auth/logout）
  文件：`src/routes/auth.ts`
  依赖：无（可并行）
  引用：specs/login/interface-design.md :: "认证接口"
- [ ] 6.2 集成前端与真实 API（替换 Login 页面与 auth store 中的 Mock 为真实接口调用）
  文件：`src/pages/Login.tsx`, `src/store/auth.ts`
  依赖：6.1
  引用：specs/login/interface-design.md :: "认证接口"
  验证：启动前后端服务，执行登录、刷新与登出请求，确认状态流转与接口响应一致

## 7. 自动化测试 [依赖: 6]

涉及文件：`tests/unit/auth.test.ts`, `tests/integration/auth-api.test.ts`, `tests/e2e/login.spec.ts`
完成标志：所有测试通过，E2E 登录流程可走通

- [ ] 7.1 测试认证服务（单元测试模式，覆盖正常登录、密码错误、账户锁定）
  文件：`tests/unit/auth.test.ts`
  依赖：无（可并行）
  引用：specs/login/test-spec.md :: "TC-AUTH-UNIT"
  技能：<匹配的测试技能>
  验证：运行 `npm test -- --grep "auth"`，预期认证服务测试全部通过；失败时检查密码哈希比对逻辑
- [ ] 7.2 测试 API 端点（API 集成测试模式，含 Token 生命周期）
  文件：`tests/integration/auth-api.test.ts`
  依赖：无（可并行）
  引用：specs/login/test-spec.md :: "TC-AUTH-API"
  技能：<匹配的测试技能>
  验证：运行 `npm test -- --grep "auth-api"`，预期接口契约与状态码断言全部通过；失败时检查中间件挂载顺序
- [ ] 7.3 测试登录全链路流程（E2E 测试模式，覆盖表单提交→认证→跳转→会话保持→登出）
  文件：`tests/e2e/login.spec.ts`
  依赖：无（可并行）
  引用：specs/login/test-spec.md :: "TC-AUTH-E2E"
  技能：<匹配的测试技能>
  验证：运行 `npx playwright test login.spec.ts`，预期 E2E 测试通过且截图无异常；失败时检查 Playwright trace 文件和网络请求日志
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
**分组策略：** 技术层边界（脚手架 → Mock 层 → 共享组件 → 页面实现）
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
  文件：`package.json`, `public/mockServiceWorker.js`
  依赖：无（可并行）
- [ ] 1.2 创建 Mock 数据文件（登录成功响应、Token 刷新响应、登录失败响应，注释标注对应接口规范路径）
  文件：`src/mocks/data/auth.json`
  依赖：无（可并行）
  引用：specs/login/interface-design.md :: "POST /auth/login"
- [ ] 1.3 实现 MSW 请求处理器与浏览器 worker 配置（拦截 POST /auth/login、POST /auth/refresh、POST /auth/logout）
  文件：`src/mocks/handlers.ts`, `src/mocks/browser.ts`
  依赖：1.1, 1.2
  引用：specs/login/interface-design.md :: "认证接口"
  验证：启动开发服务器并打开浏览器控制台，预期输出 `[MSW] Mocking enabled` 且请求 `/api/auth/login` 返回 Mock 数据；失败时检查 `public/mockServiceWorker.js` 注册状态

## 2. 共享 UI 组件 [依赖: 1]

涉及文件：`src/components/LoginForm.tsx`, `src/components/FormInput.tsx`
完成标志：表单组件可独立渲染，输入验证反馈正常

- [ ] 2.1 实现表单输入组件（标签、输入框、错误提示、Tailwind 样式）
  文件：`src/components/FormInput.tsx`
  依赖：无（可并行）
  引用：specs/login/spec.md :: "LoginForm.email"
- [ ] 2.2 实现登录表单组件（邮箱/密码输入、客户端验证、提交按钮、Loading 状态）
  文件：`src/components/LoginForm.tsx`
  依赖：2.1
  引用：specs/login/spec.md :: "LoginForm.submit", specs/login/prototype.html :: "PAGE-001@submitting"

## 3. 登录页面与状态管理 [依赖: 1, 2]

涉及文件：`src/pages/Login.tsx`, `src/store/auth.ts`, `src/router/index.tsx`
完成标志：登录页面可渲染，Mock 登录流程可走通（输入→提交→跳转）

- [ ] 3.1 实现认证状态管理（Token 存储、登录/登出 action、认证状态查询，使用 Mock Token）
  文件：`src/store/auth.ts`
  依赖：无（可并行）
  引用：specs/login/spec.md :: "状态流转"
- [ ] 3.2 实现登录页面（组合表单组件、调用 Mock API、处理成功/失败响应、Tailwind 布局）
  文件：`src/pages/Login.tsx`
  依赖：3.1
  引用：specs/login/spec.md :: "E-LF-01", specs/login/prototype.html :: "PAGE-001@default"
- [ ] 3.3 实现路由守卫（未认证重定向到登录页、登录后跳转回原页面，使用 Mock 认证状态）
  文件：`src/router/index.tsx`
  依赖：3.1, 3.2
  引用：specs/login/spec.md :: "页面生命周期与系统事件"
- [ ] 3.4 验证登录页面渲染与交互流程（整页布局、正常/失败登录流转、未登录访问路由守卫跳转）
  文件：`src/pages/Login.tsx`, `src/store/auth.ts`, `src/router/index.tsx`
  依赖：3.1, 3.2, 3.3
  技能：<匹配的浏览器检查技能>
  验证：运行 `npm run dev` 访问 `/login` 测试正常登录跳转与错误密码提示，清除 Token 后访问 `/dashboard` 确认自动重定向至 `/login` 并在登录后跳回；失败时检查 MSW handler 请求匹配与路由守卫认证状态判断逻辑

## 待确认问题/阻塞项

无待确认项。

## 执行建议

组 1 内 1.1 与 1.2 可并行；组 1 完成后，组 2.1 与组 3.1 可并行推进。

## 后续衔接
**当前模式：** frontend-preview — 已覆盖前端页面、Mock 数据层、路由与状态管理
**未覆盖层：** 后端认证服务、数据库 User 模型、JWT/会话管理、安全中间件
**建议后续：** 使用 `--mode full` 或 `--mode backend-only` 补全后端实现，再执行集成任务替换 Mock
**衔接点：** 将 `src/mocks/handlers.ts` 中的 Mock 响应替换为真实 API 调用，移除 MSW 开发依赖
````
