import { fetchChapterForTranslation, type ChapterResponse } from "./api.ts";
import { normalizeRheloApiBaseUrl } from "./translationConfig.ts";
import { EMBEDDED_TRANSLATIONS, type EmbeddedTranslationId } from "./translationFixtures.ts";
import {
  TranslationServiceError,
  normalizeCanonicalReference,
  validateTranslationDescriptor,
  type CanonicalReference,
  type TranslationDescriptor,
  type TranslationPassage,
} from "./translationDomain.ts";

export interface TranslationProvider {
  listTranslations(): Promise<TranslationDescriptor[]>;
  getPassage(input: {
    translationId: string;
    reference: CanonicalReference;
    signal?: AbortSignal;
  }): Promise<TranslationPassage>;
  isAvailableOffline(translationId: string): Promise<boolean>;
  prefetchPassage?(input: {
    translationId: string;
    reference: CanonicalReference;
    signal?: AbortSignal;
  }): Promise<void>;
}

export type EmbeddedChapterLoader = (
  bookId: string,
  chapter: number,
  sqliteTranslationCode: string,
) => Promise<ChapterResponse>;

export const EMBEDDED_PROVIDER_IDS: Readonly<Record<EmbeddedTranslationId, string>> = {
  en_bsb: "en_bsb",
  en_web: "en_web",
  en_kjv: "en_kjv",
};

export class EmbeddedTranslationProvider implements TranslationProvider {
  private readonly loadChapter: EmbeddedChapterLoader;

  constructor(loadChapter: EmbeddedChapterLoader = fetchChapterForTranslation) {
    this.loadChapter = loadChapter;
  }

  async listTranslations() {
    return EMBEDDED_TRANSLATIONS.map((descriptor) => ({ ...descriptor }));
  }

  async getPassage(input: {
    translationId: string;
    reference: CanonicalReference;
    signal?: AbortSignal;
  }): Promise<TranslationPassage> {
    const sqliteTranslationCode = EMBEDDED_PROVIDER_IDS[input.translationId as EmbeddedTranslationId];
    if (!sqliteTranslationCode) {
      throw new TranslationServiceError("unknown_translation", "The requested translation is not embedded.");
    }
    const reference = normalizeCanonicalReference(input.reference);
    if (input.signal?.aborted) throw new TranslationServiceError("cancelled", "The passage request was cancelled.");
    const response = await this.loadChapter(reference.bookId, reference.chapter, sqliteTranslationCode);
    if (input.signal?.aborted) throw new TranslationServiceError("cancelled", "The passage request was cancelled.");
    if (!response.verses?.length) {
      throw new TranslationServiceError("missing_passage", "This chapter is not present in the embedded database.");
    }
    const descriptor = EMBEDDED_TRANSLATIONS.find((candidate) => candidate.id === input.translationId);
    return {
      translationId: input.translationId,
      reference,
      verses: response.verses.map((verse) => ({ verse: verse.verse, text: verse.text_en })),
      sourceRevision: descriptor?.revision,
      attribution: descriptor?.attribution,
      copyright: descriptor?.copyright,
      cacheState: "embedded",
    };
  }

  async isAvailableOffline(translationId: string) {
    return translationId in EMBEDDED_PROVIDER_IDS;
  }
}

export class InstalledPackTranslationProvider implements TranslationProvider {
  async listTranslations() {
    return [];
  }

  async getPassage(): Promise<TranslationPassage> {
    throw new TranslationServiceError("unavailable_offline", "This translation pack is not installed.");
  }

  async isAvailableOffline() {
    return false;
  }
}

interface RemoteCatalogueResponse {
  translations: TranslationDescriptor[];
  revision?: string;
}

interface RemotePassageResponse {
  passage?: TranslationPassage;
  translationId?: string;
  reference?: CanonicalReference;
  verses?: TranslationPassage["verses"];
  sourceRevision?: string;
  fetchedAt?: string;
  refreshAfter?: string;
  mustRefreshBy?: string;
  attribution?: string;
  copyright?: string;
  error?: string;
  code?: string;
  message?: string;
}

export interface RheloApiProviderConfig {
  enabled: boolean;
  baseUrl: string;
  fetcher?: typeof fetch;
  allowedTranslationIds?: () => ReadonlySet<string>;
}

const retryAfterSeconds = (response: Response) => {
  const value = response.headers.get("Retry-After");
  if (!value) return undefined;
  const seconds = Number(value);
  if (Number.isFinite(seconds)) return Math.max(0, seconds);
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? Math.max(0, Math.ceil((timestamp - Date.now()) / 1000)) : undefined;
};

