# Building the roles beside other work (read from auto-push.mjs, 2026-12-22)

- **Use a separate worktree on a branch.** Switching branches in the main folder would swap the files under any other session working there.
- **Back it up by hand.** The Stop hook runs on the main folder, so it never commits or pushes a worktree. Commit and push the branch at the end of each piece of work.
- A pushed branch reaches no project: projects install from `release`, and the hook never moves `release` or pushes tags.
- **Leave both `plugin.json` versions alone on the branch.** A changed version makes the hook hold back everything under `plugins/`. Bump at release, on `main`, under the release lock.
- **The release lock is per folder.** Take it in the main folder before merging the branch there.
- Before merging, bring `main` into the branch and re-run the search for old names: files added since (such as `marketplace-update` and `upgrade-studio-pro`) may mention gates.
- `core.md` changes while other sessions work. Re-run `build-core-draft.mjs` at the start; it stops if the text it edits has moved.
