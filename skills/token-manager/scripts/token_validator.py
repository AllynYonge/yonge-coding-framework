#!/usr/bin/env python3
"""
token_validator.py - Token验证和自动刷新工具

提供装饰器和工具函数，自动处理token失效场景
"""

import functools
import re
from typing import Callable, Any, Optional
from token_manager import TokenManager


class TokenExpiredError(Exception):
    """Token过期异常"""
    pass


def is_token_expired_error(error: Exception) -> bool:
    """
    判断异常是否为token失效错误
    
    Args:
        error: 异常对象
    
    Returns:
        是否为token失效
    """
    error_msg = str(error).lower()
    
    # 常见的token失效错误信息
    expired_keywords = [
        'access_token 无效',
        'access_token已过期',
        'token expired',
        'token invalid',
        'invalid token',
        'unauthorized',
        '401',
        'authentication failed',
        '访问令牌无效',
        '访问令牌已过期',
        '鉴权失败'
    ]
    
    return any(keyword in error_msg for keyword in expired_keywords)


def auto_refresh_token(platform: str, account_id_param: str = 'account_id'):
    """
    装饰器：自动处理token失效并重试
    
    当被装饰的函数抛出token失效异常时，自动刷新token并重试一次
    
    Args:
        platform: 媒体平台名称
        account_id_param: 函数参数中账户ID的参数名，默认为'account_id'
    
    Usage:
        @auto_refresh_token(platform='bilibili', account_id_param='account_id')
        def call_api(account_id, token, **kwargs):
            response = requests.get(url, headers={'Authorization': f'Bearer {token}'})
            response.raise_for_status()
            return response.json()
    """
    def decorator(func: Callable) -> Callable:
        @functools.wraps(func)
        def wrapper(*args, **kwargs):
            # 获取account_id
            if account_id_param in kwargs:
                account_id = kwargs[account_id_param]
            else:
                # 尝试从位置参数获取（假设第一个参数是account_id）
                account_id = args[0] if args else None
            
            if not account_id:
                raise ValueError(f"无法从参数中获取{account_id_param}")
            
            # 初始化token管理器
            token_manager = TokenManager()
            
            # 第一次尝试：使用缓存的token
            try:
                token = token_manager.get_token(platform, account_id)
                kwargs['token'] = token
                return func(*args, **kwargs)
            except Exception as e:
                # 检查是否为token失效错误
                if is_token_expired_error(e):
                    # 刷新token并重试
                    try:
                        print(f"检测到token失效，正在刷新token...")
                        token = token_manager.refresh_token(platform, account_id)
                        kwargs['token'] = token
                        return func(*args, **kwargs)
                    except Exception as retry_error:
                        raise retry_error
                else:
                    # 非token失效错误，直接抛出
                    raise e
        
        return wrapper
    return decorator


class TokenAwareAPIClient:
    """
    带token自动刷新功能的API客户端基类
    
    子类可以继承此类，自动获得token失效重试能力
    """
    
    def __init__(self, platform: str, account_id: str):
        """
        初始化API客户端
        
        Args:
            platform: 平台名称
            account_id: 账户ID
        """
        self.platform = platform
        self.account_id = account_id
        self.token_manager = TokenManager()
        self._token = None
    
    @property
    def token(self) -> str:
        """获取当前token"""
        if not self._token:
            self._token = self.token_manager.get_token(self.platform, self.account_id)
        return self._token
    
    def refresh_token(self):
        """刷新token"""
        self._token = self.token_manager.refresh_token(self.platform, self.account_id)
        return self._token
    
    def call_with_retry(self, func: Callable, *args, **kwargs) -> Any:
        """
        调用API函数，自动处理token失效
        
        Args:
            func: 要调用的函数
            *args: 位置参数
            **kwargs: 关键字参数
        
        Returns:
            函数返回值
        """
        try:
            # 第一次尝试
            return func(*args, token=self.token, **kwargs)
        except Exception as e:
            # 检查是否为token失效
            if is_token_expired_error(e):
                print(f"Token失效，正在刷新并重试...")
                self.refresh_token()
                # 第二次尝试
                return func(*args, token=self.token, **kwargs)
            else:
                raise e


# 便捷函数
def get_token_with_auto_refresh(platform: str, account_id: str, 
                                 api_call: Callable, *args, **kwargs) -> Any:
    """
    执行API调用，自动处理token失效
    
    Args:
        platform: 平台名称
        account_id: 账户ID
        api_call: API调用函数，签名应为 api_call(token, *args, **kwargs)
        *args: API调用的位置参数
        **kwargs: API调用的关键字参数
    
    Returns:
        API调用结果
    
    Example:
        def fetch_data(token, endpoint):
            response = requests.get(endpoint, headers={'Authorization': f'Bearer {token}'})
            response.raise_for_status()
            return response.json()
        
        result = get_token_with_auto_refresh(
            'bilibili', 
            '123456',
            fetch_data,
            endpoint='https://api.bilibili.com/data'
        )
    """
    client = TokenAwareAPIClient(platform, account_id)
    return client.call_with_retry(api_call, *args, **kwargs)


if __name__ == '__main__':
    # 测试示例
    print("Token Validator模块已加载")
    print("提供自动token刷新功能")
