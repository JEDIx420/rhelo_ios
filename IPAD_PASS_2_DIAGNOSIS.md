# Rhelo iPad Device Pass 2 Diagnosis

Branch: `fix/ipad-device-pass-2`

This diagnosis is based on the current source and the reported physical iPad behavior. The existing unrelated `README.md` modification is intentionally excluded.

## 1. Active touch drag scrolls the page

- Current path: `frontend/src/lib/pointerDrag.ts`; consumers in `ReadingDesk.tsx`, `StudyPane.tsx`, `DictionaryView.tsx`, `TimelineView.tsx`, and `MapView.tsx`; global target in `frontend/src/app/page.tsx`.
- Root cause: pointer capture is taken before long-press activation, active movement relies only on pointer-event `preventDefault`, no temporary non-passive `touchmove` blocker is installed, and preview coordinates/drop highlighting are stored in root React state on every move.
- Confidence: high.
- Intended fix: preserve pre-activation scrolling, capture only on activation, install an active-gesture-only non-passive touch blocker, move a body-level fixed preview imperatively with `requestAnimationFrame`, hit-test and highlight imperatively, and emit React/domain work only at start/end.
- Affected files: `pointerDrag.ts`, `page.tsx`, drag consumers, `globals.css`.

## 2. Verse double-tap arbitration

- Current path: verse pointer handlers and menu state in `frontend/src/components/ReadingDesk.tsx`.
- Root cause: double-tap recognition is timestamp-oriented rather than a complete same-verse pointer gesture state machine; long-press drag and tap recognition share events without explicit ownership, and movement/cancellation cases are incomplete.
- Confidence: high.
- Intended fix: reusable pointer gesture arbitration for same-item single tap, double tap, long-press drag, scroll cancellation, pointer cancellation, and desktop double-click compatibility; render the existing menu above clipping ancestors.
- Affected files: `ReadingDesk.tsx`, new gesture utility/tests, `globals.css`.

## 3. Dictionary relevance

- Current path: `lookup_lexicon` in `frontend/src-tauri/src/research.rs`, querying `dictionary_fts MATCH ?1 LIMIT 30`.
- Root cause: FTS results have no explicit headword-first ordering, source identity is not returned, and definition-body token hits can precede exact headwords.
- Confidence: high.
- Intended fix: normalized deterministic rank tiers with exact/prefix headword priority, FTS body ranking only afterward, stable tie-breaking, source preservation where available, and dataset-backed tests.
- Affected files: `research.rs`, `frontend/src/lib/api.ts`, dictionary UI/tests.

## 4. Dictionary Study Pane

- Current path: `DictionaryView.tsx` is a standalone result list; `StudyPane.tsx` requires a `verseId` and immediately loads verse details.
- Root cause: there is no normalized dictionary study context adapter, so the shared References/Lexicon/Sessions pane cannot represent a dictionary selection without fabricating a verse.
- Confidence: high.
- Intended fix: extend the shared Study Pane with an explicit context union, clear context-specific state on changes, expose accurate empty states, and add a responsive Dictionary result/detail/pane layout.
- Affected files: `DictionaryView.tsx`, `StudyPane.tsx`, `api.ts`, `research.rs` if linked-data lookup requires it.

## 5. Intermittent half-width layout

- Current path: viewport effect and `app-shell ... w-screen` in `frontend/src/app/page.tsx`; view-specific fixed/grid widths in component roots.
- Root cause: `100vw` sizing inside WKWebView plus transformed view wrappers and constrained child layouts can retain a stale viewport/layout width across keyboard, native sheet, orientation, and multitasking transitions. The viewport listener updates immediately on every event and lacks lifecycle recovery/assertion coverage.
- Confidence: medium-high; physical retest remains required.
- Intended fix: root `width: 100%`/`min-width: 0`, rAF-batched height-only viewport updates, lifecycle resync, remove root-transform containment, audit view roots, and add a development-only `<85%` bounds report.
- Affected files: `page.tsx`, `globals.css`, affected view roots.

