import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isDoubleTap, movementCancelsTap } from "../src/lib/gestureArbitration.ts";

assert.equal(isDoubleTap(null, { itemId: "GEN.1.1", time: 100 }), false);
assert.equal(
  isDoubleTap(
    { itemId: "GEN.1.1", time: 100 },
    { itemId: "GEN.1.1", time: 360 },
  ),
  true,
);
assert.equal(
  isDoubleTap(
    { itemId: "GEN.1.1", time: 100 },
    { itemId: "GEN.1.2", time: 250 },
  ),
  false,
);
assert.equal(
  isDoubleTap(
    { itemId: "GEN.1.1", time: 100 },
    { itemId: "GEN.1.1", time: 420 },
  ),
  false,
);
assert.equal(movementCancelsTap(10, 10, 16, 17, 12), false);
assert.equal(movementCancelsTap(10, 10, 10, 30, 12), true);

const pointerDrag = readFileSync(new URL("../src/lib/pointerDrag.ts", import.meta.url), "utf8");
const globalCss = readFileSync(new URL("../src/app/globals.css", import.meta.url), "utf8");
for (const requiredLifecycle of [
  "rhelo-drag-active",
  "selectstart",
  "removeAllRanges",
  "pointercancel",
  "lostpointercapture",
  "orientationchange",
  "visibilitychange",
]) {
  assert.match(pointerDrag, new RegExp(requiredLifecycle));
}
assert.match(globalCss, /\.rhelo-drag-active[\s\S]*-webkit-touch-callout:\s*none/);
assert.match(globalCss, /\.rhelo-drag-active[\s\S]*user-select:\s*none/);

console.log("iPad gesture arbitration checks passed.");
