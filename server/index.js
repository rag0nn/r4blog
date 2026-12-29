import fs from "node:fs";
import path from "node:path";
import cors from "cors";
import dotenv from "dotenv";
import express from "express";
import helmet from "helmet";
import multer from "multer";

import {
  authenticateLocalUser,
  attachUser,
  findOrCreateGoogleUser,
  isDemoAuthAllowed,
  isFirebaseConfigured,
  issueApiKey,
  issueToken,
  registerLocalUser,
  requireAdmin,
  requireAuth,
  sanitizeUserPublic,
  verifyGoogleIdToken,
} from "./auth.js";
import {
  AVATAR_MAP,
  AVATARS,
  CONTENT_TYPES,
  GENESIS_HASH,
  MAX_MARKDOWN_BYTES,
  REACTION_EMOJIS,
} from "./constants.js";
import { calculateChainHash, decryptText, sha256Hex } from "./crypto.js";
import {
  createEncryptedContent,
  getStore,
  seedIfEmpty,
  updateEncryptedContent,
} from "./db.js";
import {
  buildPreview,
  computeReadingMeta,
  parseTags,
  renderSafeHtml,
} from "./markdown.js";

dotenv.config();

const app = express();
const PORT = Number(process.env.PORT || 8080);
const DIST_DIR = path.resolve(process.cwd(), "dist");

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_MARKDOWN_BYTES },
});

const store = getStore();

app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
  })
);
app.use(cors());
app.use(express.json({ limit: "3mb" }));
app.use(await attachUser(store));

function canView(item, user) {
  if (item.visibility === "public") return true;
  if (!user) return false;
  return Boolean(user.is_staff || item.owner_uid === user.uid);
}

function formatReactions(raw = {}, actorKey = null) {
  return REACTION_EMOJIS.map((emoji) => {
    const list = Array.isArray(raw[emoji]) ? raw[emoji] : [];
    return {
      emoji,
      count: list.length,
      reacted: actorKey ? list.includes(actorKey) : false,
    };
  });
}

function getActorKey(req) {
  if (req.user) return req.user.uid;
  const guestId = req.headers["x-guest-id"];
  if (typeof guestId === "string" && guestId.length > 4 && guestId.length < 80) {
    return `guest:${guestId}`;
  }
  return "guest:anon";
}

function serializeSummary(item, user) {
  const markdown = decryptText(item.encrypted_content);
  const { words, readingMinutes } = computeReadingMeta(markdown);
  return {
    id: item.id,
    type: item.type,
    title: item.title,
    slug: item.slug,
    visibility: item.visibility,
    tags: Array.isArray(item.tags) ? item.tags : [],
    owner_uid: item.owner_uid,
    owner_username: item.owner_username,
    owner_avatar: item.owner_avatar || "default",
    owner_avatar_url: AVATAR_MAP[item.owner_avatar] || AVATAR_MAP.default,
    preview: buildPreview(markdown),
    words,
    reading_minutes: readingMinutes,
    revision_count: item.revision_count || 1,
    created_at: item.created_at,
    updated_at: item.updated_at,
    is_owner: Boolean(user && item.owner_uid === user.uid),
  };
}

function parseMarkdownInput(req) {
  const hasFile = Boolean(req.file);
  const hasBody =
    typeof req.body?.markdown === "string" && req.body.markdown.length > 0;

  if (hasFile && hasBody) {
    throw new Error("Submit either manual Markdown or one UTF-8 .md file, never both.");
  }
  if (hasFile) {
    const filename = (req.file.originalname || "").toLowerCase();
    if (!filename.endsWith(".md") && !filename.endsWith(".markdown")) {
      throw new Error("Only UTF-8 .md files are accepted.");
    }
    return req.file.buffer.toString("utf8");
  }
  if (hasBody) {
    return req.body.markdown;
  }
  return null;
}

