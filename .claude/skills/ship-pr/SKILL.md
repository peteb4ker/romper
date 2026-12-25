---
name: ship-pr
description: Merge Romper PRs with `npm run ship -- <N>`, and the author's checklist before a merge. Use when merging a PR, handing one over, draining the PR queue, or a green PR is stuck waiting.
argument-hint: "[pr-number ...]"
---

Ship PR(s) `$ARGUMENTS`.

## Ship

Go in the order given, one at a time. A green PR merges without catching
up with `main` first, so don't rebase one that has no conflict. Skip PRs labelled `hold` (someone asked to wait) or
`do-not-merge`.

```sh
npm run ship -- <N>            # up to an hour or more; run_in_background
npm run ship -- <N> --dry-run  # read-only checks and the plan
```

The script tries the PR on `origin/main` in a scratch worktree (rebase and
typecheck, not pushed), waits for CI and SonarCloud, and merges. The header
of `scripts/ship-pr.mjs` has the details. Its last line is the result:

`ship-pr result=<outcome> pr=<N> code=<exit code> detail="<text>"`

`merged` means done. For anything else, don't fix it as the shepherd: post
the line on the PR, tell its author session (or the coordinator), and move
on. If you are the author, fix it and run the script again.

| Outcome | Meaning |
| --- | --- |
| `conflict` | The rebase conflicts; nothing was pushed |
| `typecheck` | Rebased cleanly, but the typecheck fails |
| `sonar` | New SonarCloud issues, or a Dependabot head got no analysis (push the branch yourself so CI has secrets, then rerun) |
| `frozen` | Touches `aidlc-docs/` or `BACKLOG.md`'s history table |
| `check-failed` | A CI check failed |
| `not-open`, `held` | Closed, draft, wrong base, a fork, or labelled |
| `branch-moved` | Someone pushed while it was shipping |
| `timeout` | Check the PR's state before escalating |
| `env` | The checkout running the script has no `node_modules`: run `npm ci` there and rerun. Not the PR's fault |
| `error`, `usage` | git, gh or npm failed, or bad arguments |

Never merge with `--admin`, merge a held PR, or use "Update branch".

The full suites run on `main` after each merge, and are what catches two
PRs that pass alone but break together. If `main` goes red, tell the
coordinator, and ship nothing but the fix until it's green. A macOS job
that never got a runner is rerun once by itself
(`retry-lost-runners.yml`).

In a cloud session that refuses `gh pr`, the script can't run. Do its steps
by hand: rebase a scratch worktree onto `origin/main`, run
`npm run typecheck` there, don't push it, then merge the green PR with
`gh api -X PUT repos/peteb4ker/romper/pulls/<N>/merge -f merge_method=rebase -f sha=<head>`.

## Before handover (the author)

1. The branch has no conflict with `origin/main`. If it does, rebase and
   push with `--force-with-lease`; otherwise leave it, since a push reruns
   every check.
2. `npm run typecheck` passes. `npm run test:e2e` passes if the PR touches
   `electron/main`, app startup or the card write.
3. `npm run sonar:pr -- <N>` reports 0 new issues once CI's `analysis` job
   has run on the latest push. A passing quality gate isn't enough.
4. Nothing the PR removes is still used: `git grep -nw <name>
   origin/main` for each removed export, `ElectronAPI` member and IPC channel.
5. The description says `Fixes #N` (or `Part of #N`) and lists the siblings
   checked. UI changes include their screenshots and manual text.
6. The description says which shortcut or behavior choices you made, and why.
7. On a lockfile conflict, take your side, then run `npm install` and check
   that the overrides survived.
