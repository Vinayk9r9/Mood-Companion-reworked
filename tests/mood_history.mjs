import {test} from "node:test";
import assert from "node:assert/strict";
import {parseMoodReport, appendMood, timeline, activityPicks} from "../src/moodHistory.ts";
import {items} from "../src/core.ts";

test("explicit mood reports, including during a recommendation selection", () => {
  for (const [text, mood] of [["My mood is happy now","Happy"],["I'm feeling sad","Sad"],["I am angry today","Angry"],["I feel a bit scared","Fearful"],["Set my mood to neutral","Neutral"]])
    assert.equal(parseMoodReport(text,false)?.mood,mood);
  assert.deepEqual(parseMoodReport("I feel sad now, recommend a movie",true),{mood:"Sad",request:"recommend a movie"});
  assert.equal(parseMoodReport("happy now",true)?.mood,"Happy");
  for(const text of ["I am not sad","My friend is happy","Why am I sad?","I feel sad and angry","happy movie","I'm happy with the movie","sad"])
    assert.equal(parseMoodReport(text,false),null);
});

test("local history skips uncertain, deduplicates repeated camera estimates, preserves self reports",()=>{
  let entries=appendMood([],"Happy","Self-report",1000);
  entries=appendMood(entries,"Sad","Estimated",2000);
  assert.equal(appendMood(entries,"Sad","Estimated",3000).length,2);
  assert.equal(appendMood(entries,"Uncertain","Estimated",4000).length,2);
  entries=appendMood(entries,"Sad","Self-report",5000);
  assert.deepEqual(timeline(entries).map(e=>e.mood),["Happy","Sad","Sad"]);
  assert.equal(timeline(entries,2).length,2);
  let many=Array.from({length:1000},(_,i)=>({date:i,mood:"Happy",source:"Confirmed",note:""}));
  assert.equal(appendMood(many,"Sad","Self-report",2000).length,1000);
});

test("activity picks prioritize matching mood and avoid unrelated media",()=>{
  const happy=activityPicks(items,"Happy","Match");
  assert.ok(happy[0].mood.includes("Happy"));
  assert.ok(happy.every(i=>i.kind==="Activities"));
  assert.ok(activityPicks(items,"Sad","Match")[0].mood.includes("Sad"));
  assert.ok(activityPicks(items,"Angry","Match")[0].mood.includes("Angry"));
});
