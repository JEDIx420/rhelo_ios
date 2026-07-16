# Rhelo iPad Device Pass 3 Implementation Report

## Status Summary

- Drag selection cleanup: **CODE FIX IMPLEMENTED — DEVICE TEST REQUIRED**
- Dictionary exact context, References, and Lexicon behavior: **CODE FIX IMPLEMENTED — DEVICE TEST REQUIRED**
- Header actions and Quick Find collision: **CODE FIX IMPLEMENTED — DEVICE TEST REQUIRED**
- PDF blank-page generator failure: **CODE FIX IMPLEMENTED — DEVICE TEST REQUIRED**
- iPad application icon: **CODE FIX IMPLEMENTED — DEVICE TEST REQUIRED**
- Previous-pass regressions: automated checks passed; physical behavior remains **CODE FIX IMPLEMENTED — DEVICE TEST REQUIRED**
- Items verified on a physical iPad during this pass: none.
- Partially fixed issues: none known from local verification.
- Unresolved blockers: none for producing and installing the signed build.

## 1. Root Cause Of Every Issue

### Drag selection residue

WebKit can start native selection during the long press that precedes custom pointer-drag activation. The shared drag manager blocked scrolling after activation but did not suppress `selectstart`, disable the iOS callout, or clear browser selection ranges during cleanup.

### Dictionary Study Pane

Dictionary selections were represented by a loose query-derived object. Independent asynchronous reference and lexicon requests could complete after another entry was selected. Strong's references were not keyed to the exact selected H/G identifier, and Nave's result cards did not provide an exact topic context.

### Quick Find overlap

The Quick Find trigger was fixed-positioned in a body portal, outside page header layout. It could therefore cover Sessions Save/PDF or other page controls regardless of z-index.

### Blank PDF pages

The blank output was reproduced before the iOS share stage. `printpdf` was built with `default-features = false`; in that configuration `ParsedFont::from_bytes` does not populate the codepoint-to-glyph and glyph-metric maps. Text operations referenced a nominal font but encoded empty glyph arrays, and the serialized global font resource dictionary was empty. The non-zero PDF consequently contained pages and content streams but rendered no text.

### Clipped icon

The previous master placed meaningful artwork within roughly 3-5% of the canvas edges. iPadOS then applied its own icon mask, making the already edge-heavy artwork appear off-center and clipped.

### Regression risk

Drag, header, Study Pane, PDF, and icon work cross shared application paths. The implementation was kept localized and was followed by production frontend, native, ARM64, resource, gesture, PDF, dictionary, icon, and signing checks.

## 2. Files Changed

Pass-3 durable source:

- `IPAD_PASS_3_DIAGNOSIS.md`
- `IPAD_PASS_3_IMPLEMENTATION_REPORT.md`
- `frontend/package.json`
- `frontend/scripts/verify-ios-icons.py`
- `frontend/scripts/verify-ipad-gestures.mts`
- `frontend/scripts/verify-pdf-render.py`
- `frontend/src/app/globals.css`
- `frontend/src/components/AppViewRouter.tsx`
- `frontend/src/components/CommandCenter.tsx`
- `frontend/src/components/DictionaryView.tsx`
- `frontend/src/components/GenealogyView.tsx`
- `frontend/src/components/HeaderActions.tsx`
- `frontend/src/components/MapView.tsx`
- `frontend/src/components/ReadingDesk.tsx`
- `frontend/src/components/SearchView.tsx`
- `frontend/src/components/SessionsView.tsx`
- `frontend/src/components/SettingsView.tsx`
- `frontend/src/components/StudyPane.tsx`
- `frontend/src/components/TimelineView.tsx`
- `frontend/src/lib/api.ts`
- `frontend/src/lib/pointerDrag.ts`
- `frontend/src-tauri/Cargo.toml`
- `frontend/src-tauri/Cargo.lock`
- `frontend/src-tauri/src/research.rs`
- `frontend/src-tauri/icons/app-icon-1024.png`
- Regenerated Tauri icon families under `frontend/src-tauri/icons/`

Generated Apple icon assets:

- Regenerated PNG files under `frontend/src-tauri/gen/apple/Assets.xcassets/AppIcon.appiconset/`

This branch also contains earlier pass-1/pass-2 working-tree changes inherited before pass 3. They were preserved rather than reverted.

## 3. Exact Implementation

- Added active-only native selection suppression to the shared pointer drag lifecycle.
- Added a discriminated exact Dictionary selection context and request identity.
- Resolved exact Strong's occurrences and canonical Dictionary/Nave references in Rust.
- Reused the existing shared Study Pane tabs and Sessions persistence.
- Moved Quick Find triggers into reusable header action slots while retaining a global modal portal.
- Populated stable PDF glyph maps and metrics with `ttf-parser` before handing fonts to lightweight `printpdf`.
- Added a deterministic multilingual PDF fixture and rendered-page validation.
- Added a dedicated centered, opaque 1024px app-icon source and regenerated all icon outputs.

