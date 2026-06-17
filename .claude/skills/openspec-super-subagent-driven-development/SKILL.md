---
name: openspec-super-subagent-driven-development
description: Use when executing OpenSpec changes with independent tasks using subagents in the current session
license: MIT
compatibility: Requires openspec CLI.
metadata:
  author: openspec
  version: "1.0"
---

# Subagent-Driven Development (OpenSpec)

Execute OpenSpec change by dispatching fresh subagent per task, with two-stage review after each: spec compliance review first, then code quality review.

**Why subagents:** You delegate tasks to specialized agents with isolated context. By precisely crafting their instructions and context, you ensure they stay focused and succeed at their task. They should never inherit your session's context or history — you construct exactly what they need. This also preserves your own context for coordination work.

**Core principle:** Fresh subagent per task + two-stage review (spec then quality) = high quality, fast iteration

## Parameters

| Parameter | Values | Default | Description |
|-----------|--------|---------|-------------|
| `--reviewer-level` | `auto`, `low`, `medium`, `high` | `auto` | Controls review depth for all tasks |

**Mapping:**
- `auto` — Classify each task dynamically using the Review Tier Classification rules below
- `high` — Force all tasks to Tier 1 (full spec review + code quality review)
- `medium` — Force all tasks to Tier 2 (spec review only)
- `low` — Force all tasks to Tier 3 (implementer self-review only)

When `--reviewer-level` is not `auto`, skip the per-task classification step and apply the specified tier uniformly. Announce the active level when starting: "Reviewer level: <level> (all tasks → Tier N)".

## When to Use

```dot
digraph when_to_use {
    "Have OpenSpec change?" [shape=diamond];
    "Tasks mostly independent?" [shape=diamond];
    "Stay in this session?" [shape=diamond];
    "openspec-subagent-driven-development" [shape=box];
    "openspec-executing-plans" [shape=box];
    "Manual execution or brainstorm first" [shape=box];

    "Have OpenSpec change?" -> "Tasks mostly independent?" [label="yes"];
    "Have OpenSpec change?" -> "Manual execution or brainstorm first" [label="no"];
    "Tasks mostly independent?" -> "Stay in this session?" [label="yes"];
    "Tasks mostly independent?" -> "Manual execution or brainstorm first" [label="no - tightly coupled"];
    "Stay in this session?" -> "openspec-subagent-driven-development" [label="yes"];
    "Stay in this session?" -> "openspec-executing-plans" [label="no - parallel session"];
}
```

**vs. Executing Plans (parallel session):**
- Same session (no context switch)
- Fresh subagent per task (no context pollution)
- Two-stage review after each task: spec compliance first, then code quality
- Faster iteration (no human-in-loop between tasks)

## The Process

```dot
digraph process {
    rankdir=TB;

    "Run openspec CLI, read context files, extract tasks" [shape=box];
    "Classify each task into review tier (1/2/3)" [shape=box];

    subgraph cluster_per_task {
        label="Per Task (review depth varies by tier)";
        "Dispatch implementer subagent (./implementer-prompt.md)" [shape=box];
        "Implementer asks questions?" [shape=diamond];
        "Answer questions, provide context" [shape=box];
        "Implementer implements, tests, commits, self-reviews" [shape=box];
        "Check review tier" [shape=diamond];
        "Dispatch spec reviewer (./spec-reviewer-prompt.md)" [shape=box];
        "Spec reviewer passes?" [shape=diamond];
        "Fix spec gaps" [shape=box];
        "Dispatch code quality reviewer (./code-quality-reviewer-prompt.md)" [shape=box];
        "Quality reviewer passes?" [shape=diamond];
        "Fix quality issues" [shape=box];
        "Mark task complete" [shape=box];
    }

    "More tasks remain?" [shape=diamond];
    "Dispatch final code reviewer for entire implementation" [shape=box];
    "Use superpower-cleanup-development-branch" [shape=box style=filled fillcolor=lightgreen];
    "Show OpenSpec completion status, suggest archive" [shape=box style=filled fillcolor=lightblue];

    "Run openspec CLI, read context files, extract tasks" -> "Classify each task into review tier (1/2/3)";
    "Classify each task into review tier (1/2/3)" -> "Dispatch implementer subagent (./implementer-prompt.md)";
    "Dispatch implementer subagent (./implementer-prompt.md)" -> "Implementer asks questions?";
    "Implementer asks questions?" -> "Answer questions, provide context" [label="yes"];
    "Answer questions, provide context" -> "Dispatch implementer subagent (./implementer-prompt.md)";
    "Implementer asks questions?" -> "Implementer implements, tests, commits, self-reviews" [label="no"];
    "Implementer implements, tests, commits, self-reviews" -> "Check review tier";
    "Check review tier" -> "Dispatch spec reviewer (./spec-reviewer-prompt.md)" [label="Tier 1 or 2"];
    "Check review tier" -> "Mark task complete" [label="Tier 3"];
    "Dispatch spec reviewer (./spec-reviewer-prompt.md)" -> "Spec reviewer passes?";
    "Spec reviewer passes?" -> "Fix spec gaps" [label="no"];
    "Fix spec gaps" -> "Dispatch spec reviewer (./spec-reviewer-prompt.md)" [label="re-review"];
    "Spec reviewer passes?" -> "Dispatch code quality reviewer (./code-quality-reviewer-prompt.md)" [label="yes, Tier 1"];
    "Spec reviewer passes?" -> "Mark task complete" [label="yes, Tier 2"];
    "Dispatch code quality reviewer (./code-quality-reviewer-prompt.md)" -> "Quality reviewer passes?";
    "Quality reviewer passes?" -> "Fix quality issues" [label="no"];
    "Fix quality issues" -> "Dispatch code quality reviewer (./code-quality-reviewer-prompt.md)" [label="re-review"];
    "Quality reviewer passes?" -> "Mark task complete" [label="yes"];
    "Mark task complete" -> "More tasks remain?";
    "More tasks remain?" -> "Dispatch implementer subagent (./implementer-prompt.md)" [label="yes"];
    "More tasks remain?" -> "Dispatch final code reviewer for entire implementation" [label="no"];
    "Dispatch final code reviewer for entire implementation" -> "Use superpower-cleanup-development-branch";
    "Use superpower-cleanup-development-branch" -> "Show OpenSpec completion status, suggest archive";
}
```

