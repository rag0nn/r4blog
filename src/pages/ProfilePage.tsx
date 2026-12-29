import { useEffect, useState } from "react";
import { Check, Copy, DatabaseBackup, Download, KeyRound, Lock, Orbit, Trash2 } from "lucide-react";
import { api } from "../lib/api";
import { useText } from "../lib/i18n";
import type {
  AdminUserSummary,
  ApiKeyMeta,
  AvatarChoice,
  ContentPlural,
  ContentSummary,
  Language,
  UserProfile,
} from "../lib/types";

interface Props {
  username: string;
  currentUser: UserProfile | null;
  avatars: AvatarChoice[];
  lang: Language;
  onNavigate: (path: string) => void;
  onUserUpdated: (user: UserProfile) => void;
}

export function ProfilePage({
  username,
  currentUser,
  avatars,
  lang,
  onNavigate,
  onUserUpdated,
}: Props) {
  const t = useText(lang);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [groups, setGroups] = useState<{
    posts: ContentSummary[];
    notes: ContentSummary[];
    projects: ContentSummary[];
  }>({ posts: [], notes: [], projects: [] });
  const [selectedAvatar, setSelectedAvatar] = useState("default");
  const [bio, setBio] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [saved, setSaved] = useState(false);

  // API keys state (owner only)
  const [apiKeys, setApiKeys] = useState<ApiKeyMeta[]>([]);
  const [keyLabel, setKeyLabel] = useState("");
  const [newRawToken, setNewRawToken] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState(false);

  // Admin backup state (is_staff only)
  const [adminUsers, setAdminUsers] = useState<AdminUserSummary[]>([]);
  const [exportTargetUser, setExportTargetUser] = useState("");
  const [exportMsg, setExportMsg] = useState<string | null>(null);

  const isMe = Boolean(currentUser && currentUser.username.toLowerCase() === username.toLowerCase());
  const isAdminOwner = Boolean(isMe && currentUser?.is_staff);

  useEffect(() => {
    api
      .getUserProfile(username)
      .then((res) => {
        setProfile(res.user);
        setGroups({ posts: res.posts, notes: res.notes, projects: res.projects });
        setSelectedAvatar(res.user.avatar);
        setBio(res.user.bio || "");
        setDisplayName(res.user.display_name || res.user.username);
      })
      .catch(() => setProfile(null));
  }, [username]);

  useEffect(() => {
    if (!isMe) return;
    api
      .listApiKeys()
      .then((res) => setApiKeys(res.keys))
      .catch(() => setApiKeys([]));
  }, [isMe]);

  useEffect(() => {
    if (!isAdminOwner) return;
    api
      .listAdminUsers()
      .then((res) => {
        setAdminUsers(res.users);
        if (res.users.length > 0) setExportTargetUser(res.users[0].username);
      })
      .catch(() => setAdminUsers([]));
  }, [isAdminOwner]);

  const handleAdminExport = async (
    format: "encrypted" | "decrypted",
    targetUsername?: string
  ) => {
    setExportMsg(null);
    try {
      await api.downloadAdminExport(format, targetUsername);
      setExportMsg(
        lang === "tr" ? "Yedek dosyası indirildi." : "Backup file downloaded."
      );
      setTimeout(() => setExportMsg(null), 2600);
    } catch (err: any) {
      setExportMsg(err.message || "Export failed.");
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await api.updateProfile({
      avatar: selectedAvatar,
      bio,
    });
    setProfile(res.user);
    onUserUpdated(res.user);
    setSaved(true);
    setTimeout(() => setSaved(false), 2200);
  };

  const handleCreateKey = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await api.createApiKey(keyLabel.trim() || "Personal Key");
    setNewRawToken(res.token);
    setApiKeys((prev) => [res.key, ...prev]);
    setKeyLabel("");
    setCopiedKey(false);
  };

  const handleRevokeKey = async (id: string) => {
    await api.revokeApiKey(id);
    setApiKeys((prev) => prev.filter((k) => k.id !== id));
  };

  const copyNewToken = async () => {
    if (!newRawToken) return;
    await navigator.clipboard.writeText(newRawToken);
    setCopiedKey(true);
    setTimeout(() => setCopiedKey(false), 1800);
  };

  if (!profile) {
    return <div className="empty-state-box">User not found.</div>;
  }

  return (
    <section className="profile-page">
      <div className="profile-hero-modern">
        <img src={profile.avatar_url} alt={profile.username} className="profile-big-avatar" />
        <div>
          <span className="eyebrow-pill">@{profile.username}</span>
          <h1>{profile.display_name || profile.username}</h1>
          <p>{profile.bio || "r4blog explorer"}</p>
          <button
            type="button"
            className="btn-secondary btn-sm profile-constellation-btn"
            onClick={() =>
              onNavigate(`/users/${encodeURIComponent(profile.username)}/constellation`)
            }
          >
            <Orbit size={15} /> {t.constellation}
          </button>
        </div>
      </div>

      {isMe && (
        <div className="profile-owner-grid">
          <form className="profile-editor-card" onSubmit={handleSave}>
            <h3>{t.profile}</h3>
            <div className="avatar-picker-row">
              {avatars.map((av) => (
                <button
                  key={av.key}
                  type="button"
                  className={`avatar-chip ${selectedAvatar === av.key ? "is-selected" : ""}`}
                  onClick={() => setSelectedAvatar(av.key)}
                  title={av.label}
                >
                  <img src={av.path} alt={av.label} />
                </button>
              ))}
            </div>
            <div className="form-grid-2">
              <input
                type="text"
                value={displayName}
                disabled
                title={
                  lang === "tr"
                    ? "İsim yalnızca ilk kayıtta belirlenir ve değiştirilemez."
                    : "Display name is set once on signup and cannot be changed."
                }
                placeholder="Display name"
              />
              <input
                type="text"
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="Bio"
              />
            </div>
            <button type="submit" className="btn-primary">
              {saved ? (
                <>
                  <Check size={16} /> {t.avatarSaved}
                </>
              ) : (
                t.update
              )}
            </button>
          </form>

          <div className="profile-editor-card api-keys-card">
            <h3>
              <KeyRound size={18} />{" "}
              {lang === "tr" ? "API Anahtarları" : "API Keys"}
            </h3>
            <p className="muted-text api-keys-hint">
              {lang === "tr"
                ? "Google ile giriş yaptıktan sonra şifreye ihtiyaç duymadan API istekleri için anahtar oluştur."
                : "Generate Bearer tokens for API calls without needing a password."}
            </p>
            <form className="api-key-create-row" onSubmit={handleCreateKey}>
              <input
                type="text"
                value={keyLabel}
                onChange={(e) => setKeyLabel(e.target.value)}
                placeholder={lang === "tr" ? "Anahtar adı (ör. CLI)" : "Key label (e.g. CLI)"}
                maxLength={48}
              />
              <button type="submit" className="btn-primary btn-sm">
                {lang === "tr" ? "Oluştur" : "Create"}
              </button>
            </form>

            {newRawToken && (
              <div className="api-key-reveal">
                <code>{newRawToken}</code>
                <button type="button" className="btn-xs" onClick={copyNewToken}>
                  {copiedKey ? <Check size={14} /> : <Copy size={14} />}
                  {copiedKey ? t.copiedToast : "Copy"}
                </button>
                <small>
                  {lang === "tr"
                    ? "Bu anahtar yalnızca bir kez gösterilir — şimdi kopyala."
                    : "Shown only once — copy it now."}
                </small>
              </div>
            )}

            <div className="api-key-list">
              {apiKeys.length === 0 ? (
                <p className="muted-text">
                  {lang === "tr" ? "Aktif anahtar yok." : "No active API keys."}
                </p>
              ) : (
                apiKeys.map((k) => (
                  <div key={k.id} className="api-key-item">
                    <div>
                      <strong>{k.label}</strong>
                      <span>
                        <code>{k.prefix}</code> ·{" "}
                        {new Date(k.created_at).toLocaleDateString(
                          lang === "tr" ? "tr-TR" : "en-US"
                        )}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => handleRevokeKey(k.id)}
                      title={lang === "tr" ? "İptal Et" : "Revoke"}
                      aria-label="Revoke"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {isAdminOwner && (
        <div className="profile-editor-card admin-backup-card">
          <h3>
            <DatabaseBackup size={18} />{" "}
            {lang === "tr" ? "Yönetici Yedekleme (Sadece Admin)" : "Admin Backup & Export"}
          </h3>
          <p className="muted-text api-keys-hint">
            {lang === "tr"
              ? "Tüm veritabanını veya seçili bir üyenin tüm içeriklerini (özel + arşiv + revizyonlar) tek tıkla indir. API anahtarları yedeklere dahil edilmez."
              : "Download the entire database or a specific member's entries (private + archived + revisions). API keys are excluded."}
          </p>

          <div className="backup-grid">
            <div className="backup-box">
              <strong>{lang === "tr" ? "Tüm Veritabanı" : "Full Database"}</strong>
              <div className="backup-btn-row">
                <button
                  type="button"
                  className="btn-primary btn-sm"
                  onClick={() => handleAdminExport("encrypted")}
                >
                  <Download size={14} /> {lang === "tr" ? "Şifreli .json" : "Encrypted .json"}
                </button>
                <button
                  type="button"
                  className="btn-secondary btn-sm"
                  onClick={() => handleAdminExport("decrypted")}
                >
                  <Download size={14} /> {lang === "tr" ? "Çözülmüş .json" : "Decrypted .json"}
                </button>
              </div>
            </div>

            <div className="backup-box">
              <strong>{lang === "tr" ? "Belirli Üye İçeriği" : "Single Member"}</strong>
              <select
                value={exportTargetUser}
                onChange={(e) => setExportTargetUser(e.target.value)}
                aria-label="Select member"
              >
                {adminUsers.map((u) => (
                  <option key={u.uid} value={u.username}>
                    @{u.username} ({u.counts.posts + u.counts.notes + u.counts.projects})
                  </option>
                ))}
              </select>
              <div className="backup-btn-row">
                <button
                  type="button"
                  className="btn-primary btn-sm"
                  onClick={() => handleAdminExport("encrypted", exportTargetUser)}
                  disabled={!exportTargetUser}
                >
                  <Download size={14} /> {lang === "tr" ? "Şifreli" : "Encrypted"}
                </button>
                <button
                  type="button"
                  className="btn-secondary btn-sm"
                  onClick={() => handleAdminExport("decrypted", exportTargetUser)}
                  disabled={!exportTargetUser}
                >
                  <Download size={14} /> {lang === "tr" ? "Çözülmüş" : "Decrypted"}
                </button>
              </div>
            </div>
          </div>

          {exportMsg && <small className="backup-msg">{exportMsg}</small>}
        </div>
      )}

      <div className="profile-groups-modern">
        {(["posts", "notes", "projects"] as ContentPlural[]).map((plural) => (
          <div key={plural} className="profile-group-card">
            <h3>
              {plural === "posts" ? t.posts : plural === "notes" ? t.notes : t.projects}
              <span>{groups[plural].length}</span>
            </h3>
            {groups[plural].length === 0 ? (
              <p className="muted-text">—</p>
            ) : (
              groups[plural].map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="profile-entry-link"
                  onClick={() => onNavigate(`/${plural}/${item.slug}`)}
                >
                  <span>{item.title}</span>
                  {item.visibility === "private" && <Lock size={13} />}
                </button>
              ))
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
