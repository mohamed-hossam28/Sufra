import { useCallback, useEffect, useRef, useState, createContext, useContext } from "react";
import type { FormEvent, ReactNode } from "react";
import { ClerkProvider, HandleSSOCallback, SignUp, Show, useAuth, useClerk, useUser } from "@clerk/react";
import { publishableKeyFromHost } from "@clerk/react/internal";
import { enUS, arSA } from "@clerk/localizations";
import { shadcn } from "@clerk/themes";
import { Router as WouterRouter, Route, Switch, Redirect, Link, useLocation } from "wouter";
import { OverviewShell } from "./components/OverviewShell";
import { PublicOffersPage } from "./components/PublicOffersPage";
import { PublishedTotalsSummary } from "./components/PublishedTotalsSummary";
import { RahmanTableDetail } from "./components/RahmanTableDetail";
import { getPublishedTotals } from "./lib/api";
import type { PublishedTotals } from "./lib/dashboard";
import { SignInFlow } from "./components/SignInFlow";
import {
  genders,
  profileStatuses,
} from "./lib/account";
import {
  clearReturnTo,
  getReturnTo,
  isPasswordSetupAuthPath,
  rememberReturnTo,
  resolveAuthDestination,
  resolvePasswordSetupDestination,
  resolvePasswordSetupReturn,
  resolveSignUpDestination,
  safeReturnTo,
} from "./lib/return-to";
import type {
  AccountSnapshot,
  Gender,
  ParticipationEligibility,
  ProfileStatus,
  ProfileInput,
} from "./lib/account";
import { ApiError, getAccount, getParticipationEligibility, requestAccessReview, saveAccountProfile } from "./lib/api";

type Language = "en" | "ar";
const LanguageContext = createContext<{ language: Language; setLanguage: (language: Language) => void }>({
  language: "en",
  setLanguage: () => undefined,
});
const PASSWORD_SETUP_PENDING_KEY = "sufra.passwordSetupPending";
const PasswordSetupContext = createContext<{
  required: boolean;
  setRequired: (required: boolean) => void;
}>({
  required: false,
  setRequired: () => undefined,
});

