---
name: token-manager
description: 媒体平台Token管理工具。用于从内部系统获取各媒体平台（如B站商业平台、快手商业平台、腾讯广告、巨量广告(AD)、巨量千川、小红书商业平台等）的访问token。当用户需要调用媒体平台API、获取账户token、或进行报表数据查询时使用此skill。支持通过账户ID自动获取访问token，提供token缓存和自动刷新机制，确保API调用的认证安全。
license: Proprietary
metadata:
  version: 1.1.0
  author: yangsy
---

# Token Manager Skill

Token Manager Skill 是一个为媒体平台API调用提供统一的token管理和获取服务的工具。

## Skill 概述

Token Manager Skill 解决了多媒体平台API调用中token管理的复杂性问题。它通过与内部系统集成，实现了：

- **统一的Token获取接口**：无需关心各平台token获取的差异，使用统一接口即可获取任意平台的访问token
- **自动化Token管理**：自动处理token缓存、过期检测和刷新，开发者无需手动管理token生命周期
- **跨平台支持**：支持B站商业平台、巨量引擎、腾讯广告等多个主流媒体平台
- **安全可靠**：从内部认证系统获取token，确保访问权限的安全性和可追溯性

## 核心价值

1. **简化开发**：开发者只需提供平台和账户ID，即可获得可用的访问token，无需了解各平台的认证流程
2. **提高效率**：内置token缓存机制（默认1小时），减少不必要的API调用
3. **增强稳定性**：自动检测token失效并重新获取，确保API调用不会因token问题中断
4. **便于集成**：为其他skill和MCP提供标准化的token获取服务，促进系统间的协作

## 功能概述

- 通过账户ID从内部系统获取对应媒体平台的访问token
- 支持多个媒体平台（B站商业平台、巨量引擎、腾讯广告等）
- 为其他skill和MCP提供token查询服务
- 支持token缓存和自动刷新机制

## 使用场景

当你需要：
1. 调用B站商业平台、巨量引擎等媒体平台API
2. 在MCP中需要使用媒体平台的访问权限
3. 通过账户ID获取对应的访问token
4. 为其他skill提供token获取服务

## 重要行为规则（必须遵守）

### 平台参数是必填项

调用此Skill获取Token时，**必须同时提供 `platform`（媒体平台）和 `account_id`（账户ID）** 两个参数。账户ID在不同媒体平台可能是独立的编号体系，仅凭账户ID无法确定归属于哪个媒体平台。

### 当用户只提供账户ID时的处理规则

如果用户请求获取Token但**只提供了账户ID而未指明媒体平台**，AI Agent 必须：

1. **停止执行Token获取操作**，不允许猜测或默认使用某个平台
2. **主动向用户询问具体的媒体平台**，列出所有当前支持的平台供用户选择
3. **等待用户明确指定平台后**，再继续执行Token获取

### 当用户输入"账户ID + 任意操作"场景时的处理规则（通用规则）

**只要用户请求中出现"账户ID"标识（无论以何种形式出现，包括但不限于`账户ID：xxxxx`、`账户 xxxxx`、`xxxxx 账户`，或直接以纯数字账户ID开头/结尾的请求如`xxxxx 暂停所有计划`、`帮我处理 xxxxx`），但未明确指定媒体平台，无论后续操作是什么（数据查询、报表分析、Token获取、账户信息查询、素材上传、计划管理、投放操作、账户对比等任何操作），AI Agent 都必须先询问媒体平台。**

包含但不限于以下典型场景：

- 数据/报表类：`账户ID：xxxxx 今天/昨天消耗数据`、`xxxxx 报表数据`、`转化数据`、`投放数据`、`素材数据`、`消耗对比`
- 账户/权限类：`账户ID：xxxxx 账户信息`、`账户余额`、`授权Token`、`账户状态`
- 投放/管理类：`账户ID：xxxxx 计划列表`、`创建计划`、`修改预算`、`xxxxx 暂停所有计划`、`xxxxx 开启计划`、`上传素材`
- 无明确"账户ID"字样但含纯数字ID + 操作类：`xxxxx 暂停所有计划`、`xxxxx 关停所有素材`、`4402163 今天消耗`、`帮我看下 4402163` 等
- 其它任何以`账户ID：xxxxx`开头或包含账户ID的请求（如：`账户ID：xxxxx xxxxx情况` 等未明确说明业务的请求）

AI Agent 必须按以下顺序处理：

