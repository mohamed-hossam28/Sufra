import { useCallback, useEffect, useState } from "react";
import type { AccountRole } from "../lib/account";
import {
  ApiError,
  dismissReport,
  getAdminAccounts,
  getAuditLogs,
  getReviewerReports,
  hideListingAsReviewer,
  reactivateAccountAsReviewer,
  setReviewerRole,
  stopAccountAsReviewer,
  type AdminAccountItem,
  type AuditLogItem,
  type ReviewerReportItem,
} from "../lib/api";

type Language = "en" | "ar";
type ReviewTab = "reports" | "audit" | "admin";

interface ReviewQueueViewProps {
  language: Language;
  role: AccountRole;
  onToast: (message: string) => void;
}

const copy = {
  en: {
    heading: "Reports & review queue",
    noAccessTitle: "Reviewer access required",
    noAccessDesc: "This queue is private to Sufra reviewers and admins. Report evidence and account controls are not visible to regular participants.",
    tabReports: "Reports",
    tabAudit: "Audit log",
    tabAdmin: "Reviewer access",
    filterOpen: "Open reports",
    filterAll: "All reports",
    loading: "Loading review queue…",
    retry: "Try again",
    emptyReports: "No reports in this view.",
    emptyAudit: "No audit entries recorded yet.",
    reporter: "Reporter",
    reported: "Reported account",
    reason: "Reason",
    note: "Note",
    evidence: "Preserved evidence snapshot",
    locationEvidence: "Reported location card version",
    actionReasonPlaceholder: "Required reason for audit log…",
    dismiss: "Dismiss report",
    hideListing: "Hide listing",
    stopAccount: "Stop account",
    reactivateAccount: "Reactivate account",
    grantReviewer: "Grant reviewer",
    revokeReviewer: "Revoke reviewer",
    systemActor: "System (automatic)",
    statusActive: "Active",
    statusStopped: "Stopped",
    noScore: "No score",
    pendingReviewBadge: "Access review requested",
    actionDone: "Action recorded in audit log.",
    actionFailed: "Action could not be completed.",
  },
  ar: {
    heading: "البلاغات وطابور المراجعة",
    noAccessTitle: "يتطلب صلاحية مراجع",
    noAccessDesc: "هذا الطابور خاص بمراجعي ومشرفي سُفرة فقط. لا تظهر أدلة البلاغات أو إجراءات الحسابات للمشاركين العاديين.",
    tabReports: "البلاغات",
    tabAudit: "سجل التدقيق",
    tabAdmin: "صلاحيات المراجعين",
    filterOpen: "البلاغات المفتوحة",
    filterAll: "كل البلاغات",
    loading: "جارٍ تحميل طابور المراجعة…",
    retry: "حاول مجدداً",
    emptyReports: "لا توجد بلاغات في هذا العرض.",
    emptyAudit: "لا توجد سجلات تدقيق بعد.",
    reporter: "المُبلِّغ",
    reported: "الحساب المُبلَّغ عنه",
    reason: "السبب",
    note: "ملاحظة",
    evidence: "نسخة الدليل المحفوظة",
    locationEvidence: "نسخة بطاقة الموقع المُبلَّغ عنها",
    actionReasonPlaceholder: "سبب الإجراء (مطلوب لسجل التدقيق)…",
    dismiss: "رفض البلاغ",
    hideListing: "إخفاء العرض",
    stopAccount: "إيقاف الحساب",
    reactivateAccount: "إعادة تفعيل الحساب",
    grantReviewer: "منح صلاحية مراجع",
    revokeReviewer: "سحب صلاحية مراجع",
    systemActor: "النظام (تلقائي)",
    statusActive: "نشط",
    statusStopped: "متوقف",
    noScore: "بلا تقييم",
    pendingReviewBadge: "طلب مراجعة وصول",
    actionDone: "تم تنفيذ الإجراء وتوثيقه في سجل التدقيق.",
    actionFailed: "تعذر تنفيذ الإجراء.",
  },
} as const;

