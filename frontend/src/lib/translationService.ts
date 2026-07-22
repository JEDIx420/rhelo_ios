import { TranslationCatalogueService } from "./translationCatalogue.ts";
import { getRemoteTranslationConfig } from "./translationConfig.ts";
import { readCachedPassage, writeCachedPassage } from "./translationCache.ts";
import {
  passageCacheKey,
  TranslationServiceError,
  type CanonicalReference,
  type TranslationDescriptor,
  type TranslationPassage,
} from "./translationDomain.ts";
import {
  EmbeddedTranslationProvider,
  InstalledPackTranslationProvider,
  RheloApiTranslationProvider,
  type TranslationProvider,
} from "./translationProviders.ts";

export interface TranslationServiceDependencies {
  catalogue: TranslationCatalogueService;
  embedded: TranslationProvider;
  installed: TranslationProvider;
  remote: TranslationProvider;
  storage?: () => Storage | null;
  now?: () => number;
}

const browserStorage = () => typeof window === "undefined" ? null : window.localStorage;

export class TranslationService {
  private readonly dependencies: TranslationServiceDependencies;
  private descriptors = new Map<string, TranslationDescriptor>();
  private memoryCache = new Map<string, TranslationPassage>();
  private inFlight = new Map<string, Promise<TranslationPassage>>();
  private backgroundRefreshes = new Map<string, Promise<TranslationPassage>>();
  private recentlyCancelled = new Map<string, number>();

  constructor(dependencies: TranslationServiceDependencies) {
    this.dependencies = dependencies;
  }

  async listTranslations() {
    const descriptors = await this.dependencies.catalogue.listTranslations(this.dependencies.storage?.());
    this.descriptors = new Map(descriptors.map((descriptor) => [descriptor.id, descriptor]));
    return descriptors;
  }

  private async descriptor(translationId: string) {
    if (!this.descriptors.size) await this.listTranslations();
    const descriptor = this.descriptors.get(translationId);
    if (!descriptor) {
      throw new TranslationServiceError("unknown_translation", "The selected translation is not in the Rhelo catalogue.");
    }
    return descriptor;
  }

  private provider(descriptor: TranslationDescriptor) {
    if (descriptor.source === "embedded") return this.dependencies.embedded;
    if (descriptor.source === "installed_pack") return this.dependencies.installed;
    return this.dependencies.remote;
  }

  private async loadPassage(
    descriptor: TranslationDescriptor,
    reference: CanonicalReference,
    signal?: AbortSignal,
  ) {
    if (descriptor.accessState === "account_required") {
      throw new TranslationServiceError("login_required", "Sign in is required for this translation.");
    }
    if (descriptor.accessState === "entitlement_required") {
      throw new TranslationServiceError("entitlement_required", "A translation entitlement is required.");
    }
    if (descriptor.accessState === "subscription_required") {
      throw new TranslationServiceError("subscription_required", "A subscription is required for this translation.");
    }
    if (descriptor.accessState === "license_expired") {
      throw new TranslationServiceError("license_expired", "The licence for this translation has expired.");
    }

    const storage = this.dependencies.storage?.();
    if (descriptor.source === "rhelo_api") {
      const cached = readCachedPassage({
        storage,
        translationId: descriptor.id,
        reference,
        sourceRevision: descriptor.revision,
        now: this.dependencies.now?.(),
      });
      if (cached.state === "fresh") return cached.passage;
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        if (cached.state === "stale") return cached.passage;
        throw new TranslationServiceError("unavailable_offline", "This remote chapter is not available offline.");
      }
      if (cached.state === "stale") {
        const key = passageCacheKey(descriptor.id, reference, descriptor.revision);
        if (!this.backgroundRefreshes.has(key)) {
          const refresh = this.provider(descriptor).getPassage({ translationId: descriptor.id, reference, signal })
            .then((passage) => {
              writeCachedPassage({ storage, passage, sourceRevision: descriptor.revision });
              return passage;
            })
            .finally(() => this.backgroundRefreshes.delete(key));
          refresh.catch(() => undefined);
          this.backgroundRefreshes.set(key, refresh);
        }
        return cached.passage;
      }
      const passage = await this.provider(descriptor).getPassage({ translationId: descriptor.id, reference, signal });
      writeCachedPassage({ storage, passage, sourceRevision: descriptor.revision });
      return passage;
    }

    return this.provider(descriptor).getPassage({ translationId: descriptor.id, reference, signal });
  }

  async getPassage(input: {
    translationId: string;
    reference: CanonicalReference;
    signal?: AbortSignal;
  }): Promise<TranslationPassage> {
    const descriptor = await this.descriptor(input.translationId);
    if (input.signal?.aborted) {
      throw new TranslationServiceError("cancelled", "The passage request was cancelled.");
    }
    const key = passageCacheKey(descriptor.id, input.reference, descriptor.revision);
    const cached = this.memoryCache.get(key);
    if (cached) return cached;
    const now = this.dependencies.now?.() ?? Date.now();
    const cancelledAt = this.recentlyCancelled.get(key) || 0;
    const cooldown = 250 - (now - cancelledAt);
    if (cooldown > 0) {
      await new Promise<void>((resolve, reject) => {
        const timer = globalThis.setTimeout(resolve, cooldown);
        input.signal?.addEventListener("abort", () => {
          globalThis.clearTimeout(timer);
          reject(new TranslationServiceError("cancelled", "The passage request was cancelled."));
        }, { once: true });
      });
    }
    this.recentlyCancelled.delete(key);

    let pending = this.inFlight.get(key);
    if (!pending) {
      pending = this.loadPassage(descriptor, input.reference, input.signal)
        .then((passage) => {
          if (descriptor.source !== "rhelo_api") this.memoryCache.set(key, passage);
          return passage;
        })
        .catch((error) => {
          if (error instanceof TranslationServiceError && error.code === "cancelled") {
            this.recentlyCancelled.set(key, this.dependencies.now?.() ?? Date.now());
          }
          throw error;
        })
        .finally(() => this.inFlight.delete(key));
      this.inFlight.set(key, pending);
    }
    return pending;
  }

  async isAvailableOffline(translationId: string) {
    const descriptor = await this.descriptor(translationId);
    return this.provider(descriptor).isAvailableOffline(translationId);
  }

  clearMemoryCache() {
    this.memoryCache.clear();
  }
}

const remoteConfig = getRemoteTranslationConfig();
let catalogueIds = new Set<string>();
const remoteProvider = new RheloApiTranslationProvider({
  enabled: remoteConfig.enabled,
  baseUrl: remoteConfig.baseUrl,
  allowedTranslationIds: () => catalogueIds,
});
const catalogue = new TranslationCatalogueService(undefined, remoteConfig.enabled ? remoteProvider : undefined);

export const translationService = new TranslationService({
  catalogue,
  embedded: new EmbeddedTranslationProvider(),
  installed: new InstalledPackTranslationProvider(),
  remote: remoteProvider,
  storage: browserStorage,
});

export async function listTranslationCatalogue() {
  const descriptors = await translationService.listTranslations();
  catalogueIds = new Set(descriptors.map((descriptor) => descriptor.id));
  return descriptors;
}
