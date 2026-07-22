import {
  passageCacheKey,
  type CanonicalReference,
  type TranslationPassage,
} from "./translationDomain.ts";

export const DEVICE_PASSAGE_CACHE_PREFIX = "rhelo-translation-passage-v1:";
export const REMOTE_CACHE_FRESH_DAYS = 14;
export const REMOTE_CACHE_MAX_DAYS = 30;

interface StoredPassage {
  contentFormatVersion: 1;
  passage: TranslationPassage;
}

export type CachedPassageResult =
  | { state: "missing" | "expired"; passage: null }
  | { state: "fresh" | "stale"; passage: TranslationPassage };

const daysToMilliseconds = (days: number) => days * 24 * 60 * 60 * 1000;

export function readCachedPassage(input: {
  storage?: Pick<Storage, "getItem"> | null;
  translationId: string;
  reference: CanonicalReference;
  sourceRevision?: string;
  now?: number;
}): CachedPassageResult {
  if (!input.storage) return { state: "missing", passage: null };
  const key = DEVICE_PASSAGE_CACHE_PREFIX + passageCacheKey(
    input.translationId,
    input.reference,
    input.sourceRevision,
  );
  try {
    const raw = input.storage.getItem(key);
    if (!raw) return { state: "missing", passage: null };
    const stored = JSON.parse(raw) as StoredPassage;
    if (stored.contentFormatVersion !== 1 || !stored.passage?.fetchedAt) {
      return { state: "expired", passage: null };
    }
    const now = input.now ?? Date.now();
    const fetchedAt = Date.parse(stored.passage.fetchedAt);
    const refreshAfter = Date.parse(stored.passage.refreshAfter || "");
    const mustRefreshBy = Date.parse(stored.passage.mustRefreshBy || "");
    const age = Math.max(0, now - fetchedAt);
    if (!Number.isFinite(age) || age >= daysToMilliseconds(REMOTE_CACHE_MAX_DAYS)) {
      return { state: "expired", passage: null };
    }
    if (Number.isFinite(mustRefreshBy) && now >= mustRefreshBy) {
      return { state: "expired", passage: null };
    }
    const state = (
      (Number.isFinite(refreshAfter) && now >= refreshAfter)
      || age >= daysToMilliseconds(REMOTE_CACHE_FRESH_DAYS)
    ) ? "stale" : "fresh";
    return {
      state,
      passage: { ...stored.passage, cacheState: state === "fresh" ? "device_fresh" : "device_stale" },
    };
  } catch {
    return { state: "expired", passage: null };
  }
}

export function writeCachedPassage(input: {
  storage?: Pick<Storage, "setItem"> | null;
  passage: TranslationPassage;
  sourceRevision?: string;
}) {
  if (!input.storage || input.passage.cacheState === "embedded") return;
  const key = DEVICE_PASSAGE_CACHE_PREFIX + passageCacheKey(
    input.passage.translationId,
    input.passage.reference,
    input.sourceRevision,
  );
  try {
    input.storage.setItem(key, JSON.stringify({
      contentFormatVersion: 1,
      passage: input.passage,
    } satisfies StoredPassage));
  } catch {
    // Cache quota must not turn a successful remote passage into a failed column.
  }
}
