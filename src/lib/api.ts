import type {
  AdminUserSummary,
  ApiKeyMeta,
  AppConfig,
  ConstellationLink,
  ConstellationNode,
  ContentDetail,
  ContentPlural,
  ContentSummary,
  OverviewData,
  Reaction,
  RevisionBlock,
  UserProfile,
} from "./types";

const TOKEN_KEY = "r4blog_token";
const GUEST_KEY = "r4blog_guest_id";

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string | null) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    // ignore storage errors
  }
}

function getGuestId(): string {
  try {
    let id = localStorage.getItem(GUEST_KEY);
    if (!id) {
      id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
      localStorage.setItem(GUEST_KEY, id);
    }
    return id;
  } catch {
    return "ephemeral";
  }
}

async function apiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(options.headers || {});
  if (token) {
    headers.set("Authorization", `Token ${token}`);
  }
  headers.set("X-Guest-Id", getGuestId());
  if (!(options.body instanceof FormData) && options.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const res = await fetch(url, { ...options, headers });
  const text = await res.text();
  let json: any = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { detail: text };
  }
  if (!res.ok) {
    const msg =
      json?.detail ||
      (Array.isArray(json?.content) ? json.content[0] : null) ||
      `Request failed (${res.status})`;
    throw new Error(msg);
  }
  return json as T;
}

export const api = {
  getConfig: () => apiFetch<AppConfig>("/api/config"),
  getOverview: () => apiFetch<OverviewData>("/api/overview"),
  getConstellation: (username?: string) => {
    const qs = username ? `?user=${encodeURIComponent(username)}` : "";
    return apiFetch<{
      user: UserProfile | null;
      nodes: ConstellationNode[];
      links: ConstellationLink[];
      topicLinks: ConstellationLink[];
    }>(`/api/constellation${qs}`);
  },
  getMe: () => apiFetch<{ user: UserProfile | null }>("/api/auth/me"),
  loginGoogle: (idToken: string) =>
    apiFetch<{ token: string; user: UserProfile }>("/api/auth/google", {
      method: "POST",
      body: JSON.stringify({ idToken }),
    }),
  loginDemo: (name: string, avatar: string) =>
    apiFetch<{ token: string; user: UserProfile }>("/api/auth/demo", {
      method: "POST",
      body: JSON.stringify({ name, avatar }),
    }),
  revokeToken: () => apiFetch<{ detail: string }>("/api/auth/revoke", { method: "POST" }),
  listApiKeys: () => apiFetch<{ keys: ApiKeyMeta[] }>("/api/auth/keys"),
  createApiKey: (label: string) =>
    apiFetch<{ token: string; key: ApiKeyMeta }>("/api/auth/keys", {
      method: "POST",
      body: JSON.stringify({ label }),
    }),
  revokeApiKey: (id: string) =>
    apiFetch<{ detail: string }>(`/api/auth/keys/${encodeURIComponent(id)}`, {
      method: "DELETE",
    }),
  completeOnboarding: (display_name: string) =>
    apiFetch<{ user: UserProfile }>("/api/auth/onboarding", {
      method: "POST",
      body: JSON.stringify({ display_name }),
    }),
  updateProfile: (payload: { avatar?: string; bio?: string }) =>
    apiFetch<{ user: UserProfile }>("/api/auth/profile", {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  getUserProfile: (username: string) =>
    apiFetch<{
      user: UserProfile;
      posts: ContentSummary[];
      notes: ContentSummary[];
      projects: ContentSummary[];
    }>(`/api/users/${encodeURIComponent(username)}`),
  listContent: (
    plural: ContentPlural,
    q = "",
    mine = false,
    limit = 20,
    cursor?: string | null
  ) => {
    const params = new URLSearchParams();
    if (q.trim()) params.set("q", q.trim());
    if (mine) params.set("mine", "true");
    params.set("limit", String(limit));
    if (cursor) params.set("cursor", cursor);
    const qs = params.toString();
    return apiFetch<{
      items: ContentSummary[];
      total: number;
      limit: number;
      next_cursor: string | null;
    }>(`/api/${plural}${qs ? `?${qs}` : ""}`);
  },
  getDetail: (plural: ContentPlural, slug: string) =>
    apiFetch<ContentDetail>(`/api/${plural}/${encodeURIComponent(slug)}`),
  createContent: (
    plural: ContentPlural,
    payload: { markdown?: string; file?: File; visibility: "public" | "private"; tags?: string }
  ) => {
    if (payload.file) {
      const fd = new FormData();
      fd.append("file", payload.file);
      fd.append("visibility", payload.visibility);
      if (payload.tags !== undefined) fd.append("tags", payload.tags);
      return apiFetch<{ slug: string; title: string }>(`/api/${plural}`, {
        method: "POST",
        body: fd,
      });
    }
    return apiFetch<{ slug: string; title: string }>(`/api/${plural}`, {
      method: "POST",
      body: JSON.stringify({
        markdown: payload.markdown,
        visibility: payload.visibility,
        tags: payload.tags,
      }),
    });
  },
  updateContent: (
    plural: ContentPlural,
    slug: string,
    payload: { markdown?: string; file?: File; visibility: "public" | "private"; tags?: string }
  ) => {
    if (payload.file) {
      const fd = new FormData();
      fd.append("file", payload.file);
      fd.append("visibility", payload.visibility);
      if (payload.tags !== undefined) fd.append("tags", payload.tags);
      return apiFetch<{ slug: string; title: string }>(
        `/api/${plural}/${encodeURIComponent(slug)}`,
        { method: "PATCH", body: fd }
      );
    }
    return apiFetch<{ slug: string; title: string }>(
      `/api/${plural}/${encodeURIComponent(slug)}`,
      {
        method: "PATCH",
        body: JSON.stringify({
          markdown: payload.markdown,
          visibility: payload.visibility,
          tags: payload.tags,
        }),
      }
    );
  },
  deleteContent: (plural: ContentPlural, slug: string) =>
    apiFetch<{ detail: string }>(`/api/${plural}/${encodeURIComponent(slug)}`, {
      method: "DELETE",
    }),
  getRevisions: (plural: ContentPlural, slug: string) =>
    apiFetch<{ valid: boolean; total: number; revisions: RevisionBlock[] }>(
      `/api/${plural}/${encodeURIComponent(slug)}/revisions`
    ),
  react: (plural: ContentPlural, slug: string, emoji: string) =>
    apiFetch<{ reactions: Reaction[] }>(
      `/api/${plural}/${encodeURIComponent(slug)}/react`,
      {
        method: "POST",
        body: JSON.stringify({ emoji }),
      }
    ),
  listAdminUsers: () => apiFetch<{ users: AdminUserSummary[] }>("/api/admin/users"),
  downloadAdminExport: async (
    format: "encrypted" | "decrypted",
    username?: string
  ) => {
    const token = getStoredToken();
    const url = username
      ? `/api/admin/export/user/${encodeURIComponent(username)}?format=${format}`
      : `/api/admin/export?format=${format}`;
    const res = await fetch(url, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) {
      throw new Error(`Export failed (${res.status})`);
    }
    const disposition = res.headers.get("Content-Disposition") || "";
    const match = disposition.match(/filename="([^"]+)"/);
    const filename = match ? match[1] : `r4blog-backup-${format}.json`;
    const blob = await res.blob();
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(link.href);
  },
};
