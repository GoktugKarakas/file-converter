# Architecture

## 1. Overview

File Converter is an Electron desktop application that converts local office documents (`.docx`, `.pptx`, `.xlsx`) to `.pdf` using external conversion engines (`LibreOffice` or `Microsoft Office` on Windows).

The application is organized into four layers:

- **Shared (`src/shared/`):** Pure TypeScript contracts, shared limits (`MAX_BATCH_SIZE`), validation helpers, and default settings with zero Node or Electron imports.
- **Main Process (`src/main/`):** Application lifecycle, IPC validation/handlers, persistent `SettingsStore`, `ConversionManager`, engine adapters, and OS utilities.
- **Preload (`src/preload/`):** Sandboxed `contextBridge` API exposing strictly typed capabilities to the renderer.
- **Renderer (`src/renderer/src/`):** React 19 + Tailwind CSS v4 interface managing the batch lifecycle (`idle` → `ready` → `converting` → `completed` / `partial` / `failed`), queue selection, live progress, settings drawer, and keybind customization modal.

## 2. High-Level Architecture

```mermaid
flowchart TD
    UI["React Renderer (src/renderer)"]
    PRE["Preload Bridge (src/preload)"]
    IPC_F["IPC: files"]
    IPC_C["IPC: conversions"]
    IPC_S["IPC: settings"]
    IPC_W["IPC: window / app"]
    SET["SettingsStore (userData/settings.json)"]
    MAN["ConversionManager"]
    LO["LibreOfficeEngine"]
    MS["MsOfficeEngine (Windows)"]
    UTIL["Shared Conversion Utilities"]
    SHARED["Shared Contracts (src/shared)"]

    UI -->|"window.api"| PRE
    PRE --> IPC_F
    PRE --> IPC_C
    PRE --> IPC_S
    PRE --> IPC_W
    IPC_S --> SET
    IPC_C --> MAN
    MAN --> LO
    MAN --> MS
    LO --> UTIL
    MS --> UTIL
    UI -.->|"types"| SHARED
    MAN -.->|"types"| SHARED
    SET -.->|"types & sanitize"| SHARED
```

### Communication Flow

1. Renderer invokes a typed method on `window.api`.
2. Preload forwards the call over `ipcRenderer.invoke` (or subscribes to `ipcRenderer.on` with an unsubscribe cleanup function).
3. Main process IPC handlers validate inputs before calling backend services or managers.
4. Results (and live `conversions:progress` / `window:maximize-changed` events) flow back through preload.

## 3. Component Responsibilities

### 3.1 Conversion Manager (`src/main/conversion/manager.ts`)

Orchestrates conversion batches without implementing engine-specific logic:

- Resolves engine availability (`getEngineStatuses()`) and selects the effective engine (`'auto'` tries registered engines in order: `libre-office`, then `ms-office`; explicit IDs select that engine directly).
- Detects batch-level output destination conflicts before running conversions (**reject-all-conflicting**, see [ADR-002](decisions/002-batch-output-collisions.md)).
- Executes non-conflicting requests sequentially under a **best-effort policy** ([ADR-001](decisions/001-batch-failure-policy.md)).
- Emits per-item `BatchProgressEvent` callbacks (`converting`, `completed`, `failed`, `cancelled`).
- Propagates `AbortSignal` cancellation to the active engine and marks remaining pending requests as `cancelled: true`.
- Aggregates and returns individual `BatchItemResult` records.

### 3.2 Conversion Engines (`src/main/conversion/adapters/`)

Both adapters implement `ConversionEngine` (`id`, `isAvailable()`, `supports(source, target)`, `convert(request, options?)`) and remain usable independently of the manager:

- **`LibreOfficeEngine` (`libre-office.ts`):** Discovers `soffice.com` / `soffice` / `libreoffice`, creates an isolated temp workspace and user profile inside `outputDirectory`, invokes headless LibreOffice with `--convert-to pdf`, verifies and publishes the output, and removes the temp workspace in `finally`.
- **`MsOfficeEngine` (`ms-office.ts`):** Windows-only adapter that probes COM `LocalServer32` registrations via PowerShell, generates a parameterized PowerShell script in a temp workspace inside `outputDirectory` (avoiding path interpolation and handling spaces/Unicode safely), exports PDF via Word/Excel/PowerPoint COM (`ExportAsFixedFormat` / `SaveAs`), publishes safely, and cleans up COM objects and temp files.

