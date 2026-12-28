# Hackathon 3D ID Card Studio

An interactive 3D lanyard badge & event pass generator built with **React**, **TypeScript**, and **Three.js** (Verlet rope + rigid-body quaternion physics, GLSL holographic foil shader, procedural woven lanyard & card textures, PNG poster export, and built-in GIF89a animated export).

## Persistence & Multi-Hackathon Architecture

1. **Local Persistence (IndexedDB + Storage Quota Warning)**
   - Customizations (including uploaded logos) persist across browser restarts and computer reboots in **IndexedDB** (`hackathon-id-studio-db`), with automatic migration from legacy `localStorage`.
   - Uploaded logos are automatically scaled down cleanly (`<= 1400px`) while preserving PNG transparency.
   - The **Customize Event** modal monitors browser storage via `navigator.storage.estimate()` and alerts the organizer if storage quota reaches `>= 80%`, `>= 95%`, hits `QuotaExceededError`, or runs in ephemeral Private/Incognito mode.

2. **Multi-Hackathon Cloud Backend (Vercel + Supabase)**
   - Allows any hackathon-conducting body to customize their branding once, protect it with an **Organizer Edit PIN**, and publish a shareable link (`?org=<slug>&attendee=1` or `/h/<slug>?attendee=1`) that works across **every browser and device** with a global atomic sequential Pass ID counter (`allocates via Postgres RPC`).

---

## Deploying to Vercel + Supabase

1. **Create a Supabase project** and run [`supabase/schema.sql`](supabase/schema.sql) in the **Supabase SQL Editor**.
   - Creates `public.hackathons`, `public.issued_passes`, strict Row-Level Security, and the atomic `public.allocate_next_pass_id` RPC function.
2. **Import this repo into Vercel** (Framework Preset: **Vite**, Build Command: `npm run build`, Output Directory: `dist`).
3. **Add Environment Variables** in **Vercel Project Settings -> Environment Variables**:
   - `SUPABASE_URL` — your Supabase project URL (`https://...supabase.co`)
   - `SUPABASE_SERVICE_ROLE_KEY` — your Supabase `service_role` secret key (server-side only for `/api/*` functions, never exposed to browsers)
4. **Deploy!** `vercel.json` also schedules a daily Vercel Cron ping (`0 9 * * *` -> `/api/health`) that runs a lightweight `SELECT` on `public.hackathons` so Supabase Free projects stay active. Open your Vercel URL:
   - Organizers open **Customize Event -> Cloud & Share**, enter a slug (e.g. `acme-hack-2027`) and an **Organizer Edit PIN**, and click **Publish & Get Share Link**.
   - Share the generated **Attendee Link** (`?org=acme-hack-2027&attendee=1`) with participants.

---

## Local Development

```bash
npm install
cp .env.example .env   # optional: add SUPABASE_URL & SUPABASE_SERVICE_ROLE_KEY
npm run dev
```

Build and typecheck:

```bash
npm run typecheck
npm run build
```

You can also set permanent code-level defaults in [`src/config/hackathonConfig.ts`](src/config/hackathonConfig.ts).
