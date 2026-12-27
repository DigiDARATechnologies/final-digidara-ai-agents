import { autoChatTitle, nextChatTitle, type AgentStates } from "./lib/chatTitles";
import { lazy, Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Logo } from "./components/Logo";
import type { Agent, Chat, ChatMessage, ChatOption, User, View } from "./types";
import { DEFAULT_AGENT, CANNED_REPLIES, findAgent, findAgentByBackendName } from "./data/agents";
import { mergeAccountChats, newChatId, nowStr, removeLegacyAptitudeLanguagePrompt, useChats } from "./hooks/useChats";
import { useAgentStatePersistence } from "./hooks/useAgentStatePersistence";
import {
  handleCapstoneText,
  capstonePendingFiles,
  createInitialCapstoneState,
  initialCapstoneMessage,
  mergeCapstoneFiles,
  regradeMessage,
  reopenForRegrade,
  submitCapstoneFiles,
  VIVA_PROCTOR_END_ACTION,
  VIVA_TIME_UP_ACTION,
  type CapstoneFlowState,
} from "./lib/capstoneFlow";
import {
  handleCodeForgeText,
  openCodeForgeChat,
  openCodeForgeProblem,
  problemListScope,
  enterAssessment,
  runCodeForgeCode,
  submitCodeForgeCode,
  startProctoredAssessment,
  codeforgeProctorRef,
  codeforgeGuardActive,
  keepLiveProctoring,
  CODEFORGE_PROCTOR_END_ACTION,
  type CodeForgeFlowState,
} from "./lib/codeforgeFlow";
import { handleAptitudeText, createInitialAptitudeState, openAptitudeChat, type AptitudeFlowState } from "./lib/aptitudeFlow";
import type { PracticeContext } from "./lib/companyPractice";
import {
  handleCommunicationText,
  openCommunicationChat,
  MENU_OPTIONS as COMMUNICATION_MENU_OPTIONS,
  type CommunicationFlowState,
} from "./lib/communicationFlow";
import LandingPage from "./components/LandingPage";
import LoginOverlay, { GOOGLE_OAUTH_CONSENT_KEY } from "./components/LoginOverlay";
import VerifyEmailScreen from "./components/VerifyEmailScreen";
import TeamMessagesPopup from "./components/TeamMessagesPopup";
import OnboardingScreen from "./components/OnboardingScreen";
import { deleteMyAvatar, fetchLearnerSummary, fetchMyAvatar, fetchReadiness, saveMyAvatar, type LearnerSummary } from "./lib/learnerApi";
import { interpretTurn, type ConductorDecision } from "./lib/conductorApi";
import { onLearnerContextRefreshed, setLearnerContext } from "./lib/learnerContext";
import { onSessionSwitched, sessionToken, setSessionToken } from "./lib/session";
import { setCollegeAgents } from "./lib/collegeAgents";
import { useCollege } from "./hooks/useCollege";
import { useCollegeTheme } from "./hooks/useCollegeTheme";
import CollegeNotFound from "./components/CollegeNotFound";
import CollegeJoinPrompt from "./components/CollegeJoinPrompt";
import RatingPrompt from "./components/RatingPrompt";
import { fetchBillingSummary } from "./lib/billingApi";
import Sidebar from "./components/Sidebar";
import Topbar from "./components/Topbar";
import { buildPendingNotifications, regradeNotifications } from "./lib/notifications";
import StoreView from "./components/StoreView";
import NewChatLanding from "./components/NewChatLanding";
import BossAssistant from "./components/BossAssistant";
// Screens most visits never open load on first use, so the first page load is smaller.
const ReadinessView = lazy(() => import("./components/ReadinessView"));
const OrganizationView = lazy(() => import("./components/OrganizationView"));
const Leaderboard = lazy(() => import("./components/Leaderboard"));
const LearningDashboard = lazy(() => import("./components/LearningDashboard"));
const MyAssessments = lazy(() => import("./components/MyAssessments"));
const Courses = lazy(() => import("./components/learn/CoursesHome"));
const CompanyPrep = lazy(() => import("./components/learn/CompanyPrep"));
const HelpPage = lazy(() => import("./components/HelpPage"));
const ProfileView = lazy(() => import("./components/ProfileView"));
const AgentDashboard = lazy(() => import("./components/AgentDashboard"));
const CodeForgeDashboard = lazy(() => import("./components/CodeForgeDashboard"));
const AptitudeDashboard = lazy(() => import("./components/AptitudeDashboard"));
const CommunicationDashboard = lazy(() => import("./components/CommunicationDashboard"));
const ResumeBuilderDashboard = lazy(() => import("./components/ResumeBuilderDashboard"));
const JobFetchDashboard = lazy(() => import("./components/JobFetchDashboard"));
const AdminShell = lazy(() => import("./components/AdminShell"));
import SharedLinkView from "./components/SharedLinkView";
import { linkFromPath, rememberPendingLink, takePendingLink, type SharedLink } from "./lib/linkPaths";
import ChatView from "./components/ChatView";
import SettingsModal from "./components/SettingsModal";
import LowPointsModal from "./components/LowPointsModal";
import { useLowPointsPrompt } from "./hooks/useLowPointsPrompt";
import CodeForgePlayground from "./components/CodeForgePlayground";
import CodeForgeProblemSet from "./components/CodeForgeProblemSet";
import { applyAppearance, loadAppearance, saveAppearance } from "./lib/appearance";
import { avatarThumb, loadProfilePrefs, saveProfilePrefs, type ProfilePrefs } from "./lib/profilePrefs";

/** Sends the profile picture (and a 64px copy for lists) to the server. */
async function uploadAvatar(image: string): Promise<void> {
  try {
    await saveMyAvatar(image, await avatarThumb(image));
  } catch {
    // Kept in this browser; the next sign-in tries again.
  }
}
import Toast from "./components/Toast";
import SaveIndicator from "./components/SaveIndicator";
import AptitudePracticePanel from "./components/AptitudePracticePanel";
import MockInterviewPanel from "./components/MockInterviewPanel";
import CapstoneVivaPanel from "./components/CapstoneVivaPanel";
import ProctorGate from "./components/ProctorGate";
import AssessmentGate from "./components/AssessmentGate";
import { markFreshSession, mockInterviewProctored, setAssessmentLaunch, vivaProctored, type AssessmentStart } from "./lib/proctoring";
import KnowledgeTestView from "./components/KnowledgeTestView";
import type { ProctoredAgent, ProctorState } from "./lib/proctorApi";
import AgentDetailsModal from "./components/AgentDetailsModal";
import { checkCapstoneHealth, fetchRegradeOffers, type RegradeOffer } from "./lib/capstoneApi";
import { checkCodeForgeHealth } from "./lib/codeforgeApi";
import { checkAptitudeHealth } from "./lib/aptitudeApi";
import { checkCommunicationHealth, getDailyChallengeToday, previewCommunicationAudio, transcribeCommunicationAudio } from "./lib/communicationApi";
import { checkResumeBuilderHealth } from "./lib/resumeBuilderApi";
import { createInitialResumeBuilderState, handleResumeBuilderText, importResumeBuilderFile, isResumeChangeRequest, openResumeBuilderChat, type ResumeBuilderFlowState } from "./lib/resumeBuilderFlow";
import { checkCertificateAgentHealth } from "./lib/certificateAgentApi";
import { createInitialCertificateState, handleCertificateText, openCertificateChat, type CertificateFlowState } from "./lib/certificateAgentFlow";
import { checkJobFetchHealth, clearJobConversations, deleteJobConversation } from "./lib/jobFetchApi";
import { createInitialMockInterviewState, FINALIZE_REVEAL_ACTION, handleMockInterviewResume, handleMockInterviewText, MOCK_INTERVIEW_CLOSING_PROMPT, MOCK_INTERVIEW_OPENING_PROMPT, openMockInterviewChat, startWeakSkillsPracticeState, type MockInterviewAnswerTiming, type MockInterviewFlowState } from "./lib/mockInterviewFlow";
import { startMockInterview } from "./lib/mockInterviewApi";
import { handleJobFetchText, openJobFetchChat, safeJobApplyUrl, submitJobFetchResume, type JobFetchFlowState } from "./lib/jobFetchFlow";
import { deleteMyAccount, exportMyData, fetchMe, googleAuth, login as loginApi, normalizeAuthError, signup as signupApi, type AuthUser } from "./lib/authApi";
import { OutOfPointsError, routeMessage, routeMessageStream, transcribeGeneralAudio, type RouteResult, type RouteTurn } from "./lib/orchestratorApi";
import { isVoiceConversationOpen, startVoiceGreeting } from "./lib/voiceReply";
import { unlockSpeechSynthesis } from "./lib/browserSpeech";

type OpenMenu = "user" | "notif" | null;

const SESSION_SWITCH_KEY = "digidara_session_switched";
const GOOGLE_OAUTH_CALLBACK_PATH = "/auth/google/callback";
const GOOGLE_OAUTH_STATE_KEY = "digidara_google_oauth_state";
const isGoogleOAuthCallback = () => window.location.pathname === GOOGLE_OAUTH_CALLBACK_PATH;

/** Tells the speech model the language, and nothing about the words expected. Giving
 * it the sentence made it fill in words the learner never said, and "hear" the
 * sentence in silence, so they scored for words they did not speak. */
const PRONUNCIATION_HINT = "A learner is practising English pronunciation.";

interface ProctorWrap {
  key: string; agentName: ProctoredAgent; refId: string; sessionId?: string; label: string; onTerminate: () => void;
  onSession?: (state: ProctorState) => void;
}

function loadUser(): User | null {
  const saved = JSON.parse(localStorage.getItem("digidara_user") || "null") as User | null;
  return saved?.id ? saved : null;
}

function loadToken(): string | null {
  return sessionToken();
}

function toUser(authUser: AuthUser): User {
  const name = authUser.name || "User";
  return {
    id: authUser.id, name, email: authUser.email, mobile: authUser.mobile ?? "", initial: (name[0] || "U").toUpperCase(),
    isAdmin: authUser.is_admin, needsEmailVerification: Boolean(authUser.verification_required),
  };
}



type Theme = "dark" | "light";

/** Shown for the moment a screen's code is still arriving (see the lazy imports above). */
function ScreenLoading() {
  return <div className="pv-page" role="status" aria-live="polite"><div className="pv-inner"><p className="rd-muted">Loading…</p></div></div>;
}

// A tab the learner came back to shows the account's chats at most this often.
const CHAT_REFRESH_MS = 60_000;

