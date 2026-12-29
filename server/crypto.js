import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const DATA_DIR = path.resolve(process.cwd(), "data");
const KEY_FILE = path.join(DATA_DIR, ".dev-encryption-key");

let cachedKey = null;

function resolveEncryptionKey() {
  if (cachedKey) return cachedKey;

  const raw = process.env.CONTENT_ENCRYPTION_KEY?.trim();
  if (raw) {
    if (/^[0-9a-fA-F]{64}$/.test(raw)) {
      cachedKey = Buffer.from(raw, "hex");
      return cachedKey;
    }
    const base64Buf = Buffer.from(raw, "base64");
    if (base64Buf.length === 32) {
      cachedKey = base64Buf;
      return cachedKey;
    }
    cachedKey = crypto.createHash("sha256").update(raw, "utf8").digest();
    return cachedKey;
  }

  // Fallback persistent key for local development / Starter Tier demos
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    if (fs.existsSync(KEY_FILE)) {
      const saved = fs.readFileSync(KEY_FILE, "utf8").trim();
      if (/^[0-9a-fA-F]{64}$/.test(saved)) {
        cachedKey = Buffer.from(saved, "hex");
        return cachedKey;
      }
    }
    const generated = crypto.randomBytes(32);
    fs.writeFileSync(KEY_FILE, generated.toString("hex"), { mode: 0o600 });
    cachedKey = generated;
    return cachedKey;
  } catch {
    const seed = process.env.APP_SECRET || process.env.GOOGLE_CLOUD_PROJECT || "r4blog-ephemeral-dev-key";
    cachedKey = crypto.createHash("sha256").update(seed, "utf8").digest();
    return cachedKey;
  }
}

export function encryptText(plaintext) {
  if (typeof plaintext !== "string") {
    throw new TypeError("Content must be a string.");
  }
  const key = resolveEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString("base64")}:${tag.toString("base64")}:${encrypted.toString("base64")}`;
}

export function decryptText(ciphertext) {
  if (typeof ciphertext !== "string" || !ciphertext.startsWith("v1:")) {
    throw new Error("Unsupported or corrupted ciphertext format.");
  }
  const parts = ciphertext.split(":");
  if (parts.length !== 4) {
    throw new Error("Corrupted ciphertext envelope.");
  }
  const [, ivB64, tagB64, dataB64] = parts;
  const key = resolveEncryptionKey();
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(ivB64, "base64"));
  decipher.setAuthTag(Buffer.from(tagB64, "base64"));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataB64, "base64")),
    decipher.final(),
  ]);
  return decrypted.toString("utf8");
}

export function sha256Hex(value) {
  return crypto.createHash("sha256").update(value, "utf8").digest("hex");
}

export function calculateChainHash({
  actorId,
  contentHash,
  contentId,
  contentType,
  previousHash,
  revisionNumber,
  slug,
  timestamp,
  title,
  visibility,
}) {
  const canonical = JSON.stringify({
    actor_id: actorId,
    content_hash: contentHash,
    content_id: contentId,
    content_type: contentType,
    previous_hash: previousHash,
    revision_number: revisionNumber,
    slug,
    timestamp,
    title,
    visibility,
  });
  return sha256Hex(canonical);
}

export function generateToken() {
  return crypto.randomBytes(24).toString("hex");
}

export function hashPassword(password, salt = crypto.randomBytes(16).toString("hex")) {
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(password, stored) {
  if (!stored || !stored.includes(":")) return false;
  const [salt, keyHex] = stored.split(":");
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(keyHex, "hex");
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}