// ---------- Health & Meta ----------
app.get("/api/health", async (_req, res) => {
  res.json({
    ok: true,
    store_mode: store.mode,
    firebase_configured: isFirebaseConfigured(),
    demo_auth_allowed: isDemoAuthAllowed(),
    timestamp: new Date().toISOString(),
  });
});

app.get("/api/config", (_req, res) => {
  res.json({
    store_mode: store.mode,
    demo_auth_allowed: isDemoAuthAllowed(),
    avatars: AVATARS,
    firebase: isFirebaseConfigured()
      ? {
          apiKey: process.env.VITE_FIREBASE_API_KEY || "",
          authDomain: process.env.VITE_FIREBASE_AUTH_DOMAIN || "",
          projectId:
            process.env.VITE_FIREBASE_PROJECT_ID ||
            process.env.FIREBASE_PROJECT_ID ||
            process.env.GOOGLE_CLOUD_PROJECT ||
            "",
          appId: process.env.VITE_FIREBASE_APP_ID || "",
        }
      : null,
  });
});

// ---------- Auth Routes ----------
app.get("/api/auth/me", (req, res) => {
  res.json({ user: sanitizeUserPublic(req.user) });
});

app.post("/api/auth/google", async (req, res) => {
  try {
    const { idToken } = req.body || {};
    if (!idToken) {
      return res.status(400).json({ detail: "Missing Google idToken." });
    }
    const googleInfo = await verifyGoogleIdToken(idToken);
    const user = await findOrCreateGoogleUser(store, googleInfo);
    const token = await issueToken(store, user, "google-session");
    res.json({ token, user: sanitizeUserPublic(user) });
  } catch (err) {
    res.status(401).json({ detail: `Google sign-in failed: ${err.message}` });
  }
});

app.post("/api/auth/demo", async (req, res) => {
  if (!isDemoAuthAllowed()) {
    return res.status(403).json({ detail: "Demo sign-in is disabled in this environment." });
  }
  try {
    const { name = "Enes", avatar = "kyojuro" } = req.body || {};
    const cleanName = String(name).trim().slice(0, 24) || "Explorer";
    const safeAvatar = AVATAR_MAP[avatar] ? avatar : "kyojuro";
    const googleInfo = {
      uid: `demo:${cleanName.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "explorer"}`,
      email: `${cleanName.toLowerCase().replace(/[^a-z0-9]+/g, ".") || "explorer"}@demo.local`,
      name: cleanName,
      picture: AVATAR_MAP[safeAvatar],
    };
    const user = await findOrCreateGoogleUser(store, googleInfo);
    if (user.avatar !== safeAvatar) {
      user.avatar = safeAvatar;
      user.avatar_url = AVATAR_MAP[safeAvatar];
      await store.saveUser(user);
    }
    const token = await issueToken(store, user, "demo-session");
    res.json({ token, user: sanitizeUserPublic(user) });
  } catch (err) {
    res.status(400).json({ detail: err.message });
  }
});

app.post("/api/auth/register", async (req, res) => {
  try {
    const user = await registerLocalUser(store, req.body || {});
    const token = await issueToken(store, user, "session");
    res.status(201).json({ token, user: sanitizeUserPublic(user) });
  } catch (err) {
    res.status(400).json({ detail: err.message });
  }
});

app.post("/api/auth/token", async (req, res) => {
  const { username, password } = req.body || {};
  const user = await authenticateLocalUser(store, username, password);
  if (!user) {
    return res.status(401).json({ detail: "Invalid username or password." });
  }
  const token = await issueToken(store, user, "api-token");
  res.json({ token, user: sanitizeUserPublic(user) });
});

app.post("/api/auth/revoke", requireAuth, async (req, res) => {
  if (req.authToken) {
    await store.deleteToken(req.authToken);
  }
  res.json({ detail: "Token revoked." });
});

// Personal API Key management (works seamlessly for Google Sign-In users!)
app.get("/api/auth/keys", requireAuth, async (req, res) => {
  const keys = await store.listUserApiKeys(req.user.uid);
  res.json({ keys });
});

