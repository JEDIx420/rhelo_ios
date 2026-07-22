import { EMBEDDED_TRANSLATIONS } from "./translationFixtures.ts";
import {
  TranslationServiceError,
  validateTranslationDescriptor,
  type TranslationDescriptor,
} from "./translationDomain.ts";

export const REMOTE_CATALOGUE_STORAGE_KEY = "rhelo-translation-catalogue-v1";

interface CatalogueLayers {
  embedded?: TranslationDescriptor[];
  installed?: TranslationDescriptor[];
  cachedRemote?: TranslationDescriptor[];
  latestRemote?: TranslationDescriptor[];
}

const stableSort = (descriptors: TranslationDescriptor[]) => descriptors.sort((left, right) =>
  left.sortOrder - right.sortOrder
  || left.displayName.localeCompare(right.displayName)
  || left.id.localeCompare(right.id),
);

export function mergeTranslationCatalogue({
  embedded = EMBEDDED_TRANSLATIONS,
  installed = [],
  cachedRemote = [],
  latestRemote = [],
}: CatalogueLayers): TranslationDescriptor[] {
  const merged = new Map<string, TranslationDescriptor>();
  const embeddedIds = new Set(embedded.map((descriptor) => descriptor.id));
  const installedIds = new Set(installed.map((descriptor) => descriptor.id));

  for (const layer of [embedded, installed, cachedRemote, latestRemote]) {
    for (const candidate of layer) {
      const descriptor = validateTranslationDescriptor(candidate);
      merged.set(descriptor.id, { ...merged.get(descriptor.id), ...descriptor });
    }
  }

  for (const [id, descriptor] of merged) {
    if (embeddedIds.has(id)) {
      merged.set(id, {
        ...descriptor,
        source: "embedded",
        availability: "available_offline",
        offlineCapable: true,
      });
    } else if (installedIds.has(id)) {
      merged.set(id, {
        ...descriptor,
        source: "installed_pack",
        availability: "downloaded",
        offlineCapable: true,
      });
    }
  }

  return stableSort([...merged.values()]);
}

export function readCachedRemoteCatalogue(storage?: Pick<Storage, "getItem"> | null) {
  if (!storage) return [];
  try {
    const raw = storage.getItem(REMOTE_CATALOGUE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as { descriptors?: unknown[] };
    return (parsed.descriptors || []).map(validateTranslationDescriptor);
  } catch {
    return [];
  }
}

export function writeCachedRemoteCatalogue(
  descriptors: TranslationDescriptor[],
  storage?: Pick<Storage, "setItem"> | null,
) {
  if (!storage) return;
  storage.setItem(REMOTE_CATALOGUE_STORAGE_KEY, JSON.stringify({
    revision: descriptors.map((descriptor) => descriptor.revision || "").join(":"),
    fetchedAt: new Date().toISOString(),
    descriptors: descriptors.map(validateTranslationDescriptor),
  }));
}

export interface InstalledPackCatalogue {
  listTranslations(): Promise<TranslationDescriptor[]>;
}

export class EmptyInstalledPackCatalogue implements InstalledPackCatalogue {
  async listTranslations() {
    return [];
  }
}

export interface RemoteCatalogueClient {
  listTranslations(): Promise<TranslationDescriptor[]>;
}

export class TranslationCatalogueService {
  private readonly installedPacks: InstalledPackCatalogue;
  private readonly remoteClient?: RemoteCatalogueClient;

  constructor(
    installedPacks: InstalledPackCatalogue = new EmptyInstalledPackCatalogue(),
    remoteClient?: RemoteCatalogueClient,
  ) {
    this.installedPacks = installedPacks;
    this.remoteClient = remoteClient;
  }

  async listTranslations(storage?: Pick<Storage, "getItem"> | null) {
    const installed = await this.installedPacks.listTranslations().catch(() => []);
    const cachedRemote = readCachedRemoteCatalogue(storage);
    return mergeTranslationCatalogue({ installed, cachedRemote });
  }

  async refreshRemoteCatalogue(storage?: Storage | null) {
    if (!this.remoteClient) {
      throw new TranslationServiceError("remote_disabled", "Remote translations are disabled in this build.");
    }
    const latestRemote = await this.remoteClient.listTranslations();
    writeCachedRemoteCatalogue(latestRemote, storage);
    const installed = await this.installedPacks.listTranslations().catch(() => []);
    return mergeTranslationCatalogue({ installed, latestRemote });
  }
}
