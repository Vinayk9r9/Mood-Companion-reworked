export type FunCard = { id: string; mood: string[]; emoji: string; setup: string; punchline: string; sound: number[] };
// Original captions and short generated tones. No third-party meme media or downloads.
const cards: FunCard[] = [
  {id:"tabs",mood:["Neutral","Surprised","Happy"],emoji:"💻",setup:"Me: I will open just one browser tab.",punchline:"Also me, 37 tabs later: they're all important.",sound:[550,660,880]},
  {id:"toast",mood:["Sad","Fearful","Neutral"],emoji:"🍞",setup:"My toast when I finally sit down:",punchline:"Congratulations! You have unlocked cold toast.",sound:[660,440,330]},
  {id:"loading",mood:["Angry","Disgusted"],emoji:"⏳",setup:"The loading bar at 99%:",punchline:"I've decided this is my forever home.",sound:[330,330,660]},
  {id:"plant",mood:["Sad","Fearful","Neutral"],emoji:"🪴",setup:"My plant after I water it:",punchline:"Thank you, mysterious rain person.",sound:[440,554,660]},
  {id:"socks",mood:["Surprised","Disgusted","Happy"],emoji:"🧦",setup:"Two socks enter the washing machine.",punchline:"One sock leaves. The other begins a new life.",sound:[440,880,550]},
  {id:"pencil",mood:["Angry","Neutral","Fearful"],emoji:"✏️",setup:"My pencil when the test begins:",punchline:"Suddenly, the most dramatic break-up.",sound:[660,330,220]},
  {id:"snack",mood:["Happy","Sad","Surprised"],emoji:"🍿",setup:"Movie night preparation: complete.",punchline:"The popcorn is already gone. Movie not started.",sound:[440,660,880]},
  {id:"clock",mood:["Angry","Disgusted","Fearful"],emoji:"⏰",setup:"Waiting 30 seconds for my computer:",punchline:"I have now developed a deep appreciation for clocks.",sound:[440,440,880]},
];
export function funCards(mood: string): FunCard[] {
  const matched = cards.filter(card => card.mood.includes(mood));
  return matched.length ? matched : cards;
}

export const soundboard = [
  {id:"ta-da",gif:"snack",label:"Ta-da!",notes:[440,554,659,880]},
  {id:"boop",gif:"plant",label:"Boop",notes:[660]},
  {id:"plot-twist",gif:"socks",label:"Plot twist",notes:[330,440,330,660]},
  {id:"oops",gif:"pencil",label:"Oops!",notes:[660,440,220]},
  {id:"loading",gif:"loading",label:"Loading…",notes:[440,440,440]},
  {id:"victory",gif:"tabs",label:"Victory",notes:[523,659,784,1046]},
  {id:"question",gif:"toast",label:"Wait, what?",notes:[440,550,740]},
  {id:"dramatic",gif:"clock",label:"Dramatic moment",notes:[220,220,330,220]},
] as const;