app.post("/api/auth/keys", requireAuth, async (req, res) => {
  const { label = "API Key" } = req.body || {};
  const created = await issueApiKey(store, req.user, label);
  res.status(201).json(created);
});

app.delete("/api/auth/keys/:id", requireAuth, async (req, res) => {
  const ok = await store.deleteUserApiKeyById(req.user.uid, req.params.id);
  if (!ok) return res.status(404).json({ detail: "API key not found." });
  res.json({ detail: "API key revoked." });
});

app.post("/api/auth/onboarding", requireAuth, async (req, res) => {
  if (!req.user.needs_onboarding) {
    return res.status(400).json({ detail: "Name has already been set and cannot be changed." });
  }
  const cleanName = String(req.body?.display_name || "").trim().slice(0, 40);
  if (cleanName.length < 2) {
    return res.status(400).json({ detail: "Display name must be at least 2 characters." });
  }
  const updated = {
    ...req.user,
    display_name: cleanName,
    needs_onboarding: false,
  };
  await store.saveUser(updated);
  res.json({ user: sanitizeUserPublic(updated) });
});

app.patch("/api/auth/profile", requireAuth, async (req, res) => {
  const { avatar, bio } = req.body || {};
  const updated = { ...req.user };
  if (avatar && AVATAR_MAP[avatar]) {
    updated.avatar = avatar;
    updated.avatar_url = AVATAR_MAP[avatar];
  }
  if (typeof bio === "string") {
    updated.bio = bio.trim().slice(0, 220);
  }
  await store.saveUser(updated);
  res.json({ user: sanitizeUserPublic(updated) });
});

// ---------- Overview & Constellation ----------
app.get("/api/overview", async (req, res) => {
  try {
    const [posts, notes, projects, userCount] = await Promise.all([
      store.listContent("posts"),
      store.listContent("notes"),
      store.listContent("projects"),
      store.countUsers(),
    ]);

    const visiblePosts = posts.filter((i) => canView(i, req.user));
    const visibleNotes = notes.filter((i) => canView(i, req.user));
    const visibleProjects = projects.filter((i) => canView(i, req.user));

    const latestPublic = {
      post: posts.find((i) => i.visibility === "public"),
      note: notes.find((i) => i.visibility === "public"),
      project: projects.find((i) => i.visibility === "public"),
    };

    const serializeOrNull = async (item, plural) => {
      if (!item) return null;
      const summary = serializeSummary(item, req.user);
      const reactions = await store.getReactions(plural, item.id);
      return {
        ...summary,
        reactions: formatReactions(reactions, getActorKey(req)),
      };
    };

    res.json({
      store_mode: store.mode,
      stats: {
        users: userCount,
        posts: visiblePosts.length,
        notes: visibleNotes.length,
        projects: visibleProjects.length,
        total_encrypted: visiblePosts.length + visibleNotes.length + visibleProjects.length,
      },
      latest: {
        post: await serializeOrNull(latestPublic.post, "posts"),
        note: await serializeOrNull(latestPublic.note, "notes"),
        project: await serializeOrNull(latestPublic.project, "projects"),
      },
    });
  } catch (err) {
    res.status(500).json({ detail: err.message });
  }
});