export default function App() {
  // SkillDARA has one theme: light (white). There is no dark mode to switch to.
  const theme: Theme = "light";
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try { localStorage.removeItem("digidara_theme_v2"); } catch { /* storage unavailable */ }
  }, [theme]);
  const [appearance, setAppearance] = useState(loadAppearance);
  useEffect(() => {
    applyAppearance(appearance);
    saveAppearance(appearance);
  }, [appearance]);
  const [user, setUser] = useState<User | null>(() => loadUser());
  // Phase 2: target role, skills, degree and per-agent levels. Loaded once
  // the account is verified; null while loading, or if the server does not
  // answer -- then onboarding is skipped rather than locking the learner out.
  const [learnerSummary, setLearnerSummary] = useState<LearnerSummary | null>(null);
  const [learnerLoaded, setLearnerLoaded] = useState(false);
  const learnerUserId = user && !user.needsEmailVerification ? user.id : null;
  useEffect(() => {
    if (!learnerUserId) {
      setLearnerSummary(null);
      setLearnerLoaded(false);
      return;
    }
    let active = true;
    fetchLearnerSummary()
      .then((summary) => { if (active) setLearnerSummary(summary); })
      .catch(() => { if (active) setLearnerSummary(null); })
      .finally(() => { if (active) setLearnerLoaded(true); });
    return () => { active = false; };
  }, [learnerUserId]);
  // Every agent's chat flow reads the learner's goal and levels from here.
  useEffect(() => { setLearnerContext(learnerSummary); }, [learnerSummary]);
  // Agents the student's college turned off stay out of sight (staff see all).
  useEffect(() => {
    const membership = learnerSummary?.membership;
    setCollegeAgents(membership?.role === "member" ? membership.organization.enabled_agents : null);
  }, [learnerSummary]);
  // An agent refreshed the learner's levels (e.g. Coding unlocked Hard).
  useEffect(() => onLearnerContextRefreshed(setLearnerSummary), []);
  // Signed-out visitors land on the public home page; "Login" swaps to the
  // existing login screen and mirrors it in the URL (/login) so it is linkable.
  // A link Boss made (a shared chat, a certificate download): kept until the
  // visitor is signed in, then opened; signed out, they are asked to sign in.
  const [initialLink] = useState(() => {
    const link = linkFromPath(window.location.pathname);
    if (link) {
      rememberPendingLink(link);
      window.history.replaceState({}, "", "/");
    }
    return link;
  });
  const [sharedLink, setSharedLink] = useState<SharedLink | null>(null);
  const [knowledgeRun, setKnowledgeRun] = useState<{ sessionId: string; title: string } | null>(null);
  const [showLogin, setShowLogin] = useState(() => window.location.pathname === "/login" || initialLink !== null);
  useEffect(() => {
    const onPop = () => setShowLogin(window.location.pathname === "/login");
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  function openLogin() {
    window.history.pushState({}, "", "/login");
    setShowLogin(true);
  }
  function closeLogin() {
    window.history.pushState({}, "", "/");
    setShowLogin(false);
  }
  const [googleAuthPending, setGoogleAuthPending] = useState(() => isGoogleOAuthCallback());
  const [view, setView] = useState<View>("chat");
  const [learningHubTarget, setLearningHubTarget] = useState<{ course: string; lesson: string } | null>(null);
  const [activeTab, setActiveTab] = useState("All");
  const [searchTerm, setSearchTerm] = useState("");
  const [currentChatId, setCurrentChatId] = useState<string | null>(null);
  const [newChatPending, setNewChatPending] = useState(true);
  const [chats, setChats] = useState<Chat[]>([]);
  const [capstoneStates, setCapstoneStates] = useState<Record<string, CapstoneFlowState>>({});
  const [codeforgeStates, setCodeforgeStates] = useState<Record<string, CodeForgeFlowState>>({});
  // The latest Coding Practice states, for the proctoring screen's callbacks.
  const codeforgeStatesRef = useRef(codeforgeStates);
  codeforgeStatesRef.current = codeforgeStates;
  // Assessments whose first problem is being opened now that the camera is on.
  const assessmentsOpening = useRef(new Set<number>());
  const [aptitudeStates, setAptitudeStates] = useState<Record<string, AptitudeFlowState>>({});
  const [communicationStates, setCommunicationStates] = useState<Record<string, CommunicationFlowState>>({});
  const commRequestSeqRef = useRef<Record<string, number>>({});
  const [resumeBuilderStates, setResumeBuilderStates] = useState<Record<string, ResumeBuilderFlowState>>({});
  const [certificateStates, setCertificateStates] = useState<Record<string, CertificateFlowState>>({});
  const certificateStatesRef = useRef(certificateStates);
  const [mockInterviewStates, setMockInterviewStates] = useState<Record<string, MockInterviewFlowState>>({});
  const mockInterviewInFlightRef = useRef<Record<string, boolean>>({});
  const [mockInterviewPendingFiles, setMockInterviewPendingFiles] = useState<Record<string, File | null>>({});
  const [jobFetchStates, setJobFetchStates] = useState<Record<string, JobFetchFlowState>>({});
  const [jobFetchPendingFiles, setJobFetchPendingFiles] = useState<Record<string, File | null>>({});
  const [dashboardOpen, setDashboardOpen] = useState(false);
  const [capstoneOnline, setCapstoneOnline] = useState(false);
  const [regradeOffers, setRegradeOffers] = useState<RegradeOffer[]>([]);
  const [codeforgeOnline, setCodeforgeOnline] = useState(false);
  const [aptitudeOnline, setAptitudeOnline] = useState(false);
  const [communicationOnline, setCommunicationOnline] = useState(false);
  const [resumeBuilderOnline, setResumeBuilderOnline] = useState(false);
  const [certificateOnline, setCertificateOnline] = useState(false);
  const [jobFetchOnline, setJobFetchOnline] = useState(false);
  const [certificateSecondsLeft, setCertificateSecondsLeft] = useState<number | null>(null);
  const [dailyChallengeStatus, setDailyChallengeStatus] = useState<"pending" | "completed">("pending");
  const [codeBusy, setCodeBusy] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(() => window.matchMedia("(max-width: 760px)").matches);
  useEffect(() => {
    const query = window.matchMedia("(max-width: 760px)");
    const onChange = (e: MediaQueryListEvent) => { setIsMobile(e.matches); if (!e.matches) setMobileOpen(false); };
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);
  const [settingsOpen, setSettingsOpen] = useState(false);
  useEffect(() => { setMobileOpen(false); }, [view, currentChatId, newChatPending, settingsOpen]);
  const [settingsTab, setSettingsTab] = useState<"general" | "billing" | "usage" | "agent-chats">("general");
  // The plan picked in the low-points popup, highlighted when Billing opens.
  const [billingPlanId, setBillingPlanId] = useState<string | null>(null);
  // "Buy points" popup when the balance runs low or out (signed-in users only).
  const lowPoints = useLowPointsPrompt(!!user);
  const [planName, setPlanName] = useState("Free");
  const [profilePrefs, setProfilePrefs] = useState<ProfilePrefs>({});
  const [playgroundOpen, setPlaygroundOpen] = useState(false);
  const [problemSetOpen, setProblemSetOpen] = useState(false);
  /** The course and technology the problem list opens on. */
  const [problemSetScope, setProblemSetScope] = useState<{ courseSlug?: string; technologySlug?: string }>({});
  const [selectedAgent, setSelectedAgent] = useState<Agent | null>(null);
  const [openMenu, setOpenMenu] = useState<OpenMenu>(null);
  const [openChatMenuId, setOpenChatMenuId] = useState<string | null>(null);
  const [glowOn, setGlowOn] = useState(true);
  const [typing, setTyping] = useState(false);
  const [toastMsg, setToastMsg] = useState("");
  const [toastShow, setToastShow] = useState(false);
  const toastTimer = useRef<number | undefined>(undefined);
  const replyTimer = useRef<number | undefined>(undefined);
  const aptitudeTimeoutSubmissions = useRef(new Set<string>());
  const certificateAnswersInFlight = useRef(0);
  const [proctorSlot, setProctorSlot] = useState<HTMLElement | null>(null);
  const aptitudeFinalizedAttempts = useRef(new Set<string>());
  const aptitudeInFlightRef = useRef<Record<string, boolean>>({});
  // A timeout belongs to a particular question, not an entire session. A
  // single session contains 30 questions, each with its own three minutes.
  const certificateTimeoutQuestionRef = useRef<string | null>(null);
  const certificateTabFailureSessionRef = useRef<string | null>(null);

  const { loadChats, loadAccountChats, refreshAccountChats, saveChats } = useChats(user?.email);

  // Notifications the student dismissed (remembered per account in this browser).
  const dismissedKey = `digidara_dismissed_notifs:${user?.email ?? ""}`;
  const [dismissedNotifs, setDismissedNotifs] = useState<string[]>([]);
  useEffect(() => {
    try { setDismissedNotifs(JSON.parse(localStorage.getItem(dismissedKey) || "[]")); } catch { setDismissedNotifs([]); }
  }, [dismissedKey]);
  function dismissNotification(key: string) {
    setDismissedNotifs((prev) => {
      const next = [...prev.filter((k) => k !== key), key].slice(-200);
      try { localStorage.setItem(dismissedKey, JSON.stringify(next)); } catch { /* storage unavailable: dismissal lasts until refresh */ }
      return next;
    });
  }

  // A refresh must land back in the chat the student was in, not on the home page.
  const activeChatKey = `digidara_active_chat:${user?.email ?? ""}`;
  const chatRestored = useRef(false);

  // Per-agent conversation progress lives in the database, not browser storage.
  const agentState = useAgentStatePersistence(user?.email, [
    { agentId: "capstone", states: capstoneStates, merge: setCapstoneStates,
      serialize: (state) => { const { docxFile: _docxFile, zipFile: _zipFile, ...saved } = state; return saved; } },
    { agentId: "codeforge", states: codeforgeStates, merge: setCodeforgeStates },
    { agentId: "aptitude", states: aptitudeStates, merge: setAptitudeStates },
    { agentId: "communication", states: communicationStates, merge: setCommunicationStates },
    { agentId: "resume_builder", states: resumeBuilderStates, merge: setResumeBuilderStates },
    { agentId: "certificate", states: certificateStates, merge: setCertificateStates },
    { agentId: "job_fetch", states: jobFetchStates, merge: setJobFetchStates },
  ]);

  // Must run before the `!user` early return below — React requires every
  // render to call the same hooks in the same order, and this one used to
  // live after that return, so it ran only while logged in. Flipping
  // logged-out <-> logged-in changed the hook count mid-flight and crashed
  // the whole tree ("Rendered fewer hooks than expected").
  const dailyChallengeChat = chats.find((c) => c.id === currentChatId) || null;
  const dailyChallengeCommState = dailyChallengeChat ? communicationStates[dailyChallengeChat.id] : undefined;
  useEffect(() => {
    if (!dailyChallengeCommState?.authToken) return;
    let active = true;
    getDailyChallengeToday(dailyChallengeCommState.authToken)
      .then((status) => active && setDailyChallengeStatus(status.all_completed ? "completed" : "pending"))
      .catch(() => active && setDailyChallengeStatus("pending"));
    return () => { active = false; };
  }, [dailyChallengeCommState?.authToken, dailyChallengeCommState?.step, dailyChallengeCommState?.sessionId]);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setToastShow(true);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToastShow(false), 2600);
  }, []);

  // A college's own address (<slug>.skilldara.com or /c/<slug>): its login
  // page, sign-ins handed over from www, and joining it after signing in.
  const { college, offer: collegeOffer, dismissOffer: dismissCollegeOffer, collegeHost, collegeHostName, retryHost } = useCollege(Boolean(user), (result) => {
    const newUser = toUser(result.user);
    setSessionToken(result.access_token);
    localStorage.setItem("digidara_user", JSON.stringify(newUser));
    setUser(newUser);
    setView("chat");
    setNewChatPending(true);
    setCurrentChatId(null);
    showToast(`Welcome, ${newUser.name.split(" ")[0]}!`);
  }, showToast);
  // On the college's own subdomain, the app wears its logo, colour and font.
  const collegeBrand = useCollegeTheme(college);

  // One account per browser: signing in to another account (or signing out)
  // in another tab switches this tab too. It reloads straight away; until
  // then sessionToken() already refuses this tab's old token, so nothing of
  // the old account is saved into the new one.
  useEffect(() => onSessionSwitched((signedOut) => {
    try {
      sessionStorage.setItem(SESSION_SWITCH_KEY, signedOut ? "signed_out" : "switched");
    } catch {
      // Storage blocked: reload without the notice.
    }
    window.location.reload();
  }), []);

  useEffect(() => {
    let reason: string | null = null;
    try {
      reason = sessionStorage.getItem(SESSION_SWITCH_KEY);
      sessionStorage.removeItem(SESSION_SWITCH_KEY);
    } catch {
      return;
    }
    if (reason === "switched") showToast("You signed in with another account in this browser, so this tab switched to it.");
    if (reason === "signed_out") showToast("You signed out in another tab.");
  }, [showToast]);

  // Validate the cached session against the backend once on boot, rather
  // than trusting a stale/tampered localStorage user indefinitely. Skipped
  // on the Google OAuth callback URL — that load is handled by the effect
  // below instead, and there's usually no prior session to validate yet.
  useEffect(() => {
    if (isGoogleOAuthCallback()) return;
    const token = loadToken();
    if (!token) {
      if (user) setUser(null);
      return;
    }
    let active = true;
    fetchMe(token)
      .then((authUser) => {
        if (!active) return;
        const freshUser = toUser(authUser);
        localStorage.setItem("digidara_user", JSON.stringify(freshUser));
        setUser(freshUser);
      })
      .catch(() => {
        if (!active) return;
        setSessionToken(null);
        localStorage.removeItem("digidara_user");
        setUser(null);
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Completes the Google OAuth redirect: exchange the one-time `code` for a
  // real session, verify `state` to guard against CSRF, then clean the URL
  // back to "/" regardless of outcome so a refresh doesn't replay the code
  // (Google authorization codes are single-use).
  useEffect(() => {
    if (!isGoogleOAuthCallback()) return;
    const params = new URLSearchParams(window.location.search);
    const code = params.get("code");
    const state = params.get("state");
    const oauthError = params.get("error");
    const expectedState = sessionStorage.getItem(GOOGLE_OAUTH_STATE_KEY);
    const consent = sessionStorage.getItem(GOOGLE_OAUTH_CONSENT_KEY) === "1";
    sessionStorage.removeItem(GOOGLE_OAUTH_STATE_KEY);
    sessionStorage.removeItem(GOOGLE_OAUTH_CONSENT_KEY);
    window.history.replaceState({}, "", "/");

    if (oauthError) {
      setGoogleAuthPending(false);
      showToast("Google sign-in was cancelled.");
      return;
    }
    if (!code || !state || !expectedState || state !== expectedState) {
      setGoogleAuthPending(false);
      showToast("Google sign-in failed — please try again.");
      return;
    }
    googleAuth(code, consent)
      .then((result) => {
        const newUser = toUser(result.user);
        setSessionToken(result.access_token);
        localStorage.setItem("digidara_user", JSON.stringify(newUser));
        setUser(newUser);
        setView("chat");
        setNewChatPending(true);
        setCurrentChatId(null);
        showToast(`Welcome, ${newUser.name.split(" ")[0]}!`);
      })
      .catch((error) => {
        showToast(`Google sign-in failed: ${normalizeAuthError(error)}`);
      })
      .finally(() => setGoogleAuthPending(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // load this user's chats once they're known
  useEffect(() => {
    let active = true;
    if (user) {
      const localResult = removeLegacyAptitudeLanguagePrompt(loadChats());
      const localChats = localResult.chats;
      setChats(localChats);
      loadAccountChats(localChats).then((accountChats) => {
        if (!active) return;
        if (!accountChats) {
          showToast("Some of your chat history could not load. It is safe; it will load when you come back to this tab.");
          return;
        }
        const accountResult = removeLegacyAptitudeLanguagePrompt(accountChats);
        // Whatever happened while it loaded stays; everything else comes from the account.
        setChats((prev) => {
          const merged = mergeAccountChats(prev, accountResult.chats, localChats);
          // Persist the migration so the obsolete prompt is not restored on the
          // next sign-in or device sync. No other agent history is touched.
          if (accountResult.changed) {
            saveChats(merged, [], false, accountResult.chats.filter((chat, index) => chat !== accountChats[index]).map((chat) => chat.id));
          }
          return merged;
        });
      });
    } else {
      setChats([]);
      setCapstoneStates({});
      setCodeforgeStates({});
      setAptitudeStates({});
      setCommunicationStates({});
      setCertificateStates({});
      setJobFetchStates({});
    }
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.email]);

  // Projects graded before the run fix, with chances to submit them again.
  useEffect(() => {
    if (!user) {
      setRegradeOffers([]);
      return;
    }
    let active = true;
    fetchRegradeOffers().then((offers) => { if (active) setRegradeOffers(offers); }).catch(() => undefined);
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.email]);

  // Back to this tab, or back online: show what the account has now (a chat from
  // another device, or history that could not load earlier).
  useEffect(() => {
    if (!user) return;
    let lastRefresh = Date.now();
    const refresh = () => {
      if (document.visibilityState !== "visible" || Date.now() - lastRefresh < CHAT_REFRESH_MS) return;
      lastRefresh = Date.now();
      let baseline: Chat[] = [];
      setChats((prev) => { baseline = prev; return prev; });
      void refreshAccountChats().then((account) => {
        if (account) setChats((prev) => mergeAccountChats(prev, account, baseline));
      });
    };
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("online", refresh);
    return () => {
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("online", refresh);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.email]);

  useEffect(() => {
    if (!user) return;
    let active = true;
    const updateHealth = () => checkCapstoneHealth().then((online) => { if (active) setCapstoneOnline(online); });
    updateHealth();
    const timer = window.setInterval(updateHealth, 30000);
    return () => { active = false; window.clearInterval(timer); };
  }, [user]);

  useEffect(() => {
    if (!user) return;
    let active = true;
    const updateHealth = () => checkResumeBuilderHealth().then((online) => { if (active) setResumeBuilderOnline(online); });
    updateHealth();
    const timer = window.setInterval(updateHealth, 30000);
    return () => { active = false; window.clearInterval(timer); };
  }, [user]);

  useEffect(() => {
    if (!user) return;
    let active = true;
    const updateHealth = () => checkCertificateAgentHealth().then((online) => { if (active) setCertificateOnline(online); });
    updateHealth();
    const timer = window.setInterval(updateHealth, 30000);
    return () => { active = false; window.clearInterval(timer); };
  }, [user]);

  useEffect(() => {
    if (!user) return;
    let active = true;
    const updateHealth = () => checkJobFetchHealth().then((online) => { if (active) setJobFetchOnline(online); });
    updateHealth();
    const timer = window.setInterval(updateHealth, 30000);
    return () => { active = false; window.clearInterval(timer); };
  }, [user]);

  useEffect(() => {
    if (!user) return;
    let active = true;
    const updateHealth = () => checkAptitudeHealth().then((online) => { if (active) setAptitudeOnline(online); });
    updateHealth(); const timer = window.setInterval(updateHealth, 30000);
    return () => { active = false; window.clearInterval(timer); };
  }, [user]);

  useEffect(() => {
    if (!user) return;
    let active = true;
    const updateHealth = () => checkCodeForgeHealth().then((online) => { if (active) setCodeforgeOnline(online); });
    updateHealth();
    const timer = window.setInterval(updateHealth, 30000);
    return () => { active = false; window.clearInterval(timer); };
  }, [user]);

  useEffect(() => {
    if (!user) return;
    let active = true;
    const updateHealth = () => checkCommunicationHealth().then((online) => { if (active) setCommunicationOnline(online); });
    updateHealth();
    const timer = window.setInterval(updateHealth, 30000);
    return () => { active = false; window.clearInterval(timer); };
  }, [user]);

  useEffect(() => {
    document.body.classList.toggle("glow-off", !glowOn);
  }, [glowOn]);

  useEffect(() => {
    function onDocClick() {
      setOpenMenu(null);
      setOpenChatMenuId(null);
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setSettingsOpen(false);
        setSelectedAgent(null);
        setOpenMenu(null);
        setOpenChatMenuId(null);
      }
    }
    document.addEventListener("click", onDocClick);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("click", onDocClick);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  useEffect(() => () => window.clearTimeout(replyTimer.current), []);

  useEffect(() => {
    const commState = currentChatId ? communicationStates[currentChatId] : undefined;
    if (!user || !commState?.authToken) return;
    let active = true;
    getDailyChallengeToday(commState.authToken)
      .then((status) => active && setDailyChallengeStatus(status.all_completed ? "completed" : "pending"))
      .catch(() => active && setDailyChallengeStatus("pending"));
    return () => { active = false; };
  }, [user, currentChatId, communicationStates]);

  // The standalone certificate UI gives each chat-exam question three
  // minutes. Store an absolute deadline in its persisted flow state so a
  // browser refresh cannot reset the timer.
  useEffect(() => {
    const certState = currentChatId ? certificateStates[currentChatId] : undefined;
    if (!currentChatId || certState?.step !== "awaiting_chat_session" || !certState.sessionId) {
      setCertificateSecondsLeft(null);
      return;
    }

    const sessionId = certState.sessionId;
    const questionKey = `${sessionId}:${certState.currentQuestionIndex ?? 0}`;
    const deadline = certState.questionDeadlineAt ?? Date.now() + 3 * 60 * 1000;
    const tick = () => {
      const secondsLeft = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setCertificateSecondsLeft(secondsLeft);
      if (secondsLeft === 0 && certificateTimeoutQuestionRef.current !== questionKey) {
        certificateTimeoutQuestionRef.current = questionKey;
        sendMessage("Timeout");
      }
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [currentChatId, certificateStates]);

  // Three visibility changes close the attempt. The counter is kept in
  // sessionStorage, so refreshing cannot clear it; the backend receives a
  // terminal failure event and becomes the source of truth for the outcome.
  useEffect(() => {
    const certState = currentChatId ? certificateStates[currentChatId] : undefined;
    if (certState?.step !== "awaiting_chat_session" || !certState.sessionId) return;

    const sessionId = certState.sessionId;
    const storageKey = `digidara_cert_tab_switches_${sessionId}`;
    const onVisibilityChange = () => {
      if (!document.hidden) return;
      const count = Number(sessionStorage.getItem(storageKey) || "0") + 1;
      sessionStorage.setItem(storageKey, String(count));
      if (count >= 3 && certificateTabFailureSessionRef.current !== sessionId) {
        certificateTabFailureSessionRef.current = sessionId;
        sendMessage("force_fail_due_to_tab_switches", undefined, true);
      } else if (count < 3) {
        showToast(`Tab-switch warning ${count}/3. A third switch fails this exam.`);
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => document.removeEventListener("visibilitychange", onVisibilityChange);
  }, [currentChatId, certificateStates]);

  /** Every change starts from the chats as they are now, never from the list of
   * an earlier render: that one can be missing chats. */
  function persistChats(update: (prev: Chat[]) => Chat[], rewrites: string[] = []) {
    setChats((prev) => {
      const next = update(prev);
      saveChats(next, [], false, rewrites);
      return next;
    });
  }

  /** Adds a chat, or replaces it when it is already there. `edited`: the learner
   * edited a message, so the chat may end up shorter than the saved one. */
  function putChat(chat: Chat, edited = false) {
    persistChats((prev) => (prev.some((c) => c.id === chat.id) ? prev.map((c) => (c.id === chat.id ? chat : c)) : [...prev, chat]),
      edited ? [chat.id] : []);
  }

  // Name each agent chat after what it is about once that is known
  // ("Resume · Python Developer", "Python Programming Exam · 76% ✓"), instead
  // of the button text every chat with that agent starts with. A title the
  // user renamed is never touched (lib/chatTitles.ts).
  useEffect(() => {
    const states: AgentStates = {
      aptitude: aptitudeStates, capstone: capstoneStates, certificate: certificateStates, codeforge: codeforgeStates,
      communication: communicationStates, mockInterview: mockInterviewStates, resumeBuilder: resumeBuilderStates,
    };
    const named = (chat: Chat) => {
      const agent = findAgent(chat.agentId);
      const update = nextChatTitle(chat, agent, autoChatTitle(agent, chat.id, states));
      return update ? { ...chat, ...update } : chat;
    };
    if (chats.some((chat) => named(chat) !== chat)) persistChats((prev) => prev.map(named));
    // persistChats is recreated each render; the effect reacts to the data.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chats, aptitudeStates, capstoneStates, certificateStates, codeforgeStates, communicationStates, mockInterviewStates, resumeBuilderStates]);

  function handleRenameChat(chatId: string, title: string) {
    const trimmed = title.trim();
    if (!trimmed) return;
    persistChats((prev) => prev.map((c) => (c.id === chatId ? { ...c, title: trimmed, titleSource: "manual" as const, updatedAt: Date.now() } : c)));
  }

  function handleTogglePinChat(chatId: string) {
    persistChats((prev) => prev.map((c) => (c.id === chatId ? { ...c, pinned: !c.pinned, updatedAt: Date.now() } : c)));
  }

  async function handleDeleteChat(chatId: string) {
    const chat = chats.find((item) => item.id === chatId);
    if (chat && findAgent(chat.agentId)?.kind === "job-fetch") {
      try {
        await deleteJobConversation(chatId);
      } catch (error) {
        showToast(`Could not delete the server-side Job Agent conversation: ${(error as Error).message}`);
        return;
      }
    }
    setChats((prev) => {
      const next = prev.filter((c) => c.id !== chatId);
      saveChats(next, [chatId]);
      return next;
    });
    setResumeBuilderStates((prev) => {
      const next = { ...prev };
      delete next[chatId];
      return next;
    });
    if (currentChatId === chatId) {
      startNewChatLanding();
    }
  }

  async function handleAuthenticate(
    mode: "login" | "signup",
    details: { name: string; email: string; mobile: string; password: string; consent: boolean },
  ): Promise<string | null> {
    const email = details.email.trim().toLowerCase();
    try {
      const result = mode === "signup"
        ? await (async () => {
            const mobile = details.mobile.replace(/[\s()-]/g, "");
            if (!/^\+?\d{8,15}$/.test(mobile)) throw new Error("Enter a valid mobile number with country code.");
            return signupApi(details.name.trim(), email, mobile, details.password, details.consent);
          })()
        : await loginApi(email, details.password);

      const newUser = toUser(result.user);
      setSessionToken(result.access_token);
      localStorage.setItem("digidara_user", JSON.stringify(newUser));
      setUser(newUser);
      // Signed in: the address is the app's own again, not /login (which a
      // bookmark or a refresh would otherwise keep), and signing out later
      // returns to the home page.
      if (window.location.pathname === "/login") window.history.replaceState({}, "", "/");
      setShowLogin(false);
      setView("chat");
      setNewChatPending(true);
      setCurrentChatId(null);
      showToast(`${mode === "signup" ? "Account created" : "Welcome back"}, ${newUser.name.split(" ")[0]}!`);
      return null;
    } catch (error) {
      return normalizeAuthError(error);
    }
  }

  function handleLogout() {
    void agentState.flushNow(); // starts saving before the login token is cleared
    localStorage.removeItem("digidara_user");
    setSessionToken(null);
    setUser(null);
    setCurrentChatId(null);
    setNewChatPending(true);
    setCapstoneStates({});
    setCodeforgeStates({});
    setAptitudeStates({});
    setCommunicationStates({});
    setResumeBuilderStates({});
    setCertificateStates({});
    setDashboardOpen(false);
    setView("chat");
  }

  // DPDP Act 2023 right to access: downloads every piece of personal data
  // the platform holds about the signed-in account as a JSON file.
  async function handleExportMyData() {
    const token = loadToken();
    if (!token) return;
    try {
      const data = await exportMyData(token);
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `digidara-account-data-${new Date().toISOString().slice(0, 10)}.json`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      showToast((error as Error).message || "Could not export your data. Please try again.");
    }
  }

  // DPDP Act 2023 right to erasure / consent withdrawal: permanently
  // deletes the account. `password` is required for password-based
  // accounts as a confirmation step; Google-only accounts pass none.
  async function handleDeleteAccount(password?: string): Promise<string | null> {
    const token = loadToken();
    if (!token) return "You're not signed in.";
    try {
      await deleteMyAccount(token, password);
      handleLogout();
      showToast("Your account and personal data have been deleted.");
      return null;
    } catch (error) {
      return (error as Error).message || "Could not delete your account. Please try again.";
    }
  }

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    const load = () => {
      fetchBillingSummary()
        .then((summary) => { if (!cancelled) setPlanName(summary.plan_name || "Free"); })
        .catch(() => { /* keep the last known plan label if billing is unreachable */ });
    };
    load();
    window.addEventListener("digidara:billing-updated", load);
    window.addEventListener("focus", load);
    return () => {
      cancelled = true;
      window.removeEventListener("digidara:billing-updated", load);
      window.removeEventListener("focus", load);
    };
  }, [user, settingsOpen]);

  useEffect(() => {
    const local = user ? loadProfilePrefs(user.id) : {};
    setProfilePrefs(local);
    if (!user) return;
    let active = true;
    // The profile picture lives on the server too, so others see it on
    // leaderboards and it follows the learner to another browser.
    fetchMyAvatar().then(({ image }) => {
      if (!active) return;
      if (image && image !== local.avatar) {
        const next = { ...local, avatar: image };
        setProfilePrefs(next);
        saveProfilePrefs(user.id, next);
      } else if (!image && local.avatar) {
        void uploadAvatar(local.avatar);
      }
    }).catch(() => undefined);
    return () => { active = false; };
  }, [user?.id]);

  const displayUser: User | null = user
    ? {
        ...user,
        name: profilePrefs.displayName || user.name,
        initial: ((profilePrefs.displayName || user.name).trim()[0] || user.initial || "?").toUpperCase(),
        avatarUrl: profilePrefs.avatar,
        mobile: profilePrefs.mobile || user.mobile,
      }
    : null;

  function handleSaveProfile(next: ProfilePrefs) {
    if (!user) return;
    if (next.avatar !== profilePrefs.avatar) {
      if (next.avatar) void uploadAvatar(next.avatar);
      else void deleteMyAvatar().catch(() => undefined);
    }
    setProfilePrefs(next);
    showToast(saveProfilePrefs(user.id, next) ? "Profile updated." : "Profile updated for this session, but it could not be saved on this device.");
  }

  /** Boss was asked to open an agent or a page: it goes there, like the sidebar would. */
  function bossNavigate(target: string) {
    setSettingsOpen(false);
    if (target.startsWith("chat:")) {
      // One of the learner's own chats (the server only names their own).
      const chat = chats.find((item) => item.id === target.slice(5));
      if (!chat) return;
      setView("chat");
      setCurrentChatId(chat.id);
      setNewChatPending(false);
      return;
    }
    if (target === "readiness") {
      switchView("readiness");
      return;
    }
    const agent = findAgent(target === "boss" ? DEFAULT_AGENT.id : target);
    if (!agent) return;
    setView("chat");
    openAgentChat(agent.id);
  }

  function switchView(next: View) {
    setView(next);
    if (next === "store") {
      setCurrentChatId(null);
      setNewChatPending(false);
      setDashboardOpen(false);
    }
    setMobileOpen(false);
  }

  function appendAgentMessages(chatId: string, messages: { text: string; options?: ChatOption[] }[]) {
    if (!messages.length) return;
    setChats((prev) => {
      const next = prev.map((c) =>
        c.id === chatId
          ? {
              ...c,
              messages: [...c.messages, ...messages.map((message) => ({ role: "agent" as const, text: message.text, options: message.options, time: nowStr() }))],
              updatedAt: Date.now(),
            }
          : c
      );
      saveChats(next);
      return next;
    });
  }

  async function handlePracticeWeakTopics(subjects: string[]) {
    const chatId = currentChatId;
    const currentState = chatId ? mockInterviewStates[chatId] : undefined;
    const weakSubjects = subjects.map((subject) => subject.trim()).filter(Boolean);
    if (!chatId || !currentState?.sessionToken || !currentState.roleName || !weakSubjects.length) return;

    setTyping(true);
    try {
      const session = await startMockInterview(currentState.sessionToken, {
        round_type: "technical",
        interview_mode: "weak_topic_practice",
        role_name: currentState.roleName,
        resolved_subjects: weakSubjects,
        subject: weakSubjects[0],
        difficulty: currentState.difficulty ?? "intermediate",
        num_questions: 5,
      });
      const nextState = startWeakSkillsPracticeState(currentState, session);
      setMockInterviewStates((prev) => ({ ...prev, [chatId]: nextState }));
      appendAgentMessages(chatId, [
        { text: `Starting a 5-question practice interview for your weak skills: ${weakSubjects.join(", ")}.` },
        { text: `Question ${nextState.realQuestionIndex ?? 1} of ${nextState.totalQuestions}:\n\n${session.question}`, options: [{ label: "Exit interview", value: "exit_interview", description: "Stop now; unanswered questions will not be scored." }] },
      ]);
    } catch (error) {
      appendAgentMessages(chatId, [{ text: `I couldn't start weak-skill practice: ${(error as Error).message}` }]);
    } finally {
      setTyping(false);
    }
  }

  function scheduleReply(chatId: string) {
    window.clearTimeout(replyTimer.current);
    replyTimer.current = window.setTimeout(() => {
      const reply = CANNED_REPLIES[Math.floor(Math.random() * CANNED_REPLIES.length)];
      setChats((prev) => {
        const next = prev.map((c) =>
          c.id === chatId
            ? { ...c, messages: [...c.messages, { role: "agent" as const, text: reply, time: nowStr() }], updatedAt: Date.now() }
            : c
        );
        saveChats(next);
        return next;
      });
      setTyping(false);
    }, 950 + Math.random() * 500);
  }

  /** Switches an existing (general-chat) thread over to a specialized
   * agent's own dedicated multi-turn flow, without losing what was already
   * said — mirrors openAgentChat's per-kind setup but appends onto the
   * current chat instead of replacing it. */
  async function handoffToAgent(chatId: string, agent: Agent, initialText?: string) {
    if (!user) return;
    appendAgentMessages(chatId, [{ text: `Connecting you to the ${agent.name}…` }]);
    setChats((prev) => {
      const next = prev.map((c) => (c.id === chatId ? { ...c, agentId: agent.id } : c));
      saveChats(next);
      return next;
    });
    setDashboardOpen(false);

    if (agent.kind === "capstone") {
      const initialState = createInitialCapstoneState(user);
      const welcome = initialCapstoneMessage(user);
      setCapstoneStates((prev) => ({ ...prev, [chatId]: initialState }));
      appendAgentMessages(chatId, [{ text: welcome.text, options: welcome.options }]);
    } else if (agent.kind === "codeforge") {
      const { state: initialState, messages } = await openCodeForgeChat(user);
      setCodeforgeStates((prev) => ({ ...prev, [chatId]: initialState }));
      appendAgentMessages(chatId, messages);
    } else if (agent.kind === "aptitude") {
      const { state: initialState, messages } = await openAptitudeChat(user);
      setAptitudeStates((prev) => ({ ...prev, [chatId]: initialState }));
      appendAgentMessages(chatId, messages);
    } else if (agent.kind === "communication") {
      const { state: initialState, messages } = await openCommunicationChat(user);
      setCommunicationStates((prev) => ({ ...prev, [chatId]: initialState }));
      appendAgentMessages(chatId, messages);
    } else if (agent.kind === "resume-builder") {
      const { state, messages } = await openResumeBuilderChat(user);
      appendAgentMessages(chatId, messages);
      const initialCommand = initialText?.trim().toLowerCase() === "create a resume"
        ? "new"
        : initialText?.trim().toLowerCase() === "upload an existing resume"
          ? "upload"
          : undefined;
      if (initialCommand) {
        const result = await handleResumeBuilderText(state, user, initialCommand);
        setResumeBuilderStates((prev) => ({ ...prev, [chatId]: result.state }));
        appendAgentMessages(chatId, result.messages);
      } else {
        setResumeBuilderStates((prev) => ({ ...prev, [chatId]: state }));
      }
    } else if (agent.kind === "certificate") {
      const { state, messages } = await openCertificateChat(user);
      setCertificateStates((prev) => ({ ...prev, [chatId]: state }));
      appendAgentMessages(chatId, messages);
    } else if (agent.kind === "job-fetch") {
      const { state, messages } = await openJobFetchChat(user, chatId);
      setJobFetchStates((prev) => ({ ...prev, [chatId]: state }));
      appendAgentMessages(chatId, messages);
    } else if (agent.kind === "mock-interview") {
      const { state, messages } = await openMockInterviewChat(user);
      setMockInterviewStates((prev) => ({ ...prev, [chatId]: state }));
      appendAgentMessages(chatId, messages);
    }
    setTyping(false);
  }

  /** Last 12 turns of a chat, oldest first, as {role, content} for the
   * router — enough for a vague opener to accumulate real signal across a
   * few follow-ups without letting the request grow unbounded. */
  function toRouteHistory(messages: ChatMessage[]): RouteTurn[] {
    return messages.slice(-12).map((m) => ({ role: m.role === "user" ? "user" : "assistant", content: m.text }));
  }

  /** General-chat turn: asks the orchestrator's LLM router whether this
   * message matches a registered agent. A match hands the chat off to that
   * agent's real flow; no match shows the router's own reply. Falls back to
   * a canned reply if the orchestrator/LLM is unreachable, so general chat
   * still feels alive offline. `history` is this chat's prior turns (not
   * including `text`) — without it, every message is routed in isolation
   * and a vague opener followed by several turns of added detail never
   * accumulates enough signal to route; see orchestrator/graph.py. */
  async function routeGeneralMessage(chatId: string, text: string, history: RouteTurn[] = []) {
    // The orchestrator refuses longer general-chat messages (schemas.py).
    if (text.length > 2000) {
      appendAgentMessages(chatId, [{ text: "That message is too long for me. Please ask your question in **under 2,000 characters**." }]);
      setTyping(false);
      return;
    }
    // Boss's answer is shown (and, in a voice conversation, spoken) while it
    // is still being written; the finished reply is then saved.
    let shown = false;
    const showText = (reply: string, streaming: boolean) => {
      const first = !shown;
      shown = true;
      setChats((prev) => {
        const next = prev.map((c) => {
          if (c.id !== chatId) return c;
          const messages = first
            ? [...c.messages, { role: "agent" as const, text: reply, time: nowStr(), streaming }]
            : c.messages.map((m, i) => (i === c.messages.length - 1 ? { ...m, text: reply, streaming } : m));
          return { ...c, messages, updatedAt: Date.now() };
        });
        if (!streaming) saveChats(next);
        return next;
      });
      if (first) setTyping(false);
    };
    try {
      let result: RouteResult;
      try {
        result = await routeMessageStream(text, history, { voice: isVoiceConversationOpen(), onText: (reply) => showText(reply, true) });
      } catch (error) {
        if (shown || error instanceof OutOfPointsError) throw error;
        // No streaming (an older server, or it failed before any text): ask once more, whole.
        result = await routeMessage(text, history);
      }
      const matched = result.agent_name ? findAgentByBackendName(result.agent_name) : undefined;
      if (matched) {
        await handoffToAgent(chatId, matched, text);
        return;
      }
      showText(result.reply || "I'm not sure how to help with that yet — could you rephrase it?", false);
      setTyping(false);
    } catch (error) {
      if (error instanceof OutOfPointsError) {
        appendAgentMessages(chatId, [{ text: "You have run out of coins, so I cannot answer right now. Top up in **Settings > Billing** to keep talking to Boss." }]);
        setTyping(false);
        return;
      }
      if (shown) {
        // The stream broke after part of the answer: ask once more, whole,
        // rather than leaving half a reply.
        try {
          const retry = await routeMessage(text, history);
          if (!retry.agent_name && retry.reply) {
            showText(retry.reply, false);
            setTyping(false);
            return;
          }
        } catch { /* keep what was shown */ }
        setChats((prev) => {
          const next = prev.map((c) => (c.id !== chatId ? c : { ...c, messages: c.messages.map((m) => (m.streaming ? { ...m, streaming: false } : m)) }));
          saveChats(next);
          return next;
        });
        setTyping(false);
      } else {
        scheduleReply(chatId);
      }
    }
  }

  /** `practice` comes only from a Company Prep lesson's "Practise this" box: Aptitude,
   * Communication and CodeForge then open on that lesson's topics. */
  function openAgentChat(agentId: string, context?: PracticeContext | { course: string; lesson: string; title?: string; category?: string; topic?: string } | { course: string; chapter: string; title: string; category: string; topics: string[]; returnLesson?: string }) {
    const practice = context && "source" in context ? context : undefined;
    const contextualLesson = context && !("source" in context) ? context : undefined;
    const agent = findAgent(agentId);
    if (!agent || !user) return;
    const chat: Chat = {
      id: newChatId(),
      agentId: agent.id,
      title: agent.name,
      titleSource: "default",
      messages: [{ role: "agent", text: agent.greeting, time: nowStr() }],
      updatedAt: Date.now(),
    };
    putChat(chat);
    setCurrentChatId(chat.id);
    setNewChatPending(false);
    setTyping(false);
    if (agent.kind === "capstone") {
      const initialState = createInitialCapstoneState(user);
      const welcome = initialCapstoneMessage(user);
      chat.messages = [{ role: "agent", text: welcome.text, options: welcome.options, time: nowStr() }];
      putChat(chat);
      setCapstoneStates((prev) => ({ ...prev, [chat.id]: initialState }));
      setDashboardOpen(false);
    } else if (agent.kind === "codeforge") {
      setDashboardOpen(false);
      setTyping(true);
      openCodeForgeChat(user, practice?.kind === "coding" ? practice : undefined).then(({ state: initialState, messages }) => {
        setCodeforgeStates((prev) => ({ ...prev, [chat.id]: initialState }));
        setChats((prev) => {
          const next = prev.map((c) =>
            c.id === chat.id
              ? { ...c, messages: messages.map((m) => ({ role: "agent" as const, text: m.text, options: m.options, time: nowStr() })), updatedAt: Date.now() }
              : c
          );
          saveChats(next);
          return next;
        });
        setTyping(false);
      });
    } else if (agent.kind === "aptitude") {
      setDashboardOpen(false);
      setTyping(true);
      openAptitudeChat(user, practice?.kind === "aptitude" ? practice : contextualLesson).then(({ state: initialState, messages }) => {
        setAptitudeStates((prev) => ({ ...prev, [chat.id]: initialState }));
        setChats((prev) => {
          const next = prev.map((c) =>
            c.id === chat.id
              ? { ...c, messages: messages.map((m) => ({ role: "agent" as const, text: m.text, options: m.options, time: nowStr() })), updatedAt: Date.now() }
              : c
          );
          saveChats(next);
          return next;
        });
        setTyping(false);
      });
    } else if (agent.kind === "communication") {
      setDashboardOpen(false);
      setTyping(true);
      openCommunicationChat(user, practice?.kind === "communication" ? practice : undefined).then(({ state: initialState, messages }) => {
        setCommunicationStates((prev) => ({ ...prev, [chat.id]: initialState }));
        setChats((prev) => {
          const next = prev.map((c) =>
            c.id === chat.id
              ? { ...c, messages: messages.map((m) => ({ role: "agent" as const, text: m.text, options: m.options, time: nowStr() })), updatedAt: Date.now() }
              : c
          );
          saveChats(next);
          return next;
        });
        setTyping(false);
      });
    } else if (agent.kind === "resume-builder") {
      setDashboardOpen(false);
      setTyping(true);
      openResumeBuilderChat(user).then(({ state, messages }) => {
        setResumeBuilderStates((prev) => ({ ...prev, [chat.id]: state }));
        setChats((prev) => {
          const next = prev.map((c) => c.id === chat.id
            ? { ...c, messages: messages.map((m) => ({ role: "agent" as const, text: m.text, options: m.options, time: nowStr() })), updatedAt: Date.now() }
            : c);
          saveChats(next);
          return next;
        });
        setTyping(false);
      });
    } else if (agent.kind === "certificate") {
      setDashboardOpen(false);
      setTyping(true);
      openCertificateChat(user).then(({ state, messages }) => {
        setCertificateStates((prev) => ({ ...prev, [chat.id]: state }));
        setChats((prev) => {
          const next = prev.map((c) => c.id === chat.id
            ? { ...c, messages: messages.map((m) => ({ role: "agent" as const, text: m.text, options: m.options, time: nowStr() })), updatedAt: Date.now() }
            : c);
          saveChats(next);
          return next;
        });
        setTyping(false);
      });
    } else if (agent.kind === "job-fetch") {
      setDashboardOpen(false);
      setTyping(true);
      openJobFetchChat(user, chat.id).then(({ state, messages }) => {
        setJobFetchStates((prev) => ({ ...prev, [chat.id]: state }));
        setChats((prev) => {
          const next = prev.map((c) => c.id === chat.id
            ? { ...c, messages: messages.map((m) => ({ role: "agent" as const, text: m.text, options: m.options, time: nowStr() })), updatedAt: Date.now() }
            : c);
          saveChats(next);
          return next;
        });
        setTyping(false);
      });
    } else if (agent.kind === "mock-interview") {
      setDashboardOpen(false);
      setTyping(true);
      openMockInterviewChat(user).then(({ state, messages }) => {
        setMockInterviewStates((prev) => ({ ...prev, [chat.id]: state }));
        setChats((prev) => {
          const next = prev.map((c) => c.id === chat.id
            ? { ...c, messages: messages.map((m) => ({ role: "agent" as const, text: m.text, options: m.options, time: nowStr() })), updatedAt: Date.now() }
            : c);
          saveChats(next);
          return next;
        });
        setTyping(false);
      });
    }
    switchView("chat");
  }

  /** An organization's assessment link was started: an interview runs in a
   * new Mock Interview chat, a knowledge test on its own screen. */
  function startAssessmentChat(start: AssessmentStart) {
    setSharedLink(null);
    if (start.kind === "knowledge_test") {
      markFreshSession(start.sessionId);
      setKnowledgeRun({ sessionId: start.sessionId, title: start.title });
      return;
    }
    const { kind: _kind, ...launch } = start;
    setAssessmentLaunch(launch);
    openAgentChat("mock-interview");
  }

  function openAgentDetails(agentId: string) {
    const agent = findAgent(agentId);
    if (agent) setSelectedAgent(agent);
  }

  function startChatFromDetails(agentId: string) {
    setSelectedAgent(null);
    openAgentChat(agentId);
  }

  /** Every certification attempt gets its own chat: once an exam in a chat has
   * finished (passed or failed), the next exam starts here in a fresh chat. */
  async function startNextCertificateExamChat(agent: Agent, initialText: string) {
    if (!user) return;
    const chat: Chat = {
      id: newChatId(),
      agentId: agent.id,
      title: agent.name,
      titleSource: "default",
      messages: initialText === "start_exam" ? [] : [{ role: "user", text: initialText, time: nowStr() }],
      updatedAt: Date.now(),
    };
    setChats((prev) => {
      const next = [...prev, chat];
      saveChats(next);
      return next;
    });
    setCurrentChatId(chat.id);
    setNewChatPending(false);
    setDashboardOpen(false);
    setTyping(true);
    try {
      const opened = await openCertificateChat(user);
      const result = await handleCertificateText(opened.state, initialText, user);
      setCertificateStates((prev) => ({ ...prev, [chat.id]: result.state }));
      appendAgentMessages(chat.id, result.messages);
    } catch {
      appendAgentMessages(chat.id, [{
        text: "I couldn’t start your next exam right now. Please try again in a moment.",
        options: [{ label: "Take Certification Exam", value: "start_exam" }],
      }]);
    } finally {
      setTyping(false);
    }
  }

  function startNewChatLanding() {
    setCurrentChatId(null);
    setNewChatPending(true);
    setTyping(false);
    setDashboardOpen(false);
    switchView("chat");
  }

  /** The microphone on the home page: the chat opens now and Boss greets in it,
   * so the mic, the greeting and the first question all happen in one place. */
  function startVoiceChat() {
    const chat: Chat = {
      id: newChatId(),
      agentId: DEFAULT_AGENT.id,
      title: DEFAULT_AGENT.name,
      titleSource: "default",
      messages: [{ role: "agent", text: DEFAULT_AGENT.greeting, time: nowStr() }],
      updatedAt: Date.now(),
    };
    startVoiceGreeting();
    putChat(chat);
    setCurrentChatId(chat.id);
    setNewChatPending(false);
    setTyping(false);
  }

  function startNewChatWithMessage(text: string) {
    const trimmed = text.trim();
    if (!trimmed) return;
    const chat: Chat = {
      id: newChatId(),
      agentId: DEFAULT_AGENT.id,
      title: trimmed.length > 42 ? trimmed.slice(0, 42) + "…" : trimmed,
      messages: [{ role: "user", text: trimmed, time: nowStr() }],
      updatedAt: Date.now(),
    };
    putChat(chat);
    setCurrentChatId(chat.id);
    setNewChatPending(false);
    setTyping(true);
    routeGeneralMessage(chat.id, trimmed);
  }

  // Remember which chat is open (or that none is: the home page / a new chat).
  useEffect(() => {
    // Before the remembered chat is restored, "no chat" is just the initial state: don't erase it.
    if (!user || (!chatRestored.current && !currentChatId)) return;
    try {
      if (currentChatId) localStorage.setItem(activeChatKey, currentChatId);
      else localStorage.removeItem(activeChatKey);
    } catch { /* storage unavailable: a refresh will just open the home page */ }
  }, [user, currentChatId, activeChatKey]);

  // Once this account's chats have loaded after a page load, reopen the remembered one.
  useEffect(() => {
    if (!user || chatRestored.current || chats.length === 0) return;
    let saved: string | null = null;
    try { saved = localStorage.getItem(activeChatKey); } catch { saved = null; }
    if (!saved) { chatRestored.current = true; return; }
    if (chats.some((c) => c.id === saved)) {
      chatRestored.current = true;
      setCurrentChatId(saved);
      setNewChatPending(false);
    }
  }, [user, chats, activeChatKey]);

  useEffect(() => {
    if (!user || user.needsEmailVerification) return;
    const link = takePendingLink();
    if (link) setSharedLink(link);
  }, [user]);

  const activeCodeforgeState = currentChatId ? codeforgeStates[currentChatId] : undefined;
  const activeCodeforgeProctorRef = currentChatId ? codeforgeProctorRef(currentChatId, activeCodeforgeState) : null;
  // A proctored Coding test (re)opens: a session id kept from before (another
  // sitting, or before a reload) no longer counts until the camera is on again.
  useEffect(() => {
    if (!activeCodeforgeProctorRef || !currentChatId) return;
    const chatId = currentChatId;
    setCodeforgeStates((prev) => (prev[chatId]?.proctorSessionId
      ? { ...prev, [chatId]: { ...prev[chatId], proctorSessionId: undefined } }
      : prev));
  }, [activeCodeforgeProctorRef, currentChatId]);

  // Beginner/Medium Coding Practice: no camera, but copy, paste and the
  // right-click menu are off while a problem is open, and leaving the tab
  // gets a warning (warnings only: nothing restarts at these levels).
  const codeforgeBrowserGuard = view === "chat" && !newChatPending && codeforgeGuardActive(activeCodeforgeState);
  useEffect(() => {
    if (!codeforgeBrowserGuard) return;
    let away = false;
    let warnings = 0;
    const block = (what: string) => (event: Event) => {
      event.preventDefault();
      showToast(`${what} is turned off while you solve a problem. Write the code yourself.`);
    };
    const onCopy = block("Copy");
    const onCut = block("Cut");
    const onPaste = block("Paste");
    const onMenu = block("The right-click menu");
    const back = () => {
      if (!away) return;
      away = false;
      warnings += 1;
      showToast(`Warning ${warnings}: stay on this tab while you solve the problem.`);
    };
    const onVisibility = () => { if (document.hidden) away = true; else back(); };
    const onBlur = () => { away = true; };
    document.addEventListener("copy", onCopy, true);
    document.addEventListener("cut", onCut, true);
    document.addEventListener("paste", onPaste, true);
    document.addEventListener("contextmenu", onMenu, true);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("blur", onBlur);
    window.addEventListener("focus", back);
    return () => {
      document.removeEventListener("copy", onCopy, true);
      document.removeEventListener("cut", onCut, true);
      document.removeEventListener("paste", onPaste, true);
      document.removeEventListener("contextmenu", onMenu, true);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("focus", back);
    };
  }, [codeforgeBrowserGuard, showToast]);

  /** Opens a project's second chance in its chat, or a new chat if it has none any more. */
  function openRegrade(threadId: string) {
    const offer = regradeOffers.find((item) => item.thread_id === threadId);
    const agent = findAgent("capstone-project");
    if (!offer || !agent || !user) return;
    const chatId = Object.keys(capstoneStates).find((id) => capstoneStates[id]?.threadId === threadId
      && chats.some((chat) => chat.id === id));
    if (chatId) {
      setCapstoneStates((prev) => ({ ...prev, [chatId]: reopenForRegrade(prev[chatId], offer) }));
      appendAgentMessages(chatId, [{ text: regradeMessage(offer) }]);
      openChatById(chatId);
    } else {
      const chat: Chat = {
        id: newChatId(), agentId: agent.id, title: `Capstone · ${offer.title}`, titleSource: "default",
        messages: [{ role: "agent", text: regradeMessage(offer), time: nowStr() }], updatedAt: Date.now(),
      };
      setCapstoneStates((prev) => ({ ...prev, [chat.id]: reopenForRegrade(createInitialCapstoneState(user), offer) }));
      putChat(chat);
      setCurrentChatId(chat.id);
      setNewChatPending(false);
      setTyping(false);
      setDashboardOpen(false);
      switchView("chat");
    }
  }

  function openChatById(chatId: string) {
    const chat = chats.find((c) => c.id === chatId);
    if (!chat) return;
    setCurrentChatId(chat.id);
    setNewChatPending(false);
    setTyping(false);
    setDashboardOpen(false);
    switchView("chat");
  }

  /** The flow state a given agent kind is currently sitting at for this
   * chat — used both to process a fresh message and, for `sendMessage`'s
   * `editIndex` path, as the fallback when an older message has no snapshot
   * of its own (shouldn't normally happen, but keeps editing from silently
   * no-oping). */
  function currentFlowStateFor(kind: Agent["kind"], chatId: string): unknown {
    if (kind === "capstone") return capstoneStates[chatId];
    if (kind === "codeforge") return codeforgeStates[chatId];
    if (kind === "aptitude") return aptitudeStates[chatId];
    if (kind === "communication") return communicationStates[chatId];
    if (kind === "certificate") return certificateStates[chatId];
    if (kind === "mock-interview") return mockInterviewStates[chatId];
    if (kind === "resume-builder") return resumeBuilderStates[chatId];
    return undefined;
  }

  /** Sends `text` as a new user message, or — when `editIndex` is given —
   * replaces the user message at that index and discards everything after
   * it, then resumes processing from the flow state snapshot captured just
   * before that original message. That's what makes editing, say, a
   * Capstone topic-request message regenerate topics from the new wording:
   * it's just re-running the normal flow handler with different text from
   * the same starting point, not a special "edit" code path per agent. */
  function sendMessage(
    text: string,
    editIndex?: number,
    internal = false,
    displayText?: string,
    mockAnswer?: { answer: string; timing: MockInterviewAnswerTiming }
  ) {
    if (!currentChatId || !user) return;
    const signedInUser = user;
    const chatId = currentChatId;
    const chat = chats.find((c) => c.id === chatId);
    const agent = chat ? findAgent(chat.agentId) : undefined;
    const pendingResume = agent?.kind === "job-fetch" ? jobFetchPendingFiles[chatId]
      : agent?.kind === "mock-interview" ? mockInterviewPendingFiles[chatId]
        : null;
    const pendingImage = agent?.kind === "capstone" ? capstoneStates[chatId]?.imageFile : undefined;

    if (!text.trim() && !pendingResume && !pendingImage) return;

    // Coding Practice's playground and problem list open in place: they are
    // not messages, so they never land in the chat or become its title.
    if (agent?.kind === "codeforge" && (text === "__problemset__" || text === "__playground__")) {
      if (text === "__playground__") {
        setPlaygroundOpen(true);
      } else {
        setProblemSetScope(problemListScope(codeforgeStates[chatId]));
        setProblemSetOpen(true);
      }
      return;
    }

    if (pendingResume) {
      if (agent?.kind === "job-fetch") setJobFetchPendingFiles((prev) => ({ ...prev, [chatId]: null }));
      if (agent?.kind === "mock-interview") setMockInterviewPendingFiles((prev) => ({ ...prev, [chatId]: null }));
    }

    const effectiveText = displayText ?? (
      pendingResume
        ? (text.trim() ? `📎 ${pendingResume.name}\n${text.trim()}` : `📎 ${pendingResume.name}`)
        : pendingImage
          ? (text.trim() ? `📎 ${pendingImage.name}\n${text.trim()}` : `📎 ${pendingImage.name}`)
          : text
    );

    const isEdit = editIndex != null && !!chat;
    const editedMessage = isEdit ? chat!.messages[editIndex!] : undefined;
    const baseMessages = isEdit ? chat!.messages.slice(0, editIndex!) : chat?.messages ?? [];
    const resumeSnapshot = isEdit ? editedMessage?.stateSnapshot : currentFlowStateFor(agent?.kind, chatId);
    // Match the standalone CertifyAI chat: as soon as a difficulty is chosen,
    // acknowledge the background generation job and lock the composer.  Only
    // do this when the preceding prompt was the difficulty picker; otherwise
    // a casual use of the word "beginner" must remain a normal chat message.
    const previousOptions = !isEdit ? chat?.messages.at(-1)?.options?.map((option) => option.value.toLowerCase()) ?? [] : [];
    const isDifficultyChoice = ["beginner", "intermediate", "advanced", "mixed"].includes(text.trim().toLowerCase())
      && ["beginner", "intermediate", "advanced", "mixed"].every((level) => previousOptions.includes(level));
    const certificateGenerationNotice = agent?.kind === "certificate"
      && !internal
      && (resumeSnapshot as CertificateFlowState | undefined)?.step === "awaiting_topic"
      && isDifficultyChoice
      ? `⚡ Generating your 30-question **${text.trim().charAt(0).toUpperCase()}${text.trim().slice(1).toLowerCase()}** certification exam${(resumeSnapshot as CertificateFlowState).topic ? ` for **'${(resumeSnapshot as CertificateFlowState).topic}'**` : ""}...\nThis usually takes 15–20 seconds. Please wait!`
      : undefined;

    const withUserMsg = chats.map((c) => {
      if (c.id !== chatId) return c;
      const messages = internal
        ? baseMessages
        : [
            ...baseMessages,
            { role: "user" as const, text: effectiveText, time: nowStr(), stateSnapshot: resumeSnapshot },
            ...(certificateGenerationNotice
              ? [{ role: "agent" as const, text: certificateGenerationNotice, time: nowStr() }]
              : []),
          ];
      const isFirstUserMsg = messages.filter((m) => m.role === "user").length === 1;
      return {
        ...c,
        messages,
        updatedAt: Date.now(),
        title: isFirstUserMsg ? (effectiveText.length > 42 ? effectiveText.slice(0, 42) + "…" : effectiveText) : c.title,
      };
    });
    const withMessage = withUserMsg.find((c) => c.id === chatId);
    if (withMessage) putChat(withMessage, isEdit);
    setTyping(true);

    // The Conductor: when the learner types instead of tapping a choice, it
    // works out what they meant -- one of the choices, another agent, starting
    // over, or a question -- so the guided flow never just asks again.
    const lastAgentMessage = !isEdit ? chat?.messages.at(-1) : undefined;
    const choices = lastAgentMessage?.role === "agent" ? lastAgentMessage.options ?? [] : [];
    const typed = text.trim();
    const typedAChoice = choices.some((o) => o.value.toLowerCase() === typed.toLowerCase() || o.label.toLowerCase() === typed.toLowerCase());
    // Suggestions invite free text: what the learner typed is their own answer
    // ("i need data science project"), not a miss to steer back to the buttons.
    const hasSuggestions = choices.some((o) => o.suggested);
    // "i need update project details", or a corrected answer after "Are you
    // sure?": the Resume Builder reads these itself.
    const resumeBuilderReadsIt = agent?.kind === "resume-builder"
      && (isResumeChangeRequest(typed) || Boolean((resumeSnapshot as ResumeBuilderFlowState | undefined)?.pendingCheck));
    if (agent?.backendAgentName && agent.kind !== "job-fetch" && !internal && !mockAnswer && displayText === undefined && !resumeBuilderReadsIt
        && !pendingResume && !pendingImage && choices.length >= 2 && typed && !typedAChoice && !hasSuggestions) {
      const step = String((resumeSnapshot as { step?: unknown } | undefined)?.step ?? "");
      interpretTurn(agent.backendAgentName, step, choices, typed)
        .then((decision) => applyDecision(decision))
        .catch(() => dispatch(text));
      return;
    }
    dispatch(text);

    function applyDecision(decision: ConductorDecision) {
      if (decision.intent === "select_option") {
        dispatch(decision.option_value);
        return;
      }
      if (decision.intent === "reply") {
        appendAgentMessages(chatId, [{ text: decision.reply, options: choices }]);
        setTyping(false);
        return;
      }
      if (decision.intent === "switch_agent") {
        const target = findAgentByBackendName(decision.agent_name);
        if (target) {
          setTyping(false);
          appendAgentMessages(chatId, [{ text: `That's something ${target.name} does. Opening it for you now.` }]);
          openAgentChat(target.id);
          return;
        }
      }
      if (decision.intent === "restart" && agent) {
        setTyping(false);
        appendAgentMessages(chatId, [{ text: `Sure, let's start ${agent.name} again so you can choose differently.` }]);
        openAgentChat(agent.id);
        return;
      }
      dispatch(text);
    }

    function dispatch(text: string) {
    const user = signedInUser;
    if (agent?.kind === "capstone") {
      const flowState = (resumeSnapshot as CapstoneFlowState | undefined) ?? createInitialCapstoneState(user);
      handleCapstoneText(flowState, text).then(({ state: nextState, messages, openDashboard }) => {
        setCapstoneStates((prev) => ({ ...prev, [chatId]: nextState }));
        appendAgentMessages(chatId, messages);
        if (openDashboard) setDashboardOpen(true);
        setTyping(false);
      });
      return;
    }

    if (agent?.kind === "codeforge") {
      if (text === "__playground__") {
        setTyping(false);
        setPlaygroundOpen(true);
        return;
      }
      if (text === "__problemset__") {
        setTyping(false);
        setProblemSetScope(problemListScope(resumeSnapshot as CodeForgeFlowState | undefined));
        setProblemSetOpen(true);
        return;
      }
      const flowState = resumeSnapshot as CodeForgeFlowState | undefined;
      if (!flowState) {
        setTyping(false);
        return;
      }
      handleCodeForgeText(flowState, text).then(({ state: nextState, messages, openProblemSet }) => {
        setCodeforgeStates((prev) => ({ ...prev, [chatId]: keepLiveProctoring(prev[chatId], flowState, nextState) }));
        appendAgentMessages(chatId, messages);
        setTyping(false);
        if (openProblemSet) {
          setProblemSetScope(openProblemSet);
          setProblemSetOpen(true);
        }
      });
      return;
    }

    if (agent?.kind === "aptitude") {
      if (aptitudeInFlightRef.current[chatId]) return;
      aptitudeInFlightRef.current[chatId] = true;
      // An edit replays from the state captured before that message.
      const flowState = (isEdit ? resumeSnapshot as AptitudeFlowState | undefined : undefined) ?? aptitudeStates[chatId] ?? createInitialAptitudeState();
      handleAptitudeText(flowState, text, user)
        .then(({ state: nextState, messages }) => {
          if (flowState.testId && flowState.step !== "completed" && aptitudeFinalizedAttempts.current.has(flowState.testId)) return;
          if (flowState.testId && (nextState.step === "completed" || !nextState.testId)) aptitudeFinalizedAttempts.current.add(flowState.testId);
          setAptitudeStates((prev) => ({ ...prev, [chatId]: nextState as AptitudeFlowState }));
          appendAgentMessages(chatId, messages);
          if (nextState.step === "completed" && flowState.step !== "completed") shareNewResults();
        })
        .catch((error) => {
          appendAgentMessages(chatId, [{ text: `Aptitude request failed: ${(error as Error).message}` }]);
        })
        .finally(() => {
          aptitudeInFlightRef.current[chatId] = false;
          setTyping(false);
        });
      return;
    }

    if (agent?.kind === "communication") {
      const flowState = resumeSnapshot as CommunicationFlowState | undefined;
      if (!flowState) {
        setTyping(false);
        return;
      }
      const seq = (commRequestSeqRef.current[chatId] ?? 0) + 1;
      commRequestSeqRef.current[chatId] = seq;
      handleCommunicationText(flowState, text)
        .then(({ state: nextState, messages }) => {
          if (commRequestSeqRef.current[chatId] !== seq) return;
          setCommunicationStates((prev) => ({ ...prev, [chatId]: nextState }));
          appendAgentMessages(chatId, messages);
        })
        .catch((error) => {
          if (commRequestSeqRef.current[chatId] !== seq) return;
          appendAgentMessages(chatId, [{ text: `Communication request failed: ${(error as Error).message}` }]);
        })
        .finally(() => {
          if (commRequestSeqRef.current[chatId] === seq) setTyping(false);
        });
      return;
    }

    if (agent?.kind === "resume-builder") {
      // Use the state captured immediately before this user message. Using
      // the latest React state here allowed a rapid reply or edited message
      // to be interpreted as the previous question's answer (for example a
      // location becoming the target role), which then corrupted the draft.
      const flowState = (resumeSnapshot as ResumeBuilderFlowState | undefined)
        ?? resumeBuilderStates[chatId]
        ?? createInitialResumeBuilderState();
      handleResumeBuilderText(flowState, user, text)
        .then(({ state, messages }) => {
          setResumeBuilderStates((prev) => ({ ...prev, [chatId]: state }));
          appendAgentMessages(chatId, messages);
        })
        .catch((error) => {
          appendAgentMessages(chatId, [{ text: `Resume Builder request failed: ${(error as Error).message}` }]);
        })
        .finally(() => setTyping(false));
      return;
    }

    if (agent?.kind === "certificate") {
      const flowState = certificateStates[chatId] ?? createInitialCertificateState();
      let nextExamText: string | undefined;
      certificateAnswersInFlight.current += 1;
      handleCertificateText(flowState, text, user)
        .then(({ state, messages, openNewChat, stale }) => {
          // A stale turn was ignored by the server; keep the newer state, unless
          // this browser really is behind because an earlier reply was lost.
          const live = certificateStatesRef.current[chatId];
          const behind = stale && certificateAnswersInFlight.current === 1 && messages.length > 0
            && (live?.currentQuestionIndex ?? 0) < (state.currentQuestionIndex ?? 0);
          if (!stale || behind) {
            setCertificateStates((prev) => ({ ...prev, [chatId]: state }));
            appendAgentMessages(chatId, messages);
          }
          nextExamText = openNewChat?.initialText;
        })
        .catch(() => {
          appendAgentMessages(chatId, [{
            text: "I couldn’t complete that certificate request right now. Your certificate records are safe. Please try again in a moment.",
          }]);
        })
        .finally(() => {
          certificateAnswersInFlight.current -= 1;
          setTyping(false);
          if (nextExamText !== undefined) void startNextCertificateExamChat(agent, nextExamText);
        });
      return;
    }

    if (agent?.kind === "mock-interview") {
      if (mockInterviewInFlightRef.current[chatId]) {
        setTyping(false);
        return;
      }
      mockInterviewInFlightRef.current[chatId] = true;
      const flowState = mockInterviewStates[chatId] ?? createInitialMockInterviewState();
      const request = pendingResume
        ? handleMockInterviewResume(flowState, pendingResume)
        : handleMockInterviewText(flowState, user, mockAnswer?.answer ?? text, mockAnswer?.timing);
      request
        .then(({ state, messages }) => {
          setMockInterviewStates((prev) => ({ ...prev, [chatId]: state }));
          appendAgentMessages(chatId, messages);
          if (state.step === "completed" && flowState.step !== "completed") shareNewResults();
        })
        .catch((error) => {
          appendAgentMessages(chatId, [{ text: `Mock Interview request failed: ${(error as Error).message}` }]);
        })
        .finally(() => {
          mockInterviewInFlightRef.current[chatId] = false;
          setTyping(false);
        });
      return;
    }

    if (agent?.kind === "job-fetch") {
      const flowState = jobFetchStates[chatId];
      if (!flowState) {
        setTyping(false);
        return;
      }
      const history = baseMessages.map((m) => ({
        role: m.role === "agent" ? "assistant" : "user",
        content: m.text,
      }));

      if (pendingResume) {
        submitJobFetchResume(flowState, pendingResume)
          .then(async ({ state: uploadedState, messages: resumeMessages }) => {
            let currentState = uploadedState;
            const allMessages = [...resumeMessages];

            if (text.trim()) {
              const updatedHistory = [
                ...history,
                { role: "user", content: `Uploaded resume: ${pendingResume.name}` },
                ...resumeMessages.map((m) => ({ role: "assistant", content: m.text })),
              ];
              const { state: finalTextState, messages: textMessages } = await handleJobFetchText(uploadedState, text.trim(), updatedHistory, chatId);
              currentState = finalTextState;
              allMessages.push(...textMessages);
            }

            setJobFetchStates((prev) => ({ ...prev, [chatId]: currentState }));
            appendAgentMessages(chatId, allMessages);
          })
          .catch((error) => {
            appendAgentMessages(chatId, [{ text: `Resume upload failed: ${(error as Error).message}` }]);
          })
          .finally(() => setTyping(false));
        return;
      }

      handleJobFetchText(flowState, text, history, chatId)
        .then(({ state, messages }) => {
          setJobFetchStates((prev) => ({ ...prev, [chatId]: state }));
          appendAgentMessages(chatId, messages);
        })
        .catch((error) => {
          appendAgentMessages(chatId, [{ text: `Job Agent request failed: ${(error as Error).message}` }]);
        })
        .finally(() => setTyping(false));
      return;
    }

    routeGeneralMessage(chatId, text, toRouteHistory(baseMessages));
    }
  }

  /** After an interview or test finishes, refresh readiness in the background:
   * it asks every agent over A2A and updates the shared memory, so every agent
   * knows the new strengths and gaps in the learner's next chat. */
  function shareNewResults() {
    void fetchReadiness(true).catch(() => undefined);
  }

  function editMessage(index: number, newText: string) {
    sendMessage(newText, index);
  }

  /** Aptitude answers are graded and saved the moment they are sent, so a
   * message sent during a test cannot be edited, and nothing can be while a
   * test is running (replaying an earlier step would collide with it). */
  function canEditMessage(index: number) {
    const chat = chats.find((c) => c.id === currentChatId);
    if (!chat || findAgent(chat.agentId)?.kind !== "aptitude") return true;
    const sentDuringTest = !!(chat.messages[index]?.stateSnapshot as AptitudeFlowState | undefined)?.testId;
    const live = aptitudeStates[chat.id];
    const testRunning = !!live?.testId && live.step !== "completed";
    if (!sentDuringTest && !testRunning) return true;
    showToast(sentDuringTest
      ? "You can't edit an already answered question. Answers are saved as soon as you submit them."
      : "You can't edit earlier messages while a test is running.");
    return false;
  }

  /** The Aptitude panel's buttons are explicit commands, not typed text: they
   * skip the Conductor (which otherwise answered "hint" itself, behind the
   * live question) and show a readable label instead of the raw command. */
  function chooseAptitude(value: string, optionLabel?: string) {
    if (value.startsWith("revise_lesson:")) {
      handleChooseOption(value, optionLabel);
      return;
    }
    const nav = value.match(/^__aptitude_nav:(\d+)$/);
    const label = optionLabel ? optionLabel
      : nav ? `Question ${nav[1]}`
      : value === "hint" ? "Get a hint"
      : value === "skip question" ? "Skip question"
      : value === "exit test" ? "Exit test"
      : value === "continue test" ? "Continue test"
      : value;
    sendMessage(value, undefined, false, label);
  }

  function handleChooseOption(value: string, label?: string) {
    if (isMockInterviewChat) unlockSpeechSynthesis();
    const revise = value.match(/^revise_lesson:([^:]+):([^:]+)$/);
    if (revise) {
      setLearningHubTarget({ course: revise[1], lesson: revise[2] });
      switchView("courses");
      return;
    }
    if (value === "open_resume_dashboard") {
      setDashboardOpen(true);
      return;
    }
    if (value.startsWith("open:")) {
      const applyUrl = safeJobApplyUrl(value.slice(5));
      if (!applyUrl) {
        showToast("This job has an invalid application link.");
        return;
      }
      window.open(applyUrl, "_blank", "noopener,noreferrer");
      return;
    }
    if (value === "action:open_billing") {
      setSettingsTab("billing");
      setSettingsOpen(true);
      return;
    }
    sendMessage(value, undefined, false, label);
  }

  function expireAptitudeQuestion() {
    if (!currentChat || !user) return;
    const chatId = currentChat.id;
    const flowState = aptitudeStates[chatId];
    if (!flowState || flowState.step !== "awaiting_question" || !flowState.question) return;
    const timeoutKey = `${flowState.testId || ""}:${flowState.question.sequence}:${flowState.question.deadline_at_ms || ""}`;
    // This guard lives above the question panel, so moving/remounting that
    // panel after a chat update can never submit the same timeout twice.
    if (aptitudeTimeoutSubmissions.current.has(timeoutKey)) return;
    aptitudeTimeoutSubmissions.current.add(timeoutKey);
    setTyping(true);
    handleAptitudeText(flowState, "__aptitude_timeout__", user)
      .then(({ state: nextState, messages }) => {
        if (flowState.testId && aptitudeFinalizedAttempts.current.has(flowState.testId)) return;
        if (flowState.testId && (nextState.step === "completed" || !nextState.testId)) aptitudeFinalizedAttempts.current.add(flowState.testId);
        setAptitudeStates((prev) => ({ ...prev, [chatId]: nextState as AptitudeFlowState }));
        appendAgentMessages(chatId, messages);
      })
      .catch((error) => {
        appendAgentMessages(chatId, [{ text: `The timer expired, but the answer could not be submitted: ${(error as Error).message}` }]);
      })
      .finally(() => setTyping(false));
  }

  function handleRunCode(code: string) {
    if (!currentChatId) return;
    const chatId = currentChatId;
    const flowState = codeforgeStates[chatId];
    if (!flowState) return;
    setCodeBusy(true);
    runCodeForgeCode(flowState, code).then(({ state: nextState, messages }) => {
      setCodeforgeStates((prev) => ({ ...prev, [chatId]: keepLiveProctoring(prev[chatId], flowState, nextState) }));
      appendAgentMessages(chatId, messages);
      setCodeBusy(false);
    });
  }

  function handleSubmitCode(code: string) {
    if (!currentChatId) return;
    const chatId = currentChatId;
    const flowState = codeforgeStates[chatId];
    if (!flowState) return;
    setCodeBusy(true);
    submitCodeForgeCode(flowState, code).then(({ state: nextState, messages }) => {
      setCodeforgeStates((prev) => ({ ...prev, [chatId]: keepLiveProctoring(prev[chatId], flowState, nextState) }));
      appendAgentMessages(chatId, messages);
      setCodeBusy(false);
    });
  }

  /** A problem picked in the problem list opens in the current Coding Practice chat. */
  function handleOpenListedProblem(target: Parameters<typeof openCodeForgeProblem>[1]) {
    if (!currentChatId) return;
    const chatId = currentChatId;
    const flowState = codeforgeStates[chatId];
    if (!flowState) return;
    setProblemSetOpen(false);
    setTyping(true);
    openCodeForgeProblem(flowState, target).then(({ state: nextState, messages }) => {
      setCodeforgeStates((prev) => ({ ...prev, [chatId]: keepLiveProctoring(prev[chatId], flowState, nextState) }));
      appendAgentMessages(chatId, messages);
      setTyping(false);
    });
  }

  /** Starts or continues a Professional assessment in the current Coding Practice chat. */
  function handleStartAssessment(...args: Parameters<typeof enterAssessment> extends [unknown, ...infer Rest] ? Rest : never) {
    if (!currentChatId) return;
    const chatId = currentChatId;
    const flowState = codeforgeStates[chatId];
    if (!flowState) return;
    setProblemSetOpen(false);
    setTyping(true);
    enterAssessment(flowState, ...args).then(({ state: nextState, messages }) => {
      setCodeforgeStates((prev) => ({ ...prev, [chatId]: keepLiveProctoring(prev[chatId], flowState, nextState) }));
      appendAgentMessages(chatId, messages);
      setTyping(false);
    });
  }

  /** The proctoring screen of a Coding Practice test reports its session:
   * keep its id for every run, and open an assessment's first problem once
   * the camera is on. */
  function handleCodeforgeProctorSession(chatId: string, session: ProctorState) {
    if (session.status !== "active") return;
    setCodeforgeStates((prev) => {
      const state = prev[chatId];
      return !state || state.proctorSessionId === session.id ? prev : { ...prev, [chatId]: { ...state, proctorSessionId: session.id } };
    });
    const state = codeforgeStatesRef.current[chatId];
    const assessment = state?.assessment;
    if (!state || !assessment || !state.awaitingCamera || session.ref !== `assessment:${assessment.id}`
      || assessmentsOpening.current.has(assessment.id)) return;
    assessmentsOpening.current.add(assessment.id);
    setTyping(true);
    startProctoredAssessment(state, session.id).then(({ state: nextState, messages }) => {
      setCodeforgeStates((prev) => ({ ...prev, [chatId]: nextState }));
      appendAgentMessages(chatId, messages);
    }).finally(() => {
      assessmentsOpening.current.delete(assessment.id);
      setTyping(false);
    });
  }

  function handleAttachFiles(files: FileList) {
    if (!currentChatId || !user) return;
    const chatId = currentChatId;
    const chat = chats.find((c) => c.id === chatId);
    const agent = chat ? findAgent(chat.agentId) : undefined;

    if (agent?.kind === "capstone") {
      const flowState = capstoneStates[chatId] ?? createInitialCapstoneState(user);
      const { state: mergedState, messages } = mergeCapstoneFiles(flowState, Array.from(files));
      setCapstoneStates((prev) => ({ ...prev, [chatId]: mergedState }));
      appendAgentMessages(chatId, messages);

      if (mergedState.docxFile && mergedState.zipFile) {
        setTyping(true);
        submitCapstoneFiles(mergedState).then(({ state: finalState, messages: finalMessages }) => {
          setCapstoneStates((prev) => ({ ...prev, [chatId]: finalState }));
          void fetchRegradeOffers().then(setRegradeOffers).catch(() => undefined);
          appendAgentMessages(chatId, finalMessages);
          setTyping(false);
          // Grading can take a few minutes: say so even if they looked away.
          if (finalState.vivaRetryPending && finalState.vivaAttempt === 0) {
            showToast("✅ Project submitted and passed grading. Your viva is ready: press Start viva when you are.");
          }
        });
      }
      return;
    }

    // Resume Builder and Job Fetch read documents, not pictures: a pasted
    // screenshot used to be taken for a resume and fail later on.
    if (agent?.kind === "resume-builder" || agent?.kind === "job-fetch") {
      const allowed = agent.kind === "resume-builder" ? /\.(pdf|docx?|txt|zip)$/i : /\.(pdf|docx?)$/i;
      const rejected = Array.from(files).find((file) => !allowed.test(file.name));
      if (rejected) {
        showToast(agent.kind === "resume-builder"
          ? `${rejected.name} can't be read here. Upload your resume as PDF, DOC, DOCX or TXT, or your LinkedIn export as a ZIP.`
          : `${rejected.name} can't be read here. Upload your resume as PDF, DOC or DOCX.`);
        return;
      }
    }

    if (agent?.kind === "resume-builder") {
      const file = Array.from(files)[0];
      if (!file) return;
      setTyping(true);
      importResumeBuilderFile(resumeBuilderStates[chatId] ?? createInitialResumeBuilderState(), user, file).then(({ state, messages }) => {
        setResumeBuilderStates((prev) => ({ ...prev, [chatId]: state }));
        appendAgentMessages(chatId, messages);
        setTyping(false);
      });
      return;
    }

    if (agent?.kind === "job-fetch") {
      const file = Array.from(files)[0];
      if (!file) return;
      setJobFetchPendingFiles((prev) => ({ ...prev, [chatId]: file }));
      return;
    }

    if (agent?.kind === "mock-interview") {
      if (files.length > 1) {
        showToast("Attach one resume at a time.");
        return;
      }
      const file = Array.from(files)[0];
      if (!file) return;
      const flowState = mockInterviewStates[chatId];
      if (flowState?.step !== "awaiting_resume") {
        showToast("Choose Upload a resume in Mock Interview before attaching your resume.");
        return;
      }
      if (!/\.(pdf|docx|txt)$/i.test(file.name) || file.size > 5 * 1024 * 1024) {
        showToast("Upload one PDF, DOCX, or TXT resume up to 5 MB.");
        return;
      }
      setMockInterviewPendingFiles((prev) => ({ ...prev, [chatId]: file }));
      return;
    }

    showToast("File attachments work in the Capstone Project, Resume Builder, Job Fetch and Mock Interview chats.");
  }

  function handleNavAction(action: "my-agents" | "workflows" | "saved" | "settings" | "playground" | "admin" | "readiness" | "organization" | "leaderboard" | "learning-dashboard" | "assessments" | "courses" | "company-prep") {
    if (action === "settings") {
      setSettingsTab("general");
      setSettingsOpen(true);
      return;
    }
    if (action === "playground") {
      setPlaygroundOpen(true);
      return;
    }
    if (action === "my-agents") {
      switchView("store");
      return;
    }
    if (action === "admin" && user?.isAdmin) {
      switchView("admin");
      return;
    }
    if (action === "readiness" || action === "organization" || action === "leaderboard" || action === "learning-dashboard" || action === "assessments" || action === "courses" || action === "company-prep") {
      switchView(action);
      return;
    }
    showToast("This section is coming soon.");
  }

  function handleUserMenuAction(action: "profile" | "settings" | "upgrade" | "logout") {
    if (action === "logout") handleLogout();
    if (action === "settings") { setSettingsTab("general"); setSettingsOpen(true); }
    if (action === "upgrade") { setSettingsTab("billing"); setSettingsOpen(true); }
    if (action === "profile") switchView("profile");
    setOpenMenu(null);
  }

  async function handleClearHistory() {
    if (chats.some((chat) => findAgent(chat.agentId)?.kind === "job-fetch")) {
      try {
        await clearJobConversations();
      } catch (error) {
        showToast(`Could not clear server-side Job Agent conversations: ${(error as Error).message}`);
        return;
      }
    }
    setChats((prev) => {
      saveChats([], prev.map((c) => c.id), true);
      return [];
    });
    setCapstoneStates({});
    setCodeforgeStates({});
    setAptitudeStates({});
    setCommunicationStates({});
    setResumeBuilderStates({});
    startNewChatLanding();
    setSettingsOpen(false);
    showToast("Chat history cleared.");
  }

  // A <name>.skilldara.com address no college uses shows only "not found";
  // while a college address loads, nothing flashes the main landing page.
  if (collegeHost === "missing") return <CollegeNotFound name={collegeHostName ?? ""} onRetry={retryHost} />;
  if (collegeHost === "loading" && !user) return <div className="college-loading" aria-busy="true" />;

  if (!user) {
    if (googleAuthPending) {
      return (
        <div className="login-overlay">
          <div className="login-card">
            <div className="login-logo">
              <Logo theme="light" size="md" />
            </div>
            <p className="login-sub">Signing you in with Google…</p>
          </div>
        </div>
      );
    }
    // A college's page goes straight to its own sign-in.
    if (college) return <LoginOverlay college={college} onAuthenticate={handleAuthenticate} />;
    if (!showLogin) return <LandingPage onLogin={openLogin} />;
    return <LoginOverlay onAuthenticate={handleAuthenticate} onBack={closeLogin} />;
  }

  // Password accounts verify their email before anything else; the server
  // refuses the agents until then, so there is nothing else to show.
  if (user.needsEmailVerification) {
    return (
      <VerifyEmailScreen
        email={user.email}
        onLogout={handleLogout}
        onVerified={(authUser) => {
          const verifiedUser = toUser(authUser);
          localStorage.setItem("digidara_user", JSON.stringify(verifiedUser));
          setUser(verifiedUser);
          showToast("Email verified. Welcome to SkillDARA!");
        }}
      />
    );
  }

  // Every learner says what they are preparing for once, right after
  // sign-up; an account an organization created also gives its consent.
  if (learnerLoaded && learnerSummary && (!learnerSummary.profile.onboarding_completed || learnerSummary.consent_required)) {
    return (
      <OnboardingScreen
        name={user.name}
        summary={learnerSummary}
        onLogout={handleLogout}
        onDone={(summary) => {
          setLearnerSummary(summary);
          showToast("You are all set. Every agent now knows your goal.");
        }}
      />
    );
  }

  const currentChat = chats.find((c) => c.id === currentChatId) || null;
  const currentAgent = currentChat ? findAgent(currentChat.agentId) || DEFAULT_AGENT : DEFAULT_AGENT;
  const isHome = view === "chat" && newChatPending;
  const HELP_TITLES: Partial<Record<View, string>> = { profile: "Profile", readiness: "Job readiness", organization: "Organization", "help-center": "Help center", "release-notes": "Release notes", contact: "Contact support", "bug-report": "Report a bug" };
  const topbarTitle = HELP_TITLES[view] ?? (view === "store" ? "My Agents" : !isHome && currentChat ? currentAgent.name : "");
  const isCapstoneChat = currentAgent.kind === "capstone";
  const isCodeForgeChat = currentAgent.kind === "codeforge";
  const isAptitudeChat = currentAgent.kind === "aptitude";
  const isCommunicationChat = currentAgent.kind === "communication";
  const isResumeBuilderChat = currentAgent.kind === "resume-builder";
  const isCertificateChat = currentAgent.kind === "certificate";
  const isJobFetchChat = currentAgent.kind === "job-fetch";
  const isMockInterviewChat = currentAgent.kind === "mock-interview";
  // The SkillDARA Assistant (general chat): voice goes to OpenAI transcription.
  certificateStatesRef.current = certificateStates;
  const capstoneState = currentChat ? capstoneStates[currentChat.id] : undefined;
  // A viva question is waiting: answered in the viva panel (voice or typing).
  const capstoneVivaLive = isCapstoneChat && capstoneState?.step === "awaiting_viva_answer"
    && !capstoneState.vivaRetryPending && !!capstoneState.vivaQuestionText;
  const codeforgeState = currentChat ? codeforgeStates[currentChat.id] : undefined;
  // Every assessment and Hard/Professional practice run under the camera.
  const codeforgeProctorRefId = isCodeForgeChat && currentChat ? codeforgeProctorRef(currentChat.id, codeforgeState) : null;
  const aptitudeState = currentChat ? aptitudeStates[currentChat.id] : undefined;
  const communicationState = currentChat ? communicationStates[currentChat.id] : undefined;
  const resumeBuilderState = currentChat ? resumeBuilderStates[currentChat.id] : undefined;
  const certificateState = currentChat ? certificateStates[currentChat.id] : undefined;
  const jobFetchState = currentChat ? jobFetchStates[currentChat.id] : undefined;
  const mockInterviewState = currentChat ? mockInterviewStates[currentChat.id] : undefined;
  const liveInterview = isMockInterviewChat && mockInterviewState && (["awaiting_greeting", "awaiting_introduction", "in_interview", "awaiting_interview_close"].includes(mockInterviewState.step) || ((mockInterviewState.step === "report_pending" || mockInterviewState.step === "completed") && mockInterviewState.summary));
  const latestMockInterviewAgentText = currentChat?.messages.at(-1)?.role === "agent" ? currentChat.messages.at(-1)?.text : undefined;
  const mockInterviewContextTextIsDuplicated = (() => {
    if (!latestMockInterviewAgentText || !mockInterviewState) return false;
    if (mockInterviewState.step === "awaiting_greeting") {
      return latestMockInterviewAgentText.trim() === (mockInterviewState.lastAgentMessage || "").trim();
    }
    if (mockInterviewState.step === "awaiting_introduction") {
      return latestMockInterviewAgentText.trim().endsWith(MOCK_INTERVIEW_OPENING_PROMPT);
    }
    if (mockInterviewState.step === "awaiting_interview_close") {
      const normalize = (value: string) => value.replace(/\s+/g, " ").trim();
      const speech = mockInterviewState.conversationSpeech || MOCK_INTERVIEW_CLOSING_PROMPT;
      const combined = [mockInterviewState.conversationTransition, speech].filter(Boolean).join(" ");
      return normalize(latestMockInterviewAgentText) === normalize(speech)
        || (Boolean(mockInterviewState.conversationTransition) && normalize(latestMockInterviewAgentText) === normalize(combined));
    }
    if (mockInterviewState.step === "in_interview" && mockInterviewState.question) {
      if (/(?:^|\n\n)Question \d+(?: of \d+)?:\n\n/.test(latestMockInterviewAgentText)
        && latestMockInterviewAgentText.trimEnd().endsWith(mockInterviewState.question)) {
        return true;
      }
      const normalize = (value: string) => value.replace(/\s+/g, " ").trim();
      const normalizedLatest = normalize(latestMockInterviewAgentText);
      if (mockInterviewState.conversationTransition && normalizedLatest === normalize(mockInterviewState.conversationTransition)) {
        return true;
      }
      if (mockInterviewState.conversationSpeech
        && mockInterviewState.conversationSpeech !== mockInterviewState.question
        && normalizedLatest === normalize(mockInterviewState.conversationSpeech)) {
        return true;
      }
      return false;
    }
    return false;
  })();
  // A Hard/Professional interview or viva, or an assessment, runs inside the
  // proctoring screen. It lives outside the chat: the panel is drawn in the latest
  // agent message, which changes with every answer, and being redrawn there closed
  // the camera and full screen and asked for consent again on each question.
  const proctorWrap: ProctorWrap | null = currentChat && liveInterview && mockInterviewState?.step === "in_interview" && mockInterviewState.interviewId
    && (mockInterviewProctored(mockInterviewState.difficulty) || Boolean(mockInterviewState.proctorSessionId))
    ? {
      key: `proctor:${currentChat.id}:${mockInterviewState.interviewId}`, agentName: "mock_interview_agent",
      refId: String(mockInterviewState.interviewId), sessionId: mockInterviewState.proctorSessionId,
      label: mockInterviewState.assessmentTitle || "Hard / Professional mock interview",
      onTerminate: () => sendMessage("exit_interview", undefined, false, "Test ended by proctoring"),
    }
    : currentChat && capstoneVivaLive && capstoneState && vivaProctored(capstoneState.difficulty) && capstoneState.vivaSubmissionId
      ? {
        key: `proctor:${currentChat.id}:${capstoneState.vivaSubmissionId}:${capstoneState.vivaAttempt ?? 1}`,
        agentName: "capstone_project_agent",
        refId: `${capstoneState.vivaSubmissionId}:${capstoneState.vivaAttempt ?? 1}`,
        label: "Capstone viva",
        onTerminate: () => sendMessage(VIVA_PROCTOR_END_ACTION, undefined, false, "Viva ended by proctoring"),
      }
      : currentChat && codeforgeProctorRefId
        ? {
          // A new sitting (after 3 warnings) or another assessment is a new test: a new key.
          key: `proctor:${currentChat.id}:${codeforgeProctorRefId}`,
          agentName: "codeforge_agent",
          refId: codeforgeProctorRefId,
          label: codeforgeState?.assessment ? `Professional assessment · ${codeforgeState.assessment.technology}` : "Hard / Professional coding test",
          onTerminate: () => sendMessage(CODEFORGE_PROCTOR_END_ACTION, undefined, false, "Test ended by proctoring"),
          onSession: (session) => handleCodeforgeProctorSession(currentChat.id, session),
        }
        : null;
  const livePanel: ReactNode = currentChat && liveInterview && mockInterviewState
    ? <MockInterviewPanel key={`${currentChat.id}:${mockInterviewState.interviewId ?? "pre"}`} state={mockInterviewState} busy={typing} onAnswer={(answer, timing) => sendMessage(answer || "Time expired without an answer", undefined, answer === FINALIZE_REVEAL_ACTION, answer === "skip_introduction" ? "Skip introduction" : undefined, { answer, timing })} onViewFeedback={() => sendMessage("show_feedback", undefined, false, "View score and feedback")} onExit={(reason) => reason === "inactive" ? sendMessage("exit_interview_inactive", undefined, false, "No answer - interview ended") : sendMessage("exit_interview", undefined, false, "Exit interview")} onRetryReport={() => sendMessage("retry_report", undefined, false, "Retry full report")} onPracticeWeakTopics={handlePracticeWeakTopics} />
    : currentChat && capstoneVivaLive && capstoneState
      ? <CapstoneVivaPanel key={`${currentChat.id}:${capstoneState.vivaSubmissionId}:${capstoneState.vivaAttempt}`} state={capstoneState} busy={typing} onAnswer={(answer) => sendMessage(answer)} onTimeUp={() => sendMessage(VIVA_TIME_UP_ACTION, undefined, false, "Time's up")} />
      : undefined;
  const liveProctoredPanel: ReactNode = proctorWrap ? <div ref={setProctorSlot} /> : livePanel;

  const pendingFiles = isJobFetchChat && currentChat && jobFetchPendingFiles[currentChat.id]
    ? [jobFetchPendingFiles[currentChat.id]!]
    : isMockInterviewChat && mockInterviewState?.step === "awaiting_resume" && currentChat && mockInterviewPendingFiles[currentChat.id]
      ? [mockInterviewPendingFiles[currentChat.id]!]
    : capstonePendingFiles(capstoneState);

  function handleRemovePendingFile(index: number) {
    if (!currentChatId) return;
    if (isJobFetchChat) {
      setJobFetchPendingFiles((prev) => ({ ...prev, [currentChatId]: null }));
      return;
    }
    if (isMockInterviewChat) {
      setMockInterviewPendingFiles((prev) => ({ ...prev, [currentChatId]: null }));
      return;
    }
    if (isCapstoneChat && capstoneState) {
      const toRemove = capstonePendingFiles(capstoneState)[index];
      if (toRemove && toRemove === capstoneState.imageFile) {
        setCapstoneStates((prev) => ({ ...prev, [currentChatId]: { ...prev[currentChatId], imageFile: undefined } }));
      } else if (toRemove === capstoneState.docxFile) {
        setCapstoneStates((prev) => ({ ...prev, [currentChatId]: { ...prev[currentChatId], docxFile: undefined } }));
      } else if (toRemove === capstoneState.zipFile) {
        setCapstoneStates((prev) => ({ ...prev, [currentChatId]: { ...prev[currentChatId], zipFile: undefined } }));
      }
    }
  }
  const systemOnline = isCapstoneChat ? capstoneOnline : isCodeForgeChat ? codeforgeOnline : isAptitudeChat ? aptitudeOnline : isCommunicationChat ? communicationOnline : isResumeBuilderChat ? resumeBuilderOnline : isCertificateChat ? certificateOnline : isJobFetchChat ? jobFetchOnline : true;

  const CAPSTONE_STEP_LABELS: Record<string, string> = {
    awaiting_topic_request: "Choosing a topic",
    awaiting_topic_choice: "Choose a project",
    awaiting_timer_confirm: "Ready to start",
    awaiting_submission: "Project in progress",
    not_eligible: "Verification required",
    graded: "Graded",
  };
  const CODEFORGE_STEP_LABELS: Record<string, string> = {
    awaiting_course: "Choose a course",
    awaiting_technology: "Choose a technology",
    awaiting_topic: "Choose a topic",
    awaiting_problem: "Choose a problem",
    awaiting_code: "Solving a problem",
  };
  const COMMUNICATION_STEP_LABELS: Record<string, string> = {
    main_menu: "Choose what to practice",
    awaiting_writing_topic: "Choose a writing topic",
    awaiting_speaking_topic: "Choose a speaking topic",
    awaiting_pronunciation_mode: "Choose a pronunciation mode",
    writing_turn: "Writing practice",
    writing_result: "Writing practice",
    writing_chat_turn: "Writing practice",
    speaking_turn: "Speaking practice",
    pronunciation_turn: "Pronunciation practice",
  };

  let connectorStatus: string | undefined;
  let connectorPendingTask: string | null | undefined;
  let connectorDifficultyPicker: { value: "easy" | "medium" | "hard"; onChange: (value: "easy" | "medium" | "hard") => void } | undefined;
  let connectorQuickActions: ChatOption[] | undefined;
  let typingLabel: string | undefined;

  if (isCapstoneChat && capstoneState) {
    connectorStatus = CAPSTONE_STEP_LABELS[capstoneState.step] ?? capstoneState.step;
    connectorPendingTask = capstoneState.step === "awaiting_submission" && capstoneState.deadlineAt
      ? `Deadline ${new Date(capstoneState.deadlineAt).toLocaleString()}`
      : capstoneState.step === "awaiting_topic_choice"
        ? "Pick project A or B to continue"
        : null;
    // No difficulty picker: the project follows the learner's Job Readiness level.
    if (typing) {
      if (capstoneState.step === "awaiting_topic_request") {
        typingLabel = "Searching the web for real project ideas and generating two options…";
      } else if (capstoneState.step === "awaiting_topic_choice") {
        typingLabel = "Writing your detailed project requirements…";
      } else if (capstoneState.step === "awaiting_submission") {
        typingLabel = "Grading your submission — running your code, verifying the output, and scoring quality…";
      } else if (capstoneState.step === "awaiting_viva_answer") {
        typingLabel = "Checking your answer…";
      }
    }
  } else if (isCodeForgeChat && codeforgeState) {
    connectorStatus = CODEFORGE_STEP_LABELS[codeforgeState.step] ?? codeforgeState.step;
    const running = codeforgeState.assessment;
    connectorPendingTask = running
      ? `Professional assessment · problem ${running.position} of ${running.items.length}${running.deadline
        ? ` · ends ${new Date(running.deadline).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}` : ""}`
      : codeforgeState.step === "awaiting_code" && codeforgeState.problemName
        ? `Solve: ${codeforgeState.problemName}`
        : null;
  } else if (isAptitudeChat && aptitudeState) {
    connectorStatus = aptitudeState.step === "completed" ? "Test completed" : aptitudeState.step === "awaiting_next_question" ? "Next question pending" : aptitudeState.question ? `Question ${aptitudeState.question.sequence}` : "Ready to practice";
    connectorPendingTask = typing && ["awaiting_level", "awaiting_language"].includes(aptitudeState.step)
      ? "Generating and validating all test questions..."
      : aptitudeState.question ? `${aptitudeState.question.category} · ${aptitudeState.question.difficulty}` : null;
    if (typing && ["awaiting_level", "awaiting_language"].includes(aptitudeState.step)) {
      typingLabel = "Generating your complete aptitude test…";
    }
  } else if (isMockInterviewChat && mockInterviewState) {
    connectorStatus = mockInterviewState.step === "in_interview"
      ? `Question ${mockInterviewState.realQuestionIndex ?? mockInterviewState.questionOrder ?? 1} of ${mockInterviewState.totalQuestions ?? 10}`
      : mockInterviewState.step === "report_pending" ? "Report pending"
      : mockInterviewState.step === "completed" ? "Interview complete" : "Ready to interview";
    connectorPendingTask = typing ? "Preparing interview response…" : null;
  } else if (isCommunicationChat && communicationState) {
    connectorStatus = COMMUNICATION_STEP_LABELS[communicationState.step] ?? communicationState.step;
    connectorPendingTask = communicationState.activeModule && communicationState.currentItemText
      ? `Practicing: ${communicationState.currentItemText}`
      : null;
    if (communicationState.step === "main_menu") connectorQuickActions = COMMUNICATION_MENU_OPTIONS;
  } else if (isCertificateChat && certificateState) {
    connectorStatus = (certificateState.step === "awaiting_question" && certificateState.questions
      ? `${certificateState.topic} Exam (${(certificateState.currentQuestionIndex ?? 0) + 1}/${certificateState.questions.length})`
      : certificateState.step === "awaiting_chat_session"
        ? `${certificateState.topic || "Certification"} Exam (${(certificateState.currentQuestionIndex ?? 0) + 1}/${certificateState.totalQuestions ?? 30})`
      : certificateState.step === "awaiting_topic"
        ? "Choose an exam topic"
        : certificateState.step === "completed"
          ? "Exam completed"
          : certificateState.step === "exam_instructions"
            ? "Exam instructions"
            : "Certification Agent");
    connectorPendingTask = typing
      ? "Generating certification questions..."
      : null;
    if (typing && certificateState.step === "awaiting_topic") {
      typingLabel = "CertifyAI is generating your 30-question certification exam…";
    }
  }

  function handleChatBack() {
    if (currentChat && currentChat.agentId !== DEFAULT_AGENT.id) {
      switchView("store");
    } else {
      startNewChatLanding();
    }
  }

  return (
    <>
      <div className="app" id="app">
        <Sidebar
          theme={theme}
          planName={planName}
          user={displayUser ?? user}
          collapsed={sidebarCollapsed && !isMobile}
          onCloseMobile={() => setMobileOpen(false)}
          mobileOpen={mobileOpen}
          homeActive={isHome}
          activeView={view}
          inOrganization={Boolean(learnerSummary?.membership)}
          college={collegeBrand}
          chats={chats}
          currentChatId={currentChatId}
          userMenuOpen={openMenu === "user"}
          openChatMenuId={openChatMenuId}
          onToggleCollapse={() => setSidebarCollapsed((v) => !v)}
          onNewChat={startNewChatLanding}
          onGoHome={startNewChatLanding}
          onOpenChat={openChatById}
          onNavAction={handleNavAction}
          onOpenHelpPage={(page) => { setOpenMenu(null); switchView(page); }}
          onToggleChatMenu={(chatId, e) => {
            e.stopPropagation();
            setOpenChatMenuId((id) => (id === chatId ? null : chatId));
          }}
          onRenameChat={handleRenameChat}
          onTogglePinChat={handleTogglePinChat}
          onDeleteChat={handleDeleteChat}
          onToggleUserMenu={(e) => {
            e.stopPropagation();
            setOpenMenu((m) => (m === "user" ? null : "user"));
          }}
          onUserMenuAction={handleUserMenuAction}
        />

        <main className="main">
          <Topbar
            title={topbarTitle}
            user={displayUser ?? user}
            notifOpen={openMenu === "notif"}
            dashboardAvailable={(isCapstoneChat || isCodeForgeChat || isAptitudeChat || isCommunicationChat || isResumeBuilderChat || isJobFetchChat) && !!currentChat}
            dashboardOpen={dashboardOpen}
            onToggleDashboard={() => setDashboardOpen((open) => !open)}
            systemOnline={systemOnline}
            onDismissNotification={(notification) => dismissNotification(notification.key)}
            notifications={[...regradeNotifications(regradeOffers), ...buildPendingNotifications({
              chats, capstone: capstoneStates, codeforge: codeforgeStates, aptitude: aptitudeStates, communication: communicationStates,
              resumeBuilder: resumeBuilderStates, certificate: certificateStates, mockInterview: mockInterviewStates, jobFetch: jobFetchStates,
            })].filter((notification) => !dismissedNotifs.includes(notification.key))}
            onOpenNotification={(notification) => {
              setOpenMenu(null);
              if (notification.chatId) openChatById(notification.chatId);
              else openRegrade(notification.id);
            }}
            onToggleMobileMenu={() => setMobileOpen((v) => !v)}
            onToggleNotif={(e) => {
              e.stopPropagation();
              setOpenMenu((m) => (m === "notif" ? null : "notif"));
            }}
          />

          {view === "store" && (
            <StoreView
              activeTab={activeTab}
              searchTerm={searchTerm}
              onTabChange={setActiveTab}
              onSearchChange={setSearchTerm}
              onOpenAgent={openAgentDetails}
            />
          )}

          {view === "profile" && (
            <Suspense fallback={<ScreenLoading />}><ProfileView
              user={displayUser ?? user}
              prefs={profilePrefs}
              onSaveProfile={handleSaveProfile}
              chats={chats}
              planName={planName}
              onBack={startNewChatLanding}
              onUpgrade={() => { setSettingsTab("billing"); setSettingsOpen(true); }}
            /></Suspense>
          )}

          {(view === "help-center" || view === "release-notes" || view === "contact" || view === "bug-report") && (
            <Suspense fallback={<ScreenLoading />}><HelpPage
              page={view}
              user={user}
              theme={theme}
              onBack={startNewChatLanding}
              onNavigate={(page) => switchView(page)}
              onToast={showToast}
            /></Suspense>
          )}

          {view === "admin" && user.isAdmin && <Suspense fallback={<ScreenLoading />}><AdminShell user={user} onBack={() => switchView("store")} /></Suspense>}

          {view === "readiness" && learnerSummary && (
            <Suspense fallback={<ScreenLoading />}><ReadinessView summary={learnerSummary} onSummaryChange={setLearnerSummary} onBack={startNewChatLanding} onToast={showToast} /></Suspense>
          )}

          {view === "organization" && learnerSummary && (
            <Suspense fallback={<ScreenLoading />}><OrganizationView summary={learnerSummary} onSummaryChange={setLearnerSummary} onBack={startNewChatLanding} onToast={showToast} /></Suspense>
          )}

          {view === "assessments" && (
            <Suspense fallback={<ScreenLoading />}>
              <MyAssessments onBack={startNewChatLanding} onJoin={() => switchView("organization")}
                onOpen={(token) => setSharedLink({ kind: "assessment", token })} />
            </Suspense>
          )}

          {view === "courses" && (
            <Suspense fallback={<ScreenLoading />}><Courses onBack={startNewChatLanding} onOpenAgent={openAgentChat} onBuyCoins={() => { setSettingsTab("billing"); setSettingsOpen(true); }} onOpenCompanyPrep={() => switchView("company-prep")} initialCourse={learningHubTarget?.course} initialLesson={learningHubTarget?.lesson} /></Suspense>
          )}

          {view === "company-prep" && (
            <Suspense fallback={<ScreenLoading />}><CompanyPrep onBack={startNewChatLanding} onOpenAgent={openAgentChat} onBuyCoins={() => { setSettingsTab("billing"); setSettingsOpen(true); }} /></Suspense>
          )}

          {view === "learning-dashboard" && (
            <Suspense fallback={<ScreenLoading />}><LearningDashboard onBack={startNewChatLanding} userName={user?.name}
              onNavigate={(target) => switchView(target)} onOpenAgent={openAgentChat} /></Suspense>
          )}

          {view === "leaderboard" && (
            <Suspense fallback={<ScreenLoading />}>
              <div className="pv-page rd-page lb-page"><div className="pv-inner">
                <button className="hp-back" onClick={startNewChatLanding}>← Back</button>
                <Leaderboard onToast={showToast} />
              </div></div>
            </Suspense>
          )}

          {(view === "readiness" || view === "organization") && !learnerSummary && (
            <div className="pv-page"><div className="pv-inner"><p className="rd-muted">{learnerLoaded ? "This page could not be loaded. Please try again shortly." : "Loading…"}</p></div></div>
          )}

          {view === "chat" && newChatPending && (
            <NewChatLanding
              onOpenLeaderboard={() => switchView("leaderboard")}
              onSend={startNewChatWithMessage}
              onOpenAgent={openAgentChat}
              onStartVoice={startVoiceChat}
              userName={user?.name}
              onAttachClick={() => showToast("Start a chat first, then attach a file — attachments are only available once you're chatting with an agent that supports them, like the Capstone Project Agent.")}
            />
          )}

          {view === "chat" && !newChatPending && currentChat && (
            <div className="chat-workspace">
              <ChatView
                chat={currentChat}
                agent={currentAgent}
                user={user}
                typing={typing}
                typingLabel={typingLabel}
                onBossNavigate={bossNavigate}
                composerDisabled={((isCertificateChat || isAptitudeChat || isMockInterviewChat || isResumeBuilderChat) && typing) || (isCommunicationChat && communicationState?.step === "writing_turn" && communicationState.writingMode === "write" && typing)}
                hideComposer={(isMockInterviewChat && ["awaiting_greeting", "awaiting_introduction", "in_interview", "awaiting_interview_close"].includes(mockInterviewState?.step ?? "")) || capstoneVivaLive}
                onBack={handleChatBack}
                onSend={sendMessage}
                onChooseOption={handleChooseOption}
                onEditMessage={isMockInterviewChat ? undefined : editMessage}
                canEditMessage={canEditMessage}
                attachEnabled={isCapstoneChat || isResumeBuilderChat || isJobFetchChat || isMockInterviewChat && mockInterviewState?.step === "awaiting_resume"}
                // Resume Builder also imports the LinkedIn data-export zip.
                attachAccept={isResumeBuilderChat ? ".pdf,.doc,.docx,.txt,.zip" : isJobFetchChat ? ".pdf,.doc,.docx" : isMockInterviewChat ? ".pdf,.docx,.txt" : ".docx,.zip"}
                // Only the Capstone agent reads images (questions about a screenshot).
                attachPhotos={isCapstoneChat}
                pendingFiles={pendingFiles}
                onAttachFiles={handleAttachFiles}
                onRemovePendingFile={handleRemovePendingFile}
                onAttachDisabled={() => showToast(isMockInterviewChat ? "Choose Upload a resume in Mock Interview before attaching your resume." : "File attachments work in the Capstone Project, Resume Builder, Job Fetch and Mock Interview chats.")}
                onAttachUnsupported={showToast}
                codeMode={isCodeForgeChat && codeforgeState?.step === "awaiting_code"}
                codeSeed={codeforgeState?.starterCode}
                codeBusy={codeBusy}
                onRunCode={handleRunCode}
                onSubmitCode={handleSubmitCode}
                // Every agent's microphone is transcribed by the same OpenAI GPT
                // model (the Communication Coach through its own backend), on
                // every device -- never the browser's built-in recognizer.
                transcribeAudio={isCommunicationChat && communicationState?.authToken
                  ? (audio) => transcribeCommunicationAudio(
                      communicationState.authToken!,
                      audio,
                      communicationState.step === "pronunciation_turn" ? PRONUNCIATION_HINT : undefined
                    )
                  : transcribeGeneralAudio}
                alwaysRecordVoice
                // Live text: the words appear in the box while the learner speaks.
                previewAudio={isCommunicationChat && communicationState?.authToken
                  ? (audio) => previewCommunicationAudio(
                      communicationState.authToken!,
                      audio,
                      communicationState.step === "pronunciation_turn" ? PRONUNCIATION_HINT : undefined
                    )
                  : transcribeGeneralAudio}
                multilineMode={isCommunicationChat && communicationState?.step === "writing_turn" && communicationState.writingMode === "write"}
                multilinePlaceholder="Write your paragraph here..."
                multilineSubmitLabel="Submit Answer"
                multilineClassName="writing-paragraph-composer"
                multilineWordTarget={isCommunicationChat && communicationState?.step === "writing_turn" && communicationState.writingMode === "write"
                  ? ({ easy: 90, medium: 135, hard: 190 }[communicationState.difficulty])
                  : undefined}
                connectorStatus={connectorStatus}
                connectorPendingTask={connectorPendingTask}
                connectorDifficultyPicker={connectorDifficultyPicker}
                hideLatestContextMessage={(isAptitudeChat && aptitudeState?.step === "awaiting_question") || (isMockInterviewChat && mockInterviewContextTextIsDuplicated)}
                contextPanel={isAptitudeChat && aptitudeState && aptitudeState.step !== "awaiting_next_question" && aptitudeState.step !== "completed" && !aptitudeState.connectError ? <AptitudePracticePanel state={aptitudeState} onChoose={chooseAptitude} onExpire={expireAptitudeQuestion} hintPending={typing && aptitudeState.step === "awaiting_question" && currentChat.messages.at(-1)?.role === "user" && ["hint", "get a hint"].includes(currentChat.messages.at(-1)?.text.trim().toLowerCase() ?? "")} exitPending={typing} /> : liveInterview
                  ? liveProctoredPanel
                  : capstoneVivaLive && capstoneState
                    ? liveProctoredPanel
                    : isCodeForgeChat && codeforgeProctorRefId
                      ? liveProctoredPanel
                      : undefined}
                connectorQuickActions={connectorQuickActions}
                onConnectorQuickAction={sendMessage}
                dailyChallengeStatus={isCommunicationChat ? dailyChallengeStatus : undefined}
                onDailyChallenge={() => sendMessage("daily_challenge")}
                immersiveSpeaking={isCommunicationChat && communicationState?.step === "speaking_turn"}
                gdLive={isCommunicationChat && communicationState?.step === "gd_turn"
                  ? {
                      active: true,
                      topic: communicationState.gdTopicTitle || "Group Discussion",
                      round: communicationState.turnNumber ?? 1,
                      totalRounds: communicationState.totalTurns ?? 3,
                      turns: communicationState.gdTurns || [],
                      newTurns: communicationState.gdNewTurns || [],
                    }
                  : undefined}
                autoStopVoiceOnSilence={isCommunicationChat && communicationState?.step === "pronunciation_turn"}
                voiceOnly={isCommunicationChat && communicationState?.step === "pronunciation_turn"}
                composerSeed={isCommunicationChat && communicationState?.step === "writing_turn" ? communicationState.rewriteDraft : undefined}
                certificateExamInstructions={isCertificateChat && certificateState?.step === "exam_instructions"
                  ? {
                      topic: certificateState.topic || "Certification",
                      totalQuestions: certificateState.totalQuestions ?? 30,
                      onStart: () => sendMessage("start_certificate_exam", undefined, true),
                    }
                  : undefined}
                certificateExamTimer={isCertificateChat && certificateState?.step === "awaiting_chat_session" && certificateSecondsLeft !== null
                  ? {
                      secondsLeft: certificateSecondsLeft,
                      currentQuestion: (certificateState.currentQuestionIndex ?? 0) + 1,
                      totalQuestions: certificateState.totalQuestions ?? 30,
                    }
                  : undefined}
              />
              {isCapstoneChat && dashboardOpen && capstoneState && (
                <Suspense fallback={<ScreenLoading />}><AgentDashboard user={user} state={capstoneState} onClose={() => setDashboardOpen(false)} /></Suspense>
              )}
              {isCodeForgeChat && dashboardOpen && codeforgeState && (
                <Suspense fallback={<ScreenLoading />}><CodeForgeDashboard user={user} state={codeforgeState} onClose={() => setDashboardOpen(false)} /></Suspense>
              )}
              {isAptitudeChat && dashboardOpen && aptitudeState && (
                <Suspense fallback={<ScreenLoading />}><AptitudeDashboard user={user} state={aptitudeState} onClose={() => setDashboardOpen(false)} /></Suspense>
              )}
              {isCommunicationChat && dashboardOpen && communicationState && (
                <Suspense fallback={<ScreenLoading />}><CommunicationDashboard user={user} state={communicationState} onClose={() => setDashboardOpen(false)} /></Suspense>
              )}
              {isResumeBuilderChat && dashboardOpen && resumeBuilderState && (
                <Suspense fallback={<ScreenLoading />}><ResumeBuilderDashboard user={user} state={resumeBuilderState} onClose={() => setDashboardOpen(false)} /></Suspense>
              )}
              {isJobFetchChat && dashboardOpen && jobFetchState && (
                <Suspense fallback={<ScreenLoading />}><JobFetchDashboard user={user} state={jobFetchState} onClose={() => setDashboardOpen(false)} /></Suspense>
              )}
            </div>
          )}
        </main>
      </div>

      {proctorWrap && (() => {
        const { key, ...props } = proctorWrap;
        return <ProctorGate key={key} {...props} slot={proctorSlot}>{livePanel}</ProctorGate>;
      })()}

      {user && (
        <BossAssistant
          onNavigate={bossNavigate}
          agentId={view === "chat" && !newChatPending && currentChat ? currentAgent.id : ""}
          agentName={view === "chat" && !newChatPending && currentChat ? currentAgent.name : topbarTitle}
          getContext={() => (view === "chat" && !newChatPending && currentChat
            ? currentChat.messages.slice(-6).map((m) => `${m.role === "user" ? "Learner" : "Agent"}: ${m.text.slice(0, 400)}`).join("\n")
            : "")}
        />
      )}

      <RatingPrompt
        agent={view === "chat" && !newChatPending && currentChat ? currentAgent : null}
        chatId={view === "chat" && !newChatPending ? currentChatId : null}
        userId={user.id}
        onToast={showToast}
      />

      {lowPoints.open && !settingsOpen && (
        <LowPointsModal
          points={lowPoints.points}
          outOfPoints={lowPoints.outOfPoints}
          onClose={lowPoints.dismiss}
          onBuy={(planId) => { lowPoints.dismiss(); setBillingPlanId(planId); setSettingsTab("billing"); setSettingsOpen(true); }}
        />
      )}

      <SettingsModal
        appearance={appearance}
        onAppearanceChange={setAppearance}
        onLogout={handleLogout}
        initialTab={settingsTab}
        focusPlanId={billingPlanId}
        open={settingsOpen}
        user={displayUser ?? user}
        chats={chats}
        onOpenChat={(chatId) => {
          setSettingsOpen(false);
          openChatById(chatId);
        }}
        glowOn={glowOn}
        onClose={() => { setSettingsOpen(false); setBillingPlanId(null); }}
        onGlowToggle={setGlowOn}
        onClearHistory={handleClearHistory}
        onToast={showToast}
        onExportData={handleExportMyData}
        onDeleteAccount={handleDeleteAccount}
      />


      <CodeForgePlayground open={playgroundOpen} onClose={() => setPlaygroundOpen(false)} onToast={showToast} />
      <CodeForgeProblemSet open={problemSetOpen} sessionToken={codeforgeState?.sessionToken}
        courseSlug={problemSetScope.courseSlug} technologySlug={problemSetScope.technologySlug}
        onClose={() => setProblemSetOpen(false)} onOpenProblem={handleOpenListedProblem} onAssessment={handleStartAssessment} />

      <AgentDetailsModal
        agent={selectedAgent}
        onClose={() => setSelectedAgent(null)}
        onStartChat={startChatFromDetails}
      />

      {sharedLink && sharedLink.kind !== "assessment" && (
        <SharedLinkView link={sharedLink} onClose={() => setSharedLink(null)}
          onOpenOwnChat={(chatId) => { setSharedLink(null); openChatById(chatId); }} />
      )}
      {sharedLink?.kind === "assessment" && user && (
        <AssessmentGate token={sharedLink.token} onClose={() => setSharedLink(null)} onStart={startAssessmentChat} />
      )}
      {knowledgeRun && user && (
        <KnowledgeTestView key={knowledgeRun.sessionId} sessionId={knowledgeRun.sessionId} title={knowledgeRun.title} onClose={() => setKnowledgeRun(null)} />
      )}

      {collegeOffer && (
        <CollegeJoinPrompt offer={collegeOffer} onToast={showToast} onClose={dismissCollegeOffer}
          onJoined={() => { dismissCollegeOffer(); fetchLearnerSummary().then(setLearnerSummary).catch(() => undefined); }}
          onUseCode={() => { dismissCollegeOffer(); setView("organization"); }} />
      )}
      {!user.isAdmin && <TeamMessagesPopup userId={user.id} />}
      <Toast message={toastMsg} show={toastShow} />
      <SaveIndicator status={agentState.status} />
    </>
  );
}