const copy = {
  en: {
    languageSwitch: "العربية", signIn: "Sign in", signOut: "Sign out", getStarted: "Join Sufra", home: "Home",
    heroEyebrow: "A place at the table", heroTitle: <>Share the meal.<br /><span>Keep the welcome.</span></>,
    heroText: "Sufra brings neighbors together around iftar — sharing a seat, a meal, and the care that makes a table feel like home.",
    explore: "Create your account", privacy: "Your public identity is a Sufra code. Your email and personal details stay private.",
    artLabel: "Room for one more", storyEyebrow: "The spirit of Sufra", storyTitle: "A generous table starts with trust.",
    storyText: "A shared meal is more than what is served. It is a small promise of belonging, made easier when everyone can participate with confidence.",
    stepOneTitle: "Arrive as yourself", stepOne: "Create a private account and choose the profile details needed to participate safely.",
    stepTwoTitle: "Be known by your code", stepTwo: "Your Sufra code is the only public identity shown in the community experience.",
    stepThreeTitle: "Make room together", stepThree: "When your account is ready, you can take part in the wider Sufra community.",
    valuesEyebrow: "A better kind of welcome", valuesTitle: "Warmth, with thoughtful boundaries.",
    valuePrivacy: "Private by design", valuePrivacyText: "No public email addresses or profile names. Your account code keeps the focus on the shared table.",
    valueCare: "A safer table", valueCareText: "A simple adult confirmation and profile step help keep participation grounded in care.",
    valueTogether: "Made for neighbors", valueTogetherText: "Sufra is for people who believe a meal shared is a little more than a meal.",
    closingTitle: "There is always room to share.", createAccount: "Create your account", footer: "A community begins with a welcome.",
    authKicker: "A private place at the table", authHeading: "Come as you are. We’ll take it from here.",
    authDescription: "Sign in securely, then set up the small details that help Sufra keep participation thoughtful and private.",
    authFoot: "Your email is for account access only. It is never your public identity.",
    signInTitle: "Welcome back", signInDescription: "Use your account to continue to Sufra.", signUpTitle: "Join the table",
    signUpDescription: "Create an account. Your public Sufra identity will be a private code, not your name.",
    profileEyebrow: "A few details, then you’re in", profileTitle: "Let’s set your place.", profileDesc: "These details help us make participation safer and more thoughtful. Only your Sufra code is public.",
    adultLegend: "Age confirmation", adultText: "I confirm that I am 18 years of age or older.",
    genderLegend: "How do you describe your gender?", genderHelp: "This helps coordinate a respectful community experience.", genderReadOnly: "Your saved selection can't be changed after setup.",
    statusLegend: "Which best describes you right now?", student: "Student", worker: "Working", other: "Other",
    woman: "Woman", man: "Man", another: "Another identity", saveProfile: "Save and continue", saving: "Saving your profile…",
    editProfile: "Edit profile details", updateProfile: "Save changes", savingChanges: "Saving changes…", cancelEdit: "Cancel and return to account",
    profileError: "We couldn’t save these details. Please try again.", retry: "Try again", loading: "Loading your private account…",
    accountEyebrow: "Your Sufra account", accountTitle: "Your place, in good standing.", accountDesc: "Your Sufra code is your public identity. Your personal details remain private.",
    publicCode: "Your public Sufra code", codeHint: "Share this code when a community interaction needs an identity. Your name and email are never shown as your public profile.",
    accountState: "Account state", profileState: "Profile", active: "Active", stopped: "Paused", complete: "Complete", incomplete: "Needs a few details",
    readyTitle: "Ready to participate", notReadyTitle: "One more step before participating", readyDesc: "Your account is ready for the wider Sufra experience.", reasonEmail: "Please finish verifying your email to continue.",
    reasonProfile: "Complete your participant profile to continue.", reasonStopped: "This account is paused. Contact Sufra support for help restoring access.",
    accessReview: "Request an access review", accessReviewHelp: "Ask the Sufra team to review your paused account. This will not reactivate your account automatically.",
    accessReviewSending: "Sending request…", accessReviewReceived: "Your access review request has been received.",
    accessReviewError: "We couldn’t send your request. Please try again.",
    reasonGeneric: "Your account is not ready to participate yet.", profileLink: "Complete profile", security: "Account security", account: "Account", overview: "Overview",
    unverifiedTitle: "Verify your email to continue", unverifiedDesc: "Your account is private and ready to finish setup. Continue the verification steps from your sign-in page.",
    continueVerification: "Continue email verification", recoveryTitle: "Account recovery needed", recoveryText: "We could not safely connect this account to its existing Sufra profile. Please use account recovery to continue. Do not create a second account.",
    recoveryAction: "Open account recovery", securityTitle: "Account security", securityDesc: "Strengthen access to your Sufra account without creating a second identity.",
    googleFirst: "This account currently uses Google to sign in.", addPassword: "Add a password", passwordLabel: "New password",
    confirmPasswordLabel: "Confirm new password", passwordHelp: "Use at least 15 characters. This password will be added to the same Clerk identity.",
    passwordMismatch: "Those passwords do not match.", passwordError: "We couldn’t add the password. Check the requirements and try again.",
    passwordSaved: "Password added to your account.", passwordEnabled: "A password is enabled for this account.", savePassword: "Save password",
    savingPassword: "Saving password…", backAccount: "Back to account", securityLink: "Manage sign-in methods",
    continue: "Continue", emailLabel: "Email address", signInPasswordLabel: "Password", signInPassword: "Sign in", useAnotherEmail: "Use a different email",
    continueGoogle: "Continue with Google", authOr: "or", emailLinkSent: "Check your email for a secure sign-in link.",
    emailLinkInstructions: "After verifying, add a password in Account security before continuing.",
    emailLinkUnavailable: "This account cannot use an email link. Sign in with Google, then add a password in Account security.",
    authError: "We couldn’t sign you in. Please try again.", checkingEmailLink: "Checking your email link…",
    emailLinkExpired: "That sign-in link is expired or invalid. Request a new one.", retrySignIn: "Return to sign in",
    forgotPassword: "Forgot password?", sendResetCode: "Send reset code", resetCodeSent: "If an account exists for this email, we sent a password reset code.",
    secondFactorCodeSent: "We sent a verification code to confirm this sign-in. Enter it below to continue.",
    secondFactorCodePrompt: "Enter your verification code to finish signing in.",
    verificationCodeLabel: "Verification code", verifyCode: "Verify code", newPasswordLabel: "New password", newPasswordHelp: "Use at least 15 characters.", saveNewPassword: "Set new password",
    backToSignIn: "Back to sign in", additionalVerification: "This account requires an additional verification method. Try another sign-in method or contact support.",
    popupBlocked: "Your browser blocked the Google sign-in window. Open this page in a new tab and try again.",
    noAccount: "New to Sufra?", signUpAction: "Create an account",
    statusStudent: "Student", statusWorker: "Working", statusOther: "Other", somethingWrong: "Something went wrong",
    recoveryHint: "Your existing account needs recovery before you can continue.", backHome: "Return home",
  },
  ar: {
    languageSwitch: "English", signIn: "تسجيل الدخول", signOut: "تسجيل الخروج", getStarted: "انضم إلى سُفرة", home: "الرئيسية",
    heroEyebrow: "مكان لك على المائدة", heroTitle: <>شارك الطعام.<br /><span>ودع الترحيب يدوم.</span></>,
    heroText: "تجمع سُفرة الجيران حول مائدة الإفطار، لمشاركة مقعد ووجبة واهتمام يجعل المائدة أقرب إلى البيت.",
    explore: "أنشئ حسابك", privacy: "هويتك العامة هي رمز سُفرة. يبقى بريدك الإلكتروني وتفاصيلك الشخصية خاصة.",
    artLabel: "هناك مكان لضيف آخر", storyEyebrow: "روح سُفرة", storyTitle: "المائدة الكريمة تبدأ بالثقة.",
    storyText: "الوجبة المشتركة أكثر من الطعام الذي يُقدّم؛ إنها وعد صغير بالانتماء، يسهل تحقيقه حين يشارك الجميع بثقة.",
    stepOneTitle: "كن على طبيعتك", stepOne: "أنشئ حساباً خاصاً واختر تفاصيل الملف اللازمة للمشاركة بأمان.",
    stepTwoTitle: "تُعرَف برمزك", stepTwo: "رمز سُفرة هو الهوية العامة الوحيدة التي تظهر في تجربة المجتمع.",
    stepThreeTitle: "لنفسح المجال معاً", stepThree: "عندما يصبح حسابك جاهزاً، يمكنك المشاركة في مجتمع سُفرة.",
    valuesEyebrow: "ترحيب يليق بالجميع", valuesTitle: "دفءٌ تحميه حدود واعية.",
    valuePrivacy: "الخصوصية أساسنا", valuePrivacyText: "لا تظهر عناوين البريد أو أسماء الملفات الشخصية. يحافظ رمز سُفرة على تركيزنا على المائدة.",
    valueCare: "مائدة أكثر أماناً", valueCareText: "يساعد تأكيد السن وإكمال الملف على مشاركة تراعي الجميع.",
    valueTogether: "للجيران جميعاً", valueTogetherText: "سُفرة لكل من يؤمن أن مشاركة الطعام تعني أكثر من الطعام.",
    closingTitle: "هناك دائماً مساحة للمشاركة.", createAccount: "أنشئ حسابك", footer: "كل مجتمع يبدأ بترحيب.",
    authKicker: "مكان خاص لك على المائدة", authHeading: "أهلاً بك كما أنت. سنرشدك من هنا.",
    authDescription: "سجّل الدخول بأمان، ثم أضف التفاصيل البسيطة التي تساعد سُفرة على جعل المشاركة واعية وخاصة.",
    authFoot: "نستخدم بريدك للدخول إلى الحساب فقط، ولن يكون هويتك العامة.",
    signInTitle: "مرحباً بعودتك", signInDescription: "استخدم حسابك للمتابعة إلى سُفرة.", signUpTitle: "انضم إلى المائدة",
    signUpDescription: "أنشئ حساباً. هويتك العامة في سُفرة ستكون رمزاً خاصاً، لا اسمك.",
    profileEyebrow: "تفاصيل قليلة ثم نبدأ", profileTitle: "لنجهّز مكانك.", profileDesc: "تساعدنا هذه التفاصيل على جعل المشاركة أكثر أماناً واهتماماً. رمز سُفرة وحده هو الظاهر للآخرين.",
    adultLegend: "تأكيد العمر", adultText: "أؤكد أن عمري ١٨ عاماً أو أكثر.",
    genderLegend: "كيف تصف هويتك الجندرية؟", genderHelp: "يساعدنا ذلك على تنسيق تجربة مجتمعية تحترم الجميع.", genderReadOnly: "لا يمكن تغيير اختيارك المحفوظ بعد إكمال الإعداد.",
    statusLegend: "أي الخيارات يصفك الآن؟", student: "طالب / طالبة", worker: "أعمل", other: "أخرى",
    woman: "امرأة", man: "رجل", another: "هوية أخرى", saveProfile: "حفظ ومتابعة", saving: "جارٍ حفظ ملفك…",
    editProfile: "تعديل تفاصيل الملف", updateProfile: "حفظ التغييرات", savingChanges: "جارٍ حفظ التغييرات…", cancelEdit: "إلغاء والعودة إلى الحساب",
    profileError: "تعذر حفظ هذه التفاصيل. حاول مرة أخرى.", retry: "حاول مجدداً", loading: "جارٍ تحميل حسابك الخاص…",
    accountEyebrow: "حسابك في سُفرة", accountTitle: "مكانك محفوظ.", accountDesc: "رمز سُفرة هو هويتك العامة. تبقى تفاصيلك الشخصية خاصة.",
    publicCode: "رمز سُفرة العام", codeHint: "شارك هذا الرمز عندما تحتاج المشاركة المجتمعية إلى هوية. لن يظهر اسمك أو بريدك كملف عام.",
    accountState: "حالة الحساب", profileState: "الملف الشخصي", active: "نشط", stopped: "متوقف مؤقتاً", complete: "مكتمل", incomplete: "يحتاج إلى بعض التفاصيل",
    readyTitle: "أنت جاهز للمشاركة", notReadyTitle: "خطوة أخيرة قبل المشاركة", readyDesc: "حسابك جاهز لتجربة سُفرة الأوسع.", reasonEmail: "أكمل التحقق من بريدك الإلكتروني للمتابعة.",
    reasonProfile: "أكمل ملفك الشخصي للمشاركة للمتابعة.", reasonStopped: "هذا الحساب متوقف مؤقتاً. تواصل مع فريق سُفرة للمساعدة في استعادة الوصول.",
    accessReview: "طلب مراجعة الوصول", accessReviewHelp: "اطلب من فريق سُفرة مراجعة حسابك المتوقف مؤقتاً. لن تتم إعادة تفعيل الحساب تلقائياً.",
    accessReviewSending: "جارٍ إرسال الطلب…", accessReviewReceived: "تم استلام طلب مراجعة الوصول.",
    accessReviewError: "تعذر إرسال طلبك. حاول مجدداً.",
    reasonGeneric: "حسابك غير جاهز للمشاركة بعد.", profileLink: "أكمل الملف الشخصي", security: "أمان الحساب", account: "الحساب", overview: "نظرة عامة",
    unverifiedTitle: "تحقق من بريدك الإلكتروني للمتابعة", unverifiedDesc: "حسابك خاص وجاهز لإكمال الإعداد. تابع خطوات التحقق من صفحة تسجيل الدخول.",
    continueVerification: "متابعة التحقق من البريد", recoveryTitle: "الحساب بحاجة إلى استرداد", recoveryText: "لم نتمكن من ربط هذا الحساب بأمان بملف سُفرة الحالي. استخدم استرداد الحساب للمتابعة، ولا تنشئ حساباً آخر.",
    recoveryAction: "بدء استرداد الحساب", securityTitle: "أمان الحساب", securityDesc: "عزّز حماية حساب سُفرة من دون إنشاء هوية ثانية.",
    googleFirst: "يُستخدم Google حالياً لتسجيل الدخول إلى هذا الحساب.", addPassword: "أضف كلمة مرور", passwordLabel: "كلمة المرور الجديدة",
    confirmPasswordLabel: "تأكيد كلمة المرور الجديدة", passwordHelp: "استخدم ١٥ حرفاً على الأقل. ستُضاف كلمة المرور إلى هوية Clerk نفسها.",
    passwordMismatch: "كلمتا المرور غير متطابقتين.", passwordError: "تعذرت إضافة كلمة المرور. تحقق من المتطلبات وحاول مجدداً.",
    passwordSaved: "تمت إضافة كلمة المرور إلى حسابك.", passwordEnabled: "كلمة المرور مفعّلة لهذا الحساب.", savePassword: "حفظ كلمة المرور",
    savingPassword: "جارٍ حفظ كلمة المرور…", backAccount: "العودة إلى الحساب", securityLink: "إدارة طرق تسجيل الدخول",
    continue: "متابعة", emailLabel: "البريد الإلكتروني", signInPasswordLabel: "كلمة المرور", signInPassword: "تسجيل الدخول", useAnotherEmail: "استخدم بريداً آخر",
    continueGoogle: "المتابعة باستخدام Google", authOr: "أو", emailLinkSent: "تحقق من بريدك لفتح رابط تسجيل الدخول الآمن.",
    emailLinkInstructions: "بعد التحقق، أضف كلمة مرور من أمان الحساب قبل المتابعة.",
    emailLinkUnavailable: "لا يمكن لهذا الحساب استخدام رابط البريد. سجّل الدخول عبر Google ثم أضف كلمة مرور من أمان الحساب.",
    authError: "تعذر تسجيل الدخول. حاول مرة أخرى.", checkingEmailLink: "جارٍ التحقق من رابط البريد…",
    emailLinkExpired: "انتهت صلاحية رابط الدخول أو أنه غير صالح. اطلب رابطاً جديداً.", retrySignIn: "العودة لتسجيل الدخول",
    forgotPassword: "هل نسيت كلمة المرور؟", sendResetCode: "إرسال رمز إعادة التعيين", resetCodeSent: "إذا كان هناك حساب مرتبط بهذا البريد، فقد أرسلنا رمزاً لإعادة تعيين كلمة المرور.",
    secondFactorCodeSent: "أرسلنا رمز تحقق لتأكيد تسجيل الدخول. أدخله أدناه للمتابعة.",
    secondFactorCodePrompt: "أدخل رمز التحقق لإكمال تسجيل الدخول.",
    verificationCodeLabel: "رمز التحقق", verifyCode: "تحقق من الرمز", newPasswordLabel: "كلمة المرور الجديدة", newPasswordHelp: "استخدم ١٥ حرفاً على الأقل.", saveNewPassword: "تعيين كلمة مرور جديدة",
    backToSignIn: "العودة إلى تسجيل الدخول", additionalVerification: "يتطلب هذا الحساب طريقة تحقق إضافية. جرّب طريقة تسجيل دخول أخرى أو تواصل مع الدعم.",
    popupBlocked: "حظر المتصفح نافذة تسجيل الدخول عبر Google. افتح هذه الصفحة في علامة تبويب جديدة ثم حاول مرة أخرى.",
    noAccount: "جديد في سُفرة؟", signUpAction: "أنشئ حساباً",
    statusStudent: "طالب / طالبة", statusWorker: "أعمل", statusOther: "أخرى", somethingWrong: "حدث خطأ ما",
    recoveryHint: "يحتاج حسابك الحالي إلى الاسترداد قبل المتابعة.", backHome: "العودة للرئيسية",
  },
} as const;

