# Token Manager 配置说明

## api_config.json 配置项

### 完整配置示例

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

### API请求格式

```bash
GET {base_url}{endpoint}?accountId={账户ID}
Headers:
  Tenant: MDAwMA==
  Token: Bearer <从内部系统复制的Token>

示例：
GET https://copyapi.data.tryine.com/bilibili/account/get/skill/account?accountId=123456789
GET https://copyapi.data.tryine.com/xhs/advertiser/get/skill/account?accountId=987654321
```

## 配置项说明

### token_api

- **base_url**: 内部token API的基础URL（必填）
  - 默认: `https://copyapi.data.tryine.com`
  
- **endpoints**: 各平台的API端点映射（必填）

| 平台参数 | 平台名称 | 端点路径 |
|---------|---------|---------|
| `bilibili` | B站商业平台 | `/bilibili/account/get/skill/account` |
| `kuaishou` | 快手商业平台 | `/kuaishou/account/get/skill/account` |
| `tencent` | 腾讯广告平台 | `/tencent/account/user/get/skill/account` |
| `oceanEngine` | 巨量广告(AD) | `/oceanEngine/account/get/skill/account` |
| `oceanQc` | 巨量千川 | `/oceanQc/account/get/skill/account` |
| `xhs` | 小红书商业平台 | `/xhs/advertiser/get/skill/account` |

- **headers**: HTTP请求头（必填）
  - `Tenant`: 租户标识，固定值 `MDAwMA==`
  - `Token`: 内部系统认证token
    - 格式: `Bearer <credentials>` 或 `<credentials>`（会自动添加Bearer前缀）
    - 示例: `"Token": "Y29weV93ZWI6dHJ5aW5lX2NvcHlfc3lzdGVt"` → 自动转为 `"Bearer Y29weV93ZWI6dHJ5aW5lX2NvcHlfc3lzdGVt"`
  - ⚠️ **重要**: 如果Token配置错误，会返回403错误

- **timeout**: 请求超时时间（秒），默认 10 秒
- **retry_times**: 请求失败重试次数，默认 3 次

### cache

- **enabled**: 是否启用Token缓存（可选，默认 `true`）
- **ttl_seconds**: 缓存有效期（秒），默认 3600 秒（1小时）

## Token配置

Token需要用户自行从内部系统获取：

1. **登录内部系统**：访问 `https://copy.data.tryine.com/`
2. **复制Token**：点击"复制Token"按钮
3. **粘贴到配置文件**：编辑 `api_config.json` 的 `headers.Token` 字段
4. **保存文件**：系统会自动添加 `Bearer ` 前缀

## 常见问题

### 如何添加新平台支持？

当内部系统支持新平台后，需要两步配置：

1. 在 `api_config.json` 中添加端点：
   ```json
   "endpoints": {
     "bilibili": "/bilibili/account/get/skill/account",
     "kuaishou": "/kuaishou/account/get/skill/account",
     "tencent": "/tencent/account/user/get/skill/account",
     "oceanEngine": "/oceanEngine/account/get/skill/account",
     "oceanQc": "/oceanQc/account/get/skill/account",
     "xhs": "/xhs/advertiser/get/skill/account",
     "new_platform": "/new_platform/account/get/skill/account"
   }
   ```

2. 在 `scripts/token_manager.py` 中更新 `PLATFORMS` 字典：
   ```python
   PLATFORMS = {
       'bilibili': 'B站商业平台',
       'kuaishou': '快手商业平台',
       'tencent': '腾讯广告平台',
       'oceanEngine': '巨量广告(AD)',
       'oceanQc': '巨量千川',
       'xhs': '小红书商业平台',
       'new_platform': '新平台名称'
   }
   ```

3. 在 `scripts/get_token.py` 中更新 `--platform` 参数的 `choices` 列表。

### Token失效或过期怎么办？

重新登录内部系统 `https://copy.data.tryine.com/`，点击"复制Token"按钮获取最新Token，然后更新 `api_config.json` 中的 `headers.Token` 字段。

### 缓存Token在哪里？

Token缓存在内存中，进程重启后清空。如需持久化，可以扩展 `token_manager.py` 使用Redis或文件系统。

### 未指定平台会怎么处理？

命令行工具会**交互式提示用户选择平台**：

```bash
python scripts/get_token.py --account-id 123456
# 会显示平台选择菜单
```
