import { useState } from "react";
import { initializeApp, getApps } from "firebase/app";
import { getAuth, GoogleAuthProvider, signInWithPopup } from "firebase/auth";
import { ShieldCheck, Sparkles, X } from "lucide-react";
import { api, setStoredToken } from "../lib/api";
import { useText } from "../lib/i18n";
import type { AppConfig, Language, UserProfile } from "../lib/types";

interface Props {
  open: boolean;
  onClose: () => void;
  lang: Language;
  config: AppConfig | null;
  onSignedIn: (user: UserProfile) => void;
}

export function AuthModal({ open, onClose, lang, config, onSignedIn }: Props) {
  const t = useText(lang);
  const [name, setName] = useState("Enes");
  const [selectedAvatar, setSelectedAvatar] = useState("kyojuro");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const hasLiveFirebase = Boolean(
    config?.firebase?.apiKey && config?.firebase?.projectId
  );

  const handleGoogleSignIn = async () => {
    setError(null);
    if (!hasLiveFirebase || !config?.firebase) {
      setError(
        lang === "tr"
          ? "Canlı Google OAuth için .env dosyasına VITE_FIREBASE_* anahtarları eklenmeli. Şimdilik aşağıdaki hızlı demo girişini kullanabilirsin."
          : "Add VITE_FIREBASE_* keys to enable live Google OAuth popup. You can use the instant demo sign-in below right now."
      );
      return;
    }
    setLoading(true);
    try {
      const app = getApps().length === 0 ? initializeApp(config.firebase) : getApps()[0];
      const auth = getAuth(app);
      const provider = new GoogleAuthProvider();
      const result = await signInWithPopup(auth, provider);
      const idToken = await result.user.getIdToken();
      const res = await api.loginGoogle(idToken);
      setStoredToken(res.token);
      onSignedIn(res.user);
      onClose();
    } catch (err: any) {
      setError(err.message || "Google sign-in failed.");
    } finally {
      setLoading(false);
    }
  };

  const handleDemoSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await api.loginDemo(name, selectedAvatar);
      setStoredToken(res.token);
      onSignedIn(res.user);
      onClose();
    } catch (err: any) {
      setError(err.message || "Sign-in failed.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="auth-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        <button type="button" className="modal-close icon-btn" onClick={onClose} aria-label="Close">
          <X size={20} />
        </button>

        <div className="auth-badge">
          <ShieldCheck size={16} /> AES-256-GCM · Firestore
        </div>
        <h2>{t.authModalTitle}</h2>
        <p className="muted-text">{t.authModalSub}</p>

        <button
          type="button"
          className="google-btn"
          onClick={handleGoogleSignIn}
          disabled={loading}
        >
          <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true">
            <path fill="#FFC107" d="M43.6 20.1H42V20H24v8h11.3C33.7 32.7 29.3 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.6-.4-3.9z" />
            <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
            <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
            <path fill="#1976D2" d="M43.6 20.1H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.6-.4-3.9z" />
          </svg>
          {t.googleBtn}
        </button>

        {config?.demo_auth_allowed && (
          <form className="demo-auth-box" onSubmit={handleDemoSignIn}>
            <div className="demo-heading">
              <Sparkles size={15} /> {t.demoHeading}
            </div>
            <p className="demo-note">{t.demoNote}</p>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t.demoNamePlaceholder}
              maxLength={24}
              required
            />
            <div className="avatar-picker-row">
              {(config.avatars || []).map((av) => (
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
            <button type="submit" className="btn-primary full-width" disabled={loading}>
              {loading ? "..." : t.enterDemo}
            </button>
          </form>
        )}

        {error && <div className="inline-error">{error}</div>}
      </div>
    </div>
  );
}
