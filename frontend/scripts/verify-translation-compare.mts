import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { compareLayoutForWidth } from "../src/lib/compareTranslationsLayout.ts";
import {
  addCompareTranslation,
  DEFAULT_COMPARE_PREFERENCES,
  moveCompareTranslation,
  persistComparePreferences,
  removeCompareTranslation,
  replaceCompareTranslation,
  restoreComparePreferences,
} from "../src/lib/compareTranslationsState.ts";
import {
  readCachedPassage,
  writeCachedPassage,
} from "../src/lib/translationCache.ts";
import {
  mergeTranslationCatalogue,
  TranslationCatalogueService,
  writeCachedRemoteCatalogue,
} from "../src/lib/translationCatalogue.ts";
import { normalizeRheloApiBaseUrl } from "../src/lib/translationConfig.ts";
import {
  isCanonicalBookId,
  normalizeCanonicalReference,
  TranslationServiceError,
  validateTranslationDescriptor,
  type CanonicalReference,
  type TranslationDescriptor,
  type TranslationPassage,
} from "../src/lib/translationDomain.ts";
import {
  EMBEDDED_TRANSLATIONS,
  EMBEDDED_TRANSLATION_IDS,
  TRANSLATION_TEST_FIXTURES,
} from "../src/lib/translationFixtures.ts";
import {
  EMBEDDED_PROVIDER_IDS,
  EmbeddedTranslationProvider,
  RheloApiTranslationProvider,
  type TranslationProvider,
} from "../src/lib/translationProviders.ts";
import { TranslationService } from "../src/lib/translationService.ts";

class MemoryStorage implements Storage {
  private values = new Map<string, string>();

  get length() { return this.values.size; }
  clear() { this.values.clear(); }
  getItem(key: string) { return this.values.get(key) ?? null; }
  key(index: number) { return [...this.values.keys()][index] ?? null; }
  removeItem(key: string) { this.values.delete(key); }
  setItem(key: string, value: string) { this.values.set(key, value); }
}

const reference: CanonicalReference = { bookId: "JHN", chapter: 3 };

const chapterVerse = (book: string, chapter: number, text: string) => ({
  id: `${book}.${chapter}.1`,
  book,
  chapter,
  verse: 1,
  text_en: text,
  text_original: "",
  text_hi: "",
  text_te: "",
  text_ml: "",
  text_ta: "",
  cross_references_count: 0,
  places_count: 0,
  commentaries: [],
  morphology: [],
});

const passage = (translationId: string, cacheState: TranslationPassage["cacheState"] = "embedded"): TranslationPassage => ({
  translationId,
  reference,
  verses: [{ verse: 1, text: `Synthetic ${translationId} passage.` }],
  cacheState,
});

const provider = (getPassage: TranslationProvider["getPassage"]): TranslationProvider => ({
  listTranslations: async () => [],
  getPassage,
  isAvailableOffline: async () => false,
});

const catalogueFor = (...descriptors: TranslationDescriptor[]) => new TranslationCatalogueService({
  listTranslations: async () => descriptors,
});

test("embedded descriptors use stable Rhelo IDs and valid language metadata", () => {
  assert.deepEqual(EMBEDDED_TRANSLATION_IDS, ["en_bsb", "en_web", "en_kjv"]);
  assert.deepEqual(Object.keys(EMBEDDED_PROVIDER_IDS), [...EMBEDDED_TRANSLATION_IDS]);
  for (const descriptor of [...EMBEDDED_TRANSLATIONS, TRANSLATION_TEST_FIXTURES.rtl]) {
    assert.equal(validateTranslationDescriptor(descriptor), descriptor);
  }
  assert.equal(TRANSLATION_TEST_FIXTURES.rtl.textDirection, "rtl");
  assert.ok(EMBEDDED_TRANSLATIONS.every((descriptor) => descriptor.textDirection === "ltr"));
  assert.throws(
    () => validateTranslationDescriptor({ ...EMBEDDED_TRANSLATIONS[0], id: "Display Name" }),
    (error: unknown) => error instanceof TranslationServiceError && error.code === "unknown_translation",
  );
});

