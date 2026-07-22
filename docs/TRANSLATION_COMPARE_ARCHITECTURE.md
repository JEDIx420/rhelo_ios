# Compare Translations Architecture

## Scope and current translations

Rhelo Tablet has one touch-first Compare view backed by the existing offline database and Tauri IPC path. The first-use columns are the three English editions already bundled in `rhelo.db`:

| Stable Rhelo ID | SQLite `translation_code` | Translation | Rows |
|---|---|---|---:|
| `en_bsb` | `en_bsb` | Berean Standard Bible | 31,080 |
| `en_web` | `en_web` | World English Bible | 31,089 |
| `en_kjv` | `en_kjv` | King James Version | 31,096 |

The stable IDs are persisted and exposed to UI state. The explicit mapping in `frontend/src/lib/translationProviders.ts` owns the currently identical SQLite identifiers so that provider identifiers can diverge later without changing UI state.

## Desktop contract parity

The tablet implementation follows `rhelo_desktop/docs/TRANSLATION_CONTRACT.md` version 1 for:

- stable translation IDs and descriptor fields;
- `embedded`, `installed_pack`, and `rhelo_api` source values;
- availability, access, and cache-state values;
- the 66 uppercase three-character canonical book IDs;
- canonical references and normalized passage shapes;
- column-scoped error codes and meanings;
- deterministic catalogue precedence and local-availability protection;
- 14-day/30-day remote cache semantics;
- quota-aware request and retry rules;
- synthetic fixture shapes.

Platform UI, persistence implementation, IPC commands, and build integration remain tablet-owned as required. The only data-path divergence is intentional: tablet reuses its established `fetch_chapter` command, whereas desktop added a compact `fetch_translation_passage` command. The tablet provider discards unrelated chapter fields while normalizing the IPC response into the shared passage contract.

## Local database and IPC path

The bundled database uses:

- `verses_base`: canonical verse identity, book, chapter, verse, original text, and morphology;
- `verse_translations`: `(verse_id, translation_code)` text rows;
- `verses`: the existing compatibility view joining canonical verses to legacy language rows.

`frontend/src/lib/api.ts` invokes `fetch_chapter` with `book`, `chapter`, and `translationCode`. `frontend/src-tauri/src/lib.rs` allowlists `en_web` and `en_kjv`, defaulting all other input to `en_bsb`, then joins `verse_translations` for one complete chapter. `EmbeddedTranslationProvider` owns the Rhelo-ID-to-SQLite-ID mapping and converts only `verse` and `text_en` into the shared passage shape.

The Compare component never queries SQLite and never sees raw provider identifiers. The three default columns produce zero HTTP requests and zero API.Bible requests.

## Shared domain contracts

`frontend/src/lib/translationDomain.ts` defines the platform-neutral descriptor, reference, verse, passage, cache, and error contracts. Canonical references use uppercase IDs such as `GEN`, `JHN`, `ROM`, and `REV` with one-based chapter and optional verse bounds. Provider-specific book IDs must be converted inside provider adapters.

All providers return:

```ts
interface TranslationPassage {
  translationId: string;
  reference: CanonicalReference;
  verses: TranslationVerse[];
  sourceRevision?: string;
  fetchedAt?: string;
  refreshAfter?: string;
  mustRefreshBy?: string;
  attribution?: string;
  copyright?: string;
  cacheState?: "embedded" | "downloaded" | "device_fresh" | "device_stale" | "live_remote";
}
```

Missing, combined, or differently segmented verses remain truthful. Compare does not create blank Scripture text to force row alignment.

## Provider and service architecture

```text
CompareTranslationsView
  -> TranslationCatalogueService
  -> TranslationService
       -> EmbeddedTranslationProvider -> fetch_chapter IPC -> SQLite
       -> InstalledPackTranslationProvider (boundary only)
       -> RheloApiTranslationProvider (disabled by default)
            -> Rhelo API only
```

`TranslationService` selects a provider from catalogue metadata, loads selected columns concurrently, deduplicates identical in-flight work, retains embedded chapters in memory, and applies remote device-cache policy. A provider failure is returned only to that translation column.

Installed-pack discovery and passage loading are typed boundaries until the language-pack repository defines its signed manifest and device installation contract. No pack IDs are exposed to Compare state.