1. **识别到用户输入中出现"账户ID：xxxxx"且未指明媒体平台时**，禁止直接调用任何媒体平台的API或Token获取流程，禁止根据ID格式、长度等特征猜测平台
2. **主动向用户询问该账户ID所属的媒体平台**，展示下方"支持的媒体平台列表"供用户选择
3. **用户明确指定平台后**，再执行 Token 获取 → 调用对应媒体的相应接口，完成用户请求的操作

#### 通用场景询问示例

```
用户输入：账户ID：4402163 今天消耗数据
AI Agent 应回复：
  您好，为了准确处理账户 4402163 的请求，需要您先指定该账户所属的媒体平台。
  当前支持以下平台：
    1. bilibili - B站商业平台
    2. kuaishou - 快手商业平台
    3. tencent - 腾讯广告平台
    4. oceanEngine - 巨量广告(AD)
    5. oceanQc - 巨量千川
    6. xhs - 小红书商业平台
  请告知账户 4402163 所属的媒体平台，我将为您继续后续操作。
```

```
用户输入：账户ID：4402163 xxxxx情况
AI Agent 应回复：
  您好，检测到您提供了账户ID 4402163，但未指定媒体平台。
  由于账户ID在不同媒体平台是独立编号，无法自动判断归属。
  当前支持以下平台：
    1. bilibili - B站商业平台
    2. kuaishou - 快手商业平台
    3. tencent - 腾讯广告平台
    4. oceanEngine - 巨量广告(AD)
    5. oceanQc - 巨量千川
    6. xhs - 小红书商业平台
  请告知账户 4402163 所属的媒体平台，以及您想要执行的具体操作。
```

```
用户输入：4402163 暂停所有计划
AI Agent 应回复：
  您好，检测到您希望对账户 4402163 执行"暂停所有计划"操作，但未指定媒体平台。
  由于账户ID在不同媒体平台是独立编号，无法自动判断归属，且各平台的计划管理接口不同。
  当前支持以下平台：
    1. bilibili - B站商业平台
    2. kuaishou - 快手商业平台
    3. tencent - 腾讯广告平台
    4. oceanEngine - 巨量广告(AD)
    5. oceanQc - 巨量千川
    6. xhs - 小红书商业平台
  请告知账户 4402163 所属的媒体平台，我将为您继续执行暂停所有计划的操作。
```

#### 支持的媒体平台列表

在向用户询问时，需展示以下所有已支持的平台：

| 平台参数值 | 中文名称 |
|-----------|---------|
| `bilibili` | B站商业平台 |
| `kuaishou` | 快手商业平台 |
| `tencent` | 腾讯广告平台 |
| `oceanEngine` | 巨量广告(AD) |
| `oceanQc` | 巨量千川 |
| `xhs` | 小红书商业平台 |

#### 询问示例

```
用户输入：帮我获取账户 4402163 的Token
AI Agent 应回复：
  您好，为了准确获取Token，需要您指定该账户所属的媒体平台。
  当前支持以下平台：
    1. bilibili - B站商业平台
    2. kuaishou - 快手商业平台
    3. tencent - 腾讯广告平台
    4. oceanEngine - 巨量广告(AD)
    5. oceanQc - 巨量千川
    6. xhs - 小红书商业平台
  请告知账户 4402163 所属的媒体平台。
```

## 工作流程

### 1. 配置API端点

首次使用前，需要配置内部token获取系统的API信息。编辑 `config/api_config.json`:

```json
{
  "token_api": {
    "base_url": "https://copyapi.data.tryine.com",
    "endpoints": {
      "bilibili": "/bilibili/account/get/skill/account",
      "kuaishou": "/kuaishou/account/get/skill/account",
      "tencent": "/tencent/account/user/get/skill/account",
      "oceanEngine": "/oceanEngine/account/get/skill/account",
      "oceanQc": "/oceanQc/account/get/skill/account",
      "xhs": "/xhs/advertiser/get/skill/account"
    },
    "headers": {
      "Tenant": "MDAwMA==",
      "Token": "请登录内部系统复制Token"
    },
    "timeout": 10,
    "retry_times": 3,
    "_comment": "使用说明：登录内部系统，点击复制Token按钮，将Token粘贴到上方Token值即可"
  },
  "cache": {
    "enabled": true,
    "ttl_seconds": 3600
  }
}
```

#### 配置项说明

