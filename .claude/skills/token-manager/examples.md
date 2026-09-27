# Token失效自动刷新示例

## 示例1：在Skill中使用装饰器

假设你有一个B站数据分析skill：

**bilibili-analytics/scripts/fetch_data.py**:
```python
import sys
from pathlib import Path

# 导入token_manager模块
token_manager_path = Path(__file__).parent.parent.parent / 'token-manager' / 'scripts'
sys.path.insert(0, str(token_manager_path))

from token_validator import auto_refresh_token
import requests

@auto_refresh_token(platform='bilibili', account_id_param='account_id')
def get_account_analytics(account_id, token, date_range):
    """
    获取账户分析数据
    
    当token失效时，装饰器会自动刷新token并重试
    """
    url = f'https://api.bilibili.com/analytics/account/{account_id}'
    headers = {
        'Authorization': f'Bearer {token}',
        'Content-Type': 'application/json'
    }
    params = {'date_range': date_range}
    
    response = requests.get(url, headers=headers, params=params)
    response.raise_for_status()
    return response.json()

# 使用示例
if __name__ == '__main__':
    try:
        # 调用时无需关心token管理，自动处理失效重试
        data = get_account_analytics(
            account_id='123456',
            date_range='last_7_days'
        )
        print(f"获取到数据: {data}")
    except Exception as e:
        print(f"错误: {e}")
```

## 示例2：在MCP中使用TokenAwareAPIClient

假设你正在开发一个B站商业平台的MCP server：

**mcp_bilibili/server.py**:
```python
import sys
sys.path.append('../token-manager/scripts')

from token_validator import TokenAwareAPIClient
import requests
from typing import Dict, Any

class BilibiliAPIClient(TokenAwareAPIClient):
    """B站API客户端，自动处理token失效"""
    
    def __init__(self, account_id: str):
        super().__init__(platform='bilibili', account_id=account_id)
        self.base_url = 'https://api.bilibili.com'
    
    def get_campaign_list(self) -> Dict[str, Any]:
        """获取广告计划列表"""
        def _call(token):
            url = f'{self.base_url}/campaign/list'
            headers = {'Authorization': f'Bearer {token}'}
            response = requests.get(url, headers=headers)
            response.raise_for_status()
            return response.json()
        
        return self.call_with_retry(_call)
    
    def create_campaign(self, campaign_data: dict) -> Dict[str, Any]:
        """创建广告计划"""
        def _call(token):
            url = f'{self.base_url}/campaign/create'
            headers = {
                'Authorization': f'Bearer {token}',
                'Content-Type': 'application/json'
            }
            response = requests.post(url, headers=headers, json=campaign_data)
            response.raise_for_status()
            return response.json()
        
        return self.call_with_retry(_call)

# MCP工具函数
async def mcp_get_campaign_list(account_id: str) -> Dict[str, Any]:
    """MCP工具：获取广告计划列表"""
    client = BilibiliAPIClient(account_id)
    return client.get_campaign_list()
```

## 示例3：批量操作多个账户

```python
from token_validator import TokenAwareAPIClient
import requests

def fetch_all_accounts_data(account_ids: list) -> list:
    """批量获取多个账户的数据"""
    results = []
    
    for account_id in account_ids:
        client = TokenAwareAPIClient('bilibili', account_id)
        
        def _call(token):
            url = f'https://api.bilibili.com/account/{account_id}/summary'
            headers = {'Authorization': f'Bearer {token}'}
            response = requests.get(url, headers=headers)
            response.raise_for_status()
            return response.json()
        
        try:
            data = client.call_with_retry(_call)
            results.append({'account_id': account_id, 'success': True, 'data': data})
        except Exception as e:
            results.append({'account_id': account_id, 'success': False, 'error': str(e)})
    
    return results
```

更多示例请参考 examples.md 文件。