## Translation catalogue

The deterministic precedence order is:

1. embedded fallback metadata;
2. installed-pack metadata;
3. cached Rhelo remote metadata;
4. latest Rhelo Worker metadata.

Later metadata can improve names, revisions, rights, attribution, and access data. It cannot override locally established source, installation, or offline availability. Embedded translations therefore cannot disappear during a Worker outage.

Normal catalogue reads use embedded, installed, and cached metadata only. They do not make a network call. Remote refresh is a separate explicit operation and is not called by startup, render, or Compare navigation.

## Remote API boundary

Remote support is disabled unless `NEXT_PUBLIC_RHELO_REMOTE_TRANSLATIONS_ENABLED=true`. The non-secret origin is configured through `NEXT_PUBLIC_RHELO_API_BASE_URL` and defaults to `https://api.rhelobible.com`. HTTPS is required except for `localhost` or `127.0.0.1` development. Credentials, query strings, and URL fragments are rejected.

The provisional chapter route, to be confirmed with the website/Worker contract before remote enablement, is:

```http
GET /api/v1/translations/{rheloTranslationId}/chapters/{canonicalBookId}/{chapter}
```

The adapter accepts only catalogue-approved Rhelo translation IDs and whole canonical chapters. It does not accept arbitrary URLs, API.Bible IDs, credentials, or secrets. It communicates only with the configured Rhelo API origin. There is no API.Bible adapter in this repository.

Client request policy:

- only an explicitly selected remote column can request a chapter;
- no verse-by-verse requests or speculative adjacent-chapter prefetch exist;
- identical in-flight requests are deduplicated;
- chapter changes abort obsolete component work;
- 401, 403, 404, 409, and 429 are not retried;
- retryable 5xx and timeouts are retried at most once;
- `Retry-After` and `remote_quota_exhausted` are column-scoped;
- remote catalogue and passage caches are not refreshed globally at startup.

Cloudflare Access is not used for customer authentication. No customer authentication, account session, entitlement, billing, Worker secret, API.Bible key, or Cloudflare deployment is introduced by this feature.

## Device cache policy

`frontend/src/lib/translationCache.ts` stores normalized remote passages in the existing WebView local storage. The key contains stable translation ID, canonical book, chapter, source revision, and content-format version.

- under 14 days and before `refreshAfter`: `device_fresh`;
- 14 to under 30 days, or after `refreshAfter`: `device_stale`, immediately usable while a selected-column refresh is attempted;
- 30 days or older, or after `mustRefreshBy`: expired and not displayed without a successful refresh;
- embedded content: never written to the expiring remote cache.

Cache storage failures fail open so a successful remote response remains usable. Embedded passages follow the installed application/database revision and do not expire.

## Navigation and shared reference

The sidebar exposes one `Compare` destination. `AppViewRouter` passes the same page-owned `book` and `chapter` state used by Read. Therefore:

- Read `JHN 3` to Compare remains `JHN 3`;
- changing Compare to `ROM 8` changes the shared reference;
- returning to Read remains `ROM 8`;
- unrelated Read settings remain unchanged.

The Compare header provides previous/next chapter navigation and the existing book/chapter picker.

## Column management and persistence

First use selects `en_bsb`, `en_web`, and `en_kjv` in that order. Users can add, remove, replace, move, and restore columns. Duplicate IDs are rejected and at least one column remains.

Preferences are stored in the existing WebView `localStorage` convention under `rhelo-compare-translations-v1`. The versioned feature key stores ordered stable IDs, column layout, and the synchronized-scroll preference. Restoration removes missing, unknown, and duplicate IDs and falls back to the available embedded defaults.

Synchronized scrolling is intentionally off and not exposed in the first tablet release. Independent vertical column scrolling is the stable default.

## Responsive tablet layout

Layout is derived from `ResizeObserver` container width, not device names, orientation, or `window.orientation`.

- width at least 900 px: three columns, minimum 280 px each;
- width 620-899 px: two columns, minimum 290 px each;
- width below 620 px: one readable column with horizontal snap navigation;
- additional selected columns: horizontal overflow rather than unreadable shrinking.

