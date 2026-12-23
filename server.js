"use strict";

const http = require("http");
const fs = require("fs");
const path = require("path");
const { URL } = require("url");

const PORT = Number(process.env.PORT || 80);
const PUBLIC_DIR = path.join(__dirname, "public");
const HEARTBEAT_TTL_MS = 25000;
const MAX_BODY = 2048;
const visitors = new Map();

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
};

function pruneVisitors(now) {
  for (const [id, seen] of visitors) {
    if (now - seen > HEARTBEAT_TTL_MS) visitors.delete(id);
  }
}

function visitorCount() {
  pruneVisitors(Date.now());
  return visitors.size;
}

function send(res, status, body, headers) {
  const payload = Buffer.isBuffer(body) ? body : Buffer.from(body || "");
  res.writeHead(status, Object.assign({
    "Content-Length": payload.length,
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
  }, headers || {}));
  res.end(payload);
}

function sendJson(res, status, data) {
  send(res, status, JSON.stringify(data), {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
}

function readBody(req) {
  return new Promise(function (resolve, reject) {
    const chunks = [];
    let size = 0;
    req.on("data", function (chunk) {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(new Error("too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", function () {
      resolve(Buffer.concat(chunks).toString("utf8"));
    });
    req.on("error", reject);
  });
}

function safeId(value) {
  if (typeof value !== "string") return "";
  const id = value.trim();
  if (!/^[A-Za-z0-9_-]{8,80}$/.test(id)) return "";
  return id;
}

function stripPrefix(pathname) {
  if (pathname === "/tbmm") return "/";
  if (pathname.indexOf("/tbmm/") === 0) return pathname.slice(5);
  return pathname;
}

function filePathFor(urlPath) {
  const relative = urlPath === "/" ? "/index.html" : urlPath;
  const decoded = decodeURIComponent(relative);
  const resolved = path.normalize(path.join(PUBLIC_DIR, decoded));
  if (resolved !== PUBLIC_DIR && resolved.indexOf(PUBLIC_DIR + path.sep) !== 0) {
    return null;
  }
  return resolved;
}

async function handlePresence(req, res) {
  if (req.method === "GET") {
    sendJson(res, 200, { count: visitorCount() });
    return;
  }
  if (req.method === "POST") {
    let body = {};
    try {
      const raw = await readBody(req);
      body = raw ? JSON.parse(raw) : {};
    } catch (_err) {
      sendJson(res, 400, { error: "invalid" });
      return;
    }
    const id = safeId(body.id);
    if (!id) {
      sendJson(res, 400, { error: "invalid" });
      return;
    }
    const now = Date.now();
    if (body.leave) visitors.delete(id);
    else visitors.set(id, now);
    sendJson(res, 200, { count: visitorCount() });
    return;
  }
  send(res, 405, "Method Not Allowed", { Allow: "GET, POST" });
}

function serveFile(res, filePath) {
  fs.stat(filePath, function (err, stat) {
    if (err || !stat.isFile()) {
      send(res, 404, "Not found", { "Content-Type": "text/plain; charset=utf-8" });
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    fs.readFile(filePath, function (readErr, data) {
      if (readErr) {
        send(res, 500, "Error", { "Content-Type": "text/plain; charset=utf-8" });
        return;
      }
      send(res, 200, data, {
        "Content-Type": MIME[ext] || "application/octet-stream",
        "Cache-Control": ext === ".html" ? "no-store" : "public, max-age=300",
      });
    });
  });
}

const server = http.createServer(async function (req, res) {
  try {
    const url = new URL(req.url || "/", "http://localhost");
    const pathname = url.pathname;

    if (pathname === "/health" || pathname === "/tbmm/health") {
      send(res, 200, "ok\n", { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
      return;
    }

    if (pathname === "/tbmm") {
      send(res, 301, "", { Location: "/tbmm/" });
      return;
    }

    const inner = stripPrefix(pathname);
    if (inner === "/api/presence" || pathname === "/api/presence") {
      await handlePresence(req, res);
      return;
    }

    if (req.method !== "GET" && req.method !== "HEAD") {
      send(res, 405, "Method Not Allowed", { Allow: "GET, HEAD" });
      return;
    }

    const filePath = filePathFor(inner);
    if (!filePath) {
      send(res, 400, "Bad request", { "Content-Type": "text/plain; charset=utf-8" });
      return;
    }
    serveFile(res, filePath);
  } catch (_err) {
    send(res, 500, "Error", { "Content-Type": "text/plain; charset=utf-8" });
  }
});

server.listen(PORT, "0.0.0.0", function () {
  console.log("tbmm player listening on " + PORT);
});
