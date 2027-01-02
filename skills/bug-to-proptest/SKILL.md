---
name: bug-to-proptest
description: "从 git 历史或回归测试提取已修缺陷，抽象通用性质改写为属性测试。用于防同类回归或点名调用 bug-to-proptest。"
metadata:
  domain: quality
  inputs: 缺陷来源,被测代码,测试框架
---

# bug-to-proptest

从git历史、issue或回归测试提取已修缺陷，提炼每类缺陷违背的通用性质（如幂等、往返、守恒或参考模型一致），用主流属性测试框架编写带边界偏置的生成器与失败缩减；禁止复写被测实现作断言；验证测试能拦截原缺陷且当前通过，汇报覆盖清单。
