import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { Firestore } from "@google-cloud/firestore";

import { AVATAR_MAP, CONTENT_TYPES, GENESIS_HASH } from "./constants.js";
import { calculateChainHash, encryptText, hashPassword, sha256Hex } from "./crypto.js";
import { extractTitle, normalizeMarkdown, parseTags, slugifyTitle } from "./markdown.js";

const DATA_DIR = path.resolve(process.cwd(), "data");
const LOCAL_DB_PATH = path.join(DATA_DIR, "local-firestore.json");

function createEmptyStore() {
  return {
    users: {},
    tokens: {},
    posts: {},
    notes: {},
    projects: {},
    revisions: {
      posts: {},
      notes: {},
      projects: {},
    },
    reactions: {},
  };
}

class LocalFirestoreAdapter {
  constructor() {
    this.mode = "local";
    this.data = createEmptyStore();
    this._load();
  }

  _load() {
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      if (fs.existsSync(LOCAL_DB_PATH)) {
        const raw = fs.readFileSync(LOCAL_DB_PATH, "utf8");
        const parsed = JSON.parse(raw);
        this.data = { ...createEmptyStore(), ...parsed };
        if (!this.data.revisions) {
          this.data.revisions = { posts: {}, notes: {}, projects: {} };
        }
      }
    } catch {
      this.data = createEmptyStore();
    }
  }

  _save() {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmp = `${LOCAL_DB_PATH}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2), "utf8");
    fs.renameSync(tmp, LOCAL_DB_PATH);
  }

  async getUser(uid) {
    return this.data.users[uid] ? { ...this.data.users[uid] } : null;
  }

  async getUserByUsername(username) {
    const target = username.toLowerCase();
    return (
      Object.values(this.data.users).find(
        (u) => u.username.toLowerCase() === target
      ) ?? null
    );
  }

  async getUserByEmail(email) {
    if (!email) return null;
    const target = email.toLowerCase();
    return (
      Object.values(this.data.users).find(
        (u) => u.email && u.email.toLowerCase() === target
      ) ?? null
    );
  }

  async listUsers() {
    return Object.values(this.data.users).map((u) => ({ ...u }));
  }

  async saveUser(user) {
    this.data.users[user.uid] = { ...user };
    this._save();
    return { ...user };
  }

  async countUsers() {
    return Object.keys(this.data.users).length;
  }

  async saveToken(token, record) {
    this.data.tokens[token] = { ...record };
    this._save();
  }

  async getToken(token) {
    return this.data.tokens[token] ? { ...this.data.tokens[token] } : null;
  }

  async deleteToken(token) {
    delete this.data.tokens[token];
    this._save();
  }

  async deleteUserTokens(uid) {
    for (const [k, v] of Object.entries(this.data.tokens)) {
      if (v.uid === uid && v.kind !== "api-key") delete this.data.tokens[k];
    }
    this._save();
  }

  async listUserApiKeys(uid) {
    return Object.entries(this.data.tokens)
      .filter(([, v]) => v.uid === uid && v.kind === "api-key")
      .map(([hash, v]) => ({
        id: v.id || hash.slice(0, 16),
        label: v.label || "API Key",
        prefix: v.prefix || "r4_…",
        created_at: v.created_at,
      }))
      .sort((a, b) => (b.created_at || "").localeCompare(a.created_at || ""));
  }

  async deleteUserApiKeyById(uid, keyId) {
    let removed = false;
    for (const [k, v] of Object.entries(this.data.tokens)) {
      if (v.uid === uid && v.kind === "api-key" && (v.id === keyId || k.slice(0, 16) === keyId)) {
        delete this.data.tokens[k];
        removed = true;
      }
    }
    if (removed) this._save();
    return removed;
  }

  async listContent(plural, { includeDeleted = false } = {}) {
    const col = this.data[plural] || {};
    return Object.values(col)
      .filter((item) => includeDeleted || !item.is_deleted)
      .sort((a, b) => (b.updated_at || "").localeCompare(a.updated_at || ""))
      .map((item) => ({ ...item }));
  }

  async getContentById(plural, id) {
    const item = this.data[plural]?.[id];
    return item ? { ...item } : null;
  }

  async getContentBySlug(plural, slug, { includeDeleted = false } = {}) {
    const col = this.data[plural] || {};
    const found = Object.values(col).find(
      (item) => item.slug === slug && (includeDeleted || !item.is_deleted)
    );
    return found ? { ...found } : null;
  }

  async saveContent(plural, item) {
    if (!this.data[plural]) this.data[plural] = {};
    this.data[plural][item.id] = { ...item };
    this._save();
    return { ...item };
  }

  async listRevisions(plural, contentId) {
    const list = this.data.revisions?.[plural]?.[contentId] || [];
    return [...list].sort((a, b) => a.revision_number - b.revision_number);
  }

  async appendRevision(plural, contentId, revision) {
    if (!this.data.revisions) this.data.revisions = { posts: {}, notes: {}, projects: {} };
    if (!this.data.revisions[plural]) this.data.revisions[plural] = {};
    if (!this.data.revisions[plural][contentId]) this.data.revisions[plural][contentId] = [];
    this.data.revisions[plural][contentId].push({ ...revision });
    this._save();
    return { ...revision };
  }

  async getReactions(plural, contentId) {
    const key = `${plural}:${contentId}`;
    return { ...(this.data.reactions[key] || {}) };
  }

  async toggleReaction(plural, contentId, emoji, actorKey) {
    const key = `${plural}:${contentId}`;
    if (!this.data.reactions[key]) this.data.reactions[key] = {};
    const current = Array.isArray(this.data.reactions[key][emoji])
      ? this.data.reactions[key][emoji]
      : [];
    const idx = current.indexOf(actorKey);
    if (idx === -1) {
      current.push(actorKey);
    } else {
      current.splice(idx, 1);
    }
    this.data.reactions[key][emoji] = current;
    this._save();
    return { ...this.data.reactions[key] };
  }
}

class CloudFirestoreAdapter {
  constructor() {
    this.mode = process.env.FIRESTORE_EMULATOR_HOST ? "emulator" : "firestore";
    const opts = {};
    if (process.env.GOOGLE_CLOUD_PROJECT) {
      opts.projectId = process.env.GOOGLE_CLOUD_PROJECT;
    }
    this.db = new Firestore(opts);
  }

  async getUser(uid) {
    const snap = await this.db.collection("users").doc(uid).get();
    return snap.exists ? { uid: snap.id, ...snap.data() } : null;
  }

  async getUserByUsername(username) {
    const snap = await this.db
      .collection("users")
      .where("username_lower", "==", username.toLowerCase())
      .limit(1)
      .get();
    if (snap.empty) return null;
    const doc = snap.docs[0];
    return { uid: doc.id, ...doc.data() };
  }

  async getUserByEmail(email) {
    if (!email) return null;
    const snap = await this.db
      .collection("users")
      .where("email_lower", "==", email.toLowerCase())
      .limit(1)
      .get();
    if (snap.empty) return null;
    const doc = snap.docs[0];
    return { uid: doc.id, ...doc.data() };
  }

  async listUsers() {
    const snap = await this.db.collection("users").get();
    return snap.docs.map((doc) => ({ uid: doc.id, ...doc.data() }));
  }

  async saveUser(user) {
    const record = {
      ...user,
      username_lower: user.username.toLowerCase(),
      email_lower: (user.email || "").toLowerCase(),
    };
    await this.db.collection("users").doc(user.uid).set(record, { merge: true });
    return record;
  }

  async countUsers() {
    const agg = await this.db.collection("users").count().get();
    return agg.data().count;
  }

  async saveToken(token, record) {
    await this.db.collection("tokens").doc(token).set(record);
  }

  async getToken(token) {
    const snap = await this.db.collection("tokens").doc(token).get();
    return snap.exists ? { ...snap.data() } : null;
  }

  async deleteToken(token) {
    await this.db.collection("tokens").doc(token).delete();
  }

  async deleteUserTokens(uid) {
    const snap = await this.db.collection("tokens").where("uid", "==", uid).get();
    const batch = this.db.batch();
    snap.docs.forEach((d) => {
      if (d.data().kind !== "api-key") batch.delete(d.ref);
    });
    await batch.commit();
  }

  async listUserApiKeys(uid) {
    const snap = await this.db
      .collection("tokens")
      .where("uid", "==", uid)
      .where("kind", "==", "api-key")
      .get();
    return snap.docs
      .map((d) => {
        const v = d.data();
        return {
          id: v.id || d.id.slice(0, 16),
          label: v.label || "API Key",
          prefix: v.prefix || "r4_…",
          created_at: v.created_at,
        };
      })
      .sort((a, b) => (b.created_at || "").localeCompare(a.created_at || ""));
  }

  async deleteUserApiKeyById(uid, keyId) {
    const snap = await this.db
      .collection("tokens")
      .where("uid", "==", uid)
      .where("kind", "==", "api-key")
      .where("id", "==", keyId)
      .get();
    if (snap.empty) return false;
    const batch = this.db.batch();
    snap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
    return true;
  }

  async listContent(plural, { includeDeleted = false } = {}) {
    let ref = this.db.collection(plural);
    if (!includeDeleted) {
      ref = ref.where("is_deleted", "==", false);
    }
    const snap = await ref.get();
    return snap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (b.updated_at || "").localeCompare(a.updated_at || ""));
  }

  async getContentById(plural, id) {
    const snap = await this.db.collection(plural).doc(id).get();
    return snap.exists ? { id: snap.id, ...snap.data() } : null;
  }

  async getContentBySlug(plural, slug, { includeDeleted = false } = {}) {
    const snap = await this.db
      .collection(plural)
      .where("slug", "==", slug)
      .limit(5)
      .get();
    const found = snap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .find((item) => includeDeleted || !item.is_deleted);
    return found ?? null;
  }

  async saveContent(plural, item) {
    await this.db.collection(plural).doc(item.id).set(item, { merge: false });
    return { ...item };
  }

  async listRevisions(plural, contentId) {
    const snap = await this.db
      .collection(plural)
      .doc(contentId)
      .collection("revisions")
      .orderBy("revision_number", "asc")
      .get();
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  }

  async appendRevision(plural, contentId, revision) {
    const revId = String(revision.revision_number).padStart(6, "0");
    await this.db
      .collection(plural)
      .doc(contentId)
      .collection("revisions")
      .doc(revId)
      .set(revision);
    return { ...revision };
  }

  async getReactions(plural, contentId) {
    const snap = await this.db
      .collection("reactions")
      .doc(`${plural}:${contentId}`)
      .get();
    return snap.exists ? { ...snap.data() } : {};
  }

  async toggleReaction(plural, contentId, emoji, actorKey) {
    const ref = this.db.collection("reactions").doc(`${plural}:${contentId}`);
    return await this.db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const data = snap.exists ? { ...snap.data() } : {};
      const list = Array.isArray(data[emoji]) ? [...data[emoji]] : [];
      const idx = list.indexOf(actorKey);
      if (idx === -1) list.push(actorKey);
      else list.splice(idx, 1);
      data[emoji] = list;
      tx.set(ref, data);
      return data;
    });
  }
}

let storeInstance = null;

export function getStore() {
  if (storeInstance) return storeInstance;

  const mode = (process.env.STORE_MODE || "auto").toLowerCase();
  const hasCloudSignal = Boolean(
    process.env.FIRESTORE_EMULATOR_HOST ||
      process.env.K_SERVICE ||
      process.env.GOOGLE_CLOUD_PROJECT ||
      process.env.GOOGLE_APPLICATION_CREDENTIALS
  );

  if (mode === "firestore" || (mode === "auto" && hasCloudSignal)) {
    try {
      storeInstance = new CloudFirestoreAdapter();
      return storeInstance;
    } catch (err) {
      if (mode === "firestore") throw err;
      console.warn("[db] Cloud Firestore unavailable, falling back to local store:", err.message);
    }
  }

  storeInstance = new LocalFirestoreAdapter();
  return storeInstance;
}

export async function generateUniqueSlug(store, plural, title, excludeId = null) {
  const base = slugifyTitle(title);
  const existing = await store.listContent(plural, { includeDeleted: true });
  const taken = new Set(
    existing.filter((item) => item.id !== excludeId).map((item) => item.slug)
  );
  if (!taken.has(base)) return base;
  let suffix = 2;
  while (taken.has(`${base}-${suffix}`)) {
    suffix += 1;
  }
  return `${base}-${suffix}`;
}

export async function createEncryptedContent(
  store,
  plural,
  owner,
  rawMarkdown,
  visibility = "public",
  rawTags = []
) {
  const meta = CONTENT_TYPES[plural];
  const markdown = normalizeMarkdown(rawMarkdown);
  const title = extractTitle(markdown);
  const vis = visibility === "private" ? "private" : "public";
  const tags = parseTags(rawTags);
  const slug = await generateUniqueSlug(store, plural, title);
  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  const encryptedContent = encryptText(markdown);

  const item = {
    id,
    type: meta.singular,
    owner_uid: owner.uid,
    owner_username: owner.username,
    owner_avatar: owner.avatar || "default",
    title,
    slug,
    visibility: vis,
    tags,
    encrypted_content: encryptedContent,
    created_at: now,
    updated_at: now,
    is_deleted: false,
    deleted_at: null,
    revision_count: 1,
  };

  await store.saveContent(plural, item);
  const contentHash = sha256Hex(markdown);
  const chainHash = calculateChainHash({
    actorId: owner.uid,
    contentHash,
    contentId: id,
    contentType: meta.labelEn,
    previousHash: GENESIS_HASH,
    revisionNumber: 1,
    slug,
    timestamp: now,
    title,
    visibility: vis,
  });

  await store.appendRevision(plural, id, {
    revision_number: 1,
    actor_uid: owner.uid,
    actor_username: owner.username,
    timestamp: now,
    title,
    slug,
    visibility: vis,
    encrypted_content: encryptText(markdown),
    content_hash: contentHash,
    previous_hash: GENESIS_HASH,
    chain_hash: chainHash,
  });

  return item;
}

export async function updateEncryptedContent(
  store,
  plural,
  existing,
  actor,
  rawMarkdown,
  visibility,
  rawTags
) {
  const meta = CONTENT_TYPES[plural];
  const nextMarkdown =
    rawMarkdown !== undefined ? normalizeMarkdown(rawMarkdown) : null;
  const { decryptText } = await import("./crypto.js");
  const markdown = nextMarkdown ?? decryptText(existing.encrypted_content);
  const title = extractTitle(markdown);
  const vis =
    visibility === "private" || visibility === "public"
      ? visibility
      : existing.visibility;
  const tags = rawTags !== undefined ? parseTags(rawTags) : existing.tags || [];
  const slug = await generateUniqueSlug(store, plural, title, existing.id);
  const now = new Date().toISOString();
  const encryptedContent = encryptText(markdown);

  const revisions = await store.listRevisions(plural, existing.id);
  const latest = revisions[revisions.length - 1];
  const revisionNumber = latest ? latest.revision_number + 1 : 1;
  const previousHash = latest ? latest.chain_hash : GENESIS_HASH;

  const updated = {
    ...existing,
    title,
    slug,
    visibility: vis,
    tags,
    encrypted_content: encryptedContent,
    updated_at: now,
    revision_count: revisionNumber,
  };

  await store.saveContent(plural, updated);

  const contentHash = sha256Hex(markdown);
  const chainHash = calculateChainHash({
    actorId: actor.uid,
    contentHash,
    contentId: existing.id,
    contentType: meta.labelEn,
    previousHash,
    revisionNumber,
    slug,
    timestamp: now,
    title,
    visibility: vis,
  });

  await store.appendRevision(plural, existing.id, {
    revision_number: revisionNumber,
    actor_uid: actor.uid,
    actor_username: actor.username,
    timestamp: now,
    title,
    slug,
    visibility: vis,
    encrypted_content: encryptText(markdown),
    content_hash: contentHash,
    previous_hash: previousHash,
    chain_hash: chainHash,
  });

  return updated;
}

export async function seedIfEmpty(store) {
  const allowSeed =
    process.env.SEED_DEMO_DATA === "true" ||
    (process.env.SEED_DEMO_DATA !== "false" &&
      store.mode === "local" &&
      process.env.NODE_ENV !== "production");

  if (!allowSeed) {
    console.log("[seed] Skipping demo seed (set SEED_DEMO_DATA=true to enable).");
    return;
  }

  const existingUsers = await store.countUsers();
  if (existingUsers > 0) return;

  console.log("[seed] Initializing r4blog with encrypted showcase content...");
  const now = new Date().toISOString();

  const rag0nn = await store.saveUser({
    uid: "rag0nn-founder",
    username: "Rag0nn",
    display_name: "Rag0nn",
    email: "tarhannes_8@outlook.com",
    avatar: "kyojuro",
    avatar_url: AVATAR_MAP.kyojuro,
    bio: "Python, computer vision, robotics (ROS2 / ORB-SLAM3) and clean encrypted web systems.",
    is_staff: true,
    provider: "seed",
    password_hash: hashPassword(crypto.randomBytes(16).toString("hex")),
    created_at: now,
  });

  const eleina = await store.saveUser({
    uid: "eleina-editor",
    username: "Eleina",
    display_name: "Eleina",
    email: "eleina@r4blog.local",
    avatar: "eleina",
    avatar_url: AVATAR_MAP.eleina,
    bio: "Field notes, design systems & cozy writing sessions.",
    is_staff: false,
    provider: "seed",
    password_hash: hashPassword(crypto.randomBytes(16).toString("hex")),
    created_at: now,
  });

  const levi = await store.saveUser({
    uid: "levi-builder",
    username: "Levi",
    display_name: "Levi",
    email: "levi@r4blog.local",
    avatar: "levi",
    avatar_url: AVATAR_MAP.levi,
    bio: "Minimal architecture, clean diffs, zero clutter.",
    is_staff: false,
    provider: "seed",
    password_hash: hashPassword(crypto.randomBytes(16).toString("hex")),
    created_at: now,
  });

  // Seed a Post with 2 revisions so the SHA-256 chain visualizer shines!
  const welcomePost = await createEncryptedContent(
    store,
    "posts",
    rag0nn,
    `# Welcome to r4blog v2 — Encrypted & Weightless

This is the reborn **r4blog**: keeping the bold crimson-card spirit and tactile themes while upgrading everything underneath with **AES-256-GCM encryption**, **Firestore**, **Google Sign-In**, and **tamper-evident SHA-256 revision chains**.

## What makes it special?

- **Encrypted at rest** — Markdown bodies and every revision snapshot are sealed before hitting the database.
- **Zero-Gravity Playground** — Try the \`Gravity Dial\` in the bottom dock and watch cards & embers drift upward!
- **Cozy Web Audio** — Toggle *Hearth Crackle* or *Rain* with zero external audio files.
- **Command Palette** — Press \`Ctrl+K\` (or \`⌘K\`) anywhere to jump, search, or swap themes instantly.

> "Ideas deserve a clear place — and a little spark of wonder."

| Layer | Technology |
| --- | --- |
| Database | Cloud Firestore (Native Mode + Local Vault fallback) |
| Encryption | AES-256-GCM + SHA-256 Hash Chaining |
| Auth | Google Sign-In (Firebase Auth) + API Tokens |
| Deployment | Cloud Run Starter Tier (\`.cloud.run\`) |`,
    "public"
  );

  await updateEncryptedContent(
    store,
    "posts",
    welcomePost,
    rag0nn,
    `# Welcome to r4blog v2 — Encrypted & Weightless

This is the reborn **r4blog**: keeping the bold crimson-card spirit and tactile themes while upgrading everything underneath with **AES-256-GCM encryption**, **Firestore**, **Google Sign-In**, and **tamper-evident SHA-256 revision chains**.

## What makes it special?

- **Encrypted at rest** — Markdown bodies and every revision snapshot are sealed before hitting the database.
- **Zero-Gravity Playground** — Try the \`Gravity Dial\` in the bottom dock and watch cards & embers drift upward!
- **Cozy Web Audio** — Toggle *Hearth Crackle* or *Rain* with zero external audio files.
- **Command Palette** — Press \`Ctrl+K\` (or \`⌘K\`) anywhere to jump, search, or swap themes instantly.
- **Knowledge Constellation** — Open the interactive star-map to explore posts, notes & projects visually!

> "Ideas deserve a clear place — and a little spark of wonder."

| Layer | Technology |
| --- | --- |
| Database | Cloud Firestore (Native Mode + Local Vault fallback) |
| Encryption | AES-256-GCM + SHA-256 Hash Chaining |
| Auth | Google Sign-In (Firebase Auth) + API Tokens |
| Deployment | Cloud Run Starter Tier (\`.cloud.run\`) |

\`\`\`bash
# Verify this post's cryptographic revision chain right above ↑
curl -OJ /api/posts/${welcomePost.slug}/download
\`\`\``,
    "public"
  );

  await createEncryptedContent(
    store,
    "notes",
    eleina,
    `# Gece Yarısı Tasarım Notları & Okuma Modu

Sade ama karakter sahibi arayüzlerin sırrı **nefes alan boşluklar**, keskin tipografi ve doğru renk kontrastıdır.

## Tema Paletleri

1. **Beyaz** — Net, editoryal, ikonik kırmızı kart enerjisi.
2. **Okuma** — Uzun yazılar için sıcak kağıt dokusu (\`#f6f3eb\`).
3. **Renkli** — Okyanus ve nane tonlarında akışkan geçiş.
4. **Gece** — Yeni eklenen obsidyen karanlık mod!

- [x] Mobil öncelikli alt gezinme çubuğu
- [x] Klavye kısayolu ile anında arama (\`⌘K\`)
- [x] Şifreli özel not kasası`,
    "public"
  );

  await createEncryptedContent(
    store,
    "projects",
    rag0nn,
    `# ROS2 & ORB-SLAM3 Otonom Haritalama Notu

Gerçek zamanlı görsel SLAM hattını düşük güçlü gömülü sistemlerde kararlı tutmak için kullandığım mimari özet.

## Temel Bileşenler

- **Kamera Kalibrasyonu**: OpenCV + YAML iç parametre doğrulama
- **İzleme (Tracking)**: ORB öznitelik çıkarıcı ve adaptif FAST eşiği
- **Loop Closing**: BoW tabanlı tekrar ziyaret tespiti ve poz grafiği optimizasyonu
- **Görselleştirme**: RViz2 + hafifletilmiş nokta bulutu yayını

\`\`\`python
def compute_parallax(pt_prev, pt_curr):
    dx = pt_curr[0] - pt_prev[0]
    dy = pt_curr[1] - pt_prev[1]
    return (dx * dx + dy * dy) ** 0.5
\`\`\`

Bu proje kaydı **AES-256-GCM** ile şifrelenerek Firestore'da saklanmaktadır ve her düzenleme hash zincirine yeni bir blok ekler.`,
    "public"
  );

  await createEncryptedContent(
    store,
    "notes",
    levi,
    `# Minimal API Checklist

When designing public REST endpoints for Markdown vaults:

1. Validate **first non-empty line is H1** before persisting.
2. Enforce **object ownership** *before* decrypting ciphertext.
3. Return **sanitized HTML** — never allow raw unsanitized scripts in multi-user mode.
4. Keep revision history **append-only** and soft-delete parent records.
5. Make downloads effortless with \`Content-Disposition: attachment\`.`,
    "public"
  );

  await createEncryptedContent(
    store,
    "posts",
    eleina,
    `# Antigravity & Şömine Ruhuyla Yazı Yazmak

Neden her not uygulaması sıkıcı beyaz bir kutu gibi görünmek zorunda olsun ki?

Yazı yazarken altta hafif bir **şömine çıtırtısı** (Web Audio API ile tarayıcıda canlı üretilen!), dışarıda yavaşça süzülen kor parçacıkları ve tek tıkla tersine çevrilebilen bir **yerçekimi kadranı**...

> Yaratıcı ortamlar, yaratıcı fikirleri davet eder.

İstersen **Zen Modu**'nu açıp tüm ekranı sade bir yazı masasına dönüştürebilir, mekanik klavye tıklaması eşliğinde yeni bir \`Post\`, \`Note\` veya \`Project\` kaleme alabilirsin.`,
    "public"
  );

  await createEncryptedContent(
    store,
    "projects",
    levi,
    `# r4blog Encrypted CLI Uploader

A compact shell snippet for pushing local Markdown notes straight to your encrypted Firestore vault using the v1 API.

\`\`\`bash
export R4_URL="https://your-app.cloud.run"
export R4_TOKEN="YOUR_API_TOKEN"

curl -X POST "$R4_URL/api/notes" \\
  -H "Authorization: Token $R4_TOKEN" \\
  -F "file=@field-notes.md" \\
  -F "visibility=private"
\`\`\`

Every upload computes a fresh SHA-256 chain link and stores the encrypted snapshot atomically.`,
    "public"
  );

  // Add a few tasteful reactions on the welcome post & Turkish post
  const posts = await store.listContent("posts");
  if (posts[0]) {
    await store.toggleReaction("posts", posts[0].id, "🚀", "rag0nn-founder");
    await store.toggleReaction("posts", posts[0].id, "🔥", "eleina-editor");
    await store.toggleReaction("posts", posts[0].id, "❤️", "levi-builder");
  }
  if (posts[1]) {
    await store.toggleReaction("posts", posts[1].id, "🔥", "rag0nn-founder");
    await store.toggleReaction("posts", posts[1].id, "❤️", "eleina-editor");
  }
}
