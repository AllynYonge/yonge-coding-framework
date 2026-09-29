# 测试最佳实践与反模式

## 核心原则

### 1. 测试先于代码
务必先编写测试，然后实现代码以使测试通过。

### 2. 覆盖率要求
- 最低 80% 覆盖率（单元 + 集成 + E2E）
- 覆盖所有边界情况
- 测试错误场景
- 验证边界条件

### 3. 测试类型

#### 单元测试
- 单个函数和实用程序
- 组件逻辑
- 纯函数
- 辅助函数和实用工具

#### 集成测试
- API 端点
- 数据库操作
- 服务交互
- 外部 API 调用

#### E2E 测试 (Playwright)
- 关键用户流程
- 完整工作流
- 浏览器自动化
- UI 交互

---

## 测试模式

### 单元测试模式 (Jest/Vitest)
```typescript
import { render, screen, fireEvent } from '@testing-library/react'
import { Button } from './Button'

describe('Button Component', () => {
  it('renders with correct text', () => {
    render(<Button>Click me</Button>)
    expect(screen.getByText('Click me')).toBeInTheDocument()
  })

  it('calls onClick when clicked', () => {
    const handleClick = jest.fn()
    render(<Button onClick={handleClick}>Click</Button>)

    fireEvent.click(screen.getByRole('button'))

    expect(handleClick).toHaveBeenCalledTimes(1)
  })

  it('is disabled when disabled prop is true', () => {
    render(<Button disabled>Click</Button>)
    expect(screen.getByRole('button')).toBeDisabled()
  })
})
```

### API 集成测试模式
```typescript
import { NextRequest } from 'next/server'
import { GET } from './route'

describe('GET /api/markets', () => {
  it('returns markets successfully', async () => {
    const request = new NextRequest('http://localhost/api/markets')
    const response = await GET(request)
    const data = await response.json()

    expect(response.status).toBe(200)
    expect(data.success).toBe(true)
    expect(Array.isArray(data.data)).toBe(true)
  })

  it('validates query parameters', async () => {
    const request = new NextRequest('http://localhost/api/markets?limit=invalid')
    const response = await GET(request)

    expect(response.status).toBe(400)
  })

  it('handles database errors gracefully', async () => {
    // 模拟数据库故障
    const request = new NextRequest('http://localhost/api/markets')
    // 测试错误处理
  })
})
```

### E2E 测试模式 (Playwright)
```typescript
import { test, expect } from '@playwright/test'

test('user can search and filter markets', async ({ page }) => {
  // 导航到市场页面
  await page.goto('/')
  await page.click('a[href="/markets"]')

  // 验证页面已加载
  await expect(page.locator('h1')).toContainText('Markets')

  // 搜索市场
  await page.fill('input[placeholder="Search markets"]', 'election')

  // 验证搜索结果已显示（web-first 断言自动重试，无需固定等待防抖）
  const results = page.locator('[data-testid="market-card"]')
  await expect(results).toHaveCount(5, { timeout: 5000 })

  // 验证结果包含搜索词
  const firstResult = results.first()
  await expect(firstResult).toContainText('election', { ignoreCase: true })

  // 按状态过滤
  await page.click('button:has-text("Active")')

  // 验证过滤后的结果
  await expect(results).toHaveCount(3)
})

test('user can create a new market', async ({ page }) => {
  // 先登录
  await page.goto('/creator-dashboard')

  // 填写市场创建表单
  await page.fill('input[name="name"]', 'Test Market')
  await page.fill('textarea[name="description"]', 'Test description')
  await page.fill('input[name="endDate"]', '2025-12-31')

  // 提交表单
  await page.click('button[type="submit"]')

  // 验证成功消息
  await expect(page.locator('text=Market created successfully')).toBeVisible()

  // 验证重定向到市场页面
  await expect(page).toHaveURL(/\/markets\/test-market/)
})
```

### E2E 页面对象模型 (POM)

页面的定位器和操作封装在页面对象中，测试只描述用户行为：

