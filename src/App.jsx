import { useState, useEffect, useCallback, useMemo, useRef, createContext, useContext } from "react";
import { createPortal } from "react-dom";
import {
  Home, CalendarDays, Users, Radio, MoreHorizontal, MapPin, Clock, Heart,
  ChevronRight, ChevronLeft, Search, Bell, LogOut, Send, ThumbsUp,
  BarChart3, Plus, Check, Mic2, Coffee, Ship, PartyPopper, Mail,
  ArrowRight, Sparkles, Building2, Star, Briefcase, Navigation, Shield, Lock, Trash2, MessageCircle, X, Edit3, Tag, ZoomIn, ZoomOut, Layers, ThumbsDown, Cloud, ExternalLink, BookOpen, Globe, LayoutDashboard, Download, Megaphone, Smartphone, HelpCircle
} from "lucide-react";
import { signInWithPassword, getCurrentUser, onAuthChange, signOut } from "./firebaseClient";
import * as api from "./api";

/* ---------------------------------------------------------------------- */
/*  BRAND TOKENS                                                          */
/* ---------------------------------------------------------------------- */
const C = {
  blue: "#0064B1", navy: "#0A1D37", slate: "#6B7280", cloud: "#E5E7EB",
  white: "#FFFFFF", bg: "#F6F7F9", green: "#0A8F5B", purple: "#7C3AED", amber: "#C2790C",
};

const TRACK_COLOR = {
  "Strategy & Leadership": C.navy,
  "Revenue Growth & Commercial Excellence": C.blue,
  "Products & Solutions": C.purple,
  "Tools, Process & Development": C.green,
  "Networking & Community": C.amber,
  Multiple: C.slate,
};

/* ---------------------------------------------------------------------- */
/*  STATIC CONTENT — regenerate this block from your spreadsheet          */
/* ---------------------------------------------------------------------- */
/* ---------------------------------------------------------------------- */
/*  CONTENT CONTEXT — sessions, speakers, days, venue spots and event      */
/*  config all live in Firestore now (editable via the Builder screens     */
/*  below) instead of being hardcoded here. Loaded once at the root App    */
/*  component and made available to every screen via context.             */
/* ---------------------------------------------------------------------- */
const ContentContext = createContext({
  sessions: [], speakers: [], days: [], venueSpots: [], eventConfig: {}, contentLoading: true,
});
function useContent() {
  return useContext(ContentContext);
}

// Networking state (connection requests, mutual connections, attendee chats),
// loaded live at the root so badges and notifications work on every screen.
const NetContext = createContext({
  outgoing: [], mutual: [], pendingIncoming: [], pendingOutgoing: [], chats: [], unreadChats: [],
  badgeCount: 0, connect: () => {}, withdraw: () => {}, decline: () => {}, disconnect: () => {}, openChat: () => {},
});
function useNet() {
  return useContext(NetContext);
}

// Small round number badge used on nav items and menu rows.
function CountBadge({ n, style }) {
  if (!n) return null;
  return <span style={{ background: "#C0342C", color: "#fff", minWidth: 16, height: 16, fontSize: 10, fontWeight: 700, ...style }} className="rounded-full px-1 flex items-center justify-center leading-none">{n > 9 ? "9+" : n}</span>;
}

function findSpeaker(speakers, id) {
  return speakers.find((s) => s.id === id) || { id, name: "Unknown speaker", title: "", company: "", initials: "?", color: C.slate, bio: "" };
}

function dayInfo(days, n) {
  return days.find((d) => d.day === n) || { day: n, label: `Day ${n}`, date: "", sub: "" };
}

// Friendly dates: "2027-01-25" -> "Mon 25th Jan 2027" (full) or "Mon 25 Jan" (short).
function ordinal(n) {
  const j = n % 10, k = n % 100;
  if (j === 1 && k !== 11) return `${n}st`;
  if (j === 2 && k !== 12) return `${n}nd`;
  if (j === 3 && k !== 13) return `${n}rd`;
  return `${n}th`;
}
function fmtDate(iso, style = "full") {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || "");
  if (!m) return iso || "";
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  const wd = d.toLocaleDateString("en-GB", { weekday: "short", timeZone: "UTC" });
  const mo = d.toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" });
  return style === "short" ? `${wd} ${+m[3]} ${mo}` : `${wd} ${ordinal(+m[3])} ${mo} ${m[1]}`;
}
const dayDate = (days, n, style = "full") => fmtDate(dayInfo(days, n).date, style);
// Adds https:// when someone pastes "linkedin.com/in/…" or "www.site.com".
function ensureUrl(u) {
  const t = (u || "").trim();
  if (!t) return "";
  return /^(https?:\/\/|mailto:|\/)/i.test(t) ? t : `https://${t}`;
}

function LinkedInBadge({ size = 16 }) {
  return <span style={{ width: size, height: size, background: "#0A66C2", borderRadius: 3, color: "#fff", fontSize: Math.round(size * 0.62), fontWeight: 800, lineHeight: `${size}px`, fontFamily: "Arial, sans-serif" }} className="inline-block text-center flex-shrink-0">in</span>;
}
function LinkedInLink({ url, label = "LinkedIn", pill }) {
  const href = ensureUrl(url);
  if (!href) return null;
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}
      style={pill ? { borderColor: "#0A66C2", color: "#0A66C2" } : { color: "#0A66C2" }}
      className={pill ? "inline-flex items-center gap-1.5 border rounded-full px-3 py-1.5 text-[12px] font-semibold" : "inline-flex items-center gap-1 text-[11.5px] font-semibold"}>
      <LinkedInBadge size={pill ? 16 : 13} />{label}
    </a>
  );
}
function LinkButton({ url, label = "Visit website", style }) {
  const href = ensureUrl(url);
  if (!href) return null;
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} style={style || { borderColor: C.blue, color: C.blue }} className="inline-flex items-center gap-1.5 border rounded-lg px-3 py-1.5 text-[12px] font-semibold">
      <ExternalLink size={13} />{label}
    </a>
  );
}
// Image upload that shrinks the picture and stores it inside the record (no separate file hosting needed).
function ImageField({ value, onChange }) {
  const ref = useRef(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const pick = (file) => {
    if (!file) return;
    setBusy(true); setErr("");
    const url = URL.createObjectURL(file);
    const im = new Image();
    im.onload = () => {
      const sc = Math.min(1, 800 / im.width);
      const cv = document.createElement("canvas");
      cv.width = Math.round(im.width * sc); cv.height = Math.round(im.height * sc);
      cv.getContext("2d").drawImage(im, 0, 0, cv.width, cv.height);
      onChange(cv.toDataURL("image/jpeg", 0.75));
      URL.revokeObjectURL(url); setBusy(false);
    };
    im.onerror = () => { setErr("That file couldn't be read as an image."); setBusy(false); };
    im.src = url;
  };
  return (
    <div>
      {value && <img src={value} alt="" className="w-full rounded-xl mb-2 object-cover" style={{ maxHeight: 160 }} />}
      <input ref={ref} type="file" accept="image/*" className="hidden" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
      <div className="flex items-center gap-3">
        <button type="button" onClick={() => ref.current && ref.current.click()} disabled={busy} style={{ borderColor: C.cloud, color: C.blue }} className="border rounded-lg px-3 py-1.5 text-[12px] font-semibold disabled:opacity-50">{busy ? "Processing…" : value ? "Replace image" : "Upload image"}</button>
        {value && <button type="button" onClick={() => onChange("")} style={{ color: "#C0342C" }} className="text-[12px] font-semibold">Remove</button>}
      </div>
      {err && <p style={{ color: "#C0342C" }} className="text-[11.5px] mt-1.5">{err}</p>}
    </div>
  );
}

// Icon options for venue spots — the builder form picks from these by key
// since Firestore can only store data, not React components.
const VENUE_ICONS = { building: Building2, coffee: Coffee, ship: Ship, party: PartyPopper, users: Users, map: MapPin };
const VENUE_ICON_KEYS = Object.keys(VENUE_ICONS);

const TRACKS = ["All", "Strategy & Leadership", "Revenue Growth & Commercial Excellence", "Products & Solutions", "Tools, Process & Development", "Networking & Community", "Multiple"];

/* ---------------------------------------------------------------------- */
/*  SMALL UI PRIMITIVES                                                    */
/* ---------------------------------------------------------------------- */
function Eyebrow({ children, color = C.slate, style }) {
  return (
    <div style={{ color, letterSpacing: "0.14em", fontSize: 11, fontWeight: 700, ...style }} className="uppercase flex items-center gap-2">
      <span style={{ width: 14, height: 1, background: color, opacity: 0.6 }} />{children}<span style={{ width: 14, height: 1, background: color, opacity: 0.6 }} />
    </div>
  );
}
function TrackTag({ track, size = "sm" }) {
  const color = TRACK_COLOR[track] || C.slate;
  const pad = size === "sm" ? "2px 8px" : "4px 10px";
  const fs = size === "sm" ? 10 : 11;
  return <span style={{ background: color + "1A", color, padding: pad, borderRadius: 6, fontSize: fs, fontWeight: 700, letterSpacing: "0.03em" }} className="uppercase whitespace-nowrap">{track}</span>;
}
function Avatar({ initials, color, size = 40, photo }) {
  if (photo) return <img src={photo} alt="" style={{ width: size, height: size, borderRadius: "50%", objectFit: "cover" }} className="flex-shrink-0" />;
  return <div style={{ width: size, height: size, borderRadius: "50%", background: color, color: C.white, fontSize: size * 0.36, fontWeight: 700 }} className="flex items-center justify-center flex-shrink-0">{initials}</div>;
}
/* ---------------------------------------------------------------------- */
/*  GLOBAL MOBILE RULES — keep layout identical across phones              */
/* ---------------------------------------------------------------------- */
const GLOBAL_CSS = `
html { -webkit-text-size-adjust: 100%; text-size-adjust: 100%; }
/* Pin the document itself: the app scrolls inside its own panels, so the page must never scroll, zoom-shift or resize on its own
   (this is what made iPhone home-screen apps start zoomed/short until the first scroll). */
html, body { position: fixed; top: 0; left: 0; right: 0; bottom: 0; width: 100%; height: 100%; overflow: hidden; touch-action: manipulation; background: #fff; }
#root { height: 100%; width: 100%; }
body { margin: 0; -webkit-font-smoothing: antialiased; -moz-osx-font-smoothing: grayscale; -webkit-tap-highlight-color: transparent; overscroll-behavior-y: none; }
*, *::before, *::after { box-sizing: border-box; }
button, input, select, textarea { font-family: inherit; }
input, select, textarea { min-width: 0; max-width: 100%; }
img { max-width: 100%; }
p, h1, h2, h3, span, a { overflow-wrap: break-word; }
/* iOS zooms the whole page when an input under 16px gets focus; stop that on touch devices */
@media (pointer: coarse) { input, select, textarea { font-size: 16px !important; } }
/* very short screens (small phones, landscape): drop decorative copy so forms stay reachable */
@media (max-height: 680px) { .hide-short { display: none !important; } }
/* older browsers without dynamic-viewport units */
@supports not (height: 100dvh) { .h-dvh { height: 100vh; } .min-h-dvh { min-height: 100vh; } }
`;
const APP_FONT = '"Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
// Loads Inter on every device so text widths are identical everywhere (phones otherwise fall back to different system fonts).
function useAppFont() {
  useEffect(() => {
    if (document.getElementById("app-font-inter")) return;
    const pre = document.createElement("link"); pre.rel = "preconnect"; pre.href = "https://fonts.gstatic.com"; pre.crossOrigin = "anonymous";
    const l = document.createElement("link"); l.id = "app-font-inter"; l.rel = "stylesheet";
    l.href = "https://fonts.googleapis.com/css2?family=Inter:wght@400..900&display=swap";
    document.head.appendChild(pre); document.head.appendChild(l);
  }, []);
}

function WorldArcBg() {
  return (
    <svg viewBox="0 0 400 200" className="absolute inset-0 w-full h-full" preserveAspectRatio="xMidYMid slice" style={{ opacity: 0.35 }}>
      <path d="M20,150 Q200,20 380,110" stroke="#4A9FE0" strokeWidth="1" fill="none" opacity="0.6" />
      <path d="M40,180 Q220,60 360,50" stroke="#4A9FE0" strokeWidth="1" fill="none" opacity="0.4" />
      <path d="M0,90 Q180,150 400,40" stroke="#4A9FE0" strokeWidth="1" fill="none" opacity="0.5" />
      {[[20,150],[380,110],[40,180],[360,50],[0,90],[400,40],[200,20],[220,60]].map((p, i) => <circle key={i} cx={p[0]} cy={p[1]} r="2" fill="#7EC1F5" />)}
    </svg>
  );
}

/* ---------------------------------------------------------------------- */
/*  AUTH SCREEN — email + password (accounts are pre-created, not         */
/*  self-registered — see bulk_create_attendees.js)                       */
/* ---------------------------------------------------------------------- */
function LoginScreen() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async () => {
    if (!email.trim() || !email.includes("@")) { setError("Enter a valid email to continue."); return; }
    if (!password) { setError("Enter your password to continue."); return; }
    setBusy(true); setError("");
    try {
      await signInWithPassword(email.trim().toLowerCase(), password);
    } catch (e) {
      if (e.code === "auth/wrong-password" || e.code === "auth/invalid-credential") {
        setError("Incorrect email or password.");
      } else if (e.code === "auth/user-not-found") {
        setError("This email isn't registered for the Summit. Contact the organizers if you think this is a mistake.");
      } else if (e.code === "auth/too-many-requests") {
        setError("Too many attempts — try again in a few minutes.");
      } else {
        setError("Couldn't sign in — try again in a moment.");
      }
    }
    setBusy(false);
  };

  return (
    <div className="h-full flex flex-col overflow-y-auto" style={{ background: C.navy, paddingTop: "env(safe-area-inset-top)" }}>
      <div className="relative overflow-hidden px-7 pb-8 flex-shrink-0" style={{ paddingTop: "clamp(20px, 5vh, 56px)", backgroundColor: C.navy, backgroundImage: "url(/images/hero.jpg)", backgroundSize: "cover", backgroundPosition: "72% 100%" }}>
        <div className="absolute inset-0" style={{ background: "linear-gradient(180deg, rgba(10,29,55,0.78) 0%, rgba(10,29,55,0.4) 60%, rgba(10,29,55,0.2) 100%)" }} />
        <div className="relative">
          <div className="flex items-center gap-2 mb-6">
            <img src="/icons/logo-mark-white.png" alt="" style={{ width: 30, height: 30 }} />
            <span style={{ color: C.white, fontWeight: 800, fontSize: 20, letterSpacing: "0.02em" }}>RIB Uplift</span>
          </div>
          <h1 style={{ color: C.white, fontWeight: 800, fontSize: "min(28px, 7.4vw)", lineHeight: 1.15 }}>Global Revenue<br />Summit <span style={{ color: "#7EC1F5" }}>2027</span></h1>
          <div className="mt-3"><Eyebrow color="#7EC1F5">Istanbul</Eyebrow></div>
          <p style={{ color: C.white, fontWeight: 900, fontSize: "min(38px, 10.5vw)", lineHeight: 0.98, letterSpacing: "-0.01em", textTransform: "uppercase" }} className="mt-6">Uplift what's<br /><span style={{ color: "#3D9BE9", textShadow: "0 1px 12px rgba(10,29,55,0.6)" }}>possible.</span></p>
          <p style={{ color: C.white, fontSize: 13.5, lineHeight: 1.45 }} className="mt-4 hide-short">Look higher. Think bigger. Connect stronger. Execute better.<br /><strong style={{ fontWeight: 700 }}>And lift what's possible, together.</strong></p>
        </div>
      </div>

      <div className="flex-1 bg-white rounded-t-[28px] px-7 pt-8 pb-8 flex flex-col flex-shrink-0">
        <p style={{ color: C.navy }} className="font-semibold text-[15px] mb-1">Welcome, delegate.</p>
        <p style={{ color: C.slate }} className="text-[13px] mb-6">Sign in with your registration email and the Summit password from your confirmation.</p>

        <label style={{ color: C.slate }} className="text-[11px] font-semibold uppercase tracking-wide mb-1 block">Work email</label>
        <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="firstname.surname@rib-software.com" type="email" autoCapitalize="none" autoCorrect="off" autoComplete="email"
          style={{ borderColor: C.cloud, letterSpacing: "-0.02em" }} className="w-full border rounded-xl px-3.5 py-2.5 text-[14px] mb-4 outline-none" onKeyDown={(e) => e.key === "Enter" && submit()} />

        <label style={{ color: C.slate }} className="text-[11px] font-semibold uppercase tracking-wide mb-1 block">Password</label>
        <div className="relative mb-2">
          <input value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Summit password" type="password"
            style={{ borderColor: C.cloud }} className="w-full border rounded-xl pl-3.5 pr-9 py-2.5 text-[14px] outline-none" onKeyDown={(e) => e.key === "Enter" && submit()} />
          <Lock size={15} color={C.slate} className="absolute right-3 top-1/2 -translate-y-1/2" />
        </div>

        {error && <p style={{ color: "#C0342C" }} className="text-[12px] mt-1">{error}</p>}

        <button onClick={submit} disabled={busy} style={{ background: C.blue }} className="mt-6 w-full text-white rounded-xl py-3 font-semibold text-[14px] flex items-center justify-center gap-2 disabled:opacity-60">
          {busy ? "Signing in…" : "Sign in"} <ArrowRight size={16} />
        </button>
        <p style={{ color: C.slate }} className="text-[11px] text-center mt-4">Jan 25–29, 2027 · Istanbul</p>
        <p style={{ color: C.slate }} className="text-[11px] text-center mt-1">Forgot your password? Contact the organizers.</p>
      </div>
    </div>
  );
}

/* Fallback shown only if someone is signed in but no attendee profile
   exists yet in Firestore — shouldn't happen for accounts created by the
   bulk script, but kept as a safety net. */