const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");
const clerkPubKey = publishableKeyFromHost(window.location.hostname, import.meta.env.VITE_CLERK_PUBLISHABLE_KEY);
const clerkProxyUrl = import.meta.env.VITE_CLERK_PROXY_URL;
if (!clerkPubKey) throw new Error("Missing VITE_CLERK_PUBLISHABLE_KEY.");

function stripBase(path: string): string {
  return basePath && path.startsWith(basePath)
    ? path.slice(basePath.length) || "/"
    : path;
}

function useCopy() {
  const { language } = useContext(LanguageContext);
  return copy[language];
}

function Header() {
  const { language, setLanguage } = useContext(LanguageContext);
  const t = useCopy();
  const { signOut } = useClerk();
  return <header className="site-header">
    <Link href="/" className="brand-link" aria-label="Sufra home"><img src="/sufra-logo.svg" alt="Sufra سُفرة" /></Link>
    <div className="header-actions">
      <button className="language-button" type="button" onClick={() => setLanguage(language === "en" ? "ar" : "en")} aria-label={language === "en" ? "Switch language to Arabic" : "Switch language to English"}>{t.languageSwitch}</button>
      <Show when="signed-out">
        <Link href="/offers" className="quiet-link">{language === "ar" ? "العروض" : "Offers"}</Link>
        <Link href="/rahman-tables" className="quiet-link">{language === "ar" ? "موائد الرحمن" : "Rahman tables"}</Link>
        <Link href="/sign-in" className="quiet-link">{t.signIn}</Link>
        <Link href="/sign-up" className="header-cta">{t.getStarted}</Link>
      </Show>
      <Show when="signed-in">
        <Link href="/overview" className="quiet-link">{t.overview}</Link>
        <Link href="/account" className="quiet-link">{t.account}</Link>
        <button className="quiet-link" type="button" onClick={() => signOut({ redirectUrl: basePath || "/" })}>{t.signOut}</button>
      </Show>
    </div>
  </header>;
}

function Layout({ children }: { children: ReactNode }) {
  return <div className="app-shell"><Header />{children}</div>;
}

