import {test} from "node:test";
import assert from "node:assert/strict";
import {appearancePalette} from "../src/appearance.ts";
import {colors, defaults} from "../src/core.ts";

function luminance(hex) {
  const rgb = hex.slice(1).match(/../g).map(x => parseInt(x,16)/255);
  return rgb.map(v => v <= .04045 ? v/12.92 : ((v+.055)/1.055)**2.4)
    .reduce((sum,v,i) => sum + v*[.2126,.7152,.0722][i],0);
}
test("every mood has a distinct palette and readable primary button text", () => {
  const palettes = Object.keys(colors).map(mood => appearancePalette(mood));
  assert.equal(new Set(palettes.map(p => p.secondary)).size, palettes.length);
  for (const p of palettes) {
    assert.match(p.secondary,/^#[0-9a-f]{6}$/i);
    assert.ok((luminance(p.accent)+.05)/(luminance("#141521")+.05)>=4.5);
  }
});
test("fixed palette and unknown moods fall back predictably", () => {
  assert.equal(defaults.adaptiveGradients,true);
  assert.deepEqual(appearancePalette("Happy",false),appearancePalette("Sad",false));
  assert.deepEqual(appearancePalette("Happy",false),appearancePalette("Neutral"));
  assert.deepEqual(appearancePalette("unexpected"),appearancePalette("Uncertain"));
});
