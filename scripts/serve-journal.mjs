import { existsSync, readFileSync } from "node:fs";
import { createServer as createHttpServer } from "node:http";
import { createServer as createHttpsServer } from "node:https";
import { isIP } from "node:net";
import { fileURLToPath } from "node:url";
import sirv from "sirv";

const dist = fileURLToPath(new URL("../dist/", import.meta.url));
if (!existsSync(new URL("../dist/index.html", import.meta.url))) {
  throw new Error("Build Journal first with npm run build.");
}

const host = process.env.JOURNAL_HOST || "127.0.0.1";
const port = Number(process.env.JOURNAL_PORT || 4180);
const cert = process.env.JOURNAL_TLS_CERT;
const key = process.env.JOURNAL_TLS_KEY;
const allowedAddress = /^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.)/;
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("JOURNAL_PORT must be a TCP port from 1 to 65535.");
}
if (Boolean(cert) !== Boolean(key)) {
  throw new Error("Set both JOURNAL_TLS_CERT and JOURNAL_TLS_KEY.");
}
if (
  host !== "127.0.0.1" &&
  (!cert || isIP(host) !== 4 || !allowedAddress.test(host))
) {
  throw new Error(
    "Use loopback, or configure TLS and a specific private IPv4 address.",
  );
}

const staticFiles = sirv(dist, {
  etag: true,
  extensions: [],
  setHeaders(res, path) {
    res.setHeader(
      "Cache-Control",
      path.startsWith("/assets/")
        ? "public, max-age=31536000, immutable"
        : "no-cache",
    );
  },
});

function handle(req, res) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "same-origin");
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405, { Allow: "GET, HEAD" }).end();
    return;
  }
  let path;
  try {
    path = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
  } catch {
    res.writeHead(400).end();
    return;
  }
  const notFound = () =>
    res
      .writeHead(404, { "Content-Type": "text/plain; charset=utf-8" })
      .end("Not found");
  if (
    path === "/api" ||
    path.startsWith("/api/") ||
    path.split("/").some((segment) => segment.startsWith("."))
  ) {
    notFound();
    return;
  }
  staticFiles(req, res, () => {
    if (!path.includes(".") && req.headers.accept?.includes("text/html")) {
      req.url = "/index.html";
      staticFiles(req, res, notFound);
      return;
    }
    notFound();
  });
}

const server = cert
  ? createHttpsServer(
      {
        cert: readFileSync(cert),
        key: readFileSync(key),
        minVersion: "TLSv1.2",
      },
      handle,
    )
  : createHttpServer(handle);
server.listen(port, host, () =>
  console.log(
    "Journal is available at " +
      (cert ? "https" : "http") +
      "://" +
      host +
      ":" +
      port +
      "/",
  ),
);