function HomePage() {
  const { language } = useContext(LanguageContext);
  const t = useCopy();
  const isAr = language === "ar";
  const [totals, setTotals] = useState<PublishedTotals | null>(null);
  const [totalsLoading, setTotalsLoading] = useState(true);
  const [totalsError, setTotalsError] = useState(false);

  const loadTotals = useCallback(async () => {
    setTotalsLoading(true);
    setTotalsError(false);
    try {
      const response = await getPublishedTotals({});
      setTotals(response.totals);
    } catch {
      setTotals(null);
      setTotalsError(true);
    } finally {
      setTotalsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadTotals();
  }, [loadTotals]);

  return <Layout>
    <main>
      <section className="page-frame home-hero">
        <div className="hero-copy animate-in">
          <span className="eyebrow">{t.heroEyebrow}</span>
          <h1>{t.heroTitle}</h1>
          <p>{t.heroText}</p>
          <div className="hero-buttons">
            <Link href="/sign-up" className="button-primary">{t.explore}<span aria-hidden="true">→</span></Link>
            <Link href="/sign-in" className="button-secondary">{t.signIn}</Link>
          </div>
          <p className="privacy-note">{t.privacy}</p>
        </div>
        <div className="hero-art animate-in animate-delay" aria-label={t.artLabel} role="img">
          <span className="art-moon" /><span className="art-table" /><span className="art-label">{t.artLabel}</span>
        </div>
      </section>
      <section className="page-frame" style={{ paddingBottom: 32 }}>
        <PublishedTotalsSummary
          direction={isAr ? "rtl" : "ltr"}
          title={isAr ? "إجماليات المنشورات" : "Published totals"}
          scope={isAr ? "كل التواريخ · كل المناطق" : "All dates · All areas"}
          loading={totalsLoading}
          error={totalsError}
          totals={totals}
          note=""
          labels={
            isAr
              ? {
                  loading: "جارٍ تحميل إجماليات المنشورات…",
                  error: "تعذر تحميل إجماليات المنشورات.",
                  retry: "حاول مجدداً",
                  seat: "مقعد منشور",
                  seats: "مقاعد منشورة",
                  meal: "وجبة منشورة",
                  meals: "وجبات منشورة",
                  table: "مائدة رحمن",
                  tables: "موائد رحمن",
                }
              : {
                  loading: "Loading published totals…",
                  error: "Published totals could not be loaded.",
                  retry: "Try again",
                  seat: "published seat",
                  seats: "published seats",
                  meal: "published meal",
                  meals: "published meals",
                  table: "Rahman table",
                  tables: "Rahman tables",
                }
          }
          onRetry={() => void loadTotals()}
        />
      </section>
      <section className="section-band tinted">
        <div className="page-frame story-grid">
          <div className="section-heading">
            <span className="eyebrow">{t.storyEyebrow}</span>
            <h2>{t.storyTitle}</h2>
            <p>{t.storyText}</p>
          </div>
          <div className="story-copy">
            <div className="story-number">01</div><h3>{t.stepOneTitle}</h3><p>{t.stepOne}</p>
            <div className="story-number" style={{ marginTop: 34 }}>02</div><h3>{t.stepTwoTitle}</h3><p>{t.stepTwo}</p>
            <div className="story-number" style={{ marginTop: 34 }}>03</div><h3>{t.stepThreeTitle}</h3><p>{t.stepThree}</p>
          </div>
        </div>
      </section>
      <section className="section-band">
        <div className="page-frame">
          <div className="section-heading"><span className="eyebrow">{t.valuesEyebrow}</span><h2>{t.valuesTitle}</h2></div>
          <div className="values-row">
            <article className="value-card featured"><div className="value-mark">01</div><h3>{t.valuePrivacy}</h3><p>{t.valuePrivacyText}</p></article>
            <article className="value-card"><div className="value-mark">02</div><h3>{t.valueCare}</h3><p>{t.valueCareText}</p></article>
            <article className="value-card"><div className="value-mark">03</div><h3>{t.valueTogether}</h3><p>{t.valueTogetherText}</p></article>
          </div>
          <div className="closing-banner"><h2>{t.closingTitle}</h2><Link href="/sign-up" className="button-primary">{t.createAccount}<span aria-hidden="true">→</span></Link></div>
        </div>
      </section>
    </main>
    <footer className="site-footer"><div className="page-frame footer-inner"><span>Sufra سُفرة</span><span>{t.footer}</span><span>© Sufra</span></div></footer>
  </Layout>;
}

function AuthAside() {
  const t = useCopy();
  return <aside className="auth-aside"><div><span className="eyebrow" style={{ color: "#ffda78" }}>{t.authKicker}</span><h1>{t.authHeading}</h1><p>{t.authDescription}</p></div><div className="aside-foot">{t.authFoot}</div></aside>;
}

function AuthPage({ mode }: { mode: "sign-in" | "sign-up" }) {
  const t = useCopy();
  const { setRequired: setPasswordSetupRequired } = useContext(PasswordSetupContext);
  const signInPage = mode === "sign-in";
  const query = new URLSearchParams(window.location.search);
  const authPath = stripBase(window.location.pathname).replace(/\/$/, "");
  const isAuthRoot = authPath === "/sign-in" || authPath === "/sign-up";
  const isPasswordSetupFlow = signInPage && isPasswordSetupAuthPath(authPath);
  const candidate = signInPage
    ? query.get("returnTo") ?? (isAuthRoot ? query.get("redirect_url") : null)
    : null;
  const { destination, shouldRemember } = signInPage
    ? isPasswordSetupFlow
      ? resolvePasswordSetupDestination(
        candidate ?? query.get("redirect_url"),
        window.localStorage,
        window.location.origin,
      )
      : resolveAuthDestination(
        candidate,
        isAuthRoot,
        window.localStorage,
        window.location.origin,
      )
    : resolveSignUpDestination();
  const completionUrl = `${basePath}/auth/complete?returnTo=${encodeURIComponent(destination)}`;
  const absoluteCompletionUrl = `${window.location.origin}${completionUrl}`;
  const securityUrl = `${window.location.origin}${basePath}/auth/complete?returnTo=${encodeURIComponent("/account/security")}`;
  const googleCallbackUrl = `${window.location.origin}${basePath}/sign-in/sso-callback`;
  const googlePopupCallbackUrl = new URL(googleCallbackUrl);
  googlePopupCallbackUrl.searchParams.set("sufraGooglePopup", "1");
  useEffect(() => {
    if (shouldRemember) {
      rememberReturnTo(window.localStorage, destination, window.location.origin);
    }
  }, [destination, shouldRemember]);
  return <Layout><main className="auth-layout">
    <AuthAside />
    <section className="auth-main">
      <div className="auth-card">
        <span className="eyebrow">{signInPage ? t.signIn : t.getStarted}</span>
        <h2 className="auth-title">{signInPage ? t.signInTitle : t.signUpTitle}</h2>
        <p className="auth-subtitle">{signInPage ? t.signInDescription : t.signUpDescription}</p>
        <div className="clerk-wrap">
          {signInPage
            ? <SignInFlow
              copy={{
                google: t.continueGoogle,
                or: t.authOr,
                emailLabel: t.emailLabel,
                continue: t.continue,
                passwordLabel: t.signInPasswordLabel,
                signIn: t.signInPassword,
                useAnotherEmail: t.useAnotherEmail,
                linkSent: t.emailLinkSent,
                linkInstructions: t.emailLinkInstructions,
                unsupportedLink: t.emailLinkUnavailable,
                genericError: t.authError,
                checkingLink: t.checkingEmailLink,
                expiredLink: t.emailLinkExpired,
                retry: t.retrySignIn,
                noAccount: t.noAccount,
                signUp: t.signUpAction,
                forgotPassword: t.forgotPassword,
                sendResetCode: t.sendResetCode,
                resetCodeSent: t.resetCodeSent,
                secondFactorCodeSent: t.secondFactorCodeSent,
                secondFactorCodePrompt: t.secondFactorCodePrompt,
                verificationCodeLabel: t.verificationCodeLabel,
                verifyCode: t.verifyCode,
                newPasswordLabel: t.newPasswordLabel,
                newPasswordHelp: t.newPasswordHelp,
                saveNewPassword: t.saveNewPassword,
                backToSignIn: t.backToSignIn,
                additionalVerification: t.additionalVerification,
                popupBlocked: t.popupBlocked,
              }}
              completionUrl={absoluteCompletionUrl}
              securityUrl={securityUrl}
              googleCallbackUrl={googleCallbackUrl}
              googlePopupCallbackUrl={googlePopupCallbackUrl.toString()}
              onPasswordSetupRequired={setPasswordSetupRequired}
            />
            : <SignUp routing="path" path={`${basePath}/sign-up`} signInUrl={`${basePath}/sign-in?returnTo=${encodeURIComponent(destination)}`} forceRedirectUrl={completionUrl} fallbackRedirectUrl={completionUrl} />}
        </div>
      </div>
    </section>
  </main></Layout>;
}

function SkeletonPage() {
  const t = useCopy();
  return <Layout><main className="page-frame account-main" aria-label={t.loading} aria-busy="true"><div className="skeleton skeleton-line" style={{ width: 210 }} /><div className="skeleton skeleton-line" style={{ width: 340, height: 38 }} /><div className="account-grid"><div className="skeleton skeleton-block" /><div className="skeleton skeleton-block" /></div></main></Layout>;
}

function RecoveryNotice() {
  const t = useCopy();
  return <div className="notice-recovery" role="alert"><strong>{t.recoveryTitle}</strong><br />{t.recoveryText}<br /><Link href="/sign-in/forgot-password" className="inline-nav">{t.recoveryAction}</Link></div>;
}

function getApiErrorMessage(error: unknown, fallback: string, recovery: string) {
  if (error instanceof ApiError && error.code === "account_recovery_required") return recovery;
  return fallback;
}

function ErrorPanel({ message, retry }: { message: string; retry: () => void }) {
  const t = useCopy();
  return <div className="error-panel" role="alert"><h2>{t.somethingWrong}</h2><p>{message}</p>{message !== t.recoveryText && <button className="retry-button" onClick={retry} type="button">{t.retry}</button>}</div>;
}

function ProfilePage() {
  const t = useCopy();
  const [, navigate] = useLocation();
  const editMode = new URLSearchParams(window.location.search).get("edit") === "1";
  const [snapshot, setSnapshot] = useState<AccountSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const [adultConfirmed, setAdultConfirmed] = useState(false);
  const [gender, setGender] = useState<Gender | "">("");
  const [profileStatus, setProfileStatus] = useState<ProfileStatus | "">("");
  const [saving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const destination = getReturnTo(
    new URLSearchParams(window.location.search).get("returnTo"),
    window.localStorage,
    window.location.origin,
  );

  const load = useCallback(() => {
    setLoading(true); setError(null);
    getAccount().then((result) => {
      setSnapshot(result);
      if (result.state !== "unverified") {
        setGender(result.account.gender || "");
        setProfileStatus(result.account.profileStatus || "");
      }
    }).catch(setError).finally(() => setLoading(false));
  }, []);
  useEffect(() => { load(); }, [load]);
  if (loading) return <SkeletonPage />;
  const recoveryText = t.recoveryText;
  if (error) return <Layout><main className="page-frame profile-layout">{error instanceof ApiError && error.code === "account_recovery_required" ? <RecoveryNotice /> : <ErrorPanel message={getApiErrorMessage(error, t.profileError, recoveryText)} retry={load} />}</main></Layout>;
  if (snapshot?.state === "unverified") return <Layout><main className="page-frame profile-layout"><div className="profile-intro"><span className="eyebrow">{t.profileEyebrow}</span><h1>{t.unverifiedTitle}</h1><p>{t.unverifiedDesc}</p></div><div className="surface-card"><Link href={`/sign-up/verify-email-address?returnTo=${encodeURIComponent(`/profile?returnTo=${encodeURIComponent(destination)}`)}`} className="button-primary">{t.continueVerification}</Link></div></main></Layout>;
  if ((snapshot?.state === "ready" || snapshot?.state === "stopped") && !editMode) return <Redirect to={destination} />;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitError("");
    if (
      !adultConfirmed ||
      !gender ||
      !profileStatus ||
      (!editMode && gender !== "woman" && gender !== "man")
    ) return;
    setSaving(true);
    try {
      const input: ProfileInput = { adultConfirmed: true, gender, profileStatus };
      const result = await saveAccountProfile(input);
      setSnapshot(result);
      if (editMode) {
        navigate("/account");
      } else {
        clearReturnTo(window.localStorage);
        navigate(destination);
      }
    } catch (caught) {
      if (caught instanceof ApiError && caught.code === "account_recovery_required") {
        setSubmitError(t.recoveryText);
      } else setSubmitError(t.profileError);
    } finally { setSaving(false); }
  }

  const genderLabel: Record<Gender, string> = { woman: t.woman, man: t.man, another: t.another };
  const statusLabel: Record<ProfileStatus, string> = { student: t.student, worker: t.worker, other: t.other };
  return <Layout><main className="page-frame profile-layout animate-in">
    {editMode && <nav className="account-nav" aria-label="Account navigation"><Link href="/account">{t.account}</Link><Link href="/account/security">{t.security}</Link></nav>}
    <div className="profile-intro"><span className="eyebrow">{t.profileEyebrow}</span><h1>{editMode ? t.editProfile : t.profileTitle}</h1><p>{t.profileDesc}</p></div>
    <form className="profile-form" onSubmit={submit}>
      {submitError && <div className={submitError === t.recoveryText ? "notice-recovery" : "form-error"} role="alert">{submitError}{submitError === t.recoveryText && <><br /><Link className="inline-nav" href="/sign-in/forgot-password">{t.recoveryAction}</Link></>}</div>}
      <fieldset className="field-group"><legend>{t.adultLegend}</legend><div className="check-row"><input id="adult" type="checkbox" checked={adultConfirmed} onChange={(event) => setAdultConfirmed(event.target.checked)} required /><label htmlFor="adult">{t.adultText}</label></div></fieldset>
      <fieldset className="field-group" disabled={editMode}><legend>{t.genderLegend}</legend><p className="field-help">{editMode ? t.genderReadOnly : t.genderHelp}</p><div className="choice-grid">{genders.map((value) => <div className="choice-card" key={value}><input id={`gender-${value}`} type="radio" name="gender" value={value} checked={gender === value} onChange={() => setGender(value)} required /><label htmlFor={`gender-${value}`}>{genderLabel[value]}</label></div>)}</div>{editMode && gender === "another" && <p className="field-help">{genderLabel.another}</p>}</fieldset>
      <fieldset className="field-group"><legend>{t.statusLegend}</legend><div className="choice-grid">{profileStatuses.map((value) => <div className="choice-card" key={value}><input id={`status-${value}`} type="radio" name="profileStatus" value={value} checked={profileStatus === value} onChange={() => setProfileStatus(value)} required /><label htmlFor={`status-${value}`}>{statusLabel[value]}</label></div>)}</div></fieldset>
      <button className="form-submit" type="submit" disabled={saving || !adultConfirmed || !gender || !profileStatus}>{saving ? (editMode ? t.savingChanges : t.saving) : (editMode ? t.updateProfile : t.saveProfile)}</button>
      {editMode && <p><Link className="inline-nav" href="/account">{t.cancelEdit}</Link></p>}
    </form>
  </main></Layout>;
}

function accountMessage(snapshot: AccountSnapshot, eligibility: ParticipationEligibility, t: (typeof copy)[Language]) {
  if (snapshot.state === "unverified" || eligibility.reason === "email_unverified") return t.reasonEmail;
  if (eligibility.reason === "profile_incomplete" || snapshot.state === "profile_incomplete") return t.reasonProfile;
  if (eligibility.reason === "account_stopped" || snapshot.state === "stopped") return t.reasonStopped;
  return t.reasonGeneric;
}

function AccountPage() {
  const t = useCopy();
  const [snapshot, setSnapshot] = useState<AccountSnapshot | null>(null);
  const [eligibility, setEligibility] = useState<ParticipationEligibility | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);
  const [reviewSending, setReviewSending] = useState(false);
  const [reviewReceived, setReviewReceived] = useState(false);
  const [reviewError, setReviewError] = useState("");
  const load = useCallback(() => {
    setLoading(true); setError(null);
    Promise.all([getAccount(), getParticipationEligibility()])
      .then(([accountResult, eligibilityResult]) => { setSnapshot(accountResult); setEligibility(eligibilityResult); })
      .catch(setError).finally(() => setLoading(false));
  }, []);
  useEffect(() => { load(); }, [load]);
  if (loading) return <SkeletonPage />;
  if (error) return <Layout><main className="page-frame account-main">{error instanceof ApiError && error.code === "account_recovery_required" ? <RecoveryNotice /> : <ErrorPanel message={getApiErrorMessage(error, t.somethingWrong, t.recoveryText)} retry={load} />}</main></Layout>;
  if (!snapshot || !eligibility) return <SkeletonPage />;
  if (snapshot.state === "profile_incomplete") {
    const destination = getReturnTo(
      null,
      window.localStorage,
      window.location.origin,
    );
    return <Redirect to={`/profile?returnTo=${encodeURIComponent(destination)}`} />;
  }
  if (snapshot.state === "unverified") return <Layout><main className="page-frame account-main"><div className="profile-intro"><span className="eyebrow">{t.accountEyebrow}</span><h1>{t.unverifiedTitle}</h1><p>{t.unverifiedDesc}</p></div><Link href={`/sign-in/verify-email-address?returnTo=${encodeURIComponent("/profile")}`} className="button-primary">{t.continueVerification}</Link></main></Layout>;
  const account = snapshot.account;
  const ready = eligibility.allowed && snapshot.state === "ready";
  async function submitAccessReview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setReviewSending(true);
    setReviewError("");
    try {
      await requestAccessReview();
      setReviewReceived(true);
    } catch {
      setReviewError(t.accessReviewError);
    } finally {
      setReviewSending(false);
    }
  }
  return <Layout><main className="page-frame account-main animate-in">
    <div className="page-top"><div><span className="eyebrow">{t.accountEyebrow}</span><h1>{t.accountTitle}</h1><p>{t.accountDesc}</p></div></div>
    <nav className="account-nav" aria-label="Account navigation"><Link href="/account" aria-current="page">{t.account}</Link><Link href="/account/security">{t.security}</Link><Link href="/profile?edit=1">{t.editProfile}</Link></nav>
    <div className="account-grid">
      <section className="surface-card profile-code"><div><span className="card-label">{t.publicCode}</span><div className="public-code">{account.publicCode}</div><p className="code-caption">{t.codeHint}</p></div><span className="card-label">SUFRA · PRIVATE BY DESIGN</span></section>
      <section className="surface-card"><div className="status-row"><span className="status-name">{t.accountState}</span><span className={`status-badge ${account.accountStatus === "stopped" ? "stopped" : ""}`}>{account.accountStatus === "active" ? t.active : t.stopped}</span></div><div className="status-row"><span className="status-name">{t.profileState}</span><span className={`status-badge ${account.profileComplete ? "" : "pending"}`}>{account.profileComplete ? t.complete : t.incomplete}</span></div></section>
    </div>
    <section className="readiness-card"><div><h2>{ready ? t.readyTitle : t.notReadyTitle}</h2><p>{ready ? t.readyDesc : accountMessage(snapshot, eligibility, t)}</p>{!ready && eligibility.reason === "profile_incomplete" && <Link href="/profile" className="inline-nav" style={{ color: "#ffda78", display: "inline-block", marginTop: 12 }}>{t.profileLink}</Link>}
      {account.accountStatus === "stopped" && <form onSubmit={submitAccessReview} className="access-review-form">
        <p>{t.accessReviewHelp}</p>
        {reviewReceived
          ? <p role="status">{t.accessReviewReceived}</p>
          : <button className="form-submit" type="submit" disabled={reviewSending}>{reviewSending ? t.accessReviewSending : t.accessReview}</button>}
        {reviewError && <p className="form-error" role="alert">{reviewError}</p>}
      </form>}
    </div><span className="readiness-mark" aria-hidden="true">{ready ? "✓" : "·"}</span></section>
  </main></Layout>;
}