test("canonical references use the existing OSIS-style book IDs", () => {
  assert.equal(isCanonicalBookId("GEN"), true);
  assert.equal(isCanonicalBookId("REV"), true);
  assert.equal(isCanonicalBookId("rev"), false);
  assert.equal(isCanonicalBookId("John"), false);
  assert.deepEqual(normalizeCanonicalReference({ bookId: "JHN", chapter: 3 }), reference);
  assert.throws(
    () => normalizeCanonicalReference({ bookId: "JHN", chapter: 99 }),
    (error: unknown) => error instanceof TranslationServiceError && error.code === "invalid_reference",
  );
});

test("catalogue merge is deterministic and remote metadata cannot remove local availability", () => {
  const embedded = EMBEDDED_TRANSLATIONS[0];
  const remoteOverride = {
    ...embedded,
    displayName: "Latest catalogue name",
    source: "rhelo_api",
    availability: "online",
    offlineCapable: false,
    sortOrder: 500,
  } satisfies TranslationDescriptor;
  const installed = {
    ...TRANSLATION_TEST_FIXTURES.downloadablePack,
    availability: "downloaded",
  } satisfies TranslationDescriptor;
  const result = mergeTranslationCatalogue({
    embedded: EMBEDDED_TRANSLATIONS,
    installed: [installed],
    cachedRemote: [TRANSLATION_TEST_FIXTURES.online],
    latestRemote: [remoteOverride],
  });
  const retained = result.find((descriptor) => descriptor.id === embedded.id);
  assert.equal(retained?.displayName, "Latest catalogue name");
  assert.equal(retained?.source, "embedded");
  assert.equal(retained?.availability, "available_offline");
  assert.equal(retained?.offlineCapable, true);
  assert.equal(result.find((descriptor) => descriptor.id === installed.id)?.availability, "downloaded");
  assert.ok(EMBEDDED_TRANSLATION_IDS.every((id) => result.some((descriptor) => descriptor.id === id)));
  assert.deepEqual(result.map((descriptor) => descriptor.sortOrder), [...result].map((descriptor) => descriptor.sortOrder).sort((a, b) => a - b));
});

test("catalogue listing never blocks on or refreshes the remote catalogue", async () => {
  let remoteCalls = 0;
  const catalogue = new TranslationCatalogueService(undefined, {
    listTranslations: async () => {
      remoteCalls += 1;
      throw new Error("offline");
    },
  });
  const result = await catalogue.listTranslations(new MemoryStorage());
  assert.equal(remoteCalls, 0);
  assert.deepEqual(result.map((descriptor) => descriptor.id), [...EMBEDDED_TRANSLATION_IDS]);
});

