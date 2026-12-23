# Incremental renderer refactoring plan

**Status — Implemented.** This historical plan records the original findings and acceptance criteria. The checklists do not certify runtime verification. See the [architecture](architecture.md) for current ownership and file locations.

## Scope and findings

The [architecture](architecture.md) assigns UI state to React, privileged operations to the preload API and validated main-process handlers, and execution policy to the conversion manager. Preserve those boundaries, [best-effort conversion](decisions/001-batch-failure-policy.md) and [output collision handling](decisions/002-batch-output-collisions.md).

The renderer already has useful boundaries. [App.tsx](../src/renderer/src/App.tsx) composes controlled components, coordinates overlays and connects preferences to the batch. [useAppSettings](../src/renderer/src/hooks/useAppSettings.ts) manages preferences and startup effects. [useKeyboardShortcuts](../src/renderer/src/hooks/useKeyboardShortcuts.ts) dispatches commands. [batchLifecycle.ts](../src/renderer/src/utils/batchLifecycle.ts) derives lifecycle state, summaries and retry candidates from queue data.

The main risk is how these responsibilities interact. [useConversionBatch](../src/renderer/src/hooks/useConversionBatch.ts) owns intake, selection, animation timers, submission, progress and retries. A removal timer can change the meaning of a submitted index. An unrelated folder error can change the conversion state. App, queue controls and shortcuts also apply different rules to the same actions. The tasks below document the evidence and consequences for each finding.

Preserve the visual layout, animations, settings, configurable shortcuts, file intake, selection, cancellation, partial success and retry workflows. Keep the six lifecycle states and the existing pure derivation. Isolate intentional behavior corrections in their own reviews. Preserve public contracts and main-process validation. Introduce no dependencies, global store, command framework or broad directory redesign.

## Review order and dependencies

Each numbered task is one independently reviewable change against its prerequisites. The recommended sequence minimizes overlap in shared files. Tasks on separate branches of the dependency graph can be reviewed independently.

| Phase                     | Task                                         | Priority | Requires |
| ------------------------- | -------------------------------------------- | -------- | -------- |
| Correctness               | 01 Regression baseline                       | High     | None     |
| Correctness               | 02 Queue identity and asynchronous mutations | High     | 01       |
| Correctness               | 03 Error ownership                           | High     | 01       |
| Correctness               | 04 Queue capacity                            | High     | 01, 02   |
| Correctness               | 05 Submitted configuration                   | High     | 01       |
| Workflow rules            | 06 Action eligibility                        | High     | 02–05    |
| Workflow rules            | 07 Keyboard and dismissal behavior           | Medium   | 01       |
| Responsibility boundaries | 08 Conversion action presentation            | Medium   | 06       |
| Responsibility boundaries | 09 Queue ownership review                    | Medium   | 02–06    |
| Responsibility boundaries | 10 Runtime metadata                          | Medium   | 01       |
| Integration               | 11 Interface cleanup and documentation       | Low      | 07–10    |

Keep task numbers stable for review. Work through 01, 02 and 03 together as separate reviews. Coordinate reset and notice handling across 02, 03 and 05 because they touch the same handlers. Bring 07 forward after 01 while awaiting decisions on 04 and 05. Use existing action callbacks until 06 connects the shared eligibility rules. Resolve the product choices before finalizing 06. Review the correctness milestone after Task 05. Stable queue identity, error semantics and configuration make eligibility decisions predictable. Consolidating those decisions before extracting components keeps the same rules across input methods. Task 08 is a useful small review before Task 09, though neither requires the other. Task 10 is independent and can wait until the higher-risk conversion work is complete. Clean up interfaces once their consumers are known.

## Phase 1 — Establish correctness

### 01 — Establish regression coverage

Existing [lifecycle tests](../src/renderer/src/utils/__tests__/batchLifecycle.unit.test.ts) and [shortcut tests](../src/renderer/src/utils/__tests__/keybinds.unit.test.ts) cover pure functions. Audit them first and fill gaps using the existing infrastructure. Document manual scenarios for hook interactions that cannot be exercised directly. Add defect-specific tests with each fix so this baseline passes independently.

