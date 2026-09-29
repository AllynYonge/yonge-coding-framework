# Token Manager

**版本**: 1.1.0  
**作者**: yangsy  
**许可**: Proprietary

## 版本历史

- **v1.1.0** (2026-07-29)
  - ✨ 新增支持快手商业平台 (`kuaishou`)
  - ✨ 新增支持腾讯广告平台 (`tencent`)
  - ✨ 新增支持巨量广告(AD) (`oceanEngine`)
  - ✨ 新增支持巨量千川 (`oceanQc`)
  - ✨ 新增支持小红书商业平台 (`xhs`)
  - ✨ 未指定平台时交互式提示用户选择
  - ✨ Token自动添加 "Bearer" 前缀
  - 📝 完善文档说明

- **v1.0.0** (初始版本)
  - 🎉 基础Token管理功能
  - 🎉 支持B站商业平台 (`bilibili`)
  - 🎉 Token缓存机制
  - 🎉 自动重试机制

统一管理内部系统各媒体平台（B站、快手、腾讯广告、巨量广告(AD)、巨量千川、小红书等）的访问token，为其他skill和MCP提供便捷的token获取服务。

## 功能特性

- ✅ 从内部系统获取媒体平台访问token
- ✅ 自动缓存token，减少API调用
- ✅ **自动检测token失效并重新获取**
- ✅ 支持批量获取多个账户token
- ✅ 命令行和编程接口双模式
- ✅ **未指定平台时交互式提示用户选择**
- ✅ Token自动添加 "Bearer" 前缀
- ✅ 详细的错误处理和提示

## 支持平台

| 平台名称 | platform参数 | API端点 |
|---------|-------------|---------|
| B站商业平台 | `bilibili` | `/bilibili/account/get/skill/account` |
| 快手商业平台 | `kuaishou` | `/kuaishou/account/get/skill/account` |
| 腾讯广告平台 | `tencent` | `/tencent/account/user/get/skill/account` |
| 巨量广告(AD) | `oceanEngine` | `/oceanEngine/account/get/skill/account` |
| 巨量千川 | `oceanQc` | `/oceanQc/account/get/skill/account` |
| 小红书商业平台 | `xhs` | `/xhs/advertiser/get/skill/account` |

## 快速开始

### 1. 配置API端点

编辑 `config/api_config.json`，配置内部token API：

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

⚠️ **重要**：
- `headers.Token` 需要用户自己登录内部系统（`https://copy.data.tryine.com/`）并复制Token
- Token无需手动添加 "Bearer " 前缀，系统会自动处理
- 如果Token配置错误或过期会返回403错误

### 2. 安装依赖

```bash
pip install -r requirements.txt
```

### 3. 获取Token

```bash
# 指定平台获取
python scripts/get_token.py --platform bilibili --account-id 123456

# 未指定平台，交互式选择
python scripts/get_token.py --account-id 123456
```

## 使用示例

### 示例1：命令行获取单个token

```bash
cd token-manager

# 获取B站账户Token
python scripts/get_token.py --platform bilibili --account-id 123456

# 获取快手账户Token
python scripts/get_token.py --platform kuaishou --account-id 234567

# 获取腾讯广告账户Token
python scripts/get_token.py --platform tencent --account-id 345678

# 获取巨量广告(AD)账户Token
python scripts/get_token.py --platform oceanEngine --account-id 456789

# 获取巨量千川账户Token
python scripts/get_token.py --platform oceanQc --account-id 567890

# 获取小红书账户Token
python scripts/get_token.py --platform xhs --account-id 678901

# 未指定平台时，会交互式提示用户选择
python scripts/get_token.py --account-id 123456
```

输出：
```json
{
  "success": true,
  "platform": "bilibili",
  "account_id": "123456",
  "token": "access_token_xxx..."
}
```

### 示例2：批量获取多个账户token

```bash
# 批量获取同一平台的多个账户
python scripts/get_token.py --platform bilibili --account-ids "123456,234567,345678"

# 批量获取快手多账户
python scripts/get_token.py --platform kuaishou --account-ids "111111,222222,333333"
```

