import {test} from "node:test";
import assert from "node:assert/strict";
import {clampPopup} from "../src/popupPosition.ts";

test("popup drag preserves legal positions and prevents off-screen placement", () => {
  const size = {width:360, height:400};
  const view = {x:0,y:0,width:1280,height:720};
  assert.deepEqual(clampPopup({x:100,y:100},size,view),{x:100,y:100});
  assert.deepEqual(clampPopup({x:-50,y:-50},size,view),{x:8,y:8});
  assert.deepEqual(clampPopup({x:2000,y:2000},size,view),{x:912,y:312});
});
test("smaller visual viewport and keyboard offsets keep the popup reachable", () => {
  const v = {x:12,y:65,width:320,height:260};
  assert.deepEqual(clampPopup({x:80,y:550},{width:304,height:244},v),{x:20,y:73});
  assert.deepEqual(clampPopup({x:900,y:900},{width:320,height:260},v),{x:12,y:65});
  assert.deepEqual(clampPopup({x:900,y:900},{width:400,height:400},v),{x:12,y:65});
});
