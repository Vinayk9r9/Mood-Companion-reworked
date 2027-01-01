import { useState, useEffect, useRef, type CSSProperties } from "react";
import { createRoot } from "react-dom/client";
import {
  House,
  ScanFace,
  Clapperboard,
  Music,
  Compass,
  Mic,
  BookOpen,
  Bookmark,
  SlidersHorizontal,
  Settings,
  AudioLines,
  RefreshCw,
  ThumbsUp,
  ThumbsDown,
  EyeOff,
  ArrowUpRight,
  Camera,
  Sun,
  Moon,
  Smile,
  MessageCircle,
  Send,
} from "lucide-react";
import {
  defaults,
  filters,
  items,
  rank,
  moods,
  currentMood,
  type Pref,
  type Feedback,
  type Meta,
  type Item,
} from "./core.ts";
import { CameraPanel, useVoice } from "./Sensors.tsx";
import { Journal, type Entry } from "./Journal.tsx";
import { Online, get } from "./Online.tsx";
import {
  MusicDiscoveryPanel,
  useMusicDiscovery,
  type MusicPick,
} from "./MusicDiscovery.tsx";
import { TMDBPanel, discoverScreen, type ScreenPick } from "./TMDB.tsx";
import {
  catalogueMode,
  discoveryKey,
  nextDiscoveryPage,
  type DiscoveryState,
} from "./onlineState.ts";
import { choiceIndex, choicePrompt, wantsMorePicks } from "./selection.ts";
import { chatPayload, resolveChatMode, type ChatTurn } from "./chatMode.ts";
import { FoodSuggestions } from "./FoodSuggestions.tsx";
import { FunMode } from "./FunMode.tsx";
import { fuse, personalClause, classifyClause, type Signal, type SignalReview } from "./signals.ts";
import { SignalSetup, ReviewPanel } from "./SignalReview.tsx";
import { quickReply } from "./quickReply.ts";
import { useModelPreparation } from "./ModelPrep.tsx";
import { ChatTranscript } from "./ChatTranscript.tsx";
import { FloatingChat } from "./FloatingChat.tsx";
import type { PopupPosition } from "./popupPosition.ts";
import { parseMoodReport, appendMood, activityPicks } from "./moodHistory.ts";
import { actionCommand, actionLabel, actionPage, isActionCancellation, isActionConfirmation,
  parseAssistantAction, type AssistantAction } from "./assistantActions.ts";
import { moodQuestion, menuNavigation, menuQuestion } from "./appQuestions.ts";
import { appearancePalette } from "./appearance.ts";
import { RecommendationArtwork } from "./RecommendationArtwork.tsx";
import "./style.css";
const pages = [
  "Home",
  "Live monitor",
  "Movies & TV",
  "Music",
  "Activities",
  "Assistant",
  "Journal",
  "Saved",
  "Settings",
  "Privacy",
  "Fun mode",
];
const settingsCategories = ["Appearance", "Content", "Features", "Expression models", "Voice & AI", "Model preparation"] as const;
type SettingsCategory = typeof settingsCategories[number];
const icons = [
  House,
  ScanFace,
  Clapperboard,
  Music,
  Compass,
  Mic,
  BookOpen,
  Bookmark,
  SlidersHorizontal,
  Settings,
  Smile,
];
// The beta server injects an allowlisted tester ID into its authenticated HTML.
const betaTester = document.querySelector<HTMLMetaElement>('meta[name="mood-beta-tester"]')?.content;
const beta = !!betaTester;
const storagePrefix = beta ? "mc.beta." + betaTester + "." : "mc.";
function stored<T>(key: string, initial: T) {
  const [v, set] = useState<T>(
    () => JSON.parse(localStorage.getItem(storagePrefix + key) ?? "null") ?? initial,
  );
  useEffect(() => localStorage.setItem(storagePrefix + key, JSON.stringify(v)), [v]);
  return [v, set] as const;
}
const screen = (i: Item) => !!i.year;
type Choice =
  | { kind: "music"; title: string; item: MusicPick }
  | { kind: "screen"; title: string; item: ScreenPick }
  | { kind: "offline"; title: string; item: Item };
