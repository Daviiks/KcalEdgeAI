# KcalEdge AI

> **Edge-First Hybrid AI Nutrition Tracker & Smart Fridge Companion**  
> Built for **Google Firebase #BuildHybridAI 2026** across **Web (Chrome)** and **Android** using **Firebase AI Logic Hybrid Inference**, **Firebase App Check**, **Cloud Firestore**, **Firebase Auth**, **Firebase Remote Config**, and **Firebase Hosting**.

[![License](https://img.shields.io/badge/License-Apache_2.0-10B981.svg)](./LICENSE)
[![Platforms](https://img.shields.io/badge/Platforms-Web_(Chrome)_%7C_Android-6366F1.svg)](#architecture)

---

## Overview & Value Proposition

Most calorie trackers send every keystroke and personal health log to remote cloud APIs, forcing users to wait behind loading spinners while burning server token budgets.

**KcalEdge AI** solves this with **Firebase AI Logic Hybrid Inference**:
- **Zero-Latency Edge Execution:** When **Gemini Nano 4** is available locally (such as on desktop Google Chrome or AICore-enabled Android phones), natural-language meal parsing, smart-fridge recipe calibration, and private health coaching run **100% on-device**—even completely offline—at **$0.00 inference cost**.
- **Seamless Automatic Cloud Fallback:** On mid-range Android hardware without local AICore NPU support, or when analyzing complex meal/fridge photos, the exact same `PREFER_ON_DEVICE` code path automatically routes requests to **Gemini 3.8 Flash / 3.5 Flash-Lite** in the cloud.
- **Real-Time Cross-Platform Sync:** Logged meals and scanned fridge ingredients synchronize immediately between Web and Android via **Cloud Firestore** (protected by **Firebase App Check** and **Spark-plan safe `limit(30)` queries**).

---

## Architecture

```mermaid
flowchart LR
    subgraph Clients["Multi-Platform Clients (Web & Android)"]
        WEB["Web App / PWA\n(React + TypeScript in Chrome)"]
        AND["Android App\n(Kotlin + Jetpack Compose)"]
    end

    subgraph HybridSDK["Firebase AI Logic Hybrid Inference SDK"]
        ROUTER{"Inference Mode\n(PREFER_ON_DEVICE /\nONLY_ON_DEVICE /\nPREFER_IN_CLOUD)"}
        NANO["On-Device Gemini Nano 4\n(Chrome Built-in AI / Android AICore)"]
        CLOUD["Cloud Gemini 3.8 Flash\n(Multimodal Vision & Fallback)"]
    end

    subgraph Firebase["Firebase Services"]
        APPCHECK["Firebase App Check\n(ReCaptcha / Play Integrity / Debug)"]
        AUTH["Firebase Auth\n(1-Click Demo Guest + Google)"]
        FS["Cloud Firestore\n(users/{uid} & syncRooms, limit 30)"]
        RC["Firebase Remote Config\n(ai_inference_mode & goals)"]
    end

    WEB --> APPCHECK
    AND --> APPCHECK
    WEB --> ROUTER
    AND --> ROUTER
    ROUTER -->|"Local runtime ready\nor Strict Privacy / Offline"| NANO
    ROUTER -->|"No local AICore\nor Image Vision"| CLOUD
    APPCHECK --> CLOUD
    RC -->|"Live routing config"| ROUTER
    WEB <-->|"Real-time Sync"| FS
    AND <-->|"Real-time Sync"| FS
    AUTH --> FS
```

---

## Key Features

1. **Hybrid AI Telemetry & Hardware Router (`HybridEngineScreen` / `TelemetryTab`)**
   - Live status pill showing exactly where every prompt ran (`On-Device • Gemini Nano 4`, `Cloud Fallback • Gemini 3.5 Flash-Lite`, or `Local Edge Catalog`), round-trip latency in `ms`, and estimated cloud tokens saved.
   - Interactive mode switcher (`PREFER_ON_DEVICE`, `ONLY_ON_DEVICE`, `PREFER_IN_CLOUD`) synced with **Firebase Remote Config**, plus an **Offline Simulation** toggle.
2. **Zero-Latency Live Macro Bar (`DiaryScreen` / `DiaryAndLiveTab`)**
   - Parses natural-language meals *as you type* (450 ms debounce) into structured food items, gram weights, calories, protein, fat, and carbs—plus **Scan Meal Photo** for multimodal Cloud Gemini fallback.
3. **Smart Fridge Inventory (`FridgeScreen` / `FridgeTab`)**
   - Track groceries by category (`Protein`, `Vegetables`, `Dairy`, `Grains`, `Fruits`), highlight items expiring in `<= 2` days, adjust portion weights (`-50g` / `+50g`), scan receipts or fridge photos via Cloud Vision, sync in real time via Firestore, and hand off ingredients to AI Chef.
4. **Recipes & AI Chef (`RecipesScreen` / `RecipesTab`)**
   - Choose specific fridge ingredients (including expiring-first selection), generate tailored high-protein recipes calibrated to remaining daily calories and protein via Gemini Nano 4 / Cloud fallback, bookmark saved recipes persistently, browse offline curated Classics, and log any recipe directly to Diary.
5. **100% On-Device Privacy Health Coach (`ONLY_ON_DEVICE`)**
   - Analyzes sensitive daily nutrition trends on-device so personal dietary metrics never leave the device unless the user explicitly opts into Cloud Fallback on hardware without AICore.
6. **Spark-Safe Quota Architecture**
   - A 75-food open catalog (`shared/foods-catalog.json`) lives locally in both clients (`0` Firestore reads). Only active user diary and fridge items sync via Firestore with `limit(30)` and strict `firestore.rules`.

---

## Repository Structure

```text
KcalEdgeAI/
├── LICENSE                         # Apache License 2.0
├── README.md
├── shared/
│   └── foods-catalog.json          # 75-item local nutrition catalog (0 DB reads)
├── web-app/                        # React + TypeScript + Vite + Tailwind + firebase/ai
│   ├── .env.example
│   ├── firebase.json
│   ├── firestore.rules
│   └── src/
│       ├── data/                   # Shared TS types & catalog helpers
│       ├── firebase/               # client.ts, firestoreSync.ts, nanoRuntime.ts, hybridRouter.ts, hybridAi.ts
│       └── components/             # DiaryScreen, FridgeScreen, RecipesScreen, PrivacyCoachScreen, HybridEngineScreen, SourceBadge
└── android-app/                    # Kotlin + Jetpack Compose + Material 3 + firebase-ai-ondevice
    ├── build.gradle.kts
    ├── settings.gradle.kts
    └── app/
        ├── build.gradle.kts
        ├── google-services.example.json
        └── src/main/java/dev/hybridai/kcaledge/
            ├── KcalEdgeApp.kt      # App Check setup (Debug + Play Integrity)
            ├── MainActivity.kt
            ├── ai/HybridAiService.kt
            ├── data/               # Models, LocalFoodCatalog, FirestoreSyncRepository
            └── ui/                 # KcalEdgeDashboard, DiaryTab, FridgeTab, RecipesTab, CoachAndEngineTabs, UiComponents, Theme
```

---

## Quick Start

### 1. Firebase Project Setup (Optional for Sandbox, Required for Live Cloud & Sync)
1. Create a Firebase project and enable **Firebase AI Logic** (Gemini Developer API), **Firebase Authentication** (Anonymous & Google providers), **Cloud Firestore**, **Firebase Remote Config**, and **Firebase App Check**.
2. Deploy `web-app/firestore.rules` to your Firestore database.
3. App Check debug tokens are supported for local judge evaluation in both Web and Android debug builds.

### 2. Run the Web App (`web-app/`)
```bash
cd web-app
cp .env.example .env   # Optional: populate with your Firebase Web credentials (or leave blank for Edge Sandbox Mode)
npm install            # or pnpm install
npm run dev
```
To test **On-Device Gemini Nano 4** in desktop Google Chrome:
- Enable `chrome://flags/#optimization-guide-on-device-model` (`Enabled BypassPerfRequirement`) and `chrome://flags/#prompt-api-for-gemini-nano` (`Enabled`).
- Restart Chrome, open the app, click the **Telemetry Pill** -> **Check / Warm Up Gemini Nano 4**.

### 3. Build & Run the Android App (`android-app/`)
1. Copy `android-app/app/google-services.example.json` to `android-app/app/google-services.json` and replace with your Firebase Android config (or leave the example file to build and test in **Edge Sandbox Mode**).
2. Build the debug APK:
```bash
cd android-app
./gradlew assembleDebug
```
3. Install on any Android 9+ (API 28+) device or emulator. On devices with AICore + Gemini Nano, `PREFER_ON_DEVICE` runs locally; on mid-range devices without AICore, Firebase AI Logic automatically invokes Cloud Gemini fallback (`gemini-3.5-flash-lite` / `gemini-3.8-flash`).

### 4. Instant Judge Testing Tips
- Click **Load Demo Day** in the top bar on Web or Android to populate realistic meals and fridge ingredients in 1 click.
- Use **Pair Device** (`KCAL-XXXXXX`) to synchronize meals and fridge scans between Chrome Desktop and Android in real time.

---

## License

Licensed under the [Apache License, Version 2.0](./LICENSE).
