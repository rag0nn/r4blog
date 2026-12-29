export type Theme = "white" | "reading" | "colorful" | "midnight";
export type Language = "tr" | "en";
export type ContentPlural = "posts" | "notes" | "projects";
export type GravityMode = "normal" | "zero" | "anti";
export type SoundMode = "off" | "hearth" | "rain";

export interface AvatarChoice {
  key: string;
  label: string;
  path: string;
}

export interface UserProfile {
  uid: string;
  username: string;
  display_name: string;
  avatar: string;
  avatar_url: string;
  bio: string;
  is_staff: boolean;
  provider: string;
  needs_onboarding?: boolean;
  created_at?: string;
}

export interface Reaction {
  emoji: string;
  count: number;
  reacted: boolean;
}

export interface ContentSummary {
  id: string;
  type: "post" | "note" | "project";
  title: string;
  slug: string;
  visibility: "public" | "private";
  tags?: string[];
  owner_uid: string;
  owner_username: string;
  owner_avatar: string;
  owner_avatar_url: string;
  preview: string;
  words: number;
  reading_minutes: number;
  revision_count: number;
  created_at: string;
  updated_at: string;
  is_owner: boolean;
  reactions?: Reaction[];
}

export interface ContentDetail extends ContentSummary {
  markdown: string;
  html: string;
  head_chain_hash: string;
  reactions: Reaction[];
}

export interface RevisionBlock {
  revision_number: number;
  actor_username: string;
  timestamp: string;
  title: string;
  slug: string;
  visibility: "public" | "private";
  content_hash: string;
  previous_hash: string;
  chain_hash: string;
  verified: boolean;
  redacted?: boolean;
  markdown_preview: string;
  markdown: string;
}

export interface AppConfig {
  store_mode: "firestore" | "emulator" | "local";
  demo_auth_allowed: boolean;
  avatars: AvatarChoice[];
  firebase: {
    apiKey: string;
    authDomain: string;
    projectId: string;
    appId: string;
  } | null;
}

export interface OverviewData {
  store_mode: string;
  stats: {
    users: number;
    posts: number;
    notes: number;
    projects: number;
    total_encrypted: number;
  };
  latest: {
    post: ContentSummary | null;
    note: ContentSummary | null;
    project: ContentSummary | null;
  };
}

export interface ConstellationNode {
  id: string;
  kind: "user" | ContentPlural;
  label: string;
  slug?: string;
  author?: string;
  avatar_url?: string;
  visibility?: "public" | "private";
  revisions?: number;
}

export interface ConstellationLink {
  source: string;
  target: string;
  tag?: string;
}

export interface ApiKeyMeta {
  id: string;
  label: string;
  prefix: string;
  created_at: string;
}

export interface AdminUserSummary extends UserProfile {
  counts: {
    posts: number;
    notes: number;
    projects: number;
  };
}
