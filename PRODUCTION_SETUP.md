# Nepal In You Production Setup

This app is currently a browser-first prototype. To turn it into a real station, use two layers:

1. `AzuraCast` for your public radio stream and station management
2. `LiveKit` for low-latency guest audio rooms and invite links

## Recommended architecture

- Host speaks and plays media through a studio tool or browser room
- Guests join a private LiveKit room from an invitation link
- The host mixes guest audio in real time
- The final program audio is sent to AzuraCast
- AzuraCast publishes the public listener stream URL
- The existing web app plays that public stream URL for listeners
- Finished shows can still be kept in the app's offline library

## Why this setup

- `AzuraCast` is a full radio stack with station management, AutoDJ, live broadcasting, and public stream delivery
- `LiveKit` is designed for real-time audio/video rooms and works well for host-plus-guest participation
- Splitting these jobs keeps the listener stream stable while guests join with low latency

## What to buy or create first

You need:

- a VPS or cloud server for AzuraCast
- a domain such as `radio.nepalinyou.com`
- SSL for HTTPS
- optionally a second server or managed LiveKit project for guest rooms

## Fastest path

### Option A: Easiest production launch

- Launch `AzuraCast` on a VPS using its Docker-based install
- Use `LiveKit Cloud` for guest rooms
- Keep this web app as your branded frontend

This is the best option if you want to go live quickly with less server work.

### Option B: Lower monthly cost, more setup

- Self-host `AzuraCast`
- Self-host `LiveKit`
- Add a small token server for invite links and room access

This is better if you want more control and are comfortable managing infrastructure.

## Streaming flow

### Public listener stream

1. Create a station in AzuraCast
2. Enable live broadcasting
3. Copy the public stream URL from your station
4. Paste that URL into the `Live audio stream URL` field in this app
5. Click `Play Stream`

### Guest audio flow

1. The host creates a LiveKit room for a show
2. Your backend creates a short-lived guest token
3. The guest opens the invite link
4. The guest joins the room in the browser with microphone access
5. The host hears the guest in real time
6. The mixed program output is sent to AzuraCast as the live station feed

## What this project needs next

To upgrade this prototype into a real system, add:

- a small backend that creates LiveKit access tokens
- a real guest room page using the LiveKit client SDK
- host controls to mute, admit, or remove guests
- a production stream handoff from the studio mix to AzuraCast
- authentication for host-only controls

## Suggested deployment order

1. Launch AzuraCast and verify a public stream URL works
2. Replace the demo guest queue with LiveKit room join links
3. Add a token endpoint for secure invites
4. Add host moderation controls
5. Add recording/export automation

## Files to add when you are ready

- `.env.production.example` for deployment values
- `server/` for token generation and host APIs
- `guest/` for a real guest room client

## Current limitation

The existing invite-link flow in this repo is only a prototype and does not yet carry real internet audio between remote guests and the host.
