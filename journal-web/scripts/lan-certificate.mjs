import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { networkInterfaces } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { isIP } from "node:net";

const address = process.argv[2];
const local = Object.values(networkInterfaces())
  .flat()
  .some((item) => item?.address === address && !item.internal);
if (
  isIP(address ?? "") !== 4 ||
  !local ||
  !/^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.)/.test(address)
) {
  throw new Error("Pass this computer’s private IPv4 address.");
}
const dir = fileURLToPath(new URL("../.journal-tls/", import.meta.url));
mkdirSync(dir, { recursive: true, mode: 0o700 });
const fallback = "C:/Program Files/Git/usr/bin/openssl.exe";
const openssl =
  process.env.JOURNAL_OPENSSL ||
  (process.platform === "win32" && existsSync(fallback) ? fallback : "openssl");

function run(args, input) {
  const result = spawnSync(openssl, args, {
    cwd: dir,
    input,
    encoding: "utf8",
  });
  if (result.error || result.status !== 0) {
    throw new Error(
      (result.error?.message || result.stderr || "OpenSSL failed").trim(),
    );
  }
}

const rootCert = join(dir, "journal-root.cer");
const rootKey = join(dir, "root-key.pem");
if (existsSync(rootCert) !== existsSync(rootKey))
  throw new Error(
    "The existing certificate and key must be available as a pair.",
  );
if (!existsSync(rootCert)) {
  run([
    "req",
    "-x509",
    "-newkey",
    "rsa:3072",
    "-noenc",
    "-days",
    "1825",
    "-sha256",
    "-keyout",
    "root-key.pem",
    "-out",
    "journal-root.cer",
    "-subj",
    "/CN=Journal local network",
    "-addext",
    "basicConstraints=critical,CA:TRUE,pathlen:0",
    "-addext",
    "keyUsage=critical,keyCertSign,cRLSign",
  ]);
}
run([
  "req",
  "-new",
  "-newkey",
  "rsa:2048",
  "-noenc",
  "-keyout",
  "server-key.pem",
  "-out",
  "server.csr",
  "-subj",
  "/CN=Journal",
]);
run(
  [
    "x509",
    "-req",
    "-CA",
    "journal-root.cer",
    "-CAkey",
    "root-key.pem",
    "-CAcreateserial",
    "-in",
    "server.csr",
    "-out",
    "server-cert.pem",
    "-days",
    "365",
    "-sha256",
    "-extfile",
    "-",
  ],
  [
    "basicConstraints=critical,CA:FALSE",
    "keyUsage=critical,digitalSignature,keyEncipherment",
    "extendedKeyUsage=serverAuth",
    "subjectAltName=IP:" + address + ",IP:127.0.0.1,DNS:localhost",
  ].join("\n"),
);
run([
  "x509",
  "-in",
  "journal-root.cer",
  "-outform",
  "DER",
  "-out",
  "journal-phone.cer",
]);
console.log(
  "Certificate prepared for " +
    address +
    ". Public trust certificate: " +
    join(dir, "journal-phone.cer"),
);
