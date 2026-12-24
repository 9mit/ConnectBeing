"use client";

import { clientAction } from "@/lib/client-action";

import { useAsyncTask } from "@/lib/use-async-task";

import { useState, useEffect } from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import {
  Heart,
  Shield,
  Clock,
  Sparkles,
  MapPin,
  MessageCircle,
  Flag,
  Send,
  Pause,
  CheckCircle2,
} from "lucide-react";

import {
  setMatchmakingConsentAction,
  setMatchmakingPausedAction,
  getMatchmakingProfileAction,
  saveMatchmakingProfileAction,
  getDiscoveryStateAction,
  respondToCandidateAction,
  getConnectionsAction,
  getConnectionMessagesAction,
  sendConnectionMessageAction,
  reportAndBlockCandidateAction,
  reportAndBlockConnectionAction,
} from "@/actions/matchmaking";
import type {
  MatchmakingDiscoveryState,
  MatchmakingStatusSummary,
  PrivacySafeMatchCard,
} from "@/features/matchmaking";
import { BRAND } from "@/lib/brand";

interface Props {
  initialStatus: MatchmakingStatusSummary;
}

export function MatchmakingHub({ initialStatus }: Props) {
  const [enabled, setEnabled] = useState(initialStatus.enabled);
  const [paused, setPaused] = useState(initialStatus.paused);
  const [isAlreadyPaired, setIsAlreadyPaired] = useState(initialStatus.isAlreadyPaired);
  const [isQuarantined] = useState(initialStatus.isQuarantined);
  const [activeTab, setActiveTab] = useState<"discover" | "connections" | "settings">("discover");

  const [candidate, setCandidate] = useState<PrivacySafeMatchCard | null>(null);
  const [discoveryState, setDiscoveryState] = useState<MatchmakingDiscoveryState | null>(null);
  const [loadingCandidate, setLoadingCandidate] = useState(false);
  const [pending, runTask] = useAsyncTask((message) => setFeedback(message));

  // Connections
  const [connections, setConnections] = useState<
    Array<{
      id: string;
      partnerAge: number;
      partnerCountry: string;
      compatibilityScore: number;
      reasons: string[];
      createdAt: string;
    }>
  >([]);
  const [selectedConnectionId, setSelectedConnectionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<
    Array<{
      id: string;
      senderId: string;
      content: string;
      createdAt: string;
      isMine: boolean;
    }>
  >([]);
  const [newMessage, setNewMessage] = useState("");

  // Report Modal
  const [reportTarget, setReportTarget] = useState<{
    kind: "candidate" | "connection";
    id: string;
  } | null>(null);
  const [reportReason, setReportReason] = useState("inappropriate_behavior");
  const [reportDetails, setReportDetails] = useState("");

  // Feedback notifications
  const [feedback, setFeedback] = useState<string | null>(null);
  const [respondingAction, setRespondingAction] = useState<string | null>(null);

  // Editable matchmaking preferences (Settings tab)
  const [prefLoaded, setPrefLoaded] = useState(false);
  const [prefCountry, setPrefCountry] = useState(initialStatus.countryCode || "IN");
  const [prefAge, setPrefAge] = useState(initialStatus.age ?? 24);
  const [prefAgeMin, setPrefAgeMin] = useState(Math.max(18, (initialStatus.age ?? 24) - 6));
  const [prefAgeMax, setPrefAgeMax] = useState(Math.min(99, (initialStatus.age ?? 24) + 6));
  const [prefInterests, setPrefInterests] = useState("");
  const [prefHobbies, setPrefHobbies] = useState("");
  const [prefTraits, setPrefTraits] = useState("");
  const [prefCommStyle, setPrefCommStyle] = useState("thoughtful");
  const [prefGoals, setPrefGoals] = useState("meaningful_connection");

  const fetchNextCandidate = async () => {
    setLoadingCandidate(true);
    const res = await clientAction(() => getDiscoveryStateAction());
    if (res.ok) {
      setDiscoveryState(res.data);
      setCandidate(res.data.candidate);
      if (res.data.status === "paired") {
        setIsAlreadyPaired(true);
        setEnabled(false);
      }
    } else {
      setFeedback(res.error.message);
    }
    setLoadingCandidate(false);
  };

  const fetchConnections = async () => {
    const res = await clientAction(() => getConnectionsAction());
    if (res.ok) setConnections(res.data);
    else setFeedback(res.error.message);
  };

  const fetchPreferences = async () => {
    const res = await clientAction(() => getMatchmakingProfileAction());
    if (res.ok) {
      if (res.data) {
        setPrefCountry(res.data.countryCode);
        setPrefAge(res.data.age);
        setPrefAgeMin(res.data.ageRangeMin);
        setPrefAgeMax(res.data.ageRangeMax);
        setPrefInterests(res.data.interests.join(", "));
        setPrefHobbies(res.data.hobbies.join(", "));
        setPrefTraits(res.data.personalityTraits.join(", "));
        setPrefCommStyle(res.data.communicationStyle);
        setPrefGoals(res.data.relationshipGoals);
      }
      setPrefLoaded(true);
    } else {
      setFeedback(res.error.message);
    }
  };

  useEffect(() => {
    if (enabled && !paused && !isAlreadyPaired && !isQuarantined) {
      void fetchNextCandidate();
      void fetchConnections();
    }
  }, [enabled, paused, isAlreadyPaired, isQuarantined]);

  useEffect(() => {
    if (activeTab === "settings" && enabled && !prefLoaded) {
      void fetchPreferences();
    }
  }, [activeTab, enabled, prefLoaded]);

  useEffect(() => {
    let active = true;
    setMessages([]);
    if (selectedConnectionId) {
      void clientAction(() => getConnectionMessagesAction(selectedConnectionId)).then(res => {
        if (!active) return;
        if (res.ok) setMessages(res.data);
        else setFeedback(res.error.message);
      });
    }
    return () => { active = false; };
  }, [selectedConnectionId]);

  const handleConsent = (optIn: boolean) => {
    runTask(async () => {
      const res = await clientAction(() => setMatchmakingConsentAction(optIn));
      if (res.ok) {
        setEnabled(optIn);
        if (optIn) {
          setPaused(false);
          setPrefLoaded(false);
        } else {
          setCandidate(null);
          setDiscoveryState(null);
          setConnections([]);
          setSelectedConnectionId(null);
          setMessages([]);
        }
        setFeedback(optIn ? `Welcome to ${BRAND.name} Compatibility Discovery.` : "Matchmaking disabled.");
      } else {
        setFeedback(res.error.message);
      }
    });
  };

  const handleTogglePause = () => {
    runTask(async () => {
      const nextState = !paused;
      const res = await clientAction(() => setMatchmakingPausedAction(nextState));
      if (res.ok) {
        setPaused(nextState);
        setFeedback(nextState ? "Matchmaking paused." : "Matchmaking resumed.");
        if (!nextState) {
          await Promise.all([fetchNextCandidate(), fetchConnections()]);
        }
      } else {
        setFeedback(res.error.message);
      }
    });
  };

  const parseCsv = (raw: string, max: number) =>
    Array.from(
      new Set(
        raw
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
      ),
    ).slice(0, max);

  const handleSavePreferences = (e: React.FormEvent) => {
    e.preventDefault();
    runTask(async () => {
      const minAge = Number(prefAgeMin);
      const maxAge = Number(prefAgeMax);
      const ageVal = Number(prefAge);
      const res = await clientAction(() =>
        saveMatchmakingProfileAction({
          countryCode: prefCountry.trim().toUpperCase().slice(0, 2),
          age: ageVal,
          ageRangeMin: minAge,
          ageRangeMax: maxAge,
          interests: parseCsv(prefInterests, 15),
          hobbies: parseCsv(prefHobbies, 15),
          personalityTraits: parseCsv(prefTraits, 10),
          communicationStyle: prefCommStyle,
          relationshipGoals: prefGoals,
        }),
      );
      if (res.ok) {
        setFeedback("Matchmaking preferences updated. Refreshing compatibility matches.");
        if (!paused) {
          await fetchNextCandidate();
        }
      } else {
        setFeedback(res.error.message);
      }
    });
  };

  const handleRespond = (action: "interested" | "passed" | "saved_later") => {
    if (!candidate || pending) return;
    const cid = candidate.candidateId;
    setRespondingAction(action);
    runTask(async () => {
      try {
        const res = await clientAction(() => respondToCandidateAction({
          candidateId: cid,
          action,
        }));

        if (res.ok) {
          if (res.data.mutualMatch) {
            setFeedback("❤️ Mutual Match! You both expressed interest. An introduction is open!");
            await fetchConnections();
          } else if (action === "interested") {
            setFeedback("Interest noted privately. If they also express interest, you'll be connected.");
          } else if (action === "passed") {
            setFeedback("Profile skipped.");
          } else if (action === "saved_later") {
            setFeedback("Saved for later.");
          }
          await fetchNextCandidate();
        } else {
          setFeedback(res.error.message);
          await fetchNextCandidate();
        }
      } finally {
        setRespondingAction(null);
      }
    });
  };

  const handleSendMessage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedConnectionId || !newMessage.trim()) return;

    const text = newMessage.trim();

    runTask(async () => {
      const res = await clientAction(() => sendConnectionMessageAction({
        connectionId: selectedConnectionId,
        content: text,
      }));
      if (res.ok) {
        setNewMessage("");
        setMessages((prev) => [
          ...prev,
          {
            id: res.data.id,
            senderId: "me",
            content: text,
            createdAt: new Date().toISOString(),
            isMine: true,
          },
        ]);
      } else {
        setFeedback(res.error.message);
      }
    });
  };

  const handleReportAndBlock = () => {
    if (!reportTarget) return;
    runTask(async () => {
      const result =
        reportTarget.kind === "connection"
          ? await clientAction(() =>
              reportAndBlockConnectionAction({
                connectionId: reportTarget.id,
                category: reportReason,
                details: reportDetails,
              }),
            )
          : await clientAction(() =>
              reportAndBlockCandidateAction({
                candidateId: reportTarget.id,
                category: reportReason,
                details: reportDetails,
              }),
            );
      if (!result.ok) {
        setFeedback(result.error.message);
        return;
      }
      if (reportTarget.kind === "connection" && selectedConnectionId === reportTarget.id) {
        setSelectedConnectionId(null);
      }
      setReportTarget(null);
      setReportDetails("");
      setFeedback("User reported and blocked. You will never be matched again.");
      await Promise.all([fetchNextCandidate(), fetchConnections()]);
    });
  };

  // State 0a: Already paired in an active couple (matchmaking strictly blocked)
  if (isAlreadyPaired) {
    return (
      <div className="max-w-2xl mx-auto space-y-6 py-12 px-2">
        <div className="p-10 rounded-3xl border border-white/[0.1] bg-white/[0.03] backdrop-blur-2xl text-center space-y-4 shadow-2xl">
          <Shield className="w-10 h-10 text-amber-400 mx-auto" />
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white font-display">
            Matchmaking Is For Single Members
          </h1>
          <p className="text-xs sm:text-sm text-slate-300 max-w-md mx-auto leading-relaxed">
            You are already connected with a partner inside {BRAND.name}. To protect everyone&apos;s trust and privacy, compatibility discovery is closed while you are in an active couple.
          </p>
          <div className="pt-4">
            <Link
              href="/dashboard"
              className="inline-block py-3 px-6 rounded-2xl border border-amber-200/25 bg-amber-500/20 text-amber-200 font-bold text-xs uppercase tracking-widest hover:bg-amber-500 hover:text-slate-950 transition-all"
            >
              Return to Sanctuary
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // State 0b: Quarantined pending safety review
  if (isQuarantined) {
    return (
      <div className="max-w-2xl mx-auto space-y-6 py-12 px-2">
        <div className="p-10 rounded-3xl border border-rose-500/30 bg-white/[0.03] backdrop-blur-2xl text-center space-y-4 shadow-2xl">
          <Shield className="w-10 h-10 text-rose-400 mx-auto" />
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white font-display">
            Matchmaking Temporarily Unavailable
          </h1>
          <p className="text-xs sm:text-sm text-slate-300 max-w-md mx-auto leading-relaxed">
            Your compatibility discovery profile is temporarily paused pending a safety review. You will not appear in discovery while this review is active.
          </p>
        </div>
      </div>
    );
  }

  // State 1: Consent Screen (Not yet opted in)
  if (!enabled) {
    return (
      <div className="max-w-2xl mx-auto space-y-8 py-8">
        <div className="text-center space-y-3">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-white/[0.1] bg-[#0e1015] text-[11px] font-bold uppercase tracking-widest text-amber-300">
            <span>✨</span> Privacy-First Compatibility
          </div>
          <h1 className="text-3xl sm:text-4xl font-extrabold text-transparent bg-clip-text bg-gradient-to-r from-amber-100 via-amber-300 to-amber-500 font-display">
            “I Wanna Try My Luck”
          </h1>
          <p className="text-sm text-slate-300 max-w-lg mx-auto leading-relaxed">
            Discover a potentially compatible person based on values, interests, communication preferences, and lifestyle patterns.
          </p>
        </div>

        <div className="p-8 rounded-3xl border border-white/[0.1] bg-white/[0.03] backdrop-blur-2xl space-y-6 shadow-2xl">
          <h2 className="text-lg font-bold text-white flex items-center gap-2.5">
            <Shield className="w-5 h-5 text-amber-400" />
            Our Privacy Guarantees
          </h2>

          <div className="grid gap-4 text-xs sm:text-sm text-slate-300">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 mt-0.5 flex-shrink-0" />
              <span><strong>Adult-Only (18+):</strong> Matchmaking is strictly restricted to adults. Enforced server-side.</span>
            </div>
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 mt-0.5 flex-shrink-0" />
              <span><strong>Zero Identity Exposure:</strong> Other candidates never see your email, name, or phone number.</span>
            </div>
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 mt-0.5 flex-shrink-0" />
              <span><strong>No Precise Location:</strong> Only standard country codes (e.g. IN, US) are used for broad time-zone compatibility. Exact GPS or city is never exposed.</span>
            </div>
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 mt-0.5 flex-shrink-0" />
              <span><strong>Verified Single-Only Pool:</strong> Accounts already linked with a partner are strictly blocked from entering or appearing in matchmaking.</span>
            </div>
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 mt-0.5 flex-shrink-0" />
              <span><strong>Mutual Consent Required:</strong> A connection is only unlocked when both of you independently express interest and pass our compatibility threshold.</span>
            </div>
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 mt-0.5 flex-shrink-0" />
              <span><strong>Complete Control:</strong> You can pause matching or permanently leave the matchmaking pool at any time.</span>
            </div>
          </div>

          <div className="pt-6 border-t border-white/[0.07] flex flex-col sm:flex-row gap-4">
            <button
              type="button"
              disabled={pending}
              onClick={() => handleConsent(true)}
              className="flex-1 py-3.5 px-6 rounded-2xl border border-amber-200/25 bg-gradient-to-r from-amber-500 to-amber-600 text-slate-950 font-bold text-xs uppercase tracking-widest hover:brightness-110 transition-all shadow-[0_0_20px_rgba(212,175,55,0.3)] disabled:opacity-50"
            >
              {pending ? "Setting up..." : "Opt-In & Enter Discovery ✨"}
            </button>
            <Link
              href="/invite"
              className="py-3.5 px-6 rounded-2xl border border-white/[0.08] bg-white/[0.03] text-slate-300 font-bold text-xs uppercase tracking-widest hover:text-white hover:border-amber-200/25 transition-all text-center"
            >
              I Have a Partner Instead
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // State 2: Active Matchmaking Hub
  return (
    <div className="max-w-4xl mx-auto space-y-6 py-6 px-2">
      {/* Toast Feedback */}
      <AnimatePresence>
        {feedback && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="p-3.5 rounded-2xl bg-amber-500/15 border border-white/[0.1] text-amber-200 text-xs font-semibold flex items-center justify-between shadow-lg"
          >
            <span>{feedback}</span>
            <button
              onClick={() => setFeedback(null)}
              className="text-amber-400 hover:text-amber-100 text-xs px-2 py-0.5"
            >
              ✕
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Top Header & Navigation Tabs */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pb-4 border-b border-white/[0.07]">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-transparent bg-clip-text bg-gradient-to-r from-amber-100 via-amber-300 to-amber-500 font-display">
            Compatibility Discovery
          </h1>
          <p className="text-xs text-slate-400">
            {paused ? "Discovery is paused." : "Active · Matching based on meaningful values."}
          </p>
        </div>

        <div className="flex items-center gap-2 p-1 rounded-2xl border border-white/[0.07] bg-white/[0.03] text-xs font-bold uppercase tracking-wider">
          <button
            onClick={() => setActiveTab("discover")}
            className={`px-4 py-2 rounded-xl transition-all ${
              activeTab === "discover"
                ? "bg-amber-500/20 text-amber-200 border border-white/[0.1] shadow-[0_0_15px_rgba(212,175,55,0.2)]"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            Discover ✨
          </button>
          <button
            onClick={() => {
              setActiveTab("connections");
              void fetchConnections();
            }}
            className={`px-4 py-2 rounded-xl transition-all flex items-center gap-1.5 ${
              activeTab === "connections"
                ? "bg-amber-500/20 text-amber-200 border border-white/[0.1] shadow-[0_0_15px_rgba(212,175,55,0.2)]"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <span>Connections</span>
            {connections.length > 0 && (
              <span className="w-5 h-5 rounded-full bg-rose-500 text-white text-[10px] flex items-center justify-center">
                {connections.length}
              </span>
            )}
          </button>
          <button
            onClick={() => setActiveTab("settings")}
            className={`px-4 py-2 rounded-xl transition-all ${
              activeTab === "settings"
                ? "bg-amber-500/20 text-amber-200 border border-white/[0.1] shadow-[0_0_15px_rgba(212,175,55,0.2)]"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            Settings ⚙️
          </button>
        </div>
      </div>

      {/* Tab Content */}
      {activeTab === "discover" && (
        <div className="space-y-6">
          {paused ? (
            <div className="p-12 text-center rounded-3xl border border-white/[0.07] bg-white/[0.03] backdrop-blur-2xl space-y-4">
              <Pause className="w-10 h-10 text-amber-400 mx-auto opacity-70" />
              <h2 className="text-xl font-bold text-white">Discovery is Paused</h2>
              <p className="text-xs text-slate-300 max-w-md mx-auto">
                You won&apos;t receive new candidate suggestions while paused. Your profile is temporarily hidden from new evaluations.
              </p>
              <button
                onClick={handleTogglePause}
                className="mt-2 py-2.5 px-6 rounded-xl border border-amber-200/25 bg-amber-500/20 text-amber-300 text-xs font-bold uppercase tracking-wider hover:bg-amber-500 hover:text-slate-950 transition-all"
              >
                Resume Discovery
              </button>
            </div>
          ) : loadingCandidate ? (
            <div className="p-16 text-center rounded-3xl border border-white/[0.07] bg-white/[0.03] space-y-4">
              <div className="w-10 h-10 border-2 border-amber-500 border-t-transparent rounded-full animate-spin mx-auto" />
              <p className="text-xs text-slate-400 uppercase tracking-widest font-semibold">
                Finding compatible alignment...
              </p>
            </div>
          ) : candidate ? (
            <motion.div
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              className="relative rounded-3xl border border-white/[0.1] bg-gradient-to-b from-purple-950/70 to-[#07020f]/90 backdrop-blur-3xl p-6 sm:p-8 shadow-2xl space-y-6"
            >
              {/* Card Top: Country & Age & Badge */}
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-amber-500/20 to-purple-500/20 border border-white/[0.1] flex items-center justify-center text-xl font-bold text-amber-300 font-display">
                    {candidate.age}
                  </div>
                  <div>
                    <div className="flex items-center gap-1.5 text-slate-300 text-sm font-semibold">
                      <MapPin className="w-3.5 h-3.5 text-amber-400" />
                      <span>{candidate.countryCode}</span>
                    </div>
                    <span className="text-[11px] text-slate-400 capitalize">
                      {candidate.relationshipGoals.replace(/_/g, " ")}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <span className="px-3 py-1 rounded-full border border-emerald-500/40 bg-emerald-500/10 text-emerald-300 text-[10px] font-bold uppercase tracking-wider">
                    {candidate.compatibilityScore}% · {candidate.compatibilityLevel} Compatibility
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setReportTarget({ kind: "candidate", id: candidate.candidateId })
                    }
                    aria-label="Report or Block"
                    className="p-2 rounded-xl border border-white/[0.08] text-slate-400 hover:text-rose-400 hover:border-rose-500/40 transition-all"
                  >
                    <Flag className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Shared Interests & Hobbies */}
              <div className="space-y-3">
                <h3 className="text-[11px] font-bold uppercase tracking-widest text-amber-400/80">
                  Interests & Vibe
                </h3>
                <div className="flex flex-wrap gap-2">
                  {candidate.interests.map((item, idx) => (
                    <span
                      key={`interest-${idx}-${item}`}
                      className="px-3 py-1.5 rounded-xl border border-white/[0.07] bg-white/[0.04] text-xs text-amber-100 font-medium"
                    >
                      {item}
                    </span>
                  ))}
                  {candidate.hobbies.map((item, idx) => (
                    <span
                      key={`hobby-${idx}-${item}`}
                      className="px-3 py-1.5 rounded-xl border border-white/[0.08] bg-white/[0.03] text-xs text-slate-300 font-medium"
                    >
                      {item}
                    </span>
                  ))}
                </div>
              </div>

              {/* Communication Style */}
              <div className="p-4 rounded-2xl border border-white/[0.07] bg-white/[0.03] space-y-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-amber-400/70">
                  Conversation Rhythm
                </span>
                <p className="text-xs text-slate-200">
                  Preferred communication style is <strong>{candidate.communicationStyle}</strong>.
                </p>
              </div>

              {/* Why This Match */}
              <div className="space-y-2.5 pt-2">
                <h3 className="text-[11px] font-bold uppercase tracking-widest text-amber-400/80 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                  Why we think you may get along
                </h3>
                <div className="grid gap-2">
                  {candidate.matchReasons.map((reason, idx) => (
                    <div
                      key={idx}
                      className="flex items-start gap-2.5 text-xs text-slate-300"
                    >
                      <span className="text-amber-400 font-bold mt-0.5">✓</span>
                      <span>{reason}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Decision Action Buttons */}
              <div className="pt-6 border-t border-white/[0.07] grid grid-cols-1 sm:grid-cols-3 gap-3">
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => handleRespond("interested")}
                  className="py-3.5 px-4 rounded-2xl border border-rose-500/50 bg-gradient-to-r from-rose-500/30 to-amber-500/30 text-white font-bold text-xs uppercase tracking-wider hover:brightness-110 transition-all flex items-center justify-center gap-2 shadow-[0_0_20px_rgba(244,63,94,0.25)] disabled:opacity-50"
                >
                  <Heart className="w-4 h-4 text-rose-400" />
                  <span>{respondingAction === "interested" ? "Connecting…" : "Meet Them ❤️"}</span>
                </button>

                <button
                  type="button"
                  disabled={pending}
                  onClick={() => handleRespond("saved_later")}
                  className="py-3.5 px-4 rounded-2xl border border-white/[0.08] bg-white/[0.03] text-slate-300 font-bold text-xs uppercase tracking-wider hover:text-white hover:border-amber-200/25 transition-all flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  <Clock className="w-4 h-4 text-amber-400" />
                  <span>{respondingAction === "saved_later" ? "Saving…" : "Show Me Later"}</span>
                </button>

                <button
                  type="button"
                  disabled={pending}
                  onClick={() => handleRespond("passed")}
                  className="py-3.5 px-4 rounded-2xl border border-slate-800 bg-slate-950/40 text-slate-400 font-bold text-xs uppercase tracking-wider hover:text-rose-300 hover:border-rose-900 transition-all flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  <span>{respondingAction === "passed" ? "Passing…" : "Not For Me"}</span>
                </button>
              </div>
            </motion.div>
          ) : (
            /* Empty / Waiting Status State */
            <div className="p-10 sm:p-14 text-center rounded-3xl border border-white/[0.07] bg-white/[0.03] backdrop-blur-xl space-y-5">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-amber-300/25 bg-amber-500/10 text-[10px] font-bold uppercase tracking-widest text-amber-300">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" aria-hidden="true" />
                {discoveryState?.status === "awaiting_mutual"
                  ? "Waiting for Mutual Match"
                  : discoveryState?.status === "no_compatible_candidates"
                    ? "Filtering for Strong Compatibility"
                    : "Active · No Match Yet"}
              </div>
              <Sparkles className="w-10 h-10 text-amber-400/60 mx-auto" />
              <h2 className="text-lg sm:text-xl font-bold text-white">
                {discoveryState?.status === "awaiting_mutual"
                  ? "No Mutual Match Made Yet"
                  : discoveryState?.status === "no_compatible_candidates"
                    ? "No Compatible Match Meets Our Threshold Yet"
                    : "You're Registered — No Match Yet"}
              </h2>
              <p className="text-xs sm:text-sm text-slate-300 max-w-md mx-auto leading-relaxed">
                {discoveryState?.message ||
                  "You're registered and active, but no match has been made yet. We prioritize verified single adults and strong compatibility over endless feeds — check back anytime."}
              </p>

              <div className="max-w-md mx-auto grid grid-cols-3 gap-3 pt-2">
                <div className="p-3 rounded-2xl border border-white/[0.07] bg-white/[0.03]">
                  <div className="text-base font-bold text-white">
                    {discoveryState?.waitingSummary.connectionCount ?? connections.length}
                  </div>
                  <div className="text-[10px] uppercase tracking-wider text-slate-400 mt-0.5">
                    Matches
                  </div>
                </div>
                <div className="p-3 rounded-2xl border border-white/[0.07] bg-white/[0.03]">
                  <div className="text-base font-bold text-amber-300">
                    {discoveryState?.waitingSummary.interestsSentCount ??
                      initialStatus.interestsSentCount}
                  </div>
                  <div className="text-[10px] uppercase tracking-wider text-slate-400 mt-0.5">
                    Interests Sent
                  </div>
                </div>
                <div className="p-3 rounded-2xl border border-white/[0.07] bg-white/[0.03]">
                  <div className="text-base font-bold text-slate-200">
                    {discoveryState?.waitingSummary.savedLaterCount ??
                      initialStatus.savedLaterCount}
                  </div>
                  <div className="text-[10px] uppercase tracking-wider text-slate-400 mt-0.5">
                    Saved
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={fetchNextCandidate}
                className="mt-2 py-2.5 px-5 rounded-xl border border-white/[0.1] bg-[#0e1015] text-xs font-semibold text-amber-200 hover:bg-amber-500/20 transition-all"
              >
                Check Again
              </button>
            </div>
          )}
        </div>
      )}

      {/* Connections Tab */}
      {activeTab === "connections" && (
        <div className="space-y-6">
          {connections.length === 0 ? (
            <div className="p-16 text-center rounded-3xl border border-white/[0.07] bg-white/[0.03] space-y-3">
              <Heart className="w-10 h-10 text-rose-400/50 mx-auto" />
              <h2 className="text-lg font-bold text-white">No Mutual Connections Yet</h2>
              <p className="text-xs text-slate-400 max-w-sm mx-auto leading-relaxed">
                {paused
                  ? "Your discovery is currently paused, so no new match has been made yet. Resume anytime to continue checking."
                  : (discoveryState?.waitingSummary.interestsSentCount ??
                        initialStatus.interestsSentCount) > 0
                    ? "Your interest has been saved privately, and no mutual match has been made yet. When someone compatible also clicks \"Meet Them ❤️\", your introduction will appear here."
                    : "You're registered and active, with no mutual match made yet. When you and another compatible single member both click \"Meet Them ❤️\", your introduction will appear here."}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {/* Connections List */}
              <div className="space-y-3 md:col-span-1">
                <span className="text-[10px] font-bold uppercase tracking-widest text-amber-400/80">
                  Mutual Introductions
                </span>
                <div className="space-y-2">
                  {connections.map((c) => (
                    <button
                      key={c.id}
                      onClick={() => setSelectedConnectionId(c.id)}
                      className={`w-full p-3.5 rounded-2xl border text-left transition-all ${
                        selectedConnectionId === c.id
                          ? "border-amber-500/60 bg-amber-500/15 text-amber-100 shadow-[0_0_15px_rgba(212,175,55,0.2)]"
                          : "border-white/[0.08] bg-white/[0.03] text-slate-300 hover:bg-white/[0.08]"
                      }`}
                    >
                      <div className="flex items-center justify-between text-xs font-bold">
                        <span>Candidate · {c.partnerAge}</span>
                        <span className="text-emerald-400">{c.compatibilityScore}%</span>
                      </div>
                      <span className="text-[10px] text-slate-400 flex items-center gap-1 mt-1">
                        <MapPin className="w-3 h-3 text-amber-400" /> {c.partnerCountry}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Chat Thread */}
              <div className="md:col-span-2 rounded-3xl border border-white/[0.1] bg-[#0c0418]/90 backdrop-blur-2xl p-6 flex flex-col h-[500px]">
                {selectedConnectionId ? (
                  <>
                    <div className="pb-3 border-b border-white/[0.07] flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <div className="w-8 h-8 rounded-full bg-amber-500/20 border border-white/[0.1] flex items-center justify-center text-xs">
                          ✨
                        </div>
                        <div>
                          <h3 className="text-xs font-bold text-white">Safe Introduction Chat</h3>
                          <p className="text-[10px] text-slate-400">
                            Separate from couple vault. Respect each other&apos;s boundaries.
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setReportTarget({ kind: "connection", id: selectedConnectionId })
                        }
                        className="text-[10px] text-rose-400 hover:text-rose-200 border border-rose-500/30 px-2 py-1 rounded-lg"
                      >
                        Block / Report
                      </button>
                    </div>

                    {/* Messages Container */}
                    <div className="flex-1 overflow-y-auto py-4 space-y-3">
                      {messages.length === 0 ? (
                        <div className="text-center py-12 text-slate-400 text-xs">
                          Say hello and start your conversation with an open curiosity!
                        </div>
                      ) : (
                        messages.map((m) => (
                          <div
                            key={m.id}
                            className={`flex ${m.isMine ? "justify-end" : "justify-start"}`}
                          >
                            <div
                              className={`max-w-[80%] rounded-2xl p-3 text-xs leading-relaxed ${
                                m.isMine
                                  ? "bg-amber-500/20 border border-white/[0.1] text-amber-100"
                                  : "bg-[#0e1015] border border-white/[0.08] text-slate-200"
                              }`}
                            >
                              {m.content}
                            </div>
                          </div>
                        ))
                      )}
                    </div>

                    {/* Chat Input */}
                    <form onSubmit={handleSendMessage} className="pt-3 border-t border-white/[0.07] flex gap-2">
                      <input
                        type="text"
                        value={newMessage}
                        onChange={(e) => setNewMessage(e.target.value)}
                        placeholder="Write a thoughtful message..."
                        className="flex-1 rounded-xl border border-white/[0.1] bg-[#0e1015] px-3.5 py-2.5 text-xs text-white placeholder-slate-400 focus:outline-none focus:border-amber-400"
                      />
                      <button
                        type="submit"
                        disabled={pending || !newMessage.trim()}
                        className="p-2.5 rounded-xl border border-amber-200/25 bg-amber-500/20 text-amber-300 hover:bg-amber-500 hover:text-slate-950 transition-all disabled:opacity-40"
                      >
                        <Send className="w-4 h-4" />
                      </button>
                    </form>
                  </>
                ) : (
                  <div className="flex-1 flex flex-col items-center justify-center text-center text-slate-400 text-xs">
                    <MessageCircle className="w-8 h-8 opacity-40 mb-2" />
                    Select an introduction from the list to chat.
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Settings Tab */}
      {activeTab === "settings" && (
        <div className="p-8 rounded-3xl border border-white/[0.07] bg-white/[0.03] backdrop-blur-2xl space-y-6">
          <div>
            <h2 className="text-base font-bold text-white">Matchmaking Preferences & Safety</h2>
            <p className="text-[11px] text-slate-400 mt-1">
              Keep your interests, personality traits, and goals accurate so compatibility math reflects who you really are.
            </p>
          </div>

          <form onSubmit={handleSavePreferences} className="space-y-4 pb-6 border-b border-amber-500/15 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div>
                <label className="text-[10px] uppercase font-bold text-slate-400">Country (ISO)</label>
                <input
                  type="text"
                  maxLength={2}
                  value={prefCountry}
                  onChange={(e) => setPrefCountry(e.target.value.toUpperCase())}
                  className="w-full mt-1 p-2.5 rounded-xl border border-white/[0.1] bg-[#0e1015] text-white uppercase focus:outline-none focus:border-amber-400"
                />
              </div>
              <div>
                <label className="text-[10px] uppercase font-bold text-slate-400">Your Age (18+)</label>
                <input
                  type="number"
                  min={18}
                  max={100}
                  value={prefAge}
                  onChange={(e) => setPrefAge(Number(e.target.value))}
                  className="w-full mt-1 p-2.5 rounded-xl border border-white/[0.1] bg-[#0e1015] text-white focus:outline-none focus:border-amber-400"
                />
              </div>
              <div>
                <label className="text-[10px] uppercase font-bold text-slate-400">Preferred Min Age</label>
                <input
                  type="number"
                  min={18}
                  max={100}
                  value={prefAgeMin}
                  onChange={(e) => setPrefAgeMin(Number(e.target.value))}
                  className="w-full mt-1 p-2.5 rounded-xl border border-white/[0.1] bg-[#0e1015] text-white focus:outline-none focus:border-amber-400"
                />
              </div>
              <div>
                <label className="text-[10px] uppercase font-bold text-slate-400">Preferred Max Age</label>
                <input
                  type="number"
                  min={18}
                  max={100}
                  value={prefAgeMax}
                  onChange={(e) => setPrefAgeMax(Number(e.target.value))}
                  className="w-full mt-1 p-2.5 rounded-xl border border-white/[0.1] bg-[#0e1015] text-white focus:outline-none focus:border-amber-400"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-[10px] uppercase font-bold text-slate-400">Relationship Goals</label>
                <select
                  value={prefGoals}
                  onChange={(e) => setPrefGoals(e.target.value)}
                  className="w-full mt-1 p-2.5 rounded-xl border border-white/[0.1] bg-[#0e1015] text-white focus:outline-none focus:border-amber-400"
                >
                  <option value="marriage">Marriage / Life Partner</option>
                  <option value="long_term">Long-Term Relationship</option>
                  <option value="meaningful_connection">Meaningful Connection</option>
                  <option value="friendship">Platonic Friendship</option>
                  <option value="casual">Casual Dating</option>
                </select>
              </div>
              <div>
                <label className="text-[10px] uppercase font-bold text-slate-400">Communication Style</label>
                <select
                  value={prefCommStyle}
                  onChange={(e) => setPrefCommStyle(e.target.value)}
                  className="w-full mt-1 p-2.5 rounded-xl border border-white/[0.1] bg-[#0e1015] text-white focus:outline-none focus:border-amber-400"
                >
                  <option value="thoughtful">Thoughtful</option>
                  <option value="deep">Deep &amp; Reflective</option>
                  <option value="calm">Calm &amp; Gentle</option>
                  <option value="warm">Warm</option>
                  <option value="playful">Playful</option>
                  <option value="direct">Direct &amp; Honest</option>
                </select>
              </div>
            </div>

            <div>
              <label className="text-[10px] uppercase font-bold text-slate-400">Interests (comma-separated)</label>
              <input
                type="text"
                value={prefInterests}
                onChange={(e) => setPrefInterests(e.target.value)}
                placeholder="Travel, Reading, Coffee, Music"
                className="w-full mt-1 p-2.5 rounded-xl border border-white/[0.1] bg-[#0e1015] text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
              />
            </div>

            <div>
              <label className="text-[10px] uppercase font-bold text-slate-400">Hobbies (comma-separated)</label>
              <input
                type="text"
                value={prefHobbies}
                onChange={(e) => setPrefHobbies(e.target.value)}
                placeholder="Cooking, Hiking, Photography"
                className="w-full mt-1 p-2.5 rounded-xl border border-white/[0.1] bg-[#0e1015] text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
              />
            </div>

            <div>
              <label className="text-[10px] uppercase font-bold text-slate-400">Personality Traits (comma-separated)</label>
              <input
                type="text"
                value={prefTraits}
                onChange={(e) => setPrefTraits(e.target.value)}
                placeholder="Kind, Curious, Calm"
                className="w-full mt-1 p-2.5 rounded-xl border border-white/[0.1] bg-[#0e1015] text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
              />
            </div>

            <div className="pt-1 flex justify-end">
              <button
                type="submit"
                disabled={pending || !prefLoaded}
                className="py-2.5 px-5 rounded-xl border border-amber-200/25 bg-amber-500/20 text-amber-200 text-xs font-bold uppercase tracking-wider hover:bg-amber-500 hover:text-slate-950 transition-all disabled:opacity-50"
              >
                {pending ? "Saving…" : !prefLoaded ? "Loading…" : "Save Preferences"}
              </button>
            </div>
          </form>

          <div className="divide-y divide-amber-500/15 text-xs">
            <div className="py-4 flex items-center justify-between gap-4">
              <div>
                <h4 className="font-semibold text-slate-200">Pause Matchmaking</h4>
                <p className="text-slate-400 text-[11px]">
                  Temporarily hide your profile from new recommendations without deleting your data.
                </p>
              </div>
              <button
                disabled={pending}
                onClick={handleTogglePause}
                className={`py-2 px-4 rounded-xl text-xs font-bold uppercase tracking-wider transition-all disabled:opacity-50 ${
                  paused
                    ? "border border-amber-200/25 bg-amber-500 text-slate-950"
                    : "border border-white/[0.1] bg-amber-500/15 text-amber-200"
                }`}
              >
                {paused ? "Resume Matching" : "Pause Matching"}
              </button>
            </div>

            <div className="py-4 flex items-center justify-between gap-4">
              <div>
                <h4 className="font-semibold text-rose-300">Disable & Leave Matchmaking</h4>
                <p className="text-slate-400 text-[11px]">
                  Opt out completely from the matchmaking discovery pool.
                </p>
              </div>
              <button
                disabled={pending}
                onClick={() => handleConsent(false)}
                className="py-2 px-4 rounded-xl border border-rose-500/40 bg-rose-500/10 text-rose-300 hover:bg-rose-500 hover:text-white transition-all text-xs font-bold uppercase tracking-wider disabled:opacity-50"
              >
                Disable Matchmaking
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Report Modal */}
      <AnimatePresence>
        {reportTarget && (
          <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="w-full max-w-md p-6 rounded-3xl border border-rose-500/30 bg-[#0d0218] space-y-4 shadow-2xl"
            >
              <div className="flex items-center gap-2 text-rose-400 font-bold text-sm">
                <Flag className="w-4 h-4" />
                Report & Block Candidate
              </div>
              <p className="text-xs text-slate-300">
                Reporting immediately blocks this person so you will never see or be matched with them again.
              </p>

              <div className="space-y-3 text-xs">
                <div>
                  <label className="text-[10px] uppercase font-bold text-slate-400">Reason</label>
                  <select
                    value={reportReason}
                    onChange={(e) => setReportReason(e.target.value)}
                    className="w-full mt-1 p-2.5 rounded-xl border border-white/[0.1] bg-[#0e1015] text-white focus:outline-none"
                  >
                    <option value="inappropriate_behavior">Inappropriate Behavior</option>
                    <option value="harassment">Harassment or Abuse</option>
                    <option value="spam">Spam / Bot / Commercial</option>
                    <option value="fake_account">Suspicious / Fake Profile</option>
                    <option value="unwanted_contact">Unwanted Contact</option>
                  </select>
                </div>

                <div>
                  <label className="text-[10px] uppercase font-bold text-slate-400">Additional Details (Optional)</label>
                  <textarea
                    rows={3}
                    value={reportDetails}
                    onChange={(e) => setReportDetails(e.target.value)}
                    placeholder="Briefly describe what happened..."
                    className="w-full mt-1 p-2.5 rounded-xl border border-white/[0.1] bg-[#0e1015] text-white placeholder-slate-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="pt-2 flex gap-3">
                <button
                  type="button"
                  disabled={pending}
                  onClick={handleReportAndBlock}
                  className="flex-1 py-2.5 rounded-xl border border-rose-500 bg-rose-600 text-white font-bold text-xs uppercase tracking-wider hover:bg-rose-500 transition-all disabled:opacity-50"
                >
                  {pending ? "Blocking…" : "Confirm & Block"}
                </button>
                <button
                  type="button"
                  onClick={() => setReportTarget(null)}
                  className="py-2.5 px-4 rounded-xl border border-slate-800 text-slate-400 hover:text-white text-xs"
                >
                  Cancel
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
