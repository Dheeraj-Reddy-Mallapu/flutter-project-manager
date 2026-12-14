# FlutterDock — Local Flutter Project Manager

> A fast, local-first web dashboard to discover, categorize, inspect, and batch-clean all your Flutter projects on **Linux**, **macOS**, and **Windows**.

![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)
![Node.js](https://img.shields.io/badge/Node.js-18%2B-339933.svg)
![Local-First](https://img.shields.io/badge/Privacy-100%25%20Local-0284C7.svg)

![FlutterDock Dashboard](docs/screenshot.png)

If you maintain dozens—or hundreds—of Flutter apps, packages, and client folders, keeping track of app names, Gradle/AGP versions, uncommitted Git changes, unpushed branches, and gigabytes of stale `build/` caches gets painful fast. **FlutterDock** scans any root directory on your machine and puts everything into one clean, searchable dashboard.

---

## Features

- **Automatic Discovery & Subfolder Categorization**
  - Select any root projects directory with an interactive local folder browser or direct path input.
  - Recursively detects Flutter apps, plugins, packages, and modules (`pubspec.yaml` + `.metadata`).
  - Automatically labels and groups projects by their subfolder hierarchy (for example, `Root`, `Pragament`, `Games`, or nested subfolders).
- **Platform App Names & Identifiers**
  - Extracts each project's folder name alongside its configured app name and bundle/application ID per platform:
    - **Android**: `AndroidManifest.xml` (`android:label` + `@string/` resolution from `strings.xml`), `build.gradle` / `build.gradle.kts` (`applicationId`, `namespace`)
    - **iOS**: `Info.plist` (`CFBundleDisplayName` / `CFBundleName`), `project.pbxproj` (`PRODUCT_BUNDLE_IDENTIFIER`)
    - **macOS**: `AppInfo.xcconfig` (`PRODUCT_NAME`, `PRODUCT_BUNDLE_IDENTIFIER`), `Info.plist`
    - **Web**: `index.html` (`<title>`, `apple-mobile-web-app-title`), `manifest.json`
    - **Windows**: `main.cpp`, `Runner.rc`, `CMakeLists.txt`
    - **Linux**: `my_application.cc`, `CMakeLists.txt`
- **Versions & Toolchain Matrix**
  - App `versionName` and `versionCode` (build number) from `pubspec.yaml` / Android config.
  - Dart SDK constraints (`pubspec.yaml` & `pubspec.lock`), Flutter SDK / FVM (`.fvm/fvm_config.json`, `.fvmrc`) / `.metadata` channel & revision / `.dart_tool/package_config.json`.
  - Gradle wrapper version, Android Gradle Plugin (AGP), Kotlin, Java/JVM target, Android `compileSdk` / `minSdk` / `targetSdk` / `ndkVersion`, and iOS/macOS deployment targets.
  - Direct runtime, dev, and override **dependencies** from `pubspec.yaml` with exact resolved versions from `pubspec.lock`, `pub.dev` links, and package search across all projects.
- **Git Repository & Sync Health**
  - Detects Git status (own repo, parent monorepo, or no Git), mode (**Online** vs **Local Only**), and hosting provider (**GitHub**, **GitLab**, **Bitbucket**, **Azure**, self-hosted) with clickable remote links.
  - Shows current branch, upstream tracking, **uncommitted/untracked file lists**, and **unpushed commits**.
  - **Safe Cross-OS Line-Ending & Filemode Cleanup**: Byte-verifies unstaged tracked files against `HEAD` and the Git index to separate `CRLF/LF-only` and `chmod mode-only` noise (from switching between Windows and Linux) from real edits, allowing safe per-repo or workspace-wide cleanup without touching real changes.
- **Global & Scoped `flutter clean`**
  - Run `flutter clean` concurrently across **all projects**, a **folder category**, **selected projects**, or a **single project** with live progress streaming and reclaimed disk space tracking.
- **Open With Your Favorite IDE**
  - Automatically detects installed editors on your system and lets you open any project in **Antigravity**, **Android Studio**, **VS Code**, **Cursor**, **IntelliJ IDEA**, **Zed**, **VSCodium**, **Terminal**, or your **File Manager**.
- **Developer UX**
  - Three layout modes (**Cards**, **Sortable Table**, **Grouped by Folder**), Dark/Light themes, `Ctrl+K` / `Cmd+K` instant search, and automatic free-port selection starting from `4321`.

---

## Prerequisites

- **Node.js** (v18 or newer) and `npm`
- **Flutter SDK** (`flutter` on `PATH` or installed in standard locations)
- **Git** (`git` on `PATH`, for repository and working-tree inspection)

---

## Quick Start

### 1. Clone, Install, and Build

```bash
git clone https://github.com/Dheeraj-Reddy-Mallapu/flutter-project-manager.git
cd flutter-project-manager
npm install
npm run build
```

### 2. Start the Local Server

```bash
npm start
```

Open the URL printed in your terminal—by default **http://127.0.0.1:4321**. If port `4321` is already occupied by another local server, FlutterDock automatically selects the next available port (`4322`, `4323`, etc.).

*(Optional: specify a starting port with `PORT=5050 npm start` on Linux/macOS, or `$env:PORT=5050; npm start` in Windows PowerShell.)*

### Development Mode

```bash
npm run dev
```

Runs the Express API server (`127.0.0.1:4321`) and Vite dev server (`localhost:5173`) concurrently with hot reload.

---

## Cross-Platform Notes

- **Linux**: Tested end-to-end (`xdg-open`, system terminals, `/snap/bin/flutter`, Snap/Toolbox/PATH editors).
- **macOS**: Implemented support for `open`, `.app` editor bundles (`Antigravity`, `Android Studio`, `VS Code`, `Cursor`, `IntelliJ IDEA`), and Homebrew Flutter paths (`/opt/homebrew/bin/flutter`).
- **Windows**: Implemented support for `flutter.bat` execution, `where flutter`, common Windows Flutter/IDE install paths, drive-root quick bookmarks (`C:\`, `D:\`, etc.), `explorer`, and `cmd.exe`.

---

## License

[MIT](LICENSE)
