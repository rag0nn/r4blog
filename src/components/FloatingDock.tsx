import { CloudRain, Flame, Orbit, PenSquare, Search, VolumeX } from "lucide-react";
import { useText } from "../lib/i18n";
import type { GravityMode, Language, SoundMode } from "../lib/types";

interface Props {
  lang: Language;
  gravity: GravityMode;
  onCycleGravity: () => void;
  sound: SoundMode;
  onCycleSound: () => void;
  onOpenCommand: () => void;
  onOpenWrite: () => void;
  onOpenConstellation: () => void;
  isConstellation: boolean;
}

export function FloatingDock({
  lang,
  gravity,
  onCycleGravity,
  sound,
  onCycleSound,
  onOpenCommand,
  onOpenWrite,
  onOpenConstellation,
  isConstellation,
}: Props) {
  const t = useText(lang);

  const gravityText =
    gravity === "normal"
      ? t.gravityNormal
      : gravity === "zero"
      ? t.gravityZero
      : t.gravityAnti;

  const soundLabel =
    sound === "off" ? t.soundOff : sound === "hearth" ? t.soundHearth : t.soundRain;

  const SoundIcon = sound === "off" ? VolumeX : sound === "hearth" ? Flame : CloudRain;

  return (
    <div className="floating-dock-wrap" aria-label="Interactive Controls">
      <div className="floating-dock">
        <button
          type="button"
          className={`dock-btn ${gravity !== "normal" ? "is-active" : ""}`}
          onClick={onCycleGravity}
          title={`${t.gravityLabel}: ${gravityText}`}
        >
          <span className="dock-emoji" aria-hidden="true">
            🪐
          </span>
          <span className="dock-label">{gravityText}</span>
        </button>

        <button
          type="button"
          className={`dock-btn ${sound !== "off" ? "is-active" : ""}`}
          onClick={onCycleSound}
          title={soundLabel}
        >
          <SoundIcon size={16} />
          <span className="dock-label">{soundLabel}</span>
        </button>

        <button
          type="button"
          className={`dock-btn ${isConstellation ? "is-active" : ""}`}
          onClick={onOpenConstellation}
          title={t.constellation}
        >
          <Orbit size={16} />
          <span className="dock-label">{t.constellation}</span>
        </button>

        <button
          type="button"
          className="dock-btn"
          onClick={onOpenCommand}
          title="⌘K"
        >
          <Search size={16} />
          <span className="dock-label">⌘K</span>
        </button>

        <button
          type="button"
          className="dock-btn dock-btn-primary"
          onClick={onOpenWrite}
          title={t.write}
        >
          <PenSquare size={16} />
          <span className="dock-label">{t.write}</span>
        </button>
      </div>
    </div>
  );
}