test("embedded provider maps and normalizes the same chapter for all three translations with zero fetch calls", async () => {
  const sqliteCalls: Array<[string, number, string]> = [];
  let networkCalls = 0;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () => {
    networkCalls += 1;
    throw new Error("network must not be used");
  }) as typeof fetch;
  try {
    const embedded = new EmbeddedTranslationProvider(async (book, chapter, code) => {
      sqliteCalls.push([book, chapter, code]);
      return {
        translation_code: code,
        verses: [chapterVerse(book, chapter, `Synthetic ${code}`)],
      };
    });
    const passages = await Promise.all(EMBEDDED_TRANSLATION_IDS.map((translationId) => embedded.getPassage({
      translationId,
      reference: { bookId: "JHN", chapter: 3 },
    })));
    assert.equal(networkCalls, 0);
    assert.deepEqual(sqliteCalls, EMBEDDED_TRANSLATION_IDS.map((id) => ["JHN", 3, EMBEDDED_PROVIDER_IDS[id]]));
    assert.ok(passages.every((result) => result.cacheState === "embedded" && result.reference.bookId === "JHN"));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("embedded provider reports a missing chapter instead of fabricating content", async () => {
  const embedded = new EmbeddedTranslationProvider(async () => ({
    translation_code: "en_bsb",
    verses: [],
  }));
  await assert.rejects(
    embedded.getPassage({ translationId: "en_bsb", reference }),
    (error: unknown) => error instanceof TranslationServiceError && error.code === "missing_passage",
  );
});

test("Compare preferences restore, add, remove, replace, reorder, and prevent duplicates", () => {
  const knownIds = new Set([...EMBEDDED_TRANSLATION_IDS, TRANSLATION_TEST_FIXTURES.online.id]);
  const storage = new MemoryStorage();
  persistComparePreferences(storage, DEFAULT_COMPARE_PREFERENCES);
  assert.deepEqual(restoreComparePreferences(storage, knownIds), DEFAULT_COMPARE_PREFERENCES);

  const added = addCompareTranslation(DEFAULT_COMPARE_PREFERENCES, TRANSLATION_TEST_FIXTURES.online.id);
  assert.equal(added.selectedTranslationIds.length, 4);
  assert.equal(addCompareTranslation(added, "en_bsb"), added);
  assert.equal(replaceCompareTranslation(added, "en_bsb", "en_web"), added);
  assert.deepEqual(moveCompareTranslation(added, "en_kjv", -1).selectedTranslationIds, ["en_bsb", "en_kjv", "en_web", TRANSLATION_TEST_FIXTURES.online.id]);
  assert.equal(removeCompareTranslation({ ...added, selectedTranslationIds: ["en_bsb"] }, "en_bsb").selectedTranslationIds.length, 1);
  assert.deepEqual(replaceCompareTranslation(added, "en_bsb", TRANSLATION_TEST_FIXTURES.online.id), added);

  storage.setItem("rhelo-compare-translations-v1", JSON.stringify({
    selectedTranslationIds: ["missing", "en_web", "en_web", "en_bsb"],
    synchronizedScroll: true,
  }));
  assert.deepEqual(restoreComparePreferences(storage, knownIds).selectedTranslationIds, ["en_web", "en_bsb"]);
});

test("service deduplicates identical in-flight and completed local passage requests", async () => {
  let calls = 0;
  let resolveLoad: ((value: TranslationPassage) => void) | undefined;
  const embedded = provider(async () => {
    calls += 1;
    return new Promise((resolve) => { resolveLoad = resolve; });
  });
  const service = new TranslationService({
    catalogue: catalogueFor(),
    embedded,
    installed: provider(async ({ translationId }) => passage(translationId, "downloaded")),
    remote: provider(async ({ translationId }) => passage(translationId, "live_remote")),
  });
  const first = service.getPassage({ translationId: "en_bsb", reference });
  const second = service.getPassage({ translationId: "en_bsb", reference });
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(calls, 1);
  resolveLoad?.(passage("en_bsb"));
  assert.equal(await first, await second);
  await service.getPassage({ translationId: "en_bsb", reference });
  assert.equal(calls, 1);
});

test("one translation failure is isolated from successful local columns", async () => {
  const storage = new MemoryStorage();
  writeCachedRemoteCatalogue([TRANSLATION_TEST_FIXTURES.online], storage);
  const service = new TranslationService({
    catalogue: new TranslationCatalogueService(),
    embedded: provider(async ({ translationId }) => passage(translationId)),
    installed: provider(async ({ translationId }) => passage(translationId, "downloaded")),
    remote: provider(async () => { throw new TranslationServiceError("remote_quota_exhausted", "quota"); }),
    storage: () => storage,
  });
  const results = await Promise.allSettled([
    service.getPassage({ translationId: "en_bsb", reference }),
    service.getPassage({ translationId: "en_web", reference }),
    service.getPassage({ translationId: TRANSLATION_TEST_FIXTURES.online.id, reference }),
  ]);
  assert.deepEqual(results.map((result) => result.status), ["fulfilled", "fulfilled", "rejected"]);
});

test("account and entitlement states fail before any remote passage request", async () => {
  const storage = new MemoryStorage();
  writeCachedRemoteCatalogue([
    TRANSLATION_TEST_FIXTURES.accountRequired,
    TRANSLATION_TEST_FIXTURES.entitlementRequired,
  ], storage);
  let remoteCalls = 0;
  const service = new TranslationService({
    catalogue: new TranslationCatalogueService(),
    embedded: provider(async ({ translationId }) => passage(translationId)),
    installed: provider(async ({ translationId }) => passage(translationId, "downloaded")),
    remote: provider(async ({ translationId }) => {
      remoteCalls += 1;
      return passage(translationId, "live_remote");
    }),
    storage: () => storage,
  });
  await assert.rejects(
    service.getPassage({ translationId: TRANSLATION_TEST_FIXTURES.accountRequired.id, reference }),
    (error: unknown) => error instanceof TranslationServiceError && error.code === "login_required",
  );
  await assert.rejects(
    service.getPassage({ translationId: TRANSLATION_TEST_FIXTURES.entitlementRequired.id, reference }),
    (error: unknown) => error instanceof TranslationServiceError && error.code === "entitlement_required",
  );
  assert.equal(remoteCalls, 0);
});

test("remote provider is disabled by default and constrains requests to one Rhelo whole-chapter route", async () => {
  const disabled = new RheloApiTranslationProvider({ enabled: false, baseUrl: "https://api.rhelobible.com" });
  await assert.rejects(
    disabled.getPassage({ translationId: TRANSLATION_TEST_FIXTURES.online.id, reference }),
    (error: unknown) => error instanceof TranslationServiceError && error.code === "remote_disabled",
  );

  const requests: string[] = [];
  const remote = new RheloApiTranslationProvider({
    enabled: true,
    baseUrl: "https://api.rhelobible.com",
    allowedTranslationIds: () => new Set([TRANSLATION_TEST_FIXTURES.online.id]),
    fetcher: (async (url: string | URL | Request) => {
      requests.push(String(url));
      return Response.json({ passage: TRANSLATION_TEST_FIXTURES.syntheticPassage });
    }) as typeof fetch,
  });
  const result = await remote.getPassage({ translationId: TRANSLATION_TEST_FIXTURES.online.id, reference });
  assert.equal(result.cacheState, "live_remote");
  assert.deepEqual(requests, ["https://api.rhelobible.com/api/v1/translations/en_remote_fixture/chapters/JHN/3"]);
});

test("remote provider does not retry access or missing errors and retries a 5xx at most once", async () => {
  for (const [status, code] of [[401, "login_required"], [403, "entitlement_required"], [404, "missing_passage"]] as const) {
    let calls = 0;
    const remote = new RheloApiTranslationProvider({
      enabled: true,
      baseUrl: "https://api.rhelobible.com",
      fetcher: (async () => {
        calls += 1;
        return Response.json({ message: "expected" }, { status });
      }) as typeof fetch,
    });
    await assert.rejects(
      remote.getPassage({ translationId: TRANSLATION_TEST_FIXTURES.online.id, reference }),
      (error: unknown) => error instanceof TranslationServiceError && error.code === code,
    );
    assert.equal(calls, 1);
  }

  let attempts = 0;
  const retrying = new RheloApiTranslationProvider({
    enabled: true,
    baseUrl: "https://api.rhelobible.com",
    fetcher: (async () => {
      attempts += 1;
      return Response.json({ message: "temporary" }, { status: 503 });
    }) as typeof fetch,
  });
  await assert.rejects(retrying.getPassage({ translationId: TRANSLATION_TEST_FIXTURES.online.id, reference }));
  assert.equal(attempts, 2);
});

test("remote quota and Retry-After are represented as column-scoped application errors", async () => {
  const quota = new RheloApiTranslationProvider({
    enabled: true,
    baseUrl: "https://api.rhelobible.com",
    fetcher: (async () => Response.json({ error: "remote_quota_exhausted", message: "quota" }, { status: 429 })) as typeof fetch,
  });
  await assert.rejects(
    quota.getPassage({ translationId: TRANSLATION_TEST_FIXTURES.online.id, reference }),
    (error: unknown) => error instanceof TranslationServiceError && error.code === "remote_quota_exhausted",
  );

  const limited = new RheloApiTranslationProvider({
    enabled: true,
    baseUrl: "https://api.rhelobible.com",
    fetcher: (async () => Response.json({ message: "slow down" }, {
      status: 429,
      headers: { "Retry-After": "120" },
    })) as typeof fetch,
  });
  await assert.rejects(
    limited.getPassage({ translationId: TRANSLATION_TEST_FIXTURES.online.id, reference }),
    (error: unknown) => error instanceof TranslationServiceError && error.code === "rate_limited" && error.retryAfterSeconds === 120,
  );
});

test("remote cancellation is surfaced without retrying stale work", async () => {
  let calls = 0;
  const remote = new RheloApiTranslationProvider({
    enabled: true,
    baseUrl: "https://api.rhelobible.com",
    fetcher: (async (_url: string | URL | Request, init?: RequestInit) => {
      calls += 1;
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new DOMException("cancelled", "AbortError")), { once: true });
      });
    }) as typeof fetch,
  });
  const controller = new AbortController();
  const pending = remote.getPassage({
    translationId: TRANSLATION_TEST_FIXTURES.online.id,
    reference,
    signal: controller.signal,
  });
  controller.abort();
  await assert.rejects(
    pending,
    (error: unknown) => error instanceof TranslationServiceError && error.code === "cancelled",
  );
  assert.equal(calls, 1);
});