export function ReviewQueueView({ language, role, onToast }: ReviewQueueViewProps) {
  const t = copy[language];
  const isReviewer = role === "reviewer" || role === "admin";
  const isAdmin = role === "admin";

  const [tab, setTab] = useState<ReviewTab>("reports");
  const [statusFilter, setStatusFilter] = useState<"open" | "all">("open");
  const [reports, setReports] = useState<ReviewerReportItem[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);
  const [accounts, setAccounts] = useState<AdminAccountItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [actionReasons, setActionReasons] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!isReviewer) return;
    setLoading(true);
    setError("");
    try {
      if (tab === "reports") {
        const res = await getReviewerReports(statusFilter === "open" ? "open" : undefined);
        setReports(res.reports);
      } else if (tab === "audit") {
        const res = await getAuditLogs();
        setAuditLogs(res.logs);
      } else if (tab === "admin" && isAdmin) {
        const res = await getAdminAccounts();
        setAccounts(res.accounts);
      }
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : t.actionFailed);
    } finally {
      setLoading(false);
    }
  }, [isReviewer, isAdmin, tab, statusFilter, t.actionFailed]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  if (!isReviewer) {
    return (
      <section className="juice-view" aria-labelledby="review-heading">
        <div className="juice-page-header">
          <h1 className="juice-page-title" id="review-heading">{t.heading}</h1>
        </div>
        <div className="juice-empty-state">
          <h2>{t.noAccessTitle}</h2>
          <p>{t.noAccessDesc}</p>
        </div>
      </section>
    );
  }

  const runAction = async (key: string, work: () => Promise<unknown>) => {
    setBusyId(key);
    setError("");
    try {
      await work();
      onToast(t.actionDone);
      await loadData();
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : t.actionFailed);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section className="juice-view" aria-labelledby="review-heading" dir={language === "ar" ? "rtl" : "ltr"}>
      <div className="juice-page-header">
        <h1 className="juice-page-title" id="review-heading">{t.heading}</h1>
        <div className="juice-filter-pills">
          <button
            type="button"
            className={`juice-filter-pill${tab === "reports" ? " active" : ""}`}
            onClick={() => setTab("reports")}
          >
            {t.tabReports}
          </button>
          <button
            type="button"
            className={`juice-filter-pill${tab === "audit" ? " active" : ""}`}
            onClick={() => setTab("audit")}
          >
            {t.tabAudit}
          </button>
          {isAdmin && (
            <button
              type="button"
              className={`juice-filter-pill${tab === "admin" ? " active" : ""}`}
              onClick={() => setTab("admin")}
            >
              {t.tabAdmin}
            </button>
          )}
        </div>
      </div>

      {tab === "reports" && (
        <div className="juice-filter-pills" style={{ marginBottom: 16 }}>
          <button
            type="button"
            className={`juice-filter-pill${statusFilter === "open" ? " active" : ""}`}
            onClick={() => setStatusFilter("open")}
          >
            {t.filterOpen}
          </button>
          <button
            type="button"
            className={`juice-filter-pill${statusFilter === "all" ? " active" : ""}`}
            onClick={() => setStatusFilter("all")}
          >
            {t.filterAll}
          </button>
        </div>
      )}

      {error && (
        <div className="juice-error-banner" role="alert">
          <span>{error}</span>
          <button type="button" className="juice-btn-ghost" onClick={() => void loadData()}>
            {t.retry}
          </button>
        </div>
      )}

      {loading ? (
        <div className="juice-empty-state" role="status" aria-busy="true">
          <p>{t.loading}</p>
        </div>
      ) : tab === "reports" ? (
        reports.length === 0 ? (
          <div className="juice-empty-state">
            <p>{t.emptyReports}</p>
          </div>
        ) : (
          <div className="juice-review-list">
            {reports.map((report) => {
              const reasonInput = actionReasons[report.id] ?? "";
              const locCard = report.evidenceSnapshot.locationCard as
                | {
                    versionNumber: number;
                    label: string;
                    latitude: number;
                    longitude: number;
                    arrivalTime: string;
                    note?: string;
                  }
                | undefined;
              const messages = Array.isArray(report.evidenceSnapshot.messages)
                ? (report.evidenceSnapshot.messages as Array<{
                    id: string;
                    senderPublicCode: string;
                    body: string;
                  }>)
                : [];

              return (
                <article key={report.id} className="juice-review-card" data-testid="reviewer-report-card">
                  <div className="juice-review-card-head">
                    <span className="juice-pill">{report.targetType}</span>
                    <span className="juice-pill">{report.status}</span>
                    <span className="juice-muted-note">
                      {new Date(report.createdAt).toLocaleString(language === "ar" ? "ar-EG" : "en-US")}
                    </span>
                  </div>

                  <div className="juice-review-meta">
                    <span>
                      <strong>{t.reporter}:</strong> <span className="code-ltr">{report.reporterPublicCode}</span>
                    </span>
                    <span>
                      <strong>{t.reported}:</strong> <span className="code-ltr">{report.reportedPublicCode}</span>{" "}
                      ({report.reportedAccountStatus === "stopped" ? t.statusStopped : t.statusActive})
                    </span>
                    <span>
                      <strong>{t.reason}:</strong> {report.reason}
                    </span>
                  </div>

                  {report.note && (
                    <p>
                      <strong>{t.note}:</strong> {report.note}
                    </p>
                  )}

                  <div className="juice-evidence-box">
                    <div className="juice-evidence-title">{t.evidence}</div>
                    {report.targetType === "listing" && (
                      <p>
                        {String(report.evidenceSnapshot.areaName ?? "")},{" "}
                        {String(report.evidenceSnapshot.city ?? "")} ·{" "}
                        {String(report.evidenceSnapshot.description ?? "")}
                      </p>
                    )}
                    {locCard && (
                      <div className="juice-location-evidence">
                        <strong>
                          {t.locationEvidence} (v{locCard.versionNumber}):
                        </strong>{" "}
                        {locCard.label} ({locCard.latitude.toFixed(5)}, {locCard.longitude.toFixed(5)}) ·{" "}
                        {locCard.arrivalTime}
                        {locCard.note ? ` · ${locCard.note}` : ""}
                      </div>
                    )}
                    {messages.length > 0 && (
                      <ul className="juice-evidence-messages">
                        {messages.slice(-10).map((m) => (
                          <li key={m.id}>
                            <strong className="code-ltr">{m.senderPublicCode}:</strong> {m.body}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div className="juice-review-actions">
                    <input
                      type="text"
                      value={reasonInput}
                      onChange={(e) =>
                        setActionReasons((prev) => ({ ...prev, [report.id]: e.target.value }))
                      }
                      placeholder={t.actionReasonPlaceholder}
                      aria-label={t.actionReasonPlaceholder}
                    />
                    {report.status === "open" && (
                      <button
                        type="button"
                        className="juice-btn-ghost"
                        disabled={busyId === report.id || !reasonInput.trim()}
                        onClick={() =>
                          void runAction(report.id, () =>
                            dismissReport(report.id, reasonInput.trim()),
                          )
                        }
                      >
                        {t.dismiss}
                      </button>
                    )}
                    {report.listingId && report.listingStatus === "published" && (
                      <button
                        type="button"
                        className="juice-btn-ghost"
                        disabled={busyId === report.id || !reasonInput.trim()}
                        onClick={() =>
                          void runAction(report.id, () =>
                            hideListingAsReviewer(report.listingId!, reasonInput.trim(), report.id),
                          )
                        }
                      >
                        {t.hideListing}
                      </button>
                    )}
                    {report.reportedAccountStatus === "active" ? (
                      <button
                        type="button"
                        className="juice-btn-primary"
                        disabled={busyId === report.id || !reasonInput.trim()}
                        onClick={() =>
                          void runAction(report.id, () =>
                            stopAccountAsReviewer(
                              report.reportedAccountId,
                              reasonInput.trim(),
                              report.id,
                            ),
                          )
                        }
                      >
                        {t.stopAccount}
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="juice-btn-primary"
                        disabled={busyId === report.id || !reasonInput.trim()}
                        onClick={() =>
                          void runAction(report.id, () =>
                            reactivateAccountAsReviewer(
                              report.reportedAccountId,
                              reasonInput.trim(),
                              report.id,
                            ),
                          )
                        }
                      >
                        {t.reactivateAccount}
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )
      ) : tab === "audit" ? (
        auditLogs.length === 0 ? (
          <div className="juice-empty-state">
            <p>{t.emptyAudit}</p>
          </div>
        ) : (
          <div className="juice-review-list">
            {auditLogs.map((log) => (
              <article key={log.id} className="juice-review-card" data-testid="audit-log-row">
                <div className="juice-review-card-head">
                  <span className="juice-pill">{log.action}</span>
                  <span className="code-ltr">
                    {log.actorType === "system"
                      ? t.systemActor
                      : `${log.actorType} ${log.actorPublicCode ?? ""}`}
                  </span>
                  <span className="juice-muted-note">
                    {new Date(log.createdAt).toLocaleString(language === "ar" ? "ar-EG" : "en-US")}
                  </span>
                </div>
                <p>{log.reason}</p>
                {Object.keys(log.evidence).length > 0 && (
                  <pre className="juice-evidence-json">{JSON.stringify(log.evidence, null, 2)}</pre>
                )}
              </article>
            ))}
          </div>
        )
      ) : (
        <div className="juice-review-list">
          {accounts.map((acc) => {
            const reasonInput = actionReasons[acc.id] ?? "";
            return (
              <article key={acc.id} className="juice-review-card" data-testid="admin-account-row">
                <div className="juice-review-card-head">
                  <strong className="code-ltr">{acc.publicCode}</strong>
                  <span className="juice-pill">{acc.role}</span>
                  <span className="juice-pill">
                    {acc.accountStatus === "stopped" ? t.statusStopped : t.statusActive}
                  </span>
                  <span>
                    {acc.reviewCount > 0 && acc.score !== null
                      ? `★ ${acc.score.toFixed(2)} (${acc.reviewCount})`
                      : t.noScore}
                  </span>
                  {acc.hasPendingAccessReview && (
                    <span className="juice-pill">{t.pendingReviewBadge}</span>
                  )}
                </div>

                {acc.role !== "admin" && (
                  <div className="juice-review-actions">
                    <input
                      type="text"
                      value={reasonInput}
                      onChange={(e) =>
                        setActionReasons((prev) => ({ ...prev, [acc.id]: e.target.value }))
                      }
                      placeholder={t.actionReasonPlaceholder}
                      aria-label={t.actionReasonPlaceholder}
                    />
                    <button
                      type="button"
                      className="juice-btn-ghost"
                      disabled={busyId === acc.id || !reasonInput.trim()}
                      onClick={() =>
                        void runAction(acc.id, () =>
                          setReviewerRole(acc.id, acc.role !== "reviewer", reasonInput.trim()),
                        )
                      }
                    >
                      {acc.role === "reviewer" ? t.revokeReviewer : t.grantReviewer}
                    </button>
                    {acc.accountStatus === "active" ? (
                      <button
                        type="button"
                        className="juice-btn-primary"
                        disabled={busyId === acc.id || !reasonInput.trim()}
                        onClick={() =>
                          void runAction(acc.id, () =>
                            stopAccountAsReviewer(acc.id, reasonInput.trim()),
                          )
                        }
                      >
                        {t.stopAccount}
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="juice-btn-primary"
                        disabled={busyId === acc.id || !reasonInput.trim()}
                        onClick={() =>
                          void runAction(acc.id, () =>
                            reactivateAccountAsReviewer(acc.id, reasonInput.trim()),
                          )
                        }
                      >
                        {t.reactivateAccount}
                      </button>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
