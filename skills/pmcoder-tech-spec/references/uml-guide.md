# UML 图绘制指南

本文档包含 UML 图类型选择指南、视觉样式规范和完整示例。

## 核心业务流程判断标准

一个流程被认定为"核心业务流程"，当且仅当它满足以下**任一**条件：

| 条件 | 说明 | 示例 |
|:---|:---|:---|
| **功能不可用性** | 该流程缺失将直接导致功能模块**不可用**或**无法完成其核心使命** | 用户注册/登录流程、订单支付流程、核心数据的创建/保存流程 |
| **定义根本性偏移** | 该流程的逻辑定义了功能的**核心特性或关键约束**，逻辑偏差会导致产品行为与需求发生**根本性偏移** | 涉及权限校验的敏感操作、复杂状态机的对象生命周期、跨系统交互流程 |

**非核心流程（无需绘制）：**
- 简单的CRUD列表展示（无复杂状态或权限逻辑）
- 纯前端的UI交互（如：下拉菜单的展开/收起）
- 已在交互规约中清晰描述且无复杂系统交互的简单操作

---

## 图类型选择指南

| 图类型 | 核心用途 | 适用场景示例 |
| :--- | :--- | :--- |
| **活动图** | 展示业务流程或操作的**执行步骤、决策分支和并行处理** | 用户注册流程、订单处理流程（含审批分支）、复杂表单提交与验证流程 |
| **序列图** | 展示**多个参与者（用户、前端、后端、外部服务等）之间**按时间顺序发生的**消息传递与交互** | 用户登录认证（涉及前端、API网关、认证服务、数据库）、支付流程（涉及用户、商户系统、支付网关、银行） |
| **状态机图** | 展示**单个对象**在其生命周期中可能经历的**所有状态**，以及**触发状态转换的事件和条件** | 订单状态流转（待支付 → 已支付 → 已发货 → 已完成/已取消）、任务/工单状态管理、用户账户状态（活跃、冻结、注销） |

---

## 视觉样式增强规范

### 1. 节点背景与边框样式 (Node Fill & Stroke)

使用 `style` 或 `classDef` 定义节点的背景色和边框：

| 状态类型 | 样式定义 |
|:---|:---|
| **成功/开始/正向状态** | `fill:#e6fffa,stroke:#009688,stroke-width:2px` |
| **失败/拒绝/终止状态** | `fill:#ffebee,stroke:#f44336,stroke-width:2px` |
| **决策节点/警告/等待** | `fill:#fff8e1,stroke:#ffc107,stroke-width:2px` |
| **关键里程碑节点** | `fill:#e1f5fe,stroke:#0277bd,stroke-width:3px` |

### 2. 节点文字样式 (Node Text Styling)

使用 `color` 属性改变节点内全部文字的颜色：

| 节点类型 | 文字颜色 |
|:---|:---|
| **危险/错误节点** | `color:#c62828` (深红) |
| **成功/完成节点** | `color:#00695c` (深绿) |
| **关键/里程碑节点** | `color:#01579b` (深蓝) |

**部分文字强调：** Mermaid 原生不支持节点内部分文字设置不同颜色，使用以下替代方案：
- **方案A - HTML 加粗标签:** `A["用户点击 <b>提交</b> 按钮"]`
- **方案B - 节点拆分:** 将关键判断或动作拆分为独立节点

---

## 输出结构模板

```markdown
### [流程/对象名称] - [图类型]

* **核心逻辑概述:** [1-2句话说明核心业务逻辑和为何被认定为"核心业务流程"]

* **Mermaid 图:**
    ```mermaid
    [Mermaid 代码，包含节点样式与文字颜色]
    ```

* **关键节点/决策点/状态说明:**
    | 节点/状态名称 | 业务含义/触发条件/关键规则 |
    | :--- | :--- |
    | [节点A] | [说明其业务含义、触发条件或关键规则...] |
```

---

## 完整示例

### 示例1: 用户登录认证流程 - 序列图

* **核心逻辑概述:** 此流程定义了用户从输入凭证到获取系统访问权限的完整认证链路，涉及前端、API网关、认证服务和用户数据库的多方协作。它是所有需要登录后才能访问的功能的**基础依赖**。

