# Rhelo iPad Device Pass 2 Implementation Report

## Status Summary

- Touch drag and scroll ownership: **CODE FIX IMPLEMENTED — DEVICE TEST REQUIRED**
- Verse double-tap arbitration: **CODE FIX IMPLEMENTED — DEVICE TEST REQUIRED**
- Dictionary ranking: **CODE FIX IMPLEMENTED — DEVICE TEST REQUIRED**; automated database tests pass.
- Dictionary shared Study Pane: **CODE FIX IMPLEMENTED — DEVICE TEST REQUIRED**
- Half-width recovery: **CODE FIX IMPLEMENTED — DEVICE TEST REQUIRED**
- Quick Find layering: **CODE FIX IMPLEMENTED — DEVICE TEST REQUIRED**
- Gesture/navigation performance hot paths: **CODE FIX IMPLEMENTED — DEVICE TEST REQUIRED**
- Native iOS PDF export: **CODE FIX IMPLEMENTED — DEVICE TEST REQUIRED**
- TTS state/locale behavior: **CODE FIX IMPLEMENTED — DEVICE TEST REQUIRED**
- Long definitions: **CODE FIX IMPLEMENTED — DEVICE TEST REQUIRED**
- Genealogy gestures: **CODE FIX IMPLEMENTED — DEVICE TEST REQUIRED**
- Startup loading presentation: **CODE FIX IMPLEMENTED — DEVICE TEST REQUIRED**
- Items verified on a physical iPad during this pass: none.

## Root Causes And Implementations

### 1. Touch drag

- Before confidence: high.
- Root cause: pre-activation pointer capture, no active touch scroll blocker, and React state updates for every pointer coordinate.
- Implementation: `pointerDrag.ts` now leaves normal pan scrolling active before long-press, captures only when drag activates, installs a temporary capture-phase non-passive `touchmove` listener, creates a `position: fixed` body-level preview, updates it with `requestAnimationFrame`, hit-tests using viewport coordinates, highlights targets imperatively, and cleans up on up/cancel/capture loss/orientation/background/unmount.
- Persistence: desktop HTML5 drag and touch drag continue to converge on the root `saveDroppedPayload` path.
- Consumers: Read, Search, Study Pane, Dictionary, Timeline, and Map use the shared manager where their cards are draggable.

### 2. Verse actions

- Before confidence: high.
- Root cause: timestamp-only double-tap tracking did not require the same verse and treated some cancelled scroll gestures as taps.
- Implementation: drag completion now returns `drag`, `tap`, `cancel`, or `none`; only completed taps enter arbitration. Same-verse/timing logic is centralized in `gestureArbitration.ts`, native desktop double-click remains supported, and all timers reset on lifecycle cancellation.
- Tests: single tap, same-item double tap, different-item taps, interval boundary, small movement, and movement cancellation.

### 3. Dictionary ranking

- Before confidence: high.
- Root cause: `dictionary_fts MATCH ? LIMIT 30` had no ordering, so definition-body matches appeared in FTS/table order.
- Implementation: candidate slugs come from exact/prefix/substring headword lookup plus FTS; Rust applies stable rank tiers and tie-breaks by normalized name, source, and slug. Results retain `slug` and `source`.
- Dataset finding: the bundled database has no `See` headword. It does have `Sea`, `Grace`, `Covenant`, `David`, `Edom`, and `Abigail`. Therefore `see` cannot return an exact `See`, but definition-only `Edom` no longer leads.
- Tests: `see`, `sea`, `seed`, `grace`, `covenant`, `david`, `edom`, and `abigail`.

### 4. Dictionary Study Pane

- Before confidence: high.
- Root cause: Dictionary was standalone while `StudyPane` required a verse.
- Implementation: `StudyPane` accepts explicit dictionary context, clears verse/lexicon/occurrence state before loading the new context, uses `dictionary_scripture_refs` for genuine references, uses Strong's context only for a selected Strong's result, and reuses the existing Sessions tab and persistence behavior.
- Stale-context evidence: the context-loading effect clears all context-specific state before resolving the selected dictionary/verse context; Dictionary owns its selected context locally and unmounts it with the view.
- Empty states: missing dictionary references and missing Strong's definitions are shown explicitly; no fallback references or lexicon entries are fabricated.
- Layout: results and pane stack at constrained widths and split at large widths; the selected entry remains visible.

