import { useEffect, useState } from "react";
import { Lottie } from "lottie-react";
import sunAnimation from "../assets/sun-appears-then-sets.json";

const INTRO_SESSION_KEY = "sufra.introPlayed";

function shouldPlayIntro(): boolean {
  if (typeof window === "undefined") return false;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
  try {
    return window.sessionStorage.getItem(INTRO_SESSION_KEY) !== "1";
  } catch {
    return true;
  }
}

export function StartupIntro({ language }: { language: "en" | "ar" }) {
  const [visible, setVisible] = useState<boolean>(shouldPlayIntro);
  const [docking, setDocking] = useState(false);

  useEffect(() => {
    if (!visible) return;
    try {
      window.sessionStorage.setItem(INTRO_SESSION_KEY, "1");
    } catch {
      // Ignore storage access errors in restricted browsing modes.
    }

    // Sun Appears, Then Sets is 114 frames at 30 fps (3.8s).
    const dockTimer = window.setTimeout(() => setDocking(true), 3500);
    const doneTimer = window.setTimeout(() => setVisible(false), 4250);
    return () => {
      window.clearTimeout(dockTimer);
      window.clearTimeout(doneTimer);
    };
  }, [visible]);

  if (!visible) return null;

  return (
    <div
      className={`intro-screen${docking ? " is-docking" : ""}`}
      data-testid="startup-intro"
      aria-hidden="true"
    >
      <div className="intro-stage">
        <Lottie src={sunAnimation} autoplay loop={false} />
      </div>
      <div className="intro-caption">
        {language === "ar" ? "سُفرة · إفطار يجمعنا" : "Sufra · Share the iftar"}
      </div>
    </div>
  );
}
