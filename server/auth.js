import crypto from "node:crypto";
import admin from "firebase-admin";
import { AVATAR_MAP } from "./constants.js";
import { generateToken, hashPassword, sha256Hex, verifyPassword } from "./crypto.js";

let firebaseAdminReady = false;

export function isFirebaseConfigured() {
  return Boolean(
    process.env.VITE_FIREBASE_PROJECT_ID ||
      process.env.FIREBASE_PROJECT_ID ||
      process.env.GOOGLE_CLOUD_PROJECT
  );
}

export function isDemoAuthAllowed() {
  if (process.env.ALLOW_DEMO_AUTH === "true") return true;
  if (process.env.ALLOW_DEMO_AUTH === "false") return false;
  // Allow seamless demo sign-in whenever full Firebase Web config isn't attached yet
  return !Boolean(
    process.env.VITE_FIREBASE_API_KEY &&
      process.env.VITE_FIREBASE_PROJECT_ID
  );
}

function ensureFirebaseAdmin() {
  if (firebaseAdminReady) return;
  if (admin.apps.length === 0) {
    const projectId =
      process.env.FIREBASE_PROJECT_ID ||
      process.env.VITE_FIREBASE_PROJECT_ID ||
      process.env.GOOGLE_CLOUD_PROJECT;
    admin.initializeApp(projectId ? { projectId } : undefined);
  }
  firebaseAdminReady = true;
}

export async function verifyGoogleIdToken(idToken) {
  ensureFirebaseAdmin();
  const decoded = await admin.auth().verifyIdToken(idToken);
  return {
    uid: `google:${decoded.uid}`,
    email: decoded.email || "",
    name: decoded.name || (decoded.email ? decoded.email.split("@")[0] : "Traveler"),
    picture: decoded.picture || "",
  };
}

export function sanitizeUserPublic(user) {
  if (!user) return null;
  return {
    uid: user.uid,
    username: user.username,
    display_name: user.display_name || user.username,
    avatar: user.avatar || "default",
    avatar_url: user.avatar_url || AVATAR_MAP[user.avatar] || AVATAR_MAP.default,
    bio: user.bio || "",
    is_staff: Boolean(user.is_staff),
    provider: user.provider || "local",
    needs_onboarding: Boolean(user.needs_onboarding),
    created_at: user.created_at,
  };
}

export async function issueToken(store, user, kind = "session") {
  const token = generateToken();
  await store.saveToken(token, {
    uid: user.uid,
    kind,
    created_at: new Date().toISOString(),
  });
  return token;
}

export async function issueApiKey(store, user, label = "API Key") {
  const raw = `r4_${generateToken()}`;
  const hash = sha256Hex(raw);
  const id = crypto.randomUUID().slice(0, 12);
  const record = {
    id,
    uid: user.uid,
    kind: "api-key",
    label: String(label || "API Key").trim().slice(0, 48) || "API Key",
    prefix: `${raw.slice(0, 10)}…`,
    created_at: new Date().toISOString(),
  };
  await store.saveToken(hash, record);
  return {
    token: raw,
    key: {
      id: record.id,
      label: record.label,
      prefix: record.prefix,
      created_at: record.created_at,
    },
  };
}

export function extractBearerToken(req) {
  const header = req.headers.authorization || "";
  if (header.startsWith("Token ")) return header.slice(6).trim();
  if (header.startsWith("Bearer ")) return header.slice(7).trim();
  return null;
}

export async function attachUser(store) {
  return async (req, _res, next) => {
    try {
      const token = extractBearerToken(req);
      if (token) {
        const lookupKey = token.startsWith("r4_") ? sha256Hex(token) : token;
        const record = await store.getToken(lookupKey);
        if (record?.uid) {
          const user = await store.getUser(record.uid);
          if (user) {
            req.user = user;
            req.authToken = lookupKey;
          }
        }
      }
    } catch {
      // Treat invalid token as anonymous
    }
    next();
  };
}

export function requireAuth(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ detail: "Authentication credentials were not provided." });
  }
  next();
}

export function requireAdmin(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ detail: "Authentication credentials were not provided." });
  }
  if (!req.user.is_staff) {
    return res.status(403).json({ detail: "Admin privileges required." });
  }
  next();
}

export async function findOrCreateGoogleUser(store, googleInfo) {
  let user = await store.getUser(googleInfo.uid);
  if (!user && googleInfo.email) {
    user = await store.getUserByEmail(googleInfo.email);
  }
  if (user) {
    const updated = {
      ...user,
      avatar_url: user.avatar_url || googleInfo.picture || AVATAR_MAP[user.avatar || "default"],
      display_name: user.display_name || googleInfo.name,
    };
    await store.saveUser(updated);
    return updated;
  }

  const baseUsername = (googleInfo.name || "user")
    .replace(/[^a-zA-Z0-9_.-]+/g, "")
    .slice(0, 24) || "user";
  let username = baseUsername;
  let suffix = 2;
  while (await store.getUserByUsername(username)) {
    username = `${baseUsername}${suffix}`;
    suffix += 1;
  }

  const newUser = {
    uid: googleInfo.uid,
    username,
    display_name: googleInfo.name,
    email: googleInfo.email,
    avatar: "default",
    avatar_url: googleInfo.picture || AVATAR_MAP.default,
    bio: "",
    is_staff: false,
    provider: "google",
    needs_onboarding: googleInfo.uid.startsWith("google:"),
    password_hash: null,
    created_at: new Date().toISOString(),
  };
  await store.saveUser(newUser);
  return newUser;
}

export async function registerLocalUser(store, { username, email, password, avatar = "default" }) {
  const cleanUser = (username || "").trim();
  if (!cleanUser || cleanUser.length < 2 || cleanUser.length > 32) {
    throw new Error("Username must be between 2 and 32 characters.");
  }
  if (!password || password.length < 6) {
    throw new Error("Password must be at least 6 characters.");
  }
  if (await store.getUserByUsername(cleanUser)) {
    throw new Error("Username is already taken.");
  }
  if (email && (await store.getUserByEmail(email))) {
    throw new Error("Email is already registered.");
  }
  const safeAvatar = AVATAR_MAP[avatar] ? avatar : "default";
  const newUser = {
    uid: `local:${cleanUser.toLowerCase()}-${Date.now().toString(36)}`,
    username: cleanUser,
    display_name: cleanUser,
    email: (email || "").trim(),
    avatar: safeAvatar,
    avatar_url: AVATAR_MAP[safeAvatar],
    bio: "",
    is_staff: false,
    provider: "local",
    password_hash: hashPassword(password),
    created_at: new Date().toISOString(),
  };
  await store.saveUser(newUser);
  return newUser;
}

export async function authenticateLocalUser(store, usernameOrEmail, password) {
  let user = await store.getUserByUsername(usernameOrEmail || "");
  if (!user && (usernameOrEmail || "").includes("@")) {
    user = await store.getUserByEmail(usernameOrEmail);
  }
  if (!user || !user.password_hash) return null;
  if (!verifyPassword(password || "", user.password_hash)) return null;
  return user;
}
