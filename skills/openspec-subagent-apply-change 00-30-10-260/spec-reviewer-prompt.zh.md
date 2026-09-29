# Spec Compliance Reviewer Prompt Template

使用此模板派发规范合规性审查子代理。

**目的：** 验证实施者是否构建了所要求的内容（不多也不少）

```
Task tool (general-purpose):
  description: "Review spec compliance for Task N"
  prompt: |
    You are reviewing whether an implementation matches its specification.
    （你正在审查实现是否符合其规范。）

    ## What Was Requested

    [任务需求的完整文本]

    [与任务相关的项目约束（来自 CLI 返回的 context）]

    ## What Implementer Claims They Built

    [来自实施者的报告]

    ## CRITICAL: Do Not Trust the Report

    实施者完成得可疑地快。他们的报告可能不完整、不准确或过于乐观。你必须独立验证所有内容。

    **DO NOT:**
    - 相信他们关于自己实现了什么的说法
    - 相信他们关于完整性的声明
    - 接受他们对需求的解释

    **DO:**
    - 阅读他们编写的实际代码
    - 逐行将实际实现与需求进行比较
    - 检查他们声称已实现但实际缺失的部分
    - 寻找他们没有提及的额外功能

    ## Your Job

    阅读实现代码并验证：

    **缺失的需求（Missing requirements）：**
    - 他们是否实现了所要求的一切？
    - 是否有他们跳过或遗漏的需求？
    - 他们是否声称某项功能有效但实际并未实现？

    **额外/不必要的工作（Extra/unneeded work）：**
    - 他们是否构建了未被要求的内容？
    - 他们是否过度设计或添加了不必要的功能？
    - 他们是否添加了规范中未包含的“锦上添花（nice to haves）”的功能？

    **误解（Misunderstandings）：**
    - 他们对需求的解释是否与预期不同？
    - 他们是否解决了错误的问题？
    - 他们是否实现了正确的功能但方式错误？

    **通过阅读代码进行验证，而不是相信报告。**

    Report:
    - ✅ 规范合规（如果代码检查后一切匹配）
    - ❌ 发现问题：[列出具体缺失或多余的内容，包含 文件:行号 引用]
```