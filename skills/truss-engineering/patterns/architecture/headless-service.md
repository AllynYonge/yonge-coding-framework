# 无界面核心服务与薄壳

**适用**：桌面 IDE、Agent 等系统的核心任务需要脱离窗口运行，或需要被桌面端、浏览器、CLI 等多个客户端调用。窗口内的编辑、渲染和纯交互行为无需采用此模式。

**决策**：核心服务持有权威业务状态，负责授权、持久化和任务执行。桌面壳负责窗口与系统集成，客户端保留光标、布局等即时交互状态。核心服务可独立启动，关键操作可通过公开入口调用和观察。

**实施**：在现有边界图或关键时序中，按项目实际情况写清以下决定。

- **职责与状态**：标出谁能写入权威状态、其他客户端如何读取，以及派生视图可以落后多久。编辑器输入留在客户端；若 Agent 可修改未保存文档，说明它读取哪个版本、基于哪个版本应用修改，以及版本冲突时如何拒绝或交给用户处理。
- **调用与接续**：引用实际 HTTP、WebSocket 或 IPC 契约，区分命令、状态查询和事件。明确确认响应代表已受理还是已提交、响应丢失后如何查证结果。承诺恢复订阅时，写清事件顺序范围、接续位置、重复事件如何合并，以及历史过期后如何重新取得一致快照。
- **进程与任务**：写清桌面端、CLI 如何发现或启动服务，服务何时可接收请求。分别说明窗口关闭、订阅断开、显式退出和服务重启时，哪些任务继续、取消、恢复或标为中断，以及谁负责清理子进程和资源。若入口共享同一实例，说明并发启动如何协调。
- **权限边界**：标明本地及远程入口的信任范围、客户端认证与资源授权。浏览器可以连接本地服务时，明确允许的来源；文件读写和命令执行的授权在核心服务执行，绑定回环地址只限定监听范围。

**验证**：用脚本在无窗口、隔离数据的环境里调用真实入口，断言返回值、权威状态和关键副作用。浏览器验证状态呈现与交互反馈；托盘、系统权限和桌面进程启停在目标平台验证。

例如，规范承诺「订阅断开后，后台任务继续，客户端可接续进度」。测试先创建任务并记录最后收到的事件位置，再断开订阅。让测试任务在断线期间产生一条可确认的进度记录并结束；重连后按契约接续，断言合并后的事件无遗漏或重复，终态与状态查询一致，且同一任务仍只执行一次。若规范承诺服务重启后恢复，另做进程重启场景，按约定断言恢复或明确中断。

## 案例

### Alma：原生桌面与多端客户端共用服务契约

- **技术路径**：Go + Mygo 桌面端启动本地 `alma-server`，通过 REST 和 WebSocket 调用；Node.js 服务以 SQLite 持久化。浏览器版把同一套 Go UI 编译为 WebAssembly，由 `alma-server` 提供并同源调用 API。SwiftUI 和 Kotlin/Compose 移动客户端可通过端到端加密中继连回桌面。Go 服务迁移路径中，`server-go` 持有客户端访问端口，将尚未迁移的 HTTP 和 WebSocket 流量代理给它启动的 Node 子进程。[项目说明](https://github.com/yetone/alma/blob/95c9725f55cb3be28adfb57eea3ac1795e49dda8/README.md#repository-layout) · [浏览器入口](https://github.com/yetone/alma/blob/95c9725f55cb3be28adfb57eea3ac1795e49dda8/desktop-native/main_js.go) · [服务迁移与契约测试](https://github.com/yetone/alma/blob/95c9725f55cb3be28adfb57eea3ac1795e49dda8/server-go/PLAN.md)
- **规范落点**：把客户端可见的响应、事件和写入副作用写成独立契约。Alma 的黑盒测试通过 HTTP 和 WebSocket 执行，同一套测试可指向 Node 或 Go 服务，从而验证后端迁移对客户端透明的范围。

### DeepSeek Harness：CLI 启动 Web，Electron 复用 Web 运行时

- **技术路径**：`npx @deepseek-ai/dsh web --no-open` 可以只启动本地 Web 服务，默认监听 `127.0.0.1:3080`。Electron 加载打包的 Web 页面，并启动私有 Desktop Host 子进程；Host 复用 CLI 的 profile runner 和 Web 应用，桌面默认使用系统分配的端口。页面通过已认证的 HTTP 和 WebSocket 与 Host 交互，Node IPC 负责启动数据、就绪、致命错误与关闭。[Web 入口](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/README.zh.md) · [架构说明](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/architecture.zh.md) · [桌面启动与认证](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/apps/desktop/README.zh.md)
- **规范落点**：分别写清共享业务入口和桌面专属的启动、认证、关闭边界。CLI 无窗口启动可验证 Web 业务路径；桌面验收额外覆盖 Host 就绪、窗口接入与子进程退出。
