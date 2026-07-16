# iPad Pass 3 Diagnosis

## 1. Native selection remains after touch drag

- **Symptom:** Pointer-driven drops work, but iPadOS leaves blue text selection and handles.
- **Current path:** `frontend/src/lib/pointerDrag.ts` activates pointer capture and blocks touch scrolling, but never suppresses `selectstart`, applies an active-only selection class, or clears `Selection` ranges.
- **Root cause:** WebKit begins native selection during the long press before/while the custom drag activates, and the shared cleanup lifecycle does not remove it.
- **Confidence:** High.
- **Fix:** Add active-only root selection suppression, `selectstart` prevention, range clearing at activation and every cleanup path, plus lost-capture/unmount-safe cancellation.
- **Expected files:** `frontend/src/lib/pointerDrag.ts`, `frontend/src/app/globals.css`, iPad gesture tests.

## 2. Dictionary Study Pane context is inaccurate or stale

- **Symptom:** References/Lexicon can be empty, unrelated, or left over from a previous result.
- **Current path:** `DictionaryView.tsx` passes a loose title/slug/lexicon word object. `StudyPane.tsx` performs uncoupled async dictionary, lexicon, and occurrence requests; `loadLexicon` can update state after the selection changed. Strong's references search the H/G label instead of resolving its exact lemma. Nave's result cards do not select a Study Pane context.
- **Root cause:** No normalized discriminated selection model or request identity; incomplete use of exact bundled relationships.
- **Confidence:** High.
- **Fix:** Add exact Strong's/dictionary/topic contexts with monotonically increasing IDs, request-current guards, exact Strong's-to-lemma occurrence lookup, explicit dictionary references, and parsed canonical Nave's references. Reuse the existing Study Pane Lexicon and Sessions UI.
- **Expected files:** `frontend/src/components/DictionaryView.tsx`, `frontend/src/components/StudyPane.tsx`, `frontend/src/lib/api.ts`, `frontend/src-tauri/src/research.rs`, tests.

## 3. Quick Find overlaps page actions

- **Symptom:** The fixed Quick Find trigger covers Sessions Save/PDF and can collide with other page controls.
- **Current path:** `CommandCenter.tsx` portals both modal and trigger to `document.body`; `.global-quick-find-trigger` uses fixed top/right coordinates.
- **Root cause:** The trigger is outside each page's header layout.
- **Confidence:** High.
- **Fix:** Keep only the modal in the global portal. Add a reusable header action group and Quick Find trigger that opens the shared modal through an app event; place it beside page-specific actions with responsive wrapping.
- **Expected files:** `frontend/src/components/CommandCenter.tsx`, new shared header component, affected view headers, `frontend/src/app/globals.css`.

## 4. Exported PDF has blank rendered pages

- **Symptom:** iPad creates and shares a non-empty PDF, but viewers render blank pages.
- **Current path:** `research.rs::render_session_pdf` uses `printpdf` external fonts and text operations; existing tests only assert the PDF header and byte size. The iOS bridge verifies file size, not visible page content.
- **Root cause:** Not yet proven. The generator must first be rendered locally; likely failure areas are external-font text resources/encoding or emitted text operations, not the share-sheet write.
- **Confidence:** Medium pending renderer reproduction.
- **Fix:** Generate a deterministic multilingual multi-page fixture, render every page with Poppler, inspect fonts/content streams, then correct the smallest generator defect and add non-white-page validation.
- **Expected files:** `frontend/src-tauri/src/research.rs`, PDF validation script/test outputs, implementation report.

## 5. iPad icon is clipped

- **Symptom:** Home Screen artwork is pushed to an edge and cropped.
- **Current path:** The 512px master and generated 1024px AppIcon place meaningful black artwork at roughly 3-5% from the canvas edges; iOS then applies its own icon mask.
- **Root cause:** The in-app square illustration was used as an app-icon master without iOS optical safe padding.
- **Confidence:** High.
- **Fix:** Create a durable opaque 1024px app-icon master with the existing artwork centered at approximately 70% scale, regenerate the Tauri/iOS set, validate opacity/bounds, and create a contact sheet.
- **Expected files:** durable icon master, generated `frontend/src-tauri/icons/*`, generated Apple AppIcon asset catalogue.

## 6. Previous iPad fixes must not regress

- **Symptom:** Pass-1/pass-2 behavior is currently working on device.
- **Current path:** Shared viewport, gesture arbitration, pointer drag, TTS, definition expansion, loading timing, persistence, and bundled native resources.
- **Root cause risk:** Cross-cutting drag/header/Study Pane/PDF changes can unintentionally affect these paths.
- **Confidence:** High.
- **Fix:** Keep changes localized and rerun frontend, iPad gesture, desktop asset, Rust, ARM64 iOS, PDF-render, dictionary-context, icon, and signed archive verification.
- **Expected files:** tests and `IPAD_PASS_3_IMPLEMENTATION_REPORT.md`; no architectural changes.
