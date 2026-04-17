# Nepal In You Radio

`Nepal In You Radio` is a lightweight web app for:

- playing a live online radio stream
- inviting guests with a shareable link
- recording or importing shows into an offline library
- working offline after the app shell is cached

For a real internet-facing deployment plan, see [PRODUCTION_SETUP.md](C:/Users/admin/Documents/Codex/2026-04-17-build-a-online-live-and-offlline/PRODUCTION_SETUP.md).

## Run locally

### Node server

Recommended for publishing and cross-platform local testing:

```powershell
node .\server.js
```

Then open `http://localhost:8080/`.

### PowerShell server

Use the included PowerShell server:

```powershell
powershell -ExecutionPolicy Bypass -File .\serve.ps1
```

Then open `http://localhost:8080/`.

To enable real LiveKit guest tokens, create a `.env.local` file beside `server.js` and `serve.ps1` using values from [.env.production.example](C:/Users/admin/Documents/Codex/2026-04-17-build-a-online-live-and-offlline/.env.production.example) or [.env.local.example](C:/Users/admin/Documents/Codex/2026-04-17-build-a-online-live-and-offlline/.env.local.example).

## How to demo guest invites

1. Open the host studio.
2. Generate an invite link.
3. Open that link in another tab or device.
4. Enter a guest name and press `Check In`.

The current guest queue is browser-based and works best for same-origin tabs/devices while prototyping the flow.

## LiveKit token API

When `.env.local` contains `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, and `LIVEKIT_URL`, the local server exposes:

- `GET /api/health`
- `GET /api/livekit-token?room=<room>&name=<name>&role=<guest|host>`

The guest token/testing page is [guest.html](C:/Users/admin/Documents/Codex/2026-04-17-build-a-online-live-and-offlline/guest.html).

## Publish faster

For easier deployment, use the Node server in [server.js](C:/Users/admin/Documents/Codex/2026-04-17-build-a-online-live-and-offlline/server.js) instead of the PowerShell server. It uses only built-in Node modules, so there are no package dependencies to install beyond Node itself.

## Deploy on Render

This repo now includes [render.yaml](C:/Users/admin/Documents/Codex/2026-04-17-build-a-online-live-and-offlline/render.yaml) for a Render web service.

### Steps

1. Push this project to GitHub.
2. In Render, create a new Blueprint service from that GitHub repo.
3. Render will detect `render.yaml` and create the web service.
4. In the Render dashboard, set these environment variables:
   - `LIVEKIT_URL`
   - `LIVEKIT_API_KEY`
   - `LIVEKIT_API_SECRET`
5. Deploy the service.
6. Open the generated `onrender.com` URL and test host and guest joins.
7. Add your custom domain such as `app.nepalinyou.com` after the service is live.

### Notes

- Render web services must listen on the platform `PORT`, and [server.js](C:/Users/admin/Documents/Codex/2026-04-17-build-a-online-live-and-offlline/server.js) already supports that.
- Render automatically provides an `onrender.com` URL for the service.
- After adding a custom domain, Render can provision TLS automatically.

## Deploy on Railway

This repo also includes [railway.json](C:/Users/admin/Documents/Codex/2026-04-17-build-a-online-live-and-offlline/railway.json).

### Steps

1. Push this project to GitHub.
2. In Railway, create a new project from the GitHub repo.
3. Railway can build the Node app automatically from `package.json`.
4. Add these variables in Railway:
   - `LIVEKIT_URL`
   - `LIVEKIT_API_KEY`
   - `LIVEKIT_API_SECRET`
   - `APP_BRAND_NAME= Nepal In You`
5. Generate a Railway public domain or connect a custom domain.
6. Open the deployed URL and test host and guest joins.

### Notes

- Railway supports config-as-code with `railway.json`.
- The app already reads the runtime `PORT`, so it works with Railway's public service model.
- Railway can attach a generated public domain and then a custom domain later.

## Notes

- Offline shows are stored in the browser with IndexedDB.
- The app can be installed as a PWA in supported browsers.
- For production multi-user audio contribution, the next step would be adding a real-time backend for signaling and stream mixing.