function App() {
  const [savedPref, save] = stored("preferences", defaults),
    [fb, feedback] = stored<Feedback>("feedback", {}),
    [entries, journal] = stored<Entry[]>("journal", []);
  const p: Pref = { ...defaults, ...savedPref, ...(beta ? {
    wake: false, launchVoice: false, followup: false, ttsEngine: "browser",
    prepareOnLaunch: false, compareExpressions: false, voiceSignal: false, textSignal: false,
    hostedConsent: false, chatMode: savedPref.chatMode === "basic" ? "basic" : "local",
  } : {}) };
  const chatMode = resolveChatMode(p.chatMode, p.localChat);
  const [page, go] = useState(0),
    [camera, enable] = useState(false),
    [live, report] = useState("Uncertain"),
    [manual, setManual] = useState(""),
    [snap, snapshot] = useState({ name: "Uncertain", until: 0 }),
    [now, clock] = useState(Date.now());
  const [mode, modeSet] = useState("Match"),
    [goal, aim] = useState("Happy"),
    [seed, shuffle] = useState(0),
    [f, filter] = useState(filters),
    [meta, setMeta] = useState<Record<string, Meta>>({}),
    [notice, say] = useState(""),
    [query, type] = useState(""),
    [reply, answer] = useState(""),
    [track, pick] = useState("");
  const [settingsCategory, setSettingsCategory] = useState<SettingsCategory>("Appearance");
  const [chatPopup, setChatPopup] = useState(false);
  const [chatPosition, setChatPosition] = useState<PopupPosition | null>(null);
  const chatLauncher = useRef<HTMLButtonElement>(null);
  const [review, setReview] = useState<SignalReview | null>(null);
  const moodRevision = useRef(0);
  const previousRequest = useRef("");
  const [onlineSaved, setOnlineSaved] = stored<Choice[]>("onlineSaved", []);
  const conversation = useRef<ChatTurn[]>([]);
  const hostedConversation = useRef<ChatTurn[]>([]);
  const [chatSource, setChatSource] = useState("");
  const [hostedConfigured, setHostedConfigured] = useState<boolean | null>(
    null,
  );
  useEffect(() => {
    if (chatMode !== "hosted" && chatMode !== "auto") return;
    const controller = new AbortController();
    setHostedConfigured(null);
    fetch("/api/chat/status", { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((data) => {
        if (!controller.signal.aborted)
          setHostedConfigured(data.hosted_configured === true);
      })
      .catch(() => {
        if (!controller.signal.aborted) setHostedConfigured(false);
      });
    return () => controller.abort();
  }, [chatMode]);
  const pendingSave = useRef<Choice | null>(null);
  const [choices, setChoices] = useState<Choice[]>([]);
  const [selectedChoice, setSelectedChoice] = useState<Choice | null>(null);
  const [proposedAction, setProposedAction] = useState<{
    action: AssistantAction; label: string; expiresAt: number; choices: Choice[];
  } | null>(null);
  function clearChoices() {
    setProposedAction(null);
    setChoices([]);
    setSelectedChoice(null);
    pendingSave.current = null;
  }
  function offer(options: Choice[], kind: "music" | "screen" | "activity") {
    setChoices(options);
    setSelectedChoice(null);
    return choicePrompt(
      options.map((option) => option.title),
      kind,
    );
  }
  const last = useRef<Item | undefined>(undefined);
  const lastMusic = useRef<{ item: MusicPick; region: string } | null>(null);
  const lastOnline = useRef<{ item: ScreenPick; region: string } | null>(null);
  const onlineController = useRef<AbortController | null>(null);
  const [onlinePicks, setOnlinePicks] = useState<ScreenPick[]>([]);
  const [onlineNote, setOnlineNote] = useState("");
  const [onlineState, setOnlineState] = useState<DiscoveryState>("idle");
  const [reconnect, setReconnect] = useState(0);
  const lastDiscoveryKey = useRef("");
  const screenPages = useRef(new Map<string, number>());
  const onlineBusy = catalogueMode(p.online, onlineState) === "loading";
  const showScreenFallback = catalogueMode(p.online, onlineState) === "offline";
  useEffect(() => {
    onlineController.current?.abort();
    onlineController.current = null;
    lastDiscoveryKey.current = "";
    setOnlinePicks([]);
    setOnlineNote("");
    setOnlineState("idle");
    lastOnline.current = null;
    lastMusic.current = null;
    clearChoices();
    return () => onlineController.current?.abort();
  }, [p.online, p.region]);
  useEffect(() => {
    function changed() {
      lastDiscoveryKey.current = "";
      setReconnect((n) => n + 1);
    }
    window.addEventListener("online", changed);
    window.addEventListener("offline", changed);
    return () => {
      window.removeEventListener("online", changed);
      window.removeEventListener("offline", changed);
    };
  }, []);
  const autoMood = currentMood("", camera, live),
    current = currentMood(manual, camera, live),
    mood = manual || snap.name,
    target = mode === "Change" ? goal : mood,
    date = new Date(now);
  const musicDiscovery = useMusicDiscovery({
    enabled: p.online,
    ready: p.ready,
    region: p.region,
    mood: target,
    mode,
    minutes: f.minutes,
    visible: page === 0 || page === 3,
    reconnect,
  });
  const showMusicFallback = musicDiscovery.fallback;
  const showCatalogue =
    page === 2 ? showScreenFallback : page === 3 ? showMusicFallback : true;
  function pref(part: Partial<Pref>) {
    if (
      part.localChat !== undefined ||
      part.chatMode !== undefined ||
      part.hostedConsent !== undefined
    ) {
      setProposedAction(null);
      conversation.current = [];
      hostedConversation.current = [];
      setChatSource("");
    }
    save({ ...p, ...part });
  }
  function record(name: string, source: string) {
    if (p.history && name && name !== "Uncertain")
      journal((old) => appendMood(old, name, source));
  }
  function confirmMood(name: string, source = "Confirmed") {
    moodRevision.current++;
    setReview(null);
    clearChoices();
    setManual(name);
    snapshot({ name: "Uncertain", until: 0 });
    record(name, source);
  }
  // Capture fresh context for a new recommendation request, but keep the
  // browsing snapshot stable while inspecting the resulting picks.
  function captureCurrentMood() {
    if (!manual) {
      snapshot({
        name: current.name,
        until: camera ? Date.now() + p.hold * 60000 : 0,
      });
      if (current.source === "camera" && current.name !== snap.name)
        record(current.name, "Estimated");
    }
    return current.name;
  }
  function moodDescription() {
    return current.source === "manual"
      ? "Selected mood: " + current.name
      : current.source === "camera"
        ? "Current camera estimate: " + current.name
        : "No confident current mood estimate";
  }
  useEffect(() => {
    const id = setInterval(() => clock(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    if (!manual && now >= snap.until) {
      if (camera && live !== "Uncertain") {
        snapshot({ name: live, until: now + p.hold * 60000 });
        if (live !== snap.name) record(live, "Estimated");
      } else if (snap.until) snapshot({ name: "Uncertain", until: 0 });
    }
  }, [now, live, camera, manual]);
  useEffect(() => {
    let cancelled = false;
    setMeta({});
    say("");
    if (
      p.online &&
      p.ready &&
      page === 7 &&
      navigator.onLine !== false &&
      /^[A-Z]{2}$/.test(p.region)
    )
      (async () => {
        say("Loading regional listings…");
        let failed = 0;
        for (let i of items.filter(screen)) {
          if (cancelled) return;
          try {
            let d = await get("screen/" + i.id + "?region=" + p.region);
            if (!cancelled) setMeta((old) => ({ ...old, [i.id]: d }));
          } catch (e) {
            failed++;
            if (!cancelled) say(String(e));
            if (failed >= 2) return;
          }
        }
        if (!cancelled && !failed) say("Regional listings · " + p.region);
      })();
    return () => {
      cancelled = true;
    };
  }, [p.online, p.region, p.ready, page === 7]);
  function nav(n: number) {
    setProposedAction(null);
    go(n);
    filter(filters);
    window.scrollTo(0, 0);
  }
  function openSettings(category: SettingsCategory) {
    setSettingsCategory(category);
    nav(8);
  }
  const ranked = rank(p, f, fb, meta, target, mode, seed, date.getHours());
  const saved = rank(
    p,
    filters,
    fb,
    meta,
    target,
    mode,
    seed,
    date.getHours(),
  ).filter((i) => fb[i.id]?.save);
  async function loadOnline(
    kind: "all" | "movie" | "tv",
    genre: string,
    requestedMood: string,
    minutes: number,
    signal?: AbortSignal,
  ) {
    onlineController.current?.abort();
    const controller = new AbortController();
    onlineController.current = controller;
    lastDiscoveryKey.current = discoveryKey(
      p.region,
      requestedMood,
      mode,
      minutes,
    );
    const requestSignal = signal
      ? AbortSignal.any([controller.signal, signal])
      : controller.signal;
    setOnlineState("loading");
    setOnlinePicks([]);
    setOnlineNote("Discovering titles from TMDB…");
    try {
      if (navigator.onLine === false) throw Error("No internet connection.");
      const resultPage = nextDiscoveryPage(screenPages.current, JSON.stringify([lastDiscoveryKey.current, kind, genre]));
      const result = await discoverScreen(
        { kind, genre, mood: requestedMood, mode, region: p.region, minutes, page: resultPage },
        requestSignal,
      );
      if (requestSignal.aborted) return null;
      setOnlinePicks(result.items);
      setOnlineState(result.items.length ? "ready" : "fallback");
      setOnlineNote(
        (mode === "Surprise"
          ? "General discovery"
          : "Recommendation context: " + requestedMood) +
          " · " +
          (result.items.length
            ? result.items.length + " verified classified titles"
            : "No suitably classified titles found") +
          (result.reason ? ". " + result.reason : ""),
      );
      return result.items;
    } catch (e) {
      if (requestSignal.aborted) return null;
      setOnlineState("fallback");
      setOnlineNote(String(e) + " Showing the offline fallback catalogue.");
      return [];
    } finally {
      if (onlineController.current === controller) {
        if (requestSignal.aborted) {
          setOnlineState("fallback");
          setOnlineNote("Discovery cancelled. Showing offline fallback.");
        }
      }
    }
  }
  // The held recommendation snapshot changes only after its timer, explicit
  // mood selection, Refresh, or a new Assistant request. Reuse results on nav.
  useEffect(() => {
    if (!p.ready || !p.online || (page !== 0 && page !== 2)) return;
    const key = discoveryKey(p.region, target, mode, f.minutes);
    if (lastDiscoveryKey.current !== key)
      void loadOnline("all", "", target, f.minutes);
  }, [p.ready, p.online, p.region, target, mode, f.minutes, page, reconnect]);
  async function command(input: string, signal: AbortSignal, tone?: Signal, allowActions = true): Promise<string> {
    setReview(null);
    let q = input.toLowerCase();
    setChatSource("");
    function respond(s: string) {
      answer(s);
      return s;
    }
    // A proposal expires, is cleared by any new command, and can only run
    // following explicit confirmation in the current local session.
    const pending = proposedAction;
    setProposedAction(null);
    if (isActionCancellation(input)) return respond("Suggested action cancelled.");
    if (isActionConfirmation(input)) {
      if (signal.aborted) return "";
      if (!pending || pending.expiresAt <= Date.now() || chatMode !== "local")
        return respond("There is no current app action to confirm.");
      const action = pending.action;
      if (action.kind === "navigate") {
        nav(actionPage(action));
        return respond(pending.label + " — done.");
      }
      if (action.kind === "set_mood") {
        confirmMood(action.value, "Self-report");
        return respond("Selected mood: " + action.value + ". New recommendations use your selection.");
      }
      if (action.kind === "select" && pending.choices !== choices)
        return respond("The recommendations changed. Choose from the current list.");
      return command(actionCommand(action), signal, undefined, false);
    }
    if (/stop listening/.test(q)) {
      voice.stop();
      return respond("Listening stopped.");
    }
    if (/camera.*off|off.*camera/.test(q)) {
      enable(false);
      return respond("Camera off.");
    }
    if (/stop (speaking|talking)/.test(q)) {
      voice.stop();
      return respond("Stopped.");
    }
    if (
      /^(?:end conversation|go to standby|that.s all|no thanks)[.! ]*$/.test(
        q.trim(),
      )
    ) {
      clearChoices();
      return respond("Returning to wake-phrase standby.");
    }
    const asksMood = moodQuestion(input);
    if (asksMood) {
      const held = current.name === "Uncertain" && snap.name !== "Uncertain" && snap.until > Date.now()
        ? ". The held recommendation snapshot is " + snap.name : "";
      setChatSource("Built-in app state · no model request");
      return respond((asksMood === "ambiguous" ? "If you mean your mood, " : "") +
        moodDescription() + held + ". You can select a different mood if the estimate is wrong.");
    }
    if (menuQuestion(input)) {
      // A reference to the menu is clarification, not authorization to execute.
      if (pending && pending.action.kind === "navigate" && pending.expiresAt > Date.now() && chatMode === "local") {
        setProposedAction(pending);
        return respond(pending.label + " is in the app menu. Say confirm action or use the confirmation button.");
      }
      setChatSource("Built-in menu · no model request");
      return respond("The app menu includes " + pages.join(", ") + ". Which page would you like to open?");
    }
    const destination = menuNavigation(input);
    if (destination?.kind === "page") {
      nav(destination.page);
      setChatSource("Built-in navigation · no model request");
      return respond("Opened " + pages[destination.page] + ".");
    }
    if (destination?.kind === "clarify-journal") {
      if (chatMode === "local") {
        const action = {kind: "navigate", value: "journal"} as const;
        setProposedAction({action, label: "Open Journal and mood history", choices, expiresAt: Date.now() + 60_000});
        setChatSource("Built-in clarification · no model request");
        return respond("Did you mean your Journal? Say confirm action or use the confirmation button.");
      }
      return respond("Did you mean your Journal? Say open journal.");
    }
    const toneCheck = /^check my tone[.!? ]*$/i.test(q.trim());
    if (toneCheck && manual) return respond("Your selected mood is active. Choose Auto for optional mood checks.");
    if (toneCheck && (!p.voiceSignal || !tone))
      return respond("Enable voice checks in Settings → Features, start local Whisper listening and say check my tone.");
    const acceptHint = review?.proposal && q.trim().replace(/[.!]+$/, "") === "use " + review.proposal.toLowerCase();
    const reported = acceptHint ? {mood: review!.proposal!, request: choices.length ? previousRequest.current : ""}
      : parseMoodReport(input, choices.length > 0);
    if (!reported && !manual && (p.textSignal || (p.voiceSignal && tone))) {
      const revision = moodRevision.current;
      const clause = personalClause(input);
      const text = p.textSignal && clause ? await classifyClause(clause, signal) : undefined;
      if (signal.aborted || revision !== moodRevision.current) return "";
      const speech = p.voiceSignal && (toneCheck || clause || /^(recommend|suggest|find|give me|show me|play)\b/.test(q)) ? tone : undefined;
      if (text || speech) {
        const check = fuse(autoMood.name, text, speech);
        setReview(check);
        if (toneCheck || (clause && !/\b(?:recommend|suggest|movie|music|activity|activities|film|song|funny|comedy|watch|play|listen)\b/.test(q))) {
          if (check.agreement === "conflict") return respond("The signals disagree. Which mood would you like to use?");
          if (toneCheck && !check.proposal) return respond("No clear voice estimate. You can tell me how you feel.");
          if (check.proposal) return respond("Would you like picks for " + check.proposal + "? Say use " + check.proposal + " or tell me a different mood.");
          return respond("What would you prefer right now, music, a movie or an activity?");
        }
      }
    }
    if (!reported && /^i(?: feel| am|'m)(?: feeling)? (?:sad|angry|happy|frustrated|down|afraid|scared|surprised|disgusted) (?:and|but|or) (?:sad|angry|happy|frustrated|down|afraid|scared|surprised|disgusted)[.! ]*$/.test(q.trim()))
      return respond("Which feeling should I use for your picks? You can also ask for something funny or relaxing.");
    if (reported) {
      const prior = choices[0];
      const kind = prior?.kind === "music" || (prior?.kind === "offline" && prior.item.kind === "Music")
        ? "music"
        : prior?.kind === "screen" || (prior?.kind === "offline" && screen(prior.item))
          ? "movies"
          : "activities";
      confirmMood(reported.mood, "Self-report");
      // A mood change during selection refreshes that category, rather than
      // silently choosing a stale item. A report outside selection suggests activities.
      q = reported.request || (prior && previousRequest.current) || "recommend " + kind;
    }
    if (/^(?:open |start |show me |show )?(?:fun mode|memes|meme mode|funny memes)[.! ]*$/.test(q.trim())) {
      nav(10);
      return respond("Fun mode is open. Pick an original joke and play its sound when ready.");
    }
    if (
      choices.length &&
      /^(cancel|never mind|nevermind|no thanks)[.! ]*$/.test(q)
    ) {
      clearChoices();
      return respond("Selection cancelled.");
    }
    if (!reported && wantsMorePicks(input, !!(choices.length || selectedChoice))) {
      const previous = choices[0] || selectedChoice;
      const kind = previous?.kind === "music" || (previous?.kind === "offline" && previous.item.kind === "Music")
        ? "music" : previous?.kind === "screen" || (previous?.kind === "offline" && screen(previous.item))
          ? "movies" : previous?.kind === "offline" && previous.item.kind === "Activities"
            ? "activities" : page === 2 ? "movies" : page === 3 ? "music" : page === 4 ? "activities" : "";
      if (!kind) return respond("Would you like new movie, music, or activity picks?");
      q = (previous && previousRequest.current) || "recommend " + kind;
    }
    if (!reported && choices.length) {
      const index = choiceIndex(
        input,
        choices.map((option) => option.title),
      );
      if (index === -1) return respond("Choose one of the listed options.");
      if (index !== null) {
        const selected = choices[index];
        setChoices([]);
        setSelectedChoice(selected);
        if (selected.kind === "music") {
          lastMusic.current = { item: selected.item, region: p.region };
          lastOnline.current = null;
          last.current = undefined;
          go(3);
          return respond(
            "You chose " +
              selected.item.title +
              " by " +
              selected.item.artist +
              ". Open the listening link below when ready.",
          );
        }
        if (selected.kind === "screen") {
          lastOnline.current = { item: selected.item, region: p.region };
          lastMusic.current = null;
          last.current = undefined;
          go(2);
          return respond(
            "You chose " +
              selected.title +
              ". " +
              (selected.item.providers.length
                ? "Watch listings: " + selected.item.providers.join(", ") + "."
                : "No verified regional watch listing.") +
              " Open its details below.",
          );
        }
        last.current = selected.item;
        lastOnline.current = null;
        lastMusic.current = null;
        nav(selected.item.kind === "Activities" ? 4 : screen(selected.item) ? 2 : 3);
        filter({ ...filters, q: selected.title });
        if (selected.item.kind === "Activities")
          return respond("Try " + selected.title + " (" + selected.item.min + " minutes). " + selected.item.desc);
        if (selected.item.kind === "Music")
          pick(selected.title + " " + selected.item.artist);
        return respond(
          "You chose " +
            selected.title +
            ". This is an offline pick; playback availability is not verified.",
        );
      }
    }
    if (!reported && choices.length && /^(?:how about|what about)\s/i.test(input.trim()))
      return respond("That title is not in the current picks. Choose a listed title or ask for new recommendations.");
    if (!reported && selectedChoice && /^(?:how about|what about|choose|pick|select|watch|play)\s/i.test(input.trim())
        && choiceIndex(input, [selectedChoice.title]) === 0) {
      if (selectedChoice.kind === "screen")
        return respond("You selected " + selectedChoice.title + ". " +
          (selectedChoice.item.providers.length ? "Watch listings: " + selectedChoice.item.providers.join(", ") + "." : "No verified regional watch listing."));
      if (selectedChoice.kind === "music")
        return respond("You selected " + selectedChoice.title + " by " + selectedChoice.item.artist + ". Use its listening link.");
      return respond("You selected " + selectedChoice.title + ". " + selectedChoice.item.desc);
    }
    if (
      pendingSave.current &&
      /^(?:no|don't save|cancel)[.! ]*$/.test(q.trim())
    ) {
      pendingSave.current = null;
      return respond("Not saved.");
    }
    const confirmedSave =
      /^(yes|yes please|do it|save it)[.! ]*$/.test(q.trim()) &&
      pendingSave.current;
    const asksSave =
      /^(?:save|add|bookmark) (?:this|it|that)(?: to (?:my )?saved(?: list)?)?[.! ]*$/.test(
        q.trim(),
      );
    if (confirmedSave || asksSave) {
      const choice = confirmedSave || selectedChoice;
      if (!choice)
        return respond(
          choices.length
            ? "Choose a recommendation first, then say save this."
            : "Select a recommendation first so I know what to save.",
        );
      if (/^add /.test(q) && !/saved/.test(q)) {
        pendingSave.current = choice;
        return respond(
          "Do you mean add " +
            choice.title +
            " to Saved? Say yes or save this.",
        );
      }
      if (choice.kind === "offline") {
        feedback((old) => ({
          ...old,
          [choice.item.id]: { ...old[choice.item.id], save: true },
        }));
      } else {
        setOnlineSaved((old) =>
          old.some((x) => x.kind === choice.kind && x.title === choice.title)
            ? old
            : [...old, choice],
        );
      }
      pendingSave.current = null;
      return respond("Saved " + choice.title + ". You can find it in Saved.");
    }
    pendingSave.current = null;
    const quick = quickReply(input);
    if (quick) {
      setChatSource("Built-in reply · no model request");
      return respond(quick);
    }
    async function generalAnswer(propose = false) {
      if (chatMode === "basic")
        return respond(
          "General questions need optional AI. Choose Local, Hosted or Automatic under Settings → Voice & AI. Built-in commands still work.",
        );
      if (chatMode === "hosted" && !p.hostedConsent)
        return respond(
          "Hosted AI needs your explicit permission to send question text. Enable hosted sharing in Settings → Voice & AI first.",
        );
      try {
        const response = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            {
              ...chatPayload(
                chatMode,
                p.hostedConsent,
                input,
                conversation.current,
                hostedConversation.current,
              ),
              allow_actions: !beta && propose && allowActions && chatMode === "local",
            },
          ),
          signal: AbortSignal.any([signal, AbortSignal.timeout(85000)]),
        });
        const data = await response.json();
        if (signal.aborted) return "";
        if (!response.ok)
          return respond(
            typeof data.detail === "string"
              ? data.detail
              : "Q&A is unavailable. Built-in commands still work.",
          );
        if (
          typeof data.answer !== "string" ||
          !data.answer.trim() ||
          (data.source !== "local" && data.source !== "hosted")
        )
          throw Error("Invalid response");
        if (data.action !== undefined) {
          if (data.source !== "local" || chatMode !== "local" || !propose || !allowActions)
            throw Error("Unexpected action");
          const action = parseAssistantAction(data.action);
          if (!action) throw Error("Invalid action");
          const label = actionLabel(action, choices.map(option => option.title));
          if (!label) return respond("There is no matching recommendation to select.");
          setProposedAction({ action, label, choices, expiresAt: Date.now() + 60_000 });
          setChatSource("Local AI · suggested app action");
          return respond(label + "? Say confirm action or use the confirmation button.");
        }
        if (data.source === "local") {
          conversation.current = [
            ...conversation.current.slice(-6),
            { role: "user", content: input.slice(0, 900) },
            { role: "assistant", content: data.answer.slice(0, 900) },
          ];
        } else {
          hostedConversation.current = [
            ...hostedConversation.current.slice(-6),
            { role: "user", content: input.slice(0, 900) },
            { role: "assistant", content: data.answer.slice(0, 900) },
          ];
        }
        const engine = data.source === "hosted" ? "Hosted AI" : "Local AI";
        const model = data.source === "local" && typeof data.model === "string" ? " · " + data.model : "";
        const elapsed = typeof data.elapsed_ms === "number" ? " · " + (data.elapsed_ms / 1000).toFixed(2) + " s" : "";
        const load = typeof data.timing?.load_ms === "number" ? " (model load " + (data.timing.load_ms / 1000).toFixed(2) + " s)" : "";
        setChatSource(engine + model + elapsed + load + " · answer may be inaccurate");
        return respond(data.answer);
      } catch {
        if (signal.aborted) return "";
        return respond(
          "Q&A is unavailable. Built-in recommendation commands still work.",
        );
      }
    }
    // General educational questions go to the read-only model, not media discovery.
    if (
      /^(?:what (?:is|are|does)|why |how (?:does|do|is)|who (?:is|was)|explain |tell me about |can you explain)/.test(
        q.trim(),
      ) &&
      !/recommend|suggest|current mood|my mood|wake phrase/.test(q)
    )
      return generalAnswer();
    const wantsRecommendation =
      /recommend|suggest|find|pick|movie|music|song|film|watch|activit|things to do|something to do|what (?:can|should) i do|play |listen/.test(
        q,
      );
    if (!wantsRecommendation && /express|how.*feel|current mood/.test(q))
      return respond(
        moodDescription() +
          ". New recommendations use this context unless you select a different mood or goal.",
      );
    if (/change.*mood/.test(q)) {
      modeSet("Change");
      aim(moods.find((m) => q.includes(m.toLowerCase())) || "Happy");
      nav(0);
      return respond("Choose a target mood above your picks.");
    }
    if (/where|stream/.test(q)) {
      const music = lastMusic.current;
      if (
        p.online &&
        music &&
        music.region === p.region &&
        (/\b(this|that|it|last|song|track)\b/.test(q) ||
          q.includes(music.item.title.toLowerCase()))
      ) {
        nav(3);
        return respond(
          music.item.title +
            " by " +
            music.item.artist +
            (music.item.musicbrainz
              ? ". See its MusicBrainz and Apple Music links"
              : ". See its Apple Music link") +
            (music.item.youtube
              ? " and matched YouTube video."
              : ". No verified YouTube match."),
        );
      }
      const online = lastOnline.current;
      if (
        p.online &&
        online &&
        online.region === p.region &&
        (/this|that|it|last/.test(q) ||
          q.includes(online.item.title.toLowerCase()))
      ) {
        nav(2);
        return respond(
          online.item.title +
            " · " +
            (online.item.providers.length
              ? online.item.providers.join(", ") + " in " + p.region
              : "No verified regional watch listing. See TMDB details."),
        );
      }
      const i =
        items.find((i) => screen(i) && q.includes(i.title.toLowerCase())) ||
        last.current ||
        ranked.find(screen);
      if (!i || !screen(i)) return respond("Ask for a film first.");
      nav(2);
      filter({ ...filters, q: i.title });
      return respond(
        i.title +
          " · " +
          (meta[i.id]?.providers?.join(", ") ||
            "No verified listing. Check the provider link."),
      );
    }
    let pageId = /activit|near me|to do|what (?:can|should) i do|evening/.test(q)
      ? 4
      : /music|song|play |listen/.test(q)
        ? 3
        : /movie|watch|show|film|funny|comedy|\btv\b|series/.test(q)
          ? 2
          : 0;
    let minutes = Number(q.match(/(\d+)\s*min/)?.[1] || 0);
    if (!pageId && !minutes && !wantsRecommendation) return generalAnswer(true);
    let next = {
      ...filters,
      minutes,
      genre: /funny|comedy/.test(q)
        ? "Comedy"
        : /relax/.test(q) && pageId === 3
          ? "Ambient"
          : "",
    };
    clearChoices();
    // Retain only search terms for "more", never the personal clause.
    const qualifiers = q.match(/\b(?:funny|comedy|animation|animated|drama|family|relax|calm|ambient|classical|jazz|piano|instrumental|soundtrack)\b/g) || [];
    const category = pageId === 4 ? "activities" : pageId === 3 ? "music" : pageId === 2
      ? (/\b(?:tv|series|shows?)\b/.test(q) && !/show me/.test(q) ? "tv" : /movie|film/.test(q) ? "movie" : "watch") : "";
    previousRequest.current = category ? ["recommend",category,...qualifiers,minutes ? minutes+" min" : ""].join(" ").trim() : "";
    const requestSeed = seed + 1;
    shuffle(requestSeed);
    const freshMood = reported?.mood || captureCurrentMood();
    const requestTarget = mode === "Change" ? goal : freshMood;
    const context = reported
      ? "Selected mood: " + freshMood + (mode === "Change" ? ". Target mood: " + goal : "")
      : mode === "Change" ? "Target mood: " + goal : moodDescription();
    nav(pageId);
    filter(next);
    lastMusic.current = null;
    if (p.online && pageId === 3) {
      lastOnline.current = null;
      const style = /relax|calm|ambient/.test(q)
        ? "Ambient"
        : /classical/.test(q)
          ? "Classical"
          : /jazz/.test(q)
            ? "Jazz"
            : /piano/.test(q)
              ? "Piano"
              : /instrumental/.test(q)
                ? "Instrumental"
                : /soundtrack/.test(q)
                  ? "Soundtrack"
                  : "";
      return musicDiscovery
        .load(style, requestTarget, minutes, signal)
        .then((results) => {
          if (signal.aborted) return "";
          if (results === null)
            return respond("Music discovery was interrupted. Try again.");
          if (!results.length) {
            const fallback = rank(
              p,
              next,
              fb,
              meta,
              requestTarget,
              mode,
              requestSeed,
              date.getHours(),
            )
              .filter((i) => i.kind === "Music")
              .slice(0, 3);
            last.current = fallback[0];
            return respond(
              context +
                (fallback.length
                  ? ". Online music unavailable. Offline picks; playback availability not verified. " +
                    offer(
                      fallback.map((item) => ({
                        kind: "offline",
                        title: item.title,
                        item,
                      })),
                      "music",
                    )
                  : ". Online music unavailable and no offline pick fits."),
            );
          }
          lastMusic.current = { item: results[0], region: p.region };
          last.current = undefined;
          return respond(
            context +
              ". Here are music picks. " +
              offer(
                results
                  .slice(0, 3)
                  .map((item) => ({ kind: "music", title: item.title, item })),
                "music",
              ),
          );
        });
    }
    if (p.online && pageId === 2) {
      lastOnline.current = null;
      const kind = /movie|film/.test(q)
        ? "movie"
        : /\btv\b|series|\bshows?\b(?! me)/.test(q)
          ? "tv"
          : "all";
      const genre = /funny|comedy/.test(q)
        ? "Comedy"
        : /animation|animated/.test(q)
          ? "Animation"
          : /drama/.test(q)
            ? "Drama"
            : /family/.test(q)
              ? "Family"
              : "";
      return loadOnline(kind, genre, requestTarget, minutes, signal).then(
        (results) => {
          if (signal.aborted) return "";
          if (results === null)
            return respond("Online discovery was interrupted. Try again.");
          if (!results.length) {
            const fallback = rank(
              p,
              next,
              fb,
              meta,
              requestTarget,
              mode,
              requestSeed,
              date.getHours(),
            )
              .filter(screen)
              .slice(0, 3);
            last.current = fallback[0];
            return respond(
              context +
                (fallback.length
                  ? ". Online results unavailable. Offline picks; availability not verified. " +
                    offer(
                      fallback.map((item) => ({
                        kind: "offline",
                        title: item.title,
                        item,
                      })),
                      "screen",
                    )
                  : ". Online results unavailable and no offline pick fits."),
            );
          }
          lastOnline.current = { item: results[0], region: p.region };
          last.current = undefined;
          return respond(
            context +
              ". From TMDB, here are picks. " +
              offer(
                results
                  .slice(0, 3)
                  .map((item) => ({ kind: "screen", title: item.title, item })),
                "screen",
              ),
          );
        },
      );
    }
    lastOnline.current = null;
    let available = rank(
      p,
      next,
      fb,
      meta,
      requestTarget,
      mode,
      requestSeed,
      date.getHours(),
    ).filter(
      (i) => !pageId || (pageId === 2 ? screen(i) : i.kind === pages[pageId]),
    );
    if (pageId === 4 && available.length) {
      const options = activityPicks(available, requestTarget, mode).slice(0, 3);
      last.current = options[0];
      return respond(context + ". Here are activities you could try. " +
        offer(options.map(item => ({ kind: "offline", title: item.title, item })), "activity"));
    }
    if ((pageId === 2 || pageId === 3) && available.length) {
      const options = available.slice(0, 3);
      last.current = options[0];
      return respond(
        context +
          ". Offline picks. Availability not verified. " +
          offer(
            options.map((item) => ({
              kind: "offline",
              title: item.title,
              item,
            })),
            pageId === 3 ? "music" : "screen",
          ),
      );
    }
    const i = available[0];
    last.current = i;
    if (i && pageId === 3) pick(i.title + " " + i.artist);
    return respond(
      i
        ? context +
            ". Try " +
            i.title +
            ". " +
            i.why +
            (pageId === 3
              ? ". Use the listening link for playback."
              : /near me/.test(q)
                ? ". Use online event search for nearby listings."
                : "")
        : context + ". Nothing fits. Try a longer time.",
    );
  }
  const voice = useVoice(p, command, (text) =>
    type((old) => (old.trim() ? old.trimEnd() + " " + text : text)),
    beta,
  );
  const prep = useModelPreparation({
    ready: p.ready, automatic: p.prepareOnLaunch,
    expression: p.expressionEngine === "emotiefflib" || p.compareExpressions,
    local: chatMode === "local" || chatMode === "auto",
    neural: p.speak && p.ttsEngine === "kokoro",
    whisper: p.wake && p.wakeEngine === "whisper",
    voice: p.ttsVoice, speed: p.ttsSpeed,
    busy: camera || voice.on || voice.state.startsWith("Speaking") || voice.state === "Processing",
  });
  useEffect(() => {
    if (prep.startupDone && !prep.startupCancelled) voice.startOnLaunch();
  }, [prep.startupDone, prep.startupCancelled]);
  function closeChat() {
    setChatPopup(false);
    requestAnimationFrame(() => chatLauncher.current?.focus());
  }
  useEffect(() => {
    if (!chatPopup) return;
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape") closeChat();
    }
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [chatPopup]);
  useEffect(() => {
    function off() {
      if (document.hidden) {
        setProposedAction(null);
        enable(false);
        voice.stopBrowser();
      }
    }
    document.addEventListener("visibilitychange", off);
    return () => document.removeEventListener("visibilitychange", off);
  }, []);
  function update(i: Item, v: Feedback[string]) {
    feedback({ ...fb, [i.id]: { ...fb[i.id], ...v } });
  }
  function field(key: keyof Pref, label: string) {
    return (
      <label>
        {label}
        <input
          value={String(p[key])}
          maxLength={key === "region" ? 2 : 80}
          onChange={(e) => {
            if (key === "wakePhrase" || key === "wakeAlias") {
              voice.stop();
              voice.clearTest();
            }
            pref({
              ...(key === "wakePhrase" ? { wakeAlias: "" } : {}),
              [key]:
                key === "region"
                  ? e.target.value.toUpperCase()
                  : e.target.value,
            });
          }}
        />
      </label>
    );
  }
  function toggle(key: keyof Pref, label: string) {
    return (
      <label className="check">
        <input
          type="checkbox"
          checked={!!p[key]}
          disabled={beta && ["wake", "followup", "wakeChime", "autoFinishDictation", "prepareOnLaunch", "textSignal", "voiceSignal"].includes(key)}
          onChange={() => {
            if (
              key === "wake" ||
              key === "autoFinishDictation" ||
              key === "textSignal" ||
              key === "voiceSignal" ||
              key === "wakeChime" ||
              key === "speak" ||
              key === "followup"
            ) {
              voice.stop();
              voice.clearTest();
            }
            if (key === "textSignal" || key === "voiceSignal") setReview(null);
            pref({ [key]: !p[key], ...(key === "wake" && p.wake ? {launchVoice: false} : {}) });
          }}
        />
        {label}
      </label>
    );
  }
  const privacy = (
    <div className="panel stack settings-panel">
      <h2>Camera and microphone</h2>
      {beta ? <p>Beta camera frames are sent to the host PC for expression estimates, not proof of your feelings. AI questions and recent chat turns go to its local model. Browser speech may send audio to the browser provider. Camera and speech require your explicit permission. Offline wake mode and hosted AI are disabled.</p> : <p>The camera and microphone start only when you enable them, including the optional microphone startup setting. Local voice continues while this tab is open, even when minimized; closing or reloading stops it. Switching tabs stops camera and browser dictation. Local camera frames and voice recordings are processed in memory and discarded. Browser dictation may upload audio.</p>}
      <button onClick={() => openSettings("Voice & AI")}>Microphone, voice and hosted AI permissions</button>
      <h2>Local data and online services</h2>
      <p>Local preferences, saves and journal entries are visible to anyone using this browser profile. Online discovery sends genre queries and your selected region to TMDB, not camera or microphone data. Searches share entered city with Ticketmaster or search terms with Apple. Artwork loads from providers. Offline mode keeps the catalogue local; external links and browser speech recognition may still use the network.</p>
      <p>Hosted AI requires separate permission to share question text and recent hosted Q&A. Camera frames, recordings, journal and API keys are not included. Meal suggestion links share no mood or location.</p>
      <button onClick={() => openSettings("Features")}>Manage journaling, online listings and optional mood checks</button>
      <button onClick={() => nav(6)}>View or export journal</button>
    </div>
  );
  const settings = (
    <div className="settings-layout">
      <div className="settings-categories" role="group" aria-label="Settings categories">
        {settingsCategories.map(category => (
          <button key={category} aria-pressed={settingsCategory === category}
            onClick={() => setSettingsCategory(category)}>{category}</button>
        ))}
      </div>
      <section className="panel stack settings-panel" aria-label={settingsCategory}>
        <h2>{settingsCategory}</h2>
        {settingsCategory === "Appearance" && <>
      {toggle("light", "Light theme")}
      {toggle("adaptiveGradients", "Adapt gradients to recommendation mood")}
      <p>Keep a fixed lavender palette, or let the colors follow your held mood selection.</p>
        </>}
        {settingsCategory === "Content" && <>
      {field("name", "First name or nickname")}
      {field("genres", "Favourite genres · comma separated")}
      {field("language", "Preferred languages")}
      {field("subscriptions", "Streaming services · comma separated")}
      {field("region", "Country code · e.g. IN")}
      {field("city", "City · optional")}
      <label>
        Hold recommendation snapshot for
        <select
          value={p.hold}
          onChange={(e) => pref({ hold: +e.target.value })}
        >
          {[1, 5, 10, 20, 30].map((n) => (
            <option value={n} key={n}>
              {n} min
            </option>
          ))}
        </select>
      </label>

        </>}
        {settingsCategory === "Features" && <>
      {toggle("history", "Save mood snapshots and notes on this browser")}
      {toggle("online", "Online listings and artwork")}
      {toggle("foodSuggestions", "Optional meal idea popups")}
      <p>Meal ideas are optional suggestions, not medical advice. Choose what suits you; links open delivery websites and share no mood or location.</p>
      <h3>Optional mood checks</h3>
      {toggle("textSignal","Check wording in personal messages locally")}
      {toggle("voiceSignal","Check tone in local Whisper commands")}
      <p>Checks use English text and accepted voice commands. Start local listening separately for voice. A combined estimate needs your confirmation before it changes your selection. Model scores can be wrong.</p>
      <SignalSetup />
        </>}
        {settingsCategory === "Expression models" && <>
          <label>Expression model
            <select value={p.expressionEngine} disabled={camera}
              onChange={e => pref({expressionEngine: e.target.value as Pref["expressionEngine"]})}>
              <option value="emotiefflib">EmotiEffLib (default)</option>
              <option value="mobilefacenet">MobileFaceNet (original)</option>
            </select>
          </label>
          <label className="check">
            <input type="checkbox" checked={p.compareExpressions} disabled={camera || beta}
              onChange={e => pref({compareExpressions: e.target.checked})} />
            Compare both models on the same camera frame
          </label>
          <p>{camera ? "Turn off the camera before changing models." : "Only the selected model updates the Auto mood estimate. Comparison uses more CPU."}</p>
          <p>EmotiEffLib requires its separately installed ONNX model. If it is unavailable, follow the setup guide in README.md or select MobileFaceNet. Neither model confirms how you feel.</p>
          <button onClick={() => nav(1)}>Open Live Monitor</button>
        </>}
        {settingsCategory === "Voice & AI" && <>
      {beta ? <p>Beta supports manual browser speech only. Offline wake phrase, dictation, neural voice and hosted AI are disabled.</p> : toggle("wake", "Use offline continuous wake-phrase mode")}
      <label className="check">
        <input type="checkbox" checked={p.launchVoice && p.wake} disabled={!p.wake}
          onChange={event => {
            voice.stop();
            pref({launchVoice: event.target.checked});
          }} />
        Start local voice assistant when the app opens
      </label>
      <small>Off by default. Opt in only when everyone nearby agrees to the local microphone session.
        Starts on the next app opening, after preparation. Stop voice is available on every page.
        Browser audio may need a click before the first spoken reply or chime.</small>
      {field("wakePhrase", "Wake phrase (2–8 English words)")}
      {toggle("wakeChime", "Play a chime when the assistant wakes")}
      {toggle("followup", "Allow hands-free follow-up replies")}
      <h3>General Q&A</h3>
      <label>
        General Q&A engine
        <select
          value={chatMode}
          onChange={(e) => {
            voice.stop();
            pref({
              chatMode: e.target.value,
              localChat: false,
              hostedConsent: false,
            });
          }}
        >
          <option value="basic">Basic · no AI model required</option>
          <option value="local">Local AI · compact Ollama model</option>
          <option value="hosted" disabled={beta}>
            Hosted AI · no local language model required
          </option>
          <option value="auto" disabled={beta}>Automatic · local first, faster fallback</option>
        </select>
      </label>
      {(chatMode === "hosted" || chatMode === "auto") && (
        <>
          <label className="check">
            <input
              type="checkbox"
              checked={p.hostedConsent}
              onChange={(e) => {
                voice.stop();
                pref({ hostedConsent: e.target.checked });
              }}
            />
            Allow sharing general question text and recent hosted Q&A with the
            configured server
          </label>
          <p role="status">
            {hostedConfigured === null
              ? "Checking hosted configuration…"
              : hostedConfigured
                ? "Hosted server configured; availability will be checked on request."
                : "No hosted AI service is configured. Built-in commands remain available."}
          </p>
          <p>
            Hosted AI sends typed or transcribed questions and up to eight prior
            hosted messages over the internet. Local chat history, recordings,
            camera frames, journal and API keys are not included. Avoid sharing
            private information. Hosted processing requires separate permission
            even in Automatic mode.
          </p>
        </>
      )}
      {chatMode !== "basic" && (
        <>
          <p>
            AI responses may be inaccurate. Local Qwen3 Instruct can suggest
            limited app actions; you must confirm them before they run.
            Hosted AI cannot control the app.
          </p>
          <button
            onClick={() => {
              voice.stop();
              setProposedAction(null);
              conversation.current = [];
              hostedConversation.current = [];
              setChatSource("");
              answer("Q&A context cleared.");
            }}
          >
            Clear Q&A context
          </button>
        </>
      )}
      <p>
        After an answer, listen for up to 15 seconds for a reply, up to five
        turns. Say “end conversation” to return to standby. Only enable when
        people nearby consent.
      </p>
      <h3>Speech recognition</h3>
      <label>
        Offline wake and command speech engine
        <select
          value={p.wakeEngine}
          onChange={(e) => {
            voice.stop();
            voice.clearTest();
            pref({ wakeEngine: e.target.value });
          }}
        >
          <option value="whisper">
            Faster Whisper · better speech recognition
          </option>
          <option value="vosk">Vosk · lightweight fallback</option>
        </select>
      </label>
      {toggle(
        "autoFinishDictation",
        "Automatically finish dictation after a pause",
      )}
      {field("wakeAlias", "Recognized pronunciation (optional, 2–8 words)")}
      <label>
        Wake phrase sensitivity
        <select
          value={p.wakeSensitivity}
          onChange={(e) => {
            voice.stop();
            voice.clearTest();
            pref({ wakeSensitivity: e.target.value });
          }}
        >
          <option value="exact">
            Exact match · fewer accidental activations
          </option>
          <option value="balanced">
            Balanced · tolerate one small spelling error
          </option>
        </select>
      </label>
      <div className="row">
        <button
          disabled={!p.wake || !voice.validWake || voice.on}
          onClick={voice.test}
        >
          Test wake phrase
        </button>
        {voice.on && <button onClick={voice.stop}>Stop listening</button>}
        <span role="status">{voice.state}</span>
        {voice.latency !== null && (
          <small>Last transcription: {voice.latency} ms</small>
        )}
      </div>
      {p.wake && !voice.validWake && (
        <p>
          Enter 2–8 English words; leave the pronunciation field empty if
          unused.
        </p>
      )}
      <p>
        Test mode listens for a single utterance for up to 12 seconds, then
        releases the microphone. No commands run. The result is not saved.
      </p>
      {voice.testResult && (
        <div className="stack">
          <p>
            {voice.testResult.heard
              ? "Heard: " + voice.testResult.heard
              : "No speech recognized."}
          </p>
          <p>
            {voice.testResult.matched
              ? "Wake phrase matched."
              : "Wake phrase did not match. Try again or set a recognized pronunciation."}
          </p>
          {!voice.testResult.matched &&
            /^[a-zA-Z]+(?: +[a-zA-Z]+){1,7}$/.test(voice.testResult.heard) &&
            voice.testResult.heard.length <= 80 && (
              <button
                onClick={() => {
                  voice.stop();
                  pref({ wakeAlias: voice.testResult!.heard });
                  voice.clearTest();
                }}
              >
                Use heard phrase as pronunciation
              </button>
            )}
          <button onClick={voice.clearTest}>Clear test result</button>
        </div>
      )}
      <p>
        Choose a distinctive phrase, then start local listening in Assistant.
        Changing the phrase, pronunciation or sensitivity stops the current
        session.
      </p>
      <h3>Spoken responses</h3>
      {toggle("speak", "Read answers aloud")}
      <label>
        Speech output engine
        <select
          value={p.ttsEngine}
          onChange={(e) => {
            voice.stop();
            pref({ ttsEngine: e.target.value });
          }}
        >
          <option value="browser">Browser voice</option>
          <option value="kokoro" disabled={beta}>Kokoro neural voice (offline, English)</option>
        </select>
      </label>
      {p.ttsEngine === "kokoro" ? (
        <label>
          Neural voice
          <select
            value={p.ttsVoice}
            onChange={(e) => {
              voice.stop();
              pref({ ttsVoice: e.target.value });
            }}
          >
            <option value="af_heart">Heart · US English</option>
            <option value="af_sarah">Sarah · US English</option>
            <option value="am_michael">Michael · US English</option>
            <option value="bf_emma">Emma · UK English</option>
            <option value="bm_george">George · UK English</option>
          </select>
        </label>
      ) : (
        field("voice", "Speech language (e.g. en-IN)")
      )}
      <label>
        Speaking speed · {p.ttsSpeed.toFixed(2)}×
        <input
          type="range"
          min="0.7"
          max="1.3"
          step="0.05"
          value={p.ttsSpeed}
          onChange={(e) => pref({ ttsSpeed: Number(e.target.value) })}
        />
      </label>
      {p.ttsEngine === "kokoro" &&
        toggle(
          "ttsSmooth",
          "Smooth speech (buffer entire answer before playback)",
        )}
      {p.ttsEngine === "kokoro" &&
        toggle("ttsFastFallback", "Use local system voice if Kokoro takes over 4 seconds to start")}
      {voice.ttsNote && <small role="status">{voice.ttsNote}</small>}

        </>}
        {settingsCategory === "Model preparation" && <>
          {toggle("prepareOnLaunch", "Prepare installed models automatically on launch")}
          {beta ? <p>Model preparation is managed by the beta host.</p> : prep.controls}
        </>}
      </section>
    </div>
  );
  function art(i: Item) {
    let image = meta[i.id]?.art;
    return image ? (
      <img className="art" src={image} alt={i.title} />
    ) : (
      <div
        aria-hidden="true"
        className={"art scene s" + (items.indexOf(i) % 5) + " " + i.kind}
      >
        <b />
        {i.kind === "Music" ? (
          <AudioLines />
        ) : i.kind === "Activities" ? (
          <Compass />
        ) : null}
      </div>
    );
  }
  function card(i: Item & { why?: string }) {
    const v = fb[i.id] || {},
      d = meta[i.id],
      search = encodeURIComponent(i.title + " " + (i.artist || "")),
      music = i.kind === "Music";
    return (
      <article className="rec-card catalogue-card" key={i.id}>
        <RecommendationArtwork src={meta[i.id]?.art} kind={screen(i) ? "screen" : music ? "music" : "activity"} />
        <div className="body">
          <small>
            {i.kind} · {i.year || i.artist || i.place} ·{" "}
            {i.kind === "Music" || i.kind === "TV" ? "≈ " : ""}
            {i.min} min
          </small>
          <h3>{i.title}</h3>
          <em>{i.why || i.genre}</em>
          <details>
            <summary
              onClick={() => {
                last.current = i;
              }}
            >
              Details & links
            </summary>
            <p>{d?.description || i.desc}</p>
            <p>
              {i.genre} · {i.mood} ·{" "}
              {d?.languages?.join(", ") || i.lang || i.when} {i.cost}
            </p>
            {screen(i) ? (
              <>
                <p>
                  TMDB {d?.rating ?? "—"}/10 · Age {d?.cert || "unverified"} ·{" "}
                  {p.region}
                </p>
                <p>{d?.providers?.join(" / ") || "Availability unverified"}</p>
                <a
                  href={
                    d?.url ||
                    "https://www.themoviedb.org/" +
                      i.id +
                      "/watch?locale=" +
                      p.region
                  }
                  target="_blank"
                  rel="noreferrer"
                >
                  {d?.providers?.length
                    ? "Watch options"
                    : "Check availability"}{" "}
                  ↗
                </a>{" "}
                ·{" "}
                <a
                  href={
                    d?.trailer ||
                    "https://www.themoviedb.org/" + i.id + "/videos"
                  }
                  target="_blank"
                  rel="noreferrer"
                >
                  {d?.trailer ? "Trailer" : "Videos"} ↗
                </a>
              </>
            ) : music ? (
              <>
                <a
                  href={
                    "https://music.apple.com/" +
                    p.region.toLowerCase() +
                    "/search?term=" +
                    search
                  }
                  target="_blank"
                  rel="noreferrer"
                >
                  Apple Music ↗
                </a>{" "}
                ·{" "}
                <a
                  href={"https://open.spotify.com/search/" + search}
                  target="_blank"
                  rel="noreferrer"
                >
                  Spotify ↗
                </a>
                {p.online && (
                  <button
                    onClick={() => {
                      pick(i.title + " " + i.artist);
                      nav(3);
                    }}
                  >
                    Look up track
                  </button>
                )}
              </>
            ) : (
              i.cost === "Paid" && (
                <a
                  href={
                    "https://www.google.com/maps/search/?api=1&query=" +
                    encodeURIComponent("science museum " + p.city)
                  }
                  target="_blank"
                  rel="noreferrer"
                >
                  Find on map ↗
                </a>
              )
            )}
          </details>
          <div className="actions">
            {[Bookmark, ThumbsUp, ThumbsDown, EyeOff].map((Icon, n) => (
              <button
                key={n}
                aria-label={
                  ["Save", "Like", "Dislike", "Hide"][n] + " " + i.title
                }
                aria-pressed={[!!v.save, v.vote === 1, v.vote === -1, false][n]}
                onClick={() =>
                  update(
                    i,
                    [
                      { save: !v.save },
                      { vote: v.vote === 1 ? 0 : 1 },
                      { vote: v.vote === -1 ? 0 : -1 },
                      { hide: true },
                    ][n],
                  )
                }
              >
                <Icon />
              </button>
            ))}
          </div>
        </div>
      </article>
    );
  }
  function grid(list: (Item & { why?: string })[]) {
    return list.length ? (
      <div className="grid rec-grid">{list.map(card)}</div>
    ) : (
      <p>No picks yet. Save something or loosen your filters.</p>
    );
  }
  const controls = (
    <div className="row controls">
      <label>
        Mood
        <select aria-label="Mood" value={manual} onChange={(e) => confirmMood(e.target.value)}>
          <option value="">Auto · {autoMood.name}</option>
          {moods.map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
      </label>
      <label>
        Mode
        <select value={mode} onChange={(e) => modeSet(e.target.value)}>
          {["Match", "Change", "Surprise"].map((m, n) => (
            <option key={m} value={m}>
              {["Match my mood", "Change my mood", "Surprise me"][n]}
            </option>
          ))}
        </select>
      </label>
      {mode === "Change" && (
        <label>
          Goal
          <select value={goal} onChange={(e) => aim(e.target.value)}>
            {moods.slice(0, -1).map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
        </label>
      )}
      <label>
        Minutes
        <input
          type="number"
          placeholder="Any"
          min={1}
          max={999}
          value={f.minutes || ""}
          onChange={(e) => filter({ ...f, minutes: +e.target.value })}
        />
      </label>
      <button
        onClick={() => {
          const fresh = captureCurrentMood();
          shuffle(seed + 1);
          if (p.online && (page === 0 || page === 2))
            void loadOnline(
              "all",
              "",
              mode === "Change" ? goal : fresh,
              f.minutes,
            );
          if (p.online && (page === 0 || page === 3))
            void musicDiscovery.load(
              "",
              mode === "Change" ? goal : fresh,
              f.minutes,
            );
        }}
      >
        <RefreshCw />
        Refresh · New picks
      </button>
    </div>
  );
  const hero = showScreenFallback && showMusicFallback ? ranked[0] : undefined;
  const musicPanel = p.online && (
    <MusicDiscoveryPanel
      {...musicDiscovery}
      onLoad={(style) => {
        const fresh = captureCurrentMood();
        void musicDiscovery.load(
          style,
          mode === "Change" ? goal : fresh,
          f.minutes,
        );
      }}
    />
  );
  const discoveryPanel = p.online && (
    <TMDBPanel
      items={onlinePicks}
      note={onlineNote}
      busy={onlineBusy}
      region={p.region}
      onLoad={(kind, genre) => {
        const fresh = captureCurrentMood();
        void loadOnline(
          kind,
          genre,
          mode === "Change" ? goal : fresh,
          f.minutes,
        );
      }}
    />
  );
  useEffect(() => {
    document
      .querySelector("nav [aria-current]")
      ?.scrollIntoView({ inline: "nearest", block: "nearest" });
  }, [page]);
  const section = (name: string, n: number, list: Item[]) => (
    <section>
      <h2>
        {name}{" "}
        <button onClick={() => nav(n)}>
          See all <ArrowUpRight />
        </button>
      </h2>
      {grid(list.slice(0, 3))}
    </section>
  );
  function sendDraft() {
    if (!query.trim() || voice.dictating) return;
    void voice.send(query);
    type("");
  }
  const ask = (compact: boolean) => (
    <form
      className="row chat-input-row"
      onSubmit={(e) => {
        e.preventDefault();
        sendDraft();
      }}
    >
      <textarea
        rows={compact ? 1 : 2}
        aria-label="Message"
        placeholder="Type a message…"
        value={query}
        onChange={(e) => type(e.target.value)}
        onKeyDown={event => {
          if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
            event.preventDefault();
            sendDraft();
          }
        }}
      />
      <button className="primary chat-send" type="submit" disabled={voice.dictating || !query.trim()}><Send /> Send</button>
    </form>
  );
  const conversationActions = (
    <>
            {review && <ReviewPanel review={review} dismiss={()=>setReview(null)}
              accept={mood=>void voice.send("use " + mood)} />}
            {proposedAction && proposedAction.expiresAt > now && (
              <section className="panel stack" aria-label="Suggested app action">
                <strong>{proposedAction.label}?</strong>
                <div className="row">
                  <button onClick={() => void voice.send("confirm action")}>Confirm action</button>
                  <button onClick={() => void voice.send("cancel action")}>Cancel action</button>
                </div>
                <small>Expires after one minute or a new command.</small>
              </section>
            )}
            {!!choices.length && (
              <section className="panel stack">
                <h2>Choose a recommendation</h2>
                <div className="row">
                  {choices.map((option, index) => (
                    <button
                      key={index}
                      onClick={() => voice.send("number " + (index + 1))}
                    >
                      {index + 1}. {option.title}
                      {option.kind === "music"
                        ? " · " + option.item.artist
                        : ""}
                    </button>
                  ))}
                  <button onClick={clearChoices}>Cancel</button>
                </div>
                {p.wake && (
                  <small>
                    {p.followup && voice.on
                      ? "Reply during the follow-up window with a number or title."
                      : "Say your wake phrase, then the number or title."}
                  </small>
                )}
              </section>
            )}
            {selectedChoice && selectedChoice.kind !== "offline" && (
              <section className="panel stack">
                <h2>{selectedChoice.title}</h2>
                <div className="row">
                  {selectedChoice.kind === "music" ? (
                    <>
                      <a
                        href={selectedChoice.item.apple}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Open on Apple Music
                      </a>
                      {selectedChoice.item.youtube && (
                        <a
                          href={selectedChoice.item.youtube}
                          target="_blank"
                          rel="noreferrer"
                        >
                          Open YouTube match
                        </a>
                      )}
                    </>
                  ) : (
                    <a
                      href={
                        selectedChoice.item.watch || selectedChoice.item.tmdb
                      }
                      target="_blank"
                      rel="noreferrer"
                    >
                      {selectedChoice.item.watch
                        ? "Open watch listings"
                        : "Open TMDB details"}
                    </a>
                  )}
                  <button onClick={() => setSelectedChoice(null)}>
                    Dismiss
                  </button>
                </div>
              </section>
            )}

    </>
  );
  const chatConversation = (compact: boolean) => (
    <div className={"chat-conversation" + (compact ? " chat-compact" : "")}>
      {voice.controls}
      {!compact && !voice.on && <small className="assistant-mic-note">{p.wake ? "Local listening stays on until stopped. Enable only when everyone nearby agrees." : "Browser speech recognition may send audio to your browser provider."}</small>}
      <ChatTranscript log={voice.log} pending={voice.state === "Processing"}
        onPrompt={compact ? undefined : text => { type(text); requestAnimationFrame(() => document.querySelector<HTMLTextAreaElement>(".assistant-chat-panel textarea")?.focus()); }}>
        {conversationActions}
      </ChatTranscript>
      <div className="chat-status">
        {chatSource && <small role="status">{chatSource}</small>}
        {voice.ttsNote && <small role="status">{voice.ttsNote}</small>}
        {voice.latency !== null && <small>Last transcription: {voice.latency} ms</small>}
      </div>
      <div className="chat-composer">
        {ask(compact)}
        <div className="chat-composer-tools">{voice.dictationControls}{!compact && <small>Enter to send · Shift+Enter for a new line</small>}</div>
      </div>
    </div>
  );
  const list = ranked.filter((i) =>
    page === 2 ? screen(i) : i.kind === pages[page],
  );
  const palette = appearancePalette(mood, p.adaptiveGradients);
  return (
    <div
      className={p.light ? "app light" : "app"}
      style={{ "--accent": palette.accent, "--ambient-secondary": palette.secondary } as CSSProperties}
    >
      {!p.ready ? (
        <main className="welcome">
          {beta && <p className="beta-notice" role="note">Private beta · Camera frames and AI questions go to the host PC when enabled. Browser speech may use your browser provider. Avoid private information and use separate browser profiles.</p>}
          <AudioLines size={54} />
          <h1>Mood Companion</h1>
          <p>
            Find a film, a song or a small thing to do. Start manually, or
            enable a camera session later. Your expression is only a clue. You
            decide how you feel.
          </p>
          {field("name", "What should we call you? (optional)")}
          <p>
            Camera, microphone, online listings and journaling start off.
            Preferences and saves stay in this browser. Voice recognition may
            send audio to your browser provider.
          </p>
          <div className="row">
            <button
              className="primary"
              onClick={() => pref({ ready: true, online: true })}
            >
              Explore online <ArrowUpRight />
            </button>
            <button onClick={() => pref({ ready: true, online: false })}>
              Explore offline
            </button>
          </div>
        </main>
      ) : (
        <>
          <aside className="app-sidebar">
            <strong>
              <AudioLines />
              Mood Companion
            </strong>
            <nav>
              {pages.map((name, n) => {
                const Icon = icons[n];
                return (
                  <button
                    key={n}
                    aria-current={page === n ? "page" : undefined}
                    onClick={() => nav(n)}
                  >
                    <Icon />
                    {name}
                  </button>
                );
              })}
            </nav>
          </aside>
          <main>
            {beta && <p className="beta-notice" role="note">Private beta · Camera frames and AI questions go to the host PC when enabled. Browser speech may use your browser provider. Avoid private information and use separate browser profiles.</p>}
            <header className="app-header">
              <small>
                {p.online
                  ? onlineState === "fallback"
                    ? "Offline fallback · online unavailable"
                    : onlineBusy
                      ? "Connecting · " + p.region
                      : "Online · " + p.region
                  : "Offline · curated"}{" "}
              </small>
              <div className="row header-actions">
                <FoodSuggestions enabled={p.foodSuggestions} mood={current.name} source={current.source} region={p.region} online={p.online} now={now} />
                {camera && (
                  <button className="active" onClick={() => enable(false)}>
                    <Camera />
                    Stop camera
                  </button>
                )}
                {(voice.on || voice.state.startsWith("Speaking")) && (
                  <button className="active" onClick={voice.stop}>
                    <Mic /> Stop voice · {voice.state}
                  </button>
                )}
                {(voice.state.startsWith("Speaking") ||
                  voice.state === "Processing") && (
                  <button onClick={voice.interrupt}>Interrupt response</button>
                )}
                {!voice.on && voice.state.startsWith("Local voice") && (
                  <small role="status">{voice.state}</small>
                )}
                <button
                  aria-label="Toggle theme"
                  onClick={() => pref({ light: !p.light })}
                >
                  {p.light ? <Moon /> : <Sun />}
                </button>
              </div>
            </header>
            {page !== 5 && prep.preparing && (
              <div className="row launch-status" role="status">
                <small>Preparing {prep.preparingLabel}…</small>
                <button onClick={prep.cancel}>Cancel preparation</button>
              </div>
            )}
            {page !== 5 && !prep.preparing && prep.messages.length > 0 && (
              <details className="launch-status">
                <summary>Model preparation results</summary>
                {prep.messages.map((message, i) => <small key={i} style={{display: "block"}}>{message}</small>)}
              </details>
            )}

            <p className="page-date">
              {date.toLocaleString(undefined, {
                weekday: "long",
                day: "numeric",
                month: "long",
                hour: "2-digit",
                minute: "2-digit",
              })}
            </p>
            <h1>
              {page
                ? pages[page]
                : "Good " +
                  (date.getHours() < 12
                    ? "morning"
                    : date.getHours() < 18
                      ? "afternoon"
                      : "evening") +
                  (p.name ? ", " + p.name : "")}
            </h1>
            {page < 5 && controls}
            {page < 5 && (
              <p>
                {moodDescription()}.{" "}
                {mode === "Change"
                  ? "Recommendations target " + goal + "."
                  : manual
                    ? "Recommendations use your selection."
                    : snap.until
                      ? "Recommendations held at " +
                        snap.name +
                        " until " +
                        new Date(snap.until).toLocaleTimeString() +
                        "."
                      : "Recommendations are not mood-filtered."}
              </p>
            )}
            {reply && page !== 5 && !chatPopup && <p role="status">{reply}</p>}
            {reply && page !== 5 && !chatPopup && chatSource && (
              <small role="status">{chatSource}</small>
            )}
            {reply && page !== 5 && !chatPopup && voice.ttsNote && (
              <small role="status">{voice.ttsNote}</small>
            )}
            {page !== 5 && !chatPopup && conversationActions}
            {page < 5 && notice && <p>{notice}</p>}
            <CameraPanel
              visible={page === 1 || (page === 0 && camera)}
              active={camera}
              setActive={(value) => { if (!value || !beta || window.confirm("Send camera frames to the beta host PC for expression analysis? You can stop at any time.")) enable(value); }}
              report={report}
              engine={p.expressionEngine}
              compare={p.compareExpressions}
              current={current}
              openModelSettings={() => openSettings("Expression models")}
            />
            {page === 0 && (
              <>
                <div className="row shortcuts">
                  <button onClick={() => nav(1)}>
                    <ScanFace />
                    Live monitor
                  </button>
                  <button onClick={() => nav(5)}>
                    <Mic />
                    Voice assistant
                  </button>
                </div>
                {hero && (
                  <div className="hero">
                    {art(hero)}
                    <div>
                      <small>Featured · {hero.kind}</small>
                      <h2>{hero.title}</h2>
                      <p>{hero.desc}</p>
                      <p>{hero.why}</p>
                      <button
                        className="primary"
                        onClick={() => {
                          last.current = hero;
                          nav(screen(hero) ? 2 : hero.kind === "Music" ? 3 : 4);
                          filter({ ...filters, q: hero.title });
                        }}
                      >
                        Explore pick <ArrowUpRight />
                      </button>
                    </div>
                  </div>
                )}
                {discoveryPanel}
                {showScreenFallback &&
                  section(
                    p.online ? "Movies & TV · offline fallback" : "Movies & TV",
                    2,
                    ranked.filter(screen),
                  )}
                {!p.online && (
                  <button onClick={() => pref({ online: true })}>
                    Enable online recommendations
                  </button>
                )}
                {musicPanel}
                {showMusicFallback &&
                  section(
                    p.online ? "Music · offline fallback" : "Music",
                    3,
                    ranked.filter((i) => i.kind === "Music"),
                  )}
                {section(
                  "Things to do",
                  4,
                  ranked.filter((i) => i.kind === "Activities"),
                )}
                {p.online ? (
                  <Online music={false} p={p} initial={p.city} />
                ) : (
                  <button onClick={() => openSettings("Features")}>
                    Enable online listings for events
                  </button>
                )}
                {!!saved.length && section("Saved", 7, saved)}
                {entries.length > 0 && (
                  <section>
                    <h2>Recent moods</h2>
                    {entries.slice(0, 3).map((e) => (
                      <button key={e.date} onClick={() => nav(6)}>
                        {e.mood} · {e.source}
                      </button>
                    ))}
                  </section>
                )}
              </>
            )}
            {page >= 2 && page <= 4 && (
              <>
                {showCatalogue && (
                  <div className="row panel">
                    <input
                      placeholder="Search catalogue"
                      value={f.q}
                      onChange={(e) => filter({ ...f, q: e.target.value })}
                    />
                    {(
                      ["genre", "language", "year", "place", "cost"] as const
                    ).map((k) => {
                      let values = [
                        ...new Set(
                          items
                            .filter((i) =>
                              page === 2 ? screen(i) : i.kind === pages[page],
                            )
                            .map((i) => i[k === "language" ? "lang" : k])
                            .filter(Boolean),
                        ),
                      ];
                      return values.length ? (
                        <select
                          key={k}
                          aria-label={k}
                          value={f[k] || ""}
                          onChange={(e) =>
                            filter({
                              ...f,
                              [k]:
                                k === "year" ? +e.target.value : e.target.value,
                            })
                          }
                        >
                          <option value="">Any {k}</option>
                          {values.map((v) => (
                            <option key={v}>{v}</option>
                          ))}
                        </select>
                      ) : null;
                    })}
                    {page === 2 && p.online && (
                      <>
                        <input
                          placeholder="Provider"
                          value={f.platform}
                          onChange={(e) =>
                            filter({ ...f, platform: e.target.value })
                          }
                        />
                        <input
                          type="number"
                          min="0"
                          max="10"
                          placeholder="Min rating"
                          value={f.rating || ""}
                          onChange={(e) =>
                            filter({ ...f, rating: +e.target.value })
                          }
                        />
                      </>
                    )}
                    <button onClick={() => filter(filters)}>Reset</button>
                  </div>
                )}
                {page === 3 && showMusicFallback && (
                  <div className="row">
                    <h3>Playlists</h3>
                    {["Ambient", "Pop", "Classical"].map((g) => (
                      <button
                        key={g}
                        onClick={() => filter({ ...filters, genre: g })}
                      >
                        {g}
                      </button>
                    ))}
                  </div>
                )}
                {page === 2 && discoveryPanel}
                {page === 3 && musicPanel}
                {(page === 2 || page === 3) && showCatalogue && (
                  <h2>
                    {p.online
                      ? "Offline fallback catalogue"
                      : "Offline catalogue"}
                  </h2>
                )}
                {showCatalogue && grid(list)}
                {page > 2 && p.online && (
                  <Online
                    music={page === 3}
                    p={p}
                    initial={page === 3 ? track : p.city}
                  />
                )}
              </>
            )}
            {page === 5 && (
              <div className="assistant-layout">
                <section className="panel assistant-chat-panel" aria-label="Assistant conversation">
                  {chatConversation(false)}
                </section>
                <aside className="assistant-session stack" aria-label="Assistant session details">
                  <section className="panel stack assistant-context">
                    <h2>Mood context</h2>
                    <h3>{current.name}</h3>
                    <small>{moodDescription()}. {mode === "Change" ? "Recommendations target " + goal + "." : "New recommendations use the latest available mood."}</small>
                    <button onClick={() => nav(1)}><ScanFace /> Live monitor</button>
                  </section>
                  <section className="panel stack assistant-context">
                    <h2>Voice & AI</h2>
                    <div className="session-detail"><span>Q&A engine</span><strong>{chatMode === "local" ? "Local AI" : chatMode === "hosted" ? "Hosted AI" : chatMode === "auto" ? "Automatic" : "Basic"}</strong></div>
                    <div className="session-detail"><span>Wake phrase</span><strong>{p.wake ? p.wakePhrase : "Off"}</strong></div>
                    <div className="session-detail"><span>Spoken answers</span><strong>{p.speak ? p.ttsEngine === "kokoro" ? "Kokoro" : "Browser voice" : "Off"}</strong></div>
                    {p.voiceSignal && <small>{p.wake && p.wakeEngine === "whisper"
                      ? "Voice checks on. Say “check my tone” after the wake cue."
                      : "Voice checks require offline wake mode with Faster Whisper."}</small>}
                    <button onClick={() => openSettings("Voice & AI")}>Voice settings</button>
                    <details className="assistant-help">
                      <summary>Listening and dictation</summary>
                      <p>{p.wake
                        ? `Local microphone stays active until stopped or the tab closes. Say “${p.wakePhrase}” followed by your command, or say the phrase, wait for ${p.wakeChime ? "the chime" : "the Awake indicator"}, then speak within 8 seconds. Only enable it when everyone nearby agrees. Audio stays on this PC.`
                        : "Tap Listen for one command. Browser speech recognition may send audio to your browser provider."}</p>
                      <p>Dictate, review the recognized text, then send. Stop wake listening first.</p>
                    </details>
                  </section>
                  <section className="panel stack assistant-context assistant-preparation">
                    <h2>Model preparation</h2>
                    {beta ? <p>Model preparation is managed by the beta host.</p> : prep.controls}
                  </section>
                </aside>
              </div>
            )}
            {page === 10 && <FunMode mood={current.name} beforePlay={voice.stop} />}
            {page === 6 && (
              <Journal
                entries={entries}
                set={journal}
                feedback={fb}
                enabled={p.history}
                toggle={() => pref({ history: !p.history })}
                current={current.name}
                currentSource={current.source}
                onLog={() => record(current.name, current.source === "camera" ? "Estimated" : "Confirmed")}
              />
            )}
            {page === 7 && (
              <>
                {grid(saved)}
                {onlineSaved.length > 0 && (
                  <section className="stack saved-online-list">
                    <h2>Saved online recommendations</h2>
                    {onlineSaved.map((option, index) => (
                      <div
                        className="row panel"
                        key={option.kind + option.title}
                      >
                        <strong>{option.title}</strong>
                        {p.online && option.kind === "music" && (
                          <a
                            href={option.item.apple}
                            target="_blank"
                            rel="noreferrer"
                          >
                            Apple Music
                          </a>
                        )}
                        {p.online && option.kind === "screen" && (
                          <a
                            href={option.item.watch || option.item.tmdb}
                            target="_blank"
                            rel="noreferrer"
                          >
                            View details
                          </a>
                        )}
                        <button
                          onClick={() =>
                            setOnlineSaved((old) =>
                              old.filter((_, i) => i !== index),
                            )
                          }
                        >
                          Remove
                        </button>
                      </div>
                    ))}
                  </section>
                )}
                <h2>Hidden</h2>
                {items
                  .filter((i) => fb[i.id]?.hide)
                  .map((i) => (
                    <button
                      key={i.id}
                      onClick={() => update(i, { hide: false })}
                    >
                      Restore {i.title}
                    </button>
                  ))}
              </>
            )}
            {page === 8 && settings}
            {page === 9 && (
              <>
                {privacy}
                <button
                  onClick={() => {
                    if (
                      confirm("Remove all Mood Companion data in this browser?")
                    ) {
                      voice.stop();
                      enable(false);
                      [
                        "preferences",
                        "feedback",
                        "journal",
                        "onlineSaved",
                      ].forEach((k) => localStorage.removeItem(storagePrefix + k));
                      sessionStorage.removeItem("mc.foodPopupAt");
                      location.reload();
                    }
                  }}
                >
                  Erase all local data
                </button>
              </>
            )}
            <footer>
              Expression estimates are optional. Check age guidance before
              watching.{" "}
              {p.online && (
                <>
                  <a
                    href="https://www.themoviedb.org"
                    target="_blank"
                    rel="noreferrer"
                  >
                    <img
                      width="48"
                      src="https://upload.wikimedia.org/wikipedia/commons/8/89/Tmdb.new.logo.svg"
                      alt="TMDB"
                    />
                  </a>{" "}
                  This product uses the TMDB API but is not endorsed or
                  certified by TMDB. Watch data via JustWatch.{" "}
                  <a
                    href="https://commons.wikimedia.org/wiki/File:Tmdb.new.logo.svg"
                    target="_blank"
                    rel="noreferrer"
                  >
                    Logo credit
                  </a>
                </>
              )}
            </footer>
          </main>
          {page !== 5 && (
            <>
              {chatPopup && (
                <FloatingChat position={chatPosition} onPosition={setChatPosition}
                  onClose={closeChat} onExpand={() => {setChatPopup(false); nav(5);}}>
                  {chatConversation(true)}
                </FloatingChat>
              )}
              <div className="chat-dock">
                {voice.on && (
                  <button className="active" onClick={voice.stop} aria-label="Stop microphone">
                    <Mic /> Stop mic
                  </button>
                )}
                <button ref={chatLauncher} className="chat-launcher primary" type="button" aria-expanded={chatPopup}
                  aria-label={chatPopup ? "Close assistant chat" : "Open assistant chat"}
                  onClick={() => setChatPopup(open => !open)}>
                  <MessageCircle /> {chatPopup ? "Close chat" : "Assistant chat"}
                  {voice.on && <span className="chat-mic-dot" aria-label="Voice session active" />}
                </button>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
