import { useCallback, useEffect, useState } from "react";
import { LogOut, Menu, Moon, Palette, Sparkles, Sun, BookOpen, X } from "lucide-react";
import { AmbientCanvas } from "./components/AmbientCanvas";
import { AuthModal } from "./components/AuthModal";
import { CommandPalette } from "./components/CommandPalette";
import { ConstellationView } from "./components/ConstellationView";
import { EditorModal } from "./components/EditorModal";
import { FloatingDock } from "./components/FloatingDock";
import { api, setStoredToken } from "./lib/api";
import { useText } from "./lib/i18n";
import { soundEngine } from "./lib/soundEngine";
import type {
  AppConfig,
  ContentDetail,
  ContentPlural,
  GravityMode,
  Language,
  OverviewData,
  SoundMode,
  Theme,
  UserProfile,
} from "./lib/types";
import { AboutPage } from "./pages/AboutPage";
import { ApiGuidePage } from "./pages/ApiGuidePage";
import { DetailPage } from "./pages/DetailPage";
import { HomePage } from "./pages/HomePage";
import { ListPage } from "./pages/ListPage";
import { ProfilePage } from "./pages/ProfilePage";

function getInitialTheme(): Theme {
  try {
    const saved = localStorage.getItem("r4blog_theme") as Theme | null;
    if (saved && ["white", "reading", "colorful", "midnight"].includes(saved)) return saved;
  } catch {
    // ignore
  }
  return "white";
}

function getInitialLang(): Language {
  try {
    const saved = localStorage.getItem("r4blog_lang") as Language | null;
    if (saved === "tr" || saved === "en") return saved;
  } catch {
    // ignore
  }
  return "tr";
}

