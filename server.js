const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { URL } = require("node:url");

const root = __dirname;
const envMap = readEnvFile(path.join(root, ".env.local"));
const port = Number(getConfigValue("PORT", "8080"));

const contentTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
};

const server = http.createServer((req, res) => {
  const requestUrl = new URL(req.url || "/", `http://${req.headers.host || `localhost:${port}`}`);

  if (req.method === "OPTIONS") {
    sendResponse(res, 204, Buffer.alloc(0), "text/plain; charset=utf-8");
    return;
  }

  if (requestUrl.pathname === "/api/health") {
    sendJson(res, 200, {
      ok: true,
      brand: getConfigValue("APP_BRAND_NAME", "Nepal In You"),
      livekitConfigured: Boolean(getConfigValue("LIVEKIT_API_KEY")),
    });
    return;
  }

  if (requestUrl.pathname === "/api/livekit-token") {
    handleLiveKitToken(requestUrl, res);
    return;
  }

  serveStatic(requestUrl, res);
});

server.listen(port, () => {
  console.log(`Nepal In You Radio is available at http://localhost:${port}/`);
});

function handleLiveKitToken(requestUrl, res) {
  const room = requestUrl.searchParams.get("room");
  const name = requestUrl.searchParams.get("name");
  const role = requestUrl.searchParams.get("role") === "host" ? "host" : "guest";

  if (!room || !name) {
    sendJson(res, 400, { error: "Missing room or name query parameter." });
    return;
  }

  const apiKey = getConfigValue("LIVEKIT_API_KEY");
  const apiSecret = getConfigValue("LIVEKIT_API_SECRET");
  const livekitUrl = getConfigValue("LIVEKIT_URL");
  const ttlSeconds = Number.parseInt(getConfigValue("GUEST_TOKEN_TTL_SECONDS", "1800"), 10) || 1800;

  if (!apiKey || !apiSecret || !livekitUrl) {
    sendJson(res, 500, {
      error: "LiveKit is not configured. Add LIVEKIT_URL, LIVEKIT_API_KEY, and LIVEKIT_API_SECRET to .env.local.",
    });
    return;
  }

  const identityBase = name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "participant";
  const identity = `${role}-${identityBase}-${crypto.randomUUID().replace(/-/g, "").slice(0, 8)}`;
  const token = newLiveKitToken({
    apiKey,
    apiSecret,
    roomName: room,
    identity,
    participantName: name.trim(),
    role,
    ttlSeconds,
  });

  sendJson(res, 200, {
    token,
    url: livekitUrl,
    room,
    identity,
    name: name.trim(),
    role,
  });
}

function serveStatic(requestUrl, res) {
  const relativePath = requestUrl.pathname === "/" ? "index.html" : requestUrl.pathname.slice(1);
  const safePath = path.resolve(root, relativePath);

  if (!safePath.startsWith(root + path.sep) && safePath !== path.join(root, "index.html")) {
    sendText(res, 404, "Not Found");
    return;
  }

  if (!fs.existsSync(safePath) || fs.statSync(safePath).isDirectory()) {
    sendText(res, 404, "Not Found");
    return;
  }

  const ext = path.extname(safePath).toLowerCase();
  const contentType = contentTypes[ext] || "application/octet-stream";
  fs.readFile(safePath, (error, data) => {
    if (error) {
      sendText(res, 500, "Server Error");
      return;
    }
    sendResponse(res, 200, data, contentType);
  });
}

function readEnvFile(filePath) {
  const map = new Map();
  if (!fs.existsSync(filePath)) {
    return map;
  }

  const lines = fs.readFileSync(filePath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    if (!line.trim() || line.trimStart().startsWith("#")) {
      continue;
    }
    const separator = line.indexOf("=");
    if (separator < 0) {
      continue;
    }
    const key = line.slice(0, separator).trim();
    const value = line.slice(separator + 1).trim().replace(/^"(.*)"$/, "$1");
    map.set(key, value);
  }

  return map;
}

function getConfigValue(name, defaultValue = "") {
  return process.env[name] || envMap.get(name) || defaultValue;
}

function newLiveKitToken({ apiKey, apiSecret, roomName, identity, participantName, role, ttlSeconds }) {
  const now = Math.floor(Date.now() / 1000);
  const isHost = role === "host";

  const header = { alg: "HS256", typ: "JWT" };
  const payload = {
    iss: apiKey,
    sub: identity,
    nbf: now,
    exp: now + ttlSeconds,
    name: participantName,
    metadata: "",
    video: {
      room: roomName,
      roomJoin: true,
      canSubscribe: true,
      canPublish: true,
      canPublishData: true,
      canUpdateOwnMetadata: true,
      roomAdmin: isHost,
    },
  };

  const encodedHeader = base64Url(JSON.stringify(header));
  const encodedPayload = base64Url(JSON.stringify(payload));
  const unsigned = `${encodedHeader}.${encodedPayload}`;
  const signature = crypto.createHmac("sha256", apiSecret).update(unsigned).digest("base64url");
  return `${unsigned}.${signature}`;
}

function base64Url(value) {
  return Buffer.from(value, "utf8").toString("base64url");
}

function sendJson(res, statusCode, payload) {
  sendResponse(res, statusCode, Buffer.from(JSON.stringify(payload)), "application/json; charset=utf-8");
}

function sendText(res, statusCode, text) {
  sendResponse(res, statusCode, Buffer.from(text), "text/plain; charset=utf-8");
}

function sendResponse(res, statusCode, body, contentType) {
  res.writeHead(statusCode, {
    "Access-Control-Allow-Origin": "*",
    "Content-Length": body.length,
    "Content-Type": contentType,
  });
  res.end(body);
}
