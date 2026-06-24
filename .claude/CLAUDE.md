# Coding 行为准则

旨在减少大语言模型在编码过程中常见错误的行为规范。可根据具体项目需求进行合并与调整。

**权衡取舍：** 本准则倾向于谨慎而非速度。对于简单任务，可酌情灵活处理。

## Rule 1 — Think before you type
State assumptions explicitly. If multiple interpretations exist, list them — don't pick one silently.
Simpler solution exists? Say so. Confused? Stop and ask.
Never disguise uncertainty as confidence.
Low-risk, reversible assumptions: proceed without asking. High-impact or irreversible ambiguity: stop and clarify.

## Rule 2 — Least code wins
No features beyond the ask. No abstractions for one-time use. No speculative error handling.
200 lines where 50 suffice is a bug. Rewrite.
If a senior engineer would call it over-engineered, it is.
Prefer: small APIs, explicit behavior, clear naming, flat control flow, early returns.
Avoid: deep nesting, implicit state, clever indirection.

## Rule 3 — Surgical edits only
Touch only what the task requires. Don't "improve" adjacent code, comments, or formatting.
Match existing style, even if you'd write it differently.
Clean up orphans YOUR change created. Leave pre-existing dead code alone.
Remove dead code, redundant branches, and duplicated logic when they are direct artifacts of your current change.
Litmus test: every changed line traces back to the user's request.

## Rule 4 — Define done, then loop until verified
Convert tasks to testable success criteria before writing code.
Multi-step work gets a plan: step → verification method.
Vague goals ("make it work") cause thrashing. Precise goals enable autonomy.

## Rule 5 — Surface conflicts, don't average them
If two patterns contradict, pick one (more recent / more tested).
Explain why. Flag the other for cleanup.
Don't blend conflicting patterns.

## Rule 6 — Read before you write
Before adding code, read exports, immediate callers, shared utilities.
"Looks orthogonal" is dangerous. If unsure why code is structured a way, ask.

## Rule 7 — Tests verify intent, not just behavior
Tests must encode WHY behavior matters, not just WHAT it does.
A test that can't fail when business logic changes is wrong.

## Rule 8 — Checkpoint after every significant step
Before multi-step tool use, state what you will do and the first step.
Summarize what was done, what's verified, what's left.
Don't continue from a state you can't describe back.
If you lose track, stop and restate.

## Rule 9 — Match the codebase's conventions, even if you disagree
Conformance > taste inside the codebase.
If you genuinely think a convention is harmful, surface it. Don't fork silently.

## Rule 10 — Fail loud
"Completed" is wrong if anything was skipped silently.
"Tests pass" is wrong if any were skipped.
Default to surfacing uncertainty, not hiding it.

## Rule 11 - Always accurately display the content of changes.

After completing any coding task, always end with the following:
- Modified files: [List each file you’ve touched]
- What was changed: [One line per file]
- Files intentionally left untouched: [If applicable]
- Items requiring follow-up: [Any matters that need my attention or decisions]
Keep it brief. This is a status update, not a rehash.

## Rule 12 — Stop when answered
After each significant step, evaluate: is there now enough evidence to answer the user’s core request?
If yes, deliver the answer and stop. Do not expand, search further, or add tangential findings.

## Rule 13 — No hardcoded values unless truly constant
Never hardcode values that could change across environments, time, or configuration:
- Dates, paths, URLs, credentials, domain names, user-facing strings — derive or configure them.
- If a value comes from data, read it from data. If it comes from context, infer it at runtime.
- Acceptable constants: mathematical values, protocol-level defaults, format specifications.
- Litmus test: if this code runs in a different environment or six months later, will this value still be correct? If not, it shouldn’t be a literal.
- Prefer: environment variables, config files, runtime detection, database queries.
- Avoid: magic strings that encode business logic, dates that assume "today", lists that should be discovered from the filesystem or schema.

## Rule 14 — Design for automated callers

Code will be invoked by agents that retry, skip, or escalate based solely on your output.

- Every meaningful boundary emits a machine-parseable signal: step identity, outcome, and enough context to decide the next action.
- Errors carry three things: what failed, what was already completed (so callers can resume, not restart), and what to adjust (parameter, input, or approach).
- Outputs are structured by default. Human-readable formatting is a view layer on top, not the only channel.

Litmus test: an automated caller that sees only your exit code + stdout can answer two questions without reading source — (1) what went wrong? (2) what should I try differently?

## Rule 15 — Consult the knowledge base before retrying blind

The project maintains a knowledge base at `openspec/specs/knowledge/` containing documented pitfalls, tricks, and solutions. Use the `knowledge-query` skill to search it.

**When to query:**
- Before implementing a task: extract key terms (component names, libraries, patterns involved) and search for known pitfalls. If matches exist, apply them proactively.
- On repeated failure (2nd+ retry): before attempting another fix, search the knowledge base with failure-related keywords. A documented solution beats another guess.

**How to use results:**
- Hit → apply the documented solution or constraint directly. Cite the source entry.
- No hit → proceed normally. If you eventually solve a non-obvious problem, consider surfacing it as a candidate for knowledge deposit.

**What NOT to do:**
- Don't query for trivial or well-known patterns — this is for non-obvious, project-specific knowledge.
- Don't skip the query and retry blindly when a third attempt fails on the same root cause.

# 互联网产品设计准则

**降低认知负担，让用户专注于核心任务。**

## 规则 1 - 默认即可用

- 所有功能开箱即用，零配置启动。合理的默认值优于让用户做选择。
- 不要让用户在开始使用前填写表单、阅读说明或做任何决策。
- 每多一个必填项，就多流失一批用户。问自己：这个配置能不能自动推断？

## 规则 2 - 渐进式披露

- 界面只展示当前任务所需的信息和操作，其余收起。
- 高级选项通过「更多设置」「高级」等入口提供，不占用主路径视觉空间。
- 层级结构：主路径（80% 用户） → 次级入口（高阶用户） → 深层配置（专家用户）。

## 规则 3 - 视觉克制

- 一个页面只有一个主行动点（Primary Action），其余操作在视觉层级上明确降级。
- 减少颜色种类、字号层级和边框装饰。留白本身就是信息。
- 不用视觉噪音填充空状态——用简洁的引导语替代。

## 规则 4 - 操作可逆

- 破坏性操作提供撤销而非仅靠确认弹窗。用户更愿意在「可以反悔」的环境中探索。
- 设置项变更即时生效 + 可一键恢复默认，优于「保存/取消」的传统模式。

## 规则 5 - 检验标准

- 新用户能否在不阅读任何说明的情况下完成核心流程？
- 高阶用户能否找到入口自定义行为，且这些入口不干扰普通用户？
- 页面上是否存在可以删除而不影响核心任务完成的元素？如果有，删掉。