### 5. Half-width layout

- Before confidence: medium-high.
- Root cause: `w-screen`/`100vw`, transformed full-view wrappers, and immediate viewport event work can retain constrained WKWebView geometry.
- Implementation: the application root is `width: 100%`, `max-width: 100%`, and `min-width: 0`; the transformed full-view transition was replaced by opacity-only entry; visual viewport use is height-only and rAF-batched; pageshow, visibility, resize, and orientation resynchronize it.
- Development assertion: logs detailed bounds only when app-root width is below 85% of the document/WebView width.
- Remaining uncertainty: the intermittent physical symptom cannot be marked verified without keyboard, rotation, Split View, share-sheet, and foreground tests.

### 6. Quick Find

- Before confidence: high.
- Root cause: the modal was portaled but the fixed trigger remained under transformed/clipped view and Leaflet stacking contexts.
- Implementation: trigger and modal now share a body portal; centralized safe-area inset and layer tokens place the trigger above map controls and below modal layers.

### 7. Performance

- Before confidence: high for the identified hot paths.
- Implementation: drag movement and target highlighting are imperative/rAF-driven; genealogy transforms are imperative/rAF-driven and commit React state only at gesture end; viewport updates are batched; the full-view transform animation was removed.
- Before/after physical timings: not available in this environment. No claim of physical performance verification is made.

### 8. PDF

- Before confidence: high.
- Root cause: valid Rust PDF bytes were written directly to an iOS document-provider destination, which could leave a zero-byte placeholder.
- Implementation: Rust validates generated bytes, writes to a unique sandbox temp file with `write_all`, `flush`, `sync_all`, close, and metadata verification, then presents `UIActivityViewController` with the completed file URL. Completion/cancellation/error is returned through the shared command. Desktop retains the native save dialog and verified destination write.
- Returned metadata: generated byte length, source path, source file size, bytes written, cancellation state, and presentation result.
- Verification: multilingual and multi-page PDF generation tests pass; release ARM64 iOS compilation and linking of the Objective-C bridge pass.

### 9. TTS

- Existing implementation revalidated: every utterance normalizes to `en-US`, `he-IL`, or `el-GR`; resolves installed voices using saved preference then exact-locale female/name, exact locale, and language-family fallbacks; stops prior speech; and explicitly sets voice, rate, pitch, and volume.
- Locale tests pass. Installed voice inventories and rapid switching still require physical verification.

### 10. Definitions

- Dictionary definitions provide tap-based Show more/Show less, selectable text, and bounded touch scrolling. Study Pane lexicon definitions remain full text in a scrolling pane.
- Physical overflow and selection behavior require retest.

### 11. Genealogy

- Before confidence: high.
- Root cause: `setOffset` and `setScale` rerendered the full SVG on every pointer move.
- Implementation: live transform values are held in refs and written to the SVG group once per animation frame; state commits at gesture completion; pan movement suppresses accidental node clicks; pointer state resets on cancellation/orientation/unmount.

### 12. Loading

- Startup remains visible for a minimum of 800 ms and fades for 240 ms without delaying backend initialization. Reduced-motion disables the fade transition.

## Files Changed

