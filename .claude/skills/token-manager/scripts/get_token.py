#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
get_token.py - Token获取命令行工具

通过命令行参数获取媒体平台的访问token
"""

import argparse
import json
import sys
import io
from pathlib import Path

# 设置标准输出编码为UTF-8
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')

# 添加scripts目录到路径
sys.path.insert(0, str(Path(__file__).parent))

from token_manager import TokenManager


def parse_args():
    """解析命令行参数"""
    parser = argparse.ArgumentParser(
        description='获取媒体平台访问token',
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="""
示例:
  # 获取单个账户token
  python get_token.py --platform bilibili --account-id 123456
  
  # 批量获取多个账户token
  python get_token.py --platform bilibili --account-ids 123456,234567,345678
  
  # 禁用缓存，强制从API获取
  python get_token.py --platform bilibili --account-id 123456 --no-cache
  
  # 以纯文本格式输出
  python get_token.py --platform bilibili --account-id 123456 --output text
        """
    )
    
    parser.add_argument(
        '--platform',
        required=False,
        choices=['bilibili', 'kuaishou', 'tencent', 'oceanEngine', 'oceanQc', 'xhs'],
        help='媒体平台名称（不指定时会提示用户选择）'
    )
    
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument(
        '--account-id',
        help='单个账户ID'
    )
    group.add_argument(
        '--account-ids',
        help='多个账户ID，逗号分隔'
    )
    
    parser.add_argument(
        '--config',
        help='配置文件路径（默认: config/api_config.json）'
    )
    
    parser.add_argument(
        '--no-cache',
        action='store_true',
        help='禁用缓存，强制从API获取'
    )
    
    parser.add_argument(
        '--output',
        choices=['json', 'text'],
        default='json',
        help='输出格式（默认: json）'
    )
    
    return parser.parse_args()


def get_single_token(manager: TokenManager, platform: str, account_id: str, 
                     use_cache: bool) -> dict:
    """获取单个账户的token"""
    try:
        token = manager.get_token(platform, account_id, use_cache)
        return {
            'success': True,
            'platform': platform,
            'account_id': account_id,
            'token': token
        }
    except Exception as e:
        return {
            'success': False,
            'platform': platform,
            'account_id': account_id,
            'error': str(e)
        }


def get_batch_tokens(manager: TokenManager, platform: str, account_ids: list,
                     use_cache: bool) -> list:
    """批量获取多个账户的token"""
    results = []
    for account_id in account_ids:
        result = get_single_token(manager, platform, account_id.strip(), use_cache)
        results.append(result)
    return results


def output_json(data):
    """以JSON格式输出"""
    print(json.dumps(data, ensure_ascii=False, indent=2))


def output_text(data):
    """以纯文本格式输出"""
    if isinstance(data, list):
        for item in data:
            if item['success']:
                print(f"[成功] {item['platform']}:{item['account_id']} = {item['token']}")
            else:
                print(f"[失败] {item['platform']}:{item['account_id']} - {item['error']}")
    else:
        if data['success']:
            print(data['token'])
        else:
            print(f"错误: {data['error']}", file=sys.stderr)
            sys.exit(1)


def prompt_platform_selection(manager: TokenManager) -> str:
    """当用户未指定媒体平台时，交互式提示用户选择"""
    platforms = manager.get_platform_info()
    print("\n" + "=" * 50)
    print("请选择媒体平台（未指定平台）")
    print("=" * 50)
    keys = list(platforms.keys())
    for idx, key in enumerate(keys, 1):
        print(f"  {idx}. {key} - {platforms[key]}")
    print("=" * 50)
    
    while True:
        choice = input("请输入平台序号或平台名称: ").strip()
        # 支持按序号选择
        if choice.isdigit():
            idx = int(choice)
            if 1 <= idx <= len(keys):
                return keys[idx - 1]
        # 支持按平台名称选择
        if choice in platforms:
            return choice
        print(f"无效的选择，请重新输入（支持的平台: {', '.join(keys)}）")


def main():
    """主函数"""
    args = parse_args()
    
    try:
        # 初始化TokenManager
        manager = TokenManager(config_path=args.config)
        
        # 未指定平台时，提示用户选择
        if not args.platform:
            print("警告: 未指定媒体平台，无法确定要获取哪个平台的Token")
            args.platform = prompt_platform_selection(manager)
            print(f"已选择平台: {args.platform} ({manager.get_platform_info()[args.platform]})\n")
        
        use_cache = not args.no_cache
        
        # 处理单个或批量账户
        if args.account_id:
            result = get_single_token(
                manager, 
                args.platform, 
                args.account_id, 
                use_cache
            )
        else:
            account_ids = args.account_ids.split(',')
            result = get_batch_tokens(
                manager,
                args.platform,
                account_ids,
                use_cache
            )
        
        # 输出结果
        if args.output == 'json':
            output_json(result)
        else:
            output_text(result)
        
        # 设置退出码
        if isinstance(result, list):
            if all(r['success'] for r in result):
                sys.exit(0)
            else:
                sys.exit(1)
        else:
            sys.exit(0 if result['success'] else 1)
            
    except Exception as e:
        print(f"错误: {e}", file=sys.stderr)
        sys.exit(1)


if __name__ == '__main__':
    main()