### 示例3：在Python代码中使用

```python
import sys
sys.path.append('token-manager/scripts')
from token_manager import TokenManager

# 初始化
manager = TokenManager()

# 获取不同平台的Token
bilibili_token = manager.get_token('bilibili', '123456')
kuaishou_token = manager.get_token('kuaishou', '234567')
tencent_token = manager.get_token('tencent', '345678')
ocean_engine_token = manager.get_token('oceanEngine', '456789')

# 获取巨量千川 token
ocean_qc_token = manager.get_token('oceanQc', '567890')

# 获取小红书商业平台 token
xhs_token = manager.get_token('xhs', '678901')

print(f"获取到token: {bilibili_token}")

# 使用token调用API
import requests
headers = {'Authorization': f'Bearer {bilibili_token}'}
response = requests.get('https://api.bilibili.com/some/endpoint', headers=headers)

# 查看支持的平台列表
platforms = manager.get_platform_info()
for key, name in platforms.items():
    print(f"{key}: {name}")
```

### 示例4：在其他Skill中集成

假设你有一个bilibili-analytics skill需要使用token：

**bilibili-analytics/scripts/fetch_data.py**:
```python
import sys
from pathlib import Path

# 导入token_manager
token_manager_path = Path(__file__).parent.parent.parent / 'token-manager' / 'scripts'
sys.path.insert(0, str(token_manager_path))
from token_manager import TokenManager

def fetch_bilibili_data(account_id):
    # 获取token
    manager = TokenManager()
    token = manager.get_token('bilibili', account_id)
    
    # 调用B站API
    import requests
    headers = {'Authorization': f'Bearer {token}'}
    response = requests.get(
        f'https://api.bilibili.com/analytics/account/{account_id}/data',
        headers=headers
    )
    return response.json()

if __name__ == '__main__':
    data = fetch_bilibili_data('123456')
    print(data)
```

### 示例5：在MCP中使用

假设你正在开发一个MCP server需要访问B站API：

**mcp_bilibili/server.py**:
```python
import sys
sys.path.append('../token-manager/scripts')
from token_manager import TokenManager

# 初始化token管理器（全局单例）
token_manager = TokenManager()

async def handle_get_account_data(account_id: str):
    """MCP工具：获取账户数据"""
    # 获取token
    token = token_manager.get_token('bilibili', account_id)
    
    # 调用API
    import aiohttp
    async with aiohttp.ClientSession() as session:
        headers = {'Authorization': f'Bearer {token}'}
        async with session.get(
            f'https://api.bilibili.com/account/{account_id}',
            headers=headers
        ) as resp:
            return await resp.json()
```

## 高级用法

### 禁用缓存

```bash
python scripts/get_token.py --platform bilibili --account-id 123456 --no-cache
```

### 使用自定义配置文件

```bash
python scripts/get_token.py --config config/api_config.prod.json --platform bilibili --account-id 123456
```

### 纯文本输出（便于脚本处理）

```bash
TOKEN=$(python scripts/get_token.py --platform bilibili --account-id 123456 --output text)
echo "Token: $TOKEN"
```

### 清除缓存

```python
from token_manager import TokenManager

manager = TokenManager()
manager.clear_cache()
print("缓存已清除")
```

## 错误处理

### 常见错误及解决方案

**错误1：配置文件不存在**
```
FileNotFoundError: 配置文件不存在: config/api_config.json
```
**解决**：检查配置文件路径，确保已创建配置文件

**错误2：平台不支持**
```
ValueError: 不支持的平台: tiktok
```
**解决**：使用支持的平台名称：`bilibili`、`kuaishou`、`tencent`、`oceanEngine`、`oceanQc`、`xhs`

**错误3：API请求失败**
```
requests.RequestException: 获取token失败，已重试3次
```
**解决**：
1. 检查网络连接
2. 确认API地址正确
3. 验证账户ID是否有效
4. 检查API是否需要认证

