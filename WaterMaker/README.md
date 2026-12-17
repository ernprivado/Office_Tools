# WaterMaker

A small offline app that puts a text watermark on a photo or on every page of a PDF.

- **Input:** a photo (JPG, PNG, HEIC where the device supports it, …) or a PDF, plus the text
- **Style:** repeat diagonally (tiled) or a single watermark in the center
- **Opacity:** Very light (12%), Medium (25%), Heavy (42%). Heavy is still see-through.
- **Color:** gray, black, red, blue
- **Output:** `<original name>_<watermark text>.jpg/png/pdf` (e.g. `contract_CONFIDENTIAL.pdf`), saved with the system "Save as" dialog
- Works with no internet connection. Any language or emoji works, in PDFs too.

## How it is built

| Part | What | Where |
|---|---|---|
| App shell | [Tauri 2](https://v2.tauri.app) (Rust). One codebase for macOS, Windows, iOS and Android | `src-tauri/` |
| UI + watermark logic | Plain HTML/CSS/JS, no build step | `src/` |
| PDF editing | [pdf-lib](https://pdf-lib.js.org) 1.17.1, bundled (MIT) | `src/vendor/` |

All the watermark code is in `src/watermark.js`. Rust only opens the window and handles the native save dialog.

## Try it without building anything

Serve the `src` folder and open it in a browser:

```bash
cd src && python3 -m http.server 8000
```

Then go to http://localhost:8000. In a browser, Save downloads the file.

## One-time setup (all platforms)

1. Install Rust: https://rustup.rs
2. Install Node.js 18 or later: https://nodejs.org
3. In this folder:

```bash
npm install
```

```bash
npx tauri icon app-icon.png
```

(`app-icon.png` is a placeholder. Swap in your own 1024×1024 PNG and run the icon command again.)

4. Change `"identifier"` in `src-tauri/tauri.conf.json` from `com.yourname.watermaker` to your own reverse-domain ID. App stores require it to be unique.

## macOS

Needs Xcode Command Line Tools (`xcode-select --install`).

```bash
npx tauri dev
```

```bash
npx tauri build
```

Output: `src-tauri/target/release/bundle/dmg/` and `.../macos/WaterMaker.app`.

## Windows

Build on a Windows PC. Install "Microsoft C++ Build Tools" (Desktop development with C++). WebView2 is already part of Windows 10 and 11.

```bash
npx tauri build
```

Output: `.msi` and `.exe` installers in `src-tauri\target\release\bundle\`.

## iOS (needs a Mac)

Needs the full Xcode from the App Store. To install on a real iPhone you need an Apple ID. To publish you need a paid Apple Developer account.

```bash
rustup target add aarch64-apple-ios aarch64-apple-ios-sim
```

```bash
npx tauri ios init
```

```bash
npx tauri ios dev
```

```bash
npx tauri ios build
```

## Android

Install Android Studio. In its SDK Manager, add the SDK Platform, Platform-Tools, NDK and Command-line Tools. Then set the environment variables (macOS paths shown):

```bash
export JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home"
export ANDROID_HOME="$HOME/Library/Android/sdk"
export NDK_HOME="$ANDROID_HOME/ndk/$(ls -1 $ANDROID_HOME/ndk | tail -1)"
```

```bash
rustup target add aarch64-linux-android armv7-linux-androideabi i686-linux-android x86_64-linux-android
```

```bash
npx tauri android init
```

```bash
npx tauri android dev
```

```bash
npx tauri android build
```

Output: an `.apk` and an `.aab` under `src-tauri/gen/android/app/build/outputs/`.

## Notes

- Very large photos (over 16 megapixels, e.g. 48 MP iPhone shots) are scaled down to 16 MP. That is the iOS limit for image processing in an app like this. The app tells you when it happens.
- The watermark is placed on top of the content. It is not a security feature: anyone with a PDF editor can delete it.
- Password-protected PDFs may not open.
