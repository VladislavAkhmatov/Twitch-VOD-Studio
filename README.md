# 🎬 Twitch VOD Studio

![Platform](https://img.shields.io/badge/Platform-Windows-0078D6?logo=windows&logoColor=white)
![Electron](https://img.shields.io/badge/Electron-33-47848F?logo=electron&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-18%2B-339933?logo=node.js&logoColor=white)
![Emotes](https://img.shields.io/badge/Emotes-7TV%20%7C%20BTTV%20%7C%20FFZ-9146FF?logo=twitch&logoColor=white)
![Languages](https://img.shields.io/badge/UI-English%20%7C%20Russian-00B4D8)
![License](https://img.shields.io/badge/License-MIT-success)

**Twitch VOD Studio** is a desktop application for Windows built with **Electron** that lets you watch Twitch stream recordings (VODs), select custom time ranges directly on the player timeline, download video clips or full VODs losslessly as `.mp4`, and view or export the synchronized stream chat complete with **Twitch**, **7TV**, **BetterTTV (BTTV)**, and **FrankerFaceZ (FFZ)** emotes.

---

## ✨ Features

### 📺 Built-in HLS Player
- **Instant VOD Loading**: Paste any Twitch VOD URL (e.g., `https://www.twitch.tv/videos/123456789`, timestamps like `?t=01h23m45s`, or raw numeric VOD IDs) and click **"Open VOD"**.
- **Stream Quality Selector**: Seamlessly switch between all available qualities (`1080p60 (Source)`, `720p60`, `720p`, `480p`, `360p`, `160p`, `Audio Only`) while preserving your exact playback position.
- **Storyboard Thumbnail Previews**: Hover over the timeline or drag clip handles to inspect frame thumbnails and timestamps in real time.
- **Playback Controls**: Adjustable playback speed (`0.5x` – `2.0x`), volume slider, fullscreen mode, keyboard shortcuts, and a recently watched VODs history.

### ✂️ Lossless Clip & Full VOD Downloader
- **Interactive Timeline Clipping**: Drag the **`[` (Start)** and **`]` (End)** handles directly on the player timeline, adjust the dual-range slider, or enter exact `HH:MM:SS` timestamps manually.
- **Clip Preview Mode**: Click **"▶ Preview Clip"** to play back your exact selection before exporting.
- **Zero-Reencode `.mp4` Output**: Multi-threaded HLS segment downloading (`fMP4` & `MPEG-TS`) combined with instant lossless remuxing via bundled **FFmpeg** (`ffmpeg-static`) — no external FFmpeg installation required.
- **Download Manager**: Real-time progress bar, download speed, ETA, cancellation support, and one-click buttons to open the finished file or reveal it in File Explorer.

### 💬 Chat Replay & Exporter (7TV / BTTV / FFZ)
- **Collapsible Chat Column**: Live-synced chat replay right next to the video player, automatically resyncing whenever you seek across the timeline.
- **Full Third-Party Emote Support**: Automatically loads global and channel-specific emotes from **7TV** (including animated `.webp` and overlaid *Zero-Width* emotes), **BetterTTV**, and **FrankerFaceZ**, alongside native Twitch emotes and subscriber/moderator badges.
- **Interactive Chat**: Hover over any emote to preview it enlarged with its code and provider; click any message timestamp to seek the video player to that moment; scroll up to pause auto-scroll while reading.
- **Chat Downloader**: Export chat messages for either your **selected clip range** or the **entire VOD** in `.html`, `.txt`, or `.json` format.

### 🌐 Bilingual Interface & Sub-Only VODs
- **English & Russian UI**: Switch between **English (`EN`)** and **Russian (`RU`)** at any time with a single click in the top titlebar or inside **Settings**.
- **Subscriber-Only VOD Support**: Public VODs work out of the box without login. For subscriber-only recordings on channels you subscribe to, you can optionally add your Twitch `auth-token` in **Settings**.

---

## 🚀 Getting Started

### Prerequisites
- **OS**: Windows 10 / 11 (x64)
- **Node.js**: v18.0 or newer ([Download Node.js](https://nodejs.org/))

### Installation

```bash
git clone https://github.com/VladislavAkhmatov/Twitch-VOD-Studio.git
cd Twitch-VOD-Studio
npm install
```

### Running the App

Via terminal:
```bash
npm start
```

Or simply double-click **`start.bat`** in the project root folder.

---

## 📖 How to Use

1. **Open a VOD**:
   - Paste a Twitch VOD URL on the home screen (using **"Paste"** or `Ctrl+V`) and click **"Open VOD"**.
2. **Choose Playback & Download Quality**:
   - Select your desired playback quality in the bottom bar of the player, and pick your target export quality in the middle panel (with automatic file size estimation).
3. **Select & Download a Clip or Full VOD**:
   - Drag the cyan **`[`** and **`]`** markers on the player timeline, press **`[ Start`** / **`End ]`** (`I` and `O` keys) at the current frame, or type `HH:MM:SS` manually.
   - Click **"✂ Download Clip (.mp4)"** to save the selected segment, or **"⬇ Download Full VOD (.mp4)"** to save the entire stream.
4. **Watch & Export Chat**:
   - Toggle the chat column anytime with the **"💬 Chat"** button in the top bar.
   - Under **"💬 Download Chat Replay"**, select a format (`HTML`, `TXT`, or `JSON`) and click **"✂ Clip Chat"** or **"⬇ Full Chat"**.
5. **Switch Language**:
   - Click **"🌐 EN / RU"** in the top titlebar (or open **⚙ Settings**) to switch between English and Russian instantly.

---

## ⌨️ Keyboard Shortcuts

| Key | Action |
| :--- | :--- |
| `Space` | Play / Pause |
| `←` / `→` | Seek backward / forward by 10 seconds |
| `I` or `[` | Set **Clip Start** to current frame |
| `O` or `]` | Set **Clip End** to current frame |
| `M` | Mute / Unmute audio |
| `F` | Toggle Fullscreen mode |

---

## 📄 Chat Export Formats

| Format | Description |
| :--- | :--- |
| **HTML (`.html`)** | Standalone dark-themed webpage featuring rendered `7TV`, `BTTV`, `FFZ`, and `Twitch` emote images, channel badges, clickable VOD timestamps, and instant live search by username or message text. |
| **TXT (`.txt`)** | Clean plain-text chat log formatted as `[00:10:04] Username: Message`. |
| **JSON (`.json`)** | Structured JSON archive containing VOD metadata, timestamps, authors, user colors, badges, and parsed emote tokens for analytics or custom rendering. |

---

## 🗂 Project Structure

```text
├── src/
│   ├── main/
│   │   ├── main.js            # Electron main process, window management, file dialogs & IPC
│   │   ├── preload.js         # Secure contextBridge API exposed to renderer
│   │   ├── twitchApi.js       # Twitch GraphQL client, playback tokens, M3U8 & Storyboard parser
│   │   ├── vodDownloader.js   # Multi-threaded HLS segment downloader & lossless FFmpeg MP4 remuxer
│   │   ├── chatService.js     # VOD chat fetcher & global/channel 7TV, BTTV, FFZ emote resolver
│   │   └── chatDownloader.js  # Parallel chat history downloader & HTML / TXT / JSON exporter
│   └── renderer/
│       ├── index.html         # Application layout & UI screens
│       ├── styles.css         # Dark theme styles, custom timeline & chat column styling
│       ├── i18n.js            # English & Russian localization dictionary
│       └── renderer.js        # HLS player controller, timeline clipper, chat sync & download UI
├── package.json               # Project metadata, scripts & dependencies
├── start.bat                  # One-click Windows launcher
└── README.md                  # Project documentation
```

---

## 🛠 Tech Stack

- **[Electron](https://www.electronjs.org/)** — Desktop application framework.
- **[hls.js](https://github.com/video-dev/hls.js/)** — HLS (`fMP4` / `MPEG-TS`) media playback and quality switching.
- **[ffmpeg-static](https://github.com/eugeneware/ffmpeg-static)** — Bundled FFmpeg binary for fast stream-copy MP4 remuxing and trimming.
- **Emote APIs**: [7TV API v3](https://7tv.io/), [BetterTTV API v3](https://betterttv.com/), [FrankerFaceZ API v1](https://www.frankerfacez.com/).

---

## 📜 License

Distributed under the **MIT License**. This project is not affiliated with or endorsed by Twitch Interactive, Inc.