### 3.3 Shared Conversion Utilities (`src/main/conversion/utils/`)

- **`processRunner.ts`:** Spawns external processes with `shell: false`, `windowsHide: true`, timeout handling, bounded stdout/stderr buffers, `AbortSignal` cancellation (`ProcessAbortedError`), and process-tree termination (`taskkill /T /F` on Windows; process group `SIGTERM`/`SIGKILL` on POSIX).
- **`fileValidation.ts`:** Verifies supported formats, input file existence, output directory validity, and non-existence of the target output path (`lstat`).
- **`outputPublishing.ts`:** Verifies non-empty temp output and publishes atomically without overwriting existing files (hard link first, exclusive copy fallback).
- **`libre-officeDiscovery.ts` & `ms-officeDiscovery.ts`:** External engine discovery utilities with bounded timeouts.

### 3.4 Settings Store (`src/main/services/settingsStore.ts`)

- Persists `AppSettings` (preferred engine, default output directory, language, zoom percent, theme, and custom keybinds) atomically to `path.join(app.getPath('userData'), 'settings.json')` using temp file + `rename`.
- Serializes concurrent writes via an internal promise chain.
- Validates and sanitizes values via `src/shared/settings.ts`, recovering gracefully from missing or corrupted files.
- Read synchronously once during startup to set the initial `BrowserWindow` `backgroundColor` and match the user's theme.

### 3.5 IPC Handlers (`src/main/ipc/`)

- **`files.ts`:** Native open dialogs parented to sender window, file metadata inspection (`files:select`, `files:select-output`, `files:inspect` enforcing `MAX_BATCH_SIZE`), default output directory (`files:default-output` returning `app.getPath('documents')`), and validated `shell.openPath` (`files:open-directory`).
- **`conversions.ts` & `conversionBatchHandler.ts`:** Validates batch request arrays (using shared `MAX_BATCH_SIZE` from `src/shared/conversion.ts`, absolute NUL-free paths, supported formats, valid engine preference), prevents overlapping batches, forwards `conversions:progress` events, handles `conversions:cancel`, and exposes `conversions:engines`.
- **`settings.ts`:** `settings:get` and `settings:update` backed by `SettingsStore`.
- **`window.ts`:** Window minimize/toggle-maximize/close/is-maximized and runtime `app:version`.

### 3.6 Renderer (`src/renderer/src/`)

- **`App.tsx`:** Connects settings, metadata and the batch hook to the title bar, conversion workspace, drawer, footer and shortcut modal. Coordinates queue focus, shortcut commands and directory error dismissal across sections. It marks background regions `inert` while `KeybindsModal` is open, coordinates global overlays, and applies layered dismissal priority (`recording` → open `EngineSelect` menu → `KeybindsModal` → `SettingsDrawer` → operational error → info notice → queue selection).
- **Hooks (`hooks/`):**
  - `useAppSettings`: Hydrates settings from `window.api.getSettings()` (using `localStorage` only as an instant first-paint cache), applies theme/zoom effects, manages preference/keybind updates, and owns the settings cache, default directory picker and drawer-specific directory error. Cancelling the picker leaves feedback unchanged.
  - `useAppMetadata`: Fetches engine statuses and runtime `appVersion` independently, ignoring late responses after unmount. Empty engine statuses optimistically allow conversion while discovery is pending or unavailable, so **Ready does not confirm engine detection**.
  - `usePreventFileNavigation`: Prevents browser navigation on dragover and drop for the lifetime of App, even when the drop zone is hidden.
  - `useConversionBatch`: Single owner of queue items, `MAX_BATCH_SIZE` capacity enforcement, stable ID tracking across 150 ms exit animations and async intake invalidation, selection, active-run progress/cancellation, partial retries, operational vs. batch/row error separation, and per-submission preference/destination capture with `resultDirectory` independent of live setting changes.
  - `useKeyboardShortcuts`: Maintains a single `window` keydown listener (`useEffectEvent`) dispatching user-configurable `settings.keybinds`, blocking background commands when `KeybindsModal` is open, and requiring queue focus for queue selection/deletion shortcuts. Capture-phase listeners in `KeybindsModal` and `EngineSelect` handle local shortcut recording and open dropdown dismissal.
