import { useEffect, useState, useRef } from "react";
import { createPortal } from "react-dom";
import { Utensils, X } from "lucide-react";
import { mealIdea, popupDue, foodProviders } from "./foodIdeas.ts";

type Props = { enabled: boolean; mood: string; source: string; region: string; online: boolean; now: number };
export function FoodSuggestions({ enabled, mood, source, region, online, now }: Props) {
  const [idea, setIdea] = useState<{ dish: string; context: string } | null>(null);
  const last = useRef(0);
  useEffect(() => {
    try { last.current = Number(sessionStorage.getItem("mc.foodPopupAt") || 0); } catch {}
  }, []);
  function show() {
    last.current = now;
    try { sessionStorage.setItem("mc.foodPopupAt", String(now)); } catch {}
    setIdea({ dish: mealIdea(mood, new Date(now)),
      context: source === "camera" ? "Based on time of day and tentative expression estimate." :
        source === "manual" ? "Based on time of day and your selected mood." : "Based on time of day." });
  }
  useEffect(() => {
    if (!enabled) { setIdea(null); return; }
    if (source !== "none" && !idea && document.visibilityState === "visible" && popupDue(last.current, now)) show();
  }, [enabled, mood, source, now, idea]);
  if (!enabled) return null;
  const providers = online ? foodProviders(region) : [];
  return <>
    <button className="meal-trigger" onClick={show}><Utensils /> Meal idea</button>
    {idea && createPortal(<aside className="meal-popup panel stack" aria-label="Optional meal idea">
      <div className="row"><h3>Meal idea, if you're hungry</h3><button onClick={() => setIdea(null)} aria-label="Dismiss meal idea"><X /></button></div>
      <p role="status"><strong>{idea.dish}</strong></p>
      <small>{idea.context} It is just an idea; choose what suits you.</small>
      {providers.length > 0 ? <>
        <div className="row">{providers.map(provider => <a key={provider.name} href={provider.url} target="_blank" rel="noopener noreferrer">Open {provider.name}</a>)}</div>
        <small>Search for the dish on the website. Local availability is not checked.</small>
      </> : <small>{online ? "No delivery website configured for this region." : "Online links are off."}</small>}
      <button onClick={() => setIdea(null)}>Dismiss</button>
    </aside>, document.querySelector(".app") || document.body)}
  </>;
}