function SecurityPage() {
  const t = useCopy();
  const { user, isLoaded } = useUser();
  const { required: passwordSetupRequired, setRequired: setPasswordSetupRequired } = useContext(PasswordSetupContext);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  if (!isLoaded) return <SkeletonPage />;
  const passwordEnabled = Boolean(user?.passwordEnabled);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setMessage("");
    if (password !== confirmPassword) { setError(t.passwordMismatch); return; }
    if (!user) { setError(t.passwordError); return; }
    setSaving(true);
    rememberReturnTo(window.localStorage, "/account/security", window.location.origin);
    try {
      await user.updatePassword({ newPassword: password });
      clearReturnTo(window.localStorage);
      setPasswordSetupRequired(false);
      setSaved(true); setMessage(t.passwordSaved); setPassword(""); setConfirmPassword("");
    } catch { setError(t.passwordError); } finally { setSaving(false); }
  }
  return <Layout><main className="page-frame account-main animate-in">
    <div className="page-top"><div><span className="eyebrow">{t.accountEyebrow}</span><h1>{t.securityTitle}</h1><p>{t.securityDesc}</p></div></div>
      <nav className="account-nav" aria-label="Account navigation">{!passwordSetupRequired && <Link href="/account">{t.account}</Link>}<Link href="/account/security" aria-current="page">{t.security}</Link></nav>
    <section className="surface-card security-card">
      <h2>{t.securityTitle}</h2><p>{t.googleFirst}</p>
      {passwordEnabled || saved ? <div className="notice-recovery" role="status">{saved ? t.passwordSaved : t.passwordEnabled}</div> : <form onSubmit={submit}>
        {message && <div className="notice-recovery" role="status">{message}</div>}
        {error && <div className="form-error" role="alert">{error}</div>}
        <div className="field-stack"><label htmlFor="new-password">{t.passwordLabel}</label><input id="new-password" className="text-input" type="password" autoComplete="new-password" minLength={15} required value={password} onChange={(event) => setPassword(event.target.value)} /><span className="field-help">{t.passwordHelp}</span></div>
        <div className="field-stack"><label htmlFor="confirm-password">{t.confirmPasswordLabel}</label><input id="confirm-password" className="text-input" type="password" autoComplete="new-password" minLength={15} required value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} /></div>
        <button className="form-submit" type="submit" disabled={saving || password.length < 15 || confirmPassword.length < 15}>{saving ? t.savingPassword : t.addPassword}</button>
      </form>}
      {!passwordSetupRequired && <p><Link className="inline-nav" href="/account">{t.backAccount}</Link></p>}
    </section>
  </main></Layout>;
}

