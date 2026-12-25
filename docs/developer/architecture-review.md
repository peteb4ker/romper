<!--
title: Architecture review
status: three changes left; the rest is built
updated: 2026-12-25
context_size: small
-->

# Architecture review: what's left

A review in October 2026 measured how Romper behaves at factory scale (every
kit in Squarp's archive) and planned ten changes for speed and integrity.
Most are built: one connection per store with transactional writes, sample
moves in one transaction, planning a card write without blocking, edits that
return the kit they changed, cached audio, the typed IPC contract, and a
playback store. How those work now is in [`architecture.md`](architecture.md).
The full review, with its measurements, is in this file's git history.

Three changes are left. None fixes a slowdown a user would notice at
factory scale; they remove ways for two copies of the same fact to disagree.

## 1. One result shape for every call

Calls from the renderer to main report failure in several shapes: `DbResult`,
`{ isValid }`, `{ exists }`, `{ writable }`, a raw value or a thrown error.
Each caller decides what a missing result means, so a save that failed can
look saved. Every call that can fail should return `DbResult`, and a missing
result should count as a failure. The list of shapes is in the domain map's
[IPC contract](domain-model.md#the-ipc-contract) section.

## 2. One kits store in the renderer

`kits`, `allKitSamples`, `selectedKitSamples` and the voice panels' sample
details are separate copies of the same rows, refreshed together. A store on
`useSyncExternalStore`, the pattern `syncProgressStore` uses, would hold kits
by name and samples by voice and slot, with selectors in place of the copies.
Edits already return the kit they changed, so each result can patch the
store directly.

## 3. Undo as one operation in main

Undoing a sample delete or move is one transactional call, and keeps gain.
The undo stack still lives in the keyboard-shortcut hook, other sample undos
replay the ordinary add and delete calls, and the refresh afterwards goes
through a DOM event. Each undo should be one call to main, and the stack
should live with the kits store.

[Target ownership](domain-model.md#target-ownership) in the domain map puts
these in order with the other owner changes.

## Considered and not recommended

The measurements didn't justify any of these:

- a rewrite;
- a state-management or query library;
- moving search to a worker;
- code splitting.

## Measuring again

[`tests/validation/performance.validation.ts`](../../tests/validation/performance.validation.ts)
drives the production build through its UI. It sets up the factory store,
starts the app cold several times, then performs each common action. A probe
in the main process ([`ipc-probe.cjs`](../../tests/perf/ipc-probe.cjs))
records every IPC call, its handler's time, the size of what it returned and
the longest event-loop stall. The renderer records long animation frames.

```bash
npm run build
```

```bash
npx playwright test --config playwright.validation.config.ts performance
```

The report goes to `validation-report/performance/report.md`. Call and byte
counts are the same on every run. Timings depend on the machine, what else is
running and where the store is, so compare them only with runs on the same
machine.

The counts are pinned in
[`tests/perf/budgets.ts`](../../tests/perf/budgets.ts), and every pull
request checks them; see
[Performance budgets](coding-guide.md#performance-budgets).