// Shown if someone signs in with an account that has no attendee record (profiles are created by the organizers).
function NotRegisteredScreen({ email, onSignOut }) {
  return (
    <div className="h-full flex flex-col" style={{ background: C.navy, paddingTop: "env(safe-area-inset-top)" }}>
      <div className="relative overflow-hidden px-7 pt-14 pb-10 flex-shrink-0" style={{ backgroundImage: "url(/images/hero.jpg)", backgroundSize: "cover", backgroundPosition: "72% 100%" }}>
        <div className="absolute inset-0" style={{ background: "rgba(10,29,55,0.7)" }} />
        <div className="relative">
          <h1 style={{ color: C.white, fontWeight: 800, fontSize: 24, lineHeight: 1.2 }}>We couldn't find<br />your registration.</h1>
          <p style={{ color: "#B9C4D6" }} className="text-[13px] mt-2">{email}</p>
        </div>
      </div>
      <div className="flex-1 bg-white rounded-t-[28px] px-7 pt-8 pb-8 flex flex-col overflow-y-auto">
        <p style={{ color: C.navy }} className="text-[14px] leading-relaxed">This email is signed in, but it isn't on the attendee list for RIB Uplift 2027. Please contact the organizers so they can add you, then sign in again.</p>
        <button onClick={onSignOut} style={{ background: C.blue }} className="mt-6 w-full text-white rounded-xl py-3 font-semibold text-[14px]">Sign out</button>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/*  APP BAR + NAV                                                          */
/* ---------------------------------------------------------------------- */
function AppBar({ title, onBack, right }) {
  return (
    <div style={{ borderColor: C.cloud, paddingTop: "calc(env(safe-area-inset-top) + 16px)" }} className="flex items-center justify-between px-5 pb-4 border-b flex-shrink-0 bg-white">
      <div className="flex items-center gap-2 min-w-0">
        {onBack && <button onClick={onBack} className="mr-1 flex-shrink-0"><ChevronLeft size={20} color={C.navy} /></button>}
        <h2 style={{ color: C.navy }} className="font-bold text-[17px] truncate">{title}</h2>
      </div>
      {right}
    </div>
  );
}
function BottomNav({ view, setView }) {
  const { badgeCount } = useNet();
  const items = [
    { id: "home", icon: Home, label: "Home" }, { id: "agenda", icon: CalendarDays, label: "Agenda" },
    { id: "itinerary", icon: Heart, label: "My Agenda" }, { id: "live", icon: Radio, label: "Live" },
    { id: "more", icon: MoreHorizontal, label: "More" },
  ];
  return (
    <div style={{ borderColor: C.cloud, paddingBottom: "env(safe-area-inset-bottom)" }} className="flex-shrink-0 border-t bg-white flex items-stretch">
      {items.map((it) => {
        const active = view === it.id || (it.id === "more" && ["speakers","network","venue","announcements","profile","allowlist","organizers","groups","guide","messages","inbox","chats","agendaBuilder","speakerBuilder","venueBuilder","guideBuilder","pollBuilder"].includes(view));
        const Icon = it.icon;
        return (
          <button key={it.id} onClick={() => setView(it.id)} className="flex-1 flex flex-col items-center justify-center gap-1 py-2.5">
            <span className="relative">
              <Icon size={20} color={active ? C.blue : C.slate} strokeWidth={active ? 2.4 : 2} />
              {it.id === "more" && badgeCount > 0 && <CountBadge n={badgeCount} style={{ position: "absolute", top: -6, right: -10 }} />}
            </span>
            <span style={{ color: active ? C.blue : C.slate, fontWeight: active ? 700 : 500 }} className="text-[10px]">{it.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/*  HOME                                                                    */
/* ---------------------------------------------------------------------- */
function daysUntil(dateStr) {
  const now = new Date();
  const target = new Date(dateStr + "T00:00:00");
  return Math.ceil((target - now) / (1000 * 60 * 60 * 24));
}
function HomeView({ user, announcements, setView, openSession, itinerary, goNetwork, openPolls = [], goLivePoll }) {
  const { sessions, days } = useContent();
  const { pendingIncoming, unreadChats } = useNet();
  const d = daysUntil(days[0]?.date || "2027-01-25");
  const nextSession = sessions.filter((s) => s.track !== "Social").sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start))[0];
  const latest = announcements[0];
  return (
    <div className="flex-1 overflow-y-auto" style={{ background: C.bg }}>
      <div className="relative overflow-hidden px-6 pb-8" style={{ backgroundColor: C.navy, backgroundImage: "url(/images/hero.jpg)", backgroundSize: "cover", backgroundPosition: "72% 100%", paddingTop: "calc(env(safe-area-inset-top) + 28px)" }}>
        <div className="absolute inset-0" style={{ background: "linear-gradient(180deg, rgba(10,29,55,0.78) 0%, rgba(10,29,55,0.35) 55%, rgba(10,29,55,0.15) 100%)" }} />
        <div className="relative">
          <div className="flex items-center gap-3 mb-5">
            <img src="/icons/logo-mark-white.png" alt="" style={{ height: "calc(2 * 1.2 * min(18px, 4.7vw))", width: "auto", flexShrink: 0 }} />
            <span style={{ color: C.white, fontWeight: 700, fontSize: "min(18px, 4.7vw)", letterSpacing: "0.01em", lineHeight: 1.2, whiteSpace: "nowrap" }}>RIB Uplift<br />Global Revenue Summit 2027</span>
          </div>
          <p style={{ color: "#B9C4D6" }} className="text-[12px]">Welcome back,</p>
          <h1 style={{ color: C.white }} className="text-[22px] font-bold mb-4">{user.name.split(" ")[0]}</h1>
          {d > 0 ? (
            <div style={{ background: "rgba(255,255,255,0.08)", borderColor: "rgba(255,255,255,0.15)" }} className="border rounded-2xl px-4 py-3.5">
              <p style={{ color: "#7EC1F5" }} className="text-[28px] font-extrabold leading-none">{d}</p>
              <p style={{ color: "#B9C4D6" }} className="text-[12px] mt-1">days until the Summit opens in Istanbul</p>
            </div>
          ) : (
            <div style={{ background: "rgba(255,255,255,0.08)", borderColor: "rgba(255,255,255,0.15)" }} className="border rounded-2xl px-4 py-3.5">
              <p style={{ color: "#7EC1F5" }} className="text-[14px] font-bold">The Summit is underway</p>
              <p style={{ color: "#B9C4D6" }} className="text-[12px] mt-1">Check today's agenda for what's next.</p>
            </div>
          )}
        </div>
      </div>
      <div className="px-5 -mt-4 relative">
        {latest && (
          <button onClick={() => setView("announcements")} style={{ borderColor: C.cloud }} className="w-full bg-white border rounded-2xl px-4 py-3.5 text-left flex items-start gap-3 shadow-sm">
            <div style={{ background: C.blue + "15" }} className="rounded-full p-2 flex-shrink-0"><Bell size={15} color={C.blue} /></div>
            <div className="min-w-0"><p style={{ color: C.slate }} className="text-[10px] font-bold uppercase tracking-wide">Latest announcement</p><p style={{ color: C.navy }} className="text-[13px] font-semibold truncate">{latest.title}</p></div>
            <ChevronRight size={16} color={C.slate} className="ml-auto flex-shrink-0 mt-1" />
          </button>
        )}
        {openPolls.length > 0 && (
          <button onClick={() => goLivePoll(openPolls[0].sessionId)} style={{ borderColor: C.green }} className="w-full bg-white border-2 rounded-2xl px-4 py-3.5 text-left flex items-center gap-3 shadow-sm mt-3">
            <div style={{ background: C.green + "18" }} className="rounded-full p-2 flex-shrink-0"><BarChart3 size={15} color={C.green} /></div>
            <div className="min-w-0"><p style={{ color: C.navy }} className="text-[13px] font-semibold">{openPolls.length === 1 ? "A live poll is open" : `${openPolls.length} live polls are open`}</p><p style={{ color: C.slate }} className="text-[11.5px] truncate">{openPolls[0].question}</p></div>
            <ChevronRight size={16} color={C.slate} className="ml-auto flex-shrink-0" />
          </button>
        )}
        {pendingIncoming.length > 0 && (
          <button onClick={() => goNetwork("requests")} style={{ borderColor: C.blue }} className="w-full bg-white border-2 rounded-2xl px-4 py-3.5 text-left flex items-center gap-3 shadow-sm mt-3">
            <div style={{ background: C.blue + "15" }} className="rounded-full p-2 flex-shrink-0"><Users size={15} color={C.blue} /></div>
            <div className="min-w-0"><p style={{ color: C.navy }} className="text-[13px] font-semibold">{pendingIncoming.length === 1 ? "1 person wants to connect" : `${pendingIncoming.length} people want to connect`}</p><p style={{ color: C.slate }} className="text-[11.5px]">Tap to accept or decline</p></div>
            <ChevronRight size={16} color={C.slate} className="ml-auto flex-shrink-0" />
          </button>
        )}
        {unreadChats.length > 0 && (
          <button onClick={() => setView("chats")} style={{ borderColor: C.blue }} className="w-full bg-white border-2 rounded-2xl px-4 py-3.5 text-left flex items-center gap-3 shadow-sm mt-3">
            <div style={{ background: C.blue + "15" }} className="rounded-full p-2 flex-shrink-0"><MessageCircle size={15} color={C.blue} /></div>
            <div className="min-w-0"><p style={{ color: C.navy }} className="text-[13px] font-semibold">{unreadChats.length === 1 ? "1 unread conversation" : `${unreadChats.length} unread conversations`}</p><p style={{ color: C.slate }} className="text-[11.5px]">Tap to read your messages</p></div>
            <ChevronRight size={16} color={C.slate} className="ml-auto flex-shrink-0" />
          </button>
        )}
      </div>
      {nextSession && (
        <div className="px-5 mt-5">
          <Eyebrow color={C.slate}>Up Next</Eyebrow>
          <button onClick={() => openSession(nextSession)} style={{ borderColor: C.cloud }} className="mt-2 w-full bg-white border rounded-2xl p-4 text-left">
            <div className="flex items-center gap-2 mb-2"><TrackTag track={nextSession.track} />{itinerary.includes(nextSession.id) && <Heart size={13} color={C.blue} fill={C.blue} />}</div>
            <p style={{ color: C.navy }} className="font-bold text-[14px] leading-snug">{nextSession.title}</p>
            <div style={{ color: C.slate }} className="flex items-center gap-3 text-[12px] mt-2">
              <span className="flex items-center gap-1"><Clock size={12} />{nextSession.start} · {dayDate(days, nextSession.day, "short")}</span>
              <span className="flex items-center gap-1"><MapPin size={12} />{nextSession.room}</span>
            </div>
          </button>
        </div>
      )}
      <div className="px-5 mt-6 pb-8">
        <Eyebrow color={C.slate}>Explore</Eyebrow>
        <button onClick={() => setView("guide")} style={{ background: C.blue }} className="w-full mt-2 rounded-2xl px-4 py-3.5 text-left flex items-center gap-3 text-white shadow-sm">
          <BookOpen size={20} className="flex-shrink-0" />
          <div className="min-w-0"><p className="font-semibold text-[14px]">Everything you need to know</p><p className="text-[11.5px]" style={{ opacity: 0.85 }}>Hotel, agenda, speakers and how to use this app</p></div>
          <ChevronRight size={16} className="ml-auto flex-shrink-0" />
        </button>
        <div className="grid grid-cols-2 gap-3 mt-3">
          {[{ id: "speakers", label: "Speakers", icon: Mic2 }, { id: "network", label: "Network", icon: Users }, { id: "venue", label: "Venue & Map", icon: MapPin }, { id: "agenda", label: "Full Agenda", icon: CalendarDays }].map((c) => {
            const Icon = c.icon;
            return <button key={c.id} onClick={() => setView(c.id)} style={{ borderColor: C.cloud }} className="bg-white border rounded-2xl p-4 text-left"><Icon size={18} color={C.blue} /><p style={{ color: C.navy }} className="font-semibold text-[13px] mt-2.5">{c.label}</p></button>;
          })}
        </div>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/*  AGENDA + SESSION/SPEAKER DETAIL + ITINERARY                            */
/* ---------------------------------------------------------------------- */
function SessionCard({ s, saved, onToggleSave, onOpen, locked }) {
  const { speakers } = useContent();
  return (
    <button onClick={() => onOpen(s)} style={{ borderColor: C.cloud }} className="w-full bg-white border rounded-2xl p-4 text-left flex gap-3">
      <div className="flex-shrink-0 w-14 text-right pt-0.5"><p style={{ color: C.navy }} className="font-bold text-[13px]">{s.start}</p><p style={{ color: C.slate }} className="text-[10px]">{s.end}</p></div>
      <div style={{ background: C.cloud, width: 1 }} className="flex-shrink-0 self-stretch" />
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2 mb-1.5">
          <TrackTag track={s.track} />
          {locked ? (
            <span title="Assigned to your group — always in My Agenda" className="flex-shrink-0"><Lock size={14} color={C.amber} /></span>
          ) : (
            <button onClick={(e) => { e.stopPropagation(); onToggleSave(s.id); }} className="flex-shrink-0"><Heart size={16} color={C.blue} fill={saved ? C.blue : "none"} /></button>
          )}
        </div>
        <p style={{ color: C.navy }} className="font-bold text-[14px] leading-snug">{s.title}</p>
        <div style={{ color: C.slate }} className="flex items-center gap-3 text-[11.5px] mt-1.5 flex-wrap">
          <span className="flex items-center gap-1"><MapPin size={11} />{s.room}</span>
          {s.speakers.length > 0 && <span className="truncate">{s.speakers.map((id) => findSpeaker(speakers, id).name).join(", ")}</span>}
        </div>
      </div>
    </button>
  );
}
function AgendaView({ itinerary, toggleSave, openSession, lockedIds = [] }) {
  const { sessions: allSessions, days } = useContent();
  const [day, setDay] = useState(null);
  const [track, setTrack] = useState("All");
  const activeDay = day ?? days[0]?.day ?? 1;
  const sessions = allSessions.filter((s) => s.day === activeDay && (track === "All" || s.track === track)).sort((a, b) => a.start.localeCompare(b.start));
  const activeDayInfo = dayInfo(days, activeDay);
  return (
    <div className="flex-1 flex flex-col min-h-0">
      <AppBar title="Agenda" />
      <div style={{ borderColor: C.cloud }} className="flex gap-2 px-4 py-3 border-b overflow-x-auto flex-shrink-0">
        {days.map((d) => (
          <button key={d.day} onClick={() => setDay(d.day)} style={{ background: activeDay === d.day ? C.blue : C.bg, color: activeDay === d.day ? C.white : C.navy, borderColor: activeDay===d.day?C.blue:C.cloud }} className="border rounded-xl px-3 py-2 flex-shrink-0 text-center min-w-[64px]">
            <p className="text-[10px] font-bold uppercase" style={{ opacity: 0.85 }}>{d.label}</p>
            <p className="text-[11px] font-semibold">{fmtDate(d.date, "short")}</p>
          </button>
        ))}
      </div>
      <div className="flex gap-2 px-4 py-2.5 overflow-x-auto flex-shrink-0">
        {TRACKS.map((t) => <button key={t} onClick={() => setTrack(t)} style={{ background: track === t ? C.navy : C.white, color: track === t ? C.white : C.slate, borderColor: C.cloud }} className="border rounded-full px-3 py-1.5 text-[11.5px] font-semibold flex-shrink-0 whitespace-nowrap">{t}</button>)}
      </div>
      <div className="flex-1 overflow-y-auto px-4 pb-6 pt-1 space-y-2.5" style={{ background: C.bg }}>
        <div className="pt-2 pb-1">
          <p style={{ color: C.navy }} className="text-[14px] font-bold">{activeDayInfo.label} – {fmtDate(activeDayInfo.date)}</p>
          {activeDayInfo.sub && <p style={{ color: C.slate }} className="text-[11px] font-semibold uppercase tracking-wide mt-0.5">{activeDayInfo.sub}</p>}
        </div>
        {sessions.length === 0 && <p style={{ color: C.slate }} className="text-[13px] text-center pt-10">No sessions match this filter.</p>}
        {sessions.map((s) => <SessionCard key={s.id} s={s} saved={itinerary.includes(s.id)} onToggleSave={toggleSave} onOpen={openSession} locked={lockedIds.includes(s.id)} />)}
      </div>
    </div>
  );
}
function SessionDetail({ session, itinerary, toggleSave, onClose, onOpenSpeaker, goLive, locked }) {
  const { speakers, days, eventConfig } = useContent();
  if (!session) return null;
  const saved = itinerary.includes(session.id);
  return (
    <div className="absolute inset-0 bg-white flex flex-col z-20">
      <AppBar title="Session" onBack={onClose} />
      <div className="flex-1 overflow-y-auto px-5 py-5">
        {session.image && <img src={session.image} alt="" className="w-full rounded-2xl mb-4 object-cover" style={{ maxHeight: 200 }} />}
        <TrackTag track={session.track} size="md" />
        <h1 style={{ color: C.navy }} className="font-bold text-[20px] leading-snug mt-3">{session.title}</h1>
        <div style={{ color: C.slate }} className="flex flex-col gap-1.5 mt-3 text-[13px]">
          <span className="flex items-center gap-2"><Clock size={14} />{dayDate(days, session.day)} · {session.start}–{session.end} (Istanbul time)</span>
          <span className="flex items-center gap-2"><MapPin size={14} />{[session.room, eventConfig.hotelName].filter(Boolean).join(", ")}</span>
        </div>
        {locked ? (
          <div style={{ background: C.amber + "15", color: C.amber }} className="mt-4 rounded-xl py-2.5 px-4 font-semibold text-[13px] flex items-center gap-2">
            <Lock size={15} /> Assigned to your group — always in My Agenda
          </div>
        ) : (
          <button onClick={() => toggleSave(session.id)} style={{ background: saved ? C.blue : C.white, borderColor: C.blue, color: saved ? C.white : C.blue }} className="mt-4 border rounded-xl py-2.5 px-4 font-semibold text-[13px] flex items-center gap-2">
            <Heart size={15} fill={saved ? C.white : "none"} /> {saved ? "Saved to My Agenda" : "Add to My Agenda"}
          </button>
        )}
        {session.desc ? <p style={{ color: C.navy, whiteSpace: "pre-line" }} className="text-[14px] leading-relaxed mt-5">{session.desc}</p> : null}
        {session.link && <div className="mt-4"><LinkButton url={session.link} label={session.linkLabel || "Visit website"} /></div>}
        {session.speakers.length > 0 && (
          <div className="mt-6">
            <Eyebrow color={C.slate}>Speakers</Eyebrow>
            <div className="mt-3 space-y-2.5">
              {session.speakers.map((id) => {
                const sp = findSpeaker(speakers, id);
                return (
                  <button key={id} onClick={() => onOpenSpeaker(sp)} style={{ borderColor: C.cloud }} className="w-full border rounded-xl p-3 flex items-center gap-3 text-left">
                    <Avatar photo={sp.photo} initials={sp.initials} color={sp.color} />
                    <div className="min-w-0"><p style={{ color: C.navy }} className="font-semibold text-[13.5px]">{sp.name}</p><p style={{ color: C.slate }} className="text-[12px] truncate">{sp.title}, {sp.company}</p></div>
                    <ChevronRight size={15} color={C.slate} className="ml-auto flex-shrink-0" />
                  </button>
                );
              })}
            </div>
          </div>
        )}
        {session.track !== "Social" && (
          <button onClick={() => goLive(session)} style={{ borderColor: C.cloud }} className="mt-6 w-full border rounded-xl p-3.5 flex items-center gap-3 text-left">
            <div style={{ background: "#C0342C15" }} className="rounded-full p-2"><Radio size={15} color="#C0342C" /></div>
            <div><p style={{ color: C.navy }} className="font-semibold text-[13px]">Open Live Polls & Q&A</p><p style={{ color: C.slate }} className="text-[11.5px]">Vote and ask questions for this session</p></div>
            <ChevronRight size={15} color={C.slate} className="ml-auto flex-shrink-0" />
          </button>
        )}
      </div>
    </div>
  );
}
function SpeakerDetail({ sp, onClose, onOpenSession }) {
  const { sessions, days } = useContent();
  if (!sp) return null;
  const theirSessions = sessions.filter((s) => s.speakers.includes(sp.id));
  return (
    <div className="absolute inset-0 bg-white flex flex-col z-30">
      <AppBar title="Speaker" onBack={onClose} />
      <div className="flex-1 overflow-y-auto px-5 py-6">
        <div className="flex items-center gap-4">
          <Avatar photo={sp.photo} initials={sp.initials} color={sp.color} size={58} />
          <div><p style={{ color: C.navy }} className="font-bold text-[17px] leading-tight">{sp.name}</p><p style={{ color: C.slate }} className="text-[13px] mt-0.5">{sp.title}</p><p style={{ color: C.slate }} className="text-[13px] flex items-center gap-1"><Building2 size={12} />{sp.company}</p></div>
        </div>
        {sp.linkedin && <div className="mt-4"><LinkedInLink url={sp.linkedin} label="View on LinkedIn" pill /></div>}
        <RichText text={sp.bio} style={{ color: C.navy }} className="text-[14px] leading-relaxed mt-5" />
        <div className="mt-6">
          <Eyebrow color={C.slate}>Sessions</Eyebrow>
          <div className="mt-3 space-y-2.5">
            {theirSessions.map((s) => (
              <button key={s.id} onClick={() => onOpenSession(s)} style={{ borderColor: C.cloud }} className="w-full border rounded-xl p-3 text-left">
                <TrackTag track={s.track} /><p style={{ color: C.navy }} className="font-semibold text-[13.5px] mt-1.5">{s.title}</p><p style={{ color: C.slate }} className="text-[11.5px] mt-1">{dayDate(days, s.day)} · {s.start}</p>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
function ItineraryView({ itinerary, toggleSave, openSession, lockedIds = [] }) {
  const { sessions, days } = useContent();
  const items = sessions.filter((s) => itinerary.includes(s.id)).sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
  const byDay = {};
  items.forEach((s) => { (byDay[s.day] = byDay[s.day] || []).push(s); });
  const hasAssigned = lockedIds.length > 0;
  return (
    <div className="flex-1 flex flex-col min-h-0">
      <AppBar title="My Agenda" />
      <div className="flex-1 overflow-y-auto px-4 py-4" style={{ background: C.bg }}>
        {hasAssigned && (
          <div style={{ background: C.amber + "12", borderColor: C.amber + "40" }} className="border rounded-xl px-3.5 py-2.5 mb-4 flex items-start gap-2">
            <Lock size={14} color={C.amber} className="flex-shrink-0 mt-0.5" />
            <p style={{ color: C.navy }} className="text-[12px] leading-snug">Sessions marked with a lock were pre-assigned by the organizers and stay on your agenda.</p>
          </div>
        )}
        {items.length === 0 ? (
          <div className="text-center pt-16 px-6">
            <div style={{ background: C.blue + "15" }} className="inline-flex rounded-full p-4 mb-3"><Heart size={22} color={C.blue} /></div>
            <p style={{ color: C.navy }} className="font-semibold text-[14px]">Nothing saved yet</p>
            <p style={{ color: C.slate }} className="text-[13px] mt-1">Browse the agenda and tap the heart on any session to build your personal schedule.</p>
          </div>
        ) : (
          Object.keys(byDay).sort().map((d) => (
            <div key={d} className="mb-5">
              <Eyebrow color={C.slate}>{dayInfo(days, Number(d)).label} – {dayDate(days, Number(d))}</Eyebrow>
              <div className="mt-2 space-y-2.5">{byDay[d].map((s) => <SessionCard key={s.id} s={s} saved={true} onToggleSave={toggleSave} onOpen={openSession} locked={lockedIds.includes(s.id)} />)}</div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/*  LIVE POLLS — multiple choice, word cloud, star / thumbs ratings       */
/*  Polls are created by organizers (Poll Builder). One response per      */
/*  attendee per poll. Results are aggregated on the organizer's device   */
/*  and published onto the poll itself, so attendees never have to read   */
/*  every individual answer.                                              */
/* ---------------------------------------------------------------------- */
const EVENT_SESSION_ID = "__event__";
const POLL_KINDS = [
  ["choice", "Multiple choice"],
  ["wordcloud", "Word cloud"],
  ["stars", "Rating — stars"],
  ["thumbs", "Rating — thumbs up / down"],
];
const POLL_KIND_ICON = { choice: BarChart3, wordcloud: Cloud, stars: Star, thumbs: ThumbsUp };
const RESULT_MODES = [
  ["afterClose", "Show results after I close the poll"],
  ["live", "Show results live as people answer"],
  ["hidden", "Don't show results to attendees"],
];
const CLOUD_COLORS = [C.blue, C.navy, C.green, C.purple, C.amber, "#4A9FE0"];

const normWord = (w) => String(w).toLowerCase().replace(/\s+/g, " ").trim().slice(0, 30);

// Turns the raw responses into the small summary that gets displayed.
function aggregatePoll(poll, responses) {
  const total = responses.length;
  if (poll.kind === "choice") {
    const counts = {};
    responses.forEach((r) => { if (r.optionId) counts[r.optionId] = (counts[r.optionId] || 0) + 1; });
    return { total, counts };
  }
  if (poll.kind === "wordcloud") {
    const freq = {};
    responses.forEach((r) => (r.words || []).forEach((w) => { const k = normWord(w); if (k) freq[k] = (freq[k] || 0) + 1; }));
    const words = Object.entries(freq).sort((a, b) => b[1] - a[1]).slice(0, 40).map(([w, n]) => ({ w, n }));
    return { total, words };
  }
  if (poll.kind === "stars") {
    const dist = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    let sum = 0;
    responses.forEach((r) => { if (r.value >= 1 && r.value <= 5) { dist[r.value] += 1; sum += r.value; } });
    return { total, avg: total ? Math.round((sum / total) * 10) / 10 : 0, dist };
  }
  let up = 0, down = 0;
  responses.forEach((r) => { if (r.value === 1) up += 1; else if (r.value === -1) down += 1; });
  return { total, up, down };
}

function sessionLabelFor(sessions, days, id) {
  if (id === EVENT_SESSION_ID) return "Whole event";
  const s = sessions.find((x) => x.id === id);
  return s ? `${dayInfo(days, s.day).label} · ${s.start} — ${s.title}` : "Unknown session";
}

function Bar({ pct, label, value, color }) {
  return (
    <div style={{ borderColor: C.cloud }} className="border rounded-xl p-2.5 relative overflow-hidden">
      <div style={{ background: (color || C.blue) + "22", width: `${pct}%` }} className="absolute inset-y-0 left-0 transition-all" />
      <div className="relative flex items-center justify-between gap-2">
        <span style={{ color: C.navy }} className="text-[13px] font-medium">{label}</span>
        <span style={{ color: color || C.blue }} className="text-[12px] font-bold flex-shrink-0">{value}</span>
      </div>
    </div>
  );
}

function PollResults({ poll, results }) {
  if (!results) return null;
  const total = results.total || 0;
  const countLine = <p style={{ color: C.slate }} className="text-[11px] mt-2.5">{total} response{total !== 1 ? "s" : ""}</p>;

  if (poll.kind === "choice") {
    return (
      <div>
        <div className="space-y-2">
          {(poll.options || []).map((o) => {
            const n = results.counts?.[o.id] || 0;
            const pct = total ? Math.round((n / total) * 100) : 0;
            return <Bar key={o.id} pct={pct} label={o.label} value={`${pct}%`} />;
          })}
        </div>
        {countLine}
      </div>
    );
  }

  if (poll.kind === "wordcloud") {
    const words = results.words || [];
    const max = Math.max(1, ...words.map((x) => x.n));
    return (
      <div>
        {words.length === 0 ? <p style={{ color: C.slate }} className="text-[12.5px] text-center py-4">No words yet.</p> : (
          <div className="flex flex-wrap items-center justify-center gap-x-3.5 gap-y-1.5 py-2">
            {words.map((x, i) => (
              <span key={x.w} style={{ fontSize: 13 + Math.round((x.n / max) * 24), color: CLOUD_COLORS[i % CLOUD_COLORS.length], fontWeight: x.n === max ? 800 : 600, lineHeight: 1.15 }}>{x.w}</span>
            ))}
          </div>
        )}
        <p style={{ color: C.slate }} className="text-[11px] mt-1 text-center">{total} participant{total !== 1 ? "s" : ""}</p>
      </div>
    );
  }

  if (poll.kind === "stars") {
    const avg = results.avg || 0;
    return (
      <div>
        <div className="text-center mb-3">
          <p style={{ color: C.navy }} className="text-[34px] font-extrabold leading-none">{avg.toFixed(1)}<span style={{ color: C.slate }} className="text-[14px] font-semibold"> / 5</span></p>
          <div className="flex justify-center gap-1 mt-1.5">{[1, 2, 3, 4, 5].map((n) => <Star key={n} size={18} color={C.amber} fill={avg >= n - 0.25 ? C.amber : "none"} />)}</div>
        </div>
        <div className="space-y-1.5">
          {[5, 4, 3, 2, 1].map((n) => {
            const c = results.dist?.[n] || 0;
            return <Bar key={n} pct={total ? Math.round((c / total) * 100) : 0} label={`${n} ★`} value={c} color={C.amber} />;
          })}
        </div>
        {countLine}
      </div>
    );
  }

  const up = results.up || 0, down = results.down || 0;
  return (
    <div>
      <div className="space-y-2">
        <Bar pct={total ? Math.round((up / total) * 100) : 0} label="👍 Thumbs up" value={up} color={C.green} />
        <Bar pct={total ? Math.round((down / total) * 100) : 0} label="👎 Thumbs down" value={down} color="#C0342C" />
      </div>
      {countLine}
    </div>
  );
}

function PollCard({ poll, user }) {
  const maxWords = poll.maxWords || 3;
  const [mine, setMine] = useState(undefined); // undefined = loading, null = not answered
  const [words, setWords] = useState(Array(maxWords).fill(""));
  const [picked, setPicked] = useState(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const Icon = POLL_KIND_ICON[poll.kind] || BarChart3;

  useEffect(() => api.subscribeMyPollResponse(poll.id, user.email, (r) => setMine(r)), [poll.id, user.email]);

  const closed = poll.status === "closed";
  const responded = !!mine;
  const showResults = !!poll.results && poll.resultsMode !== "hidden" && (responded || closed);
  const canAnswer = !closed && mine === null;
  const cleanWords = words.map((w) => w.trim().slice(0, 30)).filter(Boolean);
  const ready = poll.kind === "wordcloud" ? cleanWords.length > 0 : picked !== null;

  const submit = async () => {
    if (!ready) return;
    setSending(true); setError("");
    try {
      const payload = poll.kind === "choice" ? { optionId: picked } : poll.kind === "wordcloud" ? { words: cleanWords } : { value: picked };
      await api.submitPollResponse(poll.id, user.email, payload);
    } catch { setError("Couldn't send your answer — the poll may have just closed."); }
    setSending(false);
  };

  return (
    <div style={{ borderColor: poll.status === "open" ? C.blue : C.cloud }} className="bg-white border rounded-2xl p-4">
      <div className="flex items-center gap-2 mb-2.5">
        <Icon size={15} color={C.blue} />
        <p style={{ color: C.slate }} className="text-[10.5px] font-bold uppercase tracking-wide">{POLL_KINDS.find((k) => k[0] === poll.kind)?.[1] || "Poll"}</p>
        {poll.status === "open"
          ? <span style={{ background: C.green + "18", color: C.green }} className="ml-auto text-[10px] font-bold rounded-full px-2 py-0.5 flex items-center gap-1"><span style={{ background: C.green }} className="w-1.5 h-1.5 rounded-full" />LIVE</span>
          : <span style={{ background: C.bg, color: C.slate }} className="ml-auto text-[10px] font-bold rounded-full px-2 py-0.5">CLOSED</span>}
      </div>
      <p style={{ color: C.navy }} className="font-semibold text-[14px] mb-3">{poll.question}</p>

      {mine === undefined && <p style={{ color: C.slate }} className="text-[12px]">Loading…</p>}

      {canAnswer && (
        <>
          {poll.kind === "choice" && (
            <div className="space-y-2">
              {(poll.options || []).map((o) => (
                <button key={o.id} onClick={() => setPicked(o.id)} style={{ borderColor: picked === o.id ? C.blue : C.cloud, background: picked === o.id ? C.blue + "12" : C.white }} className="w-full border rounded-xl p-2.5 text-left flex items-center gap-2.5">
                  <span style={{ borderColor: picked === o.id ? C.blue : C.cloud, background: picked === o.id ? C.blue : "transparent" }} className="w-4 h-4 rounded-full border-2 flex-shrink-0" />
                  <span style={{ color: C.navy }} className="text-[13px] font-medium">{o.label}</span>
                </button>
              ))}
            </div>
          )}
          {poll.kind === "wordcloud" && (
            <div className="space-y-2">
              <p style={{ color: C.slate }} className="text-[11.5px]">Add up to {maxWords} word{maxWords > 1 ? "s" : ""} or short phrase{maxWords > 1 ? "s" : ""}.</p>
              {words.map((w, i) => (
                <input key={i} value={w} maxLength={30} onChange={(e) => setWords(words.map((x, j) => (j === i ? e.target.value : x)))} placeholder={`Word ${i + 1}`} style={{ borderColor: C.cloud }} className="w-full border rounded-xl px-3.5 py-2.5 text-[13px] outline-none" />
              ))}
            </div>
          )}
          {poll.kind === "stars" && (
            <div className="flex justify-center gap-2 py-2">
              {[1, 2, 3, 4, 5].map((n) => <button key={n} onClick={() => setPicked(n)}><Star size={34} color={C.amber} fill={picked !== null && picked >= n ? C.amber : "none"} /></button>)}
            </div>
          )}
          {poll.kind === "thumbs" && (
            <div className="flex justify-center gap-4 py-2">
              {[[1, ThumbsUp, C.green], [-1, ThumbsDown, "#C0342C"]].map(([v, TIcon, col]) => (
                <button key={v} onClick={() => setPicked(v)} style={{ borderColor: picked === v ? col : C.cloud, background: picked === v ? col + "15" : C.white }} className="border-2 rounded-2xl w-24 h-16 flex items-center justify-center">
                  <TIcon size={28} color={col} fill={picked === v ? col : "none"} />
                </button>
              ))}
            </div>
          )}
          {error && <p style={{ color: "#C0342C" }} className="text-[12px] mt-2">{error}</p>}
          <button onClick={submit} disabled={!ready || sending} style={{ background: C.blue }} className="w-full text-white rounded-xl py-2.5 mt-3 font-semibold text-[13px] disabled:opacity-50">{sending ? "Sending…" : "Submit answer"}</button>
        </>
      )}

      {mine !== undefined && !canAnswer && (
        <>
          {responded && <p style={{ color: C.green }} className="text-[12px] font-semibold mb-2.5 flex items-center gap-1"><Check size={13} /> Thanks — your answer is in.</p>}
          {!responded && closed && <p style={{ color: C.slate }} className="text-[12px] mb-2.5">This poll is closed.</p>}
          {showResults
            ? <PollResults poll={poll} results={poll.results} />
            : responded && poll.resultsMode !== "hidden" && <p style={{ color: C.slate }} className="text-[11.5px]">Results will appear here when the organizers share them.</p>}
        </>
      )}
    </div>
  );
}

function PollsSection({ user, sessionId }) {
  const [polls, setPolls] = useState(null);
  useEffect(() => {
    setPolls(null);
    if (!sessionId) return;
    return api.subscribePollsForSession(sessionId, (rows) => setPolls(rows));
  }, [sessionId]);

  if (polls === null) return <p style={{ color: C.slate }} className="text-[13px] text-center py-6">Loading polls…</p>;
  const visible = polls.filter((p) => p.status !== "draft").sort((a, b) => (a.status === "open" ? 0 : 1) - (b.status === "open" ? 0 : 1) || (b.createdAtMs || 0) - (a.createdAtMs || 0));
  if (!visible.length) {
    return (
      <div style={{ borderColor: C.cloud }} className="bg-white border rounded-2xl p-4">
        <div className="flex items-center gap-2 mb-2"><BarChart3 size={15} color={C.blue} /><p style={{ color: C.slate }} className="text-[10.5px] font-bold uppercase tracking-wide">Live polls</p></div>
        <p style={{ color: C.slate }} className="text-[12.5px]">Organizers haven't opened a poll here yet. When they do, it appears on this screen.</p>
      </div>
    );
  }
  return <div className="space-y-3">{visible.map((p) => <PollCard key={p.id} poll={p} user={user} />)}</div>;
}

/* ---------------------------------------------------------------------- */
/*  LIVE: POLLS & Q&A                                                       */
/* ---------------------------------------------------------------------- */
function LiveView({ user, initialSessionId, openPolls = [] }) {
  const { sessions, days } = useContent();
  const liveSessions = sessions.filter((s) => s.track !== "Social");
  const [sessionId, setSessionId] = useState(null);
  const [qa, setQa] = useState([]);
  const [question, setQuestion] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => { if (initialSessionId) setSessionId(initialSessionId); }, [initialSessionId]);
  const activeSessionId = sessionId ?? openPolls[0]?.sessionId ?? liveSessions[0]?.id ?? EVENT_SESSION_ID;
  const isEvent = activeSessionId === EVENT_SESSION_ID;
  const openIds = new Set(openPolls.map((p) => p.sessionId));

  const loadQa = useCallback(async () => {
    if (!activeSessionId) { setLoading(false); return; }
    setLoading(true);
    setQa(await api.getQuestions(activeSessionId));
    setLoading(false);
  }, [activeSessionId]);

  useEffect(() => { loadQa(); }, [loadQa]);
  useEffect(() => {
    if (!activeSessionId) return;
    const unsub = api.subscribeQuestions(activeSessionId, loadQa);
    return () => unsub();
  }, [activeSessionId, loadQa]);

  const submitQuestion = async () => {
    if (!question.trim()) return;
    await api.postQuestion(activeSessionId, user.email, user.name, question.trim());
    setQuestion("");
    await loadQa();
  };
  const upvote = async (id) => { await api.upvoteQuestion(id, user.email); await loadQa(); };
  const removeQuestion = async (id) => {
    if (!window.confirm("Delete this question for everyone?")) return;
    try { await api.deleteQuestion(id); await loadQa(); } catch { alert("Couldn't delete — check your connection."); }
  };
  const sortedQa = [...qa].sort((a, b) => b.upvotes.length - a.upvotes.length);

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <AppBar title="Live: Polls & Q&A" />
      <div style={{ borderColor: C.cloud }} className="px-4 py-3 border-b flex-shrink-0">
        <select value={activeSessionId} onChange={(e) => setSessionId(e.target.value)} style={{ borderColor: C.cloud, color: C.navy }} className="w-full border rounded-xl px-3 py-2.5 text-[13px] font-medium">
          <option value={EVENT_SESSION_ID}>{openIds.has(EVENT_SESSION_ID) ? "● " : ""}Whole event</option>
          {liveSessions.map((s) => <option key={s.id} value={s.id}>{openIds.has(s.id) ? "● " : ""}{dayInfo(days, s.day).label} · {s.start} — {s.title}</option>)}
        </select>
        {openPolls.length > 0 && <p style={{ color: C.green }} className="text-[11px] font-semibold mt-1.5">● marks sessions with a live poll open right now</p>}
      </div>
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-5" style={{ background: C.bg }}>
        <PollsSection user={user} sessionId={activeSessionId} />
        <div>
          <div className="flex items-center gap-2 mb-2.5 px-1"><Sparkles size={15} color={C.blue} /><p style={{ color: C.slate }} className="text-[10.5px] font-bold uppercase tracking-wide">{isEvent ? "Ask the organizers" : "Ask the speakers"}</p></div>
          <div className="flex gap-2 mb-3">
            <input value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="Type your question…" style={{ borderColor: C.cloud }} className="flex-1 border rounded-xl px-3.5 py-2.5 text-[13px] outline-none bg-white" onKeyDown={(e) => e.key === "Enter" && submitQuestion()} />
            <button onClick={submitQuestion} style={{ background: C.blue }} className="rounded-xl px-3.5 flex items-center justify-center flex-shrink-0"><Send size={16} color={C.white} /></button>
          </div>
          <div className="space-y-2">
            {loading && <p style={{ color: C.slate }} className="text-[12.5px] text-center py-4">Loading…</p>}
            {!loading && sortedQa.length === 0 && <p style={{ color: C.slate }} className="text-[12.5px] text-center py-6">No questions yet — be the first to ask.</p>}
            {sortedQa.map((q) => (
              <div key={q.id} style={{ borderColor: C.cloud }} className="bg-white border rounded-xl p-3 flex items-start gap-3">
                <div className="min-w-0 flex-1"><p style={{ color: C.navy }} className="text-[13px] leading-snug">{q.question}</p><p style={{ color: C.slate }} className="text-[11px] mt-1">{q.attendee_name}</p></div>
                {user.isOrganizer && <button onClick={() => removeQuestion(q.id)} className="flex-shrink-0 p-1" aria-label="Delete question"><Trash2 size={15} color="#C0342C" /></button>}
                <button onClick={() => upvote(q.id)} className="flex flex-col items-center flex-shrink-0 gap-0.5">
                  <ThumbsUp size={14} color={q.upvotes.includes(user.email) ? C.blue : C.slate} fill={q.upvotes.includes(user.email) ? C.blue : "none"} />
                  <span style={{ color: C.slate }} className="text-[10.5px] font-semibold">{q.upvotes.length}</span>
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/*  SPEAKERS DIRECTORY                                                      */
/* ---------------------------------------------------------------------- */
function SpeakersView({ onOpenSpeaker }) {
  const { speakers } = useContent();
  const [q, setQ] = useState("");
  const list = speakers.filter((s) => (s.name + s.company + s.title).toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="flex-1 flex flex-col min-h-0">
      <AppBar title="Speakers" />
      <div style={{ borderColor: C.cloud }} className="px-4 py-3 border-b flex-shrink-0 flex items-center gap-2">
        <Search size={15} color={C.slate} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search speakers…" className="flex-1 text-[13px] outline-none" />
      </div>
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-2.5" style={{ background: C.bg }}>
        {list.map((sp) => (
          <button key={sp.id} onClick={() => onOpenSpeaker(sp)} style={{ borderColor: C.cloud }} className="w-full bg-white border rounded-2xl p-3.5 flex items-center gap-3 text-left">
            <Avatar photo={sp.photo} initials={sp.initials} color={sp.color} size={46} />
            <div className="min-w-0"><p style={{ color: C.navy }} className="font-semibold text-[14px]">{sp.name}</p><p style={{ color: C.slate }} className="text-[12px] truncate">{sp.title}, {sp.company}</p></div>
            <ChevronRight size={16} color={C.slate} className="ml-auto flex-shrink-0" />
          </button>
        ))}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/*  NETWORK                                                                 */
/* ---------------------------------------------------------------------- */
function PersonRow({ p, right, sub, children }) {
  const initials = (p.name || "?").split(" ").map((x) => x[0]).slice(0, 2).join("").toUpperCase();
  return (
    <div style={{ borderColor: C.cloud }} className="bg-white border rounded-2xl p-3.5">
      <div className="flex items-center gap-3">
        <Avatar initials={initials} color={C.slate} size={44} />
        <div className="min-w-0 flex-1">
          <p style={{ color: C.navy }} className="font-semibold text-[13.5px]">{p.name}</p>
          <p style={{ color: C.slate }} className="text-[11.5px] truncate flex items-center gap-1"><Briefcase size={10} />{p.title || "Delegate"} · {p.company || "—"}</p>
          {p.linkedin && <div className="mt-1"><LinkedInLink url={p.linkedin} /></div>}
          {sub}
        </div>
        {right}
      </div>
      {children}
    </div>
  );
}

function NetworkView({ user, tab, setTab }) {
  const { mutual, pendingIncoming, pendingOutgoing, outgoing, connect, withdraw, decline, disconnect, openChat } = useNet();
  const [attendees, setAttendees] = useState([]);
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);
  const [confirmEmail, setConfirmEmail] = useState(null);

  useEffect(() => {
    (async () => {
      setLoading(true);
      try { setAttendees(await api.getAllAttendees()); } catch {}
      setLoading(false);
    })();
  }, []);

  const byEmail = {};
  attendees.forEach((a) => { byEmail[a.email] = a; });
  const person = (email) => byEmail[email] || { email, name: email, company: "" };

  const list = attendees.filter((a) => a.email !== user.email && (a.name + (a.company || "") + (a.title || "")).toLowerCase().includes(q.toLowerCase()));

  const tabs = [
    { id: "directory", label: "Directory" },
    { id: "requests", label: "Requests", badge: pendingIncoming.length },
    { id: "connections", label: "Connections", count: mutual.length },
  ];

  const statusButton = (email) => {
    if (mutual.includes(email)) {
      return <span style={{ background: C.bg, color: C.blue, borderColor: C.blue }} className="border rounded-lg px-3 py-1.5 text-[11.5px] font-semibold flex-shrink-0 flex items-center gap-1"><Check size={12} /> Connected</span>;
    }
    if (pendingOutgoing.includes(email)) {
      return <button onClick={() => withdraw(email)} style={{ background: C.bg, color: C.slate, borderColor: C.cloud }} className="border rounded-lg px-3 py-1.5 text-[11.5px] font-semibold flex-shrink-0">Requested</button>;
    }
    if (pendingIncoming.includes(email)) {
      return <button onClick={() => connect(email)} style={{ background: C.green, color: C.white, borderColor: C.green }} className="border rounded-lg px-3 py-1.5 text-[11.5px] font-semibold flex-shrink-0 flex items-center gap-1"><Check size={12} /> Accept</button>;
    }
    return <button onClick={() => connect(email)} style={{ background: C.blue, color: C.white, borderColor: C.blue }} className="border rounded-lg px-3 py-1.5 text-[11.5px] font-semibold flex-shrink-0 flex items-center gap-1"><Plus size={12} /> Connect</button>;
  };

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <AppBar title="Network" />
      <div style={{ borderColor: C.cloud }} className="px-4 py-2.5 border-b flex-shrink-0 flex items-center gap-2 bg-white">
        {tabs.map((t) => (
          <button key={t.id} onClick={() => setTab(t.id)} style={{ background: tab === t.id ? C.navy : C.white, color: tab === t.id ? C.white : C.slate, borderColor: C.cloud }} className="border rounded-full px-3 py-1.5 text-[12px] font-semibold flex items-center gap-1.5">
            {t.label}{t.count ? <span className="opacity-70">{t.count}</span> : null}<CountBadge n={t.badge} />
          </button>
        ))}
      </div>

      {tab === "directory" && (
        <div style={{ borderColor: C.cloud }} className="px-4 py-3 border-b flex-shrink-0 flex items-center gap-2">
          <Search size={15} color={C.slate} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search delegates or companies…" className="flex-1 text-[13px] outline-none" />
        </div>
      )}

      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-2.5" style={{ background: C.bg }}>
        {loading && <p style={{ color: C.slate }} className="text-[13px] text-center pt-8">Loading directory…</p>}

        {!loading && tab === "directory" && (
          <>
            {list.length === 0 && <p style={{ color: C.slate }} className="text-[13px] text-center pt-8">No delegates match your search.</p>}
            {list.map((a) => <PersonRow key={a.email} p={a} right={statusButton(a.email)} />)}
          </>
        )}

        {!loading && tab === "requests" && (
          <>
            {pendingIncoming.length === 0 && <p style={{ color: C.slate }} className="text-[13px] text-center pt-8 px-6">No connection requests right now. When someone taps Connect on your profile, it shows up here.</p>}
            {pendingIncoming.map((email) => (
              <PersonRow key={email} p={person(email)} sub={<p style={{ color: C.blue }} className="text-[11px] font-semibold mt-0.5">wants to connect with you</p>}>
                <div className="flex gap-2 mt-3">
                  <button onClick={() => connect(email)} style={{ background: C.green }} className="flex-1 text-white rounded-lg py-2 text-[12px] font-semibold flex items-center justify-center gap-1"><Check size={13} /> Accept</button>
                  <button onClick={() => decline(email)} style={{ borderColor: C.cloud, color: C.slate }} className="flex-1 border rounded-lg py-2 text-[12px] font-semibold">Decline</button>
                </div>
              </PersonRow>
            ))}
          </>
        )}

        {!loading && tab === "connections" && (
          <>
            {mutual.length === 0 && pendingOutgoing.length === 0 && (
              <p style={{ color: C.slate }} className="text-[13px] text-center pt-8 px-6">No connections yet. Find people in the Directory and tap Connect. Once they connect back, you can see their email and message them here.</p>
            )}
            {mutual.length > 0 && <Eyebrow color={C.slate}>Connected</Eyebrow>}
            {mutual.map((email) => {
              const p = person(email);
              return (
                <PersonRow key={email} p={p} sub={<a href={`mailto:${p.email}`} style={{ color: C.blue }} className="text-[11.5px] font-medium flex items-center gap-1 mt-0.5 truncate"><Mail size={10} />{p.email}</a>}>
                  {confirmEmail === email ? (
                    <div style={{ borderColor: C.cloud }} className="mt-3 pt-3 border-t flex items-center justify-between">
                      <span style={{ color: "#C0342C" }} className="text-[12px] font-medium">Remove this connection?</span>
                      <div className="flex items-center gap-2">
                        <button onClick={() => setConfirmEmail(null)} style={{ color: C.slate }} className="text-[12px] font-semibold px-2 py-1">Cancel</button>
                        <button onClick={() => { disconnect(email); setConfirmEmail(null); }} style={{ background: "#C0342C" }} className="text-white text-[12px] font-semibold rounded-lg px-3 py-1.5">Remove</button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex gap-2 mt-3">
                      <button onClick={() => openChat(email, p.name)} style={{ background: C.blue }} className="flex-1 text-white rounded-lg py-2 text-[12px] font-semibold flex items-center justify-center gap-1.5"><MessageCircle size={13} /> Message</button>
                      <button onClick={() => setConfirmEmail(email)} style={{ borderColor: C.cloud, color: C.slate }} className="border rounded-lg px-3 py-2 text-[12px] font-semibold">Remove</button>
                    </div>
                  )}
                </PersonRow>
              );
            })}
            {pendingOutgoing.length > 0 && <div className="pt-2"><Eyebrow color={C.slate}>Waiting for a reply</Eyebrow></div>}
            {pendingOutgoing.map((email) => (
              <PersonRow key={email} p={person(email)} right={<button onClick={() => withdraw(email)} style={{ borderColor: C.cloud, color: C.slate }} className="border rounded-lg px-3 py-1.5 text-[11.5px] font-semibold flex-shrink-0">Cancel</button>} />
            ))}
          </>
        )}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/*  CHATS — list of attendee-to-attendee conversations                    */
/* ---------------------------------------------------------------------- */
function ChatsView({ user }) {
  const { chats, unreadChats, openChat } = useNet();
  const unreadIds = new Set(unreadChats.map((c) => c.id));
  const timeAgo = (ts) => {
    const mins = Math.round((Date.now() - ts) / 60000);
    if (mins < 1) return "just now";
    if (mins < 60) return `${mins}m ago`;
    const hrs = Math.round(mins / 60);
    if (hrs < 24) return `${hrs}h ago`;
    return `${Math.round(hrs / 24)}d ago`;
  };
  return (
    <div className="flex-1 flex flex-col min-h-0">
      <AppBar title="Messages" />
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-2" style={{ background: C.bg }}>
        {chats.length === 0 && <p style={{ color: C.slate }} className="text-[13px] text-center pt-8 px-6">No conversations yet. Connect with someone in Network, and once they connect back you can message them.</p>}
        {chats.map((c) => {
          const other = (c.participants || []).find((p) => p !== user.email) || "";
          const name = c.names?.[api.emailKey(other)] || other;
          const initials = name.split(" ").map((x) => x[0]).slice(0, 2).join("").toUpperCase();
          const unread = unreadIds.has(c.id);
          return (
            <button key={c.id} onClick={() => openChat(other, name)} style={{ borderColor: unread ? C.blue : C.cloud }} className="w-full bg-white border rounded-2xl p-3.5 flex items-center gap-3 text-left">
              <Avatar initials={initials} color={C.slate} size={40} />
              <div className="min-w-0 flex-1">
                <p style={{ color: C.navy }} className={`text-[13.5px] truncate ${unread ? "font-bold" : "font-semibold"}`}>{name}</p>
                <p style={{ color: unread ? C.navy : C.slate }} className="text-[12px] truncate">{c.lastSenderEmail === user.email ? "You: " : ""}{c.lastMessage}</p>
              </div>
              <div className="flex flex-col items-end gap-1 flex-shrink-0">
                <span style={{ color: C.slate }} className="text-[10.5px]">{timeAgo(c.lastMessageAt)}</span>
                {unread && <span style={{ background: C.blue }} className="w-2.5 h-2.5 rounded-full" />}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/*  VENUE & MAP                                                             */
/* ---------------------------------------------------------------------- */
// Full-screen floor plan viewer with zoom buttons; the image scrolls/pans
// inside, and native pinch-zoom works on top where the browser allows it.
function FloorplanViewer({ plan, onClose }) {
  const [zoom, setZoom] = useState(1);
  return (
    <div className="absolute inset-0 z-50 flex flex-col" style={{ background: C.navy }}>
      <div className="flex items-center justify-between px-4 pb-3 flex-shrink-0" style={{ paddingTop: "calc(env(safe-area-inset-top) + 12px)" }}>
        <p style={{ color: C.white }} className="font-semibold text-[14px] truncate pr-3">{plan.label || "Floor plan"}</p>
        <div className="flex items-center gap-4 flex-shrink-0">
          <button onClick={() => setZoom((z) => Math.max(1, z - 0.5))} disabled={zoom <= 1} className="disabled:opacity-40"><ZoomOut size={20} color={C.white} /></button>
          <button onClick={() => setZoom((z) => Math.min(4, z + 0.5))} disabled={zoom >= 4} className="disabled:opacity-40"><ZoomIn size={20} color={C.white} /></button>
          <button onClick={onClose}><X size={22} color={C.white} /></button>
        </div>
      </div>
      <div className="flex-1 overflow-auto bg-white" style={{ touchAction: "pan-x pan-y pinch-zoom", paddingBottom: "env(safe-area-inset-bottom)" }}>
        <img src={plan.url} alt={plan.label || "Floor plan"} style={{ width: `${zoom * 100}%`, maxWidth: "none", display: "block" }} />
      </div>
    </div>
  );
}

function FloorplanSection() {
  const { eventConfig } = useContent();
  const plans = (eventConfig.floorplans || []).filter((p) => p && p.url);
  const [idx, setIdx] = useState(0);
  const [open, setOpen] = useState(false);
  const [broken, setBroken] = useState({});
  if (!plans.length) return null;
  const plan = plans[Math.min(idx, plans.length - 1)];
  return (
    <div className="px-4 mt-5">
      <Eyebrow color={C.slate}>Floor plan</Eyebrow>
      {plans.length > 1 && (
        <div className="flex gap-2 mt-2.5 overflow-x-auto">
          {plans.map((p, i) => (
            <button key={i} onClick={() => setIdx(i)} style={{ background: i === idx ? C.navy : C.white, color: i === idx ? C.white : C.slate, borderColor: C.cloud }} className="border rounded-full px-3 py-1.5 text-[11.5px] font-semibold flex-shrink-0 whitespace-nowrap">{p.label || `Level ${i + 1}`}</button>
          ))}
        </div>
      )}
      <button onClick={() => !broken[plan.url] && setOpen(true)} style={{ borderColor: C.cloud }} className="mt-2.5 w-full bg-white border rounded-2xl overflow-hidden text-left">
        {broken[plan.url] ? (
          <p style={{ color: C.slate }} className="text-[12.5px] p-4">The floor plan couldn't be loaded right now.</p>
        ) : (
          <>
            <img src={plan.url} alt={plan.label || "Floor plan"} onError={() => setBroken((b) => ({ ...b, [plan.url]: true }))} style={{ width: "100%", display: "block" }} />
            <div style={{ borderColor: C.cloud, color: C.blue }} className="border-t px-3.5 py-2 flex items-center gap-1.5 text-[11.5px] font-semibold"><ZoomIn size={13} /> Tap to enlarge{plan.label ? ` · ${plan.label}` : ""}</div>
          </>
        )}
      </button>
      {open && <FloorplanViewer plan={plan} onClose={() => setOpen(false)} />}
    </div>
  );
}

function VenueView() {
  const { venueSpots, eventConfig } = useContent();
  return (
    <div className="flex-1 flex flex-col min-h-0">
      <AppBar title="Venue & Map" />
      <div className="flex-1 overflow-y-auto" style={{ background: C.bg }}>
        <div className="relative overflow-hidden mx-4 mt-4 rounded-2xl" style={{ backgroundColor: C.navy, backgroundImage: "url(/images/hero.jpg)", backgroundSize: "cover", backgroundPosition: "72% 100%", minHeight: 150 }}>
          <div className="absolute inset-0" style={{ background: "linear-gradient(180deg, rgba(10,29,55,0.15) 0%, rgba(10,29,55,0.55) 55%, rgba(10,29,55,0.85) 100%)" }} />
          <div className="relative flex flex-col justify-end p-4 pt-14" style={{ minHeight: 150 }}>
            <p style={{ color: C.white }} className="font-bold text-[15px]">{eventConfig.hotelName || ""}</p>
            <p style={{ color: "#B9C4D6" }} className="text-[12px]">{eventConfig.hotelAddress || ""}</p>
            <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(eventConfig.mapQuery || eventConfig.hotelName || "")}`} target="_blank" rel="noopener noreferrer" style={{ background: C.blue }} className="mt-2.5 self-start text-white text-[11.5px] font-semibold rounded-lg px-3 py-1.5 flex items-center gap-1.5">
              <Navigation size={12} /> Open in Maps
            </a>
            {eventConfig.hotelWebsite && <a href={ensureUrl(eventConfig.hotelWebsite)} target="_blank" rel="noopener noreferrer" style={{ borderColor: "rgba(255,255,255,0.6)" }} className="mt-2 self-start text-white text-[11.5px] font-semibold rounded-lg px-3 py-1.5 flex items-center gap-1.5 border"><Globe size={12} /> Hotel website</a>}
          </div>
        </div>
        <FloorplanSection />
        <div className="px-4 py-5 space-y-3">
          {venueSpots.map((s) => {
            const Icon = VENUE_ICONS[s.iconKey] || MapPin;
            return (
              <div key={s.id} style={{ borderColor: C.cloud }} className="bg-white border rounded-2xl overflow-hidden">
                {s.image && <img src={s.image} alt="" className="w-full object-cover" style={{ maxHeight: 170 }} />}
                <div className="p-4 flex gap-3">
                  <div style={{ background: C.blue + "15" }} className="rounded-full p-2.5 flex-shrink-0 h-fit"><Icon size={16} color={C.blue} /></div>
                  <div className="min-w-0">
                    <p style={{ color: C.navy }} className="font-semibold text-[13.5px]">{s.title}</p>
                    <p style={{ color: C.blue }} className="text-[11px] font-semibold mt-0.5">{s.sub}</p>
                    <p style={{ color: C.slate, whiteSpace: "pre-line" }} className="text-[12.5px] mt-1.5 leading-relaxed">{s.detail}</p>
                    {s.link && <div className="mt-2.5"><LinkButton url={s.link} label="Website" /></div>}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/*  EVENT GUIDE — "Everything you need to know"                              */
/* ---------------------------------------------------------------------- */
const GUIDE_DEFAULT_WELCOME = "[b]Welcome to RIB Uplift 2027![/b]\n\nLook higher. Think bigger. Connect stronger. Execute better.\n\nThis page brings the key details together in one place: where we are, what happens each day, who is on stage, and how to get the most out of this app.";

const GUIDE_FEATURES = [
  { id: "agenda", icon: CalendarDays, title: "Agenda", text: "Browse the programme day by day and by track. Tap any session to see what to expect, who is speaking and where." },
  { id: "itinerary", icon: Heart, title: "My Agenda", text: "Tap the heart on sessions to build your own schedule. Sessions assigned to your group appear automatically." },
  { id: "live", icon: Radio, title: "Live", text: "Vote in live polls and ask questions during sessions." },
  { id: "network", icon: Users, title: "Network", text: "Find fellow delegates, connect, and message each other once you are connected." },
  { id: "speakers", icon: Mic2, title: "Speakers", text: "Meet the speakers, read their bios and find them on LinkedIn." },
  { id: "venue", icon: MapPin, title: "Venue & Map", text: "Hotel details, floor plans and key locations, with directions." },
  { id: "announcements", icon: Bell, title: "Announcements", text: "Important updates from the organizers, also shown on Home." },
  { id: "messages", icon: MessageCircle, title: "Message Organizers", text: "Questions or need help? Message the organizing team directly." },
];
const GUIDE_SUGGESTIONS = ["Wi-Fi & connectivity", "Dress code", "Transport & transfers", "Emergency & contacts", "Dining & dietary needs"];

function GuideBuilderView({ user, wide }) {
  const { eventConfig } = useContent();
  const initial = () => {
    const g = eventConfig.guide || {};
    return { welcome: g.welcome ?? eventConfig.guideWelcome ?? "", show: { when: true, agenda: true, speakers: true, howto: true, ...(g.show || {}) }, custom: (g.custom || []).map((c) => ({ ...c })), howto: { ...(g.howto || {}) } };
  };
  const [form, setForm] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  const key = JSON.stringify([eventConfig.guide, eventConfig.guideWelcome]);
  useEffect(() => { setForm(initial()); }, [key]);

  if (!user.isOrganizer) {
    return (
      <div className="flex-1 flex flex-col min-h-0"><AppBar title="Guide Builder" />
        <div className="flex-1 flex items-center justify-center px-6"><p style={{ color: C.slate }} className="text-[13px] text-center">Organizer access only.</p></div>
      </div>
    );
  }
  const set = (patch) => { setSaved(false); setForm((f) => ({ ...f, ...patch })); };
  const setCustom = (i, patch) => set({ custom: form.custom.map((c, j) => (j === i ? { ...c, ...patch } : c)) });
  const move = (i, d) => { const n = [...form.custom]; const j = i + d; if (j < 0 || j >= n.length) return; [n[i], n[j]] = [n[j], n[i]]; set({ custom: n }); };
  const addSection = (title = "") => set({ custom: [...form.custom, { id: "c_" + Date.now().toString(36), title, body: "", linkLabel: "", linkUrl: "" }] });
  const setHowto = (id, patch) => set({ howto: { ...form.howto, [id]: { ...(form.howto[id] || {}), ...patch } } });
  const save = async () => {
    setSaving(true); setError(""); setSaved(false);
    try {
      const custom = form.custom.filter((c) => (c.title || "").trim() || (c.body || "").trim()).map((c) => ({ id: c.id, title: (c.title || "").trim(), body: (c.body || "").trim(), linkLabel: (c.linkLabel || "").trim(), linkUrl: ensureUrl(c.linkUrl) }));
      await api.updateEventConfig({ guide: { welcome: form.welcome, show: form.show, custom, howto: form.howto } });
      setSaved(true);
    } catch { setError("Couldn't save - check your connection."); }
    setSaving(false);
  };
  const card = "bg-white border rounded-2xl p-4 mb-4";
  const toggles = [["when", "When & where (dates, hotel, map)"], ["agenda", "Agenda at a glance"], ["speakers", "Speakers"], ["howto", "How to use this app"]];
  return (
    <div className="flex-1 flex flex-col min-h-0 relative">
      {!wide && <AppBar title="Guide Builder" />}
      <div className="flex-1 overflow-y-auto px-4 py-4" style={{ background: C.bg }}>
        <p style={{ color: C.slate }} className="text-[12px] leading-snug mb-4">This edits the "Everything You Need to Know" page. Dates, hotel details, agenda and speakers fill in automatically from the rest of the app, so you only write the extra information.</p>

        <div style={{ borderColor: C.cloud }} className={card}>
          <p style={{ color: C.blue }} className="text-[10.5px] font-bold uppercase tracking-wide mb-2">Welcome note</p>
          <RichEditor value={form.welcome} onChange={(v) => set({ welcome: v })} rows={7} placeholder={"Leave empty to use the default welcome text."} />
        </div>

        <div style={{ borderColor: C.cloud }} className={card}>
          <div className="flex items-center justify-between mb-1">
            <p style={{ color: C.blue }} className="text-[10.5px] font-bold uppercase tracking-wide">Extra information sections</p>
            <button onClick={() => addSection()} style={{ color: C.blue }} className="text-[12px] font-semibold flex items-center gap-1"><Plus size={13} /> Add section</button>
          </div>
          <p style={{ color: C.slate }} className="text-[11.5px] mb-3">Shown after "When & where". Good for Wi-Fi details, dress code, transfers, emergency contacts.</p>
          {form.custom.length === 0 && <p style={{ color: C.slate }} className="text-[12.5px] mb-3">No extra sections yet. Start with one of these:</p>}
          {form.custom.length === 0 && <div className="flex flex-wrap gap-1.5 mb-1">{GUIDE_SUGGESTIONS.map((t) => <button key={t} onClick={() => addSection(t)} style={{ borderColor: C.cloud, color: C.blue }} className="border rounded-full px-3 py-1 text-[12px] font-semibold">+ {t}</button>)}</div>}
          {form.custom.map((c, i) => (
            <div key={c.id} style={{ borderColor: C.cloud }} className="border rounded-xl p-3 mb-3">
              <div className="flex items-center gap-2 mb-2">
                <input value={c.title || ""} onChange={(e) => setCustom(i, { title: e.target.value })} placeholder="Section title, e.g. Wi-Fi & connectivity" style={inputStyle} className={inputCls} />
                <button onClick={() => move(i, -1)} disabled={i === 0} title="Move up" className="p-1.5 disabled:opacity-30"><ChevronLeft size={16} color={C.slate} style={{ transform: "rotate(90deg)" }} /></button>
                <button onClick={() => move(i, 1)} disabled={i === form.custom.length - 1} title="Move down" className="p-1.5 disabled:opacity-30"><ChevronRight size={16} color={C.slate} style={{ transform: "rotate(90deg)" }} /></button>
                <button onClick={() => { if (window.confirm("Delete this section?")) set({ custom: form.custom.filter((_, j) => j !== i) }); }} title="Delete" className="p-1.5"><Trash2 size={16} color="#C0342C" /></button>
              </div>
              <RichEditor value={c.body || ""} onChange={(v) => setCustom(i, { body: v })} rows={5} placeholder="Details…" showPreview={false} />
              <div className="grid grid-cols-2 gap-2 mt-1">
                <input value={c.linkLabel || ""} onChange={(e) => setCustom(i, { linkLabel: e.target.value })} placeholder="Button label (optional)" style={inputStyle} className={inputCls} />
                <input value={c.linkUrl || ""} onChange={(e) => setCustom(i, { linkUrl: e.target.value })} placeholder="Button link (optional)" style={inputStyle} className={inputCls} />
              </div>
            </div>
          ))}
        </div>

        <div style={{ borderColor: C.cloud }} className={card}>
          <p style={{ color: C.blue }} className="text-[10.5px] font-bold uppercase tracking-wide mb-2">Sections to show</p>
          {toggles.map(([k, label]) => (
            <label key={k} style={{ color: C.navy }} className="flex items-center gap-2.5 text-[13px] py-1.5 cursor-pointer"><input type="checkbox" checked={form.show[k] !== false} onChange={(e) => set({ show: { ...form.show, [k]: e.target.checked } })} /> {label}</label>
          ))}
        </div>

        <div style={{ borderColor: C.cloud }} className={card}>
          <p style={{ color: C.blue }} className="text-[10.5px] font-bold uppercase tracking-wide mb-2">"How to use this app" tiles</p>
          {GUIDE_FEATURES.map((f) => {
            const o = form.howto[f.id] || {};
            return (
              <div key={f.id} style={{ borderColor: C.cloud }} className="border-t first:border-t-0 py-3">
                <div className="flex items-center gap-3 mb-1.5">
                  <p style={{ color: C.navy }} className="text-[13px] font-semibold flex-1">{f.title}</p>
                  {o.text && <button onClick={() => setHowto(f.id, { text: "" })} style={{ color: C.slate }} className="text-[11.5px] font-semibold">Reset text</button>}
                  <label style={{ color: C.slate }} className="text-[12px] flex items-center gap-1.5 cursor-pointer"><input type="checkbox" checked={!o.hidden} onChange={(e) => setHowto(f.id, { hidden: !e.target.checked })} /> Show</label>
                </div>
                <textarea value={o.text ?? f.text} onChange={(e) => setHowto(f.id, { text: e.target.value })} rows={2} style={inputStyle} className={inputCls + " resize-none text-[13px]"} />
              </div>
            );
          })}
        </div>
      </div>
      <div style={{ borderColor: C.cloud }} className="border-t bg-white px-4 py-3 flex items-center gap-3 flex-shrink-0">
        <button onClick={save} disabled={saving} style={{ background: C.blue }} className="text-white rounded-lg px-5 py-2.5 text-[13px] font-semibold disabled:opacity-60">{saving ? "Saving…" : "Save guide"}</button>
        {saved && <span style={{ color: C.green }} className="text-[12.5px] font-semibold">Saved – attendees see it now</span>}
        {error && <span style={{ color: "#C0342C" }} className="text-[12.5px]">{error}</span>}
      </div>
    </div>
  );
}

function GuideView({ setView, onOpenSpeaker }) {
  const { sessions, speakers, days, eventConfig } = useContent();
  const sortedDays = [...days].sort((x, y) => x.day - y.day);
  const first = sortedDays[0], last = sortedDays[sortedDays.length - 1];
  const cfg = eventConfig.guide || {};
  const show = (k) => cfg.show?.[k] !== false;
  const features = GUIDE_FEATURES.map((f) => ({ ...f, text: cfg.howto?.[f.id]?.text || f.text, hidden: !!cfg.howto?.[f.id]?.hidden })).filter((f) => !f.hidden);
  const custom = (cfg.custom || []).filter((c) => (c.title || "").trim() || (c.body || "").trim());
  const cardCls = "bg-white border rounded-2xl p-4";
  return (
    <div className="flex-1 flex flex-col min-h-0">
      <AppBar title="Everything You Need to Know" />
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-5" style={{ background: C.bg }}>
        <div style={{ borderColor: C.cloud }} className={cardCls}>
          <RichText text={cfg.welcome || eventConfig.guideWelcome || GUIDE_DEFAULT_WELCOME} style={{ color: C.navy }} className="text-[13.5px] leading-relaxed" />
        </div>

        {show("when") && (
        <div>
          <Eyebrow color={C.slate}>When & where</Eyebrow>
          <div style={{ borderColor: C.cloud }} className={cardCls + " mt-2.5 space-y-3"}>
            {first && <div className="flex items-start gap-3"><Clock size={16} color={C.blue} className="mt-0.5 flex-shrink-0" /><div><p style={{ color: C.navy }} className="text-[13.5px] font-semibold">{fmtDate(first.date)}{last && last !== first ? ` – ${fmtDate(last.date)}` : ""}</p><p style={{ color: C.slate }} className="text-[12px]">All times are Istanbul time</p></div></div>}
            <div className="flex items-start gap-3"><MapPin size={16} color={C.blue} className="mt-0.5 flex-shrink-0" /><div><p style={{ color: C.navy }} className="text-[13.5px] font-semibold">{eventConfig.hotelName || "Venue"}</p><p style={{ color: C.slate }} className="text-[12px]">{eventConfig.hotelAddress || ""}</p></div></div>
            <div className="flex flex-wrap gap-2">
              <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(eventConfig.mapQuery || eventConfig.hotelName || "")}`} target="_blank" rel="noopener noreferrer" style={{ background: C.blue }} className="text-white text-[12px] font-semibold rounded-lg px-3 py-1.5 flex items-center gap-1.5"><Navigation size={12} /> Open in Maps</a>
              {eventConfig.hotelWebsite && <LinkButton url={eventConfig.hotelWebsite} label="Hotel website" />}
              <button onClick={() => setView("venue")} style={{ borderColor: C.cloud, color: C.navy }} className="border rounded-lg px-3 py-1.5 text-[12px] font-semibold">Floor plans & venue</button>
            </div>
          </div>
        </div>
        )}

        {custom.map((c) => (
          <div key={c.id}>
            {c.title && <Eyebrow color={C.slate}>{c.title}</Eyebrow>}
            <div style={{ borderColor: C.cloud }} className={cardCls + " mt-2.5"}>
              {c.body && <RichText text={c.body} style={{ color: C.navy }} className="text-[13.5px] leading-relaxed" />}
              {c.linkUrl && <div className={c.body ? "mt-3" : ""}><LinkButton url={c.linkUrl} label={c.linkLabel || "Open link"} /></div>}
            </div>
          </div>
        ))}

        {show("agenda") && (
        <div>
          <Eyebrow color={C.slate}>Agenda at a glance</Eyebrow>
          <div className="mt-2.5 space-y-2.5">
            {sortedDays.map((d) => {
              const ds = sessions.filter((s) => s.day === d.day);
              const starts = ds.map((s) => s.start).filter(Boolean).sort();
              const ends = ds.map((s) => s.end).filter(Boolean).sort();
              return (
                <button key={d.day} onClick={() => setView("agenda")} style={{ borderColor: C.cloud }} className={cardCls + " w-full text-left flex items-center gap-3"}>
                  <div className="min-w-0 flex-1">
                    <p style={{ color: C.navy }} className="text-[13.5px] font-semibold">{d.label} – {fmtDate(d.date)}</p>
                    {d.sub && <p style={{ color: C.blue }} className="text-[11px] font-bold uppercase tracking-wide mt-0.5">{d.sub}</p>}
                    <p style={{ color: C.slate }} className="text-[12px] mt-1">{ds.length} sessions{starts.length ? ` · ${starts[0]}${ends.length ? `–${ends[ends.length - 1]}` : ""}` : ""}</p>
                  </div>
                  <ChevronRight size={15} color={C.slate} className="flex-shrink-0" />
                </button>
              );
            })}
          </div>
        </div>
        )}

        {show("speakers") && speakers.length > 0 && (
          <div>
            <Eyebrow color={C.slate}>Speakers</Eyebrow>
            <div style={{ borderColor: C.cloud }} className={cardCls + " mt-2.5 grid grid-cols-3 gap-x-2 gap-y-4"}>
              {speakers.map((sp) => (
                <button key={sp.id} onClick={() => onOpenSpeaker(sp)} className="flex flex-col items-center text-center min-w-0">
                  <Avatar photo={sp.photo} initials={sp.initials} color={sp.color} size={52} />
                  <p style={{ color: C.navy }} className="text-[11.5px] font-semibold mt-1.5 leading-tight">{sp.name}</p>
                  <p style={{ color: C.slate }} className="text-[10px] leading-tight mt-0.5 line-clamp-2">{sp.title}</p>
                </button>
              ))}
            </div>
          </div>
        )}

        {show("howto") && features.length > 0 && (
        <div>
          <Eyebrow color={C.slate}>How to use this app</Eyebrow>
          <div className="mt-2.5 space-y-2.5">
            {features.map((f) => {
              const Icon = f.icon;
              return (
                <button key={f.id} onClick={() => setView(f.id)} style={{ borderColor: C.cloud }} className={cardCls + " w-full text-left flex items-start gap-3"}>
                  <div style={{ background: C.blue + "15" }} className="rounded-full p-2 flex-shrink-0"><Icon size={16} color={C.blue} /></div>
                  <div className="min-w-0 flex-1"><p style={{ color: C.navy }} className="text-[13.5px] font-semibold">{f.title}</p><p style={{ color: C.slate }} className="text-[12px] leading-snug mt-0.5">{f.text}</p></div>
                  <ChevronRight size={15} color={C.slate} className="flex-shrink-0 mt-1" />
                </button>
              );
            })}
          </div>
        </div>
        )}

              </div>
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/*  ANNOUNCEMENTS                                                           */
/* ---------------------------------------------------------------------- */
/* ---------------------------------------------------------------------- */
/*  BUILDER SHARED PIECES — a slide-up form sheet, used by all 3 builders */
/* ---------------------------------------------------------------------- */
const DrawerCtx = createContext(false);
function BuilderSheet({ title, onClose, onDelete, deleteLabel, children }) {
  const drawer = useContext(DrawerCtx);
  return (
    <div className={"absolute inset-0 z-50 flex " + (drawer ? "flex-row justify-end" : "flex-col justify-end")}>
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />
      <div className={"relative bg-white flex flex-col overflow-hidden " + (drawer ? "h-full shadow-2xl" : "rounded-t-[24px]")} style={drawer ? { width: 560, maxWidth: "100%" } : { maxHeight: "92%" }}>
        <div style={{ borderColor: C.cloud }} className="flex items-center justify-between px-5 py-4 border-b flex-shrink-0">
          <h2 style={{ color: C.navy }} className="font-bold text-[16px]">{title}</h2>
          <button onClick={onClose}><X size={20} color={C.slate} /></button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {onDelete && (
          <div style={{ borderColor: C.cloud }} className="border-t px-5 py-3 flex-shrink-0">
            <button onClick={onDelete} className="w-full text-center py-2 text-[13px] font-semibold" style={{ color: "#C0342C" }}>
              {deleteLabel || "Delete"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
function Field({ label, children }) {
  return (
    <div className="mb-3.5">
      <label style={{ color: C.slate }} className="text-[11px] font-semibold uppercase tracking-wide mb-1 block">{label}</label>
      {children}
    </div>
  );
}
const inputCls = "w-full border rounded-xl px-3.5 py-2.5 text-[14px] outline-none";
const inputStyle = { borderColor: C.cloud };

/* ---------------------------------------------------------------------- */
/*  AGENDA BUILDER                                                          */
/* ---------------------------------------------------------------------- */
function SessionForm({ session, days, speakers, onClose, onSaved }) {
  const isNew = !session;
  const [form, setForm] = useState(() => session ? {
    id: session.id, day: session.day, date: session.date, start: session.start, end: session.end,
    track: session.track, title: session.title, room: session.room,
    speaker1: session.speakers[0] || "", speaker2: session.speakers[1] || "", speaker3: session.speakers[2] || "",
    desc: session.desc, groups: (session.assignedGroups || []).join(", "), image: session.image || "", link: session.link || "",
  } : {
    id: "", day: days[0]?.day || 1, date: days[0]?.date || "", start: "", end: "",
    track: TRACKS[1], title: "", room: "", speaker1: "", speaker2: "", speaker3: "", desc: "", groups: "", image: "", link: "",
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const save = async () => {
    if (!form.id.trim() || !form.title.trim()) { setError("Session ID and title are required."); return; }
    setSaving(true);
    try {
      const speakerIds = [form.speaker1, form.speaker2, form.speaker3].filter(Boolean);
      const assignedGroups = form.groups.split(",").map((g) => g.trim()).filter(Boolean);
      await api.upsertSession(form.id.trim(), {
        day: Number(form.day), date: form.date, start: form.start, end: form.end,
        track: form.track, title: form.title.trim(), room: form.room.trim(),
        speakers: speakerIds, desc: form.desc.trim(), assignedGroups, image: form.image || "", link: ensureUrl(form.link),
      });
      onSaved();
    } catch (e) {
      setError("Couldn't save — try again.");
    }
    setSaving(false);
  };

  const remove = async () => {
    setSaving(true);
    try { await api.deleteSession(session.id); onSaved(); } catch { setError("Couldn't delete — try again."); setSaving(false); }
  };

  return (
    <BuilderSheet title={isNew ? "Add Session" : "Edit Session"} onClose={onClose} onDelete={isNew ? null : remove} deleteLabel="Delete session">
      <Field label="Session ID (unique, e.g. d2s06)">
        <input value={form.id} onChange={(e) => set("id", e.target.value)} disabled={!isNew} style={inputStyle} className={inputCls + (!isNew ? " opacity-60" : "")} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Day">
          <select value={form.day} onChange={(e) => set("day", e.target.value)} style={inputStyle} className={inputCls}>
            {days.map((d) => <option key={d.day} value={d.day}>{d.label}</option>)}
          </select>
        </Field>
        <Field label="Date (YYYY-MM-DD)">
          <input value={form.date} onChange={(e) => set("date", e.target.value)} placeholder="2027-01-25" style={inputStyle} className={inputCls} />
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Start (HH:MM)">
          <input value={form.start} onChange={(e) => set("start", e.target.value)} placeholder="09:00" style={inputStyle} className={inputCls} />
        </Field>
        <Field label="End (HH:MM)">
          <input value={form.end} onChange={(e) => set("end", e.target.value)} placeholder="10:00" style={inputStyle} className={inputCls} />
        </Field>
      </div>
      <Field label="Track">
        <select value={form.track} onChange={(e) => set("track", e.target.value)} style={inputStyle} className={inputCls}>
          {TRACKS.filter((t) => t !== "All").map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
      </Field>
      <Field label="Title">
        <input value={form.title} onChange={(e) => set("title", e.target.value)} style={inputStyle} className={inputCls} />
      </Field>
      <Field label="Room">
        <input value={form.room} onChange={(e) => set("room", e.target.value)} style={inputStyle} className={inputCls} />
      </Field>
      <Field label="Speaker 1">
        <select value={form.speaker1} onChange={(e) => set("speaker1", e.target.value)} style={inputStyle} className={inputCls}>
          <option value="">—</option>
          {speakers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      </Field>
      <Field label="Speaker 2">
        <select value={form.speaker2} onChange={(e) => set("speaker2", e.target.value)} style={inputStyle} className={inputCls}>
          <option value="">—</option>
          {speakers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      </Field>
      <Field label="Speaker 3">
        <select value={form.speaker3} onChange={(e) => set("speaker3", e.target.value)} style={inputStyle} className={inputCls}>
          <option value="">—</option>
          {speakers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      </Field>
      <Field label="Description (what to expect)">
        <textarea value={form.desc} onChange={(e) => set("desc", e.target.value)} rows={4} style={inputStyle} className={inputCls + " resize-y"} />
      </Field>
      <Field label="Image (optional, e.g. for off-site events)"><ImageField value={form.image} onChange={(v) => set("image", v)} /></Field>
      <Field label="Website link (optional)"><input value={form.link} onChange={(e) => set("link", e.target.value)} placeholder="https://…" style={inputStyle} className={inputCls} /></Field>
      <Field label="Assigned groups (comma-separated, optional)">
        <input value={form.groups} onChange={(e) => set("groups", e.target.value)} placeholder="e.g. VIP, APAC" style={inputStyle} className={inputCls} />
      </Field>
      <p style={{ color: C.slate }} className="text-[11px] -mt-2 mb-3 leading-snug">Delegates tagged with any of these groups (set in More → Manage Groups) get this session pre-added to their My Agenda, and can't remove it themselves.</p>
      {error && <p style={{ color: "#C0342C" }} className="text-[12px] mb-2">{error}</p>}
      <button onClick={save} disabled={saving} style={{ background: C.blue }} className="w-full text-white rounded-xl py-3 font-semibold text-[14px] disabled:opacity-60 mt-1">
        {saving ? "Saving…" : "Save session"}
      </button>
    </BuilderSheet>
  );
}

function DayForm({ day, onClose, onSaved }) {
  const isNew = !day;
  const [form, setForm] = useState(day ? { day: day.day, date: day.date, label: day.label, sub: day.sub || "" } : { day: "", date: "", label: "", sub: "" });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const save = async () => {
    if (!form.day || !form.label.trim()) { setError("Day number and label are required."); return; }
    setSaving(true);
    try {
      await api.upsertDay(Number(form.day), { date: form.date, label: form.label.trim(), sub: form.sub.trim() });
      onSaved();
    } catch { setError("Couldn't save — try again."); }
    setSaving(false);
  };
  const remove = async () => {
    setSaving(true);
    try { await api.deleteDay(day.day); onSaved(); } catch { setError("Couldn't delete — try again."); setSaving(false); }
  };

  return (
    <BuilderSheet title={isNew ? "Add Day" : "Edit Day"} onClose={onClose} onDelete={isNew ? null : remove} deleteLabel="Delete day">
      <Field label="Day number">
        <input type="number" value={form.day} onChange={(e) => set("day", e.target.value)} disabled={!isNew} style={inputStyle} className={inputCls + (!isNew ? " opacity-60" : "")} />
      </Field>
      <Field label="Date (YYYY-MM-DD)">
        <input value={form.date} onChange={(e) => set("date", e.target.value)} placeholder="2027-01-25" style={inputStyle} className={inputCls} />
      </Field>
      <Field label="Label (shown on the day tab)">
        <input value={form.label} onChange={(e) => set("label", e.target.value)} placeholder="Mon, Jan 25" style={inputStyle} className={inputCls} />
      </Field>
      <Field label="Sub-label (optional, e.g. Arrivals)">
        <input value={form.sub} onChange={(e) => set("sub", e.target.value)} style={inputStyle} className={inputCls} />
      </Field>
      {error && <p style={{ color: "#C0342C" }} className="text-[12px] mb-2">{error}</p>}
      <button onClick={save} disabled={saving} style={{ background: C.blue }} className="w-full text-white rounded-xl py-3 font-semibold text-[14px] disabled:opacity-60 mt-1">
        {saving ? "Saving…" : "Save day"}
      </button>
    </BuilderSheet>
  );
}

function AgendaBuilderView({ user }) {
  const { sessions, speakers, days } = useContent();
  const [editingSession, setEditingSession] = useState(undefined); // undefined = closed, null = new, object = edit
  const [editingDay, setEditingDay] = useState(undefined);

  if (!user.isOrganizer) {
    return (
      <div className="flex-1 flex flex-col min-h-0">
        <AppBar title="Agenda Builder" />
        <div className="flex-1 flex items-center justify-center px-6"><p style={{ color: C.slate }} className="text-[13px] text-center">Organizer access only.</p></div>
      </div>
    );
  }

  const sorted = [...sessions].sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));

  return (
    <div className="flex-1 flex flex-col min-h-0 relative">
      <AppBar title="Agenda Builder" />
      <div className="flex-1 overflow-y-auto px-4 py-4" style={{ background: C.bg }}>
        <div className="flex items-center justify-between mb-2 px-1">
          <Eyebrow color={C.slate}>Days</Eyebrow>
          <button onClick={() => setEditingDay(null)} style={{ color: C.blue }} className="text-[12px] font-semibold flex items-center gap-1"><Plus size={13} /> Add day</button>
        </div>
        <div className="space-y-2 mb-5">
          {days.map((d) => (
            <button key={d.day} onClick={() => setEditingDay(d)} style={{ borderColor: C.cloud }} className="w-full bg-white border rounded-xl px-3.5 py-2.5 flex items-center justify-between text-left">
              <div className="min-w-0"><p style={{ color: C.navy }} className="text-[13px] font-semibold">{d.label} — {fmtDate(d.date)}</p>{d.sub && <p style={{ color: C.slate }} className="text-[11.5px]">{d.sub}</p>}</div>
              <Edit3 size={14} color={C.slate} className="flex-shrink-0" />
            </button>
          ))}
        </div>

        <div className="flex items-center justify-between mb-2 px-1">
          <Eyebrow color={C.slate}>Sessions ({sorted.length})</Eyebrow>
          <button onClick={() => setEditingSession(null)} style={{ color: C.blue }} className="text-[12px] font-semibold flex items-center gap-1"><Plus size={13} /> Add session</button>
        </div>
        <div className="space-y-2">
          {sorted.map((s) => (
            <button key={s.id} onClick={() => setEditingSession(s)} style={{ borderColor: C.cloud }} className="w-full bg-white border rounded-xl p-3.5 text-left">
              <div className="flex items-center gap-2 mb-1"><TrackTag track={s.track} /><span style={{ color: C.slate }} className="text-[11px]">{dayInfo(days, s.day).label} · {s.start}</span></div>
              <p style={{ color: C.navy }} className="text-[13px] font-semibold truncate">{s.title}</p>
              {(s.assignedGroups || []).length > 0 && (
                <div className="flex items-center gap-1 mt-1.5 flex-wrap">
                  <Tag size={11} color={C.amber} />
                  {s.assignedGroups.map((g) => <span key={g} style={{ background: C.amber + "15", color: C.amber }} className="rounded px-1.5 py-0.5 text-[10px] font-semibold">{g}</span>)}
                </div>
              )}
            </button>
          ))}
        </div>
      </div>
      {editingSession !== undefined && (
        <SessionForm session={editingSession} days={days} speakers={speakers} onClose={() => setEditingSession(undefined)} onSaved={() => setEditingSession(undefined)} />
      )}
      {editingDay !== undefined && (
        <DayForm day={editingDay} onClose={() => setEditingDay(undefined)} onSaved={() => setEditingDay(undefined)} />
      )}
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/*  POLL BUILDER (organizers)                                               */
/* ---------------------------------------------------------------------- */
function PollForm({ poll, sessions, days, user, onClose }) {
  const isNew = !poll;
  const [form, setForm] = useState(poll ? {
    sessionId: poll.sessionId, kind: poll.kind, question: poll.question,
    options: (poll.options || []).map((o) => o.label), maxWords: poll.maxWords || 3, resultsMode: poll.resultsMode || "afterClose",
  } : { sessionId: EVENT_SESSION_ID, kind: "choice", question: "", options: ["", ""], maxWords: 3, resultsMode: "afterClose" });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const sorted = [...sessions].filter((s) => s.track !== "Social").sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));

  const save = async () => {
    const opts = form.options.map((o) => o.trim()).filter(Boolean);
    if (!form.question.trim()) return setError("Please enter the question.");
    if (form.kind === "choice" && opts.length < 2) return setError("Add at least two answer options.");
    setSaving(true); setError("");
    try {
      const data = { sessionId: form.sessionId, kind: form.kind, question: form.question.trim(), resultsMode: form.resultsMode };
      if (form.kind === "choice") data.options = opts.map((label, i) => ({ id: `o${i + 1}`, label }));
      if (form.kind === "wordcloud") data.maxWords = Number(form.maxWords) || 3;
      if (poll) data.id = poll.id;
      await api.savePoll(data, user.email);
      onClose();
    } catch { setError("Couldn't save — check your connection and try again."); setSaving(false); }
  };

  return (
    <BuilderSheet title={isNew ? "New poll" : "Edit poll"} onClose={onClose}>
      <Field label="Session">
        <select value={form.sessionId} onChange={(e) => set("sessionId", e.target.value)} style={inputStyle} className={inputCls}>
          <option value={EVENT_SESSION_ID}>Whole event</option>
          {sorted.map((s) => <option key={s.id} value={s.id}>{dayInfo(days, s.day).label} · {s.start} — {s.title}</option>)}
        </select>
      </Field>
      <Field label="Answer type">
        <div className="grid grid-cols-2 gap-2">
          {POLL_KINDS.map(([k, label]) => {
            const I = POLL_KIND_ICON[k];
            return (
              <button key={k} onClick={() => set("kind", k)} style={{ borderColor: form.kind === k ? C.blue : C.cloud, background: form.kind === k ? C.blue + "12" : C.white, color: form.kind === k ? C.blue : C.navy }} className="border rounded-xl px-2.5 py-2.5 text-[12px] font-semibold flex items-center gap-2 text-left"><I size={15} />{label}</button>
            );
          })}
        </div>
      </Field>
      <Field label="Question">
        <textarea value={form.question} onChange={(e) => set("question", e.target.value)} rows={2} style={inputStyle} className={inputCls} placeholder={form.kind === "wordcloud" ? "e.g. One word that describes our 2026?" : form.kind === "choice" ? "e.g. Which topic should we dive into next?" : "e.g. How useful was this session?"} />
      </Field>
      {form.kind === "choice" && (
        <Field label="Answer options">
          <div className="space-y-2">
            {form.options.map((o, i) => (
              <div key={i} className="flex gap-2">
                <input value={o} onChange={(e) => set("options", form.options.map((x, j) => (j === i ? e.target.value : x)))} placeholder={`Option ${i + 1}`} style={inputStyle} className={inputCls} />
                {form.options.length > 2 && <button onClick={() => set("options", form.options.filter((_, j) => j !== i))} className="px-1"><X size={16} color={C.slate} /></button>}
              </div>
            ))}
            {form.options.length < 8 && <button onClick={() => set("options", [...form.options, ""])} style={{ color: C.blue }} className="text-[12px] font-semibold flex items-center gap-1"><Plus size={13} /> Add option</button>}
          </div>
          {!isNew && <p style={{ color: C.slate }} className="text-[11px] mt-2">Tip: change options only before the poll opens — existing answers are matched by position.</p>}
        </Field>
      )}
      {form.kind === "wordcloud" && (
        <Field label="Words per person">
          <select value={form.maxWords} onChange={(e) => set("maxWords", e.target.value)} style={inputStyle} className={inputCls}>{[1, 2, 3, 5].map((n) => <option key={n} value={n}>{n}</option>)}</select>
        </Field>
      )}
      <Field label="Results for attendees">
        <select value={form.resultsMode} onChange={(e) => set("resultsMode", e.target.value)} style={inputStyle} className={inputCls}>{RESULT_MODES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <p style={{ color: C.slate }} className="text-[11px] mt-1.5">You always see live results here. This controls what attendees see.</p>
      </Field>
      {error && <p style={{ color: "#C0342C" }} className="text-[12.5px] mb-3">{error}</p>}
      <button onClick={save} disabled={saving} style={{ background: C.blue }} className="w-full text-white rounded-xl py-3 font-semibold text-[14px] disabled:opacity-50 mb-2">{saving ? "Saving…" : isNew ? "Create poll (draft)" : "Save changes"}</button>
    </BuilderSheet>
  );
}

// One poll in the organizer list. While open (or when the organizer expands it)
// it listens to all responses, shows live results, and — for live/after-close
// polls — publishes a compact summary onto the poll so attendees stay cheap to serve.
function OrganizerPollRow({ poll, sessions, days, onEdit }) {
  const [responses, setResponses] = useState([]);
  const [expanded, setExpanded] = useState(poll.status === "open");
  const [busy, setBusy] = useState(false);
  const lastPublished = useRef("");
  const listening = poll.status === "open" || expanded;

  useEffect(() => { if (poll.status === "open") setExpanded(true); }, [poll.status]);
  useEffect(() => {
    if (!listening) return;
    return api.subscribePollResponses(poll.id, setResponses);
  }, [poll.id, listening]);

  const results = useMemo(() => aggregatePoll(poll, responses), [poll, responses]);

  // publish live results (throttled) while open and mode is "live"
  useEffect(() => {
    if (poll.status !== "open" || poll.resultsMode !== "live") return;
    const sig = JSON.stringify(results);
    if (sig === lastPublished.current) return;
    const t = setTimeout(() => { lastPublished.current = sig; api.publishPollResults(poll.id, results).catch(() => {}); }, 2500);
    return () => clearTimeout(t);
  }, [results, poll.status, poll.resultsMode, poll.id]);

  const act = async (fn) => { setBusy(true); try { await fn(); } catch { alert("That didn't go through — check your connection."); } setBusy(false); };
  const open = () => act(() => api.setPollStatus(poll.id, "open"));
  const close = () => act(() => api.setPollStatus(poll.id, "closed", poll.resultsMode === "hidden" ? undefined : results));
  const remove = () => { if (window.confirm("Delete this poll and all its responses?")) act(() => api.deletePoll(poll.id)); };
  const Icon = POLL_KIND_ICON[poll.kind] || BarChart3;
  const statusColor = poll.status === "open" ? C.green : poll.status === "closed" ? C.slate : C.amber;

  return (
    <div style={{ borderColor: poll.status === "open" ? C.green : C.cloud }} className="bg-white border rounded-2xl p-3.5">
      <div className="flex items-center gap-2 mb-1.5">
        <Icon size={14} color={C.blue} />
        <span style={{ color: C.slate }} className="text-[10.5px] font-bold uppercase tracking-wide">{POLL_KINDS.find((k) => k[0] === poll.kind)?.[1]}</span>
        <span style={{ background: statusColor + "18", color: statusColor }} className="ml-auto text-[10px] font-bold rounded-full px-2 py-0.5 uppercase">{poll.status}</span>
      </div>
      <p style={{ color: C.navy }} className="text-[13.5px] font-semibold">{poll.question}</p>
      <div className="flex gap-2 mt-3">
        {poll.status !== "open" && <button disabled={busy} onClick={open} style={{ background: C.green }} className="text-white rounded-lg px-3 py-1.5 text-[12px] font-semibold disabled:opacity-50">{poll.status === "closed" ? "Reopen" : "Open poll"}</button>}
        {poll.status === "open" && <button disabled={busy} onClick={close} style={{ background: C.navy }} className="text-white rounded-lg px-3 py-1.5 text-[12px] font-semibold disabled:opacity-50">Close poll</button>}
        <button onClick={() => setExpanded((v) => !v)} style={{ borderColor: C.cloud, color: C.blue }} className="border rounded-lg px-3 py-1.5 text-[12px] font-semibold">{expanded ? "Hide results" : "View results"}</button>
        {poll.status !== "open" && <button onClick={onEdit} className="ml-auto p-1.5"><Edit3 size={15} color={C.slate} /></button>}
        {poll.status !== "open" && <button onClick={remove} className="p-1.5"><Trash2 size={15} color="#C0342C" /></button>}
      </div>
      {expanded && <div style={{ borderColor: C.cloud }} className="border-t mt-3 pt-3"><PollResults poll={poll} results={results} /></div>}
    </div>
  );
}

function PollBuilderView({ user }) {
  const { sessions, days } = useContent();
  const [polls, setPolls] = useState(null);
  const [editing, setEditing] = useState(undefined); // undefined closed, null new, object edit

  useEffect(() => (user.isOrganizer ? api.subscribeAllPolls(setPolls) : undefined), [user.isOrganizer]);

  if (!user.isOrganizer) {
    return (
      <div className="flex-1 flex flex-col min-h-0"><AppBar title="Poll Builder" />
        <div className="flex-1 flex items-center justify-center px-6"><p style={{ color: C.slate }} className="text-[13px] text-center">Organizer access only.</p></div>
      </div>
    );
  }

  const groups = {};
  (polls || []).forEach((p) => { (groups[p.sessionId] = groups[p.sessionId] || []).push(p); });
  const order = Object.keys(groups).sort((a, b) => (a === EVENT_SESSION_ID ? -1 : b === EVENT_SESSION_ID ? 1 : sessionLabelFor(sessions, days, a).localeCompare(sessionLabelFor(sessions, days, b))));

  return (
    <div className="flex-1 flex flex-col min-h-0 relative">
      <AppBar title="Poll Builder" />
      <div className="flex-1 overflow-y-auto px-4 py-4" style={{ background: C.bg }}>
        <button onClick={() => setEditing(null)} style={{ background: C.blue }} className="w-full text-white rounded-xl py-3 font-semibold text-[14px] flex items-center justify-center gap-2 mb-4"><Plus size={16} /> New poll</button>
        {polls === null && <p style={{ color: C.slate }} className="text-[13px] text-center py-6">Loading…</p>}
        {polls && polls.length === 0 && <p style={{ color: C.slate }} className="text-[13px] text-center py-8">No polls yet. Create one, then tap “Open poll” when you're ready for attendees to answer.</p>}
        {order.map((sid) => (
          <div key={sid} className="mb-5">
            <p style={{ color: C.slate }} className="text-[11px] font-bold uppercase tracking-wide mb-2 px-1">{sessionLabelFor(sessions, days, sid)}</p>
            <div className="space-y-2.5">
              {groups[sid].sort((a, b) => (a.createdAtMs || 0) - (b.createdAtMs || 0)).map((p) => <OrganizerPollRow key={p.id} poll={p} sessions={sessions} days={days} onEdit={() => setEditing(p)} />)}
            </div>
          </div>
        ))}
      </div>
      {editing !== undefined && <PollForm poll={editing} sessions={sessions} days={days} user={user} onClose={() => setEditing(undefined)} />}
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/*  SPEAKER BUILDER                                                         */
/* ---------------------------------------------------------------------- */
/* Drag-to-position + zoom cropper for head shots. Output: 400px square JPEG data URL. */
function PhotoCropper({ src, onCancel, onDone }) {
  const BOX = 280;
  const [img, setImg] = useState(null);
  const [zoom, setZoom] = useState(1);
  const [ctr, setCtr] = useState(null); // crop centre in image pixels
  const drag = useRef(null);

  useEffect(() => {
    const im = new Image();
    im.onload = () => { setImg(im); setCtr({ x: im.width / 2, y: im.height / 3 + im.height / 6 }); };
    im.src = src;
  }, [src]);

  if (!img || !ctr) return null;
  const base = BOX / Math.min(img.width, img.height);
  const scale = base * zoom;
  const half = BOX / 2 / scale;
  const clamp = (c, zm) => {
    const h = BOX / 2 / (base * zm);
    return { x: Math.min(Math.max(c.x, h), img.width - h), y: Math.min(Math.max(c.y, h), img.height - h) };
  };
  const c = clamp(ctr, zoom);

  const down = (e) => { e.currentTarget.setPointerCapture(e.pointerId); drag.current = { x: e.clientX, y: e.clientY, c }; };
  const move = (e) => {
    if (!drag.current) return;
    const d = drag.current;
    setCtr(clamp({ x: d.c.x - (e.clientX - d.x) / scale, y: d.c.y - (e.clientY - d.y) / scale }, zoom));
  };
  const up = () => { drag.current = null; };
  const changeZoom = (z) => { setZoom(z); setCtr(clamp(c, z)); };

  const confirm = () => {
    const cv = document.createElement("canvas");
    cv.width = 400; cv.height = 400;
    cv.getContext("2d").drawImage(img, c.x - half, c.y - half, half * 2, half * 2, 0, 0, 400, 400);
    onDone(cv.toDataURL("image/jpeg", 0.85));
  };

  return (
    <div className="absolute inset-0 z-[70] flex items-center justify-center" style={{ background: "rgba(10,29,55,0.92)" }}>
      <div className="px-5 w-full flex flex-col items-center">
        <p style={{ color: C.white }} className="font-bold text-[15px] mb-1">Position head shot</p>
        <p style={{ color: "#B8C4D6" }} className="text-[12px] mb-4 text-center">Drag the photo to move it. Use the slider to zoom.</p>
        <div onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onWheel={(e) => changeZoom(Math.min(4, Math.max(1, zoom - e.deltaY * 0.002)))}
          style={{ width: BOX, height: BOX, touchAction: "none", cursor: "grab", background: "#000", position: "relative", overflow: "hidden", borderRadius: 12 }}>
          <img src={src} alt="" draggable={false} style={{ position: "absolute", maxWidth: "none", width: img.width * scale, height: img.height * scale, left: BOX / 2 - c.x * scale, top: BOX / 2 - c.y * scale, userSelect: "none", pointerEvents: "none" }} />
          <div style={{ position: "absolute", inset: 0, borderRadius: "50%", boxShadow: "0 0 0 999px rgba(0,0,0,0.55)", border: "2px solid rgba(255,255,255,0.9)", pointerEvents: "none" }} />
        </div>
        <input type="range" min="1" max="4" step="0.01" value={zoom} onChange={(e) => changeZoom(Number(e.target.value))} style={{ width: BOX }} className="mt-5" />
        <div className="flex gap-3 mt-5" style={{ width: BOX }}>
          <button onClick={onCancel} style={{ borderColor: "#5B6B85", color: C.white }} className="flex-1 border rounded-xl py-2.5 text-[13px] font-semibold">Cancel</button>
          <button onClick={confirm} style={{ background: C.blue }} className="flex-1 text-white rounded-xl py-2.5 text-[13px] font-semibold">Use photo</button>
        </div>
      </div>
    </div>
  );
}

function SpeakerForm({ speaker, onClose, onSaved }) {
  const isNew = !speaker;
  const [form, setForm] = useState(speaker ? {
    id: speaker.id, name: speaker.name, title: speaker.title, company: speaker.company, color: speaker.color, bio: speaker.bio || "", photo: speaker.photo || "", linkedin: speaker.linkedin || "",
  } : { id: "", name: "", title: "", company: "RIB", color: "#0064B1", bio: "", photo: "", linkedin: "" });
  const fileRef = useRef(null);
  const [cropSrc, setCropSrc] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const save = async () => {
    if (!form.id.trim() || !form.name.trim()) { setError("Speaker ID and name are required."); return; }
    setSaving(true);
    try {
      const initials = form.name.trim().split(" ").map((p) => p[0]).slice(0, 2).join("").toUpperCase();
      await api.upsertSpeaker(form.id.trim(), {
        name: form.name.trim(), title: form.title.trim(), company: form.company.trim(), color: form.color, initials, bio: form.bio.trim(), photo: form.photo || "", linkedin: ensureUrl(form.linkedin),
      });
      onSaved();
    } catch { setError("Couldn't save — try again."); }
    setSaving(false);
  };
  // Reading the chosen file opens the cropper; the cropper returns the final 400px square.
  const pickPhoto = (file) => {
    if (!file) return;
    setError("");
    const reader = new FileReader();
    reader.onload = () => setCropSrc(reader.result);
    reader.onerror = () => setError("That file couldn't be read as an image.");
    reader.readAsDataURL(file);
  };
  const remove = async () => {
    setSaving(true);
    try { await api.deleteSpeaker(speaker.id); onSaved(); } catch { setError("Couldn't delete — try again."); setSaving(false); }
  };

  return (
    <>
    <BuilderSheet title={isNew ? "Add Speaker" : "Edit Speaker"} onClose={onClose} onDelete={isNew ? null : remove} deleteLabel="Delete speaker">
      <Field label="Speaker ID (unique, e.g. jsmith)">
        <input value={form.id} onChange={(e) => set("id", e.target.value)} disabled={!isNew} style={inputStyle} className={inputCls + (!isNew ? " opacity-60" : "")} />
      </Field>
      <Field label="Full name"><input value={form.name} onChange={(e) => set("name", e.target.value)} style={inputStyle} className={inputCls} /></Field>
      <Field label="Title"><input value={form.title} onChange={(e) => set("title", e.target.value)} style={inputStyle} className={inputCls} /></Field>
      <Field label="Company"><input value={form.company} onChange={(e) => set("company", e.target.value)} style={inputStyle} className={inputCls} /></Field>
      <Field label="LinkedIn profile link (optional)"><input value={form.linkedin} onChange={(e) => set("linkedin", e.target.value)} placeholder="linkedin.com/in/name" style={inputStyle} className={inputCls} /></Field>
      <Field label="Head shot">
        <div className="flex items-center gap-3">
          <Avatar photo={form.photo} initials={(form.name || "?").trim().split(" ").map((p) => p[0]).slice(0, 2).join("").toUpperCase()} color={form.color} size={64} />
          <div className="flex flex-col gap-1.5">
            <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => { pickPhoto(e.target.files?.[0]); e.target.value = ""; }} />
            <button type="button" onClick={() => fileRef.current && fileRef.current.click()} style={{ borderColor: C.cloud, color: C.blue }} className="border rounded-lg px-3 py-1.5 text-[12px] font-semibold">{form.photo ? "Replace photo" : "Upload photo"}</button>
            {form.photo && <button type="button" onClick={() => set("photo", "")} style={{ color: "#C0342C" }} className="text-[12px] font-semibold text-left">Remove photo</button>}
          </div>
        </div>
        <p style={{ color: C.slate }} className="text-[11px] mt-1.5">After choosing a photo you can drag and zoom it into position before it's saved.</p>
      </Field>
      <Field label="Avatar color (used when there's no photo)">
        <div className="flex items-center gap-2">
          <input type="color" value={form.color} onChange={(e) => set("color", e.target.value)} style={{ width: 44, height: 40, borderColor: C.cloud }} className="border rounded-lg" />
          <input value={form.color} onChange={(e) => set("color", e.target.value)} style={inputStyle} className={inputCls} />
        </div>
      </Field>
      <Field label="Bio"><RichEditor value={form.bio} onChange={(v) => set("bio", v)} rows={6} placeholder="Select text, then tap B, I or a color. Leave a blank line between paragraphs." /></Field>
      {error && <p style={{ color: "#C0342C" }} className="text-[12px] mb-2">{error}</p>}
      <button onClick={save} disabled={saving} style={{ background: C.blue }} className="w-full text-white rounded-xl py-3 font-semibold text-[14px] disabled:opacity-60 mt-1">
        {saving ? "Saving…" : "Save speaker"}
      </button>
    </BuilderSheet>
    {cropSrc && <PhotoCropper src={cropSrc} onCancel={() => setCropSrc(null)} onDone={(url) => { set("photo", url); setCropSrc(null); }} />}
    </>
  );
}

function SpeakerBuilderView({ user }) {
  const { speakers } = useContent();
  const [editing, setEditing] = useState(undefined);

  if (!user.isOrganizer) {
    return (
      <div className="flex-1 flex flex-col min-h-0">
        <AppBar title="Speaker Builder" />
        <div className="flex-1 flex items-center justify-center px-6"><p style={{ color: C.slate }} className="text-[13px] text-center">Organizer access only.</p></div>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col min-h-0 relative">
      <AppBar title="Speaker Builder" right={<button onClick={() => setEditing(null)} style={{ color: C.blue }} className="text-[12px] font-semibold flex items-center gap-1"><Plus size={13} /> Add</button>} />
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-2.5" style={{ background: C.bg }}>
        {speakers.map((sp) => (
          <button key={sp.id} onClick={() => setEditing(sp)} style={{ borderColor: C.cloud }} className="w-full bg-white border rounded-2xl p-3.5 flex items-center gap-3 text-left">
            <Avatar photo={sp.photo} initials={sp.initials} color={sp.color} size={44} />
            <div className="min-w-0 flex-1"><p style={{ color: C.navy }} className="font-semibold text-[14px]">{sp.name}</p><p style={{ color: C.slate }} className="text-[12px] truncate">{sp.title}{sp.title && sp.company ? ", " : ""}{sp.company}</p></div>
            <Edit3 size={14} color={C.slate} className="flex-shrink-0" />
          </button>
        ))}
      </div>
      {editing !== undefined && <SpeakerForm speaker={editing} onClose={() => setEditing(undefined)} onSaved={() => setEditing(undefined)} />}
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/*  VENUE BUILDER                                                           */
/* ---------------------------------------------------------------------- */
function VenueSpotForm({ spot, onClose, onSaved }) {
  const isNew = !spot;
  const [form, setForm] = useState(spot ? { id: spot.id, iconKey: spot.iconKey, title: spot.title, sub: spot.sub, detail: spot.detail, image: spot.image || "", link: spot.link || "" } : { id: "", iconKey: "map", title: "", sub: "", detail: "", image: "", link: "" });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const save = async () => {
    if (!form.title.trim()) { setError("Title is required."); return; }
    setSaving(true);
    try {
      await api.upsertVenueSpot(form.id || null, { iconKey: form.iconKey, title: form.title.trim(), sub: form.sub.trim(), detail: form.detail.trim(), image: form.image || "", link: ensureUrl(form.link) });
      onSaved();
    } catch { setError("Couldn't save — try again."); }
    setSaving(false);
  };
  const remove = async () => {
    setSaving(true);
    try { await api.deleteVenueSpot(spot.id); onSaved(); } catch { setError("Couldn't delete — try again."); setSaving(false); }
  };

  return (
    <BuilderSheet title={isNew ? "Add Location" : "Edit Location"} onClose={onClose} onDelete={isNew ? null : remove} deleteLabel="Delete location">
      <Field label="Icon">
        <select value={form.iconKey} onChange={(e) => set("iconKey", e.target.value)} style={inputStyle} className={inputCls}>
          {VENUE_ICON_KEYS.map((k) => <option key={k} value={k}>{k}</option>)}
        </select>
      </Field>
      <Field label="Title"><input value={form.title} onChange={(e) => set("title", e.target.value)} style={inputStyle} className={inputCls} /></Field>
      <Field label="Subtitle (shown in blue)"><input value={form.sub} onChange={(e) => set("sub", e.target.value)} style={inputStyle} className={inputCls} /></Field>
      <Field label="Detail"><textarea value={form.detail} onChange={(e) => set("detail", e.target.value)} rows={3} style={inputStyle} className={inputCls + " resize-none"} /></Field>
      <Field label="Image (optional)"><ImageField value={form.image} onChange={(v) => set("image", v)} /></Field>
      <Field label="Website link (optional)"><input value={form.link} onChange={(e) => set("link", e.target.value)} placeholder="https://…" style={inputStyle} className={inputCls} /></Field>
      {error && <p style={{ color: "#C0342C" }} className="text-[12px] mb-2">{error}</p>}
      <button onClick={save} disabled={saving} style={{ background: C.blue }} className="w-full text-white rounded-xl py-3 font-semibold text-[14px] disabled:opacity-60 mt-1">
        {saving ? "Saving…" : "Save location"}
      </button>
    </BuilderSheet>
  );
}

function VenueBuilderView({ user, wide }) {
  const { venueSpots, eventConfig } = useContent();
  const [editing, setEditing] = useState(undefined);
  const [hotel, setHotel] = useState({ hotelName: eventConfig.hotelName || "", hotelAddress: eventConfig.hotelAddress || "", mapQuery: eventConfig.mapQuery || "", hotelWebsite: eventConfig.hotelWebsite || "", guideWelcome: eventConfig.guideWelcome || "" });
  const [savingHotel, setSavingHotel] = useState(false);
  const [plans, setPlans] = useState(eventConfig.floorplans || []);
  const [savingPlans, setSavingPlans] = useState(false);
  const [plansSaved, setPlansSaved] = useState(false);
  const plansKey = JSON.stringify(eventConfig.floorplans || []);

  useEffect(() => {
    setHotel({ hotelName: eventConfig.hotelName || "", hotelAddress: eventConfig.hotelAddress || "", mapQuery: eventConfig.mapQuery || "", hotelWebsite: eventConfig.hotelWebsite || "", guideWelcome: eventConfig.guideWelcome || "" });
  }, [eventConfig.hotelName, eventConfig.hotelAddress, eventConfig.mapQuery, eventConfig.hotelWebsite, eventConfig.guideWelcome]);

  useEffect(() => { setPlans(JSON.parse(plansKey)); }, [plansKey]);

  if (!user.isOrganizer) {
    return (
      <div className="flex-1 flex flex-col min-h-0">
        <AppBar title="Venue Builder" />
        <div className="flex-1 flex items-center justify-center px-6"><p style={{ color: C.slate }} className="text-[13px] text-center">Organizer access only.</p></div>
      </div>
    );
  }

  const saveHotel = async () => {
    setSavingHotel(true);
    try { await api.updateEventConfig({ ...hotel, hotelWebsite: ensureUrl(hotel.hotelWebsite) }); } catch {}
    setSavingHotel(false);
  };

  const updatePlan = (i, k, v) => setPlans((ps) => ps.map((p, j) => (j === i ? { ...p, [k]: v } : p)));
  const savePlans = async () => {
    setSavingPlans(true); setPlansSaved(false);
    try {
      await api.updateEventConfig({ floorplans: plans.filter((p) => (p.url || "").trim()).map((p) => ({ label: (p.label || "").trim(), url: p.url.trim() })) });
      setPlansSaved(true);
    } catch {}
    setSavingPlans(false);
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 relative">
      {!wide && <AppBar title="Venue Builder" />}
      <div className={"flex-1 overflow-y-auto " + (wide ? "px-8 py-6" : "px-4 py-4")} style={{ background: C.bg }}>
        <div className={wide ? "grid grid-cols-2 gap-6 items-start" : ""}>
        <div>
        <div style={{ borderColor: C.blue }} className="bg-white border-2 rounded-2xl p-3.5 mb-5">
          <p style={{ color: C.blue }} className="text-[10.5px] font-bold uppercase tracking-wide mb-2">Main venue</p>
          <Field label="Hotel name"><input value={hotel.hotelName} onChange={(e) => setHotel({ ...hotel, hotelName: e.target.value })} style={inputStyle} className={inputCls} /></Field>
          <Field label="Address"><input value={hotel.hotelAddress} onChange={(e) => setHotel({ ...hotel, hotelAddress: e.target.value })} style={inputStyle} className={inputCls} /></Field>
          <Field label="Map search query"><input value={hotel.mapQuery} onChange={(e) => setHotel({ ...hotel, mapQuery: e.target.value })} style={inputStyle} className={inputCls} /></Field>
          <Field label="Hotel website (optional)"><input value={hotel.hotelWebsite} onChange={(e) => setHotel({ ...hotel, hotelWebsite: e.target.value })} placeholder="https://…" style={inputStyle} className={inputCls} /></Field>
          <p style={{ color: C.slate }} className="text-[11.5px] leading-snug mb-3">The welcome note and extra information for "Everything You Need to Know" are edited in the Guide Builder.</p>
          <button onClick={saveHotel} disabled={savingHotel} style={{ background: C.blue }} className="text-white text-[12.5px] font-semibold rounded-lg px-3.5 py-2">{savingHotel ? "Saving…" : "Save venue info"}</button>
        </div>

        <div style={{ borderColor: C.cloud }} className="bg-white border rounded-2xl p-3.5 mb-5">
          <div className="flex items-center justify-between mb-2">
            <p style={{ color: C.slate }} className="text-[10.5px] font-bold uppercase tracking-wide flex items-center gap-1.5"><Layers size={12} /> Floor plans</p>
            <button onClick={() => { setPlans([...plans, { label: "", url: "" }]); setPlansSaved(false); }} style={{ color: C.blue }} className="text-[12px] font-semibold flex items-center gap-1"><Plus size={13} /> Add</button>
          </div>
          <p style={{ color: C.slate }} className="text-[11px] leading-snug mb-3">Paste an image link, or a file path like <span className="font-semibold">/floorplans/level1.png</span> for an image in your project's public folder. Add one per level.</p>
          {plans.length === 0 && <p style={{ color: C.slate }} className="text-[12px] mb-2">No floor plans yet.</p>}
          {plans.map((p, i) => (
            <div key={i} style={{ borderColor: C.cloud }} className="border rounded-xl p-2.5 mb-2.5">
              <div className="flex items-center gap-2 mb-2">
                <input value={p.label || ""} onChange={(e) => updatePlan(i, "label", e.target.value)} placeholder="Label, e.g. Congress Level" style={inputStyle} className={inputCls} />
                <button onClick={() => { setPlans(plans.filter((_, j) => j !== i)); setPlansSaved(false); }} className="flex-shrink-0"><Trash2 size={16} color="#C0342C" /></button>
              </div>
              <input value={p.url || ""} onChange={(e) => updatePlan(i, "url", e.target.value)} placeholder="/floorplans/level1.png or https://…" style={inputStyle} className={inputCls} />
            </div>
          ))}
          <button onClick={savePlans} disabled={savingPlans} style={{ background: C.blue }} className="text-white text-[12.5px] font-semibold rounded-lg px-3.5 py-2 disabled:opacity-60">{savingPlans ? "Saving…" : "Save floor plans"}</button>
          {plansSaved && <span style={{ color: C.green }} className="text-[12px] font-semibold ml-3">Saved</span>}
        </div>

        </div>
        <div>
        <div className="flex items-center justify-between mb-2 px-1">
          <Eyebrow color={C.slate}>Location cards</Eyebrow>
          <button onClick={() => setEditing(null)} style={{ color: C.blue }} className="text-[12px] font-semibold flex items-center gap-1"><Plus size={13} /> Add</button>
        </div>
        <div className="space-y-2">
          {venueSpots.map((s) => {
            const Icon = VENUE_ICONS[s.iconKey] || MapPin;
            return (
              <button key={s.id} onClick={() => setEditing(s)} style={{ borderColor: C.cloud }} className="w-full bg-white border rounded-xl p-3.5 flex items-center gap-3 text-left">
                <div style={{ background: C.blue + "15" }} className="rounded-full p-2 flex-shrink-0"><Icon size={15} color={C.blue} /></div>
                <div className="min-w-0 flex-1"><p style={{ color: C.navy }} className="text-[13px] font-semibold truncate">{s.title}</p><p style={{ color: C.slate }} className="text-[11.5px] truncate">{s.sub}</p></div>
                <Edit3 size={14} color={C.slate} className="flex-shrink-0" />
              </button>
            );
          })}
        </div>
        </div>
        </div>
      </div>
      {editing !== undefined && <VenueSpotForm spot={editing} onClose={() => setEditing(undefined)} onSaved={() => setEditing(undefined)} />}
    </div>
  );
}


/* ---------------------------------------------------------------------- */
/*  RICH TEXT — **bold**, *italic*, [blue]colored[/blue] in announcements  */
/* ---------------------------------------------------------------------- */
const RICH_COLORS = { blue: "#0064B1", green: "#0A8F5B", amber: "#C2790C", red: "#C0342C", purple: "#7C3AED" };
const RICH_RE = /\[(b|i|blue|green|amber|red|purple)\]([\s\S]+?)\[\/\1\]/;
function parseRich(text, keyPrefix = "r") {
  const out = [];
  let rest = text, i = 0;
  while (rest) {
    const m = RICH_RE.exec(rest);
    if (!m) { out.push(rest); break; }
    if (m.index > 0) out.push(rest.slice(0, m.index));
    const key = `${keyPrefix}${i++}`;
    const inner = parseRich(m[2], key + "n");
    if (m[1] === "b") out.push(<strong key={key} style={{ fontWeight: 700 }}>{inner}</strong>);
    else if (m[1] === "i") out.push(<em key={key}>{inner}</em>);
    else out.push(<span key={key} style={{ color: RICH_COLORS[m[1]], fontWeight: 600 }}>{inner}</span>);
    rest = rest.slice(m.index + m[0].length);
  }
  return out;
}
function RichText({ text, style, className }) {
  return <p style={{ whiteSpace: "pre-line", ...style }} className={className}>{parseRich(text || "")}</p>;
}

function RichEditor({ value, onChange, rows = 6, placeholder, showPreview = true }) {
  const taRef = useRef(null);
  // Wrap the selected text (or insert an empty pair) with formatting markers.
  const wrap = (open, close) => {
    const ta = taRef.current;
    const a = ta ? ta.selectionStart : value.length;
    const b = ta ? ta.selectionEnd : value.length;
    onChange(value.slice(0, a) + open + value.slice(a, b) + close + value.slice(b));
    setTimeout(() => { if (ta) { ta.focus(); ta.setSelectionRange(a + open.length, b + open.length); } }, 0);
  };
  return (
    <div>
      <div className="flex items-center gap-1.5 mb-1.5 flex-wrap">
        <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => wrap("[b]", "[/b]")} style={{ borderColor: C.cloud, color: C.navy }} className="border rounded-md w-8 h-8 text-[14px] font-extrabold">B</button>
        <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => wrap("[i]", "[/i]")} style={{ borderColor: C.cloud, color: C.navy }} className="border rounded-md w-8 h-8 text-[14px] italic font-semibold">I</button>
        <span style={{ background: C.cloud }} className="w-px h-5 mx-0.5" />
        {Object.entries(RICH_COLORS).map(([name, hex]) => (
          <button key={name} type="button" title={name} onMouseDown={(e) => e.preventDefault()} onClick={() => wrap(`[${name}]`, `[/${name}]`)} style={{ borderColor: C.cloud }} className="border rounded-md w-8 h-8 flex items-center justify-center"><span style={{ background: hex }} className="w-4 h-4 rounded-full block" /></button>
        ))}
      </div>
      <textarea ref={taRef} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} rows={rows} style={{ borderColor: C.cloud }} className="w-full border rounded-lg px-3 py-2 text-[13px] mb-2 outline-none resize-y" />
      {showPreview && value.trim() && (
        <div style={{ borderColor: C.cloud, background: C.bg }} className="border rounded-lg px-3 py-2 mb-2">
          <p style={{ color: C.slate }} className="text-[10px] font-bold uppercase tracking-wide mb-1">Preview</p>
          <RichText text={value} style={{ color: C.slate }} className="text-[13px] leading-relaxed" />
        </div>
      )}
    </div>
  );
}

function AnnouncementsView({ user, announcements, refresh }) {
  const [text, setText] = useState("");
  const [title, setTitle] = useState("");
  const [posting, setPosting] = useState(false);
  const [confirmId, setConfirmId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);

  const post = async () => {
    if (!title.trim() || !text.trim()) return;
    setPosting(true);
    try {
      await api.postAnnouncement({ title: title.trim(), body: text.trim(), author: user.name });
      setTitle(""); setText("");
      await refresh();
    } catch {}
    setPosting(false);
  };

  const remove = async (id) => {
    setDeletingId(id);
    try {
      await api.deleteAnnouncement(id);
      await refresh();
    } catch {}
    setDeletingId(null);
    setConfirmId(null);
  };

  const timeAgo = (ts) => {
    const mins = Math.round((Date.now() - ts) / 60000);
    if (mins < 1) return "just now";
    if (mins < 60) return `${mins}m ago`;
    const hrs = Math.round(mins / 60);
    if (hrs < 24) return `${hrs}h ago`;
    return `${Math.round(hrs / 24)}d ago`;
  };

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <AppBar title="Announcements" />
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3" style={{ background: C.bg }}>
        {user.isOrganizer && (
          <div style={{ borderColor: C.blue }} className="bg-white border-2 rounded-2xl p-3.5 mb-1">
            <p style={{ color: C.blue }} className="text-[10.5px] font-bold uppercase tracking-wide mb-2">Post as organizer</p>
            <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title" style={{ borderColor: C.cloud }} className="w-full border rounded-lg px-3 py-2 text-[13px] mb-2 outline-none" />
            <RichEditor value={text} onChange={setText} rows={7} placeholder="Message — select text, then tap B, I or a color. Leave a blank line between paragraphs." />
            <button onClick={post} disabled={posting} style={{ background: C.blue }} className="text-white text-[12.5px] font-semibold rounded-lg px-3.5 py-2">{posting ? "Posting…" : "Post announcement"}</button>
          </div>
        )}
        {announcements.length === 0 && <p style={{ color: C.slate }} className="text-[13px] text-center pt-8">No announcements yet.</p>}
        {announcements.map((a) => (
          <div key={a.id} style={{ borderColor: confirmId === a.id ? "#C0342C" : C.cloud }} className="bg-white border rounded-2xl p-4">
            <div className="flex items-center gap-2 mb-1.5">
              <div style={{ background: C.blue + "15" }} className="rounded-full p-1.5"><Bell size={12} color={C.blue} /></div>
              <p style={{ color: C.slate }} className="text-[11px]">{a.author} · {timeAgo(a.timestamp)}</p>
              {user.isOrganizer && confirmId !== a.id && (
                <button onClick={() => setConfirmId(a.id)} className="ml-auto flex-shrink-0">
                  <Trash2 size={14} color="#C0342C" />
                </button>
              )}
            </div>
            <p style={{ color: C.navy }} className="font-bold text-[14px]">{a.title}</p>
            <RichText text={a.body} style={{ color: C.slate }} className="text-[13px] mt-1 leading-relaxed" />
            {confirmId === a.id && (
              <div style={{ borderColor: C.cloud }} className="mt-3 pt-3 border-t flex items-center justify-between">
                <span style={{ color: "#C0342C" }} className="text-[12px] font-medium">Delete this announcement?</span>
                <div className="flex items-center gap-2">
                  <button onClick={() => setConfirmId(null)} style={{ color: C.slate }} className="text-[12px] font-semibold px-2 py-1">Cancel</button>
                  <button onClick={() => remove(a.id)} disabled={deletingId === a.id} style={{ background: "#C0342C" }} className="text-white text-[12px] font-semibold rounded-lg px-3 py-1.5 disabled:opacity-60">
                    {deletingId === a.id ? "Deleting…" : "Delete"}
                  </button>
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/*  MORE / PROFILE                                                          */
/* ---------------------------------------------------------------------- */
function MyLinkedInSheet({ user, onClose, onSaved }) {
  const [v, setV] = useState(user.linkedin || "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const save = async () => {
    setSaving(true); setError("");
    try { const url = ensureUrl(v); await api.updateAttendee(user.email, { linkedin: url }); onSaved({ linkedin: url }); }
    catch { setError("Couldn't save — try again."); setSaving(false); }
  };
  return (
    <BuilderSheet title="Your LinkedIn profile" onClose={onClose}>
      <Field label="LinkedIn profile link">
        <input value={v} onChange={(e) => setV(e.target.value)} placeholder="linkedin.com/in/yourname" autoCapitalize="none" autoCorrect="off" style={inputStyle} className={inputCls} />
      </Field>
      <p style={{ color: C.slate }} className="text-[11.5px] mb-3 leading-snug">Other delegates will see this link in the Network directory so they can connect with you. Leave it empty to remove it.</p>
      {error && <p style={{ color: "#C0342C" }} className="text-[12px] mb-2">{error}</p>}
      <button onClick={save} disabled={saving} style={{ background: C.blue }} className="w-full text-white rounded-xl py-3 font-semibold text-[14px] disabled:opacity-60">{saving ? "Saving…" : "Save"}</button>
    </BuilderSheet>
  );
}

function MoreView({ setView, user, onLogout, onUserUpdate }) {
  const [editLinkedIn, setEditLinkedIn] = useState(false);
  const { pendingIncoming, unreadChats } = useNet();
  const badges = { network: pendingIncoming.length, chats: unreadChats.length };
  const items = [
    { id: "guide", label: "Everything You Need to Know", icon: BookOpen },
    { id: "speakers", label: "Speakers", icon: Mic2 }, { id: "network", label: "Network", icon: Users },
    { id: "chats", label: "Messages", icon: MessageCircle },
    { id: "venue", label: "Venue & Map", icon: MapPin }, { id: "announcements", label: "Announcements", icon: Bell },
    { id: "messages", label: "Message Organizers", icon: MessageCircle },
    ...(user.isOrganizer ? [
      { id: "agendaBuilder", label: "Agenda Builder", icon: Edit3 },
      { id: "speakerBuilder", label: "Speaker Builder", icon: Edit3 },
      { id: "venueBuilder", label: "Venue Builder", icon: Edit3 },
      { id: "guideBuilder", label: "Guide Builder", icon: BookOpen },
      { id: "pollBuilder", label: "Poll Builder", icon: BarChart3 },
      { id: "allowlist", label: "Manage Allowlist", icon: Shield },
      { id: "organizers", label: "Manage Organizers", icon: Star },
      { id: "groups", label: "Manage Attendees & Groups", icon: Tag },
      { id: "inbox", label: "Messages Inbox", icon: MessageCircle },
    ] : []),
  ];
  return (
    <div className="flex-1 flex flex-col min-h-0">
      <AppBar title="More" />
      <div className="flex-1 overflow-y-auto px-4 py-4" style={{ background: C.bg }}>
        <div style={{ borderColor: C.cloud }} className="bg-white border rounded-2xl p-4 flex items-center gap-3 mb-4">
          <Avatar initials={user.name.split(" ").map((p) => p[0]).slice(0, 2).join("").toUpperCase()} color={C.blue} size={46} />
          <div className="min-w-0"><p style={{ color: C.navy }} className="font-semibold text-[14px]">{user.name}</p><p style={{ color: C.slate }} className="text-[12px] truncate flex items-center gap-1"><Mail size={10} />{user.email}</p>
            <button onClick={() => setEditLinkedIn(true)} className="mt-1 inline-flex items-center gap-1 text-[11.5px] font-semibold" style={{ color: "#0A66C2" }}><LinkedInBadge size={13} />{user.linkedin ? "Edit your LinkedIn" : "Add your LinkedIn"}</button>
          </div>
        </div>
        {editLinkedIn && <MyLinkedInSheet user={user} onClose={() => setEditLinkedIn(false)} onSaved={(patch) => { onUserUpdate && onUserUpdate(patch); setEditLinkedIn(false); }} />}
        <div className="space-y-2">
          {items.map((it) => {
            const Icon = it.icon;
            return <button key={it.id} onClick={() => setView(it.id)} style={{ borderColor: C.cloud }} className="w-full bg-white border rounded-2xl p-3.5 flex items-center gap-3 text-left"><Icon size={17} color={C.blue} /><span style={{ color: C.navy }} className="font-semibold text-[13.5px]">{it.label}</span><CountBadge n={badges[it.id]} style={{ marginLeft: "auto" }} /><ChevronRight size={16} color={C.slate} className={badges[it.id] ? "" : "ml-auto"} /></button>;
          })}
        </div>

        {user.isOrganizer && (
          <div style={{ borderColor: C.cloud }} className="w-full bg-white border rounded-2xl p-3.5 flex items-center gap-3 mt-4">
            <Star size={17} color={C.amber} fill={C.amber} />
            <span style={{ color: C.navy }} className="font-semibold text-[13.5px]">Organizer</span>
          </div>
        )}

        <button onClick={onLogout} className="w-full flex items-center justify-center gap-2 py-3.5 mt-6"><LogOut size={15} color="#C0342C" /><span style={{ color: "#C0342C" }} className="font-semibold text-[13.5px]">Sign out</span></button>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/*  DIRECT MESSAGES — attendee <-> organizers                             */
/* ---------------------------------------------------------------------- */
function MessageThread({ user, threadEmail, threadTitle, onBack, overlay, subscribeFn, sendFn, onRead }) {
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(true);
  const bottomRef = useRef(null);

  useEffect(() => {
    setLoading(true);
    const subscribe = subscribeFn || api.subscribeMessages;
    const unsub = subscribe(threadEmail, (msgs) => { setMessages(msgs); setLoading(false); });
    return unsub;
  }, [threadEmail]);

  // Attendee chats: mark as read while the thread is open.
  useEffect(() => {
    if (onRead && messages.length) onRead();
  }, [messages.length]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  const send = async () => {
    if (!text.trim()) return;
    setSending(true);
    try {
      const doSend = sendFn || api.sendMessage;
      await doSend(threadEmail, { senderEmail: user.email, senderName: user.name, text: text.trim() });
      setText("");
    } catch {}
    setSending(false);
  };

  return (
    <div className={overlay ? "absolute inset-0 bg-white flex flex-col z-40" : "flex-1 flex flex-col min-h-0"}>
      <AppBar title={threadTitle} onBack={onBack} />
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-2.5" style={{ background: C.bg }}>
        {loading && <p style={{ color: C.slate }} className="text-[13px] text-center pt-8">Loading…</p>}
        {!loading && messages.length === 0 && (
          <p style={{ color: C.slate }} className="text-[13px] text-center pt-8">No messages yet — say hello.</p>
        )}
        {messages.map((m) => {
          const mine = m.senderEmail === user.email;
          return (
            <div key={m.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
              <div style={{ background: mine ? C.blue : C.white, borderColor: C.cloud }} className={`max-w-[80%] rounded-2xl px-3.5 py-2.5 ${mine ? "" : "border"}`}>
                {!mine && <p style={{ color: C.blue }} className="text-[10.5px] font-bold mb-0.5">{m.senderName}</p>}
                <p style={{ color: mine ? C.white : C.navy }} className="text-[13px] leading-relaxed">{m.text}</p>
              </div>
            </div>
          );
        })}
        <div ref={bottomRef} />
      </div>
      <div style={{ borderColor: C.cloud }} className="border-t px-4 py-3 flex gap-2 flex-shrink-0 bg-white">
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Type a message…"
          style={{ borderColor: C.cloud }} className="flex-1 border rounded-xl px-3.5 py-2.5 text-[13px] outline-none" onKeyDown={(e) => e.key === "Enter" && send()} />
        <button onClick={send} disabled={sending} style={{ background: C.blue }} className="rounded-xl px-3.5 flex items-center justify-center flex-shrink-0 disabled:opacity-60">
          <Send size={16} color={C.white} />
        </button>
      </div>
    </div>
  );
}

function OrganizerInboxView({ user, onOpenThread }) {
  const [conversations, setConversations] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsub = api.subscribeConversations((convos) => { setConversations(convos); setLoading(false); });
    return unsub;
  }, []);

  const timeAgo = (ts) => {
    if (!ts) return "";
    const mins = Math.round((Date.now() - ts) / 60000);
    if (mins < 1) return "just now";
    if (mins < 60) return `${mins}m ago`;
    const hrs = Math.round(mins / 60);
    if (hrs < 24) return `${hrs}h ago`;
    return `${Math.round(hrs / 24)}d ago`;
  };

  if (!user.isOrganizer) {
    return (
      <div className="flex-1 flex flex-col min-h-0">
        <AppBar title="Messages Inbox" />
        <div className="flex-1 flex items-center justify-center px-6">
          <p style={{ color: C.slate }} className="text-[13px] text-center">Organizer access only.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <AppBar title="Messages Inbox" />
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-2" style={{ background: C.bg }}>
        {loading && <p style={{ color: C.slate }} className="text-[13px] text-center pt-8">Loading…</p>}
        {!loading && conversations.length === 0 && <p style={{ color: C.slate }} className="text-[13px] text-center pt-8">No messages yet.</p>}
        {conversations.map((c) => {
          const label = c.attendeeName || c.attendeeEmail || c.id;
          const initials = label.split(" ").map((p) => p[0]).slice(0, 2).join("").toUpperCase();
          return (
            <button key={c.id} onClick={() => onOpenThread(c.id, label)} style={{ borderColor: C.cloud }} className="w-full bg-white border rounded-2xl p-3.5 flex items-center gap-3 text-left">
              <Avatar initials={initials} color={C.slate} size={40} />
              <div className="min-w-0 flex-1">
                <p style={{ color: C.navy }} className="font-semibold text-[13.5px] truncate">{label}</p>
                <p style={{ color: C.slate }} className="text-[12px] truncate">{c.lastMessage}</p>
              </div>
              <p style={{ color: C.slate }} className="text-[10.5px] flex-shrink-0">{timeAgo(c.lastMessageAt)}</p>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/*  ALLOWLIST ADMIN — who is a valid registered attendee                  */
/* ---------------------------------------------------------------------- */
function AllowlistView({ user }) {
  const [emails, setEmails] = useState([]);
  const [loading, setLoading] = useState(true);
  const [input, setInput] = useState("");
  const [adding, setAdding] = useState(false);
  const [msg, setMsg] = useState("");

  const load = async () => {
    setLoading(true);
    setEmails(await api.getAllowedEmails());
    setLoading(false);
  };
  useEffect(() => { load(); }, []);

  const addEmails = async () => {
    const list = input.split(/[\n,]+/).map((e) => e.trim().toLowerCase()).filter((e) => e.includes("@"));
    if (list.length === 0) return;
    setAdding(true);
    await api.addAllowedEmails(list);
    setInput("");
    setMsg(`Added ${list.length} email${list.length !== 1 ? "s" : ""}. Note: this doesn't create their sign-in account — run bulk_create_attendees.js for that.`);
    await load();
    setAdding(false);
  };

  const remove = async (email) => {
    await api.removeAllowedEmail(email);
    setEmails(emails.filter((e) => e !== email));
  };

  if (!user.isOrganizer) {
    return (
      <div className="flex-1 flex flex-col min-h-0">
        <AppBar title="Manage Allowlist" />
        <div className="flex-1 flex items-center justify-center px-6">
          <p style={{ color: C.slate }} className="text-[13px] text-center">Organizer access only.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <AppBar title="Manage Allowlist" />
      <div className="flex-1 overflow-y-auto px-4 py-4" style={{ background: C.bg }}>
        <div style={{ borderColor: C.blue }} className="bg-white border-2 rounded-2xl p-3.5 mb-4">
          <p style={{ color: C.blue }} className="text-[10.5px] font-bold uppercase tracking-wide mb-2">Add approved emails</p>
          <p style={{ color: C.slate }} className="text-[11.5px] mb-2">This list is a record of who's registered. To actually create someone's sign-in account and password, use bulk_create_attendees.js — this panel alone won't let them sign in.</p>
          <textarea value={input} onChange={(e) => setInput(e.target.value)} rows={4}
            placeholder={"jordan@company.com\npriya@company.com"}
            style={{ borderColor: C.cloud }} className="w-full border rounded-lg px-3 py-2 text-[13px] mb-2 outline-none resize-none" />
          <button onClick={addEmails} disabled={adding} style={{ background: C.blue }} className="text-white text-[12.5px] font-semibold rounded-lg px-3.5 py-2">
            {adding ? "Adding…" : "Add to allowlist"}
          </button>
          {msg && <p style={{ color: C.green }} className="text-[11.5px] mt-2">{msg}</p>}
        </div>

        <p style={{ color: C.slate }} className="text-[11px] font-semibold uppercase tracking-wide mb-2 px-1">
          {loading ? "Loading…" : `${emails.length} approved email${emails.length !== 1 ? "s" : ""}`}
        </p>
        <div className="space-y-1.5">
          {emails.map((e) => (
            <div key={e} style={{ borderColor: C.cloud }} className="bg-white border rounded-xl px-3.5 py-2.5 flex items-center justify-between">
              <span style={{ color: C.navy }} className="text-[12.5px]">{e}</span>
              <button onClick={() => remove(e)} style={{ color: "#C0342C" }} className="text-[11px] font-semibold">Remove</button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/*  ORGANIZER ADMIN — who can act as an organizer                         */
/* ---------------------------------------------------------------------- */
function ManageOrganizersView({ user, onSelfChange }) {
  const [attendees, setAttendees] = useState([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");

  const load = async () => {
    setLoading(true);
    setAttendees(await api.getAllAttendees());
    setLoading(false);
  };
  useEffect(() => { load(); }, []);

  const toggle = async (email, current) => {
    await api.setOrganizer(email, !current);
    if (email === user.email) onSelfChange(!current);
    await load();
  };

  if (!user.isOrganizer) {
    return (
      <div className="flex-1 flex flex-col min-h-0">
        <AppBar title="Manage Organizers" />
        <div className="flex-1 flex items-center justify-center px-6">
          <p style={{ color: C.slate }} className="text-[13px] text-center">Organizer access only.</p>
        </div>
      </div>
    );
  }

  const list = attendees.filter((a) => a.name.toLowerCase().includes(q.toLowerCase()) || a.email.toLowerCase().includes(q.toLowerCase()));

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <AppBar title="Manage Organizers" />
      <div style={{ borderColor: C.cloud }} className="px-4 py-3 border-b flex-shrink-0 flex items-center gap-2">
        <Search size={15} color={C.slate} />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search delegates…" className="flex-1 text-[13px] outline-none" />
      </div>
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-2" style={{ background: C.bg }}>
        {loading && <p style={{ color: C.slate }} className="text-[13px] text-center pt-8">Loading…</p>}
        {!loading && list.map((a) => (
          <div key={a.email} style={{ borderColor: C.cloud }} className="bg-white border rounded-xl px-3.5 py-2.5 flex items-center justify-between">
            <div className="min-w-0">
              <p style={{ color: C.navy }} className="text-[13px] font-medium truncate">{a.name}</p>
              <p style={{ color: C.slate }} className="text-[11px] truncate">{a.email}</p>
            </div>
            <button onClick={() => toggle(a.email, a.isOrganizer)}
              style={{ background: a.isOrganizer ? C.amber : C.bg, color: a.isOrganizer ? C.white : C.slate, borderColor: a.isOrganizer ? C.amber : C.cloud }}
              className="border rounded-lg px-3 py-1.5 text-[11.5px] font-semibold flex-shrink-0">
              {a.isOrganizer ? "Organizer" : "Make organizer"}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/*  GROUPS — tag delegates so matching sessions pre-fill their My Agenda   */
/* ---------------------------------------------------------------------- */
function GroupChip({ label, active, onClick, count, small }) {
  return (
    <button type="button" onClick={onClick} style={{ borderColor: active ? C.amber : C.cloud, background: active ? C.amber + "18" : C.white, color: active ? C.amber : C.slate }} className={`border rounded-full font-semibold flex-shrink-0 ${small ? "px-2 py-0.5 text-[10.5px]" : "px-3 py-1 text-[12px]"}`}>
      {label}{count !== undefined ? ` · ${count}` : ""}
    </button>
  );
}

function AttendeeEditSheet({ attendee, allGroups, sessions, onClose, onSaved, onDelete }) {
  const [form, setForm] = useState({ name: attendee.name || "", company: attendee.company || "", title: attendee.title || "", linkedin: attendee.linkedin || "", groups: attendee.groups || [] });
  const [newGroup, setNewGroup] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const options = [...new Set([...allGroups, ...form.groups])].sort((x, y) => x.localeCompare(y));
  const toggle = (g) => set("groups", form.groups.includes(g) ? form.groups.filter((x) => x !== g) : [...form.groups, g]);
  const addNew = () => {
    const raw = newGroup.trim();
    if (!raw) return;
    const g = options.find((o) => o.toLowerCase() === raw.toLowerCase()) || raw; // reuse existing spelling
    if (!form.groups.includes(g)) set("groups", [...form.groups, g]);
    setNewGroup("");
  };
  const unlocked = sessions.filter((s) => (s.assignedGroups || []).some((g) => form.groups.includes(g))).length;

  const save = async () => {
    if (!form.name.trim()) { setError("Name can't be empty."); return; }
    setSaving(true); setError("");
    try {
      await api.updateAttendee(attendee.email, { name: form.name.trim(), company: form.company.trim(), title: form.title.trim(), linkedin: ensureUrl(form.linkedin), groups: form.groups });
      onSaved();
    } catch (e) {
      const why = typeof api.updateAttendee !== "function" ? "the updateAttendee function is missing from src/api.js (paste attendee_edit_functions.js into it)"
        : (e && e.code === "permission-denied") ? "permission denied - publish the latest firestore.rules and make sure you are an organizer"
        : (e && (e.code || e.message)) || "unknown error";
      setError(`Couldn't save: ${why}`); setSaving(false);
    }
  };

  return (
    <BuilderSheet title="Edit attendee" onClose={onClose} onDelete={onDelete} deleteLabel="Remove attendee">
      <Field label="Email (can't be changed)"><input value={attendee.email} disabled style={inputStyle} className={inputCls + " opacity-60"} /></Field>
      <Field label="Name"><input value={form.name} onChange={(e) => set("name", e.target.value)} style={inputStyle} className={inputCls} /></Field>
      <Field label="Company"><input value={form.company} onChange={(e) => set("company", e.target.value)} style={inputStyle} className={inputCls} /></Field>
      <Field label="Title"><input value={form.title} onChange={(e) => set("title", e.target.value)} style={inputStyle} className={inputCls} /></Field>
      <Field label="LinkedIn profile link (optional)"><input value={form.linkedin} onChange={(e) => set("linkedin", e.target.value)} placeholder="linkedin.com/in/name" style={inputStyle} className={inputCls} /></Field>
      <Field label="Groups">
        <div className="flex flex-wrap gap-1.5 mb-2.5">
          {options.length === 0 && <p style={{ color: C.slate }} className="text-[12px]">No groups yet — add the first one below.</p>}
          {options.map((g) => <GroupChip key={g} label={g} active={form.groups.includes(g)} onClick={() => toggle(g)} />)}
        </div>
        <div className="flex gap-2">
          <input value={newGroup} onChange={(e) => setNewGroup(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addNew()} placeholder="New group, e.g. VIP" style={inputStyle} className={inputCls} />
          <button type="button" onClick={addNew} style={{ background: C.blue }} className="text-white rounded-xl px-4 text-[13px] font-semibold flex-shrink-0">Add</button>
        </div>
        <p style={{ color: C.slate }} className="text-[11.5px] mt-2">{form.groups.length ? `These groups pre-load ${unlocked} session${unlocked === 1 ? "" : "s"} into this person's My Agenda.` : "Tap a group to assign it. Sessions tagged with that group in the Agenda Builder are pre-added to their My Agenda."}</p>
      </Field>
      {error && <p style={{ color: "#C0342C" }} className="text-[12.5px] mb-2">{error}</p>}
      <button onClick={save} disabled={saving} style={{ background: C.blue }} className="w-full text-white rounded-xl py-3 font-semibold text-[14px] disabled:opacity-60">{saving ? "Saving…" : "Save attendee"}</button>
    </BuilderSheet>
  );
}

function ManageGroupsView({ user }) {
  const { sessions } = useContent();
  const [attendees, setAttendees] = useState([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState(null); // null = all, "__none__" = no group, else a group name
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState([]);
  const [bulkGroup, setBulkGroup] = useState("");
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(null);

  const load = async () => {
    setAttendees(await api.getAllAttendees());
    setLoading(false);
  };
  useEffect(() => { load(); }, []);

  if (!user.isOrganizer) {
    return (
      <div className="flex-1 flex flex-col min-h-0">
        <AppBar title="Manage Attendees" />
        <div className="flex-1 flex items-center justify-center px-6"><p style={{ color: C.slate }} className="text-[13px] text-center">Organizer access only.</p></div>
      </div>
    );
  }

  const allGroups = [...new Set([...attendees.flatMap((a) => a.groups || []), ...sessions.flatMap((s) => s.assignedGroups || [])])].sort((x, y) => x.localeCompare(y));
  const counts = {};
  attendees.forEach((a) => (a.groups || []).forEach((g) => { counts[g] = (counts[g] || 0) + 1; }));
  const ql = q.toLowerCase();
  const list = attendees
    .filter((a) => (a.name || "").toLowerCase().includes(ql) || a.email.toLowerCase().includes(ql) || (a.company || "").toLowerCase().includes(ql))
    .filter((a) => filter === null ? true : filter === "__none__" ? !(a.groups || []).length : (a.groups || []).includes(filter))
    .sort((x, y) => (x.name || "").localeCompare(y.name || ""));

  const toggleSel = (email) => setSelected((s) => (s.includes(email) ? s.filter((e) => e !== email) : [...s, email]));
  const exitSelect = () => { setSelectMode(false); setSelected([]); setBulkGroup(""); };
  const runBulk = async (mode, group) => {
    const g0 = group.trim();
    if (!g0 || !selected.length) return;
    const g = allGroups.find((o) => o.toLowerCase() === g0.toLowerCase()) || g0;
    setBusy(true);
    try {
      if (mode === "add") await api.addGroupToAttendees(selected, g); else await api.removeGroupFromAttendees(selected, g);
      await load();
      setBulkGroup("");
    } catch { alert("That didn't go through — check your connection."); }
    setBusy(false);
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 relative">
      <AppBar title="Manage Attendees" right={<button onClick={() => (selectMode ? exitSelect() : setSelectMode(true))} style={{ color: C.blue }} className="text-[12px] font-semibold">{selectMode ? "Done" : "Select"}</button>} />
      <div style={{ borderColor: C.cloud }} className="px-4 py-3 border-b flex-shrink-0 flex items-center gap-2">
        <Search size={15} color={C.slate} />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, email or company…" className="flex-1 text-[13px] outline-none" />
      </div>
      <div className="px-4 pt-3 flex gap-1.5 overflow-x-auto flex-shrink-0">
        <GroupChip label="All" active={filter === null} onClick={() => setFilter(null)} count={attendees.length} />
        <GroupChip label="No group" active={filter === "__none__"} onClick={() => setFilter("__none__")} count={attendees.filter((a) => !(a.groups || []).length).length} />
        {allGroups.map((g) => <GroupChip key={g} label={g} active={filter === g} onClick={() => setFilter(g)} count={counts[g] || 0} />)}
      </div>
      <p style={{ color: C.slate }} className="text-[11.5px] px-4 pt-2.5 leading-snug">{selectMode ? "Tick the people you want, then add or remove a group for all of them at once." : "Tap a person to edit their details and groups. Sessions tagged with the same group names (Agenda Builder) are pre-added to their My Agenda."}</p>
      <div className="flex-1 overflow-y-auto px-4 py-3 space-y-2" style={{ background: C.bg, paddingBottom: selectMode ? 150 : 16 }}>
        {loading && <p style={{ color: C.slate }} className="text-[13px] text-center pt-8">Loading…</p>}
        {!loading && list.length === 0 && <p style={{ color: C.slate }} className="text-[13px] text-center pt-8">No attendees match.</p>}
        {list.map((a) => {
          const on = selected.includes(a.email);
          return (
            <button key={a.email} onClick={() => (selectMode ? toggleSel(a.email) : setEditing(a))} style={{ borderColor: on ? C.blue : C.cloud, background: on ? C.blue + "0D" : C.white }} className="w-full border rounded-xl px-3.5 py-2.5 text-left flex items-start gap-3">
              {selectMode && <span style={{ borderColor: on ? C.blue : C.cloud, background: on ? C.blue : "transparent" }} className="w-5 h-5 rounded-md border-2 flex-shrink-0 flex items-center justify-center mt-0.5">{on && <Check size={13} color={C.white} />}</span>}
              <div className="min-w-0 flex-1">
                <p style={{ color: C.navy }} className="text-[13px] font-semibold truncate">{a.name}{a.isOrganizer ? <span style={{ color: C.purple }} className="text-[10px] font-bold ml-2">ORGANIZER</span> : null}</p>
                <p style={{ color: C.slate }} className="text-[11px] truncate">{a.email}{a.company ? ` · ${a.company}` : ""}</p>
                {(a.groups || []).length > 0 && <div className="flex flex-wrap gap-1 mt-1.5">{a.groups.map((g) => <span key={g} style={{ background: C.amber + "15", color: C.amber }} className="rounded px-1.5 py-0.5 text-[10px] font-semibold">{g}</span>)}</div>}
              </div>
              {!selectMode && <Edit3 size={14} color={C.slate} className="flex-shrink-0 mt-1" />}
            </button>
          );
        })}
      </div>
      {selectMode && (
        <div style={{ borderColor: C.cloud }} className="absolute bottom-0 left-0 right-0 bg-white border-t px-4 py-3 shadow-lg">
          <div className="flex items-center justify-between mb-2">
            <p style={{ color: C.navy }} className="text-[12.5px] font-semibold">{selected.length} selected</p>
            <div className="flex gap-3">
              <button onClick={() => setSelected(list.map((a) => a.email))} style={{ color: C.blue }} className="text-[11.5px] font-semibold">Select all shown</button>
              <button onClick={() => setSelected([])} style={{ color: C.slate }} className="text-[11.5px] font-semibold">Clear</button>
            </div>
          </div>
          <div className="flex gap-1.5 overflow-x-auto mb-2">
            {allGroups.map((g) => <GroupChip key={g} label={g} small active={bulkGroup.toLowerCase() === g.toLowerCase()} onClick={() => setBulkGroup(g)} />)}
          </div>
          <div className="flex gap-2">
            <input value={bulkGroup} onChange={(e) => setBulkGroup(e.target.value)} placeholder="Group name" style={{ borderColor: C.cloud }} className="flex-1 min-w-0 border rounded-lg px-2.5 py-1.5 text-[12.5px] outline-none" />
            <button onClick={() => runBulk("add", bulkGroup)} disabled={busy || !selected.length || !bulkGroup.trim()} style={{ background: C.blue }} className="text-white rounded-lg px-3 py-1.5 text-[12px] font-semibold disabled:opacity-50">Add</button>
            <button onClick={() => runBulk("remove", bulkGroup)} disabled={busy || !selected.length || !bulkGroup.trim()} style={{ borderColor: "#C0342C", color: "#C0342C" }} className="border rounded-lg px-3 py-1.5 text-[12px] font-semibold disabled:opacity-50">Remove</button>
          </div>
        </div>
      )}
      {editing && <AttendeeEditSheet attendee={editing} allGroups={allGroups} sessions={sessions} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />}
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/*  ADMIN CONSOLE — desktop layout for organizers                           */
/* ---------------------------------------------------------------------- */
function useIsDesktop() {
  const q = "(min-width: 1024px)";
  const [on, setOn] = useState(() => typeof window !== "undefined" && window.matchMedia(q).matches);
  useEffect(() => {
    const m = window.matchMedia(q);
    const h = () => setOn(m.matches);
    h();
    m.addEventListener ? m.addEventListener("change", h) : m.addListener(h);
    return () => { m.removeEventListener ? m.removeEventListener("change", h) : m.removeListener(h); };
  }, []);
  return on;
}

function PageHeader({ title, subtitle, children }) {
  return (
    <div style={{ borderColor: C.cloud }} className="flex items-center justify-between gap-4 px-8 py-5 border-b bg-white flex-shrink-0">
      <div className="min-w-0">
        <h1 style={{ color: C.navy }} className="font-bold text-[22px] leading-tight">{title}</h1>
        {subtitle && <p style={{ color: C.slate }} className="text-[13px] mt-0.5">{subtitle}</p>}
      </div>
      <div className="flex items-center gap-2 flex-shrink-0">{children}</div>
    </div>
  );
}
const btnPrimary = (extra = "") => "text-white rounded-lg px-3.5 py-2 text-[13px] font-semibold flex items-center gap-1.5 disabled:opacity-50 " + extra;
function Th({ children, w }) { return <th style={{ color: C.slate, width: w }} className="text-left text-[11px] font-semibold uppercase tracking-wide px-4 py-2.5 whitespace-nowrap">{children}</th>; }
function Td({ children, className = "" }) { return <td className={"px-4 py-2.5 align-middle text-[13px] " + className}>{children}</td>; }
function TableCard({ children }) {
  return <div style={{ borderColor: C.cloud }} className="bg-white border rounded-2xl overflow-hidden"><div className="overflow-x-auto"><table className="w-full border-collapse">{children}</table></div></div>;
}
function Dot({ on, label }) {
  return <span title={label} style={{ background: on ? C.green : C.cloud }} className="inline-block w-2 h-2 rounded-full" />;
}
function SearchBox({ value, onChange, placeholder }) {
  return (
    <div style={{ borderColor: C.cloud }} className="flex items-center gap-2 bg-white border rounded-lg px-3 py-2 w-[320px] max-w-full">
      <Search size={14} color={C.slate} />
      <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="flex-1 min-w-0 text-[13px] outline-none bg-transparent" />
    </div>
  );
}
function PanelFrame({ children }) {
  return (
    <div className="flex-1 min-h-0 flex justify-center overflow-hidden" style={{ background: C.bg }}>
      <div style={{ borderColor: C.cloud }} className="w-full max-w-[760px] bg-white border-x flex flex-col min-h-0 relative">{children}</div>
    </div>
  );
}

function ConsoleOverview({ user, setSec, openPollCount, announcements }) {
  const { sessions, speakers, days } = useContent();
  const [attendees, setAttendees] = useState(null);
  useEffect(() => { api.getAllAttendees().then(setAttendees).catch(() => setAttendees([])); }, []);
  const at = attendees || [];
  const noDesc = sessions.filter((s) => !(s.desc || "").trim()).length;
  const noSpeakers = sessions.filter((s) => (s.track || "") && !(s.speakers || []).length).length;
  const noGroup = at.filter((x) => !(x.groups || []).length).length;
  const noPhoto = speakers.filter((s) => !s.photo).length;
  const stats = [
    { label: "Attendees", value: attendees ? at.length : "…", sec: "attendees" },
    { label: "Sessions", value: sessions.length, sec: "agenda" },
    { label: "Speakers", value: speakers.length, sec: "speakers" },
    { label: "Live polls open", value: openPollCount, sec: "polls" },
  ];
  const todo = [
    { n: noDesc, text: "sessions have no description yet", sec: "agenda" },
    { n: noPhoto, text: "speakers have no head shot", sec: "speakers" },
    { n: attendees ? noGroup : 0, text: "attendees are not in any group", sec: "attendees" },
  ].filter((t) => t.n > 0);
  return (
    <div className="flex-1 overflow-y-auto px-8 py-6 space-y-6">
      <div className="grid grid-cols-4 gap-4">
        {stats.map((s) => (
          <button key={s.label} onClick={() => setSec(s.sec)} style={{ borderColor: C.cloud }} className="bg-white border rounded-2xl p-5 text-left hover:shadow-sm transition-shadow">
            <p style={{ color: C.slate }} className="text-[12px] font-semibold uppercase tracking-wide">{s.label}</p>
            <p style={{ color: C.navy }} className="text-[32px] font-bold mt-1 leading-none">{s.value}</p>
          </button>
        ))}
      </div>
      <div className="grid grid-cols-3 gap-6">
        <div className="col-span-2 space-y-6">
          <div style={{ borderColor: C.cloud }} className="bg-white border rounded-2xl p-5">
            <p style={{ color: C.navy }} className="font-bold text-[15px] mb-3">To do</p>
            {todo.length === 0 ? <p style={{ color: C.slate }} className="text-[13px]">Everything looks complete.</p> : (
              <div className="space-y-2">
                {todo.map((t) => (
                  <button key={t.text} onClick={() => setSec(t.sec)} className="w-full flex items-center gap-3 text-left rounded-lg px-3 py-2.5 hover:bg-[#F6F7F9]">
                    <span style={{ background: C.amber + "18", color: C.amber }} className="rounded-md px-2 py-0.5 text-[13px] font-bold">{t.n}</span>
                    <span style={{ color: C.navy }} className="text-[13px] flex-1">{t.text}</span>
                    <ChevronRight size={15} color={C.slate} />
                  </button>
                ))}
              </div>
            )}
          </div>
          <div style={{ borderColor: C.cloud }} className="bg-white border rounded-2xl p-5">
            <div className="flex items-center justify-between mb-3">
              <p style={{ color: C.navy }} className="font-bold text-[15px]">Latest announcements</p>
              <button onClick={() => setSec("announcements")} style={{ color: C.blue }} className="text-[12.5px] font-semibold">Post new</button>
            </div>
            {announcements.length === 0 && <p style={{ color: C.slate }} className="text-[13px]">No announcements yet.</p>}
            {announcements.slice(0, 3).map((n) => (
              <div key={n.id} style={{ borderColor: C.cloud }} className="border-t first:border-t-0 py-2.5">
                <p style={{ color: C.navy }} className="text-[13.5px] font-semibold">{n.title}</p>
                <p style={{ color: C.slate }} className="text-[12px] mt-0.5 line-clamp-2">{(n.body || "").replace(/\[\/?[a-z]+\]/g, "")}</p>
              </div>
            ))}
          </div>
        </div>
        <div style={{ borderColor: C.cloud }} className="bg-white border rounded-2xl p-5 h-fit">
          <p style={{ color: C.navy }} className="font-bold text-[15px] mb-3">Event days</p>
          {[...days].sort((x, y) => x.day - y.day).map((d) => (
            <div key={d.day} style={{ borderColor: C.cloud }} className="border-t first:border-t-0 py-2.5">
              <p style={{ color: C.navy }} className="text-[13px] font-semibold">{d.label} – {fmtDate(d.date, "short")}</p>
              <p style={{ color: C.slate }} className="text-[12px]">{sessions.filter((s) => s.day === d.day).length} sessions{d.sub ? ` · ${d.sub}` : ""}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function ConsoleAgenda() {
  const { sessions, speakers, days } = useContent();
  const [editingSession, setEditingSession] = useState(undefined);
  const [editingDay, setEditingDay] = useState(undefined);
  const [dayFilter, setDayFilter] = useState(null);
  const [q, setQ] = useState("");
  const [onlyMissing, setOnlyMissing] = useState(false);
  const ql = q.toLowerCase();
  const sorted = [...sessions].sort((x, y) => (x.date + x.start).localeCompare(y.date + y.start));
  const list = sorted
    .filter((s) => dayFilter === null || s.day === dayFilter)
    .filter((s) => !ql || (s.title || "").toLowerCase().includes(ql) || (s.room || "").toLowerCase().includes(ql) || (s.track || "").toLowerCase().includes(ql))
    .filter((s) => !onlyMissing || !(s.desc || "").trim());
  return (
    <>
      <PageHeader title="Agenda" subtitle={`${sessions.length} sessions across ${days.length} days`}>
        <button onClick={() => setEditingDay(null)} style={{ borderColor: C.cloud, color: C.navy }} className="border bg-white rounded-lg px-3.5 py-2 text-[13px] font-semibold flex items-center gap-1.5"><Plus size={14} /> Add day</button>
        <button onClick={() => setEditingSession(null)} style={{ background: C.blue }} className={btnPrimary()}><Plus size={14} /> Add session</button>
      </PageHeader>
      <div className="flex-1 overflow-y-auto px-8 py-5">
        <div className="flex items-center gap-2 flex-wrap mb-4">
          <GroupChip label="All days" active={dayFilter === null} onClick={() => setDayFilter(null)} count={sessions.length} />
          {[...days].sort((x, y) => x.day - y.day).map((d) => (
            <span key={d.day} className="inline-flex items-center gap-1">
              <GroupChip label={`${d.label} · ${fmtDate(d.date, "short")}`} active={dayFilter === d.day} onClick={() => setDayFilter(d.day)} count={sessions.filter((s) => s.day === d.day).length} />
              <button title="Edit day" onClick={() => setEditingDay(d)}><Edit3 size={12} color={C.slate} /></button>
            </span>
          ))}
          <div className="flex-1" />
          <label style={{ color: C.slate }} className="text-[12.5px] flex items-center gap-1.5 cursor-pointer"><input type="checkbox" checked={onlyMissing} onChange={(e) => setOnlyMissing(e.target.checked)} /> No description yet</label>
          <SearchBox value={q} onChange={setQ} placeholder="Search title, room or track…" />
        </div>
        <TableCard>
          <thead style={{ background: C.bg }}><tr><Th w={150}>When</Th><Th>Session</Th><Th>Track</Th><Th>Room</Th><Th>Speakers</Th><Th>Groups</Th><Th w={90}>Content</Th></tr></thead>
          <tbody>
            {list.map((s) => (
              <tr key={s.id} onClick={() => setEditingSession(s)} style={{ borderColor: C.cloud }} className="border-t cursor-pointer hover:bg-[#F6F7F9]">
                <Td className="whitespace-nowrap"><span style={{ color: C.navy }} className="font-semibold">{s.start}–{s.end}</span><br /><span style={{ color: C.slate }} className="text-[11.5px]">{dayInfo(days, s.day).label} · {fmtDate(s.date, "short")}</span></Td>
                <Td><span style={{ color: C.navy }} className="font-semibold">{s.title}</span></Td>
                <Td><TrackTag track={s.track} /></Td>
                <Td><span style={{ color: C.slate }}>{s.room || "—"}</span></Td>
                <Td><span style={{ color: C.slate }}>{(s.speakers || []).map((id) => findSpeaker(speakers, id)?.name).filter(Boolean).join(", ") || "—"}</span></Td>
                <Td>{(s.assignedGroups || []).length ? <div className="flex flex-wrap gap-1">{s.assignedGroups.map((g) => <span key={g} style={{ background: C.amber + "15", color: C.amber }} className="rounded px-1.5 py-0.5 text-[10.5px] font-semibold">{g}</span>)}</div> : <span style={{ color: C.slate }}>—</span>}</Td>
                <Td><span className="flex items-center gap-2.5" style={{ color: C.slate }}><span className="flex items-center gap-1 text-[11px]"><Dot on={!!(s.desc || "").trim()} />Desc</span><span className="flex items-center gap-1 text-[11px]"><Dot on={!!s.image} />Img</span></span></Td>
              </tr>
            ))}
            {list.length === 0 && <tr><td colSpan={7} style={{ color: C.slate }} className="text-center text-[13px] py-10">No sessions match.</td></tr>}
          </tbody>
        </TableCard>
      </div>
      {editingSession !== undefined && <SessionForm session={editingSession} days={days} speakers={speakers} onClose={() => setEditingSession(undefined)} onSaved={() => setEditingSession(undefined)} />}
      {editingDay !== undefined && <DayForm day={editingDay} onClose={() => setEditingDay(undefined)} onSaved={() => setEditingDay(undefined)} />}
    </>
  );
}

function ConsoleSpeakers() {
  const { speakers, sessions } = useContent();
  const [editing, setEditing] = useState(undefined);
  const [q, setQ] = useState("");
  const ql = q.toLowerCase();
  const list = speakers.filter((s) => !ql || (s.name || "").toLowerCase().includes(ql) || (s.company || "").toLowerCase().includes(ql));
  return (
    <>
      <PageHeader title="Speakers" subtitle={`${speakers.length} speakers`}>
        <SearchBox value={q} onChange={setQ} placeholder="Search speakers…" />
        <button onClick={() => setEditing(null)} style={{ background: C.blue }} className={btnPrimary()}><Plus size={14} /> Add speaker</button>
      </PageHeader>
      <div className="flex-1 overflow-y-auto px-8 py-5">
        <TableCard>
          <thead style={{ background: C.bg }}><tr><Th>Speaker</Th><Th>Title</Th><Th>Company</Th><Th>Sessions</Th><Th>LinkedIn</Th><Th w={90}>Content</Th></tr></thead>
          <tbody>
            {list.map((sp) => (
              <tr key={sp.id} onClick={() => setEditing(sp)} style={{ borderColor: C.cloud }} className="border-t cursor-pointer hover:bg-[#F6F7F9]">
                <Td><span className="flex items-center gap-3"><Avatar photo={sp.photo} initials={sp.initials} color={sp.color} size={36} /><span style={{ color: C.navy }} className="font-semibold">{sp.name}</span></span></Td>
                <Td><span style={{ color: C.slate }}>{sp.title || "—"}</span></Td>
                <Td><span style={{ color: C.slate }}>{sp.company || "—"}</span></Td>
                <Td><span style={{ color: C.slate }}>{sessions.filter((s) => (s.speakers || []).includes(sp.id)).length}</span></Td>
                <Td>{sp.linkedin ? <LinkedInLink url={sp.linkedin} label="Profile" /> : <span style={{ color: C.slate }}>—</span>}</Td>
                <Td><span className="flex items-center gap-2.5" style={{ color: C.slate }}><span className="flex items-center gap-1 text-[11px]"><Dot on={!!sp.photo} />Photo</span><span className="flex items-center gap-1 text-[11px]"><Dot on={!!(sp.bio || "").trim()} />Bio</span></span></Td>
              </tr>
            ))}
          </tbody>
        </TableCard>
      </div>
      {editing !== undefined && <SpeakerForm speaker={editing} onClose={() => setEditing(undefined)} onSaved={() => setEditing(undefined)} />}
    </>
  );
}

function ConsoleAttendees({ me, onSelfChange }) {
  const { sessions } = useContent();
  const [attendees, setAttendees] = useState([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState(null);
  const [selected, setSelected] = useState([]);
  const [bulkGroup, setBulkGroup] = useState("");
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(null);
  const load = async () => { setAttendees(await api.getAllAttendees()); setLoading(false); };
  useEffect(() => { load(); }, []);

  const allGroups = [...new Set([...attendees.flatMap((x) => x.groups || []), ...sessions.flatMap((s) => s.assignedGroups || [])])].sort((x, y) => x.localeCompare(y));
  const counts = {};
  attendees.forEach((x) => (x.groups || []).forEach((g) => { counts[g] = (counts[g] || 0) + 1; }));
  const ql = q.toLowerCase();
  const list = attendees
    .filter((x) => (x.name || "").toLowerCase().includes(ql) || x.email.toLowerCase().includes(ql) || (x.company || "").toLowerCase().includes(ql))
    .filter((x) => filter === null ? true : filter === "__none__" ? !(x.groups || []).length : filter === "__org__" ? !!(x.isOrganizer || x.is_organizer) : (x.groups || []).includes(filter))
    .sort((x, y) => (x.name || "").localeCompare(y.name || ""));
  const toggleOrganizer = async (x) => {
    const cur = !!(x.isOrganizer || x.is_organizer);
    const self = me && x.email === me.email;
    if (!window.confirm(cur ? `Remove organizer access for ${x.name}?${self ? " You will lose access to this console." : ""}` : `Make ${x.name} an organizer? They will be able to edit the agenda, attendees and announcements.`)) return;
    try { await api.setOrganizer(x.email, !cur); if (self) onSelfChange(!cur); await load(); } catch { alert("That didn't go through — check your connection."); }
  };
  const allShownSelected = list.length > 0 && list.every((x) => selected.includes(x.email));
  const toggle = (email) => setSelected((s) => (s.includes(email) ? s.filter((e) => e !== email) : [...s, email]));
  const toggleAll = () => setSelected(allShownSelected ? selected.filter((e) => !list.some((x) => x.email === e)) : [...new Set([...selected, ...list.map((x) => x.email)])]);
  const runBulk = async (mode) => {
    const g0 = bulkGroup.trim();
    if (!g0 || !selected.length) return;
    const g = allGroups.find((o) => o.toLowerCase() === g0.toLowerCase()) || g0;
    setBusy(true);
    try {
      if (mode === "add") await api.addGroupToAttendees(selected, g); else await api.removeGroupFromAttendees(selected, g);
      await load(); setBulkGroup("");
    } catch { alert("That didn't go through — check your connection."); }
    setBusy(false);
  };
  const removePeople = async (emails) => {
    const people = attendees.filter((x) => emails.includes(x.email));
    if (!people.length) return;
    if (me && emails.includes(me.email)) { alert("You can't remove your own account here."); return; }
    const orgs = people.filter((x) => x.isOrganizer || x.is_organizer).length;
    const names = people.slice(0, 5).map((x) => x.name || x.email).join(", ") + (people.length > 5 ? `, and ${people.length - 5} more` : "");
    if (!window.confirm(`Remove ${people.length} attendee${people.length > 1 ? "s" : ""} from the event?\n\n${names}${orgs ? `\n\n${orgs} of them ${orgs > 1 ? "are organizers" : "is an organizer"}.` : ""}\n\nThey will disappear from the directory and will no longer be able to use the app. To add them back later, re-import them from the CSV.`)) return;
    setBusy(true);
    try { await api.removeAttendees(emails); setSelected((s) => s.filter((e) => !emails.includes(e))); setEditing(null); await load(); }
    catch (e) { alert(typeof api.removeAttendees !== "function" ? "Deleting needs attendee_remove_functions.js pasted into src/api.js." : (e && e.code === "permission-denied") ? "Permission denied - publish the latest firestore.rules." : `That didn't go through: ${(e && (e.code || e.message)) || "unknown error"}`); }
    setBusy(false);
  };
  const exportCsv = () => {
    const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = [["email", "name", "company", "title", "linkedin", "groups", "organizer"], ...list.map((x) => [x.email, x.name, x.company, x.title, x.linkedin, (x.groups || []).join("; "), x.isOrganizer || x.is_organizer ? "yes" : ""])];
    const blob = new Blob([rows.map((r) => r.map(esc).join(",")).join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const el = document.createElement("a"); el.href = url; el.download = "rib-uplift-attendees.csv"; el.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return (
    <>
      <PageHeader title="Attendees & Groups" subtitle={loading ? "Loading…" : `${attendees.length} attendees · ${allGroups.length} groups`}>
        <SearchBox value={q} onChange={setQ} placeholder="Search name, email or company…" />
        <button onClick={exportCsv} style={{ borderColor: C.cloud, color: C.navy }} className="border bg-white rounded-lg px-3.5 py-2 text-[13px] font-semibold flex items-center gap-1.5"><Download size={14} /> Export CSV</button>
      </PageHeader>
      <div className="flex-1 overflow-y-auto px-8 py-5">
        <div className="flex gap-1.5 flex-wrap mb-4">
          <GroupChip label="All" active={filter === null} onClick={() => setFilter(null)} count={attendees.length} />
          <GroupChip label="No group" active={filter === "__none__"} onClick={() => setFilter("__none__")} count={attendees.filter((x) => !(x.groups || []).length).length} />
          <GroupChip label="Organizers" active={filter === "__org__"} onClick={() => setFilter("__org__")} count={attendees.filter((x) => x.isOrganizer || x.is_organizer).length} />
          {allGroups.map((g) => <GroupChip key={g} label={g} active={filter === g} onClick={() => setFilter(g)} count={counts[g] || 0} />)}
        </div>
        {selected.length > 0 && (
          <div style={{ background: C.navy }} className="rounded-xl px-4 py-3 mb-4 flex items-center gap-3 flex-wrap sticky top-0 z-10 shadow-lg">
            <p className="text-white text-[13px] font-semibold">{selected.length} selected</p>
            <input list="console-groups" value={bulkGroup} onChange={(e) => setBulkGroup(e.target.value)} placeholder="Group name" style={{ background: "#fff", color: C.navy }} className="rounded-lg px-3 py-1.5 text-[13px] outline-none w-[220px]" />
            <datalist id="console-groups">{allGroups.map((g) => <option key={g} value={g} />)}</datalist>
            <button onClick={() => runBulk("add")} disabled={busy || !bulkGroup.trim()} style={{ background: C.blue }} className="text-white rounded-lg px-3.5 py-1.5 text-[13px] font-semibold disabled:opacity-50">Add to group</button>
            <button onClick={() => runBulk("remove")} disabled={busy || !bulkGroup.trim()} className="bg-white rounded-lg px-3.5 py-1.5 text-[13px] font-semibold disabled:opacity-50" style={{ color: C.navy }}>Remove from group</button>
            <button onClick={() => removePeople(selected)} disabled={busy} style={{ background: "#C0342C" }} className="text-white rounded-lg px-3.5 py-1.5 text-[13px] font-semibold disabled:opacity-50 flex items-center gap-1.5"><Trash2 size={13} /> Delete {selected.length} attendee{selected.length > 1 ? "s" : ""}</button>
            <button onClick={() => setSelected([])} className="text-[12.5px] font-semibold ml-auto" style={{ color: "#B9C4D6" }}>Clear selection</button>
          </div>
        )}
        <TableCard>
          <thead style={{ background: C.bg }}><tr><Th w={44}><input type="checkbox" checked={allShownSelected} onChange={toggleAll} /></Th><Th>Name</Th><Th>Email</Th><Th>Company</Th><Th>Title</Th><Th>Groups</Th><Th>LinkedIn</Th><Th w={120}>Role</Th></tr></thead>
          <tbody>
            {list.map((x) => (
              <tr key={x.email} onClick={() => setEditing(x)} style={{ borderColor: C.cloud, background: selected.includes(x.email) ? C.blue + "0D" : undefined }} className="border-t cursor-pointer hover:bg-[#F6F7F9]">
                <Td><input type="checkbox" checked={selected.includes(x.email)} onClick={(e) => e.stopPropagation()} onChange={() => toggle(x.email)} /></Td>
                <Td><span style={{ color: C.navy }} className="font-semibold">{x.name}</span>{(x.isOrganizer || x.is_organizer) && <span style={{ color: C.purple }} className="text-[10px] font-bold ml-2">ORGANIZER</span>}</Td>
                <Td><span style={{ color: C.slate }}>{x.email}</span></Td>
                <Td><span style={{ color: C.slate }}>{x.company || "—"}</span></Td>
                <Td><span style={{ color: C.slate }}>{x.title || "—"}</span></Td>
                <Td>{(x.groups || []).length ? <div className="flex flex-wrap gap-1">{x.groups.map((g) => <span key={g} style={{ background: C.amber + "15", color: C.amber }} className="rounded px-1.5 py-0.5 text-[10.5px] font-semibold">{g}</span>)}</div> : <span style={{ color: C.slate }}>—</span>}</Td>
                <Td>{x.linkedin ? <LinkedInLink url={x.linkedin} label="Profile" /> : <span style={{ color: C.slate }}>—</span>}</Td>
                <Td><button onClick={(e) => { e.stopPropagation(); toggleOrganizer(x); }} style={{ background: (x.isOrganizer || x.is_organizer) ? C.amber : C.white, color: (x.isOrganizer || x.is_organizer) ? C.white : C.slate, borderColor: (x.isOrganizer || x.is_organizer) ? C.amber : C.cloud }} className="border rounded-lg px-2.5 py-1 text-[11.5px] font-semibold whitespace-nowrap">{(x.isOrganizer || x.is_organizer) ? "Organizer" : "Make organizer"}</button></Td>
              </tr>
            ))}
            {!loading && list.length === 0 && <tr><td colSpan={8} style={{ color: C.slate }} className="text-center text-[13px] py-10">No attendees match.</td></tr>}
          </tbody>
        </TableCard>
      </div>
      {editing && <AttendeeEditSheet attendee={editing} allGroups={allGroups} sessions={sessions} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} onDelete={me && editing.email === me.email ? null : () => removePeople([editing.email])} />}
    </>
  );
}


/* ---- Live polls: console layout + projector ("Present") mode ---- */
function PollPublisher({ poll }) {
  // Headless: while a poll is open, keeps aggregated results flowing to attendees (live mode).
  const [responses, setResponses] = useState([]);
  const last = useRef("");
  useEffect(() => api.subscribePollResponses(poll.id, setResponses), [poll.id]);
  const results = useMemo(() => aggregatePoll(poll, responses), [poll, responses]);
  useEffect(() => {
    if (poll.resultsMode !== "live") return;
    const sig = JSON.stringify(results);
    if (sig === last.current) return;
    const t = setTimeout(() => { last.current = sig; api.publishPollResults(poll.id, results).catch(() => {}); }, 2500);
    return () => clearTimeout(t);
  }, [results, poll.resultsMode, poll.id]);
  return null;
}

function BigResults({ poll, results, dark, scale = 1 }) {
  const fg = dark ? "#FFFFFF" : C.navy;
  const muted = dark ? "#9FB3CF" : C.slate;
  const track = dark ? "rgba(255,255,255,0.10)" : C.bg;
  const total = results?.total || 0;
  const fs = (n) => Math.round(n * scale);
  const footer = <p style={{ color: muted, fontSize: fs(14) }} className="mt-5 text-center">{total} response{total !== 1 ? "s" : ""}</p>;

  if (poll.kind === "choice") {
    const opts = poll.options || [];
    const max = Math.max(1, ...opts.map((o) => results?.counts?.[o.id] || 0));
    return (
      <div>
        <div style={{ gap: fs(14) }} className="flex flex-col">
          {opts.map((o, i) => {
            const n = results?.counts?.[o.id] || 0;
            const pct = total ? Math.round((n / total) * 100) : 0;
            const lead = n > 0 && n === max;
            const col = dark ? ["#3D9BE9", "#5EE0A8", "#FFC46B", "#C4A8FF", "#6CB8FF", "#FF8A80"][i % 6] : CLOUD_COLORS[i % CLOUD_COLORS.length];
            return (
              <div key={o.id}>
                <div className="flex items-baseline justify-between gap-4">
                  <span style={{ color: fg, fontSize: fs(17), fontWeight: lead ? 700 : 500 }}>{o.label}</span>
                  <span style={{ color: fg, fontSize: fs(17), fontWeight: 700 }}>{pct}% <span style={{ color: muted, fontWeight: 500, fontSize: fs(13) }}>({n})</span></span>
                </div>
                <div style={{ background: track, height: fs(18), borderRadius: 99 }} className="mt-1.5 overflow-hidden"><div style={{ width: `${pct}%`, background: col, height: "100%", borderRadius: 99, transition: "width .6s ease" }} /></div>
              </div>
            );
          })}
        </div>
        {footer}
      </div>
    );
  }
  if (poll.kind === "wordcloud") {
    const words = results?.words || [];
    const mx = Math.max(1, ...words.map((x) => x.n));
    return (
      <div>
        {words.length === 0 ? <p style={{ color: muted, fontSize: fs(16) }} className="text-center py-8">Waiting for answers…</p> : (
          <div className="flex flex-wrap items-center justify-center" style={{ columnGap: fs(22), rowGap: fs(8) }}>
            {words.map((x, i) => <span key={x.w} style={{ fontSize: fs(18) + Math.round((x.n / mx) * fs(64)), color: dark ? ["#6CB8FF", "#FFFFFF", "#5EE0A8", "#C4A8FF", "#FFC46B", "#9FD0F5"][i % 6] : CLOUD_COLORS[i % CLOUD_COLORS.length], fontWeight: x.n === mx ? 800 : 600, lineHeight: 1.1 }}>{x.w}</span>)}
          </div>
        )}
        {footer}
      </div>
    );
  }
  if (poll.kind === "stars") {
    const avg = results?.avg || 0;
    const dmax = Math.max(1, ...[1, 2, 3, 4, 5].map((n) => results?.dist?.[n] || 0));
    return (
      <div>
        <div className="text-center">
          <p style={{ color: fg, fontSize: fs(64), fontWeight: 800, lineHeight: 1 }}>{avg.toFixed(1)}<span style={{ color: muted, fontSize: fs(22), fontWeight: 600 }}> / 5</span></p>
          <div className="flex justify-center gap-1.5 mt-3">{[1, 2, 3, 4, 5].map((n) => <Star key={n} size={fs(30)} color={C.amber} fill={avg >= n - 0.25 ? C.amber : "none"} />)}</div>
        </div>
        <div style={{ gap: fs(8) }} className="flex flex-col mt-6">
          {[5, 4, 3, 2, 1].map((n) => {
            const c = results?.dist?.[n] || 0;
            return (
              <div key={n} className="flex items-center gap-3">
                <span style={{ color: fg, fontSize: fs(15), width: fs(34) }}>{n} ★</span>
                <div style={{ background: track, height: fs(14), borderRadius: 99 }} className="flex-1 overflow-hidden"><div style={{ width: `${(c / dmax) * 100}%`, background: C.amber, height: "100%", borderRadius: 99, transition: "width .6s ease" }} /></div>
                <span style={{ color: muted, fontSize: fs(14), width: fs(34) }} className="text-right">{c}</span>
              </div>
            );
          })}
        </div>
        {footer}
      </div>
    );
  }
  const up = results?.up || 0, down = results?.down || 0;
  return (
    <div>
      <div className="grid grid-cols-2 gap-6 text-center">
        <div style={{ background: C.green + (dark ? "33" : "14"), borderRadius: 24 }} className="py-8"><p style={{ fontSize: fs(48) }}>👍</p><p style={{ color: fg, fontSize: fs(56), fontWeight: 800, lineHeight: 1.1 }}>{up}</p><p style={{ color: muted, fontSize: fs(14) }}>{total ? Math.round((up / total) * 100) : 0}%</p></div>
        <div style={{ background: "#C0342C" + (dark ? "33" : "14"), borderRadius: 24 }} className="py-8"><p style={{ fontSize: fs(48) }}>👎</p><p style={{ color: fg, fontSize: fs(56), fontWeight: 800, lineHeight: 1.1 }}>{down}</p><p style={{ color: muted, fontSize: fs(14) }}>{total ? Math.round((down / total) * 100) : 0}%</p></div>
      </div>
      {footer}
    </div>
  );
}

const PresentWinCtx = createContext(null);

// Opens the presenter in its OWN browser window (drag it to the projector) while the console stays usable.
// The popup shares this app's live data, so it updates in real time. If the browser blocks popups,
// it falls back to a full-screen overlay in this window.
function PresentWindow({ children, onClose, title = "RIB Uplift – Presenter" }) {
  const [pw, setPw] = useState(null);
  const [blocked, setBlocked] = useState(false);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    let w = null;
    try { w = window.open("", "uplift-presenter", "popup=yes,width=1280,height=720,left=80,top=60"); } catch {}
    if (!w) { setBlocked(true); return; }
    w.document.head.innerHTML = "";
    w.document.body.innerHTML = "";
    document.querySelectorAll('style, link[rel="stylesheet"]').forEach((n) => {
      const c = n.cloneNode(true);
      if (n.href) c.setAttribute("href", n.href);
      w.document.head.appendChild(c);
    });
    w.document.title = title;
    w.document.body.style.margin = "0";
    const mount = w.document.createElement("div");
    mount.id = "root";
    w.document.body.appendChild(mount);
    setPw({ w, mount });
    const onHide = () => closeRef.current();
    w.addEventListener("pagehide", onHide);
    const t = setInterval(() => { if (w.closed) { clearInterval(t); closeRef.current(); } }, 700);
    try { w.focus(); } catch {}
    return () => { clearInterval(t); try { w.removeEventListener("pagehide", onHide); w.close(); } catch {} };
  }, []);
  if (blocked) return <PresentWinCtx.Provider value={null}>{children}</PresentWinCtx.Provider>;
  if (!pw) return null;
  return createPortal(<PresentWinCtx.Provider value={pw.w}>{children}</PresentWinCtx.Provider>, pw.mount);
}

function PollPresent({ poll, results, label, onClose, onToggleStatus, busy }) {
  const { eventConfig } = useContent();
  const pwin = useContext(PresentWinCtx) || window;
  useEffect(() => {
    const h = (e) => { if (e.key === "Escape") onClose(); };
    pwin.addEventListener("keydown", h);
    return () => pwin.removeEventListener("keydown", h);
  }, [onClose, pwin]);
  const open = poll.status === "open";
  return (
    <div className="fixed inset-0 z-[90] flex flex-col" style={{ background: "linear-gradient(160deg,#0A1D37 0%,#0B3A6B 100%)", fontFamily: APP_FONT }}>
      <div className="flex items-center justify-between px-12 pt-8">
        <div>
          <p style={{ color: "#8FB4E3" }} className="text-[14px] font-bold uppercase tracking-[0.16em]">RIB Uplift 2027 · Live poll</p>
          <p style={{ color: "#9FB3CF" }} className="text-[14px] mt-1">{label}</p>
        </div>
        <div className="flex items-center gap-3">
          <span style={{ background: open ? C.green : "#4B5B73" }} className="text-white text-[12px] font-bold rounded-full px-3 py-1.5 uppercase tracking-wide flex items-center gap-2">{open && <span className="inline-block w-2 h-2 rounded-full bg-white animate-pulse" />}{open ? "Voting open" : poll.status === "closed" ? "Voting closed" : "Draft"}</span>
          <button onClick={onToggleStatus} disabled={busy} style={{ borderColor: "rgba(255,255,255,0.4)" }} className="border text-white rounded-lg px-4 py-2 text-[13px] font-semibold disabled:opacity-50">{open ? "Close voting" : poll.status === "closed" ? "Reopen voting" : "Open voting"}</button>
          <button onClick={onClose} style={{ borderColor: "rgba(255,255,255,0.4)" }} className="border text-white rounded-lg px-4 py-2 text-[13px] font-semibold flex items-center gap-1.5"><X size={15} /> Exit (Esc)</button>
        </div>
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto flex flex-col items-center px-12 py-8">
        <div className="w-full max-w-[1100px] my-auto">
          <h1 className="text-white text-center font-extrabold mb-10" style={{ fontSize: "clamp(30px,4.2vw,60px)", lineHeight: 1.15 }}>{poll.question}</h1>
          <BigResults poll={poll} results={results} dark scale={1.6} />
        </div>
      </div>
      <p style={{ color: "#8FB4E3" }} className="text-center text-[16px] pb-8">Take part in the RIB Uplift app → <span className="text-white font-bold">Live</span>{eventConfig.hotelName ? "" : ""}</p>
    </div>
  );
}

function PollStage({ poll, sessions, days, onEdit, onDeleted, onPresent }) {
  const [responses, setResponses] = useState([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => api.subscribePollResponses(poll.id, setResponses), [poll.id]);
  const results = useMemo(() => aggregatePoll(poll, responses), [poll, responses]);
  const act = async (fn) => { setBusy(true); try { await fn(); } catch { alert("That didn't go through — check your connection."); } setBusy(false); };
  const open = () => act(() => api.setPollStatus(poll.id, "open"));
  const close = () => act(() => api.setPollStatus(poll.id, "closed", poll.resultsMode === "hidden" ? undefined : results));
  const remove = () => { if (window.confirm("Delete this poll and all its responses?")) act(async () => { await api.deletePoll(poll.id); onDeleted(); }); };
  const statusColor = poll.status === "open" ? C.green : poll.status === "closed" ? C.slate : C.amber;
  const label = sessionLabelFor(sessions, days, poll.sessionId);
  const modeText = { live: "Attendees see results live", afterClose: "Attendees see results after you close the poll", hidden: "Results are hidden from attendees" }[poll.resultsMode] || "";
  return (
    <div className="flex-1 overflow-y-auto px-8 py-6">
      <div style={{ borderColor: C.cloud }} className="bg-white border rounded-2xl p-7 max-w-[900px]">
        <div className="flex items-center gap-3 mb-3 flex-wrap">
          <span style={{ background: statusColor + "18", color: statusColor }} className="text-[11px] font-bold rounded-full px-2.5 py-1 uppercase tracking-wide">{poll.status}</span>
          <span style={{ color: C.slate }} className="text-[12.5px]">{POLL_KINDS.find((k) => k[0] === poll.kind)?.[1]} · {label}</span>
          <div className="flex-1" />
          <button onClick={() => onPresent(poll.id)} style={{ background: C.navy }} className={btnPrimary()}><Radio size={14} /> Present in new window</button>
          {poll.status !== "open" && <button onClick={open} disabled={busy} style={{ background: C.green }} className={btnPrimary()}>{poll.status === "closed" ? "Reopen" : "Open poll"}</button>}
          {poll.status === "open" && <button onClick={close} disabled={busy} style={{ background: C.amber }} className={btnPrimary()}>Close poll</button>}
          {poll.status !== "open" && <button onClick={onEdit} title="Edit" style={{ borderColor: C.cloud }} className="border rounded-lg p-2"><Edit3 size={15} color={C.slate} /></button>}
          {poll.status !== "open" && <button onClick={remove} title="Delete" style={{ borderColor: C.cloud }} className="border rounded-lg p-2"><Trash2 size={15} color="#C0342C" /></button>}
        </div>
        <h2 style={{ color: C.navy }} className="font-bold text-[24px] leading-snug mb-1">{poll.question}</h2>
        <p style={{ color: C.slate }} className="text-[12.5px] mb-6">{modeText}</p>
        <BigResults poll={poll} results={results} scale={1.1} />
      </div>
    </div>
  );
}

function PollPresenter({ poll, onClose }) {
  const { sessions, days } = useContent();
  const [responses, setResponses] = useState([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => (poll ? api.subscribePollResponses(poll.id, setResponses) : undefined), [poll?.id]);
  const results = useMemo(() => (poll ? aggregatePoll(poll, responses) : null), [poll, responses]);
  if (!poll) return null;
  const toggle = async () => {
    setBusy(true);
    try { poll.status === "open" ? await api.setPollStatus(poll.id, "closed", poll.resultsMode === "hidden" ? undefined : results) : await api.setPollStatus(poll.id, "open"); } catch { alert("That didn't go through — check your connection."); }
    setBusy(false);
  };
  return <PollPresent poll={poll} results={results} label={sessionLabelFor(sessions, days, poll.sessionId)} onClose={onClose} onToggleStatus={toggle} busy={busy} />;
}

function QAPresenter({ sessionId, startId, answered, markAnswered, onClose }) {
  const { sessions, days } = useContent();
  const [qa, setQa] = useState([]);
  const load = useCallback(async () => { try { setQa(await api.getQuestions(sessionId)); } catch {} }, [sessionId]);
  useEffect(() => {
    load();
    const unsub = api.subscribeQuestions(sessionId, load);
    const t = setInterval(load, 6000);
    return () => { unsub && unsub(); clearInterval(t); };
  }, [sessionId, load]);
  const list = [...qa].filter((q) => !answered.has(q.id)).sort((x, y) => ((y.upvotes || []).length - (x.upvotes || []).length) || ((x.createdAt?.seconds || 0) - (y.createdAt?.seconds || 0)));
  return <QAPresent list={list} startId={startId || list[0]?.id} label={sessionLabelFor(sessions, days, sessionId)} onAnswered={(id) => markAnswered(id, true)} onClose={onClose} />;
}

function ConsolePolls({ user, polls, onPresent }) {
  const { sessions, days } = useContent();
  const [editing, setEditing] = useState(undefined);
  const [selectedId, setSelectedId] = useState(null);
  const list = polls || [];
  const selected = list.find((p) => p.id === selectedId) || list.find((p) => p.status === "open") || list[0] || null;
  const groups = {};
  list.forEach((p) => { (groups[p.sessionId] = groups[p.sessionId] || []).push(p); });
  const order = Object.keys(groups).sort((x, y) => (x === EVENT_SESSION_ID ? -1 : y === EVENT_SESSION_ID ? 1 : sessionLabelFor(sessions, days, x).localeCompare(sessionLabelFor(sessions, days, y))));
  const dot = (s) => (s === "open" ? C.green : s === "closed" ? C.slate : C.amber);
  return (
    <>
      <PageHeader title="Live polls" subtitle="Run polls in sessions and show the results on the big screen.">
        <button onClick={() => setEditing(null)} style={{ background: C.blue }} className={btnPrimary()}><Plus size={14} /> New poll</button>
      </PageHeader>
      <div className="flex-1 min-h-0 flex" style={{ background: C.bg }}>
        <div style={{ borderColor: C.cloud, width: 380 }} className="border-r bg-white overflow-y-auto flex-shrink-0 px-4 py-4">
          {polls === null && <p style={{ color: C.slate }} className="text-[13px] text-center py-6">Loading…</p>}
          {polls && list.length === 0 && <p style={{ color: C.slate }} className="text-[13px] text-center py-8 px-4">No polls yet. Create one, then open it when you are ready for attendees to answer.</p>}
          {order.map((sid) => (
            <div key={sid} className="mb-5">
              <p style={{ color: C.slate }} className="text-[10.5px] font-bold uppercase tracking-wide mb-1.5 px-1">{sessionLabelFor(sessions, days, sid)}</p>
              <div className="space-y-1.5">
                {groups[sid].sort((x, y) => (x.createdAtMs || 0) - (y.createdAtMs || 0)).map((p) => {
                  const Icon = POLL_KIND_ICON[p.kind] || BarChart3; const on = selected && selected.id === p.id;
                  return (
                    <button key={p.id} onClick={() => setSelectedId(p.id)} style={{ borderColor: on ? C.blue : C.cloud, background: on ? C.blue + "0D" : C.white }} className="w-full border rounded-xl px-3 py-2.5 text-left flex items-start gap-2.5">
                      <Icon size={15} color={C.blue} className="mt-0.5 flex-shrink-0" />
                      <span style={{ color: C.navy }} className="text-[13px] font-semibold flex-1 line-clamp-2">{p.question}</span>
                      <span title={p.status} style={{ background: dot(p.status) }} className="w-2.5 h-2.5 rounded-full mt-1.5 flex-shrink-0" />
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
        {selected
          ? <PollStage key={selected.id} poll={selected} sessions={sessions} days={days} onEdit={() => setEditing(selected)} onDeleted={() => setSelectedId(null)} onPresent={onPresent} />
          : <div className="flex-1 flex items-center justify-center"><p style={{ color: C.slate }} className="text-[13px]">Select or create a poll.</p></div>}
      </div>
      {editing !== undefined && <PollForm poll={editing} sessions={sessions} days={days} user={user} onClose={() => setEditing(undefined)} />}
    </>
  );
}

function ConsoleAnnouncements({ user, announcements, refresh }) {
  const [text, setText] = useState("");
  const [title, setTitle] = useState("");
  const [posting, setPosting] = useState(false);
  const [confirmId, setConfirmId] = useState(null);
  const post = async () => {
    if (!title.trim() || !text.trim()) return;
    setPosting(true);
    try { await api.postAnnouncement({ title: title.trim(), body: text.trim(), author: user.name }); setTitle(""); setText(""); await refresh(); } catch {}
    setPosting(false);
  };
  const remove = async (id) => { try { await api.deleteAnnouncement(id); await refresh(); } catch {} setConfirmId(null); };
  const when = (ts) => { const d = new Date(ts); return `${fmtDate(d.toISOString().slice(0, 10), "short")} · ${d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`; };
  return (
    <>
      <PageHeader title="Announcements" subtitle="Posted to the Home screen of every attendee." />
      <div className="flex-1 min-h-0 flex" style={{ background: C.bg }}>
        <div className="flex-1 min-w-0 overflow-y-auto px-8 py-6">
          <div style={{ borderColor: C.blue }} className="bg-white border-2 rounded-2xl p-5 max-w-[720px]">
            <p style={{ color: C.blue }} className="text-[11px] font-bold uppercase tracking-wide mb-3">New announcement</p>
            <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title" style={{ borderColor: C.cloud }} className="w-full border rounded-lg px-3 py-2.5 text-[14px] mb-3 outline-none" />
            <RichEditor value={text} onChange={setText} rows={10} placeholder="Message — select text, then use B, I or a color. Leave a blank line between paragraphs." />
            <button onClick={post} disabled={posting || !title.trim() || !text.trim()} style={{ background: C.blue }} className={btnPrimary("mt-1")}>{posting ? "Posting…" : "Post announcement"}</button>
          </div>
        </div>
        <div style={{ borderColor: C.cloud, width: 460 }} className="border-l bg-white overflow-y-auto flex-shrink-0 px-6 py-6">
          <p style={{ color: C.slate }} className="text-[11px] font-bold uppercase tracking-wide mb-3">Posted ({announcements.length})</p>
          {announcements.length === 0 && <p style={{ color: C.slate }} className="text-[13px]">No announcements yet.</p>}
          <div className="space-y-3">
            {announcements.map((n) => (
              <div key={n.id} style={{ borderColor: confirmId === n.id ? "#C0342C" : C.cloud }} className="border rounded-xl p-4">
                <div className="flex items-center gap-2 mb-1">
                  <p style={{ color: C.slate }} className="text-[11.5px]">{n.author} · {when(n.timestamp)}</p>
                  {confirmId !== n.id && <button onClick={() => setConfirmId(n.id)} className="ml-auto"><Trash2 size={14} color="#C0342C" /></button>}
                </div>
                <p style={{ color: C.navy }} className="font-bold text-[14px]">{n.title}</p>
                <RichText text={n.body} style={{ color: C.slate }} className="text-[13px] mt-1 leading-relaxed" />
                {confirmId === n.id && (
                  <div className="mt-3 flex items-center justify-between">
                    <span style={{ color: "#C0342C" }} className="text-[12px] font-medium">Delete this announcement?</span>
                    <span className="flex gap-2"><button onClick={() => setConfirmId(null)} style={{ color: C.slate }} className="text-[12px] font-semibold px-2">Cancel</button><button onClick={() => remove(n.id)} style={{ background: "#C0342C" }} className="text-white text-[12px] font-semibold rounded-lg px-3 py-1.5">Delete</button></span>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}


/* ---- Live Q&A: moderation + on-screen presenter ---- */
const QA_ANSWERED_KEY = "uplift_qa_answered";
function loadAnswered() { try { return new Set(JSON.parse(localStorage.getItem(QA_ANSWERED_KEY) || "[]")); } catch { return new Set(); } }
function saveAnswered(set) { try { localStorage.setItem(QA_ANSWERED_KEY, JSON.stringify([...set])); } catch {} }
const qaTime = (q) => { const ms = (q.createdAt?.seconds || 0) * 1000; return ms ? new Date(ms).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }) : ""; };

function QAPresent({ list, startId, label, onAnswered, onClose }) {
  const [curId, setCurId] = useState(startId);
  const [names, setNames] = useState(true);
  const pwin = useContext(PresentWinCtx) || window;
  const idx = Math.max(0, list.findIndex((q) => q.id === curId));
  const cur = list[idx];
  const go = (d) => { const n = list[Math.min(list.length - 1, Math.max(0, idx + d))]; if (n) setCurId(n.id); };
  useEffect(() => {
    const h = (e) => { if (e.key === "Escape") onClose(); else if (e.key === "ArrowRight") go(1); else if (e.key === "ArrowLeft") go(-1); };
    pwin.addEventListener("keydown", h);
    return () => pwin.removeEventListener("keydown", h);
  });
  const btn = { borderColor: "rgba(255,255,255,0.4)" };
  return (
    <div className="fixed inset-0 z-[90] flex flex-col" style={{ background: "linear-gradient(160deg,#0A1D37 0%,#0B3A6B 100%)", fontFamily: APP_FONT }}>
      <div className="flex items-center justify-between px-12 pt-8 gap-4">
        <div className="min-w-0">
          <p style={{ color: "#8FB4E3" }} className="text-[14px] font-bold uppercase tracking-[0.16em]">RIB Uplift 2027 · Live Q&A</p>
          <p style={{ color: "#9FB3CF" }} className="text-[14px] mt-1 truncate">{label}</p>
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          <button onClick={() => setNames((v) => !v)} style={btn} className="border text-white rounded-lg px-3.5 py-2 text-[13px] font-semibold">Names: {names ? "on" : "off"}</button>
          <button onClick={() => go(-1)} disabled={idx === 0} style={btn} className="border text-white rounded-lg px-3.5 py-2 text-[13px] font-semibold disabled:opacity-40"><ChevronLeft size={15} /></button>
          <button onClick={() => go(1)} disabled={idx >= list.length - 1} style={btn} className="border text-white rounded-lg px-3.5 py-2 text-[13px] font-semibold disabled:opacity-40"><ChevronRight size={15} /></button>
          {cur && <button onClick={() => { const nxt = list[idx + 1] || list[idx - 1]; onAnswered(cur.id); setCurId(nxt ? nxt.id : null); }} style={{ background: C.green }} className="text-white rounded-lg px-3.5 py-2 text-[13px] font-semibold flex items-center gap-1.5"><Check size={14} /> Answered, next</button>}
          <button onClick={onClose} style={btn} className="border text-white rounded-lg px-3.5 py-2 text-[13px] font-semibold flex items-center gap-1.5"><X size={15} /> Exit (Esc)</button>
        </div>
      </div>
      <div className="flex-1 min-h-0 flex flex-col items-center justify-center px-16 py-6">
        {!cur ? (
          <p className="text-white text-center font-bold" style={{ fontSize: "clamp(28px,3.6vw,52px)" }}>No open questions right now.<br /><span style={{ color: "#8FB4E3", fontSize: "0.5em", fontWeight: 500 }}>Ask yours in the RIB Uplift app → Live</span></p>
        ) : (
          <div className="w-full max-w-[1200px] text-center">
            <p className="text-white font-extrabold" style={{ fontSize: "clamp(30px,4.4vw,64px)", lineHeight: 1.2 }}>“{cur.question}”</p>
            <p style={{ color: "#9FB3CF" }} className="mt-8 text-[22px] flex items-center justify-center gap-5">
              {names && <span className="font-semibold text-white">{cur.name || cur.attendee_name || "Anonymous"}</span>}
              <span className="flex items-center gap-2"><ThumbsUp size={20} /> {(cur.upvotes || []).length}</span>
            </p>
          </div>
        )}
      </div>
      <div className="px-12 pb-8">
        {list.length > 1 && <p style={{ color: "#8FB4E3" }} className="text-[12px] font-bold uppercase tracking-wide mb-2">Up next · {idx + 1} of {list.length}</p>}
        <div className="flex gap-3 overflow-x-auto">
          {list.map((q, i) => i === idx ? null : (
            <button key={q.id} onClick={() => setCurId(q.id)} style={{ background: "rgba(255,255,255,0.08)", minWidth: 260, maxWidth: 320 }} className="rounded-xl px-4 py-3 text-left flex-shrink-0">
              <p className="text-white text-[14px] line-clamp-2">{q.question}</p>
              <p style={{ color: "#9FB3CF" }} className="text-[12px] mt-1.5 flex items-center gap-1.5"><ThumbsUp size={12} /> {(q.upvotes || []).length}</p>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function ConsoleQA({ answered, markAnswered, onPresent }) {
  const { sessions, days } = useContent();
  const [allQs, setAllQs] = useState(null);
  const [sessionId, setSessionId] = useState(null);
  const [qa, setQa] = useState([]);
  const [loading, setLoading] = useState(false);
  const [sort, setSort] = useState("votes");
  const [showAnswered, setShowAnswered] = useState(false);

  useEffect(() => (typeof api.subscribeAllQuestions === "function" ? api.subscribeAllQuestions(setAllQs) : undefined), []);

  const counts = {};
  (allQs || []).forEach((q) => { counts[q.sessionId] = (counts[q.sessionId] || 0) + 1; });
  const withQs = Object.keys(counts).sort((x, y) => counts[y] - counts[x]);
  const activeId = sessionId || withQs[0] || EVENT_SESSION_ID;

  const loadQa = useCallback(async () => { try { setQa(await api.getQuestions(activeId)); } catch {} setLoading(false); }, [activeId]);
  useEffect(() => {
    setLoading(true); setQa([]);
    loadQa();
    const unsub = api.subscribeQuestions(activeId, loadQa);
    const t = setInterval(loadQa, 8000); // picks up new upvotes too
    return () => { unsub && unsub(); clearInterval(t); };
  }, [activeId, loadQa]);

  const remove = async (q) => {
    if (!window.confirm("Delete this question for everyone?")) return;
    try { await api.deleteQuestion(q.id); await loadQa(); } catch { alert(typeof api.deleteQuestion !== "function" ? "Deleting needs qa_delete_function.js pasted into src/api.js." : "Couldn't delete - check your connection and that the latest firestore.rules are published."); }
  };
  const sorted = [...qa].sort((x, y) => sort === "votes" ? ((y.upvotes || []).length - (x.upvotes || []).length) || ((x.createdAt?.seconds || 0) - (y.createdAt?.seconds || 0)) : (y.createdAt?.seconds || 0) - (x.createdAt?.seconds || 0));
  const open = sorted.filter((q) => !answered.has(q.id));
  const shown = showAnswered ? sorted : open;
  const label = sessionLabelFor(sessions, days, activeId);
  const pickable = [...sessions].filter((s) => s.track !== "Social").sort((x, y) => (x.date + x.start).localeCompare(y.date + y.start));

  return (
    <>
      <PageHeader title="Live Q&A" subtitle="Moderate attendee questions and show them on the big screen.">
        <button onClick={() => onPresent({ type: "qa", sessionId: activeId, startId: null })} style={{ background: C.navy }} className={btnPrimary()}><Radio size={14} /> Present in new window</button>
      </PageHeader>
      <div className="flex-1 min-h-0 flex" style={{ background: C.bg }}>
        <div style={{ borderColor: C.cloud, width: 380 }} className="border-r bg-white overflow-y-auto flex-shrink-0 px-4 py-4">
          <p style={{ color: C.slate }} className="text-[10.5px] font-bold uppercase tracking-wide mb-1.5 px-1">Sessions with questions</p>
          {allQs === null && typeof api.subscribeAllQuestions === "function" && <p style={{ color: C.slate }} className="text-[12.5px] px-1 mb-3">Loading…</p>}
          {allQs !== null && withQs.length === 0 && <p style={{ color: C.slate }} className="text-[12.5px] px-1 mb-3">No questions asked yet.</p>}
          <div className="space-y-1.5 mb-5">
            {withQs.map((sid) => {
              const on = sid === activeId;
              return (
                <button key={sid} onClick={() => setSessionId(sid)} style={{ borderColor: on ? C.blue : C.cloud, background: on ? C.blue + "0D" : C.white }} className="w-full border rounded-xl px-3 py-2.5 text-left flex items-start gap-2.5">
                  <span style={{ color: C.navy }} className="text-[12.5px] font-semibold flex-1 line-clamp-2">{sessionLabelFor(sessions, days, sid)}</span>
                  <span style={{ background: C.blue, color: "#fff" }} className="text-[11px] font-bold rounded-full px-2 py-0.5 flex-shrink-0">{counts[sid]}</span>
                </button>
              );
            })}
          </div>
          <p style={{ color: C.slate }} className="text-[10.5px] font-bold uppercase tracking-wide mb-1.5 px-1">Open another session</p>
          <select value={activeId} onChange={(e) => setSessionId(e.target.value)} style={{ borderColor: C.cloud }} className="w-full border rounded-lg px-2.5 py-2 text-[12.5px] bg-white outline-none">
            <option value={EVENT_SESSION_ID}>Whole event</option>
            {pickable.map((s) => <option key={s.id} value={s.id}>{dayInfo(days, s.day).label} · {s.start} — {s.title}</option>)}
          </select>
        </div>
        <div className="flex-1 min-w-0 overflow-y-auto px-8 py-6">
          <div className="max-w-[860px]">
            <div className="flex items-center gap-3 mb-4 flex-wrap">
              <h2 style={{ color: C.navy }} className="font-bold text-[18px] flex-1 min-w-0">{label}</h2>
              <span style={{ color: C.slate }} className="text-[12.5px]">{open.length} open · {qa.filter((q) => answered.has(q.id)).length} answered</span>
              <GroupChip label="Most votes" active={sort === "votes"} onClick={() => setSort("votes")} />
              <GroupChip label="Newest" active={sort === "new"} onClick={() => setSort("new")} />
              <label style={{ color: C.slate }} className="text-[12.5px] flex items-center gap-1.5 cursor-pointer"><input type="checkbox" checked={showAnswered} onChange={(e) => setShowAnswered(e.target.checked)} /> Show answered</label>
            </div>
            {loading && qa.length === 0 && <p style={{ color: C.slate }} className="text-[13px] py-6">Loading…</p>}
            {!loading && shown.length === 0 && <p style={{ color: C.slate }} className="text-[13px] py-8 text-center">{qa.length ? "All questions are answered." : "No questions for this session yet."}</p>}
            <div className="space-y-3">
              {shown.map((q) => {
                const done = answered.has(q.id);
                return (
                  <div key={q.id} style={{ borderColor: C.cloud, opacity: done ? 0.6 : 1 }} className="bg-white border rounded-2xl p-5 flex gap-4">
                    <div className="flex flex-col items-center flex-shrink-0 w-12"><ThumbsUp size={16} color={C.blue} /><span style={{ color: C.navy }} className="text-[18px] font-bold mt-1">{(q.upvotes || []).length}</span></div>
                    <div className="min-w-0 flex-1">
                      <p style={{ color: C.navy }} className="text-[15.5px] font-semibold leading-snug">{q.question}</p>
                      <p style={{ color: C.slate }} className="text-[12px] mt-1.5">{q.name || q.attendee_name || "Unknown"} · {qaTime(q)}</p>
                      <div className="flex gap-2 mt-3 flex-wrap">
                        <button onClick={() => onPresent({ type: "qa", sessionId: activeId, startId: q.id })} style={{ background: C.navy }} className="text-white rounded-lg px-3 py-1.5 text-[12px] font-semibold flex items-center gap-1.5"><Radio size={12} /> Show on screen</button>
                        <button onClick={() => markAnswered(q.id, !done)} style={{ borderColor: C.cloud, color: done ? C.slate : C.green }} className="border rounded-lg px-3 py-1.5 text-[12px] font-semibold flex items-center gap-1.5"><Check size={12} /> {done ? "Mark as open" : "Mark answered"}</button>
                        <button onClick={() => remove(q)} style={{ borderColor: C.cloud, color: "#C0342C" }} className="border rounded-lg px-3 py-1.5 text-[12px] font-semibold flex items-center gap-1.5 ml-auto"><Trash2 size={12} /> Delete</button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
            <p style={{ color: C.slate }} className="text-[11.5px] mt-5 leading-snug">“Answered” is remembered in this browser only and just hides the question from your list and the big-screen view. Attendees still see it in the app. Use Delete to remove a question for everyone.</p>
          </div>
        </div>
      </div>
    </>
  );
}

function ConsoleMessages({ user }) {
  const [thread, setThread] = useState(null);
  return (
    <div className="flex-1 min-h-0 flex" style={{ background: C.bg }}>
      <div style={{ borderColor: C.cloud, width: 380 }} className="border-r bg-white flex flex-col min-h-0 flex-shrink-0">
        <OrganizerInboxView user={user} onOpenThread={(email, name) => setThread({ email, name })} />
      </div>
      <div className="flex-1 min-w-0 flex flex-col min-h-0 bg-white">
        {thread
          ? <MessageThread key={thread.email} user={user} threadEmail={thread.email} threadTitle={thread.name} />
          : <div className="flex-1 flex items-center justify-center"><p style={{ color: C.slate }} className="text-[13px]">Select a conversation to reply.</p></div>}
      </div>
    </div>
  );
}

function AdminConsole({ user, announcements, refreshAnnouncements, onSwitchToApp, onLogout, onSelfChange }) {
  const [sec, setSec] = useState("overview");
  const [polls, setPolls] = useState(null);
  useEffect(() => api.subscribeAllPolls(setPolls), []);
  const openPollCount = (polls || []).filter((p) => p.status === "open").length;
  const [present, setPresent] = useState(null); // { type: "poll", pollId } | { type: "qa", sessionId, startId }
  const [answered, setAnswered] = useState(loadAnswered);
  const markAnswered = (id, on = true) => setAnswered((s) => { const n = new Set(s); on ? n.add(id) : n.delete(id); saveAnswered(n); return n; });
  const items = [
    { id: "overview", label: "Overview", icon: LayoutDashboard },
    { id: "agenda", label: "Agenda", icon: CalendarDays },
    { id: "speakers", label: "Speakers", icon: Mic2 },
    { id: "attendees", label: "Attendees & Groups", icon: Users },
    { id: "venue", label: "Venue & Map", icon: MapPin },
    { id: "guide", label: "Event Guide", icon: BookOpen },
    { id: "polls", label: "Live polls", icon: BarChart3 },
    { id: "qa", label: "Live Q&A", icon: HelpCircle },
    { id: "announcements", label: "Announcements", icon: Megaphone },
    { id: "messages", label: "Messages", icon: MessageCircle },
  ];
  const title = items.find((i) => i.id === sec)?.label;
  return (
    <DrawerCtx.Provider value={true}>
      <div className="fixed inset-0 flex" style={{ background: C.bg, fontFamily: APP_FONT }}>
        <aside style={{ background: C.navy, width: 252 }} className="flex-shrink-0 flex flex-col">
          <div className="px-5 pt-6 pb-5">
            <p className="text-white font-bold text-[17px] leading-tight">RIB Uplift</p>
            <p style={{ color: "#8FB4E3" }} className="text-[11px] font-semibold uppercase tracking-[0.14em] mt-1">Admin console</p>
          </div>
          <nav className="flex-1 overflow-y-auto px-3 space-y-0.5">
            {items.map((it) => {
              const Icon = it.icon; const active = sec === it.id;
              return (
                <button key={it.id} onClick={() => setSec(it.id)} style={{ background: active ? "rgba(255,255,255,0.12)" : "transparent", color: active ? "#fff" : "#B9C4D6" }} className="w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-[13.5px] font-semibold text-left hover:bg-white/10">
                  <Icon size={17} />{it.label}
                </button>
              );
            })}
          </nav>
          <div style={{ borderColor: "rgba(255,255,255,0.12)" }} className="border-t px-4 py-4 space-y-2">
            <button onClick={onSwitchToApp} title="Opens the attendee app in a separate window, live" style={{ borderColor: "rgba(255,255,255,0.3)" }} className="w-full border rounded-lg px-3 py-2 text-white text-[12.5px] font-semibold flex items-center justify-center gap-2"><Smartphone size={14} /> View as attendee</button>
            <div className="flex items-center justify-between gap-2">
              <p style={{ color: "#B9C4D6" }} className="text-[12px] truncate">{user.name}</p>
              <button onClick={onLogout} style={{ color: "#B9C4D6" }} className="text-[12px] font-semibold flex items-center gap-1 flex-shrink-0"><LogOut size={13} /> Sign out</button>
            </div>
          </div>
        </aside>
        <main className="flex-1 min-w-0 flex flex-col relative">
          {sec === "overview" && <><PageHeader title={`Welcome, ${(user.name || "").split(" ")[0] || "organizer"}`} subtitle="Here is where the event stands." /><ConsoleOverview user={user} setSec={setSec} openPollCount={openPollCount} announcements={announcements} /></>}
          {sec === "agenda" && <ConsoleAgenda />}
          {sec === "speakers" && <ConsoleSpeakers />}
          {sec === "attendees" && <ConsoleAttendees me={user} onSelfChange={onSelfChange} />}
          {sec === "guide" && <><PageHeader title="Event Guide" subtitle={`Edit the "Everything You Need to Know" page. Attendees see changes straight away.`} /><PanelFrame><GuideBuilderView user={user} wide /></PanelFrame></>}
          {sec === "venue" && <><PageHeader title="Venue & Map" subtitle="Hotel details, floor plans and location cards." /><VenueBuilderView user={user} wide /></>}
          {sec === "polls" && <ConsolePolls user={user} polls={polls} onPresent={(pollId) => setPresent({ type: "poll", pollId })} />}
          {sec === "qa" && <ConsoleQA answered={answered} markAnswered={markAnswered} onPresent={setPresent} />}
          {sec === "announcements" && <ConsoleAnnouncements user={user} announcements={announcements} refresh={refreshAnnouncements} />}
          {sec === "messages" && <><PageHeader title="Messages" subtitle="Conversations with attendees" /><ConsoleMessages user={user} /></>}
          {(polls || []).filter((p) => p.status === "open").map((p) => <PollPublisher key={p.id} poll={p} />)}
          {present && (
            <PresentWindow onClose={() => setPresent(null)}>
              {present.type === "poll"
                ? <PollPresenter poll={(polls || []).find((p) => p.id === present.pollId)} onClose={() => setPresent(null)} />
                : <QAPresenter sessionId={present.sessionId} startId={present.startId} answered={answered} markAnswered={markAnswered} onClose={() => setPresent(null)} />}
            </PresentWindow>
          )}
        </main>
      </div>
    </DrawerCtx.Provider>
  );
}

/* ---------------------------------------------------------------------- */
/*  ROOT APP                                                                */
/* ---------------------------------------------------------------------- */
export default function App() {
  useAppFont();
  const [authUser, setAuthUser] = useState(null);
  const [user, setUser] = useState(null);
  const [checking, setChecking] = useState(true);
  const [view, setView] = useState("home");
  const isDesktop = useIsDesktop();
  const [consoleMode, setConsoleMode] = useState(true);
  // The attendee preview window is this same app opened with ?view=attendee: always the phone-style app.
  const forcedAttendee = typeof window !== "undefined" && new URLSearchParams(window.location.search).get("view") === "attendee";
  const openAttendeePreview = () => {
    let w = null;
    try {
      const u = new URL(window.location.href);
      u.searchParams.set("view", "attendee");
      w = window.open(u.toString(), "uplift-attendee-preview", `popup=yes,width=430,height=900,left=${Math.max(0, window.screenX + 120)},top=${Math.max(0, window.screenY + 40)}`);
    } catch {}
    if (w) { try { w.focus(); } catch {} }
    else if (window.confirm("Your browser blocked the new window.\n\nTo open the attendee view in its own window, click the pop-up blocked icon in the address bar, choose \"Always allow pop-ups\" for this site, then click the button again.\n\nPress OK to switch THIS window to the attendee view instead, or Cancel to stay in the console.")) setConsoleMode(false);
  };
  const [itinerary, setItinerary] = useState([]);
  const [announcements, setAnnouncements] = useState([]);
  const [selectedSession, setSelectedSession] = useState(null);
  const [selectedSpeaker, setSelectedSpeaker] = useState(null);
  const [selectedThread, setSelectedThread] = useState(null);

  // Networking — live connection state, incoming requests and attendee chats.
  const [connDoc, setConnDoc] = useState({ connectedEmails: [], declinedEmails: [] });
  const [incomingEmails, setIncomingEmails] = useState([]);
  const [chats, setChats] = useState([]);
  const [netReady, setNetReady] = useState({ conn: false, inc: false, chats: false });
  const [networkTab, setNetworkTab] = useState("directory");
  const [selectedChat, setSelectedChat] = useState(null);
  const [toast, setToast] = useState(null);
  const [openPolls, setOpenPolls] = useState([]);
  const [liveSessionId, setLiveSessionId] = useState(null);
  const seenPolls = useRef(null);
  const seenIncoming = useRef(null);
  const seenUnread = useRef(null);

  // Content — sessions, speakers, days, venue spots, and event config all
  // live in Firestore and update in real time, so Builder edits show up
  // immediately for everyone with the app open.
  const [sessions, setSessions] = useState([]);
  const [speakers, setSpeakers] = useState([]);
  const [days, setDays] = useState([]);
  const [venueSpots, setVenueSpots] = useState([]);
  const [eventConfig, setEventConfig] = useState({});
  const [contentLoading, setContentLoading] = useState(true);

  const loadProfile = useCallback(async (email) => {
    const profile = await api.getAttendee(email);
    setUser(profile ? { ...profile, isOrganizer: profile.is_organizer ?? profile.isOrganizer } : null);
  }, []);

  useEffect(() => {
    (async () => {
      const u = await getCurrentUser();
      setAuthUser(u);
      if (u?.email) await loadProfile(u.email);
      setChecking(false);
    })();
    const sub = onAuthChange(async (u) => {
      setAuthUser(u);
      if (u?.email) await loadProfile(u.email); else setUser(null);
    });
    return () => sub();
  }, [loadProfile]);

  const loadItinerary = useCallback(async (email) => setItinerary(await api.getItinerary(email)), []);
  const loadAnnouncements = useCallback(async () => {
    const rows = await api.getAnnouncements();
    setAnnouncements(rows.map((r) => ({ ...r, timestamp: new Date(r.created_at).getTime() })));
  }, []);

  useEffect(() => {
    if (!user) return;
    loadItinerary(user.email);
    loadAnnouncements();
    const unsub = api.subscribeAnnouncements(loadAnnouncements);
    return unsub;
  }, [user, loadItinerary, loadAnnouncements]);

  useEffect(() => {
    if (!user) return;
    let loaded = { sessions: false, speakers: false, days: false, venueSpots: false, eventConfig: false };
    const checkDone = (key) => { loaded[key] = true; if (Object.values(loaded).every(Boolean)) setContentLoading(false); };

    const unsubSessions = api.subscribeSessions((rows) => { setSessions(rows); checkDone("sessions"); });
    const unsubSpeakers = api.subscribeSpeakers((rows) => { setSpeakers(rows); checkDone("speakers"); });
    const unsubDays = api.subscribeDays((rows) => { setDays(rows); checkDone("days"); });
    const unsubVenueSpots = api.subscribeVenueSpots((rows) => { setVenueSpots(rows); checkDone("venueSpots"); });
    const unsubEventConfig = api.subscribeEventConfig((cfg) => { setEventConfig(cfg || {}); checkDone("eventConfig"); });

    return () => { unsubSessions(); unsubSpeakers(); unsubDays(); unsubVenueSpots(); unsubEventConfig(); };
  }, [user]);

  useEffect(() => {
    if (!user) return;
    setNetReady({ conn: false, inc: false, chats: false });
    seenIncoming.current = null;
    seenUnread.current = null;
    const u1 = api.subscribeMyConnections(user.email, (d) => { setConnDoc(d); setNetReady((r) => ({ ...r, conn: true })); });
    const u2 = api.subscribeIncomingRequests(user.email, (emails) => { setIncomingEmails(emails); setNetReady((r) => ({ ...r, inc: true })); });
    const u3 = api.subscribeMyChats(user.email, (rows) => { setChats(rows); setNetReady((r) => ({ ...r, chats: true })); });
    return () => { u1(); u2(); u3(); };
  }, [user?.email]);

  const net = useMemo(() => {
    const me = user?.email;
    const outgoing = connDoc.connectedEmails || [];
    const declined = connDoc.declinedEmails || [];
    const incomingSet = new Set(incomingEmails);
    const mutual = outgoing.filter((e) => incomingSet.has(e));
    const pendingOutgoing = outgoing.filter((e) => !incomingSet.has(e));
    const pendingIncoming = incomingEmails.filter((e) => e !== me && !outgoing.includes(e) && !declined.includes(e));
    const myKey = me ? api.emailKey(me) : "";
    const unreadChats = chats.filter((c) => c.lastSenderEmail && c.lastSenderEmail !== me && c.lastMessageAt > (c.readAtMap?.[myKey] ?? 0));
    return { outgoing, mutual, pendingOutgoing, pendingIncoming, chats, unreadChats };
  }, [connDoc, incomingEmails, chats, user?.email]);

  const goNetwork = (tab) => { setNetworkTab(tab || "directory"); setView("network"); };
  const openChat = (email, name) => setSelectedChat({ email, name });

  // In-app notifications: a toast when a new connection request or message
  // arrives while the app is open (no phone push — see notes).
  const showToast = (t) => { setToast(t); setTimeout(() => setToast((cur) => (cur === t ? null : cur)), 6000); };
  const netLoaded = netReady.conn && netReady.inc && netReady.chats;

  // Live polls: subscribe to open polls; toast when a new one opens.
  useEffect(() => {
    if (!user) return;
    seenPolls.current = null;
    return api.subscribeOpenPolls((rows) => {
      setOpenPolls(rows);
      if (seenPolls.current === null) { seenPolls.current = new Set(rows.map((p) => p.id)); return; }
      const fresh = rows.filter((p) => !seenPolls.current.has(p.id));
      rows.forEach((p) => seenPolls.current.add(p.id));
      if (fresh.length) showToast({ text: `New live poll: ${fresh[0].question}`, action: () => goLivePoll(fresh[0].sessionId) });
    });
  }, [user?.email]);

  useEffect(() => {
    if (!user || !netLoaded) return;
    const cur = net.pendingIncoming;
    if (seenIncoming.current === null) { seenIncoming.current = new Set(cur); return; }
    const fresh = cur.filter((e) => !seenIncoming.current.has(e));
    cur.forEach((e) => seenIncoming.current.add(e));
    if (fresh.length) {
      api.getAttendee(fresh[0]).then((p) => showToast({ text: `${p?.name || "Someone"} wants to connect with you`, action: () => goNetwork("requests") })).catch(() => {});
    }
  }, [net.pendingIncoming, netLoaded]);

  useEffect(() => {
    if (!user || !netLoaded) return;
    const keyOf = (c) => `${c.id}:${c.lastMessageAt}`;
    if (seenUnread.current === null) { seenUnread.current = new Set(net.unreadChats.map(keyOf)); return; }
    const fresh = net.unreadChats.filter((c) => !seenUnread.current.has(keyOf(c)));
    net.unreadChats.forEach((c) => seenUnread.current.add(keyOf(c)));
    const openId = selectedChat ? api.chatIdFor(user.email, selectedChat.email) : null;
    const f = fresh.find((c) => c.id !== openId);
    if (f) {
      const other = (f.participants || []).find((p) => p !== user.email) || "";
      const name = f.names?.[api.emailKey(other)] || other;
      showToast({ text: `New message from ${name}`, action: () => openChat(other, name) });
    }
  }, [net.unreadChats, netLoaded]);

  const netValue = {
    ...net,
    badgeCount: net.pendingIncoming.length + net.unreadChats.length,
    connect: (email) => api.connectWith(user.email, email).catch(() => {}),
    withdraw: (email) => api.withdrawConnection(user.email, email).catch(() => {}),
    decline: (email) => api.declineConnection(user.email, email).catch(() => {}),
    disconnect: (email) => api.disconnectFrom(user.email, email).catch(() => {}),
    openChat,
  };

  const handleLogout = async () => { await signOut(); setUser(null); setAuthUser(null); setView("home"); setSelectedChat(null); };

  // Sessions pre-assigned to this delegate via a matching group tag — these
  // are always part of "My Agenda" and can't be removed by the attendee.
  const assignedSessionIds = useMemo(() => {
    const userGroups = user?.groups || [];
    if (!userGroups.length) return [];
    return sessions.filter((s) => (s.assignedGroups || []).some((g) => userGroups.includes(g))).map((s) => s.id);
  }, [sessions, user]);

  // "My Agenda" = whatever the attendee saved themselves, union'd with
  // whatever their group was pre-assigned.
  const effectiveItinerary = useMemo(() => Array.from(new Set([...itinerary, ...assignedSessionIds])), [itinerary, assignedSessionIds]);

  const toggleSave = async (sessionId) => {
    if (assignedSessionIds.includes(sessionId)) return; // locked — pre-assigned by organizers
    const isSaved = itinerary.includes(sessionId);
    setItinerary(isSaved ? itinerary.filter((id) => id !== sessionId) : [...itinerary, sessionId]);
    await api.toggleItinerary(user.email, sessionId, isSaved);
  };

  const openSession = (s) => setSelectedSession(s);
  const openSpeaker = (sp) => setSelectedSpeaker(sp);
  const goLiveFor = (s) => { setSelectedSession(null); setLiveSessionId(s?.id || null); setView("live"); };
  const goLivePoll = (sid) => { setLiveSessionId(sid || null); setView("live"); };

  if (checking) {
    return <div style={{ background: C.navy, paddingTop: "env(safe-area-inset-top)" }} className="w-full h-dvh flex items-center justify-center"><p style={{ color: C.white }} className="text-[13px]">Loading…</p></div>;
  }

  const showConsole = !!(user && user.isOrganizer && isDesktop && consoleMode && !forcedAttendee);

  return (
    <div className="w-full min-h-dvh flex items-center justify-center bg-white sm:bg-[#DDE1E7]" style={{ fontFamily: APP_FONT }}>
      <style>{GLOBAL_CSS}</style>
      {user && user.isOrganizer && isDesktop && !consoleMode && !forcedAttendee && (
        <button onClick={() => setConsoleMode(true)} style={{ background: C.navy }} className="fixed top-4 left-4 z-[70] text-white rounded-lg px-3.5 py-2 text-[13px] font-semibold flex items-center gap-2 shadow-lg"><LayoutDashboard size={14} /> Back to admin console</button>
      )}
      <div className={showConsole ? "fixed inset-0 w-full flex flex-col overflow-hidden bg-white" : "fixed inset-0 sm:relative sm:inset-auto w-full sm:h-[90vh] sm:max-w-[420px] sm:max-h-[880px] flex flex-col overflow-hidden bg-white sm:rounded-[28px] sm:shadow-2xl"}>
        {!authUser ? (
          <LoginScreen />
        ) : !user ? (
          <NotRegisteredScreen email={authUser.email} onSignOut={handleLogout} />
        ) : contentLoading ? (
          <div className="flex-1 flex items-center justify-center"><p style={{ color: C.slate }} className="text-[13px]">Loading…</p></div>
        ) : (
          <ContentContext.Provider value={{ sessions, speakers, days, venueSpots, eventConfig, contentLoading }}>
          <NetContext.Provider value={netValue}>
            {showConsole ? (
              <AdminConsole user={user} announcements={announcements} refreshAnnouncements={loadAnnouncements} onSwitchToApp={openAttendeePreview} onLogout={handleLogout} onSelfChange={(v) => setUser((u) => ({ ...u, isOrganizer: v }))} />
            ) : (<>
            {view === "home" && <HomeView user={user} announcements={announcements} setView={setView} openSession={openSession} itinerary={effectiveItinerary} goNetwork={goNetwork} openPolls={openPolls} goLivePoll={goLivePoll} />}
            {view === "agenda" && <AgendaView itinerary={effectiveItinerary} toggleSave={toggleSave} openSession={openSession} lockedIds={assignedSessionIds} />}
            {view === "itinerary" && <ItineraryView itinerary={effectiveItinerary} toggleSave={toggleSave} openSession={openSession} lockedIds={assignedSessionIds} />}
            {view === "live" && <LiveView user={user} initialSessionId={liveSessionId} openPolls={openPolls} />}
            {view === "more" && <MoreView setView={setView} user={user} onLogout={handleLogout} onUserUpdate={(patch) => setUser((u) => ({ ...u, ...patch }))} />}
            {view === "speakers" && <SpeakersView onOpenSpeaker={openSpeaker} />}
            {view === "network" && <NetworkView user={user} tab={networkTab} setTab={setNetworkTab} />}
            {view === "chats" && <ChatsView user={user} />}
            {view === "venue" && <VenueView />}
            {view === "guide" && <GuideView setView={setView} onOpenSpeaker={openSpeaker} />}
            {view === "announcements" && <AnnouncementsView user={user} announcements={announcements} refresh={loadAnnouncements} />}
            {view === "allowlist" && <AllowlistView user={user} />}
            {view === "organizers" && <ManageOrganizersView user={user} onSelfChange={(v) => setUser({ ...user, isOrganizer: v })} />}
            {view === "groups" && <ManageGroupsView user={user} />}
            {view === "messages" && <MessageThread user={user} threadEmail={user.email} threadTitle="Message Organizers" />}
            {view === "inbox" && <OrganizerInboxView user={user} onOpenThread={(email, name) => setSelectedThread({ email, name })} />}
            {view === "agendaBuilder" && <AgendaBuilderView user={user} />}
            {view === "pollBuilder" && <PollBuilderView user={user} />}
            {view === "speakerBuilder" && <SpeakerBuilderView user={user} />}
            {view === "venueBuilder" && <VenueBuilderView user={user} />}
            {view === "guideBuilder" && <GuideBuilderView user={user} />}
            <BottomNav view={view} setView={setView} />
            {selectedSession && <SessionDetail session={selectedSession} itinerary={effectiveItinerary} toggleSave={toggleSave} onClose={() => setSelectedSession(null)} onOpenSpeaker={openSpeaker} goLive={goLiveFor} locked={assignedSessionIds.includes(selectedSession.id)} />}
            {selectedSpeaker && <SpeakerDetail sp={selectedSpeaker} onClose={() => setSelectedSpeaker(null)} onOpenSession={(s) => { setSelectedSpeaker(null); setSelectedSession(s); }} />}
            {selectedThread && <MessageThread user={user} threadEmail={selectedThread.email} threadTitle={selectedThread.name} onBack={() => setSelectedThread(null)} overlay />}
            {selectedChat && (
              <MessageThread
                key={selectedChat.email}
                user={user}
                threadEmail={api.chatIdFor(user.email, selectedChat.email)}
                threadTitle={selectedChat.name}
                onBack={() => setSelectedChat(null)}
                overlay
                subscribeFn={api.subscribeChatMessages}
                sendFn={(_, { text }) => api.sendChatMessage(user.email, selectedChat.email, { senderName: user.name, otherName: selectedChat.name, text })}
                onRead={() => api.markChatRead(user.email, selectedChat.email).catch(() => {})}
              />
            )}
            {toast && (
              <button onClick={() => { const t = toast; setToast(null); t.action && t.action(); }} style={{ background: C.navy, top: "calc(env(safe-area-inset-top) + 10px)" }} className="absolute left-3 right-3 z-[60] rounded-2xl px-4 py-3 shadow-xl flex items-center gap-3 text-left">
                <div style={{ background: "rgba(255,255,255,0.12)" }} className="rounded-full p-2 flex-shrink-0"><Bell size={15} color={C.white} /></div>
                <span style={{ color: C.white }} className="text-[13px] font-semibold flex-1">{toast.text}</span>
                <ChevronRight size={16} color="#B9C4D6" />
              </button>
            )}
            </>)}
          </NetContext.Provider>
          </ContentContext.Provider>
        )}
      </div>
    </div>
  );
}
