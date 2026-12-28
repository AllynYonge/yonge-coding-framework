# PR/MR 评论发布

用户明确要求发布时核实仓库、目标编号、候选提交和差异行。仅有本地差异时交付本地清单。同时获准修复时，复验后区分本地已修与远端仍可复现的问题。

- GitHub PR 可用宿主行内评论工具或 `gh api repos/{owner}/{repo}/pulls/{pr}/comments`。对照当前提交、路径、行号和差异侧。单处替换能完整解决问题时才附 suggestion。
- GitLab MR 可用 `glab mr note` 发布汇总。逐行讨论通过 `projects/:id/merge_requests/:iid/discussions` 关联本次差异版本和位置。
- 发布前核对已有讨论。提交变化后重新确认问题和定位。部分发送失败时列出已发布链接和待发项，超时先查远端是否已接收，避免重复发送。