test("remote provider rejects mismatched or malformed Worker passages", async () => {
  const remote = new RheloApiTranslationProvider({
    enabled: true,
    baseUrl: "https://api.rhelobible.com",
    fetcher: (async () => Response.json({
      passage: { ...TRANSLATION_TEST_FIXTURES.syntheticPassage, reference: { bookId: "ROM", chapter: 8 } },
    })) as typeof fetch,
  });
  await assert.rejects(
    remote.getPassage({ translationId: TRANSLATION_TEST_FIXTURES.online.id, reference }),
    (error: unknown) => error instanceof TranslationServiceError && error.code === "invalid_response",
  );
});

test("device cache applies fresh, stale, and expired windows without caching embedded content", () => {
  const storage = new MemoryStorage();
  const now = Date.parse("2026-07-22T00:00:00.000Z");
  const remotePassage = { ...passage(TRANSLATION_TEST_FIXTURES.online.id, "live_remote"), fetchedAt: new Date(now).toISOString() };
  writeCachedPassage({ storage, passage: remotePassage, sourceRevision: "fixture-1" });
  assert.equal(readCachedPassage({ storage, translationId: remotePassage.translationId, reference, sourceRevision: "fixture-1", now }).state, "fresh");
  assert.equal(readCachedPassage({ storage, translationId: remotePassage.translationId, reference, sourceRevision: "fixture-1", now: now + 15 * 86_400_000 }).state, "stale");
  assert.equal(readCachedPassage({ storage, translationId: remotePassage.translationId, reference, sourceRevision: "fixture-1", now: now + 30 * 86_400_000 }).state, "expired");

  writeCachedPassage({
    storage,
    sourceRevision: "fixture-2",
    passage: {
      ...remotePassage,
      sourceRevision: "fixture-2",
      refreshAfter: new Date(now - 1).toISOString(),
    },
  });
  assert.equal(readCachedPassage({ storage, translationId: remotePassage.translationId, reference, sourceRevision: "fixture-2", now }).state, "stale");
  writeCachedPassage({
    storage,
    sourceRevision: "fixture-3",
    passage: {
      ...remotePassage,
      sourceRevision: "fixture-3",
      mustRefreshBy: new Date(now).toISOString(),
    },
  });
  assert.equal(readCachedPassage({ storage, translationId: remotePassage.translationId, reference, sourceRevision: "fixture-3", now }).state, "expired");

  const empty = new MemoryStorage();
  writeCachedPassage({ storage: empty, passage: passage("en_bsb") });
  assert.equal(empty.length, 0);
});