```typescript
import { Page, Locator } from '@playwright/test'

export class ItemsPage {
  readonly page: Page
  readonly searchInput: Locator
  readonly itemCards: Locator

  constructor(page: Page) {
    this.page = page
    this.searchInput = page.locator('[data-testid="search-input"]')
    this.itemCards = page.locator('[data-testid="item-card"]')
  }

  async goto() {
    await this.page.goto('/items')
  }

  async search(query: string) {
    await this.searchInput.fill(query)
    await this.page.waitForResponse(resp => resp.url().includes('/api/search'))
  }
}
```

### Playwright 配置

```typescript
import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  use: {
    baseURL: process.env.BASE_URL || 'http://localhost:3000',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
  ],
  webServer: {
    command: 'npm run dev',
    url: 'http://localhost:3000',
    reuseExistingServer: !process.env.CI,
  },
})
```

### E2E 不稳定测试处理

**识别不稳定性：** 重复运行同一测试，偶发失败即为不稳定。

```bash
npx playwright test tests/e2e/search.spec.ts --repeat-each=10
```

**常见原因与修复：** 禁止用 `waitForTimeout` 固定等待，改为等待具体条件。

```typescript
// ❌ 固定等待
await page.waitForTimeout(5000)

// ✅ 等待具体网络响应
await page.waitForResponse(resp => resp.url().includes('/api/data'))

// ✅ 等待元素状态（如动画结束后可见）
await page.locator('[data-testid="menu-item"]').waitFor({ state: 'visible' })
```

**隔离：** 暂时无法修复的不稳定测试要标注关联问题编号，并在测试结果的备注列中报告。

```typescript
test('complex search', async ({ page }) => {
  test.fixme(true, 'Flaky - Issue #123')
})
```

## 测试文件组织

```
src/
├── components/
│   ├── Button/
│   │   ├── Button.tsx
│   │   ├── Button.test.tsx          # 单元测试
│   │   └── Button.stories.tsx       # Storybook
│   └── MarketCard/
│       ├── MarketCard.tsx
│       └── MarketCard.test.tsx
├── app/
│   └── api/
│       └── markets/
│           ├── route.ts
│           └── route.test.ts         # 集成测试
└── e2e/
    ├── markets.spec.ts               # E2E 测试
    ├── trading.spec.ts
    └── auth.spec.ts
```


## 测试覆盖率验证

### 运行覆盖率报告
```bash
npm run test:coverage
```

### 覆盖率阈值
```json
{
  "jest": {
    "coverageThresholds": {
      "global": {
        "branches": 80,
        "functions": 80,
        "lines": 80,
        "statements": 80
      }
    }
  }
}
```

## 应避免的常见测试错误

### ❌ 错误：测试实现细节
```typescript
// 不要测试内部状态
expect(component.state.count).toBe(5)
```

### ✅ 正确：测试用户可见的行为
```typescript
// 测试用户看到的内容
expect(screen.getByText('Count: 5')).toBeInTheDocument()
```

### ❌ 错误：脆弱的选择器
```typescript
// 容易断裂
await page.click('.css-class-xyz')
```

### ✅ 正确：语义选择器
```typescript
// 对更改具有弹性
await page.click('button:has-text("Submit")')
await page.click('[data-testid="submit-button"]')
```

### ❌ 错误：没有测试隔离
```typescript
// 测试相互依赖
test('creates user', () => { /* ... */ })
test('updates same user', () => { /* 依赖于之前的测试 */ })
```

### ✅ 正确：独立测试
```typescript
// 每个测试设置自己的数据
test('creates user', () => {
  const user = createTestUser()
  // 测试逻辑
})

test('updates user', () => {
  const user = createTestUser()
  // 更新逻辑
})
```

## 持续测试

### 开发过程中的监听模式
```bash
npm test -- --watch
# 测试在文件更改时自动运行
```

### Pre-Commit 钩子
```bash
# 在每次提交前运行
npm test && npm run lint
```

## Mock 最佳实践

### Mock 原则

1. **Mock 外部边界，不 mock 内部逻辑**