function PasswordSetupGate({ children }: { children: ReactNode }) {
  const { user, isLoaded } = useUser();
  const { required, setRequired } = useContext(PasswordSetupContext);
  const [path] = useLocation();

  useEffect(() => {
    if (isLoaded && user?.passwordEnabled && required) setRequired(false);
  }, [isLoaded, required, setRequired, user?.passwordEnabled]);

  if (!required) return <>{children}</>;
  if (!isLoaded) return <SkeletonPage />;
  if (user && !user.passwordEnabled && path !== "/account/security") {
    return <Redirect to="/account/security" />;
  }
  return <>{children}</>;
}

function SsoCallbackPage() {
  const t = useCopy();
  const [, navigate] = useLocation();
  const { isLoaded, isSignedIn } = useAuth();
  const handledRef = useRef(false);
  const destination = getReturnTo(
    new URLSearchParams(window.location.search).get("returnTo"),
    window.localStorage,
    window.location.origin,
  );
  const completionUrl = `${window.location.origin}${basePath}/auth/complete?returnTo=${encodeURIComponent(destination)}`;
  const isGooglePopup = new URLSearchParams(window.location.search).get("sufraGooglePopup") === "1";

  const finishNavigation = useCallback((url: string) => {
    if (handledRef.current) return;
    handledRef.current = true;

    if (!isGooglePopup) {
      if (/^https?:\/\//.test(url)) window.location.href = url;
      else navigate(stripBase(url));
      return;
    }

    const nonce = typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random()}`;
    const message = { type: "sufra-google-sign-in-complete", redirectUrl: url, nonce };
    const channel = typeof BroadcastChannel === "undefined"
      ? null
      : new BroadcastChannel("sufra-google-sign-in");
    let settled = false;

    const cleanup = () => {
      window.removeEventListener("message", handleAck);
      channel?.removeEventListener("message", handleAck);
      channel?.close();
    };

    const handleAck = (event: MessageEvent) => {
      if (event.origin && event.origin !== window.location.origin) return;
      if (event.data?.type !== "sufra-google-sign-in-ack" || event.data?.nonce !== nonce) return;
      if (settled) return;
      settled = true;
      window.clearTimeout(fallbackTimer);
      cleanup();
      window.close();
    };

    window.addEventListener("message", handleAck);
    channel?.addEventListener("message", handleAck);

    try {
      window.opener?.postMessage(message, window.location.origin);
    } catch {
      // BroadcastChannel below provides a same-origin fallback when the opener is isolated.
    }
    channel?.postMessage(message);

    // If the opener is in a cross-site partitioned iframe (e.g. preview pane) and COOP
    // severed window.opener, no ack will arrive. Navigate this window directly instead of
    // closing it so the user lands in the signed-in app rather than stuck on /sign-in.
    const fallbackTimer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      window.location.assign(url);
    }, 350);
  }, [isGooglePopup, navigate]);

  useEffect(() => {
    if (!isLoaded || !isSignedIn || handledRef.current) return;
    const timer = window.setTimeout(() => {
      if (!handledRef.current) {
        finishNavigation(completionUrl);
      }
    }, 400);
    return () => window.clearTimeout(timer);
  }, [completionUrl, finishNavigation, isLoaded, isSignedIn]);

  return <Layout><main className="page-frame profile-layout">
    <div className="surface-card"><p>{t.loading}</p>
      <HandleSSOCallback
        navigateToApp={({ decorateUrl }) => {
          finishNavigation(decorateUrl(completionUrl));
        }}
        navigateToSignIn={() => navigate("/sign-in")}
        navigateToSignUp={() => navigate("/sign-up")}
      />
    </div>
  </main></Layout>;
}

function AfterAuthRedirect() {
  const [, navigate] = useLocation();
  const { user, isLoaded } = useUser();
  const [error, setError] = useState<unknown>(null);
  const t = useCopy();
  useEffect(() => {
    if (!isLoaded || !user) return;
    const destination = getReturnTo(
      new URLSearchParams(window.location.search).get("returnTo"),
      window.localStorage,
      window.location.origin,
    );
    const pendingDestination = getReturnTo(
      null,
      window.localStorage,
      window.location.origin,
    );
    getAccount().then((snapshot) => {
      if (snapshot.state === "unverified") {
        navigate(`/sign-up/verify-email-address?returnTo=${encodeURIComponent(`/profile?returnTo=${encodeURIComponent(destination)}`)}`);
      } else if (snapshot.state === "profile_incomplete") {
        navigate(`/profile?returnTo=${encodeURIComponent(destination)}`);
      } else {
        clearReturnTo(window.localStorage);
        navigate(resolvePasswordSetupReturn(
          destination,
          Boolean(user.passwordEnabled),
          pendingDestination,
        ));
      }
    }).catch(setError);
  }, [navigate, isLoaded, user?.id, user?.passwordEnabled]);
  if (error instanceof ApiError && error.code === "account_recovery_required") return <Layout><main className="page-frame profile-layout"><RecoveryNotice /></main></Layout>;
  if (error) return <Layout><main className="page-frame profile-layout"><ErrorPanel message={t.somethingWrong} retry={() => window.location.reload()} /></main></Layout>;
  return <SkeletonPage />;
}

function SignedInRedirect() {
  const { isLoaded } = useUser();
  if (!isLoaded) return <SkeletonPage />;
  return <AfterAuthRedirect />;
}

function ClerkProviderWithRoutes({
  language,
  setLanguage,
}: {
  language: Language;
  setLanguage: (language: Language) => void;
}) {
  const [, setLocation] = useLocation();

  return <ClerkProvider
    publishableKey={clerkPubKey}
    proxyUrl={clerkProxyUrl}
    appearance={{
      theme: shadcn,
      options: {
        logoPlacement: "inside",
        logoLinkUrl: basePath || "/",
        logoImageUrl: `${window.location.origin}${basePath}/sufra-logo.svg`,
        socialButtonsPlacement: "top",
        socialButtonsVariant: "blockButton",
      },
      variables: {
        colorPrimary: "#204c44",
        colorForeground: "#403a2e",
        colorMutedForeground: "#6b5e4c",
        colorDanger: "#8a3b12",
        colorBackground: "#fffefa",
        colorInput: "#fffdf2",
        colorInputForeground: "#403a2e",
        colorNeutral: "#403a2e",
        fontFamily: language === "ar" ? "IBM Plex Sans Arabic" : "Outfit",
        borderRadius: "16px",
      },
      elements: {
        rootBox: { width: "100%", display: "flex", justifyContent: "center" },
        cardBox: {
          width: "100%",
          maxWidth: "430px",
          backgroundColor: "#fffefa",
          borderRadius: "24px",
          overflow: "hidden",
          boxShadow: "0 18px 50px rgba(64, 58, 46, 0.09)",
        },
        card: { backgroundColor: "transparent", border: "0", boxShadow: "none" },
        footer: { backgroundColor: "transparent", border: "0", boxShadow: "none" },
        headerTitle: { color: "#403a2e", fontWeight: 700 },
        headerSubtitle: { color: "#6b5e4c" },
        socialButtonsBlockButtonText: { color: "#403a2e", fontWeight: 600 },
        socialButtonsBlockButton: {
          backgroundColor: "#ffffff",
          border: "1px solid #e8e0d0",
          borderRadius: "12px",
        },
        formFieldLabel: { color: "#403a2e", fontWeight: 600 },
        formFieldInput: {
          backgroundColor: "#fffdf2",
          borderColor: "#d6cbb5",
          borderRadius: "12px",
          color: "#403a2e",
        },
        formButtonPrimary: {
          backgroundColor: "#204c44",
          borderRadius: "12px",
          color: "#fffdf2",
          fontWeight: 700,
        },
        footerActionText: { color: "#6b5e4c" },
        footerActionLink: { color: "#204c44", fontWeight: 700 },
        dividerText: { color: "#8c7f6b" },
        formFieldSuccessText: { color: "#204c44" },
        alertText: { color: "#403a2e" },
        logoBox: { padding: "4px" },
        logoImage: { maxHeight: "36px" },
        alert: { borderRadius: "12px" },
        otpCodeFieldInput: { borderRadius: "10px" },
        formFieldRow: { marginBottom: "16px" },
        main: { gap: "16px" },
      },
    }}
    localization={language === "ar" ? arSA : enUS}
    signInUrl={`${basePath}/sign-in`}
    signUpUrl={`${basePath}/sign-up`}
    routerPush={(to) => setLocation(stripBase(to))}
    routerReplace={(to) => setLocation(stripBase(to), { replace: true })}
  >
    <PasswordSetupGate>
    <Switch>
      <Route path="/">
        <Show when="signed-in"><AfterAuthRedirect /></Show>
        <Show when="signed-out"><HomePage /></Show>
      </Route>
      <Route path="/sign-in/sso-callback"><SsoCallbackPage /></Route>
      <Route path="/sign-in/*?">
        <Show when="signed-in"><SignedInRedirect /></Show>
        <Show when="signed-out"><AuthPage mode="sign-in" /></Show>
      </Route>
      <Route path="/sign-up/*?">
        <Show when="signed-in"><SignedInRedirect /></Show>
        <Show when="signed-out"><AuthPage mode="sign-up" /></Show>
      </Route>
      <Route path="/auth/complete/*?"><AfterAuthRedirect /></Route>
      <Route path="/rahman-tables"><Redirect to="/offers?type=rahman" /></Route>
      <Route path="/offers/:listingId"><RahmanTableDetail language={language} setLanguage={setLanguage} /></Route>
      <Route path="/overview">
        <Show when="signed-in"><OverviewShell language={language} setLanguage={setLanguage} activeView="explore" basePath={basePath} /></Show>
        <Show when="signed-out"><Redirect to={`/sign-in?returnTo=${encodeURIComponent(`/overview${window.location.search}${window.location.hash}`)}`} /></Show>
      </Route>
      <Route path="/offers">
        <Show when="signed-in"><OverviewShell language={language} setLanguage={setLanguage} activeView="explore" basePath={basePath} /></Show>
        <Show when="signed-out"><PublicOffersPage language={language} setLanguage={setLanguage} /></Show>
      </Route>
      <Route path="/bookings">
        <Show when="signed-in"><OverviewShell language={language} setLanguage={setLanguage} activeView="bookings" basePath={basePath} /></Show>
        <Show when="signed-out"><Redirect to={`/sign-in?returnTo=${encodeURIComponent(`/bookings${window.location.search}${window.location.hash}`)}`} /></Show>
      </Route>
      <Route path="/requests">
        <Show when="signed-in"><OverviewShell language={language} setLanguage={setLanguage} activeView="bookings" basePath={basePath} /></Show>
        <Show when="signed-out"><Redirect to={`/sign-in?returnTo=${encodeURIComponent(`/requests${window.location.search}${window.location.hash}`)}`} /></Show>
      </Route>
      <Route path="/host-inbox">
        <Show when="signed-in"><OverviewShell language={language} setLanguage={setLanguage} activeView="inbox" basePath={basePath} /></Show>
        <Show when="signed-out"><Redirect to={`/sign-in?returnTo=${encodeURIComponent(`/host-inbox${window.location.search}${window.location.hash}`)}`} /></Show>
      </Route>
      <Route path="/messages">
        <Show when="signed-in"><OverviewShell language={language} setLanguage={setLanguage} activeView="chat" basePath={basePath} /></Show>
        <Show when="signed-out"><Redirect to={`/sign-in?returnTo=${encodeURIComponent(`/messages${window.location.search}${window.location.hash}`)}`} /></Show>
      </Route>
      <Route path="/publish">
        <Show when="signed-in"><OverviewShell language={language} setLanguage={setLanguage} activeView="publish" basePath={basePath} /></Show>
        <Show when="signed-out"><Redirect to={`/sign-in?returnTo=${encodeURIComponent(`/publish${window.location.search}${window.location.hash}`)}`} /></Show>
      </Route>
      <Route path="/review">
        <Show when="signed-in"><OverviewShell language={language} setLanguage={setLanguage} activeView="review" basePath={basePath} /></Show>
        <Show when="signed-out"><Redirect to={`/sign-in?returnTo=${encodeURIComponent(`/review${window.location.search}${window.location.hash}`)}`} /></Show>
      </Route>
      <Route path="/profile">
        <Show when="signed-in"><ProfilePage /></Show>
        <Show when="signed-out"><Redirect to={`/sign-in?returnTo=${encodeURIComponent(`/profile${window.location.search}`)}`} /></Show>
      </Route>
      <Route path="/account/security">
        <Show when="signed-in"><SecurityPage /></Show>
        <Show when="signed-out"><Redirect to={`/sign-in?returnTo=${encodeURIComponent("/account/security")}`} /></Show>
      </Route>
      <Route path="/account">
        <Show when="signed-in"><AccountPage /></Show>
        <Show when="signed-out"><Redirect to={`/sign-in?returnTo=${encodeURIComponent("/account")}`} /></Show>
      </Route>
      <Route><Layout><main className="page-frame profile-layout"><h1>404</h1><p>Page not found.</p><Link href="/" className="inline-nav">{copy.en.backHome}</Link></main></Layout></Route>
    </Switch>
    </PasswordSetupGate>
  </ClerkProvider>;
}

export default function App() {
  const [language, setLanguage] = useState<Language>(() => (navigator.language || "").toLowerCase().startsWith("ar") ? "ar" : "en");
  const [passwordSetupRequired, setPasswordSetupRequiredState] = useState(
    () => {
      const linkRequiresPasswordSetup =
        new URLSearchParams(window.location.search).get("passwordSetup") === "1";
      const required = linkRequiresPasswordSetup ||
        window.localStorage.getItem(PASSWORD_SETUP_PENDING_KEY) === "true";
      if (linkRequiresPasswordSetup) {
        window.localStorage.setItem(PASSWORD_SETUP_PENDING_KEY, "true");
        rememberReturnTo(window.localStorage, "/account/security", window.location.origin);
      }
      return required;
    },
  );
  const setPasswordSetupRequired = useCallback((required: boolean) => {
    setPasswordSetupRequiredState(required);
    if (required) window.localStorage.setItem(PASSWORD_SETUP_PENDING_KEY, "true");
    else window.localStorage.removeItem(PASSWORD_SETUP_PENDING_KEY);
  }, []);
  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = language === "ar" ? "rtl" : "ltr";
    document.title = language === "ar"
      ? "سُفرة — مشاركة الإفطار والوجبات في رمضان"
      : "Sufra سُفرة — Ramadan Iftar & Meal Sharing";
  }, [language]);
  return <LanguageContext.Provider value={{ language, setLanguage }}>
    <PasswordSetupContext.Provider value={{ required: passwordSetupRequired, setRequired: setPasswordSetupRequired }}>
      <WouterRouter base={basePath}>
        <ClerkProviderWithRoutes language={language} setLanguage={setLanguage} />
      </WouterRouter>
    </PasswordSetupContext.Provider>
  </LanguageContext.Provider>;
}