test("a fresh device-cached remote passage avoids another logical request", async () => {
  const storage = new MemoryStorage();
  const now = Date.parse("2026-07-22T00:00:00.000Z");
  const descriptor = TRANSLATION_TEST_FIXTURES.online;
  writeCachedRemoteCatalogue([descriptor], storage);
  writeCachedPassage({
    storage,
    sourceRevision: descriptor.revision,
    passage: { ...passage(descriptor.id, "live_remote"), fetchedAt: new Date(now).toISOString() },
  });
  let calls = 0;
  const service = new TranslationService({
    catalogue: new TranslationCatalogueService(),
    embedded: provider(async ({ translationId }) => passage(translationId)),
    installed: provider(async ({ translationId }) => passage(translationId, "downloaded")),
    remote: provider(async ({ translationId }) => { calls += 1; return passage(translationId, "live_remote"); }),
    storage: () => storage,
    now: () => now,
  });
  const result = await service.getPassage({ translationId: descriptor.id, reference });
  assert.equal(result.cacheState, "device_fresh");
  assert.equal(calls, 0);
});

test("stale remote cache refresh is attempted once across repeated views", async () => {
  const storage = new MemoryStorage();
  const now = Date.parse("2026-07-22T00:00:00.000Z");
  const descriptor = TRANSLATION_TEST_FIXTURES.online;
  writeCachedRemoteCatalogue([descriptor], storage);
  writeCachedPassage({
    storage,
    sourceRevision: descriptor.revision,
    passage: {
      ...passage(descriptor.id, "live_remote"),
      fetchedAt: new Date(now - 15 * 86_400_000).toISOString(),
    },
  });
  let calls = 0;
  let finishRefresh: ((value: TranslationPassage) => void) | undefined;
  const service = new TranslationService({
    catalogue: new TranslationCatalogueService(),
    embedded: provider(async ({ translationId }) => passage(translationId)),
    installed: provider(async ({ translationId }) => passage(translationId, "downloaded")),
    remote: provider(async () => {
      calls += 1;
      return new Promise((resolve) => { finishRefresh = resolve; });
    }),
    storage: () => storage,
    now: () => now,
  });
  const first = await service.getPassage({ translationId: descriptor.id, reference });
  const second = await service.getPassage({ translationId: descriptor.id, reference });
  assert.equal(first.cacheState, "device_stale");
  assert.equal(second.cacheState, "device_stale");
  assert.equal(calls, 1);
  finishRefresh?.({ ...passage(descriptor.id, "live_remote"), fetchedAt: new Date(now).toISOString() });
});

