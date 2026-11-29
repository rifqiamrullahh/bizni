#!/usr/bin/env node
/**
 * KasirPro local printing bridge (ESC/POS).
 *
 * Receives raw ESC/POS bytes from the browser and forwards them to a
 * thermal printer. Run it on the cashier PC / mini-PC next to the printer.
 *
 *   PRINTER=tcp://192.168.1.50:9100 node tools/print-bridge/bridge.mjs
 *   PRINTER=/dev/usb/lp0            node tools/print-bridge/bridge.mjs   (Linux USB)
 *   PRINTER=file:///tmp/receipt.bin node tools/print-bridge/bridge.mjs   (testing)
 *
 * Env:
 *   PORT            (default 9632)  — listens on 127.0.0.1 only
 *   ALLOWED_ORIGIN  (default "*")   — set to your app origin, e.g. https://kasirpro.example.com
 *
 * Endpoints: GET /health, POST /print (application/octet-stream, max 256 KB)
 *
 * NOTE: Windows shared printers / Bluetooth printers need an OS-level
 * raw queue (e.g. a COM port or "Generic / Text Only" driver). This
 * bridge has been verified with the file:// target only — test with your
 * actual printer model before relying on it.
 */
import { createServer } from "node:http";
import { createWriteStream } from "node:fs";
import { Socket } from "node:net";

const PORT = Number(process.env.PORT ?? 9632);
const PRINTER = process.env.PRINTER ?? "file:///tmp/kasirpro-receipt.bin";
const ALLOWED_ORIGIN = process.env.ALLOWED_ORIGIN ?? "*";
const MAX_BYTES = 256 * 1024;

function send(bytes) {
  return new Promise((resolve, reject) => {
    if (PRINTER.startsWith("tcp://")) {
      const [host, port] = PRINTER.slice(6).split(":");
      const socket = new Socket();
      socket.setTimeout(5000);
      socket.once("timeout", () => socket.destroy(new Error("Printer timeout")));
      socket.once("error", reject);
      socket.connect(Number(port ?? 9100), host, () => socket.end(bytes, resolve));
      return;
    }
    const path = PRINTER.startsWith("file://") ? PRINTER.slice(7) : PRINTER;
    const stream = createWriteStream(path, { flags: "a" });
    stream.once("error", reject);
    stream.end(bytes, resolve);
  });
}

const server = createServer((req, res) => {
  res.setHeader("Access-Control-Allow-Origin", ALLOWED_ORIGIN);
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.setHeader("Access-Control-Allow-Private-Network", "true");
  if (req.method === "OPTIONS") return res.writeHead(204).end();
  if (req.method === "GET" && req.url === "/health") {
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({ ok: true, printer: PRINTER.replace(/\/\/.*@/, "//***@") }));
  }
  if (req.method === "POST" && req.url === "/print") {
    const chunks = [];
    let size = 0;
    req.on("data", (c) => {
      size += c.length;
      if (size > MAX_BYTES) req.destroy();
      else chunks.push(c);
    });
    req.on("end", async () => {
      try {
        await send(Buffer.concat(chunks));
        res.writeHead(200, { "Content-Type": "application/json" }).end('{"ok":true}');
      } catch (error) {
        res.writeHead(502, { "Content-Type": "application/json" }).end(JSON.stringify({ ok: false, error: String(error?.message ?? error) }));
      }
    });
    return;
  }
  res.writeHead(404).end();
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`KasirPro print bridge on http://127.0.0.1:${PORT} -> ${PRINTER}`);
});
