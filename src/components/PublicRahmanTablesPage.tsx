import { useState } from "react";
import { useAuth } from "@clerk/react";
import { Link, useLocation } from "wouter";

type Language = "en" | "ar";

interface PublicRahmanTablesPageProps {
  language: Language;
  setLanguage: (language: Language) => void;
}

const copy = {
  en: {
    brandAlt: "Sufra سُفرة — Iftar Horizon",
    langLabel: "العربية",
    langAria: "Switch language to Arabic",
    signIn: "Sign in",
    overview: "Overview",
    eyebrow: "Open to everyone · No sign-in required to browse",
    title: "Public Rahman tables",
    subtitle: "Walk-in community iftar tables with public pins and serving windows. Sign in and complete your profile to apply for a volunteer shift.",
    badge: "Rahman table",
    tableTitle: "Al-Noor Mosque Table",
    area: "Abbas El-Akkad, Nasr City · Exact pin",
    time: "6:05 PM · Walk-in open",
    shifts: "2 setup shifts left",
    published: "1 table",
    volunteerCta: "Apply to volunteer",
    browseSeatsCta: "Sign in to browse seat & meal offers",
    goOverviewCta: "Open full Sufra overview",
    mapCaption: "Exact public pin · Abbas El-Akkad, Nasr City",
    listLabel: "List",
    mapLabel: "Map",
  },
  ar: {
    brandAlt: "سُفرة Sufra — أفق الإفطار",
    langLabel: "English",
    langAria: "Switch language to English",
    signIn: "تسجيل الدخول",
    overview: "النظرة العامة",
    eyebrow: "متاح للجميع · التصفح بدون تسجيل دخول",
    title: "موائد الرحمن العامة",
    subtitle: "موائد إفطار مفتوحة للجميع بمواقع دقيقة ومواعيد التقديم. سجّل الدخول وأكمل ملفك للتقدّم لوردية تطوع.",
    badge: "مائدة رحمن",
    tableTitle: "مائدة مسجد النور",
    area: "عباس العقاد، مدينة نصر · موقع دقيق",
    time: "٦:٠٥ مساءً · الدخول متاح للجميع",
    shifts: "متبقي ورديتان للتجهيز",
    published: "١ مائدة",
    volunteerCta: "تقدّم للتطوع",
    browseSeatsCta: "سجّل الدخول لتصفح مقاعد الإفطار والوجبات",
    goOverviewCta: "افتح نظرة عامة على سُفرة",
    mapCaption: "دبوس عام دقيق · عباس العقاد، مدينة نصر",
    listLabel: "قائمة",
    mapLabel: "خريطة",
  },
} as const;

export function PublicRahmanTablesPage({ language, setLanguage }: PublicRahmanTablesPageProps) {
  const t = copy[language];
  const { isSignedIn } = useAuth();
  const [, navigate] = useLocation();
  const [mode, setMode] = useState<"list" | "map">("list");

  const handleVolunteerClick = () => {
    if (!isSignedIn) {
      navigate(`/sign-in?returnTo=${encodeURIComponent("/overview")}`);
    } else {
      navigate("/overview");
    }
  };

  return (
    <div className="juice-state-page" data-testid="public-rahman-tables">
      <header className="site-header">
        <Link href="/" className="brand-link" aria-label={t.brandAlt}>
          <img src="/sufra-logo.svg" alt={t.brandAlt} />
        </Link>
        <div className="header-actions">
          <button
            className="juice-lang-toggle"
            type="button"
            onClick={() => setLanguage(language === "en" ? "ar" : "en")}
            aria-label={t.langAria}
          >
            <span>{t.langLabel}</span>
          </button>
          {isSignedIn ? (
            <Link href="/overview" className="quiet-link">{t.overview}</Link>
          ) : (
            <Link href="/sign-in?returnTo=%2Frahman-tables" className="quiet-link">{t.signIn}</Link>
          )}
        </div>
      </header>

      <main className="juice-public-main">
        <div className="juice-page-header">
          <div>
            <span className="eyebrow">{t.eyebrow}</span>
            <h1 className="juice-page-title">{t.title}</h1>
            <p className="juice-public-subtitle">{t.subtitle}</p>
          </div>
          <div className="juice-view-toggle" role="group" aria-label="View mode">
            <button
              type="button"
              className={`juice-view-btn${mode === "list" ? " active" : ""}`}
              onClick={() => setMode("list")}
            >
              {t.listLabel}
            </button>
            <button
              type="button"
              className={`juice-view-btn${mode === "map" ? " active" : ""}`}
              onClick={() => setMode("map")}
            >
              {t.mapLabel}
            </button>
          </div>
        </div>

        {mode === "list" ? (
          <div className="juice-offers-grid">
            <article className="juice-offer-card">
              <div className="juice-offer-media">
                <img
                  src="https://tryjuice.ai/api/photos/6399b3e0-10b5-4a61-a94b-927629ac1b99/2.jpg"
                  alt={t.tableTitle}
                />
                <span className="juice-type-badge juice-type-rahman">{t.badge}</span>
              </div>
              <div className="juice-offer-body">
                <h2 className="juice-offer-title">{t.tableTitle}</h2>
                <div className="juice-offer-meta">
                  <div className="juice-meta-line">{t.area}</div>
                  <div className="juice-meta-line">{t.time}</div>
                </div>
                <div className="juice-capacity-strip">
                  <strong>{t.shifts}</strong>
                  <span>{t.published}</span>
                </div>
                <button type="button" className="juice-btn-primary" onClick={handleVolunteerClick}>
                  {t.volunteerCta}
                </button>
              </div>
            </article>
          </div>
        ) : (
          <div className="juice-map-container">
            <div className="juice-map-grid" />
            <div className="juice-map-road" style={{ top: "36%", left: 0, right: 0, height: 10 }} />
            <div className="juice-map-road" style={{ left: "58%", top: 0, bottom: 0, width: 10 }} />
            <button
              type="button"
              className="juice-map-pin"
              style={{ top: "48%", left: "58%", background: "#204c44", color: "#ffffff" }}
              onClick={handleVolunteerClick}
            >
              {t.tableTitle}
            </button>
            <div className="juice-map-legend">{t.mapCaption}</div>
          </div>
        )}

        <div className="juice-public-footer-cta">
          <Link href={isSignedIn ? "/overview" : "/sign-in?returnTo=%2Foverview"} className="juice-btn-secondary">
            {isSignedIn ? t.goOverviewCta : t.browseSeatsCta}
          </Link>
        </div>
      </main>
    </div>
  );
}