- `IPAD_PASS_2_DIAGNOSIS.md`
- `IPAD_PASS_2_IMPLEMENTATION_REPORT.md`
- `frontend/package.json`
- `frontend/tsconfig.json`
- `frontend/scripts/verify-ipad-gestures.mts`
- `frontend/src/lib/gestureArbitration.ts`
- `frontend/src/lib/pointerDrag.ts`
- `frontend/src/lib/api.ts`
- `frontend/src/app/globals.css`
- `frontend/src/app/page.tsx`
- `frontend/src/components/CommandCenter.tsx`
- `frontend/src/components/DictionaryView.tsx`
- `frontend/src/components/GenealogyView.tsx`
- `frontend/src/components/ReadingDesk.tsx`
- `frontend/src/components/SearchView.tsx`
- `frontend/src/components/StudyPane.tsx`
- `frontend/src-tauri/Cargo.toml`
- `frontend/src-tauri/Cargo.lock`
- `frontend/src-tauri/src/lib.rs`
- `frontend/src-tauri/src/research.rs`
- Existing first-pass files on the starting branch remain part of the working tree.

## Tests And Checks

- `npm run build`: passed; static `/` export generated.
- `npm run typecheck`: passed.
- `npm run lint`: passed with warnings and zero errors.
- `npm run verify:desktop`: passed.
- `npm run test:ipad`: passed.
- `cargo fmt --check`: passed.
- `cargo check`: passed.
- `cargo test`: passed, 6 tests.
- `cargo check --target aarch64-apple-ios --release`: passed.
- Native signed ARM64 build/export: passed.

## Durable Versus Generated Apple Changes

- Durable native export code is in Rust and target-specific Cargo dependencies.
- No certificates, profiles, private keys, signing secrets, or device identifiers were added.
- No generated Xcode source/project files were manually edited.
- Xcode/Tauri build products under `frontend/src-tauri/gen/apple/build` are generated artifacts.

## Build Metadata

- Command: `npm run tauri -- ios build --target aarch64 --export-method debugging --ci`
- Bundle identifier: `com.rhelo.app`
- Device family: iPhone and iPad (`1,2`)
- Architecture: ARM64
- Signing: Apple Development automatic signing, existing team/profile
- Archive: `frontend/src-tauri/gen/apple/build/rhelo_iOS.xcarchive`
- Archived app: `frontend/src-tauri/gen/apple/build/rhelo_iOS.xcarchive/Products/Applications/Rhelo.app`
- IPA: `frontend/src-tauri/gen/apple/build/arm64/Rhelo.ipa`
- Archive size: 445 MB
- Archived app size: 437 MB
- IPA size: 201 MB
- Bundled database: 295,084,032 bytes
- Bundled Whisper model: 147,951,465 bytes
- Code signature: verified with `codesign --verify --deep --strict`
- Install command: `xcrun devicectl device install app --device "Jason’s iPad" frontend/src-tauri/gen/apple/build/rhelo_iOS.xcarchive/Products/Applications/Rhelo.app`

## Remaining Limitations

- Every reported physical-device interaction issue requires retesting on the target iPad.
- Physical before/after frame timings were not available.
- The iOS Objective-C bridge compiles, links, signs, and exports, but share-sheet presentation, cancellation, Files output, and final file size must be verified on-device.
- The old `objc`/`block` bridge crates emit future-compatibility and macro cfg warnings; they do not fail the current iOS 26.5 build.

## Files Intentionally Left Unchanged

- `README.md` was not modified, staged, restored, or discarded.
- Signing credentials, provisioning profiles, certificates, private keys, and secrets were not changed.

## Ready-For-iPad-Retest Checklist

- Swipe Read normally before long-press.
- Long-press and drag verses/cards; verify stationary scroll, smooth preview, highlight, valid persistence, invalid cancellation, and immediate scroll restoration.
- Single tap, same-verse double tap, different-verse taps, long-press, and scroll near top/middle/bottom.
- Search all eight dictionary terms and inspect rank/source.
- Select dictionary and Strong's results; verify References/Lexicon/Sessions and stale-context clearing.
- Rotate, use keyboard, background/foreground, Split View/Stage Manager, and open/close PDF share.
- Verify Quick Find above Map in all window sizes.
- Pan/pinch/tap genealogy.
- Export English, Greek/Hebrew, one Indic script, and multi-page sessions; save and cancel.
- Switch TTS languages rapidly and verify installed voice selection.
- Expand/collapse long definitions.
- Confirm startup remains visible near 800 ms and fades smoothly.