## 6. Quick Find clipped over Map

- Current path: modal is portaled in `CommandCenter.tsx`, but its trigger is mounted in normal app/view content.
- Root cause: transformed/overflow ancestors establish containing and stacking contexts; Leaflet panes can cover or clip the trigger.
- Confidence: high.
- Intended fix: portal the trigger and modal into centralized root overlay layers with safe-area/header inset tokens and ordered z-index tokens.
- Affected files: `CommandCenter.tsx`, `globals.css`, `page.tsx`, map styles if required.

## 7. iPad transition and gesture performance

- Current path: root `framer-motion` view transforms, drag React state per move, genealogy `setOffset`/`setScale` per move, and synchronous viewport event work.
- Root cause: high-frequency transient values rerender large trees and transformed full-view animation creates extra compositing/stacking work.
- Confidence: high for identified hot paths; physical performance measurement remains required.
- Intended fix: refs plus `requestAnimationFrame`, imperative transforms, batched viewport work, opacity-only lightweight view transition, and development performance marks.
- Affected files: `page.tsx`, `pointerDrag.ts`, `GenealogyView.tsx`, `globals.css`.

## 8. PDF exports as 0 KB

- Current path: `generate_session_pdf` and `save_session_pdf` in `frontend/src-tauri/src/research.rs`.
- Root cause: PDF bytes are generated in Rust, but the current workflow writes directly to a save-dialog/document-provider destination. On iOS this can yield a provider placeholder without a completed local source-file lifecycle.
- Confidence: high.
- Intended fix: generate and validate bytes, write/sync/close/verify a cache file first, then present a native iOS share/export controller for that file; retain desktop save dialogs behind the same command.
- Affected files: `research.rs`, `Cargo.toml` and durable iOS bridge source/config if needed, `api.ts`, export UI.

## 9. TTS state

- Current path: voice selection and commands in `frontend/src-tauri/src/lib.rs`; preferences in `speech.ts` and `SettingsView.tsx`.
- Root cause: the first-pass implementation explicitly stops and selects voices, but premium/enhanced preference and stale completion behavior require revalidation against installed iOS voices.
- Confidence: medium; no new physical regression is established.
- Intended fix: preserve explicit locale/voice/rate/pitch/volume, strengthen deterministic installed-voice ranking/tests, and avoid timer callbacks mutating newer utterance UI state.
- Affected files: `lib.rs`, `speech.ts`, speaking consumers/tests.

## 10. Long definitions

- Current path: expandable Dictionary definitions in `DictionaryView.tsx`; lexicon/reader definitions in `StudyPane.tsx` and `ReadingDesk.tsx`.
- Root cause: expansion is inconsistent across surfaces and some content remains inside constrained/clipped containers.
- Confidence: medium-high.
- Intended fix: shared touch-accessible expansion behavior, bounded scroll regions, selectable text, and no hover dependency.
- Affected files: Dictionary, Study Pane, Reading Desk, global styles.

## 11. Genealogy gestures

- Current path: `frontend/src/components/GenealogyView.tsx`.
- Root cause: every pan/pinch pointer move calls React state setters, rerendering the full genealogy surface; cancellation/reset coverage is incomplete.
- Confidence: high.
- Intended fix: keep live transform values in refs, apply one rAF DOM transform per frame, commit state at gesture end, and reset capture state on lifecycle changes.
- Affected files: `GenealogyView.tsx`, `globals.css`.

## 12. Loading presentation

- Current path: startup gate/timing in `IpcGateProvider.tsx` and `frontend/src/lib/uiTiming.ts`.
- Root cause: first-pass minimum display timing exists, but must be checked for reduced motion and to ensure routine IPC does not reuse startup presentation.
- Confidence: medium; current code may already satisfy most requirements.
- Intended fix: verify and add focused tests or small corrections only where evidence requires them.
- Affected files: `IpcGateProvider.tsx`, `uiTiming.ts`, tests/styles if needed.
