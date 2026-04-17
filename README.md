# Nepal In You Radio

`Nepal In You Radio` is now a stream-only web app for:

- playing a live online radio stream
- recording or importing shows into an offline library
- publishing a simple branded player quickly

## Run locally

### Node server

```powershell
node .\server.js
```

Then open `http://localhost:8080/`.

### PowerShell server

```powershell
powershell -ExecutionPolicy Bypass -File .\serve.ps1
```

Then open `http://localhost:8080/`.

## How to use it

1. Paste your public stream URL into `Live audio stream URL`
2. Click `Play Stream`
3. Share your deployed app URL with listeners

## Offline shows

- Record short segments from your microphone
- Import existing audio files
- Play or download saved shows from the browser library

## Publish on Railway

1. Connect the GitHub repo to Railway
2. Deploy the app
3. Generate a public domain
4. Open the Railway URL and paste your stream URL into the player

No LiveKit setup is required for this version.

## Notes

- Offline shows are stored in the browser with IndexedDB.
- The app can be installed as a PWA in supported browsers.
- A real public stream host such as AzuraCast, Icecast, or Shoutcast is still recommended for the live audio source.