## 4. Drag Selection-Cleanup Lifecycle

`frontend/src/lib/pointerDrag.ts` now:

- leaves normal scrolling and selection available before drag activation;
- adds `rhelo-drag-active` only when long-press drag mode activates;
- clears existing ranges with `document.getSelection()?.removeAllRanges()`;
- prevents `selectstart` only while active;
- retains the working pointer capture, touchmove blocker, preview, and hit-testing flow;
- clears ranges and removes classes/listeners on drop, pointer up, pointer cancel, lost pointer capture, visibility change, orientation change, page hide, cancellation, and manager cleanup.

`frontend/src/app/globals.css` applies `user-select: none`, `-webkit-user-select: none`, and `-webkit-touch-callout: none` only under `.rhelo-drag-active`. Scripture, Dictionary definitions, lexicon content, and the session editor remain selectable outside an active drag.

## 5. Dictionary Normalized-Context Model

`frontend/src/lib/api.ts` defines a discriminated `DictionarySelectionContext`:

- `kind: "strong"` carries exact H/G number, language, lemma, definition, source, selected result ID, and context ID.
- `kind: "dictionary"` carries exact entry slug, headword, source, definition, optional explicit Strong's link, and context ID.
- `kind: "topic"` carries exact Nave topic ID/subject, source, definition, and context ID.

`DictionaryView.tsx` creates the context from the card the user actually taps, not from the search query.

## 6. References Data-Source Logic

- Strong's: exact H/G identifier resolves to its exact bundled lexicon lemma, then occurrences are read from original-language verse/morphology data. Hebrew matching normalizes diacritics where the bundled forms differ.
- Easton's/Smith's and similar entries: uses `dictionary_scripture_refs` for the exact slug/source. No broad Scripture keyword fallback is presented as a verified reference.
- Nave's: parses canonical citations embedded in the exact selected topic entry and resolves those citations against bundled verses.
- Missing relationships: returns the honest empty state, “This entry has no linked Scripture references in the bundled database.”

Database limitation: the bundled schema has no direct Strong-ID-to-token alignment table. Exact H/G selection is therefore resolved to the exact lexicon lemma and normalized original-language token occurrences. Tests prove H22 and H30 return distinct expected occurrence sets, but physical content review remains required.

## 7. Shared Lexicon Reuse

Dictionary uses the existing `StudyPane` Lexicon tab rather than a second Dictionary-specific pane. Exact Strong's selections display the shared lemma, Strong's number, language, definition, occurrence list, TTS action, and add-to-session interactions. Hebrew selections invoke Hebrew speech and Greek selections invoke Greek speech.

Ordinary Dictionary/topic entries keep the Lexicon tab visible but show the honest empty state, “No linked Hebrew or Greek lexicon entry is available for this dictionary item.”

## 8. Proof Stale Context Is Prevented

- Every selection receives a new context ID.
- `StudyPane` increments a request token before loading context-specific data.
- References, lexicon details, and occurrences are cleared immediately when context changes.
- Async completions update state only while their request token still matches the current token.
- Read/Search verse context and Dictionary context are represented separately.
- Exact Strong's and Nave tests pass independently.

Physical rapid-tap and cross-view testing is still required.

## 9. Sessions Behavior Intentionally Left Unchanged

The shared Sessions tab, active-session selection, persistence format, and root save path were not redesigned. Dictionary cards, Strong's material, and reference verses continue to use existing drag/add-to-session mechanisms.

## 10. Header Actions And Quick Find Architecture

`frontend/src/components/HeaderActions.tsx` provides:

- a reusable wrapping action group;
- a `QuickFindTrigger`;
- a shared event used to open the existing Command Center modal.

Sessions places Save, PDF, and Quick Find in one flex/wrap action area. Timeline places History Range and Quick Find together. Dictionary, Map, Search, Settings, Genealogy, and Read place Quick Find in their existing action regions. The trigger no longer uses fixed global coordinates. The modal and backdrop remain in the body-level global modal layer.

## 11. PDF Generation Diagnosis

The deterministic fixture reproduced the physical symptom locally before sharing:

- 24 pages;
- non-zero file size;
- `/font Tf` operations;
- empty encoded text arrays;
- empty global PDF font resource dictionary;
- Poppler `Unknown font tag` and `No font in show/space` errors;
- white rendered pages.

This proved that the generator, not the iOS destination write, was the primary blank-page cause.

## 12. PDF Renderer, Font, And Resource Fix

`frontend/src-tauri/src/research.rs` now uses `ttf-parser` to build:

- codepoint-to-glyph mappings for every character used by the document;
- stable glyph widths;
- units-per-em;
- ascent and descent;
- a retained font name.