* **Mermaid 图:**
```mermaid
sequenceDiagram
    autonumber
    participant U as 用户
    participant FE as 前端
    participant GW as API网关
    participant Auth as 认证服务
    participant DB as 用户数据库

    U->>FE: 1. 输入凭证，点击登录
    FE->>GW: 2. POST /api/auth/login
    GW->>Auth: 3. 转发认证请求
    Auth->>DB: 4. 查询用户信息
    DB-->>Auth: 5. 返回用户记录

    rect rgb(232, 245, 233)
    note right of Auth: 成功路径 (Happy Path)
        alt 用户存在且密码匹配
            Auth->>Auth: 6a. 验证密码哈希
            Auth->>Auth: 7a. 生成 <b>JWT Token</b>
            Auth-->>GW: 8a. 返回 { token, user }
            GW-->>FE: 9a. 返回成功响应
            FE->>FE: 10a. 存储 Token
            FE-->>U: 11a. 跳转首页，登录成功
        end
    end

    rect rgb(255, 235, 238)
    note right of Auth: 失败路径 (Exception)
        alt 用户不存在或密码错误
            Auth-->>GW: 6b. 返回 <b>401 Unauthorized</b>
            GW-->>FE: 7b. 返回错误响应
            FE-->>U: 8b. 提示"用户名或密码错误"
        end
    end
```

* **关键节点/决策点/状态说明:**

| 节点/状态名称 | 业务含义/触发条件/关键规则 |
| :--- | :--- |
| `alt` 决策块 | **核心认证判断。** 系统根据数据库返回的用户记录判断：① 用户名是否存在；② 密码哈希是否匹配。两个条件必须同时满足才进入成功路径。 |
| 步骤 7a: 生成 JWT Token | **Token 内容规约。** JWT Payload 必须包含：`user_id` (用户唯一标识)、`role` (用户角色，用于后续权限校验)、`exp` (过期时间，必须设为 **2 小时**)。签名算法必须使用 HS256 或 RS256。 |
| 步骤 8b: 提示信息 | **安全规约。** 无论是用户名不存在还是密码错误，前端均显示统一提示"用户名或密码错误"，**禁止**分别提示，以防止用户名枚举攻击。 |

---

### 示例2: 状态机图与活动图 Mermaid 语法骨架（实际输出时按上方模板补齐概述与节点说明表）

**状态机图（`stateDiagram-v2`）：**

```mermaid
stateDiagram-v2
    classDef success fill:#e6fffa,stroke:#009688,stroke-width:2px,color:#00695c
    classDef failure fill:#ffebee,stroke:#f44336,stroke-width:2px,color:#c62828
    classDef warning fill:#fff8e1,stroke:#ffc107,stroke-width:2px,color:#f57f17
    classDef milestone fill:#e1f5fe,stroke:#0277bd,stroke-width:3px,color:#01579b

    [*] --> 待支付: 用户提交订单
    待支付 --> 已支付:::milestone: 完成支付
    待支付 --> 已取消:::failure: 取消或超时
    已支付 --> 退款中:::warning: 申请退款
    已支付 --> 已完成:::success: 确认收货
    退款中 --> 已退款:::failure: 审核通过
    退款中 --> 已支付: 审核拒绝
    已取消 --> [*]
    已完成 --> [*]
    已退款 --> [*]
```

**活动图（`flowchart TD`）：**

```mermaid
flowchart TD
    A["开始: 作者<b>创建</b>文档"] --> B{"文档内容<b>完整</b>?"}
    B -- 否 --> A
    B -- 是 --> C["<b>提交</b>审核"]
    C --> D{"一级<b>审核</b>"}
    D -- 通过 --> E["文档<b>已发布</b>"]
    D -- 拒绝 --> F["通知作者: <b>拒绝原因</b>"]
    F --> A

    style A fill:#e1f5fe,stroke:#0277bd,color:#01579b
    style E fill:#e6fffa,stroke:#009688,stroke-width:3px,color:#00695c
    style F fill:#ffebee,stroke:#f44336,color:#c62828
    style B fill:#fff8e1,stroke:#ffc107
    style D fill:#fff8e1,stroke:#ffc107
```
