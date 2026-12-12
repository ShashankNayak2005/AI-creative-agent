# Creativa AI

A full-stack conversational AI creative studio for generating and editing images and videos, powered by the **official fal Agent SDK** (`@fal-ai/client@1.11.0-alpha.4` via `createFalClient().agent`), **Cloudflare Workers AI** (`@cf/black-forest-labs/flux-2-klein-4b` free image/editing fallback & `/ai/run` video routing), and **Supabase** persistence.

## Features

- **Conversational Studio UI**: Dark-mode responsive layout with a collapsible sidebar, mobile navigation drawer, New Chat, session history (auto-titled, renameable, delete with confirmation), and Settings modal.
- **Official fal Agent SDK Integration**: Real-time SSE streaming (`agent.responses.create` + `agent.responses.stream`), execution plans, tool/operation progress cards, interactive clarification questions & approval prompts (`agent.responses.answer`), and cancellation (`agent.responses.cancel`).
- **Cloudflare Workers AI Fallback**: Free-tier text-to-image generation and multi-reference image editing via `@cf/black-forest-labs/flux-2-klein-4b`, plus optional `/ai/run` video routing (`CLOUDFLARE_VIDEO_API_TOKEN` + `CLOUDFLARE_VIDEO_MODEL`).
- **Reference Media & URLs**: Multipart uploads (`JPEG`, `PNG`, `WEBP` up to 10 MB; `MP4`, `WEBM`, `MOV` up to 25 MB), instant client-side previews, SSRF-safe HTTPS URL references, and one-click **Edit** on generated images.
- **Supabase Persistence**: Stores `conversations`, `messages`, and `generations` in PostgreSQL using server-only `SUPABASE_SERVICE_ROLE_KEY`.

## Project Structure

```text
.
├── backend/
│   ├── scripts/
│   │   └── test-fal-agent.ts              # Standalone fal Agent SDK integration test
│   ├── src/
│   │   ├── config/env.ts                  # Loads backend/.env reliably
│   │   ├── controllers/agent.controller.ts
│   │   ├── middleware/error.middleware.ts # Error normalization & rate limiting
│   │   ├── routes/agent.routes.ts
│   │   ├── services/
│   │   │   ├── cloudflare-ai.service.ts   # Cloudflare Workers AI adapter
│   │   │   ├── fal-agent.service.ts       # Official fal Agent SDK service
│   │   │   ├── media.service.ts           # Upload, URL & media normalization
│   │   │   └── supabase.service.ts        # Conversations, messages & generations DB
│   │   ├── types/agent.types.ts
│   │   └── index.ts
│   ├── .env.example
│   └── package.json
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   │   ├── AgentMessage.tsx
│   │   │   ├── ErrorMessage.tsx
│   │   │   ├── GenerationProgress.tsx
│   │   │   ├── ImageResult.tsx
│   │   │   ├── PendingInputCard.tsx
│   │   │   ├── PromptComposer.tsx
│   │   │   ├── SettingsDialog.tsx
│   │   │   ├── Sidebar.tsx
│   │   │   ├── UserMessage.tsx
│   │   │   ├── VideoResult.tsx
│   │   │   └── WelcomeScreen.tsx
│   │   ├── services/api.ts
│   │   ├── types/studio.ts
│   │   ├── App.tsx
│   │   ├── index.css
│   │   └── main.tsx
│   ├── .env.example
│   ├── vite.config.ts
│   └── package.json
└── supabase/
    └── schema.sql                         # Tables: conversations, messages, generations
```

## fal Agent SDK vs. Regular fal Model API

- **Official fal Agent SDK (`@fal-ai/client@1.11.0-alpha.4` → `createFalClient().agent`)**: Used in [`backend/src/services/fal-agent.service.ts`](./backend/src/services/fal-agent.service.ts). Supports autonomous multi-step planning, `agent.responses.create()`, `agent.responses.stream()`, `agent.responses.answer()`, `agent.responses.cancel()`, `agent.conversations.*`, and `agent.models.listAgentModels()`. Requires a fal API key (`<key_id>:<key_secret>`) with the **`AGENT`** permission preset.
- **Regular Model API (`fal.run` / `fal.subscribe`)**: Single-endpoint model calls only; not substituted for the Agent SDK.

## Backend API Contract

| Method & Path | Purpose |
| :--- | :--- |
| `GET /api/health` | Service status, SDK info, and configured providers |
| `POST /api/agent/message` | Start a creative turn (`202` with `sessionId`, `responseId`, `conversationId`) |
| `GET /api/agent/stream/:sessionId` | Server-Sent Events stream (`snapshot`, `done`, `error`) with reconnection |
| `POST /api/agent/approval` | Submit clarification answers or plan approvals |
| `POST /api/agent/cancel/:sessionId` | Cancel an active generation |
| `POST /api/uploads` | Multipart upload (`image/*` or `video/*`) to fal storage or local fallback |
| `POST /api/uploads/validate-url` | SSRF-safe HTTPS media reference validation |
| `GET /api/media/:fileName` | Serve locally stored/generated media |
| `GET/PATCH/DELETE /api/conversations` | List, reopen, rename, and delete conversations |

## Local Setup

### 1. Configure Backend Secrets

Copy [`backend/.env.example`](./backend/.env.example) to `backend/.env`:

```powershell
Copy-Item backend/.env.example backend/.env
```

Environment variables (server-only, never exposed in frontend code):

- **Primary (fal Agent SDK)**: `FAL_KEY=<key_id>:<key_secret>` with the **`AGENT`** permission preset and an active fal.ai balance.
- **Optional Free Image Fallback (Cloudflare Workers AI)**: `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` (runs `@cf/black-forest-labs/flux-2-klein-4b` for text-to-image and reference editing).
- **Optional Video Routing (Cloudflare `/ai/run`)**: `CLOUDFLARE_VIDEO_API_TOKEN` and `CLOUDFLARE_VIDEO_MODEL` (defaults to `bytedance/seedance-2.0-mini`; requires Cloudflare AI Gateway Unified Billing credits).
- ** Database (Supabase)**: `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`.

### 2. Configure Supabase Database

1. Open your Supabase project's **SQL Editor**.
2. Paste and run [`supabase/schema.sql`](./supabase/schema.sql) (creates `conversations`, `messages`, `generations`, indexes, and `service_role` grants).
3. Set `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` in `backend/.env`.

### 3. Install & Run Locally

Start the backend (`http://localhost:3001`):

```powershell
cd backend
npm install
npm run dev
```

In a second terminal, start the frontend (`http://localhost:5173`, proxies `/api` to `localhost:3001`):

```powershell
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173` in your browser.

### 4. Typecheck, Build & SDK Integration Test

```powershell
# Typecheck and build backend
cd backend
npm run typecheck
npm run build

# Run standalone fal Agent SDK test (requires funded AGENT-preset FAL_KEY)
npx tsx scripts/test-fal-agent.ts "Generate a studio photo of a blue ceramic mug"

# Typecheck and build frontend
cd ../frontend
npm run typecheck
npm run build
```
