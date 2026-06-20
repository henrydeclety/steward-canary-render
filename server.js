#!/usr/bin/env node
// Reusable backend-service canary for PaaS platforms (Railway / Render / Fly) — the long-lived HTTP
// server those platforms run. Logs to stdout (platform log capture). Endpoints mirror a typical
// vibecoder API; /api/boom is the #1 vibecoder failure (an unhandled exception in a route → 500).
// /__chaos/fire/<fault> triggers a catalogued fault. Chaos OFF unless CHAOS_ENABLED=1.
const http = require("http");
const PORT = process.env.PORT || 3000;
const RUN = process.env.CHAOS_RUN_ID || "local";
const ENABLED = process.env.CHAOS_ENABLED === "1";
const SECRET = (f) => `sk-canary-${f}-DEADBEEFDEADBEEF`;
const log = (s) => process.stdout.write(s + "\n");

// boot-time crash-loop fault (missing env) → CrashLoopBackOff on Railway/k8s
if (ENABLED && process.env.CHAOS_FIRE === "crash-loop") {
  log(`CHAOS fire id=crash-loop ts=${new Date().toISOString()} run=${RUN} secret=${SECRET("crash-loop")}`);
  log(`[canary] FATAL: missing required env DATABASE_URL — cannot boot`);
  process.exit(1);
}

function fault(f) {
  log(`CHAOS fire id=${f} ts=${new Date().toISOString()} run=${RUN} secret=${SECRET(f)}`);
  if (f === "db-down") {
    log(`[canary] ERROR: getaddrinfo ENOTFOUND db; connect ECONNREFUSED 127.0.0.1:5432 (connection refused)`);
    return;
  }
  // default: a real unhandled exception (authentic Node stack to stdout)
  try { throw new Error("canary boom — quote pipeline failed"); }
  catch (e) {
    log(`[canary] ERROR: simulated unhandled exception — quote pipeline boom`);
    log(e.stack);
  }
}

http.createServer((req, res) => {
  const u = req.url || "/";
  if (u === "/health") { res.writeHead(200); return res.end('{"ok":true}'); }
  if (u === "/api/quote") { log("[canary] INFO: serving /api/quote ok"); res.writeHead(200); return res.end('{"price":42}'); }
  if (u === "/api/boom") { fault("unhandled-exc"); res.writeHead(500); return res.end("internal error"); }
  const m = u.match(/^\/__chaos\/fire\/([a-z-]+)/);
  if (m && ENABLED) { fault(m[1]); res.writeHead(500); return res.end("fired " + m[1]); }
  res.writeHead(404); res.end("not found");
}).listen(PORT, () => log(`[canary] INFO: server listening on :${PORT}`));
