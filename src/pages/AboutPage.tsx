import { ExternalLink, Mail } from "lucide-react";
import { useText } from "../lib/i18n";
import type { Language } from "../lib/types";

const SKILLS = [
  { name: "Python", level: 5 },
  { name: "OpenCV", level: 4 },
  { name: "C++", level: 4 },
  { name: "C#", level: 4 },
  { name: "Flutter", level: 4 },
  { name: "Photoshop, Canva & Figma", level: 5 },
  { name: "NumPy / Pandas / Matplotlib", level: 3 },
  { name: "TensorFlow & PyTorch", level: 3 },
  { name: "FastAPI & Django", level: 4 },
  { name: "ROS2, RTABMAP & ORB-SLAM3", level: 3 },
  { name: "Cloud Run & Firestore", level: 4 },
];

export function AboutPage({ lang }: { lang: Language }) {
  const t = useText(lang);
  const tags =
    lang === "tr"
      ? ["kişisel yıldız ağı", "şifreli içerik", "sosyal paylaşım", "fikirler"]
      : ["personal constellation", "encrypted content", "social sharing", "ideas"];

  return (
    <section className="about-page">
      <div className="page-heading">
        <span className="heading-bar" />
        <h1>{t.aboutTitle}</h1>
      </div>

      <div className="about-grid-modern">
        <div className="signature-card about-card-modern about-float-card about-float-0">
          <div className="card-kicker">R4BLOG</div>
          <h2>Encrypted, Fast & Playful</h2>
          <p>{t.aboutText}</p>
          <div className="feature-tags">
            {tags.map((tag) => (
              <span key={tag}>{tag}</span>
            ))}
          </div>
        </div>

        <div className="signature-card about-card-modern about-float-card about-float-1">
          <img
            className="about-avatar-img"
            src="/avatars/kyojuro.jpg"
            alt="Rag0nn avatar"
          />
          <h2>Rag0nn</h2>
          <p>
            An usual ai engineer, Interested in machine learning &amp; computer vision &amp; useful software
          </p>
          <div className="about-links-row">
            <a href="https://github.com/rag0nn" target="_blank" rel="noopener noreferrer">
              GitHub <ExternalLink size={14} />
            </a>
            <a href="mailto:tarhannes_8@outlook.com">
              Mail <Mail size={14} />
            </a>
          </div>
        </div>

        <div className="signature-card about-card-modern about-float-card about-float-2">
          <div className="card-kicker">{t.skillsTitle}</div>
          <div className="skills-modern">
            {SKILLS.map((skill) => (
              <div key={skill.name} className="skill-bar-row">
                <div className="skill-bar-head">
                  <span>{skill.name}</span>
                  <span>{skill.level}/5</span>
                </div>
                <div className="skill-track">
                  <div
                    className="skill-fill"
                    style={{ width: `${skill.level * 20}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