[The unit script](../package.json#L31) uses Node tests through tsx. The [Node project](../tsconfig.node.json) includes renderer tests, utilities and types. The [web project](../tsconfig.web.json) excludes test files. There is no DOM or hook harness. The first three checks below already have coverage in the lifecycle suite (lines 33–202). Verify it and add only missing cases. A coverage inventory alone is sufficient if no gaps emerge.

- **Automated** — Extract pure transition helpers in renderer utilities as needed during 02–06. Test event sequences, ID reconciliation, capacity, folder selection and action rules with Node.
- **Desktop** — Verify actual timer scheduling, React updates, delayed preload calls, capture listeners, focus and UI rendering in Electron. Record any failure paths that cannot be induced as unverified. Pure tests alone cannot establish these behaviors. No harness dependency is proposed.

**Acceptance criteria**

- [ ] Cover idle, ready, converting, completed, partial and failed states, including mixed success, failure and cancellation.
- [ ] Verify retries select only failed or cancelled items and preserve prior successes when results arrive.
- [ ] Verify duplicate and unsupported file classification.
- [ ] Record uncovered asynchronous scenarios and their expected outcomes. Leave production code and dependencies unchanged.

#### Task 01 coverage inventory

The lifecycle suite exercises all six states, supported and unsupported input, duplicates within a selection and against queued paths, and output-name collisions. Retry tests cover all five row statuses, successful retries and mixed outcomes with a completed row between retry targets. The shortcut suite covers normalization, matching, conflict detection, display and settings sanitization.

The following Electron scenarios remain **unverified**. Expected outcomes are regression targets, including known risks assigned to later tasks.

| Manual scenario                                                                                 | Expected outcome                                                                                      |
| ----------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Remove a row and immediately start or retry within the 150 ms exit animation.                   | Only remaining files are submitted. Progress and final paths match their rows.                        |
| Overlap two drops of the same file, then separately clear or start while inspection is pending. | No duplicates, resurrected rows or late additions to the active run.                                  |
| Cancel after one success, wait for the final IPC response, then retry.                          | Progress settles, only failed or cancelled files run again and the first output remains unchanged.    |
| Reject picker or folder IPC before and after a successful run.                                  | The error is visible and the existing queue and conversion outcome survive.                           |
| Change the default destination while a conversion is running.                                   | The submitted request retains its destination and the result action opens the actual output location. |
| Close a drawer with an open menu, then dismiss a shortcut modal above the drawer.               | Hidden controls no longer intercept keys. One dismissal closes only the active layer.                 |
| Delay or reject version retrieval while engine discovery succeeds, then reverse the failure.    | The independent successful result remains available.                                                  |

### 02 — Make queue mutations and result mapping safe

In `useConversionBatch.ts` (lines 135–168, 173–276, 301–338 and 382–435), removal waits 150 ms while progress and results use queue positions. Removing A from A/B/C and immediately converting can submit A and later apply A's result to B. Picker and drop callbacks can also classify against a stale queue after awaiting IPC.

Capture stable item IDs in request order. Translate progress and final results through that snapshot, including retry subsets. Exclude pending removals from logical submissions while retaining the visual animation. Revalidate intake against current state when asynchronous work completes. Keep indices at the IPC boundary. Migrate getRetryableIndices and applyBatchResultsToQueue and their tests to one ID-based path, preserving existing assertions. When starting, retrying or clearing, cancel outstanding removal timers and use the same filtered snapshot for submission and rendering. Do not read state immediately after a setter expecting a synchronous update. Let ordinary exits animate for 150 ms, including the last row. A new run or clear may end the exit early.

**Acceptance criteria**

- [ ] Remove nested setters from the items updater (lines 324–332). Replaying a transition under Strict Mode has no side effects. Reset run state once when the last row leaves. Test stale timer callbacks after clear and replacement.
- [ ] Removing one or several files immediately before conversion or retry never submits removed items.
- [ ] Progress, errors and final results follow the submitted IDs even if rows move or disappear.
- [ ] Overlapping intake cannot add duplicates. Late inspection cannot mutate an active batch or restore a cleared queue.
- [ ] Removal animation and bulk selection still work. Exercise the timer boundary and delayed IPC responses in regression checks.

### 03 — Separate operational errors from conversion failures

Picker, inspection and folder operations currently write to `batchError` in `useConversionBatch.ts` (lines 222–299). In `batchLifecycle.ts` (lines 58–99), that error can produce a failed state before a run starts or downgrade completed to partial. Reuse dismissible notices for operational errors. Reserve batch errors for execution failures and row errors for individual outcomes.

**Acceptance criteria**

- [ ] Picker and inspection failures preserve the queue and lifecycle.
- [ ] Folder selection failures preserve the destination. Folder opening failures preserve completed results.
- [ ] Give errors a distinct tone and role="alert". Retain role="status" for informational feedback. Clear errors on dismissal, successful retry of that operation or explicit reset. Unrelated intake feedback must not silently erase them.
- [ ] Handle rejected settings-drawer directory selection too (useAppSettings.ts lines 206–212). The drawer currently discards the promise. Keep cancellation silent.
- [ ] Submission failures still surface as batch failures. Item errors and retry eligibility remain accurate.

### 04 — Enforce queue capacity consistently

The [batch handler](../src/main/ipc/conversionBatchHandler.ts) caps requests at 100. [File handlers](../src/main/ipc/files.ts) truncate picker selections and reject oversized inspection arrays. Two additions of 60 can still produce a queue of 120. Task 02 supplies a reliable logical queue for calculating remaining capacity.

Share the existing limit through the shared layer, preserving backend checks. Apply capacity after duplicate and format classification. Account for the inspection limit before sending dropped paths.

**Proposed behavior requiring approval:** For drops exceeding 100 resolved paths, reject the whole drop before inspection with a clear limit message. This preserves the existing rejection boundary and avoids arbitrary truncation or unlimited IPC work. For accepted input, take valid unique files in order up to remaining capacity and report known skips. On post-run replacement start with all 100 slots, retaining the old results until at least one valid replacement is accepted. The picker currently discards excess paths before the renderer sees them. Do not invent a skipped count. Review any required IPC response change separately.

**Acceptance criteria**

- [ ] Test 99, 100 and 101 files, repeated additions and overlapping intake. Submitted batches never exceed 100.
- [ ] Among inspected files, unsupported and duplicate files consume no capacity. Check a full completed queue followed by valid and invalid replacements. Removal restores capacity.
- [ ] Oversized selections receive accurate feedback wherever the available selection data permits.
- [ ] The main process still rejects oversized requests independently. Renderer code imports no main-process modules.

### 05 — Preserve submitted conversion configuration

App (lines 40–60, 124–126 and 245–350) binds the batch and folder actions to live settings. A run submitted to A can finish after the user changes the default to B, causing the result action to open B. Keep preferences editable for future requests. Capture the submitted preference and destination for each run and retain actual output paths per item.

**Proposed behavior requiring approval:** For results spanning folders, open the latest run's successful destination. If that retry produced no outputs, fall back to the previous successful destination. The directory row displays and opens the configured destination for the next submission. Its Change action edits that preference. The completed and partial result buttons open the successful destination. The configured folder shortcut follows the result button when present and the configured destination otherwise. When destinations differ, distinguish them in tooltips and show the shortcut hint only on its actual target. Test each surface with A changed to B, including a failed retry.

**Acceptance criteria**

- [ ] Changing settings during or after conversion never redirects the completed result action to an unrelated folder.
- [ ] Future conversions and retries use the updated preference and destination.
- [ ] A retry to another folder preserves earlier successes and their paths. Check both successful and unsuccessful retries.
- [ ] The approved mixed-folder behavior works without engine or IPC changes.

## Phase 2 — Consolidate workflow rules

### 06 — Centralize conversion action eligibility

App (lines 74–103 and 255–379), [FileQueue](../src/renderer/src/components/FileQueue.tsx) (lines 107–109) and the hooks repeat action checks. Completed rows hide removal buttons but remain selectable and removable by keyboard. Use a small pure calculation alongside lifecycle utilities for shared convert, retry, cancel, add, select, remove and clear decisions. Keep asynchronous guards in the handlers and presentation in components.

**Acceptance criteria**

- [ ] Test eligibility across all six states, including missing output configuration, unavailable engines, pending removal and empty retry sets.
- [ ] Preserve the existing post-run Add shortcut as an explicit exception to visible button parity. It starts a replacement queue only on valid intake. Cancellation and rejected input preserve results. Blocking this shortcut would require approval.
- [ ] Cover engine changes, destination changes and folder opening. Drawer edits during a run affect future preferences only. Use Task 05's approved destination policy.
- [ ] Buttons and shortcuts share eligibility for equivalent actions. Completed rows cannot be deleted through a hidden action.
- [ ] Active runs reject queue mutations. Repeated cancellation is blocked while pending.
- [ ] No new command registry or duplicate lifecycle state is introduced.

### 07 — Unify keyboard and dismissal behavior

App sets a dismissal priority while [SettingsDrawer](../src/renderer/src/components/SettingsDrawer.tsx) independently listens for Escape. Global commands remain active behind [KeybindsModal](../src/renderer/src/components/KeybindsModal.tsx) outside recording. Keep shortcut matching in the keyboard hook and application dismissal priority in App. Preserve local recording and dropdown handling.

**Acceptance criteria**

- [ ] One dismissal handles only the first applicable interaction in order — recording, nested dropdown, keybind modal, settings drawer, notice, queue selection.
- [ ] Dismissing the keybind modal leaves the underlying drawer open. Configured dismissal works consistently for application overlays.
- [ ] Recording dispatches no application commands. Blocking modals prevent background queue and conversion actions.
- [ ] Close the drawer's engine menu on every drawer close. Open it, toggle the drawer by keyboard, then check that the hidden menu cannot consume Escape ([EngineSelect](../src/renderer/src/components/EngineSelect.tsx#L65)).
- [ ] Preserve the modal toggle shortcut and open-only buttons. Keep configured dismissal and toggle active outside recording. Every close path clears recording and pending conflict state before reopening.
- [ ] Route individual shortcut resets through the existing conflict check and swap confirmation. Cancellation leaves both bindings unchanged.
- [ ] Queue shortcuts still require queue focus. Check listener cleanup and current handlers after progress updates. Avoid unnecessary resubscription here if simple, without prescribing a ref or treating churn as a measured slowdown.

## Phase 3 — Improve responsibility boundaries

### 08 — Extract conversion action presentation

App (lines 255–379) repeats retry and folder buttons across outcome branches. Extract `components/ConversionActions.tsx` with explicit presentation props and callbacks. Task 06 supplies the eligibility rules.

**Acceptance criteria**

- [ ] App delegates the conversion button group. Reuse repeated markup where practical.
- [ ] Verify labels, icons, tooltips, shortcut hints, layout, styling and disabled states across all lifecycle states, including cancellation.
- [ ] Preserve Convert more on completion, Clear on failure and no clear button in the partial action bar. Retry stays secondary for partial and primary for failed. Preserve each branch's disabled styling.
- [ ] The component has no direct preload, persistence or queue mutation dependencies. Callbacks invoke the same approved actions.

### 09 — Review queue ownership after the fixes

Keep useConversionBatch as the single owner of items, submission and reset coordination. Intake depends on completion state and removal can reset the run. A second hook owning items would need to coordinate these writes with execution. This is a coupling risk, not an inevitable circular dependency. Reuse the pure transitions introduced in 02–06. Review the remaining boundaries before adding another hook.

**Acceptance criteria**

- [ ] Trace intake, last-row removal, clear, retry and progress through one authoritative queue and one reset policy. No mirrored state or synchronization effects.
- [ ] Keep IPC and timers outside pure transitions. Extract a narrow timer or feedback hook only if it removes concrete duplication without exposing queue setters.
- [ ] Preserve the batch entry point and earlier regression checks. Record a no-change outcome if no useful extraction remains.

### 10 — Separate runtime metadata from settings

In `useAppSettings.ts` (lines 128–143), a rejected version request discards successful engine discovery through `Promise.all`. Extract `hooks/useAppMetadata.ts` with independent completion and failure handling. Keep hydration, caching, persistence, theme, zoom, keybinds and default preferences in the settings hook.

**Acceptance criteria**

- [ ] Preserve optimistic availability deliberately. Empty statuses currently permit conversion and can show Ready while discovery is pending or failed (batchLifecycle.ts lines 272–309). Document that Ready does not confirm detection. Changing startup gating or introducing loading and error UI needs separate approval.
- [ ] Simulate each metadata request failing independently. The other successful value remains available.
- [ ] Late responses after unmount are ignored. Metadata loading never writes preferences.
- [ ] Startup rendering, settings hydration, theme and zoom remain consistent. No polling or new availability UI is added.

## Phase 4 — Simplify integration

### 11 — Clean up interfaces and update documentation

The batch hook returns a fresh object on each render. App memoizes handlers against that object, causing the keyboard effect to resubscribe during progress updates. Review these dependencies after extraction. Check unused return values such as `formatBreakdown`, `isConverting`, `hasRunBatch`, `setTargetFormat` and `setOutputDirectory` against actual consumers before removing anything.

**Acceptance criteria**

- [ ] App primarily composes views and coordinates application-level interactions. Remove redundant disabled conditions, pass-through callbacks and duplicated controls where safe.
- [ ] Remove only confirmed unused internal interfaces. Preserve public contracts and existing behavior.
- [ ] Verify the Task 07 listener still observes current settings, focus and eligibility after integration cleanup.
- [ ] Update the renderer section of the architecture document and complete the verification checklist.

## Verification and review

For each task, report the finding, changed files, behavior preserved or deliberately corrected, regression evidence and outstanding concerns. Keep each review free of unrelated formatting or visual changes. Run the repository checks and record failures or skipped checks with reasons, including unavailable conversion engines.

```sh
npm run format:check
npm run lint
npm run typecheck
npm run test:unit
npm run test:integration
npm run build
```

Exercise the relevant desktop workflows during each task and repeat the full sequence before final handoff.

- [ ] Start with saved preferences. Verify theme, zoom, shortcuts and engine display.
- [ ] Add supported, duplicate and unsupported files by picker and drop. Check capacity, rapid removal, delayed inspection and clearing.
- [ ] Run successful, partially failed, fully failed and cancelled batches. Check progress against file names and retry only incomplete items.
- [ ] Change destinations during execution and between retries. Verify actual output locations and folder actions.
- [ ] Exercise picker and folder failures, nested overlays, shortcut recording and keyboard versus mouse actions.
- [ ] Clear the queue and verify a clean idle state.

## Review dispositions and deferred work

The independent review identified additional issues outside this behavior-preserving sequence. Track them separately.

- **Settings reliability** — Late hydration can overwrite intervening edits. Persistence failures are swallowed and cache responses can diverge from optimistic state. Define recovery and reconciliation before changing that policy. Directory picker rejection is already covered by 03.
- **Intake and display** — Verify Linux case-sensitive names against the manager, macro-enabled MIME hover feedback against supported extensions, stale invalid hover messages and long errors under the 160 px row cap. The cap creates a clipping risk. Actual clipping depends on content and layout.
- **Accessibility** — Review queue selection semantics, modal focus containment and restoration, engine keyboard selection and unavailable labels, and tooltip clipping separately. Changing navigation or persistence on arrow keys needs its own interaction tests.
- **Optional cleanup** — No mandatory TitleBar wrapper, import rewrite, platform injection or footer prop change. TitleBar already uses the preload boundary. A single controls mount cannot by itself preserve menu state while controls disappear during conversion. Consolidate only if it simplifies Task 11 without changing behavior.

Defer broader settings persistence changes, a reducer migration, additional hook splits and performance work until concrete evidence warrants them. Engine redesign and a multi-folder results interface are outside this plan.