## Step 1: Get OpenSpec Tasks

Follow `./references/openspec-workflow.md` to:
1. Select the change (user-specified, inferred, or prompted)
2. Run `openspec status` and `openspec instructions apply` to get tasks and context
3. Handle states:
   - `blocked` → See "Handling Blocked/Missing State" below
   - `all_done` → Congratulate, suggest archive
   - Otherwise → Proceed

**Handling Blocked/Missing State:**

Any of these situations means openspec context is incomplete — but none of them should block development:
- `blocked` state (some artifacts missing)
- `openspec list` errors with "No OpenSpec changes directory found"
- `openspec status` reports "No active changes"

**In all cases, proceed in agile mode** — execute tasks using whatever context is available (proposal, partial specs, user instructions, or the user's verbal description). This is the right default for validation/prototype projects where getting a runnable project fast matters more than spec completeness.

When proceeding in agile mode, announce: "Advance development tasks in an agile manner." Default review tier to Tier 2 or lower (full spec review is less meaningful without complete specs).

## Step 2: Read Context and Create TodoWrite

1. Read all files listed in `contextFiles` (proposal, specs, design, tasks, etc.)
2. Extract all tasks with full text and context
3. Create TodoWrite with all pending tasks

**Implementer context:** When dispatching implementer subagents, provide:
- Full task text from the openspec tasks file
- Relevant specs/design content from contextFiles
- Architectural context and where the task fits

**Spec reviewer context:** Use openspec specs files as "What Was Requested" for spec compliance review.

## Review Tier Classification

**If `--reviewer-level` is set to `low`, `medium`, or `high`:** skip this section — apply the forced tier to all tasks.

**If `--reviewer-level` is `auto` (default):** before entering the execution loop, classify each task individually into a review tier — even adjacent tasks that share a theme or dependency can differ in complexity and downstream impact. The final post-completion review (Step 4) catches anything missed, so per-task review depth can safely vary.

**Tier 1 — Full Review** (spec review → code quality review)
- Multi-file changes with non-trivial logic
- Tasks that define interfaces, data models, or patterns consumed by later tasks
- Security-sensitive or data-integrity-critical code

**Tier 2 — Light Review** (spec review only, skip per-task code quality review)
- Single-responsibility tasks with clear specs but moderate complexity
- Tasks with limited downstream impact (leaf features, isolated modules)
- Mid-project iteration on well-understood areas

**Tier 3 — Implementer Self-Review Only** (skip both external reviews)
- Boilerplate, config, scaffolding, or mechanical wiring
- Tasks with near-zero downstream impact
- Project bootstrapping phase where the priority is getting a runnable project fast

**Classification inputs:**

| Dimension | → Higher tier | → Lower tier |
|-----------|--------------|--------------|
| Complexity | Multi-file, branching logic, new patterns | Single file, mechanical, follows existing pattern |
| Downstream impact | Defines interfaces/models others depend on | Leaf task, no dependents |
| Project stage | Iterating critical features | Bootstrapping / validation prototype |

When in doubt, default to Tier 2 (light review). Announce the tier when starting each task so the user can override.

## Step 3: Per-Task Execution Loop

**Knowledge injection (before dispatch):** For each task, extract key terms (component names, library names, file paths) and use `knowledge-query` 技能搜索 `openspec/specs/knowledge/`（including ERRORS.md and formal docs）for matching pitfall/trick entries. If found, append a `## Known Pitfalls & Tricks` section to the implementer prompt's Context block with up to 3 most relevant entries. No matches = no section.

**Parallel dispatch:** When multiple pending tasks modify entirely different files (no shared write targets), dispatch their implementer subagents in parallel to save time. Check the file paths listed in each task description — if they don't overlap, parallel is safe. After all parallel implementers complete, run their reviews sequentially. If unsure about overlap, fall back to sequential.

For each task (or batch of parallel tasks), apply the review tier assigned above:

**All tiers:**
1. **Dispatch implementer** (./implementer-prompt.md) with full task text + openspec context
2. **Handle implementer questions** — answer clearly, provide additional context if needed

**Tier 1 (Full Review) — additionally:**
3. **Dispatch spec reviewer** (./spec-reviewer-prompt.md) after implementer reports DONE
4. **Dispatch code quality reviewer** (./code-quality-reviewer-prompt.md) after spec review passes

**Tier 2 (Light Review) — additionally:**
3. **Dispatch spec reviewer** (./spec-reviewer-prompt.md) after implementer reports DONE
4. Skip per-task code quality review (deferred to Step 4 final review)

**Tier 3 (Self-Review Only):**
3. Rely on implementer's self-review. Skip both external reviews.

**All tiers — finally:**
- **Mark complete** — both TodoWrite and checkbox toggle in tasks file (`- [ ]` → `- [x]`)

## Step 4: Post-Completion

After all tasks:
1. Dispatch final code reviewer for entire implementation
2. Use **superpower-cleanup-development-branch** skill to handle merge/PR/cleanup
3. Display OpenSpec completion status (per `./references/openspec-workflow.md` §6)
4. Suggest user execute archive for this change

## Model Selection

Use the least powerful model that can handle each role to conserve cost and increase speed.

**Mechanical implementation tasks** (isolated functions, clear specs, 1-2 files): use a fast, cheap model.

**Integration and judgment tasks** (multi-file coordination, pattern matching, debugging): use a standard model.

**Architecture, design, and review tasks**: use the most capable available model.

## Handling Implementer Status

**DONE:** Proceed to spec compliance review.

**DONE_WITH_CONCERNS:** Read the concerns before proceeding. If about correctness or scope, address before review. If observations, note and proceed.

**NEEDS_CONTEXT:** Provide the missing context and re-dispatch.

**BLOCKED:** Assess the blocker:
1. Context problem → provide more context and re-dispatch
2. Needs more reasoning → re-dispatch with more capable model
3. Task too large → break into smaller pieces
4. Plan itself is wrong → escalate to the human

**Never** ignore an escalation or force the same model to retry without changes.

## Knowledge Capture

During execution, append entries to `openspec/changes/{name}/learnings-draft.md` when any of these signals appear:

| Signal | What to capture |
|--------|-----------------|
| Implementer reports DONE_WITH_CONCERNS | The concern text + task context |
| Same task re-dispatched (2nd+ attempt) | Why first attempt failed + what changed |
| Reviewer rejects implementation ≥2 times | The pattern of misunderstanding |

Format: append a section per event (don't overwrite previous entries):

```
## [Task N.M] - [one-line summary]
- **Signal**: DONE_WITH_CONCERNS | re-dispatch | review-loop
- **What went wrong**: [brief]
- **What worked**: [brief]
- **Suggested tags**: pitfall | best-practice | pattern | library | technique
```

This is fire-and-forget — don't ask the user, don't block the loop. The draft will be consumed by `openspec-archive-change` later.

## Prompt Templates

- `./implementer-prompt.md` - Dispatch implementer subagent
- `./spec-reviewer-prompt.md` - Dispatch spec compliance reviewer subagent
- `./code-quality-reviewer-prompt.md` - Dispatch code quality reviewer subagent

## Red Flags

**Never:**
- Skip reviews for Tier 1 tasks (both spec compliance AND code quality are mandatory)
- Skip spec review for Tier 2 tasks
- Proceed with unfixed issues from any review that was conducted
- Dispatch parallel implementers that modify the same files (check file paths first)
- Make subagent read context files (provide full text instead)
- Skip scene-setting context (subagent needs to understand where task fits)
- Ignore subagent questions (answer before letting them proceed)
- Accept "close enough" on spec compliance (when spec review is conducted)
- Skip review loops (reviewer found issues = implementer fixes = review again)
- Let implementer self-review replace actual review for Tier 1/2 tasks
- **Start code quality review before spec compliance is passed** (wrong order)
- Move to next task while any conducted review has open issues
- Classify a high-impact or security-sensitive task as Tier 3

**If subagent asks questions:**
- Answer clearly and completely
- Provide additional context if needed
- Don't rush them into implementation

**If reviewer finds issues:**
- Implementer (same subagent) fixes them
- Reviewer reviews again
- Repeat until approved

**If subagent fails task:**
- Dispatch fix subagent with specific instructions
- Don't try to fix manually (context pollution)

## Integration

**Required:**
- **OpenSpec CLI** — task discovery, status, and state management
- **superpowers-using-git-worktrees** - REQUIRED: Set up isolated workspace before starting
- **superpower-cleanup-development-branch** - Complete development after all tasks

**Post-completion:**
- Suggest `openspec archive`
