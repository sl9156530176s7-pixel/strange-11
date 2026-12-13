# STRANGE 11

**One AI. Multiple Intelligences. Unlimited Possibilities.**  
**Created by STRANGE CREATION · Founder & Creator: Soham Lokhande**

---

## Architecture Overview

- **Frontend**: React 19, TypeScript, Tailwind CSS v4, `react-markdown`, `remark-math` + `rehype-katex`, `lucide-react`.
- **PWA & Offline Shell**: `vite-plugin-pwa` (Workbox service worker, Web App Manifest, PNG + Maskable + Apple Touch icons, in-app install prompt, offline status banner).
- **Backend**: Node.js 22 + Express + TypeScript (`server.ts`) with modular route layers (`auth`, `chat`, `workspace`, `studio`).
- **Database & Storage**: Embedded SQLite (`node:sqlite` `DatabaseSync`) stored in `data/strange11.db` with per-user foreign-key data separation and path-confined uploads in `data/uploads/`.
- **AI Provider Layer**: Official `@google/genai` server SDK + OpenAI / OpenAI-compatible / Local HTTP streaming adapters with honest server-side key detection.
- **Colab-Style Coding Lab**: Browser-isolated Web Worker sandbox (`Python` via Pyodide WebAssembly + `JavaScript`/`TypeScript` via server syntax-only `esbuild` transform and worker sandbox) with blocked network globals, `/workspace` file mounts, and strict timeouts—arbitrary user code never runs on the main Node.js server.

---

## 17 Integrated Pages

1. Home Dashboard
2. AI Chat (streaming, regenerate, edit, stop, temporary chat, pin, export)
3. Model Explorer (live provider checks + live test bench)
4. Voice Assistant (Web Speech + Gemini STT/TTS in English, Hindi, Marathi)
5. Coding Lab (multi-language AI assistant + isolated runner)
6. Notebook Workspace (Google Colab-style `.ipynb` / `.py` / `.ts` cells)
7. Creative Studio (text-to-image, presets, uploaded image editing)
8. Image Understanding (OCR, diagrams, charts, image comparison)
9. File Intelligence (PDF, DOCX, TXT, CSV, XLSX, PPTX, images + PDF/DOCX export)
10. Research Center (live Google Search grounding + URL reader)
11. Data Analysis (deterministic spreadsheet statistics, cleaning, charts, AI insights)
12. Project Workspace (custom instructions & linked assets)
13. AI Agents (multi-step planning, pause/resume/cancel, approval gate)
14. Memory Center (user-controlled memory CRUD + global toggle)
15. Chat History (searchable archive)
16. Settings (profile, dark/light mode, reduced motion, sessions, export, deletion)
17. About STRANGE 11

---

## Setup & Development

1. Install dependencies:
   ```bash
   npm install
   ```
2. Configure environment variables (or AI Studio **Settings > Secrets**):
   - `GEMINI_API_KEY`: Required for Google Gemini models, Search grounding, Image Studio, and Voice.
   - `OPENAI_API_KEY` *(optional)*: Enables OpenAI models (`gpt-4o`, `gpt-4o-mini`, `o3-mini`, `dall-e-3`).
   - `COMPAT_AI_BASE_URL`, `COMPAT_AI_API_KEY`, `COMPAT_AI_MODEL` *(optional)*: OpenAI-compatible APIs.
   - `LOCAL_AI_BASE_URL`, `LOCAL_AI_MODEL` *(optional)*: Local Ollama/vLLM server.
3. Start development server on port `3000`:
   ```bash
   npm run dev
   ```

---

## Production Build & Deployment

```bash
npm run build
npm start
```

`npm start` launches `NODE_ENV=production tsx server.ts` serving both `/api/*` and the built PWA bundle in `dist/` on port `3000` (or `process.env.PORT`).

---

## Testing

```bash
STRANGE_TEST_MODE=1 npx tsx --test tests/strange11.test.ts
npm run lint
npm run build
```
