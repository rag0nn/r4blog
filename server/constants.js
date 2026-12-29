export const AVATARS = [
  { key: "default", label: "Axel Admin", path: "/avatars/axel_admin.png" },
  { key: "axel", label: "Axel", path: "/avatars/axel.jpg" },
  { key: "eleina", label: "Eleina", path: "/avatars/eleina.jpg" },
  { key: "kyojuro", label: "Kyojuro", path: "/avatars/kyojuro.jpg" },
  { key: "kyoya", label: "Kyoya", path: "/avatars/kyoya.jpg" },
  { key: "levi", label: "Levi", path: "/avatars/levi.jpg" },
  { key: "mikasa", label: "Mikasa", path: "/avatars/mikasa.jpg" },
  { key: "rui", label: "Rui", path: "/avatars/rui.jpg" },
  { key: "ryuga", label: "Ryuga", path: "/avatars/ryuga.jpg" },
  { key: "sanemi", label: "Sanemi", path: "/avatars/sanemi.jpg" },
];

export const AVATAR_MAP = Object.fromEntries(AVATARS.map((a) => [a.key, a.path]));

export const CONTENT_TYPES = {
  posts: {
    singular: "post",
    plural: "posts",
    collection: "posts",
    labelEn: "Post",
    labelTr: "Yazı",
    pluralEn: "Posts",
    pluralTr: "Yazılar",
  },
  notes: {
    singular: "note",
    plural: "notes",
    collection: "notes",
    labelEn: "Note",
    labelTr: "Not",
    pluralEn: "Notes",
    pluralTr: "Notlar",
  },
  projects: {
    singular: "project",
    plural: "projects",
    collection: "projects",
    labelEn: "Project",
    labelTr: "Proje",
    pluralEn: "Projects",
    pluralTr: "Projeler",
  },
};

export const REACTION_EMOJIS = ["❤️", "🔥"];

export const GENESIS_HASH = "0".repeat(64);
export const MAX_MARKDOWN_BYTES = 2 * 1024 * 1024; // 2 MB
