## roadmap

- [ ] 需要有简单版，再完成需求草案后，可以直接生成待办任务，然后进行开发。同样也可以再完成需求草案后，直接使用`design-impeccable`系列技能，完成页面设计后，然后直接进行生成 task 任务；
- [ ] 尝试 /web-access 这个技能，能不能替换 qa-browser 这个技能；
- [x] 现在有一个场景，需要对已有项目初始化文档规范 → 新建 `openspec-init-from-codebase` 技能，从代码库逆向生成完整规范文档体系

- [x] `yonge-vibecoding-framework/openspec/specs/features` 要始终维护一份最新的视图线框图；
- [x] `pmcoder1-requirement-proposal`
    - 不要每个功能模块都等待用户确认，而是一次性输出所有功能模块的详述后一起提出相关确认点
    - “第二步：问题分析与方案定向”这里需要重写，目前逻辑和要求还是不太清晰
- [x] `mvp-simplifier-prompt` 中的精简类型还有其他的么？比如说是否可以先不需要前端界面等等，目前没有匹配到的场景，没有考虑进去。可以增加原则，便于适应没有匹配到的场景；
- [x] `pmcoder8-writing-plans` 可以通过增加 `--mode <mode_name>`参数，按不同模板生成 tasks.md，比如我有个诉求，只需要生成前端页面（react+tailwind）和 mock 数据的任务，能便于先看到页面呈现和交互效果，不需要有后端实现；


## 已经完成
- [x] 使用 `openspec-super-subagent-driven-development` 目前每次都完整的执行"## Step 3: Per-Task Execution Loop"这个流程，所以会感觉有些慢，需要注意效率和实现速度的平衡，不是每个任务都是严格遵守这个流程，review 的深度动态调整，因为所有任务完成后，为了运行起项目阶段还是会被动触发审核。比如最好能根据任务复杂度、对后续任务的影响程度进行动态适配。项目的生命周期初期（搭建新项目），优先跑通运行起来是第一目标，这样才有反馈，防止做无用功，而迭代关键功能时，可以严谨些。
- [x] 现在执行 `openspec-super-subagent-driven-development` 会一定要求有 openspec-change，这里不是必须的，比如有对于一个验证的项目，我可以在完成需求草案后，我直接就进行开发，而不用等 openspec 其他规范文档都完善后再进入开发
- [x] 对同组不相关的多个任务可以委派多个 Agent 并行开发，提高开发速度；
- [x] 在`pmcoder1-requirement-proposal` 还需要收敛，写完后要进行审查（以 跑通 mvp 版本为原则，是否能精简），增加子代理进行自我循环审核