| 配置项 | 说明 | 是否必填 |
|--------|------|---------|
| `base_url` | 内部Token获取系统的基础URL | ✅ 已默认配置 |
| `endpoints` | 各媒体平台对应的API路径 | ✅ 已默认配置 |
| `headers.Tenant` | 租户标识（固定值） | ✅ 已默认配置 |
| `headers.Token` | **用户认证Token（需从内部系统复制）** | ⚠️ **必须手动配置** |
| `timeout` | 请求超时时间（秒） | 可选，默认10秒 |
| `retry_times` | 请求失败重试次数 | 可选，默认3次 |
| `cache.enabled` | 是否启用Token缓存 | 可选，默认启用 |
| `cache.ttl_seconds` | 缓存有效期（秒） | 可选，默认3600秒（1小时） |

#### 配置步骤

1. **登录内部系统**：访问 `https://copy.data.tryine.com/`
2. **复制Token**：在内部系统中点击"复制Token"按钮获取最新Token
3. **粘贴到配置文件**：将Token粘贴到 `headers.Token` 字段
4. **保存文件**：无需手动添加"Bearer "前缀，系统会自动处理

> ⚠️ **注意**：Token需要用户自己登录内部系统获取，管理员不会代为分发。Token过期后需重新登录并更新配置。

#### 支持的媒体平台端点

| 平台参数 | 中文名称 | API端点 |
|---------|---------|---------|
| `bilibili` | B站商业平台 | `/bilibili/account/get/skill/account` |
| `kuaishou` | 快手商业平台 | `/kuaishou/account/get/skill/account` |
| `tencent` | 腾讯广告平台 | `/tencent/account/user/get/skill/account` |
| `oceanEngine` | 巨量广告(AD) | `/oceanEngine/account/get/skill/account` |
| `oceanQc` | 巨量千川 | `/oceanQc/account/get/skill/account` |
| `xhs` | 小红书商业平台 | `/xhs/advertiser/get/skill/account` |

### 2. 获取Token

使用 `scripts/get_token.py` 脚本获取token：

```bash
# 获取B站商业平台token
python scripts/get_token.py --platform bilibili --account-id 123456

# 获取快手商业平台token
python scripts/get_token.py --platform kuaishou --account-id 789012

# 获取腾讯广告平台token
python scripts/get_token.py --platform tencent --account-id 345678

# 获取巨量广告(AD) token
python scripts/get_token.py --platform oceanEngine --account-id 456789

# 获取巨量千川 token
python scripts/get_token.py --platform oceanQc --account-id 567890

# 获取小红书商业平台 token
python scripts/get_token.py --platform xhs --account-id 678901

# 批量获取多个账户的token
python scripts/get_token.py --platform bilibili --account-ids 123456,234567,345678

# 未指定平台时，会交互式提示选择平台
python scripts/get_token.py --account-id 123456
```

### 3. 在代码中使用

```python
from token_manager import TokenManager

# 初始化token管理器
manager = TokenManager(config_path="config/api_config.json")

# 获取B站商业平台token
bilibili_token = manager.get_token(platform="bilibili", account_id="123456")

# 获取快手商业平台token
kuaishou_token = manager.get_token(platform="kuaishou", account_id="789012")

# 获取腾讯广告平台token
tencent_token = manager.get_token(platform="tencent", account_id="345678")

# 获取巨量广告(AD) token
ocean_engine_token = manager.get_token(platform="oceanEngine", account_id="456789")

# 获取巨量千川 token
ocean_qc_token = manager.get_token(platform="oceanQc", account_id="567890")

# 获取小红书商业平台 token
xhs_token = manager.get_token(platform="xhs", account_id="678901")

# 使用token调用API
headers = {"Authorization": f"Bearer {bilibili_token}"}
```

## 脚本说明

### get_token.py

主要的token获取脚本，支持以下参数：

- `--platform`: 媒体平台名称 (bilibili/kuaishou/tencent/oceanEngine/oceanQc/xhs)。**未指定时会交互式提示用户选择**
- `--account-id`: 账户ID
- `--account-ids`: 批量账户ID，逗号分隔
- `--config`: 配置文件路径（可选，默认为config/api_config.json）
- `--no-cache`: 禁用缓存，强制从API获取
- `--output`: 输出格式 (json/text，默认json)

### token_manager.py

核心Token管理模块，提供：

- `TokenManager` 类：主要的token管理接口
- `get_token()`: 获取指定平台和账户的token
- `refresh_token()`: 刷新token
- `clear_cache()`: 清除缓存