export function App() {
  const [path, setPath] = useState(() => window.location.pathname || "/");
  const [theme, setTheme] = useState<Theme>(getInitialTheme);
  const [lang, setLang] = useState<Language>(getInitialLang);
  const [gravity, setGravity] = useState<GravityMode>("normal");
  const [sound, setSound] = useState<SoundMode>("off");
  const [menuOpen, setMenuOpen] = useState(false);

  const [config, setConfig] = useState<AppConfig | null>(null);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [overview, setOverview] = useState<OverviewData | null>(null);

  const [authOpen, setAuthOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editorPlural, setEditorPlural] = useState<ContentPlural>("posts");
  const [editingDetail, setEditingDetail] = useState<ContentDetail | null>(null);
  const [burstKey, setBurstKey] = useState(0);
  const [toast, setToast] = useState<string | null>(null);
  const [onboardingName, setOnboardingName] = useState("");
  const [onboardingError, setOnboardingError] = useState<string | null>(null);

  const t = useText(lang);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 2800);
  }, []);

  const triggerBurst = useCallback(() => {
    setBurstKey((k) => k + 1);
  }, []);

  const navigate = useCallback((nextPath: string) => {
    if (nextPath !== window.location.pathname) {
      window.history.pushState({}, "", nextPath);
    }
    setPath(nextPath);
    setMenuOpen(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  const refreshOverview = useCallback(async () => {
    try {
      const data = await api.getOverview();
      setOverview(data);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    document.documentElement.setAttribute("data-gravity", gravity);
    document.documentElement.setAttribute("lang", lang);
    try {
      localStorage.setItem("r4blog_theme", theme);
      localStorage.setItem("r4blog_lang", lang);
    } catch {
      // ignore
    }
  }, [theme, lang, gravity]);

  useEffect(() => {
    const onPop = () => setPath(window.location.pathname || "/");
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCommandOpen((v) => !v);
      }
      if (e.key === "Escape") {
        setCommandOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    api.getConfig().then(setConfig).catch(() => {});
    api.getMe().then((r) => setUser(r.user)).catch(() => {});
    refreshOverview();
  }, [refreshOverview]);

  const cycleGravity = () => {
    setGravity((g) => (g === "normal" ? "zero" : g === "zero" ? "anti" : "normal"));
    soundEngine.playChime();
  };

  const cycleSound = () => {
    setSound((cur) => {
      const next: SoundMode = cur === "off" ? "hearth" : cur === "hearth" ? "rain" : "off";
      soundEngine.setMode(next);
      return next;
    });
  };

  const handleOpenWrite = (plural: ContentPlural = "posts") => {
    if (!user) {
      setAuthOpen(true);
      return;
    }
    setEditingDetail(null);
    setEditorPlural(plural);
    setEditorOpen(true);
  };

  const handleLogout = async () => {
    try {
      await api.revokeToken();
    } catch {
      // ignore
    }
    setStoredToken(null);
    setUser(null);
    refreshOverview();
  };

  const handleHomeReact = async (plural: ContentPlural, slug: string, emoji: string) => {
    try {
      const res = await api.react(plural, slug, emoji);
      const hit = res.reactions.find((r) => r.emoji === emoji);
      if (hit?.reacted) triggerBurst();
      refreshOverview();
    } catch {
      // ignore
    }
  };

  // Route matching
  const segments = path.split("/").filter(Boolean);
  let mainContent = (
    <HomePage
      lang={lang}
      overview={overview}
      onNavigate={navigate}
      onOpenWrite={handleOpenWrite}
      onReact={handleHomeReact}
    />
  );

  if (segments.length === 1 && (segments[0] === "posts" || segments[0] === "notes" || segments[0] === "projects")) {
    mainContent = (
      <ListPage
        plural={segments[0]}
        lang={lang}
        user={user}
        onNavigate={navigate}
        onOpenWrite={handleOpenWrite}
        onRequireAuth={() => setAuthOpen(true)}
      />
    );
  } else if (
    segments.length === 2 &&
    (segments[0] === "posts" || segments[0] === "notes" || segments[0] === "projects")
  ) {
    mainContent = (
      <DetailPage
        plural={segments[0]}
        slug={decodeURIComponent(segments[1])}
        lang={lang}
        onNavigate={navigate}
        onEdit={(detail) => {
          setEditingDetail(detail);
          setEditorPlural(segments[0] as ContentPlural);
          setEditorOpen(true);
        }}
        onDeleted={() => {
          showToast(t.deletedToast);
          refreshOverview();
        }}
        onBurst={triggerBurst}
      />
    );
  } else if (segments.length === 1 && segments[0] === "constellation") {
    mainContent = (
      <ConstellationView
        username={user?.username}
        lang={lang}
        theme={theme}
        gravity={gravity}
        onNavigate={navigate}
      />
    );
  } else if (segments.length === 3 && segments[0] === "users" && segments[2] === "constellation") {
    mainContent = (
      <ConstellationView
        username={decodeURIComponent(segments[1])}
        lang={lang}
        theme={theme}
        gravity={gravity}
        onNavigate={navigate}
      />
    );
  } else if (segments.length === 2 && segments[0] === "users") {
    mainContent = (
      <ProfilePage
        username={decodeURIComponent(segments[1])}
        currentUser={user}
        avatars={config?.avatars || []}
        lang={lang}
        onNavigate={navigate}
        onUserUpdated={(updated) => {
          setUser(updated);
          refreshOverview();
        }}
      />
    );
  } else if (segments.length === 1 && segments[0] === "about") {
    mainContent = <AboutPage lang={lang} />;
  } else if (segments.length === 1 && segments[0] === "api-guide") {
    mainContent = (
      <ApiGuidePage
        lang={lang}
        user={user}
        onRequireAuth={() => setAuthOpen(true)}
      />
    );
  }

  const themeIndex =
    theme === "white" ? 0 : theme === "reading" ? 1 : theme === "colorful" ? 2 : 3;

  return (
    <div className="app-root">
      <div
        className="bg-slider"
        style={{ transform: `translateX(-${themeIndex * 100}vw)` }}
        aria-hidden="true"
      >
        <div className="theme-panel theme-white" />
        <div className="theme-panel theme-reading" />
        <div className="theme-panel theme-colorful" />
        <div className="theme-panel theme-midnight" />
      </div>

      <AmbientCanvas theme={theme} gravity={gravity} burstKey={burstKey} />

      <header className="site-header">
        <div className="header-inner">
          <button
            type="button"
            className="brand-mark"
            onClick={() => navigate("/")}
          >
            r4blog
          </button>

          <nav className={`header-nav ${menuOpen ? "is-open" : ""}`} aria-label="Main">
            <button type="button" className={path === "/" ? "is-active" : ""} onClick={() => navigate("/")}>
              {t.home}
            </button>
            <button type="button" className={segments[0] === "posts" ? "is-active" : ""} onClick={() => navigate("/posts")}>
              {t.posts}
            </button>
            <button type="button" className={segments[0] === "notes" ? "is-active" : ""} onClick={() => navigate("/notes")}>
              {t.notes}
            </button>
            <button type="button" className={segments[0] === "projects" ? "is-active" : ""} onClick={() => navigate("/projects")}>
              {t.projects}
            </button>
            <button type="button" className={segments[0] === "about" ? "is-active" : ""} onClick={() => navigate("/about")}>
              {t.about}
            </button>
            <button type="button" className={segments[0] === "api-guide" ? "is-active" : ""} onClick={() => navigate("/api-guide")}>
              {t.apiGuide}
            </button>
          </nav>

          <div className="header-controls">
            <div className="theme-pills" role="group" aria-label="Theme">
              <button type="button" className={theme === "white" ? "is-active" : ""} onClick={() => setTheme("white")} title={t.themes.white}>
                <Sun size={14} />
              </button>
              <button type="button" className={theme === "reading" ? "is-active" : ""} onClick={() => setTheme("reading")} title={t.themes.reading}>
                <BookOpen size={14} />
              </button>
              <button type="button" className={theme === "colorful" ? "is-active" : ""} onClick={() => setTheme("colorful")} title={t.themes.colorful}>
                <Palette size={14} />
              </button>
              <button type="button" className={theme === "midnight" ? "is-active" : ""} onClick={() => setTheme("midnight")} title={t.themes.midnight}>
                <Moon size={14} />
              </button>
            </div>

            <button
              type="button"
              className="lang-toggle"
              onClick={() => setLang((l) => (l === "tr" ? "en" : "tr"))}
            >
              {lang === "tr" ? "TR" : "EN"}
            </button>

            {user ? (
              <div className="user-pill-group">
                <button
                  type="button"
                  className="user-avatar-btn"
                  onClick={() => navigate(`/users/${user.username}`)}
                  title={user.username}
                >
                  <img src={user.avatar_url} alt={user.username} />
                  <span className="hide-mobile">{user.username}</span>
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={handleLogout}
                  title={t.signOut}
                  aria-label={t.signOut}
                >
                  <LogOut size={16} />
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="btn-signin"
                onClick={() => setAuthOpen(true)}
              >
                <Sparkles size={14} />
                <span>{t.signIn}</span>
              </button>
            )}

            <button
              type="button"
              className="mobile-menu-btn icon-btn"
              onClick={() => setMenuOpen((v) => !v)}
              aria-label="Menu"
            >
              {menuOpen ? <X size={20} /> : <Menu size={20} />}
            </button>
          </div>
        </div>
      </header>

      <FloatingDock
        lang={lang}
        gravity={gravity}
        onCycleGravity={cycleGravity}
        sound={sound}
        onCycleSound={cycleSound}
        onOpenCommand={() => setCommandOpen(true)}
        onOpenWrite={() => handleOpenWrite("posts")}
        onOpenConstellation={() => {
          const target = user ? `/users/${encodeURIComponent(user.username)}/constellation` : "/constellation";
          navigate(path === target ? "/" : target);
        }}
        isConstellation={path === "/constellation" || segments[2] === "constellation"}
      />

      <main className="page-shell">{mainContent}</main>

      <footer className="site-footer">
        <span>
          {lang === "tr"
            ? "r4blog · Fikirler · Notlar · Projeler"
            : "r4blog · Ideas · Notes · Projects"}
        </span>
      </footer>

      <CommandPalette
        open={commandOpen}
        onClose={() => setCommandOpen(false)}
        lang={lang}
        onToggleLang={() => setLang((l) => (l === "tr" ? "en" : "tr"))}
        onSelectTheme={setTheme}
        onNavigate={navigate}
        onOpenWrite={handleOpenWrite}
      />

      <AuthModal
        open={authOpen}
        onClose={() => setAuthOpen(false)}
        lang={lang}
        config={config}
        onSignedIn={(u) => {
          setUser(u);
          if (u.needs_onboarding) {
            setOnboardingName(u.display_name || "");
            setOnboardingError(null);
          }
          triggerBurst();
          refreshOverview();
        }}
      />

      {user?.needs_onboarding && (
        <div className="modal-backdrop">
          <form
            className="auth-modal"
            onSubmit={async (e) => {
              e.preventDefault();
              setOnboardingError(null);
              try {
                const res = await api.completeOnboarding(onboardingName);
                setUser(res.user);
                showToast(t.avatarSaved);
              } catch (err: any) {
                setOnboardingError(err.message || "Could not save name.");
              }
            }}
          >
            <h2>{lang === "tr" ? "Görünen Adını Seç" : "Choose Your Display Name"}</h2>
            <p className="muted-text">
              {lang === "tr"
                ? "Bu isim yalnızca ilk kayıtta bir kez belirlenir ve daha sonra değiştirilemez."
                : "This name is set once on signup and cannot be changed later."}
            </p>
            <input
              type="text"
              value={onboardingName}
              onChange={(e) => setOnboardingName(e.target.value)}
              placeholder={lang === "tr" ? "Örn. Enes" : "e.g. Enes"}
              minLength={2}
              maxLength={40}
              required
              autoFocus
            />
            {onboardingError && <div className="inline-error">{onboardingError}</div>}
            <button type="submit" className="btn-primary full-width" style={{ marginTop: 14 }}>
              {lang === "tr" ? "Kaydet ve Devam Et" : "Save & Continue"}
            </button>
          </form>
        </div>
      )}

      <EditorModal
        key={editorOpen ? `${editingDetail?.id || "new"}-${editorPlural}` : "closed"}
        open={editorOpen}
        onClose={() => {
          setEditorOpen(false);
          setEditingDetail(null);
        }}
        lang={lang}
        initialPlural={editorPlural}
        editing={editingDetail}
        onSaved={(plural, slug) => {
          triggerBurst();
          showToast(t.publishedToast);
          refreshOverview();
          navigate(`/${plural}/${slug}`);
        }}
      />

      {toast && <div className="toast-banner" role="status">{toast}</div>}
    </div>
  );
}
