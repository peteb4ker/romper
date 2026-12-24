---
name: ship-pr
description: Merge Romper PRs with `npm run ship -- <N>`, and the author's checklist before a merge. Use when merging a PR, handing one over, draining the PR queue, or a green PR is stuck waiting.
argument-hint: "[pr-number ...]"
---

Ship PR(s) `$ARGUMENTS`.

## Ship

Go in the order given, one at a time: each merge puts every other PR
behind `main`. Skip PRs labelled `hold` (waiting on a product decision) or
`do-not-merge`.

```sh
npm run ship -- <N>            # up to an hour or more; run_in_background
npm run ship -- <N> --dry-run  # read-only checks and the plan
```

The script rebases onto `origin/main` in a scratch worktree, typechecks,
pushes with a lease, waits for CI and SonarCloud, and merges. The header of
`scripts/ship-pr.mjs` has the details. Its last line is the result:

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

Never merge with `--admin`, merge a held PR, or use "Update branch". If
`main` goes red after a merge, tell the coordinator.

## Before handover (the author)

1. Rebase on `origin/main` and push with `--force-with-lease`.
2. `npm run typecheck` passes. `npm run test:e2e` passes if the PR touches
   `electron/main`, app startup or the card write.
3. `npm run sonar:pr -- <N>` reports 0 new issues once CI's `analysis` job
   has run on the latest push. A passing quality gate isn't enough.
4. Nothing the PR removes is still used: `git grep -nw <name>` on the
   rebased tree for each removed export, `ElectronAPI` member and IPC channel.
5. The description says `Fixes #N` (or `Part of #N`) and lists the siblings
   checked. UI changes include their screenshots and manual text.
6. If the PR needs a product decision nobody has made (not wording), label
   it `hold` and ask. Remove the label once it's decided.
7. On a lockfile conflict, take your side, then run `npm install` and check
   that the overrides survived.