Those values are passed through `printpdf::ParsedFont::with_glyph_data`. The app retains the lightweight `printpdf` build and does not add an HTML engine, Python runtime, sidecar, or network service.

Bundled Noto fonts remain the sources for Latin/Greek, Hebrew, Devanagari, Tamil, Malayalam, and Telugu.

## 13. PDF Render-Test Results

`npm run verify:pdf`:

- generated `/Users/vincyvincent/rhelo_ios_android/rhelo_ios/output/pdf/rhelo-pass3-multilingual.pdf`;
- produced 24 A4 pages;
- produced a 1,395,259-byte PDF;
- rendered every page with Poppler;
- found 1.386%-3.620% non-white pixel coverage on every page;
- found zero white-only pages;
- visually confirmed the first and final pages contain multilingual text.

`pdfinfo` confirms 24 pages, A4 dimensions, no encryption, and PDF 1.3. Optional `pdffonts` and `pdftotext` executables are not installed in this environment; rendered-page validation does not depend on them.

## 14. Pre-Share Versus Final-Export Verification

The Rust generator is now proven to produce visible pages before iOS sharing. The existing iOS bridge:

- rejects invalid generated bytes;
- writes to a unique sandbox temporary file;
- flushes and `sync_all`s;
- closes before presentation;
- verifies filesystem metadata and byte size;
- presents the completed file URL through `UIActivityViewController`;
- reports cancellation separately from success.

The Objective-C bridge compiles, links, and signs for physical ARM64. iPad preview, Save to Files, final-file visibility, and cancellation UI remain **CODE FIX IMPLEMENTED — DEVICE TEST REQUIRED**.

## 15. Icon Source And Generated Details

- Durable master: `frontend/src-tauri/icons/app-icon-1024.png`
- Dimensions: 1024x1024
- Alpha: fully opaque
- Artwork bounds: `(159, 152, 865, 834)`
- Artwork occupancy: approximately 69% wide and 67% high
- Rounded mask: none baked into the source
- Apple slots validated: all 18 `Contents.json` entries
- Generated project AppIcon catalogue: `frontend/src-tauri/gen/apple/Assets.xcassets/AppIcon.appiconset/`
- Archive build log confirms `actool` compiled `AppIcon` for both iPhone and iPad.

iPadOS can cache icons. First install the update without deleting the app to preserve data. If the old icon remains, back up/accept loss of local app data before deleting the installed app and reinstalling; deletion is the most reliable cache reset but also removes the app container.

## 16. Regression-Test Results

- Shared drag lifecycle assertions: passed.
- Verse gesture arbitration: passed.
- General viewport/zoom source remains intact.
- Genealogy ARM64 compilation and existing gesture implementation: passed.
- TTS locale unit test: passed.
- Definition expansion code compiles and lint/typecheck pass.
- Startup loading timing source remains intact.
- Dictionary ranking unit test: passed.
- Quick Find global modal layering remains intact.
- SQLite resource and session backend compile/tests: passed.
- Offline production static export: passed.

All physical interaction regressions remain device-test items.

## 17. Frontend And Rust Command Results

- `npm run build`: passed; `/` statically prerendered.
- `npm run typecheck`: passed.
- `npm run lint`: passed with 94 existing warnings and zero errors.
- `npm run verify:desktop`: passed.
- `npm run test:ipad`: passed.
- `npm run verify:icons`: passed.
- `npm run verify:pdf`: passed.
- `cargo fmt --check`: passed.
- `cargo check`: passed.
- `cargo test`: passed, 8 tests.
- Exact Strong's test: passed.
- Exact Nave's test: passed.
- Dictionary ranking test: passed.
- `cargo check --target aarch64-apple-ios --release`: passed.
- Signed Tauri iOS build/export: passed.

Known non-blocking warnings:

- legacy `objc` macro `unexpected_cfgs` warnings;
- `block v0.1.6` future-compatibility warning;
- a Node module-type warning in the gesture script;
- existing frontend lint warnings.

## 18. Durable Versus Generated Files

Durable:

- frontend/Rust source;
- verification scripts;
- Cargo/package dependency declarations;
- `frontend/src-tauri/icons/app-icon-1024.png`;
- regenerated cross-platform Tauri icon source outputs.

Generated:

- Apple AppIcon PNGs under the generated Xcode asset catalogue;
- `frontend/out`;
- Rust/Xcode build products;
- `.xcarchive`, archived `.app`, and `.ipa`;
- local PDF render outputs under `output/pdf`;
- icon contact sheet under `output/icon`.

No generated Apple project source was regenerated or manually redesigned.

## 19. Items Requiring Physical-Device Confirmation