**错误4：API响应格式错误**
```
ValueError: API响应中未找到token字段
```
**解决**：确保你的API返回包含`token`或`access_token`字段

## 性能优化

### 1. 启用缓存

默认启用，token会缓存1小时，避免频繁API调用。

### 2. 批量获取

使用`--account-ids`参数一次获取多个账户的token：
```bash
python scripts/get_token.py --platform bilibili --account-ids "$(cat account_ids.txt | tr '\n' ',')"
```

### 3. 异步调用（适用于高并发场景）

如果需要在异步环境中使用，可以基于token_manager.py创建异步版本。

## 安全建议

1. **不要在代码中硬编码API密钥**
   - 使用环境变量
   - 使用配置管理系统

2. **限制配置文件权限**
   ```bash
   chmod 600 config/api_config.json
   ```

3. **定期轮换token**
   - 在内部API系统中实现token过期机制
   - 使用较短的缓存时间

4. **监控token使用**
   - 记录token获取日志
   - 设置异常告警

## 故障排查

### 启用调试模式

修改脚本添加日志：
```python
import logging
logging.basicConfig(level=logging.DEBUG)

manager = TokenManager()
token = manager.get_token('bilibili', '123456')
```

### 测试API连接

```bash
# 测试B站平台API
curl --location --request GET 'https://copyapi.data.tryine.com/bilibili/account/get/skill/account?accountId=123456' \
  --header 'Tenant: MDAwMA==' \
  --header 'Token: Bearer YOUR_TOKEN_HERE'

# 测试快手平台API
curl --location --request GET 'https://copyapi.data.tryine.com/kuaishou/account/get/skill/account?accountId=234567' \
  --header 'Tenant: MDAwMA==' \
  --header 'Token: Bearer YOUR_TOKEN_HERE'
```

### 验证配置文件

```bash
python -m json.tool config/api_config.json
```

## 常见问题 (FAQ)

**Q: token缓存存储在哪里？**  
A: 内存中，进程重启后清空。如需持久化缓存，可以扩展TokenCache类使用Redis或文件系统。

**Q: 支持多个API base_url吗？**  
A: 当前版本使用单一base_url。如需支持多个，可以为每个平台配置完整URL。

**Q: 如何添加新平台？**  
A: 在 `scripts/token_manager.py` 的 `PLATFORMS` 字典和 `config/api_config.json` 的 `endpoints` 中添加新平台配置即可。例如添加"抖音生活服务"平台：
```python
# scripts/token_manager.py
PLATFORMS = {
    'bilibili': 'B站商业平台',
    'kuaishou': '快手商业平台',
    'tencent': '腾讯广告平台',
    'oceanEngine': '巨量广告(AD)',
    'oceanQc': '巨量千川',
    'xhs': '小红书商业平台',
    'douyinlife': '抖音生活服务'  # 新增
}
```
```json
// config/api_config.json
"endpoints": {
  "douyinlife": "/douyinlife/account/get/skill/account"
}
```

**Q: 只输入账户ID没有指定平台会怎样？**  
A: 命令行工具会**交互式提示用户选择平台**，避免因猜测平台导致的错误。AI Agent 也必须遵循此规则询问用户。

**Q: Token需要手动添加 "Bearer " 前缀吗？**  
A: 不需要。系统会自动为配置的Token添加 "Bearer " 前缀（如果没有的话）。

**Q: token过期后会自动刷新吗？**  
A: 缓存过期后会自动从API重新获取。如果API返回token失效错误（如"access_token 无效或已过期"），使用 `token_validator.py` 提供的装饰器或基类可以实现自动刷新和重试。

**Q: 当前支持哪些平台？**  
A: 目前支持6大主流媒体平台：
- `bilibili` - B站商业平台
- `kuaishou` - 快手商业平台
- `tencent` - 腾讯广告平台
- `oceanEngine` - 巨量广告(AD)
- `oceanQc` - 巨量千川
- `xhs` - 小红书商业平台