```typescript
// ❌ Mock 内部函数
vi.spyOn(userService, '_hashPassword')

// ✅ Mock 外部依赖
vi.spyOn(database, 'query')
vi.spyOn(emailService, 'send')
```

2. **偏好真实实现**

```
优先级（从高到低）：
1. 真实实现（内存数据库、测试容器）
2. 可控的外部替身（MSW、nock）
3. 手动 mock
4. 自动 mock（jest.mock）
```

3. **Mock 最近的边界**

```typescript
// ❌ Mock 太深层
vi.mock('node:http')  // 过于底层

// ✅ Mock 最近的调用层
vi.mock('./api-client')  // 直接依赖
```

4. **清理 Mock 状态**

```typescript
afterEach(() => {
  vi.restoreAllMocks()
})

// 或使用 beforeEach 重置
beforeEach(() => {
  vi.clearAllMocks()
})
```

5. **验证交互** — 需要时验证 mock 被调用的参数和次数

```typescript
const sendEmail = vi.spyOn(emailService, 'send')

await createUser({ name: 'Alice', email: 'alice@example.com' })

expect(sendEmail).toHaveBeenCalledTimes(1)
expect(sendEmail).toHaveBeenCalledWith(
  expect.objectContaining({ to: 'alice@example.com' })
)
```

### 各场景 Mock 策略

| 场景 | JS/TS | Python | Go |
| :--- | :--- | :--- | :--- |
| HTTP API | nock, MSW | responses, httpx_mock | httpmock |
| 数据库 | 内存 SQLite, Prisma mock | 事务回滚, factory_boy | sqlmock, 接口mock |
| 时间 | vi.useFakeTimers() | freezegun | 依赖注入 Clock 接口 |
| 文件系统 | memfs, tmp | tmp_path (pytest) | t.TempDir() |
| 环境变量 | process.env mock | monkeypatch.setenv | t.Setenv() |
| 子进程 | child_process mock, execa mock | unittest.mock(subprocess) | exec.Command 接口 mock |
| SSE 事件流 | EventSource mock, fetch stream | httpx-sse, aiohttp test | net/http/httptest + SSE |
| 文件系统断言 | fs assertions + tmp cleanup | tmp_path + pathlib assertions | t.TempDir() + os assertions |
| 网络故障 | nock error, MSW delay | httpx_mock timeout/error | httpmock + context timeout |
| 进程验证 | process.kill spy, exit code | psutil + subprocess mock | os.Process mock |
| 服务生命周期 | beforeAll/afterAll + reset | pytest fixtures(scope=session) | TestMain + setup/teardown |

---

## 最佳实践

1. **每个测试一个断言** - 专注于单一行为
2. **描述性的测试名称** - 解释测试内容
3. **Arrange-Act-Assert** - 清晰的测试结构
4. **模拟外部依赖** - 隔离单元测试
5. **测试边界情况** - Null、undefined、空、大数值
6. **测试错误路径** - 不仅仅是正常路径
7. **保持测试快速** - 每个单元测试 < 50ms
8. **测试后清理** - 无副作用
9. **查看覆盖率报告** - 识别差距

## 多语言测试框架速查

| 语言 | 单元测试框架 | 集成/E2E 框架 | 运行命令 |
| :--- | :--- | :--- | :--- |
| JavaScript/TypeScript | Jest, Vitest | Playwright, Cypress | `npm test`, `npx vitest` |
| Python | pytest, unittest | pytest + httpx, Playwright | `pytest`, `python -m pytest` |
| Go | testing (内置) | testing + httptest | `go test ./...` |
| Rust | cargo test (内置) | cargo test + reqwest | `cargo test` |
| Java/Kotlin | JUnit 5, TestNG | Spring Boot Test, RestAssured | `mvn test`, `gradle test` |

## 成功指标

- 达到 80% 以上的代码覆盖率
- 所有测试通过
- 没有跳过或禁用的测试
- 快速的测试执行（单元测试 < 30s）
- E2E 测试覆盖关键用户流程
- 测试在生产前捕获错误