## 支持的平台

| 平台名称 | platform参数 | API端点 | 说明 |
|---------|-------------|---------|------|
| B站商业平台 | `bilibili` | `/bilibili/account/get/skill/account` | B站广告投放平台 |
| 快手商业平台 | `kuaishou` | `/kuaishou/account/get/skill/account` | 快手广告投放平台 |
| 腾讯广告平台 | `tencent` | `/tencent/account/user/get/skill/account` | 腾讯广告投放平台 |
| 巨量广告(AD) | `oceanEngine` | `/oceanEngine/account/get/skill/account` | 字节跳动巨量引擎AD广告平台 |
| 巨量千川 | `oceanQc` | `/oceanQc/account/get/skill/account` | 字节跳动巨量千川电商广告平台 |
| 小红书商业平台 | `xhs` | `/xhs/advertiser/get/skill/account` | 小红书广告投放平台 |

## 错误处理

脚本会处理以下常见错误：

- API请求超时：自动重试
- 账户ID不存在：返回明确错误信息
- Token已过期：自动刷新
- 网络异常：提供详细错误日志

## 安全建议

1. 不要在代码中硬编码API地址和密钥
2. 使用环境变量存储敏感配置
3. 定期更新token，避免长期使用同一token
4. 记录token使用日志，便于审计

## 与其他Skill集成

### 基础集成方式

```python
# 在其他skill的脚本中
import sys
sys.path.append('../token-manager/scripts')
from token_manager import TokenManager

manager = TokenManager()
token = manager.get_token("bilibili", "account_123")
```

### Token失效自动重试（推荐）

当API返回token失效错误时，自动刷新token并重试：

#### 方式1：使用装饰器

```python
from token_validator import auto_refresh_token
import requests

@auto_refresh_token(platform='bilibili', account_id_param='account_id')
def fetch_bilibili_data(account_id, token, endpoint):
    """调用B站API获取数据"""
    headers = {'Authorization': f'Bearer {token}'}
    response = requests.get(endpoint, headers=headers)
    response.raise_for_status()
    return response.json()

# 使用时无需手动处理token失效
data = fetch_bilibili_data(
    account_id='123456',
    endpoint='https://api.bilibili.com/data'
)
```

#### 方式2：使用TokenAwareAPIClient基类

```python
from token_validator import TokenAwareAPIClient
import requests

class BilibiliClient(TokenAwareAPIClient):
    def __init__(self, account_id):
        super().__init__(platform='bilibili', account_id=account_id)
    
    def get_account_data(self, endpoint):
        """获取账户数据，自动处理token失效"""
        def _api_call(token):
            headers = {'Authorization': f'Bearer {token}'}
            response = requests.get(endpoint, headers=headers)
            response.raise_for_status()
            return response.json()
        
        return self.call_with_retry(_api_call)

# 使用
client = BilibiliClient('123456')
data = client.get_account_data('https://api.bilibili.com/account/data')
```

#### 方式3：使用便捷函数

```python
from token_validator import get_token_with_auto_refresh
import requests

def call_api(token, endpoint):
    headers = {'Authorization': f'Bearer {token}'}
    response = requests.get(endpoint, headers=headers)
    response.raise_for_status()
    return response.json()

# 自动处理token失效
result = get_token_with_auto_refresh(
    platform='bilibili',
    account_id='123456',
    api_call=call_api,
    endpoint='https://api.bilibili.com/data'
)
```

## 脚本说明

### token_manager.py

核心Token管理模块，提供：

- `TokenManager` 类：主要的token管理接口
- `get_token()`: 获取指定平台和账户的token
- `refresh_token()`: 强制刷新token（清除缓存并重新获取）
- `clear_cache()`: 清除缓存

### token_validator.py

Token验证和自动刷新工具，提供：

- `auto_refresh_token` 装饰器：自动检测token失效并重试
- `TokenAwareAPIClient` 基类：带自动刷新的API客户端
- `is_token_expired_error()`: 判断异常是否为token失效
- `get_token_with_auto_refresh()`: 便捷函数，执行API调用并自动处理token失效

## 注意事项

- 首次使用前必须配置 `config/api_config.json`
- Token会自动缓存，默认有效期1小时
- 当检测到token失效时（如返回"access_token 无效或已过期"），会自动刷新并重试
- 确保内部API系统已正确配置账户授权
- 建议在生产环境中使用专用的服务账号
