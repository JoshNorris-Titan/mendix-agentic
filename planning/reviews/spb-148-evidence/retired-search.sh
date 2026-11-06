#!/bin/sh
# SPB-148 criterion search: retired names in the Titan Time workspace, main\ and shared\ (not history: .git, worktrees, build output).
cd "C:/Users/Josh/Mendix/Titan Time"
P='guard-git\.py|pre-write-checkpoint|model-code-review|model-porter|(^|[^a-z-])next-task|(^|[\s`(\[])/(lint|test|explore|snippet|diff-local|refresh-catalog|create-entity|create-crud|validate-project)\b(?![-./])'
rg -n --no-ignore --hidden -P "$P" -g '!**/node_modules/**' -g '!**/.git/**' -g '!ui/**' -g '!tests-*/**' -g '!work/**' -g '!widgets/**' -g '!screenshots/**' -g '!.claude/state/**' -g '!.playwright-cli/**' -g '!**/worktrees/**' -g '!**/theme-cache/**' -g '!**/deployment/**' -g '!*.mpr' -g '!**/mprcontents/**' . main shared 2>&1 | cut -c1-220 | sort -u
