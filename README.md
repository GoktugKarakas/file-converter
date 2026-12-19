# File Converter

A local desktop application for batch-converting documents to PDF, built with Electron, React, and TypeScript.

> **Status: Beta pre-release (`1.0.0-beta.1`).** Windows x64 installer and portable builds are available through manual/automated draft releases. Conversion engines are external prerequisites and are not bundled.

## Features

- Convert single files or mixed-format batches (`.docx`, `.pptx`, `.xlsx`) to `.pdf` locally.
- Add files via drag-and-drop (with valid/invalid dropzone feedback) or the native file picker.
- Choose between **Automatic**, **Microsoft Office** (Windows), or **LibreOffice** conversion engines, with live availability detection.
- Track real-time per-file conversion progress, batch completion summary, and inline error details.
- Cancel running batches cleanly with active process termination and temporary workspace cleanup.
- Retry failed or cancelled items without re-running already converted files.
- Open the output folder directly from the UI and preserve existing files (duplicate batch targets and existing outputs are rejected rather than overwritten).
- Customize theme (Dark, Light, System), interface zoom (`85%`–`125%`), preferred engine, default output directory, and keyboard shortcuts.
- Persist preferences atomically in the user data directory (`%APPDATA%\file-converter\settings.json` on Windows).

### Supported conversions

| Input   | Output | Engines                                 |
| ------- | ------ | --------------------------------------- |
| `.docx` | `.pdf` | LibreOffice, Microsoft Word (Win)       |
| `.pptx` | `.pdf` | LibreOffice, Microsoft PowerPoint (Win) |
| `.xlsx` | `.pdf` | LibreOffice, Microsoft Excel (Win)      |

### Default keyboard shortcuts

Shortcuts can be viewed and rebound from the **Keyboard shortcuts** button in the footer, **Settings → Customize keybinds**, or `Ctrl+/`:

| Shortcut       | Action                                         |
| -------------- | ---------------------------------------------- |
| `Ctrl+O`       | Add files                                      |
| `Ctrl+Enter`   | Start conversion / Retry failed                |
| `Ctrl+Shift+O` | Open output directory                          |
| `Ctrl+,`       | Toggle settings drawer                         |
| `Ctrl+/`       | Open keyboard shortcuts menu                   |
| `Ctrl+A`       | Select all queue items (when queue is focused) |
| `Delete`       | Remove selected queue items (when focused)     |
| `Esc`          | Close dialog / settings / notice / selection   |
| `Ctrl++`       | Zoom in                                        |
| `Ctrl+-`       | Zoom out                                       |
| `Ctrl+0`       | Reset zoom                                     |

## Windows installation

Two Windows x64 distributions are produced for release `1.0.0-beta.1`:

| Artifact                                       | Type                | Notes                                                                                                                                                                                    |
| ---------------------------------------------- | ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `file-converter-1.0.0-beta.1-x64-setup.exe`    | Assisted installer  | Multi-step NSIS wizard with custom install directory, Desktop & Start Menu shortcuts, uninstaller, and launch option. Per-user install by default; preserves user settings on uninstall. |
| `file-converter-1.0.0-beta.1-x64-portable.exe` | Portable executable | Runs without installation. User preferences are still stored in `%APPDATA%\file-converter\settings.json`.                                                                                |

> **Unsigned executables:** Windows x64 beta builds are **not code-signed**. Windows SmartScreen may display an "Unknown publisher" warning when running the installer or portable executable. Verify you downloaded the artifact from the official [GitHub Releases](https://github.com/GoktugKarakas/file-converter/releases) page before proceeding.

## System requirements

- **Operating system:** Windows 10 or Windows 11 (64-bit / x64) for the distributed binaries.
- **No Node.js required** to run packaged builds.
- **External conversion engine (at least one required):**
  - [LibreOffice](https://www.libreoffice.org/download/download-libreoffice/) (installed and discoverable via `PATH` or default install folders), **or**
  - Microsoft Office (Word, Excel, and/or PowerPoint) on Windows with COM automation registered.
- Development from source requires **Node.js 24** and **npm**.

## Building from source

```bash
git clone https://github.com/GoktugKarakas/file-converter.git
cd file-converter
npm ci
```

Run in development mode:

```bash
npm run dev
```

Run quality checks and tests:

```bash
npm run check
```

Build production bundles without packaging:

```bash
npm run build
```

Generate local Windows x64 packaging outputs (never auto-publishes):

```bash
# Unpacked app in dist/win-unpacked/
npm run build:unpack

# NSIS installer + portable executable in dist/
npm run build:win
```

Expected artifacts in `dist/`:

- `dist/file-converter-1.0.0-beta.1-x64-setup.exe`
- `dist/file-converter-1.0.0-beta.1-x64-portable.exe`

## Automated releases

Pushing a version tag matching `v*` triggers `.github/workflows/release.yml` on `windows-latest`:

1. Checks that the tag version matches `package.json` and `package-lock.json`.
2. Refuses to modify an already published release (draft reruns overwrite uploaded assets).
3. Installs dependencies with `npm ci` and runs format, lint, typecheck, and unit tests.
4. Builds both Windows x64 artifacts with `npm run build:win` and verifies both files exist and are non-empty.
5. Creates (or updates) a **draft** GitHub Release with generated notes and automatic pre-release marking for SemVer pre-release tags (such as `v1.0.0-beta.1`).

Releases remain drafts until reviewed and published manually on GitHub.

To prepare a release:

```bash
# 1. Ensure package.json and package-lock.json versions match the target version
# 2. Commit and push to your release branch
# 3. Create and push the matching tag:
git tag v1.0.0-beta.1
git push origin v1.0.0-beta.1
```

## Known limitations

- Only Windows x64 release binaries are built and verified for this beta; macOS and Linux configurations exist in `electron-builder.yml` but are not distributed yet.
- Executables are unsigned (SmartScreen warning expected).
- Automatic in-app updates are not implemented.
- Only `.docx`, `.pptx`, and `.xlsx` to `.pdf` conversions are supported.
- LibreOffice and Microsoft Office are not bundled and must be installed separately.
- Batch conversions run sequentially (one file at a time).
- Two inputs targeting the same output filename in the same batch are both rejected, and existing output files are never overwritten.
- No project license has been selected or added to this repository yet.

## License

This repository does not currently contain a `LICENSE` file or license declaration. No license has been granted by default.
