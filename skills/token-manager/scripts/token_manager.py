#!/usr/bin/env python3
"""
Token Manager - 核心token管理模块

提供统一的媒体平台token获取和管理接口

Version: 1.0.0
"""

__version__ = "1.1.0"

import os
import json
import time
import requests
from typing import Optional, Dict, Any
from pathlib import Path


class TokenCache:
    """Token缓存管理"""
    
    def __init__(self, ttl_seconds: int = 3600):
        self.cache: Dict[str, Dict[str, Any]] = {}
        self.ttl = ttl_seconds
    
    def get(self, key: str) -> Optional[str]:
        """获取缓存的token"""
        if key in self.cache:
            cached = self.cache[key]
            if time.time() - cached['timestamp'] < self.ttl:
                return cached['token']
            else:
                del self.cache[key]
        return None
    
    def set(self, key: str, token: str):
        """设置token缓存"""
        self.cache[key] = {
            'token': token,
            'timestamp': time.time()
        }
    
    def clear(self):
        """清除所有缓存"""
        self.cache.clear()


class TokenManager:
    """媒体平台Token管理器"""
    
    # 支持的平台映射
    PLATFORMS = {
        'bilibili': 'B站商业平台',
        'kuaishou': '快手商业平台',
        'tencent': '腾讯广告平台',
        'oceanEngine': '巨量广告(AD)',
        'oceanQc': '巨量千川',
        'xhs': '小红书商业平台'
    }
    
    def __init__(self, config_path: Optional[str] = None):
        """
        初始化TokenManager
        
        Args:
            config_path: 配置文件路径，默认为相对路径的config/api_config.json
        """
        if config_path is None:
            # 获取当前脚本所在目录的父目录
            base_dir = Path(__file__).parent.parent
            config_path = base_dir / 'config' / 'api_config.json'
        
        self.config = self._load_config(config_path)
        self.cache = TokenCache(
            ttl_seconds=self.config.get('cache', {}).get('ttl_seconds', 3600)
        ) if self.config.get('cache', {}).get('enabled', True) else None
    
    def _load_config(self, config_path: str) -> Dict[str, Any]:
        """加载配置文件"""
        try:
            with open(config_path, 'r', encoding='utf-8') as f:
                config = json.load(f)
            
            # 自动处理Token前缀
            headers = config.get('token_api', {}).get('headers', {})
            if 'Token' in headers:
                token_value = headers['Token']
                # 如果Token不以"Bearer "开头，自动添加
                if token_value and not token_value.startswith('Bearer '):
                    headers['Token'] = f'Bearer {token_value}'
                    # 使用英文提示避免编码问题
                    print("Info: Auto-added 'Bearer ' prefix to Token")
            
            return config
        except FileNotFoundError:
            raise FileNotFoundError(
                f"Config file not found: {config_path}\n"
                "Please create config file first, refer to SKILL.md for examples"
            )
        except json.JSONDecodeError as e:
            raise ValueError(f"Config file format error: {e}")
    
    def get_token(self, platform: str, account_id: str, use_cache: bool = True) -> str:
        """
        获取指定平台和账户的token
        
        Args:
            platform: 平台名称 (bilibili/oceanengine/tencent)
            account_id: 账户ID
            use_cache: 是否使用缓存
        
        Returns:
            访问token字符串
        
        Raises:
            ValueError: 平台不支持或参数错误
            requests.RequestException: API请求失败
        """
        # 验证平台
        if platform not in self.PLATFORMS:
            raise ValueError(
                f"不支持的平台: {platform}\n"
                f"支持的平台: {', '.join(self.PLATFORMS.keys())}"
            )
        
        # 尝试从缓存获取
        cache_key = f"{platform}:{account_id}"
        if use_cache and self.cache:
            cached_token = self.cache.get(cache_key)
            if cached_token:
                return cached_token
        
        # 从API获取token
        token = self._fetch_token_from_api(platform, account_id)
        
        # 缓存token
        if self.cache:
            self.cache.set(cache_key, token)
        
        return token
    
    def refresh_token(self, platform: str, account_id: str) -> str:
        """
        强制刷新token（清除缓存并重新获取）
        
        Args:
            platform: 平台名称 (bilibili/oceanengine/tencent)
            account_id: 账户ID
        
        Returns:
            新的访问token字符串
        """
        # 清除该账户的缓存
        if self.cache:
            cache_key = f"{platform}:{account_id}"
            if cache_key in self.cache.cache:
                del self.cache.cache[cache_key]
        
        # 重新获取token
        return self.get_token(platform, account_id, use_cache=False)
    
    def _fetch_token_from_api(self, platform: str, account_id: str) -> str:
        """从内部API获取token"""
        api_config = self.config.get('token_api', {})
        base_url = api_config.get('base_url', '')
        endpoint = api_config.get('endpoints', {}).get(platform, '')
        
        if not base_url or not endpoint:
            raise ValueError(f"Platform {platform} API config incomplete")
        
        url = f"{base_url.rstrip('/')}{endpoint}"
        timeout = api_config.get('timeout', 10)
        retry_times = api_config.get('retry_times', 3)
        
        # 构建请求参数
        params = {'accountId': account_id}
        
        # 支持自定义请求头（如果需要认证）
        headers = api_config.get('headers', {})
        
        # 重试机制
        last_error = None
        for attempt in range(retry_times):
            try:
                response = requests.get(
                    url,
                    params=params,
                    headers=headers,
                    timeout=timeout
                )
                
                # 解析响应
                data = response.json()
                
                # 检查业务响应码
                if not data.get('isSuccess', False):
                    error_msg = data.get('errorMsg', data.get('msg', '未知错误'))
                    code = data.get('code', -1)
                    
                    # 根据错误码判断错误类型
                    if code == 403:
                        raise ValueError(f"认证失败: {error_msg}（Token配置可能错误，请检查config/api_config.json）")
                    elif code == -1:
                        if '无法获取有效该账户信息' in error_msg:
                            raise ValueError(f"账户ID {account_id} 不存在或未授权")
                        elif '内部获取token异常' in error_msg:
                            raise ValueError(f"内部系统获取token异常: {error_msg}")
                        else:
                            raise ValueError(f"获取token失败: {error_msg}")
                    else:
                        raise ValueError(f"获取token失败 (code={code}): {error_msg}")
                
                # 成功时解析token
                response_data = data.get('data', {})
                token = response_data.get('accessToken')
                account_name = response_data.get('accountName', '')
                
                if not token:
                    raise ValueError(f"API响应中未找到accessToken字段: {data}")
                
                # 打印账户信息（可选）
                if account_name:
                    print(f"成功获取token - 平台: {self.PLATFORMS[platform]}, 账户: {account_name}")
                
                return token
                
            except requests.RequestException as e:
                last_error = e
                if attempt < retry_times - 1:
                    time.sleep(1 * (attempt + 1))
                continue
            except ValueError as e:
                # 业务错误不重试
                raise e
        
        # 所有重试都失败
        raise requests.RequestException(
            f"获取token失败，已重试{retry_times}次: {last_error}"
        )
    
    def clear_cache(self):
        """清除所有token缓存"""
        if self.cache:
            self.cache.clear()
    
    def get_platform_info(self) -> Dict[str, str]:
        """获取支持的平台信息"""
        return self.PLATFORMS.copy()


if __name__ == '__main__':
    print("TokenManager模块已加载")
    print(f"支持的平台: {TokenManager.PLATFORMS}")
