# VoiceGuard — Simplified Call Quality Auditing

A lightweight call-center compliance auditing app built with **Express** (Node.js), **Next.js**, and **JSON file storage**.

## Features

- **Audio Upload & Transcription**: Upload MP3/WAV/M4A recordings and transcribe them with Deepgram (`nova-2` with speaker diarization), or test immediately with the built-in sample fallback when no API key is set.
- **Compliance Auditing**: Evaluates calls against custom checklist rules using OpenRouter AI (with automatic phrase-matching fallback).
- **Audit Workspace**: Synchronized audio player, speaker-labeled transcript (`AGENT` / `CUSTOMER`) with click-to-seek, `.vtt` export, timestamped audit notes, manual Pass/Fail overrides, and score calculation.
- **Compliance Rule Manager**: Create, edit, and delete compliance rules (`/compliance`).

## Project Structure

```
VoiceGuard/
├── api/
│   ├── index.js        # Express REST API & static /uploads
│   ├── db.js           # JSON file storage (api/data/db.json) + default rules
│   ├── services.js     # Deepgram STT, OpenRouter AI / phrase fallback, scoring
│   └── uploads/        # Uploaded audio files
├── web/
│   └── src/
│       ├── lib/api.ts              # Fetch helper & TypeScript types
│       ├── components/             # Layout, UploadCard, AudioPlayer, TranscriptView, ChecklistView
│       └── pages/                  # Overview (/), Workspace (/workspace, /workspace/[id]), Rules (/compliance)
├── dev.js              # Starts both API (port 3001) and Web (port 3000)
└── .env.example        # Optional DEEPGRAM_API_KEY and OPENROUTER_API_KEY
```

## Quick Start

1. Install dependencies (if needed):
   ```bash
   npm install
   ```

2. (Optional) Copy `.env.example` to `.env` and add your API keys:
   ```env
   DEEPGRAM_API_KEY=your_deepgram_key
   OPENROUTER_API_KEY=your_openrouter_key
   ```
   > Without keys, the app still runs cleanly using sample transcripts and phrase matching.

3. Start both servers:
   ```bash
   npm run dev
   ```
   - Web UI: `http://localhost:3000`
   - API: `http://localhost:3001`
