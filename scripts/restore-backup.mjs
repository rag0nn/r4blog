#!/usr/bin/env node
/**
 * Restore an r4blog Level-1 backup JSON into Local Vault or Cloud Firestore.
 *
 * Usage:
 *   node scripts/restore-backup.mjs ./r4blog-full-encrypted-2026-12-29.json --dry-run
 *   node scripts/restore-backup.mjs ./r4blog-full-encrypted-2026-12-29.json
 *
 * Set STORE_MODE=firestore and GOOGLE_CLOUD_PROJECT=<id> to restore to Cloud Firestore.
 */
import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";
import { getStore } from "../server/db.js";

dotenv.config();

const args = process.argv.slice(2);
const filePath = args.find((a) => !a.startsWith("--"));
const dryRun = args.includes("--dry-run");

if (!filePath) {
  console.error("Usage: node scripts/restore-backup.mjs <backup.json> [--dry-run]");
  process.exit(1);
}

const resolved = path.resolve(process.cwd(), filePath);
if (!fs.existsSync(resolved)) {
  console.error(`File not found: ${resolved}`);
  process.exit(1);
}

const backup = JSON.parse(fs.readFileSync(resolved, "utf8"));
if (!backup || backup.version !== "r4blog-backup-v1") {
  console.error("Unsupported backup format or version.");
  process.exit(1);
}

const users = backup.scope === "user" && backup.user ? [backup.user] : backup.users || [];
const posts = backup.posts || [];
const notes = backup.notes || [];
const projects = backup.projects || [];
const revisions = backup.revisions || { posts: {}, notes: {}, projects: {} };

console.log(
  `[restore] scope=${backup.scope} format=${backup.format} users=${users.length} posts=${posts.length} notes=${notes.length} projects=${projects.length} dryRun=${dryRun}`
);

if (dryRun) {
  console.log("[restore] Dry run complete — no writes performed.");
  process.exit(0);
}

const store = getStore();
console.log(`[restore] Target store mode: ${store.mode}`);

for (const u of users) {
  await store.saveUser(u);
}

for (const [plural, items] of [
  ["posts", posts],
  ["notes", notes],
  ["projects", projects],
]) {
  for (const item of items) {
    const clean = { ...item };
    delete clean.markdown;
    await store.saveContent(plural, clean);

    const revs = revisions[plural]?.[item.id] || [];
    for (const r of revs) {
      const cleanRev = { ...r };
      delete cleanRev.markdown;
      await store.appendRevision(plural, item.id, cleanRev);
    }
  }
}

console.log("[restore] Restore completed successfully.");
