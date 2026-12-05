# Eaglercraft 26.3 Client Files

This directory (`/client/`) is intentionally left empty. To enable the in-browser game on `/play`, copy your **Eaglercraft 26.3 offline build** static files into this folder.

## Where to get the files

1. Visit **https://eaglercraft.com/downloads**
2. Download the **Eaglercraft 26.3** web/offline client package (unbundled static assets build).
3. Extract the archive and copy the following files directly into `/client/`:

```text
/client/
├── index.html
├── classes.js
├── assets.epk
└── workers/          (directory containing worker scripts, if included in your build)
```

## How WebSocket server configuration works

- The server address configured in `/admin` (defaulting to `wss://ws.example.com`) is automatically passed to the client when `/client/index.html` is loaded on `/play`.
- Make sure your `wss://` proxy (e.g., EaglerXBungee / EaglerXVelocity) is running with a valid TLS certificate so browsers can connect over HTTPS.
