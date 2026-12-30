# Decide Yes or No

A hybrid mobile app (**iOS & Android** via **Capacitor** + **Vite**) that fairly decides **Yes or No** on behalf of the user in **23 languages** (all 22 Scheduled Languages of India plus English).

## Features

- **Fixed App Name:** `Decide Yes or No` (configured across Web, Android `strings.xml`, iOS `Info.plist`, and `capacitor.config.json`).
- **23 Languages Supported:** Assamese, Bengali, Bodo, Dogri, English, Gujarati, Hindi, Kannada, Kashmiri, Konkani, Maithili, Malayalam, Marathi, Meitei, Nepali, Odia, Punjabi, Sanskrit, Santali, Sindhi, Tamil, Telugu, and Urdu — with native scripts, Noto typography, RTL rendering, and romanized pronunciation.
- **Language Selection & Primary Language:**
  - Instantly switch display languages via the quick dropdown or searchable mobile bottom-sheet picker.
  - Star any language as your **Primary Language** — persisted natively using `@capacitor/preferences` (Android `SharedPreferences` / iOS `UserDefaults`) with `localStorage` fallback on web.
- **Native Mobile Integrations (Capacitor):**
  - `@capacitor/haptics` — tactile feedback during the decision flip and result reveal.
  - `@capacitor/preferences` — native persistent storage for primary language, sound, and theme.
  - `@capacitor/status-bar` — automatically syncs status bar style and color with light/dark theme.
  - `@capacitor/splash-screen` — smooth native splash screen transition.
  - Safe-area inset support (`viewport-fit=cover`) for notched/edge-to-edge screens.

## Getting Started

Install dependencies:

```bash
npm install
```

### Run in Browser (Web Dev)

```bash
npm run dev
```

### Build & Sync to Mobile Platforms

```bash
npm run sync
```

### Run on Android

```bash
npm run android
```

Or run directly on a connected device/emulator:

```bash
npx cap run android
```

### Run on iOS

```bash
npm run ios
```

Or run directly on a simulator/device:

```bash
npx cap run ios
```