test("responsive metrics use actual container width and preserve readable columns", () => {
  assert.deepEqual(compareLayoutForWidth(1180, 3), { columnWidth: 385, visibleColumns: 3, horizontalOverflow: false });
  assert.deepEqual(compareLayoutForWidth(700, 4), { columnWidth: 344, visibleColumns: 2, horizontalOverflow: true });
  assert.deepEqual(compareLayoutForWidth(500, 3), { columnWidth: 476, visibleColumns: 1, horizontalOverflow: true });
  assert.ok(compareLayoutForWidth(320, 6).columnWidth >= 272);
});

test("remote configuration accepts preview HTTPS and local development but rejects unsafe origins", () => {
  assert.equal(normalizeRheloApiBaseUrl(), "https://api.rhelobible.com");
  assert.equal(normalizeRheloApiBaseUrl("https://preview.example.workers.dev/"), "https://preview.example.workers.dev");
  assert.equal(normalizeRheloApiBaseUrl("http://localhost:8787/"), "http://localhost:8787");
  assert.throws(() => normalizeRheloApiBaseUrl("http://api.rhelobible.com"));
  assert.throws(() => normalizeRheloApiBaseUrl("https://user:secret@api.rhelobible.com"));
  assert.throws(() => normalizeRheloApiBaseUrl("https://api.rhelobible.com?token=value"));
});

test("Compare source preserves provider boundaries, tablet gestures, RTL, and the Rhelo API security boundary", async () => {
  const [view, providers, service, config] = await Promise.all([
    readFile(new URL("../src/components/CompareTranslationsView.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/lib/translationProviders.ts", import.meta.url), "utf8"),
    readFile(new URL("../src/lib/translationService.ts", import.meta.url), "utf8"),
    readFile(new URL("../src/lib/translationConfig.ts", import.meta.url), "utf8"),
  ]);
  assert.match(view, /ResizeObserver/);
  assert.match(view, /AbortController/);
  assert.match(view, /controller\.abort\(\)/);
  assert.match(view, /overflow-x-auto/);
  assert.match(view, /overflow-y-auto/);
  assert.match(view, /touchAction: "pan-x pan-y"/);
  assert.match(view, /beginPointerDrag/);
  assert.match(view, /isDoubleTap/);
  assert.match(view, /dir=\{descriptor\.textDirection\}/);
  assert.match(view, /data-rhelo-translation-id/);
  assert.doesNotMatch(view, /fetch\(/);
  assert.match(providers, /api\/v1\/translations/);
  assert.match(config, /NEXT_PUBLIC_RHELO_API_BASE_URL/);
  const combined = `${view}\n${providers}\n${service}\n${config}`.toLowerCase();
  assert.equal(combined.includes(["api", "bible"].join(".")), false);
  assert.equal(combined.includes("cloudflare access"), false);
  assert.equal(/api[_-]?key|bearer\s/.test(combined), false);
});
