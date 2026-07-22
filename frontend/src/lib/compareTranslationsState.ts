import { EMBEDDED_TRANSLATION_IDS } from "./translationFixtures.ts";

export const COMPARE_PREFERENCES_STORAGE_KEY = "rhelo-compare-translations-v1";

export interface ComparePreferences {
  selectedTranslationIds: string[];
  preferredLayout: "columns";
  synchronizedScroll: boolean;
}

export const DEFAULT_COMPARE_PREFERENCES: ComparePreferences = {
  selectedTranslationIds: [...EMBEDDED_TRANSLATION_IDS],
  preferredLayout: "columns",
  synchronizedScroll: false,
};

const uniqueKnownIds = (ids: unknown, knownIds: ReadonlySet<string>) => {
  if (!Array.isArray(ids)) return [];
  const seen = new Set<string>();
  return ids.filter((id): id is string => {
    if (typeof id !== "string" || !knownIds.has(id) || seen.has(id)) return false;
    seen.add(id);
    return true;
  });
};

export function restoreComparePreferences(
  storage: Pick<Storage, "getItem"> | null | undefined,
  knownIds: ReadonlySet<string>,
): ComparePreferences {
  if (!storage) return { ...DEFAULT_COMPARE_PREFERENCES, selectedTranslationIds: [...DEFAULT_COMPARE_PREFERENCES.selectedTranslationIds] };
  try {
    const raw = storage.getItem(COMPARE_PREFERENCES_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) as Partial<ComparePreferences> : null;
    const selectedTranslationIds = uniqueKnownIds(parsed?.selectedTranslationIds, knownIds);
    return {
      selectedTranslationIds: selectedTranslationIds.length
        ? selectedTranslationIds
        : DEFAULT_COMPARE_PREFERENCES.selectedTranslationIds.filter((id) => knownIds.has(id)),
      preferredLayout: "columns",
      synchronizedScroll: parsed?.synchronizedScroll === true,
    };
  } catch {
    return {
      ...DEFAULT_COMPARE_PREFERENCES,
      selectedTranslationIds: DEFAULT_COMPARE_PREFERENCES.selectedTranslationIds.filter((id) => knownIds.has(id)),
    };
  }
}

export function persistComparePreferences(
  storage: Pick<Storage, "setItem"> | null | undefined,
  preferences: ComparePreferences,
) {
  storage?.setItem(COMPARE_PREFERENCES_STORAGE_KEY, JSON.stringify(preferences));
}

export function addCompareTranslation(preferences: ComparePreferences, translationId: string) {
  if (preferences.selectedTranslationIds.includes(translationId)) return preferences;
  return { ...preferences, selectedTranslationIds: [...preferences.selectedTranslationIds, translationId] };
}

export function removeCompareTranslation(preferences: ComparePreferences, translationId: string) {
  if (preferences.selectedTranslationIds.length <= 1) return preferences;
  return {
    ...preferences,
    selectedTranslationIds: preferences.selectedTranslationIds.filter((id) => id !== translationId),
  };
}

export function replaceCompareTranslation(
  preferences: ComparePreferences,
  currentId: string,
  replacementId: string,
) {
  if (currentId !== replacementId && preferences.selectedTranslationIds.includes(replacementId)) return preferences;
  return {
    ...preferences,
    selectedTranslationIds: preferences.selectedTranslationIds.map((id) => id === currentId ? replacementId : id),
  };
}

export function moveCompareTranslation(
  preferences: ComparePreferences,
  translationId: string,
  direction: -1 | 1,
) {
  const currentIndex = preferences.selectedTranslationIds.indexOf(translationId);
  const nextIndex = currentIndex + direction;
  if (currentIndex < 0 || nextIndex < 0 || nextIndex >= preferences.selectedTranslationIds.length) return preferences;
  const selectedTranslationIds = [...preferences.selectedTranslationIds];
  [selectedTranslationIds[currentIndex], selectedTranslationIds[nextIndex]] = [
    selectedTranslationIds[nextIndex],
    selectedTranslationIds[currentIndex],
  ];
  return { ...preferences, selectedTranslationIds };
}

export function resetComparePreferences(knownIds: ReadonlySet<string>) {
  return {
    ...DEFAULT_COMPARE_PREFERENCES,
    selectedTranslationIds: DEFAULT_COMPARE_PREFERENCES.selectedTranslationIds.filter((id) => knownIds.has(id)),
  };
}
