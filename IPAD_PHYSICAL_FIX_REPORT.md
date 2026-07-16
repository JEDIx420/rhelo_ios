# Rhelo iPad Physical-Device Fix Report

## Scope

Branch: `fix/ipad-physical-device-issues`

The pre-existing `README.md` modification was preserved and excluded from this work. No generated Apple project source was manually edited. The archive and IPA under `frontend/src-tauri/gen/apple/build` are generated outputs.

## Issue Results

### 1. Verse and research-card drag-and-drop

- Root cause: iPad WebKit could not complete the desktop HTML5 drag lifecycle. The existing long-press path only displayed an overlay and never tracked, hit-tested, or completed a drop.
- Confidence before implementation: very high.
- Fix: added reusable pointer-driven long-press drag infrastructure with a movement threshold, pointer capture, pointer-following preview, `elementFromPoint` target detection, cancellation on blur/orientation/backgrounding, and targeted `touch-action: pan-y`.
- Desktop HTML5 drag remains enabled.
- Desktop and pointer drops now use the same `saveDroppedPayload` persistence function.
- Touch support was also added to Study Pane definitions/occurrences, Dictionary Strong's cards, Timeline cards, and Map place/route cards.
- Remaining limitation: dynamically generated Leaflet popup quotations still use Leaflet's existing HTML5 drag binding and require device confirmation.

### 2. Blank PDF export

- Root cause: the frontend selected a document-provider destination and then performed a separate filesystem-plugin write. On iPadOS this can leave an empty placeholder or lose valid destination access.
- Confidence before implementation: moderate.
- Fix: added one native `save_session_pdf` operation that generates bytes, validates the PDF header/minimum size, opens the save destination, writes the bytes, verifies the final file length, and returns the saved byte count or a clear error.
- The frontend now displays export failures instead of silently producing an empty result.
- Added tests for English, multiline/rich content, Greek, Hebrew, Hindi, Telugu, Malayalam, Tamil, multi-page input, and empty sessions.
- Remaining limitation: visible output and document-provider behavior still require physical iPad confirmation.

### 3. Long lexicon and dictionary definitions

- Root cause: dictionary expansion depended on CSS hover, and reader tooltips deliberately truncated content to 90 characters.
- Confidence before implementation: very high.
- Fix: dictionary entries now use explicit React expanded state with Show more/Show less controls. Expanded definitions receive a touch-scrollable `dvh`-bounded body. Reader definitions display full selectable text in a bounded, scrollable overlay positioned inside the visual viewport.

### 4. App shrinking after keyboard/rotation

- Root cause: missing viewport metadata, WebKit focus zoom on small controls, and root sizing that did not follow `visualViewport`.
- Confidence before implementation: high.
- Fix: added the Next.js App Router viewport policy and a centralized `--app-height` updated from `visualViewport.height`, window resize, and orientation changes. Coarse-pointer form controls and contenteditable text are kept at 16 CSS pixels or larger.

### 5. Whole-app pinch zoom

- Root cause: the WKWebView used default webpage zoom behavior.
- Confidence before implementation: very high.
- Fix: viewport now uses `width=device-width`, `initialScale=1`, `maximumScale=1`, `userScalable=false`, and `viewportFit=cover`. Custom gesture suppression is targeted rather than globally applying `touch-action: none`.

### 6. Genealogy pan and zoom

- Root cause: the canvas only handled mouse and wheel events.
- Confidence before implementation: very high.
- Fix: replaced transient mouse state with captured pointer state stored in refs. One pointer pans, two pointers zoom, wheel zoom remains for desktop, and state resets on pointer up/cancel/lost capture, orientation change, and unmount. `touch-action: none` is limited to the genealogy surface.

### 7. Startup loading duration

- Root cause: the splash unmounted immediately when the fast local database reported ready.
- Confidence before implementation: very high.
- Fix: centralized timing values, enforced an approximately 800 ms minimum splash duration, and added a 240 ms reduced-motion-aware fade.
- Remaining limitation: delayed feature-level spinner presentation was not generalized across every view; existing fast feature loaders remain unchanged.

### 8. Map Quick Find clipping

- Root cause: the modal participated in application stacking contexts while Leaflet establishes its own panes and control layers.
- Confidence before implementation: high.
- Fix: Quick Find now renders through a `document.body` portal with centralized modal layers, safe-area padding, visual-viewport-bounded height, and an internal momentum-scrolling result body. The backdrop covers and intercepts the full app above Leaflet.

### 9. TTS voice consistency

- Root cause: English never selected a voice, non-English selection accepted the first matching result, and each request did not fully reset voice/rate/pitch/volume.
- Confidence before implementation: high.
- Fix: every native request now normalizes an explicit locale, stops current speech, deterministically selects a saved voice or preferred female/exact-language fallback, and sets voice, rate, pitch, and volume before speaking. Installed English/Hebrew/Greek voices are exposed to Settings and selected identifiers persist in local storage.
- A monotonically increasing native request ID is maintained for request lifecycle isolation.
- Remaining limitations: the current `tts` abstraction does not expose portable premium/enhanced quality metadata, and dedicated replay/current-state controls were not added. Existing feature stop/toggle behavior remains.