const remoteErrorFromResponse = async (response: Response): Promise<TranslationServiceError> => {
  const body = await response.json().catch(() => ({})) as RemotePassageResponse;
  const message = body.message || `The Rhelo translation service returned ${response.status}.`;
  const applicationCode = body.code || body.error;
  if (applicationCode === "remote_quota_exhausted") {
    return new TranslationServiceError("remote_quota_exhausted", message);
  }
  if (applicationCode === "subscription_required") {
    return new TranslationServiceError("subscription_required", message);
  }
  if (applicationCode === "license_expired") {
    return new TranslationServiceError("license_expired", message);
  }
  switch (response.status) {
    case 401:
      return new TranslationServiceError("login_required", message);
    case 403:
      return new TranslationServiceError("entitlement_required", message);
    case 404:
      return new TranslationServiceError("missing_passage", message);
    case 409:
      return new TranslationServiceError("pack_conflict", message);
    case 429:
      return new TranslationServiceError("rate_limited", message, false, retryAfterSeconds(response));
    default:
      return new TranslationServiceError("temporary_error", message, response.status >= 500);
  }
};

export class RheloApiTranslationProvider implements TranslationProvider {
  private readonly config: RheloApiProviderConfig;
  private readonly fetcher: typeof fetch;
  private readonly baseUrl: URL;

  constructor(config: RheloApiProviderConfig) {
    this.config = config;
    this.fetcher = config.fetcher || fetch;
    this.baseUrl = new URL(`${normalizeRheloApiBaseUrl(config.baseUrl)}/`);
  }

  private assertEnabled() {
    if (!this.config.enabled) {
      throw new TranslationServiceError("remote_disabled", "Remote translations are disabled in this build.");
    }
  }

  private assertAllowed(translationId: string) {
    if (!/^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/.test(translationId)) {
      throw new TranslationServiceError("unknown_translation", "The remote translation identifier is invalid.");
    }
    const allowed = this.config.allowedTranslationIds?.();
    if (allowed && !allowed.has(translationId)) {
      throw new TranslationServiceError("unknown_translation", "The translation is not in the Rhelo catalogue.");
    }
  }

  private endpoint(pathname: string) {
    return new URL(pathname, this.baseUrl).toString();
  }

  private async request(pathname: string, signal?: AbortSignal) {
    let lastError: unknown;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const response = await this.fetcher(this.endpoint(pathname), {
          method: "GET",
          headers: { Accept: "application/json" },
          signal,
          credentials: "omit",
        });
        if (response.ok) return response;
        const error = await remoteErrorFromResponse(response);
        if (!error.retryable || attempt === 1) throw error;
        lastError = error;
      } catch (error) {
        if (signal?.aborted || (error instanceof DOMException && error.name === "AbortError")) {
          throw new TranslationServiceError("cancelled", "The passage request was cancelled.");
        }
        if (error instanceof TranslationServiceError && !error.retryable) throw error;
        if (!(error instanceof TranslationServiceError) && !(error instanceof Error && error.name === "TimeoutError")) {
          throw new TranslationServiceError(
            "temporary_error",
            error instanceof Error ? error.message : "The Rhelo translation service is temporarily unavailable.",
            true,
          );
        }
        lastError = error;
        if (attempt === 1) break;
      }
    }
    throw lastError instanceof TranslationServiceError
      ? lastError
      : new TranslationServiceError("temporary_error", "The Rhelo translation service is temporarily unavailable.", true);
  }

  async listTranslations() {
    this.assertEnabled();
    const response = await this.request("/api/v1/translations");
    const body = await response.json() as RemoteCatalogueResponse;
    return (body.translations || []).map(validateTranslationDescriptor);
  }

  async getPassage(input: {
    translationId: string;
    reference: CanonicalReference;
    signal?: AbortSignal;
  }): Promise<TranslationPassage> {
    this.assertEnabled();
    this.assertAllowed(input.translationId);
    const reference = normalizeCanonicalReference(input.reference);
    const response = await this.request(
      `/api/v1/translations/${encodeURIComponent(input.translationId)}/chapters/${reference.bookId}/${reference.chapter}`,
      input.signal,
    );
    const body = await response.json() as RemotePassageResponse;
    const passage = body.passage || {
      translationId: body.translationId || input.translationId,
      reference: body.reference || reference,
      verses: body.verses || [],
      sourceRevision: body.sourceRevision,
      fetchedAt: body.fetchedAt,
      refreshAfter: body.refreshAfter,
      mustRefreshBy: body.mustRefreshBy,
      attribution: body.attribution,
      copyright: body.copyright,
    };
    if (
      passage.translationId !== input.translationId
      || passage.reference?.bookId !== reference.bookId
      || passage.reference?.chapter !== reference.chapter
      || !Array.isArray(passage.verses)
      || passage.verses.some((verse) => !Number.isInteger(verse.verse) || typeof verse.text !== "string")
    ) {
      throw new TranslationServiceError("invalid_response", "The Rhelo API returned an invalid passage response.");
    }
    return {
      ...passage,
      reference: normalizeCanonicalReference(passage.reference),
      fetchedAt: passage.fetchedAt || new Date().toISOString(),
      cacheState: "live_remote",
    };
  }

  async isAvailableOffline() {
    return false;
  }
}
