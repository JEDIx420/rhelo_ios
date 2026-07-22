import { BIBLE_BOOKS } from "./books.ts";

export type TranslationSource = "embedded" | "installed_pack" | "rhelo_api";

export type TranslationAvailability =
  | "available_offline"
  | "downloaded"
  | "cached_remote"
  | "online"
  | "unavailable";

export type TranslationAccessState =
  | "public"
  | "account_required"
  | "entitlement_required"
  | "subscription_required"
  | "license_expired";

export type TranslationCacheState =
  | "embedded"
  | "downloaded"
  | "device_fresh"
  | "device_stale"
  | "live_remote";

export interface TranslationDescriptor {
  id: string;
  slug: string;
  abbreviation: string;
  displayName: string;
  languageCode: string;
  languageName: string;
  textDirection: "ltr" | "rtl";
  source: TranslationSource;
  availability: TranslationAvailability;
  accessState: TranslationAccessState;
  version?: string;
  revision?: string;
  downloadable: boolean;
  offlineCapable: boolean;
  requiresAccount: boolean;
  requiresEntitlement: boolean;
  copyright?: string;
  attribution?: string;
  sortOrder: number;
}

export interface CanonicalReference {
  bookId: string;
  chapter: number;
  verseStart?: number;
  verseEnd?: number;
}

export interface TranslationVerse {
  verse: number;
  text: string;
  heading?: string;
  paragraphStart?: boolean;
  footnotes?: unknown[];
}

export interface TranslationPassage {
  translationId: string;
  reference: CanonicalReference;
  verses: TranslationVerse[];
  sourceRevision?: string;
  fetchedAt?: string;
  refreshAfter?: string;
  mustRefreshBy?: string;
  attribution?: string;
  copyright?: string;
  cacheState?: TranslationCacheState;
}

export type TranslationErrorCode =
  | "invalid_reference"
  | "unknown_translation"
  | "missing_passage"
  | "unavailable_offline"
  | "remote_disabled"
  | "login_required"
  | "entitlement_required"
  | "subscription_required"
  | "license_expired"
  | "pack_conflict"
  | "remote_quota_exhausted"
  | "rate_limited"
  | "temporary_error"
  | "invalid_response"
  | "cancelled";

export class TranslationServiceError extends Error {
  readonly code: TranslationErrorCode;
  readonly retryable: boolean;
  readonly retryAfterSeconds?: number;

  constructor(
    code: TranslationErrorCode,
    message: string,
    retryable = false,
    retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = "TranslationServiceError";
    this.code = code;
    this.retryable = retryable;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

const TRANSLATION_SOURCES = new Set<TranslationSource>(["embedded", "installed_pack", "rhelo_api"]);
const TRANSLATION_AVAILABILITIES = new Set<TranslationAvailability>([
  "available_offline",
  "downloaded",
  "cached_remote",
  "online",
  "unavailable",
]);
const TRANSLATION_ACCESS_STATES = new Set<TranslationAccessState>([
  "public",
  "account_required",
  "entitlement_required",
  "subscription_required",
  "license_expired",
]);
const CANONICAL_BOOK_IDS = new Set(BIBLE_BOOKS.map((book) => book.code));
const RHELO_TRANSLATION_ID_PATTERN = /^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/;

export function isCanonicalBookId(bookId: string) {
  return CANONICAL_BOOK_IDS.has(bookId);
}

export function normalizeCanonicalReference(reference: CanonicalReference): CanonicalReference {
  const bookId = reference.bookId.trim();
  const book = BIBLE_BOOKS.find((candidate) => candidate.code === bookId);
  if (!book || !Number.isInteger(reference.chapter) || reference.chapter < 1 || reference.chapter > book.chapters) {
    throw new TranslationServiceError("invalid_reference", "A valid canonical book and chapter are required.");
  }
  if (reference.verseStart !== undefined && (!Number.isInteger(reference.verseStart) || reference.verseStart < 1)) {
    throw new TranslationServiceError("invalid_reference", "The starting verse must be a positive integer.");
  }
  if (reference.verseEnd !== undefined && (
    !Number.isInteger(reference.verseEnd)
    || reference.verseEnd < (reference.verseStart || 1)
  )) {
    throw new TranslationServiceError("invalid_reference", "The ending verse must not precede the starting verse.");
  }
  return { ...reference, bookId };
}

export function validateTranslationDescriptor(value: unknown): TranslationDescriptor {
  const descriptor = value as Partial<TranslationDescriptor>;
  if (
    !descriptor
    || typeof descriptor.id !== "string"
    || !RHELO_TRANSLATION_ID_PATTERN.test(descriptor.id)
    || typeof descriptor.slug !== "string"
    || typeof descriptor.abbreviation !== "string"
    || typeof descriptor.displayName !== "string"
    || typeof descriptor.languageCode !== "string"
    || typeof descriptor.languageName !== "string"
    || (descriptor.textDirection !== "ltr" && descriptor.textDirection !== "rtl")
    || !TRANSLATION_SOURCES.has(descriptor.source as TranslationSource)
    || !TRANSLATION_AVAILABILITIES.has(descriptor.availability as TranslationAvailability)
    || !TRANSLATION_ACCESS_STATES.has(descriptor.accessState as TranslationAccessState)
    || typeof descriptor.downloadable !== "boolean"
    || typeof descriptor.offlineCapable !== "boolean"
    || typeof descriptor.requiresAccount !== "boolean"
    || typeof descriptor.requiresEntitlement !== "boolean"
    || typeof descriptor.sortOrder !== "number"
    || descriptor.requiresAccount !== (descriptor.accessState !== "public")
    || descriptor.requiresEntitlement !== (descriptor.accessState === "entitlement_required")
  ) {
    throw new TranslationServiceError("unknown_translation", "Translation metadata is incomplete or invalid.");
  }
  return descriptor as TranslationDescriptor;
}

export function passageCacheKey(
  translationId: string,
  reference: CanonicalReference,
  sourceRevision = "current",
  contentFormatVersion = 1,
) {
  const normalized = normalizeCanonicalReference(reference);
  return [translationId, normalized.bookId, normalized.chapter, sourceRevision, `v${contentFormatVersion}`].join(":");
}

export function isTranslationServiceError(error: unknown): error is TranslationServiceError {
  return error instanceof TranslationServiceError;
}