app.get("/api/constellation", async (req, res) => {
  const requestedUsername = String(req.query.user || "").trim();
  let targetUser = null;

  if (requestedUsername) {
    targetUser = await store.getUserByUsername(requestedUsername);
    if (!targetUser) {
      return res.status(404).json({ detail: "User not found." });
    }
  } else if (req.user) {
    targetUser = req.user;
  } else {
    const users = await store.listUsers();
    targetUser = users.find((u) => u.is_staff) || users[0] || null;
  }

  if (!targetUser) {
    return res.json({ user: null, nodes: [], links: [], topicLinks: [] });
  }

  const [posts, notes, projects] = await Promise.all([
    store.listContent("posts"),
    store.listContent("notes"),
    store.listContent("projects"),
  ]);

  const nodes = [];
  const links = [];
  const topicLinks = [];
  const authorNodeId = `user:${targetUser.username}`;

  nodes.push({
    id: authorNodeId,
    kind: "user",
    label: targetUser.username,
    avatar_url:
      targetUser.avatar_url || AVATAR_MAP[targetUser.avatar || "default"] || AVATAR_MAP.default,
  });

  const collected = [];
  const pushItems = (items, plural) => {
    for (const item of items) {
      if (item.owner_uid !== targetUser.uid) continue;
      if (!canView(item, req.user)) continue;
      collected.push({ item, plural });
    }
  };

  pushItems(posts, "posts");
  pushItems(notes, "notes");
  pushItems(projects, "projects");

  // Cap at 45 most recent entries for smooth 60fps mobile rendering
  collected.sort((a, b) => (b.item.updated_at || "").localeCompare(a.item.updated_at || ""));
  const capped = collected.slice(0, 45);

  const tokenMap = new Map();
  for (const { item, plural } of capped) {
    const nodeId = `${plural}:${item.slug}`;
    const itemTags = Array.isArray(item.tags) ? item.tags : [];
    nodes.push({
      id: nodeId,
      kind: plural,
      label: item.title,
      slug: item.slug,
      author: item.owner_username,
      visibility: item.visibility,
      revisions: item.revision_count || 1,
    });
    links.push({ source: authorNodeId, target: nodeId });

    for (const tok of itemTags) {
      if (!tokenMap.has(tok)) tokenMap.set(tok, []);
      tokenMap.get(tok).push(nodeId);
    }
  }

  // Optional lightweight topic/tag links between entries sharing a meaningful keyword
  const seenPairs = new Set();
  for (const [token, ids] of tokenMap.entries()) {
    if (ids.length < 2 || ids.length > 8) continue;
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++) {
        const key = `${ids[i]}|${ids[j]}`;
        if (seenPairs.has(key)) continue;
        seenPairs.add(key);
        topicLinks.push({ source: ids[i], target: ids[j], tag: token });
      }
    }
  }

  res.json({
    user: sanitizeUserPublic(targetUser),
    nodes,
    links,
    topicLinks,
  });
});

app.get("/api/users/:username", async (req, res) => {
  const user = await store.getUserByUsername(req.params.username);
  if (!user) return res.status(404).json({ detail: "User not found." });

  const [posts, notes, projects] = await Promise.all([
    store.listContent("posts"),
    store.listContent("notes"),
    store.listContent("projects"),
  ]);

  const filterOwned = (list) =>
    list
      .filter((i) => i.owner_uid === user.uid && canView(i, req.user))
      .map((i) => serializeSummary(i, req.user));

  res.json({
    user: sanitizeUserPublic(user),
    posts: filterOwned(posts),
    notes: filterOwned(notes),
    projects: filterOwned(projects),
  });
});