### 10. Scroll and touch polish

- Root cause: nested scroll regions lacked shared iPad momentum/overscroll treatment.
- Confidence before implementation: high.
- Fix: added reusable touch-scroll behavior with momentum scrolling and contained overscroll. Applied it to expanded definitions, reader definition overlays, and Quick Find. Custom drag and genealogy gestures use targeted touch-action policies.

## Files Changed

- `frontend/src/app/layout.tsx`
- `frontend/src/app/globals.css`
- `frontend/src/app/page.tsx`
- `frontend/src/components/CommandCenter.tsx`
- `frontend/src/components/DictionaryView.tsx`
- `frontend/src/components/GenealogyView.tsx`
- `frontend/src/components/IpcGateProvider.tsx`
- `frontend/src/components/MapView.tsx`
- `frontend/src/components/ReadingDesk.tsx`
- `frontend/src/components/SessionsView.tsx`
- `frontend/src/components/SettingsView.tsx`
- `frontend/src/components/StudyPane.tsx`
- `frontend/src/components/TimelineView.tsx`
- `frontend/src/lib/api.ts`
- `frontend/src/lib/pointerDrag.ts`
- `frontend/src/lib/speech.ts`
- `frontend/src/lib/uiTiming.ts`
- `frontend/src-tauri/src/lib.rs`
- `frontend/src-tauri/src/research.rs`
- `IPAD_PHYSICAL_FIX_REPORT.md`

## Verification Results

- `npm run build`: passed; static routes exported.
- `npm run typecheck`: passed.
- `npm run lint`: passed with 0 errors and 86 warnings.
- `npm run verify:desktop`: passed.
- `cargo fmt --check`: passed.
- `cargo check`: passed.
- `cargo test`: passed, 5 tests after adding deterministic TTS locale coverage.
- Rust reports the existing future-incompatibility warning for `block v0.1.6`.

## Build

Exact command:

```bash
cd frontend
npm run tauri -- ios build --target aarch64 --ci --verbose
```

- Build status: succeeded.
- Bundle identifier: `com.rhelo.app`.
- Architecture: Mach-O 64-bit `arm64`.
- Signing identity type: Apple Development.
- Team identifier: `56YF7PJ2L3`.
- Archive: `/Users/vincyvincent/rhelo_ios_android/rhelo_ios/frontend/src-tauri/gen/apple/build/rhelo_iOS.xcarchive`
- Archived app: `/Users/vincyvincent/rhelo_ios_android/rhelo_ios/frontend/src-tauri/gen/apple/build/rhelo_iOS.xcarchive/Products/Applications/Rhelo.app`
- IPA: `/Users/vincyvincent/rhelo_ios_android/rhelo_ios/frontend/src-tauri/gen/apple/build/arm64/Rhelo.ipa`
- Archive size: approximately 445 MB.
- Archived app size: approximately 436 MB.
- IPA size: 210,674,392 bytes.
- Archived executable: 12,432,912 bytes.
- Bundled database: 295,084,032 bytes.
- Bundled Whisper model: 147,951,465 bytes.

## Durable vs Generated Changes

Durable changes are limited to React/Next.js, CSS, TypeScript libraries, Rust commands, and Rust tests listed above.

No generated Xcode project file, provisioning profile, signing certificate, device identifier, or signing secret was edited or added. Tauri/Xcode produced the archive and IPA in the generated build directory.

## Remaining Physical-Device Confirmation

- Long-press timing and Apple Pencil behavior across all converted drag sources.
- Leaflet popup quotation drag behavior.
- PDF visibility and document-provider writes on iPadOS.
- Visual viewport recovery after keyboard dismissal, rotation, Split View, and Stage Manager changes.
- Installed voice inventory, preferred female defaults, and cross-language TTS transitions.
- Genealogy node tap behavior after a pan or pinch.
- Quick Find layering and touch interception above Leaflet.

## Physical Retest Checklist

- Confirm full-screen layout in portrait, landscape, Split View, and Stage Manager.
- Open/dismiss the keyboard in Search, Sessions, Dictionary, and Quick Find.
- Verify page pinch and double-tap do not zoom the app.
- Long-press verses and converted research cards; verify preview, target highlight, save, cancel, and persistence.
- Expand and collapse long definitions and scroll/select their full text.
- Pan genealogy with one finger, pinch with two fingers, tap nodes, and use desktop wheel/buttons where applicable.
- Open Quick Find above the map, scroll results, close it, and confirm map interaction resumes.
- Export English, multilingual, and multi-page PDFs; verify visible content and non-zero file size.
- Test English, Greek, and Hebrew sequences, rapid switching, stop, navigation, backgrounding, and persisted Settings selections.
- Confirm startup splash remains visible for about 800 ms and fades smoothly.

## Summary

- Issues fixed: 8
- Issues partially fixed: 2
- Issues unresolved: 0 code-level blockers
- Build status: successful signed ARM64 archive and IPA
- Physical iPad retest readiness: ready, with the device-only confirmations listed above
- New archive path: `/Users/vincyvincent/rhelo_ios_android/rhelo_ios/frontend/src-tauri/gen/apple/build/rhelo_iOS.xcarchive`
