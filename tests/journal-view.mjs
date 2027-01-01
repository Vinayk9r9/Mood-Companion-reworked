import {test} from "node:test";
import assert from "node:assert/strict";
import {journalBuckets, journalEntries, journalGroups, journalSummary, localDateKey} from "../src/journalView.ts";
const now = +new Date(2026,11,31,15,0);
const entry = (d,mood,source) => ({date:+d,mood,source,note:""});
test("calendar buckets cover today and the preceding days, without losing empty dates", () => {
  const week = journalBuckets(7,"",now);
  assert.equal(week.length,7);
  assert.equal(localDateKey(week[0].start),"2026-12-25");
  assert.equal(localDateKey(week.at(-1).end),"2027-01-01");
  assert.equal(journalBuckets(30,"",now).length,30);
  const selected = journalBuckets(7,"2026-12-20",now);
  assert.equal(selected.length,6);
  assert.equal(localDateKey(selected[0].start),"2026-12-20");
  assert.equal(localDateKey(selected.at(-1).end),"2026-12-21");
  assert.equal(journalBuckets(1,"",now).length,6);
});
test("source filters and summaries use the same selected calendar range", () => {
  const entries = [entry(new Date(2026,11,31,10),"Happy","Self-report"),
    entry(new Date(2026,11,30,9),"Sad","Estimated"),
    entry(new Date(2026,11,30,10),"Neutral","Corrected"),
    entry(new Date(2026,11,24,23,59),"Happy","Confirmed"),
    entry(new Date(2027,0,1),"Happy","Confirmed")];
  const buckets = journalBuckets(7,"",now);
  const shown = journalEntries(entries,buckets,"all");
  assert.equal(shown.length,3);
  assert.equal(journalEntries(entries,buckets,"estimated").length,1);
  assert.equal(journalEntries(entries,buckets,"reported").length,2);
  assert.deepEqual(journalGroups(shown).map(([day,group])=>[day,group.length]),[["2026-12-31",1],["2026-12-30",2]]);
  const result = journalSummary(shown);
  assert.deepEqual([result.total,result.estimated,result.reported,result.days],[3,1,2,2]);
  assert.equal(result.counts.find(c=>c.mood==="Sad").count,1);
});