// ---------- Content Resource Endpoints (posts / notes / projects) ----------
function mountContentRoutes(plural) {
  const meta = CONTENT_TYPES[plural];

  // List, permission-scoped decrypted search, and limit/cursor pagination
  app.get(`/api/${plural}`, async (req, res) => {
    const query = String(req.query.q || "").trim().toLowerCase();
    const mineOnly = req.query.mine === "true";
    const rawLimit = Number.parseInt(String(req.query.limit || "20"), 10);
    const limit = Number.isFinite(rawLimit) ? Math.min(50, Math.max(1, rawLimit)) : 20;
    const rawCursor = Number.parseInt(String(req.query.cursor || "0"), 10);
    const offset = Number.isFinite(rawCursor) && rawCursor > 0 ? rawCursor : 0;

    const items = await store.listContent(plural);

    const visible = items.filter((item) => {
      if (!canView(item, req.user)) return false;
      if (mineOnly && (!req.user || item.owner_uid !== req.user.uid)) return false;
      return true;
    });

    const matches = [];
    for (const item of visible) {
      const markdown = decryptText(item.encrypted_content);
      const itemTags = Array.isArray(item.tags) ? item.tags : [];
      if (
        !query ||
        item.title.toLowerCase().includes(query) ||
        item.slug.toLowerCase().includes(query) ||
        itemTags.some((tg) => tg.includes(query.replace(/^#/, ""))) ||
        markdown.toLowerCase().includes(query)
      ) {
        const reactions = await store.getReactions(plural, item.id);
        const { words, readingMinutes } = computeReadingMeta(markdown);
        matches.push({
          id: item.id,
          type: item.type,
          title: item.title,
          slug: item.slug,
          visibility: item.visibility,
          tags: itemTags,
          owner_uid: item.owner_uid,
          owner_username: item.owner_username,
          owner_avatar: item.owner_avatar || "default",
          owner_avatar_url: AVATAR_MAP[item.owner_avatar] || AVATAR_MAP.default,
          preview: buildPreview(markdown),
          words,
          reading_minutes: readingMinutes,
          revision_count: item.revision_count || 1,
          created_at: item.created_at,
          updated_at: item.updated_at,
          is_owner: Boolean(req.user && item.owner_uid === req.user.uid),
          reactions: formatReactions(reactions, getActorKey(req)),
        });
      }
    }

    const page = matches.slice(offset, offset + limit);
    const nextCursor = offset + limit < matches.length ? String(offset + limit) : null;

    res.json({
      items: page,
      total: matches.length,
      limit,
      next_cursor: nextCursor,
    });
  });

  // Create
  app.post(
    `/api/${plural}`,
    requireAuth,
    upload.single("file"),
    async (req, res) => {
      try {
        const markdown = parseMarkdownInput(req);
        if (!markdown) {
          return res
            .status(400)
            .json({ content: ["Provide either markdown text or a UTF-8 .md file."] });
        }
        const visibility = req.body?.visibility === "private" ? "private" : "public";
        const tags = parseTags(req.body?.tags);
        const created = await createEncryptedContent(
          store,
          plural,
          req.user,
          markdown,
          visibility,
          tags
        );
        res.status(201).json({
          title: created.title,
          slug: created.slug,
          visibility: created.visibility,
          tags: created.tags || [],
          created_at: created.created_at,
          updated_at: created.updated_at,
          revision_count: created.revision_count,
        });
      } catch (err) {
        res.status(400).json({ content: [err.message] });
      }
    }
  );

  // Detail
  app.get(`/api/${plural}/:slug`, async (req, res) => {
    const item = await store.getContentBySlug(plural, req.params.slug);
    if (!item || !canView(item, req.user)) {
      return res.status(404).json({ detail: `No ${meta.labelEn} matches the given query.` });
    }
    if (item.visibility === "private") {
      res.set("Cache-Control", "no-store, private");
    }
    const markdown = decryptText(item.encrypted_content);
    const html = renderSafeHtml(markdown);
    const { words, readingMinutes } = computeReadingMeta(markdown);
    const reactions = await store.getReactions(plural, item.id);
    const revisions = await store.listRevisions(plural, item.id);
    const owner = await store.getUser(item.owner_uid);

    res.json({
      id: item.id,
      type: item.type,
      title: item.title,
      slug: item.slug,
      visibility: item.visibility,
      tags: Array.isArray(item.tags) ? item.tags : [],
      markdown,
      html,
      words,
      reading_minutes: readingMinutes,
      revision_count: revisions.length || item.revision_count || 1,
      head_chain_hash: revisions[revisions.length - 1]?.chain_hash || GENESIS_HASH,
      owner_uid: item.owner_uid,
      owner_username: item.owner_username,
      owner_avatar: item.owner_avatar || "default",
      owner_avatar_url: owner?.avatar_url || AVATAR_MAP[item.owner_avatar] || AVATAR_MAP.default,
      is_owner: Boolean(req.user && item.owner_uid === req.user.uid),
      created_at: item.created_at,
      updated_at: item.updated_at,
      reactions: formatReactions(reactions, getActorKey(req)),
    });
  });

  // Update
  const updateHandler = async (req, res) => {
    try {
      const existing = await store.getContentBySlug(plural, req.params.slug);
      if (!existing) {
        return res.status(404).json({ detail: `No ${meta.labelEn} matches the given query.` });
      }
      if (existing.owner_uid !== req.user.uid) {
        return res.status(403).json({ detail: "Only the owner can update this content." });
      }
      const markdown = parseMarkdownInput(req);
      const visibility = req.body?.visibility;
      const nextTags = req.body?.tags !== undefined ? parseTags(req.body.tags) : undefined;
      const updated = await updateEncryptedContent(
        store,
        plural,
        existing,
        req.user,
        markdown ?? undefined,
        visibility,
        nextTags
      );
      res.json({
        title: updated.title,
        slug: updated.slug,
        visibility: updated.visibility,
        tags: updated.tags || [],
        created_at: updated.created_at,
        updated_at: updated.updated_at,
        revision_count: updated.revision_count,
      });
    } catch (err) {
      res.status(400).json({ content: [err.message] });
    }
  };

  app.put(`/api/${plural}/:slug`, requireAuth, upload.single("file"), updateHandler);
  app.patch(`/api/${plural}/:slug`, requireAuth, upload.single("file"), updateHandler);

  // Soft delete (preserves revisions)
  app.delete(`/api/${plural}/:slug`, requireAuth, async (req, res) => {
    const existing = await store.getContentBySlug(plural, req.params.slug);
    if (!existing) {
      return res.status(404).json({ detail: `No ${meta.labelEn} matches the given query.` });
    }
    if (existing.owner_uid !== req.user.uid) {
      return res.status(403).json({ detail: "Only the owner can delete this content." });
    }
    await store.saveContent(plural, {
      ...existing,
      is_deleted: true,
      deleted_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });
    res.json({ detail: "Content archived (soft-deleted). Revision chain preserved." });
  });

  // Download raw Markdown
  app.get(`/api/${plural}/:slug/download`, async (req, res) => {
    const item = await store.getContentBySlug(plural, req.params.slug);
    if (!item || !canView(item, req.user)) {
      return res.status(404).json({ detail: `No ${meta.labelEn} matches the given query.` });
    }
    if (item.visibility === "private") {
      res.set("Cache-Control", "no-store, private");
    }
    const markdown = decryptText(item.encrypted_content);
    res.setHeader("Content-Type", "text/markdown; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${item.slug}.md"`
    );
    res.send(markdown);
  });

  // Revision chain + live integrity verification
  app.get(`/api/${plural}/:slug/revisions`, async (req, res) => {
    const item = await store.getContentBySlug(plural, req.params.slug);
    if (!item || !canView(item, req.user)) {
      return res.status(404).json({ detail: `No ${meta.labelEn} matches the given query.` });
    }
    const revisions = await store.listRevisions(plural, item.id);
    const canInspectSnapshots = Boolean(
      req.user && (req.user.is_staff || item.owner_uid === req.user.uid)
    );
    let previousHash = GENESIS_HASH;
    let validAll = true;

    const blocks = revisions.map((rev, idx) => {
      let plaintext = "";
      let contentOk = false;
      try {
        plaintext = decryptText(rev.encrypted_content);
        contentOk = sha256Hex(plaintext) === rev.content_hash;
      } catch {
        contentOk = false;
      }
      const expectedChain = calculateChainHash({
        actorId: rev.actor_uid,
        contentHash: rev.content_hash,
        contentId: item.id,
        contentType: meta.labelEn,
        previousHash: rev.previous_hash,
        revisionNumber: rev.revision_number,
        slug: rev.slug,
        timestamp: rev.timestamp,
        title: rev.title,
        visibility: rev.visibility,
      });
      const linkOk = rev.previous_hash === previousHash;
      const numberOk = rev.revision_number === idx + 1;
      const hashOk = rev.chain_hash === expectedChain;
      const blockValid = contentOk && linkOk && numberOk && hashOk;
      if (!blockValid) validAll = false;
      previousHash = rev.chain_hash;

      const redact = !canInspectSnapshots;
      return {
        revision_number: rev.revision_number,
        actor_username: rev.actor_username,
        timestamp: rev.timestamp,
        title: rev.visibility === "private" && redact ? "Private revision" : rev.title,
        slug: rev.visibility === "private" && redact ? "—" : rev.slug,
        visibility: rev.visibility,
        content_hash: rev.content_hash,
        previous_hash: rev.previous_hash,
        chain_hash: rev.chain_hash,
        verified: blockValid,
        redacted: redact,
        markdown_preview: redact ? "" : buildPreview(plaintext, 140),
        markdown: redact ? "" : plaintext,
      };
    });

    res.json({
      valid: blocks.length > 0 && validAll,
      total: blocks.length,
      can_inspect_snapshots: canInspectSnapshots,
      revisions: blocks.reverse(),
    });
  });

  // Reactions
  app.post(`/api/${plural}/:slug/react`, async (req, res) => {
    const item = await store.getContentBySlug(plural, req.params.slug);
    if (!item || !canView(item, req.user)) {
      return res.status(404).json({ detail: `No ${meta.labelEn} matches the given query.` });
    }
    const { emoji } = req.body || {};
    if (!REACTION_EMOJIS.includes(emoji)) {
      return res.status(400).json({ detail: "Unsupported reaction emoji." });
    }
    const actorKey = getActorKey(req);
    const updated = await store.toggleReaction(plural, item.id, emoji, actorKey);
    res.json({ reactions: formatReactions(updated, actorKey) });
  });
}

mountContentRoutes("posts");
mountContentRoutes("notes");
mountContentRoutes("projects");

// ---------- Admin-Only Backup & Export (Level 1) ----------
async function buildUserExport(username, decryptMode) {
  const user = await store.getUserByUsername(username);
  if (!user) return null;

  const data = {
    version: "r4blog-backup-v1",
    scope: "user",
    format: decryptMode ? "decrypted" : "encrypted",
    exported_at: new Date().toISOString(),
    user: sanitizeUserPublic(user),
    posts: [],
    notes: [],
    projects: [],
    revisions: { posts: {}, notes: {}, projects: {} },
    reactions: {},
  };

  for (const plural of ["posts", "notes", "projects"]) {
    const items = await store.listContent(plural, { includeDeleted: true });
    for (const item of items) {
      if (item.owner_uid !== user.uid) continue;
      const entry = { ...item };
      if (decryptMode) {
        try {
          entry.markdown = decryptText(item.encrypted_content);
        } catch {
          entry.markdown = "[DECRYPT_ERROR]";
        }
      }
      data[plural].push(entry);

      const revs = await store.listRevisions(plural, item.id);
      data.revisions[plural][item.id] = revs.map((r) => {
        if (!decryptMode) return r;
        try {
          return { ...r, markdown: decryptText(r.encrypted_content) };
        } catch {
          return { ...r, markdown: "[DECRYPT_ERROR]" };
        }
      });

      const rx = await store.getReactions(plural, item.id);
      if (Object.keys(rx).length > 0) {
        data.reactions[`${plural}:${item.id}`] = rx;
      }
    }
  }

  return data;
}

app.get("/api/admin/users", requireAdmin, async (_req, res) => {
  const [users, posts, notes, projects] = await Promise.all([
    store.listUsers(),
    store.listContent("posts", { includeDeleted: true }),
    store.listContent("notes", { includeDeleted: true }),
    store.listContent("projects", { includeDeleted: true }),
  ]);

  const countFor = (list, uid) => list.filter((i) => i.owner_uid === uid).length;
  res.json({
    users: users.map((u) => ({
      ...sanitizeUserPublic(u),
      counts: {
        posts: countFor(posts, u.uid),
        notes: countFor(notes, u.uid),
        projects: countFor(projects, u.uid),
      },
    })),
  });
});

app.get("/api/admin/export", requireAdmin, async (req, res) => {
  const decryptMode = req.query.format === "decrypted";
  const [users, posts, notes, projects] = await Promise.all([
    store.listUsers(),
    store.listContent("posts", { includeDeleted: true }),
    store.listContent("notes", { includeDeleted: true }),
    store.listContent("projects", { includeDeleted: true }),
  ]);

  const payload = {
    version: "r4blog-backup-v1",
    scope: "full",
    format: decryptMode ? "decrypted" : "encrypted",
    exported_at: new Date().toISOString(),
    // Tokens/API key hashes are intentionally excluded from backups
    users: users.map((u) => sanitizeUserPublic(u)),
    posts: [],
    notes: [],
    projects: [],
    revisions: { posts: {}, notes: {}, projects: {} },
    reactions: {},
  };

  for (const [plural, items] of [
    ["posts", posts],
    ["notes", notes],
    ["projects", projects],
  ]) {
    for (const item of items) {
      const entry = { ...item };
      if (decryptMode) {
        try {
          entry.markdown = decryptText(item.encrypted_content);
        } catch {
          entry.markdown = "[DECRYPT_ERROR]";
        }
      }
      payload[plural].push(entry);

      const revs = await store.listRevisions(plural, item.id);
      payload.revisions[plural][item.id] = revs.map((r) => {
        if (!decryptMode) return r;
        try {
          return { ...r, markdown: decryptText(r.encrypted_content) };
        } catch {
          return { ...r, markdown: "[DECRYPT_ERROR]" };
        }
      });

      const rx = await store.getReactions(plural, item.id);
      if (Object.keys(rx).length > 0) {
        payload.reactions[`${plural}:${item.id}`] = rx;
      }
    }
  }

  const stamp = new Date().toISOString().slice(0, 10);
  const modeSuffix = decryptMode ? "decrypted" : "encrypted";
  res.set("Cache-Control", "no-store, private");
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader(
    "Content-Disposition",
    `attachment; filename="r4blog-full-${modeSuffix}-${stamp}.json"`
  );
  res.send(JSON.stringify(payload, null, 2));
});

app.get("/api/admin/export/user/:username", requireAdmin, async (req, res) => {
  const decryptMode = req.query.format === "decrypted";
  const payload = await buildUserExport(req.params.username, decryptMode);
  if (!payload) {
    return res.status(404).json({ detail: "User not found." });
  }
  const safeUser = payload.user.username.toLowerCase().replace(/[^a-z0-9_-]+/g, "-");
  const stamp = new Date().toISOString().slice(0, 10);
  const modeSuffix = decryptMode ? "decrypted" : "encrypted";
  res.set("Cache-Control", "no-store, private");
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader(
    "Content-Disposition",
    `attachment; filename="r4blog-user-${safeUser}-${modeSuffix}-${stamp}.json"`
  );
  res.send(JSON.stringify(payload, null, 2));
});

// ---------- Serve Frontend ----------
if (fs.existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR));
  app.get("/{*splat}", (req, res) => {
    if (req.path.startsWith("/api/")) {
      return res.status(404).json({ detail: "API endpoint not found." });
    }
    res.sendFile(path.join(DIST_DIR, "index.html"));
  });
} else {
  app.get("/", (_req, res) => {
    res.send("r4blog-app backend running. Run `npm run build` to build the frontend.");
  });
}

await seedIfEmpty(store);

app.listen(PORT, "0.0.0.0", () => {
  console.log(
    `r4blog v2 listening on http://0.0.0.0:${PORT} (store=${store.mode}, demoAuth=${isDemoAuthAllowed()})`
  );
});
