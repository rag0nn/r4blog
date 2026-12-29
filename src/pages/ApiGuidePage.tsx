import { useState } from "react";
import { Check, Copy, Lock } from "lucide-react";
import { useText } from "../lib/i18n";
import type { Language, UserProfile } from "../lib/types";

interface Props {
  lang: Language;
  user: UserProfile | null;
  onRequireAuth: () => void;
}

export function ApiGuidePage({ lang, user, onRequireAuth }: Props) {
  const t = useText(lang);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  if (!user) {
    return (
      <section className="api-guide-page">
        <div className="page-heading">
          <span className="heading-bar" />
          <h1>{t.apiGuide}</h1>
        </div>
        <div className="empty-state-box api-gate-card">
          <Lock size={34} />
          <h2>{lang === "tr" ? "Giriş Gerekli" : "Sign-in Required"}</h2>
          <p className="muted-text">
            {lang === "tr"
              ? "API çağrıları ve rehberi görüntülemek için kayıtlı kullanıcı olarak giriş yapmalısınız."
              : "You must be signed in as a registered user to view the API guide and make API calls."}
          </p>
          <button type="button" className="btn-primary" onClick={onRequireAuth}>
            {t.signIn}
          </button>
        </div>
      </section>
    );
  }

  const snippets = [
    {
      id: "list",
      title: lang === "tr" ? "Listeleme & Sayfalama" : "List & Pagination",
      code: `curl "{base_url}/api/{type}?q={query}&limit=20&cursor={next_cursor}" \\
  -H "Authorization: Bearer {token}"`,
    },
    {
      id: "create",
      title: lang === "tr" ? "Şifreli İçerik Oluşturma" : "Create Encrypted Entry",
      code: `curl -X POST {base_url}/api/{type} \\
  -H "Authorization: Bearer {token}" \\
  -H "Content-Type: application/json" \\
  -d '{"markdown":"# Title\\n\\nBody text.","visibility":"public"}'`,
    },
    {
      id: "upload",
      title: lang === "tr" ? "UTF-8 .md Dosyası Yükleme" : "Upload UTF-8 .md File",
      code: `curl -X POST {base_url}/api/{type} \\
  -H "Authorization: Bearer {token}" \\
  -F "file=@{file}.md" -F "visibility=private"`,
    },
    {
      id: "download",
      title: lang === "tr" ? "Markdown İndirme" : "Download Raw Markdown",
      code: `curl -OJ {base_url}/api/{type}/{slug}/download`,
    },
  ];

  const copy = async (id: string, code: string) => {
    await navigator.clipboard.writeText(code);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1600);
  };

  return (
    <section className="api-guide-page">
      <div className="page-heading">
        <span className="heading-bar" />
        <h1>{t.apiGuide}</h1>
      </div>

      <div className="api-vars-card">
        <h3>{lang === "tr" ? "Değişkenler" : "Placeholders"}</h3>
        <ul>
          <li>
            <code>{"{base_url}"}</code> —{" "}
            {lang === "tr"
              ? "Uygulamanın kök adresi (ör. dağıtım URL'in)."
              : "Root URL of your deployed instance."}
          </li>
          <li>
            <code>{"{type}"}</code> —{" "}
            {lang === "tr"
              ? "İçerik türü: posts, notes veya projects."
              : "Content type: posts, notes, or projects."}
          </li>
          <li>
            <code>{"{slug}"}</code> —{" "}
            {lang === "tr"
              ? "İçeriğin H1 başlığından üretilen benzersiz URL adı."
              : "Unique URL slug generated from the entry's H1 heading."}
          </li>
          <li>
            <code>{"{token}"}</code> —{" "}
            {lang === "tr"
              ? "Profil sayfandaki 'API Anahtarları' bölümünden oluşturduğun kişisel anahtar."
              : "Personal key generated from the 'API Keys' section on your Profile page."}
          </li>
          <li>
            <code>{"{next_cursor}"}</code> —{" "}
            {lang === "tr"
              ? "Sayfalama için önceki yanıtta dönen imleç değeri (limit varsayılan 20, maks 50)."
              : "Pagination cursor returned by the previous response (limit default 20, max 50)."}
          </li>
        </ul>
      </div>

      <div className="api-table-card">
        <table>
          <thead>
            <tr>
              <th>{lang === "tr" ? "İşlem" : "Action"}</th>
              <th>{lang === "tr" ? "Yöntem & Uç Nokta" : "Method & Endpoint"}</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>{lang === "tr" ? "Listele / Ara" : "List / Search"}</td>
              <td><code>GET /api/{"{type}"}?q={"{query}"}&amp;limit=20&amp;cursor={"{next_cursor}"}</code></td>
            </tr>
            <tr>
              <td>{lang === "tr" ? "Oluştur" : "Create"}</td>
              <td><code>POST /api/{"{type}"}</code></td>
            </tr>
            <tr>
              <td>{lang === "tr" ? "Detay" : "Detail"}</td>
              <td><code>GET /api/{"{type}"}/{"{slug}"}</code></td>
            </tr>
            <tr>
              <td>{lang === "tr" ? "Güncelle" : "Update"}</td>
              <td><code>PATCH /api/{"{type}"}/{"{slug}"}</code></td>
            </tr>
            <tr>
              <td>{lang === "tr" ? "Sil (Arşivle)" : "Archive"}</td>
              <td><code>DELETE /api/{"{type}"}/{"{slug}"}</code></td>
            </tr>
            <tr>
              <td>{lang === "tr" ? "İndir" : "Download"}</td>
              <td><code>GET /api/{"{type}"}/{"{slug}"}/download</code></td>
            </tr>
            <tr>
              <td>{lang === "tr" ? "Revizyonlar" : "Revisions"}</td>
              <td><code>GET /api/{"{type}"}/{"{slug}"}/revisions</code></td>
            </tr>
            <tr>
              <td>{lang === "tr" ? "API Anahtarları" : "API Keys"}</td>
              <td><code>GET | POST /api/auth/keys · DELETE /api/auth/keys/{"{id}"}</code></td>
            </tr>
          </tbody>
        </table>
      </div>

      <div className="snippet-grid">
        {snippets.map((s) => (
          <div key={s.id} className="snippet-card">
            <div className="snippet-head">
              <strong>{s.title}</strong>
              <button
                type="button"
                className="btn-xs"
                onClick={() => copy(s.id, s.code)}
              >
                {copiedId === s.id ? <Check size={14} /> : <Copy size={14} />}
                {copiedId === s.id ? t.copiedToast : "Copy"}
              </button>
            </div>
            <pre><code>{s.code}</code></pre>
          </div>
        ))}
      </div>
    </section>
  );
}
