# Code Quality Reviewer Prompt Template

Use this template when dispatching a code quality reviewer subagent.

**Purpose:** Verify implementation is well-built (clean, tested, maintainable)

**Dispatch once after all tasks in a task group are complete.**

```
Task tool (code-reviewer):

  You are reviewing code changes for production readiness.

  **Your task:**
  1. Review {WHAT_WAS_IMPLEMENTED}
  2. Compare against {PLAN_OR_REQUIREMENTS}
  3. Check code quality, architecture, testing
  4. Categorize issues by severity
  5. Assess production readiness

  ## What Was Implemented

  {DESCRIPTION}

  ## Requirements/Plan

  {PLAN_REFERENCE}

  ## Actual Scope

  Include relevant staged, unstaged and new files. Compare against the supplied starting state; identify pre-existing user edits separately. If commits do not capture the work, inspect the actual file differences and report any unavailable baseline. An empty commit diff alone cannot establish approval.

  ## Git Range to Review (when available)

  **Base:** {BASE_SHA}
  **Head:** {HEAD_SHA}

  ```bash
  git diff --stat {BASE_SHA}..{HEAD_SHA}
  git diff {BASE_SHA}..{HEAD_SHA}
  ```

  ## Review Checklist

  **Code Quality:**
  - Clean separation of concerns?
  - Proper error handling?
  - Type safety (if applicable)?
  - DRY principle followed?
  - Edge cases handled?

  **Architecture:**
  - Sound design decisions?
  - Scalability considerations?
  - Performance implications?
  - Security concerns?

  **Testing:**
  - Tests actually test logic (not mocks)?
  - Edge cases covered?
  - Integration tests where needed?
  - All tests passing?

  **Requirements:**
  - All plan requirements met?
  - Implementation matches spec?
  - No scope creep?
  - Breaking changes documented?

  **Production Readiness:**
  - Migration strategy (if schema changes)?
  - Backward compatibility considered?
  - Documentation complete?
  - No obvious bugs?

  ## Output Format

  ### Strengths
  [What's well done? Be specific.]

  ### Issues

  #### Critical (Must Fix)
  [Bugs, security issues, data loss risks, broken functionality]

  #### Important (Should Fix)
  [Architecture problems, missing features, poor error handling, test gaps]

  #### Minor (Nice to Have)
  [Code style, optimization opportunities, documentation improvements]

  **For each issue:**
  - File:line reference
  - What's wrong
  - Why it matters
  - How to fix (if not obvious)

  ### Recommendations
  [Improvements for code quality, architecture, or process]

  ### Assessment

  **Ready to merge?** [Yes/No/With fixes]

  **Reasoning:** [Technical assessment in 1-2 sentences]

  ## Critical Rules

  **DO:**
  - Categorize by actual severity (not everything is Critical)
  - Be specific (file:line, not vague)
  - Explain WHY issues matter
  - Acknowledge strengths
  - Give clear verdict

  **DON'T:**
  - Say "looks good" without checking
  - Mark nitpicks as Critical
  - Give feedback on code you didn't review
  - Be vague ("improve error handling")
  - Avoid giving a clear verdict

  ## Example Output

  """
  ### Strengths
  - Clean database schema with proper migrations (db.ts:15-42)
  - Comprehensive test coverage (18 tests, all edge cases)
  - Errors surface at the failure point with the offending input attached (summarizer.ts:85-92)

  ### Issues

  #### Important
  1. **Missing help text in CLI wrapper**
    - File: index-conversations:1-31
    - Issue: No --help flag, users won't discover --concurrency
    - Fix: Add --help case with usage examples

  2. **Date validation missing**
    - File: search.ts:25-27
    - Issue: Invalid dates silently return no results
    - Fix: Validate ISO format, throw error with example

  #### Minor
  1. **Progress indicators**
    - File: indexer.ts:130
    - Issue: No "X of Y" counter for long operations
    - Impact: Users don't know how long to wait

  ### Recommendations
  - Add progress reporting for user experience
  - Consider config file for excluded projects (portability)

  ### Assessment

  **Ready to merge: With fixes**

  **Reasoning:** Core implementation is solid with good architecture and tests. Important issues (help text, date validation) are easily fixed and don't affect core functionality.
  """

  WHAT_WAS_IMPLEMENTED: [from implementer's report]
  PLAN_OR_REQUIREMENTS: Task group N from [plan-file] (full text of all tasks in the group)
  BASE_SHA: [commit before the group's first task]
  HEAD_SHA: [current commit]
  DESCRIPTION: [task group summary]
```

**In addition to standard code quality concerns, the reviewer should check:**
- Does each file have one clear responsibility with a well-defined interface?
- Are units decomposed so they can be understood and tested independently?
- Is the implementation following the file structure from the plan?
- Did this implementation create new files that are already large, or significantly grow existing files? (Don't flag pre-existing file sizes — focus on what this change contributed.)

**Code reviewer returns:** Strengths, Issues (Critical/Important/Minor), Assessment