The Compare root remains inside the existing app shell. Header controls wrap when needed. The column rail applies top-level horizontal scrolling while each passage owns vertical scrolling with overscroll containment. Safe-area top and bottom insets are preserved. This supports landscape, portrait, Split View, resized iPad windows, and future Android tablet windows from actual available width.

## Gestures and verse actions

Compare reuses the established pointer gesture arbitration:

- pointer long press and movement thresholds use `pointerDrag.ts`;
- pointer cancellation and capture loss terminate a drag;
- double tap uses `gestureArbitration.ts`;
- desktop HTML drag remains available;
- passage text is non-selecting only inside draggable verse rows, not globally;
- horizontal column navigation and vertical passage scrolling remain separate native overflow axes.

Each verse payload preserves canonical verse ID, stable translation ID, abbreviation, display label, and verse text. Existing Sessions drop payload parsing accepts the added optional metadata without breaking older payloads.

Available column actions are copy, single-translation TTS, and handoff to Read/Study for embedded editions. TTS is invoked for one verse and one translation language at a time. Dictionary, Strong's morphology, maps, notes, and full Study Pane work remain in Read because normalized Compare passages do not include their complete raw-data dependencies; the handoff preserves reference and active embedded edition rather than creating a second incompatible action system.

## RTL and accessibility

Each column independently applies its descriptor's text direction. RTL content does not reverse the column rail, sidebar, header, or other LTR translations. The existing font system remains authoritative.

Controls use semantic buttons/selects, minimum 44 px touch targets, accessible labels containing translation name/abbreviation/availability, announced loading and error states, visible selected states, and keyboard-focusable verse groups. Column errors do not rely on color alone.

## Performance and offline behavior

Compare loads one chapter per selected edition concurrently. It never loads an entire Bible into frontend memory. Embedded normalized passages are cached by translation/reference/revision, and duplicate in-flight requests share one promise. No virtualization is introduced, preserving verse gestures, accessibility, TTS, and predictable scrolling.

With networking disabled, Compare opens, all three embedded editions load, shared chapter navigation works, and local copy/TTS/Read handoff/Sessions drag remain available. A remote failure cannot clear local passages or change the shared reference. Uncached remote chapters show `unavailable_offline`; valid stale remote cache can remain visible.

## Error semantics

Tablet uses the desktop contract's column-scoped codes:

- `invalid_reference`, `unknown_translation`, `missing_passage`, `unavailable_offline`;
- `remote_disabled`, `login_required`, `entitlement_required`, `subscription_required`, `license_expired`;
- `pack_conflict`, `remote_quota_exhausted`, `rate_limited`, `temporary_error`;
- `invalid_response`, `cancelled`.

No error silently substitutes another translation.

## Tests

`frontend/scripts/verify-translation-compare.mts` uses deterministic synthetic content and covers:

- stable IDs, canonical books, descriptor validation, LTR/RTL metadata;
- embedded fallback, installed/remote precedence, sorting, and remote catalogue failure;
- real embedded mappings, three-column normalization, missing chapters, and zero network calls;
- state add/remove/replace/reorder, duplicate prevention, and persistence restoration;
- per-column failure isolation, in-flight deduplication, cache use and ageing;
- no retries for access/missing errors, one 5xx retry, quota and rate-limit errors;
- remote configuration security and exact whole-chapter Rhelo API paths;
- wide, portrait, narrow, and overflowing container metrics;
- source assertions for gesture reuse, independent scrolling, RTL, and no direct remote fetch from UI.

The fixtures contain short synthetic text only and no unlicensed Bible content.

## Known limitations

- Installed language-pack discovery/loading remains a boundary pending a shared signed-pack contract.
- Worker catalogue and chapter endpoints are provisional; remote support remains disabled by default.
- Tablet's reused `fetch_chapter` IPC returns more fields than Compare needs before provider normalization. A future compact command may optimize this without changing the shared contract.
- Stale cache refresh does not live-swap an already visible passage; a later load reads the refreshed cache.
- Independent column scrolling is the first-release behavior. Verse-anchor synchronized scrolling is not enabled until it can be physically validated without nested-scroll regressions.
- Remote translations cannot hand off to Read until Read supports non-embedded providers.
- Physical iPad interaction, VoiceOver, rotation, Split View, and airplane-mode acceptance still require human device validation after signed installation.
