---
name: dispatch
description: Pick a model and write the prompt when starting a subagent for a Romper task (CI watching, a fix, a feature, an investigation, a spec).
---

Set the model explicitly. When two fit, take the higher tier.

| Model  | Use for |
| ------ | ------- |
| Haiku  | Mechanical work with one right answer: watching CI, reruns, clean-up, labels, dependency bumps, screenshots, `npm run ship`. Give it the exact commands. |
| Sonnet | A fix or feature the issue already specifies, refactors, Sonar, test and conflict fixes, docs. |
| Opus   | Root causes, specs and contracts, and anything touching the card write, migrations, `_save` or a release. |

## Prompt

Fill this in and send it. The subagent can't see this conversation, so give
it links and files.

```
Task: <goal, and what done looks like>
Issue: <#N, or none>
Context: <links, files, what other sessions are doing>
Already decided: <choices not to reopen>
Out of scope: <report, don't fix>

Follow CLAUDE.md. Also:
- Work in your own worktree (npm run worktree:create <name>), and give
  scratch files names unique to your branch.
- For a fix, reproduce it first and show the test fails without the fix.
- Before pushing: npm run typecheck, npm run lint:check, npm run test:fast.
  Take the PR to green CI and 0 new Sonar issues (npm run sonar:pr -- <PR>).
- Don't merge or arm auto-merge.
- Stop and report if the diff outgrows the task, a product decision is
  needed, or it touches the card write, a migration, _save or a release
  and this prompt didn't say so.
- For an investigation, mark each claim confirmed or inferred, and finish
  with options and a recommendation. Don't write the fix unless asked.

Report: PR and head SHA, CI and Sonar status, what changed, test evidence,
decisions needed, anything left, worktree path.
```

Read the diff yourself before shipping a Haiku or Sonnet PR that touches
`electron/main` or the card write. If a task stalls or comes back wrong,
move it up a tier and say what went wrong.