- **Components (`components/`)** — `ConversionWorkspace` composes file intake, progress, summary, engine controls, notices, the queue, the configured directory and conversion actions. It consumes a type-only `ConversionWorkspaceBatch` contract from the batch hook and passes focused props to child components. The hook result extends this contract with application commands such as clearing the queue. App coordinates clearing with drawer feedback. The workspace holds no separate queue or run state.
- **Utilities (`utils/`)** — `batchLifecycle.ts` derives state and handles queue transitions. `batchActions.ts` defines eligibility, including whether the selection contains editable rows. Buttons and shortcuts use the same primary command in the batch hook to start or retry. `conversionActions.ts` derives button presentation. `operationalErrors.ts`, `keybinds.ts` and `colorContrast.ts` handle feedback, shortcuts and contrast calculations.
- **Types (`types/ui.ts`)** — Shared renderer data includes queue items, summaries, drop feedback and footer status. Component props and hook interfaces stay with their owners.

#### Dependency direction and tests

App composes components and calls hooks. Components and hooks can use renderer utilities, renderer types and shared contracts. Utilities do not import React, components or hooks. Hooks own application effects and access privileged operations through the preload bridge. The title bar uses the same bridge for native window controls. Local menu and recording listeners stay with their components.

Renderer unit tests live beside their subjects in `hooks/__tests__/` and `utils/__tests__/`. The recursive npm scripts distinguish `*.unit.test.ts` from `*.integration.test.ts`. The Node TypeScript project checks renderer tests and the web project excludes them.

## 4. Packaging & Runtime Boundaries

Packaged Windows x64 builds are produced with `electron-builder` (`electron-builder.yml`):

- **Targets:** NSIS assisted installer (`file-converter-<version>-x64-setup.exe`) and portable executable (`file-converter-<version>-x64-portable.exe`), outputting to `dist/`.
- **App ID:** `com.file-converter.app` (matches `electronApp.setAppUserModelId` in `src/main/index.ts`).
- **ASAR:** Application bundles (`out/**`) and runtime dependencies (`@electron-toolkit/utils`, `electron-log`) are packaged inside `app.asar`. `resources/**` is unpacked via `asarUnpack`.
- **External processes & temp files:** Neither conversion engines nor temp files rely on writing inside `app.asar`:
  - Temp workspaces are created in the user-selected `outputDirectory` (same filesystem for hard-link publishing).
  - Settings are stored in Electron's `userData` directory (`%APPDATA%\file-converter\settings.json`).
  - Logs are managed by `electron-log` in Electron's standard log directory.
  - LibreOffice and Microsoft Office are discovered externally on the host OS.
- **Uninstall behavior:** `deleteAppDataOnUninstall: false` preserves user preferences and logs when uninstalling.

## 5. Design Constraints

The following architectural boundaries must be preserved:

### 5.1 Process Isolation

- Renderer accesses privileged capabilities only through the sandboxed preload API (`sandbox: true`).
- Main process validates all IPC arguments before performing filesystem, process, or dialog operations.

### 5.2 Separation of Responsibilities

- Conversion manager handles orchestration, conflict detection, engine selection, cancellation propagation, and result aggregation.
- Conversion engines handle individual request validation, process execution, output publishing, and temp workspace cleanup.
- Utilities remain focused and independent of engines and UI.

### 5.3 Engine Independence & Dependency Direction

- Engines remain usable independently of the conversion manager and UI.
- Lower-level utilities and `src/shared/` never depend on higher-level adapters, IPC, or renderer code.

### 5.4 Failure & Collision Isolation

- One failed conversion never halts unrelated items in a batch ([ADR-001](decisions/001-batch-failure-policy.md)).
- Conflicting batch output paths are all rejected prior to execution ([ADR-002](decisions/002-batch-output-collisions.md)).
- Existing files on disk are never overwritten.

## 6. Release Pipeline

- `.github/workflows/ci.yml`: Runs format check, lint, typecheck, unit tests & build across Linux/Windows/macOS, plus LibreOffice integration tests on Ubuntu.
- `.github/workflows/release.yml`: Triggered on `v*` tag pushes on `windows-latest` with Node.js 24. Validates tag/manifest/lockfile version consistency, refuses to modify already published releases, runs quality checks and unit tests, packages both Windows x64 artifacts via `npm run build:win`, verifies artifact existence/non-emptiness, and creates or updates a **draft** GitHub Release with generated notes (marking SemVer pre-release versions appropriately).