- No selection residue or handles after successful/cancelled drags.
- Normal selection/editor behavior after drag cleanup.
- Exact Dictionary/Strong's/Nave content under rapid selection and view switching.
- Dictionary portrait, landscape, Split View, and independent pane scrolling.
- Header action wrapping in portrait, landscape, Split View, and Stage Manager.
- iPad PDF preview, Save to Files, multilingual pages, cancellation, and user-visible errors.
- Home Screen, App Library, and Spotlight icon rendering/cache refresh.
- All prior iPad interaction regressions listed in the retest checklist.

## 20. Archive, App, And IPA Paths

- Build command: `npm run tauri -- ios build --target aarch64 --export-method debugging --ci`
- Archive: `/Users/vincyvincent/rhelo_ios_android/rhelo_ios/frontend/src-tauri/gen/apple/build/rhelo_iOS.xcarchive`
- Archived app: `/Users/vincyvincent/rhelo_ios_android/rhelo_ios/frontend/src-tauri/gen/apple/build/rhelo_iOS.xcarchive/Products/Applications/Rhelo.app`
- IPA: `/Users/vincyvincent/rhelo_ios_android/rhelo_ios/frontend/src-tauri/gen/apple/build/arm64/Rhelo.ipa`
- Archive size: 445 MB
- Archived app size: 437 MB
- IPA size: 210,629,097 bytes, approximately 201 MB
- Bundle identifier: `com.rhelo.app`
- Device family: iPhone and iPad (`1,2`)
- Architecture: ARM64
- Signing: existing automatic Apple Development signing and development provisioning profile
- Signature: `codesign --verify --deep --strict` passed

Archived resources:

- `assets/rhelo.db`: 295,084,032 bytes; hash matches repository source; SQLite `quick_check` returns `ok`
- `assets/ggml-base.bin`: 147,951,465 bytes; hash matches repository source
- Noto fonts: all six expected files are present, covering Latin/Greek, Hebrew, Devanagari, Tamil, Malayalam, and Telugu

The source/application scan found no frontend or Rust call to localhost, a LAN address, or port 3000. `frontend/src-tauri/capabilities/default.json` still contains the pre-existing development remote-origin permission `http://*:3000/*`; it grants capability to a matching origin but is not a URL the production app connects to. The compiled binary also contains Tauri's internal `tauri://localhost` custom origin. Neither is a runtime Next.js server dependency.

## 21. Local Test-PDF Path

`/Users/vincyvincent/rhelo_ios_android/rhelo_ios/output/pdf/rhelo-pass3-multilingual.pdf`

## 22. Icon Contact-Sheet Path

`/Users/vincyvincent/rhelo_ios_android/rhelo_ios/output/icon/rhelo-ios-icon-contact-sheet.png`

## 23. Exact Device Installation Command

```bash
xcrun devicectl device install app \
  --device F621F43C-205E-5E04-9F53-AFDA00D93207 \
  "/Users/vincyvincent/rhelo_ios_android/rhelo_ios/frontend/src-tauri/gen/apple/build/rhelo_iOS.xcarchive/Products/Applications/Rhelo.app"
```

## 24. Files Intentionally Left Unchanged

- `README.md` was not modified, staged, restored, discarded, or rewritten during this pass.
- Signing certificates, provisioning profiles, private keys, Apple account data, secrets, and device configuration were not changed.
- Sessions persistence architecture and format were not redesigned.
- No Python runtime, localhost API, port-3000 dependency, sidecar, mock, or feature gate was introduced.
- No commit or merge was created.

## Ready-For-iPad-Retest Checklist

### Drag

- Read, Dictionary, Timeline, Search, Map, and Study Pane drags still save.
- No blue selection or handles remain after drop/cancel/pointer cancellation.
- Normal text selection and session editing recover immediately.

### Dictionary

- Select H22, then H30; verify exact context and no stale data.
- Verify exact occurrence references and correct Hebrew/Greek lemma/TTS.
- Verify linked Dictionary references and Nave citations.
- Verify honest empty References/Lexicon states.
- Add Dictionary, Strong's, and reference material to Sessions and restart.

### Header

- Verify Save, PDF, and Quick Find never overlap.
- Verify Map, Timeline, Dictionary, Search, Settings, and Genealogy headers.
- Test portrait, landscape, Split View, and Stage Manager.
- Verify the Quick Find modal remains above all content.

### PDF

- Preview English, Hebrew/Greek, Indic, and multi-page content.
- Save to Files and reopen.
- Verify visible pages, non-zero file size, cancellation, and errors.

### Icon

- Verify Home Screen, App Library, and Spotlight.
- Preserve app data on the first update install.
- Delete/reinstall only if cache reset is required and local data loss is acceptable.

### Regressions

- Double-tap verses.
- Confirm page zoom remains disabled and full-screen layout remains stable.
- Pan/pinch genealogy.
- Switch TTS languages.
- Expand long definitions.
- Confirm startup transition and session persistence.
