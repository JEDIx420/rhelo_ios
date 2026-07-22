"use client";

import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  Clipboard,
  Columns3,
  GripVertical,
  Loader2,
  RefreshCcw,
  RotateCcw,
  Volume2,
  X,
} from "lucide-react";
import BookChapterPickerModal from "@/components/BookChapterPickerModal";
import { useEnglishTranslation } from "@/components/EnglishTranslationProvider";
import { BIBLE_BOOKS, getBookName } from "@/lib/books";
import { setGlassDragImage } from "@/lib/drag";
import { isDoubleTap, type CompletedTap } from "@/lib/gestureArbitration";
import {
  beginPointerDrag,
  cancelPointerDrag,
  endPointerDrag,
  movePointerDrag,
} from "@/lib/pointerDrag";
import { invokeSpeech } from "@/lib/speech";
import {
  addCompareTranslation,
  DEFAULT_COMPARE_PREFERENCES,
  moveCompareTranslation,
  persistComparePreferences,
  removeCompareTranslation,
  replaceCompareTranslation,
  resetComparePreferences,
  restoreComparePreferences,
  type ComparePreferences,
} from "@/lib/compareTranslationsState";
import { compareLayoutForWidth } from "@/lib/compareTranslationsLayout";
import { listTranslationCatalogue, translationService } from "@/lib/translationService";
import {
  isTranslationServiceError,
  type TranslationDescriptor,
  type TranslationPassage,
  type TranslationServiceError,
} from "@/lib/translationDomain";
import type { EnglishTranslationCode } from "@/lib/englishTranslations";
import type { VerseDragPayload } from "@/lib/verseDrop";

interface CompareTranslationsViewProps {
  book: string;
  chapter: number;
  setBook: (book: string) => void;
  setChapter: (chapter: number) => void;
  setSelectedVerseId: (verseId: string | null) => void;
  onViewChange: (view: string) => void;
}

type ColumnLoadState =
  | { status: "loading" }
  | { status: "ready"; passage: TranslationPassage }
  | { status: "error"; error: TranslationServiceError | Error };

const accessLabel = (descriptor: TranslationDescriptor) => {
  if (descriptor.availability === "available_offline") return "Available offline";
  if (descriptor.availability === "downloaded") return "Downloaded";
  if (descriptor.availability === "cached_remote") return "Cached on device";
  if (descriptor.availability === "online") return "Online";
  return "Unavailable";
};

const errorMessage = (error: TranslationServiceError | Error) => {
  if (!isTranslationServiceError(error)) return "This passage could not be loaded.";
  const messages: Record<TranslationServiceError["code"], string> = {
    invalid_reference: "This Bible reference is not valid.",
    unknown_translation: "This translation is not in the Rhelo catalogue.",
    missing_passage: "This translation does not contain the selected chapter.",
    unavailable_offline: "This chapter is not available offline.",
    remote_disabled: "Remote translations are disabled in this build.",
    login_required: "Sign in is required for this translation.",
    entitlement_required: "A translation entitlement is required.",
    subscription_required: "A subscription is required for this translation.",
    license_expired: "The licence for this translation has expired.",
    pack_conflict: "This translation pack or revision conflicts with the selected chapter.",
    remote_quota_exhausted: "The monthly remote translation quota is exhausted.",
    rate_limited: error.retryAfterSeconds
      ? `The service is rate limited. Try again in ${error.retryAfterSeconds} seconds.`
      : "The service is rate limited. Try again later.",
    temporary_error: "The translation service is temporarily unavailable.",
    invalid_response: "The translation service returned an invalid passage.",
    cancelled: "The passage request was cancelled.",
  };
  return messages[error.code];
};

const canRetry = (error: TranslationServiceError | Error) => (
  !isTranslationServiceError(error)
  || error.retryable
  || error.code === "unavailable_offline"
  || error.code === "rate_limited"
);

const sourceLabel = (passage: TranslationPassage) => {
  if (passage.cacheState === "embedded") return "Embedded";
  if (passage.cacheState === "downloaded") return "Downloaded";
  if (passage.cacheState === "device_fresh") return "Device cache";
  if (passage.cacheState === "device_stale") return "Stale cache";
  return "Rhelo API";
};

const TTS_LANGUAGES = new Set(["en", "el", "he"]);

const verseDragPayload = (
  descriptor: TranslationDescriptor,
  passage: TranslationPassage,
  verse: number,
  text: string,
): VerseDragPayload => ({
  verseId: `${passage.reference.bookId}.${passage.reference.chapter}.${verse}`,
  translations: [{
    translationId: descriptor.id,
    abbreviation: descriptor.abbreviation,
    label: descriptor.displayName,
    text,
  }],
});

function TranslationColumn({
  descriptor,
  catalogue,
  state,
  index,
  total,
  width,
  onReplace,
  onRemove,
  onMove,
  onRetry,
  onStudy,
}: {
  descriptor: TranslationDescriptor;
  catalogue: TranslationDescriptor[];
  state: ColumnLoadState;
  index: number;
  total: number;
  width: number;
  onReplace: (replacementId: string) => void;
  onRemove: () => void;
  onMove: (direction: -1 | 1) => void;
  onRetry: () => void;
  onStudy: (verseId: string, translationId: string) => void;
}) {
  const [activeVerse, setActiveVerse] = useState<number | null>(null);
  const [speakingVerse, setSpeakingVerse] = useState<number | null>(null);
  const lastTapRef = useRef<CompletedTap | null>(null);

  const startDesktopDrag = (
    event: React.DragEvent,
    payload: VerseDragPayload,
  ) => {
    event.dataTransfer.setData("application/json-verses", JSON.stringify(payload));
    event.dataTransfer.setData("application/verse-id", payload.verseId);
    event.dataTransfer.setData("text/plain", `${descriptor.abbreviation}: ${payload.translations[0].text}`);
    event.dataTransfer.effectAllowed = "copy";
    setGlassDragImage(event, `${payload.verseId} - ${descriptor.abbreviation}`);
    window.dispatchEvent(new CustomEvent("rhelo-drag-start", { detail: { payload } }));
  };

  const speakVerse = async (verse: number, text: string) => {
    setSpeakingVerse(verse);
    try {
      await invokeSpeech("speak_text", { text, lang: descriptor.languageCode });
    } finally {
      setSpeakingVerse(null);
    }
  };

  return (
    <article
      className="flex h-full shrink-0 snap-start flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
      style={{ width }}
      dir={descriptor.textDirection}
      aria-label={`${descriptor.displayName} translation column`}
      data-rhelo-compare-column={descriptor.id}
      lang={descriptor.languageCode}
    >
      <header className="shrink-0 border-b border-slate-200 bg-slate-50/90 p-3" dir="ltr">
        <div className="flex items-start gap-2">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-xs font-extrabold tracking-wide text-white">
            {descriptor.abbreviation}
          </span>
          <label className="min-w-0 flex-1">
            <span className="sr-only">Replace {descriptor.displayName}</span>
            <select
              value={descriptor.id}
              onChange={(event) => onReplace(event.target.value)}
              aria-label={`${descriptor.displayName}, ${descriptor.abbreviation}, ${accessLabel(descriptor)}, selected`}
              className="min-h-11 w-full truncate border-slate-200 bg-white px-3 py-2 text-sm font-bold text-slate-900"
            >
              {catalogue.map((candidate) => (
                <option key={candidate.id} value={candidate.id}>
                  {candidate.abbreviation} - {candidate.displayName} - {accessLabel(candidate)}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            onClick={onRemove}
            disabled={total <= 1}
            aria-label={`Remove ${descriptor.displayName} column`}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600 disabled:opacity-30"
          >
            <X size={18} />
          </button>
        </div>
        <div className="mt-2 flex items-center justify-between gap-2 text-[11px] font-bold uppercase tracking-wide text-slate-500">
          <span className="inline-flex items-center gap-1.5">
            <Check size={13} className="text-emerald-600" /> {accessLabel(descriptor)}
          </span>
          <span className="flex items-center gap-1" aria-label={`Column ${index + 1} of ${total}`}>
            <GripVertical size={14} />
            <button
              type="button"
              onClick={() => onMove(-1)}
              disabled={index === 0}
              className="flex h-11 w-11 items-center justify-center rounded-lg hover:bg-slate-200 disabled:opacity-25"
              aria-label={`Move ${descriptor.abbreviation} left`}
            >
              <ChevronLeft size={17} />
            </button>
            <button
              type="button"
              onClick={() => onMove(1)}
              disabled={index === total - 1}
              className="flex h-11 w-11 items-center justify-center rounded-lg hover:bg-slate-200 disabled:opacity-25"
              aria-label={`Move ${descriptor.abbreviation} right`}
            >
              <ChevronRight size={17} />
            </button>
          </span>
        </div>
      </header>

      <div
        className="touch-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-4"
        data-rhelo-chapter-scroll
      >
        {state.status === "loading" && (
          <div className="flex h-full min-h-48 items-center justify-center gap-3 text-sm font-semibold text-slate-500" role="status">
            <Loader2 size={21} className="animate-spin text-blue-600" /> Loading {descriptor.abbreviation}
          </div>
        )}
        {state.status === "error" && (
          <div className="flex min-h-48 flex-col items-center justify-center rounded-xl border border-amber-200 bg-amber-50 p-5 text-center" role="alert">
            <p className="text-sm font-bold text-amber-950">{errorMessage(state.error)}</p>
            {canRetry(state.error) && (
              <button
                type="button"
                onClick={onRetry}
                className="mt-4 flex min-h-11 items-center gap-2 rounded-xl bg-amber-900 px-4 text-sm font-bold text-white"
              >
                <RefreshCcw size={15} /> Retry
              </button>
            )}
          </div>
        )}
        {state.status === "ready" && (
          <>
            <div className="mb-4 flex items-center justify-between gap-3" dir="ltr">
              <h2 className="text-lg font-extrabold text-slate-900">
                {getBookName(state.passage.reference.bookId)} {state.passage.reference.chapter}
              </h2>
              <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                {sourceLabel(state.passage)}
              </span>
            </div>
            <div className="space-y-1">
              {state.passage.verses.map((verse) => {
                const payload = verseDragPayload(descriptor, state.passage, verse.verse, verse.text);
                const isActive = activeVerse === verse.verse;
                return (
                  <div
                    key={verse.verse}
                    role="group"
                    tabIndex={0}
                    draggable
                    style={{ touchAction: "pan-x pan-y" }}
                    className={`pointer-drag-source rounded-xl border p-3 transition-colors ${isActive ? "border-blue-200 bg-blue-50/60" : "border-transparent hover:bg-slate-50"}`}
                    onDragStart={(event) => startDesktopDrag(event, payload)}
                    onDragEnd={() => window.dispatchEvent(new CustomEvent("rhelo-drag-end"))}
                    onPointerDown={(event) => beginPointerDrag(event, { payload, label: `${payload.verseId} - ${descriptor.abbreviation}` })}
                    onPointerMove={movePointerDrag}
                    onPointerUp={(event) => {
                      const outcome = endPointerDrag(event);
                      if (outcome !== "tap") return;
                      const tap = { itemId: payload.verseId, time: Date.now() };
                      if (isDoubleTap(lastTapRef.current, tap)) {
                        setActiveVerse(verse.verse);
                        lastTapRef.current = null;
                      } else {
                        lastTapRef.current = tap;
                      }
                    }}
                    onPointerCancel={cancelPointerDrag}
                    onLostPointerCapture={cancelPointerDrag}
                    onDoubleClick={(event) => {
                      event.preventDefault();
                      setActiveVerse(verse.verse);
                    }}
                    data-rhelo-translation-id={descriptor.id}
                    data-rhelo-verse-id={payload.verseId}
                  >
                    <div className="flex items-start gap-3">
                      <button
                        type="button"
                        onPointerDown={(event) => event.stopPropagation()}
                        onClick={() => setActiveVerse(isActive ? null : verse.verse)}
                        className="flex h-11 w-11 shrink-0 items-start justify-center pt-1 text-xs font-extrabold text-blue-700"
                        aria-label={`Actions for ${getBookName(state.passage.reference.bookId)} ${state.passage.reference.chapter}:${verse.verse} in ${descriptor.abbreviation}`}
                        aria-expanded={isActive}
                      >
                        {verse.verse}
                      </button>
                      <p className="min-w-0 flex-1 select-none text-[1.0625rem] leading-7 text-slate-800" dir={descriptor.textDirection} lang={descriptor.languageCode}>
                        {verse.text}
                      </p>
                    </div>
                    {isActive && (
                      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-blue-100 pt-3" dir="ltr">
                        <button
                          type="button"
                          onPointerDown={(event) => event.stopPropagation()}
                          onClick={async () => {
                            await navigator.clipboard.writeText(
                              `${descriptor.displayName} - ${getBookName(state.passage.reference.bookId)} ${state.passage.reference.chapter}:${verse.verse}\n${verse.text}`,
                            );
                          }}
                          className="flex min-h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700"
                        >
                          <Clipboard size={15} /> Copy
                        </button>
                        <button
                          type="button"
                          onPointerDown={(event) => event.stopPropagation()}
                          onClick={() => void speakVerse(verse.verse, verse.text)}
                          disabled={speakingVerse !== null || !TTS_LANGUAGES.has(descriptor.languageCode.split("-")[0].toLowerCase())}
                          className="flex min-h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 disabled:opacity-40"
                        >
                          {speakingVerse === verse.verse ? <Loader2 size={15} className="animate-spin" /> : <Volume2 size={15} />}
                          Listen
                        </button>
                        <button
                          type="button"
                          onPointerDown={(event) => event.stopPropagation()}
                          onClick={() => onStudy(payload.verseId, descriptor.id)}
                          disabled={descriptor.source !== "embedded"}
                          className="flex min-h-11 items-center gap-2 rounded-xl bg-blue-600 px-3 text-xs font-bold text-white disabled:opacity-40"
                        >
                          <ArrowLeft size={15} /> Study in Read
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            <footer className="mt-6 border-t border-slate-200 pt-4 text-xs leading-5 text-slate-500">
              {state.passage.attribution && <p className="font-semibold">{state.passage.attribution}</p>}
              {state.passage.copyright && <p>{state.passage.copyright}</p>}
            </footer>
          </>
        )}
      </div>
    </article>
  );
}

export default function CompareTranslationsView({
  book,
  chapter,
  setBook,
  setChapter,
  setSelectedVerseId,
  onViewChange,
}: CompareTranslationsViewProps) {
  const { setActiveEnglishTranslation } = useEnglishTranslation();
  const [catalogue, setCatalogue] = useState<TranslationDescriptor[]>([]);
  const [preferences, setPreferences] = useState<ComparePreferences>(DEFAULT_COMPARE_PREFERENCES);
  const [columnStates, setColumnStates] = useState<Record<string, ColumnLoadState>>({});
  const [showBookPicker, setShowBookPicker] = useState(false);
  const [retryKey, setRetryKey] = useState(0);
  const [containerWidth, setContainerWidth] = useState(1024);
  const [preferencesReady, setPreferencesReady] = useState(false);
  const columnsRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let active = true;
    void listTranslationCatalogue().then((descriptors) => {
      if (!active) return;
      setCatalogue(descriptors);
      const knownIds = new Set(descriptors.map((descriptor) => descriptor.id));
      setPreferences(restoreComparePreferences(window.localStorage, knownIds));
      setPreferencesReady(true);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (preferencesReady) persistComparePreferences(window.localStorage, preferences);
  }, [preferences, preferencesReady]);

  useEffect(() => {
    const element = columnsRef.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setContainerWidth(entry.contentRect.width));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const selectedKey = preferences.selectedTranslationIds.join("|");
  useEffect(() => {
    if (!preferencesReady || !catalogue.length) return;
    const controller = new AbortController();
    const selectedIds = selectedKey ? selectedKey.split("|") : [];
    queueMicrotask(() => {
      if (!controller.signal.aborted) {
        setColumnStates(Object.fromEntries(selectedIds.map((translationId) => [translationId, { status: "loading" }])));
      }
    });
    for (const translationId of selectedIds) {
      void translationService.getPassage({
        translationId,
        reference: { bookId: book, chapter },
        signal: controller.signal,
      }).then((passage) => {
        if (!controller.signal.aborted) {
          setColumnStates((current) => ({ ...current, [translationId]: { status: "ready", passage } }));
        }
      }).catch((error: unknown) => {
        if (controller.signal.aborted || (isTranslationServiceError(error) && error.code === "cancelled")) return;
        setColumnStates((current) => ({
          ...current,
          [translationId]: {
            status: "error",
            error: error instanceof Error ? error : new Error(String(error)),
          },
        }));
      });
    }
    return () => controller.abort();
  }, [book, chapter, catalogue, preferencesReady, retryKey, selectedKey]);

  const navigateChapter = (direction: -1 | 1) => {
    const bookIndex = BIBLE_BOOKS.findIndex((candidate) => candidate.code === book);
    const currentBook = BIBLE_BOOKS[bookIndex];
    if (!currentBook) return;
    if (direction === -1 && chapter > 1) return setChapter(chapter - 1);
    if (direction === 1 && chapter < currentBook.chapters) return setChapter(chapter + 1);
    const nextBook = BIBLE_BOOKS[bookIndex + direction];
    if (!nextBook) return;
    setBook(nextBook.code);
    setChapter(direction === 1 ? 1 : nextBook.chapters);
  };

  const descriptors = preferences.selectedTranslationIds
    .map((id) => catalogue.find((descriptor) => descriptor.id === id))
    .filter((descriptor): descriptor is TranslationDescriptor => Boolean(descriptor));
  const unselected = catalogue.filter((descriptor) => !preferences.selectedTranslationIds.includes(descriptor.id));
  const layout = compareLayoutForWidth(containerWidth, descriptors.length);

  return (
    <section className="flex h-full min-w-0 flex-col overflow-hidden bg-slate-100" data-rhelo-compare-view>
      <header className="shrink-0 border-b border-slate-200 bg-white px-3 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] md:px-5">
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onViewChange("read")}
            className="flex min-h-11 items-center gap-2 rounded-xl border border-slate-200 px-3 text-sm font-bold text-slate-700 hover:bg-slate-50"
          >
            <ArrowLeft size={17} /> Read
          </button>
          <div className="mr-auto flex min-w-0 items-center gap-2">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white">
              <Columns3 size={21} />
            </span>
            <div className="min-w-0">
              <h1 className="truncate text-base font-extrabold text-slate-950 sm:text-lg">Compare Translations</h1>
              <p className="truncate text-xs font-semibold text-slate-500">Shared reference, independent columns</p>
            </div>
          </div>
          <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 p-1">
            <button
              type="button"
              onClick={() => navigateChapter(-1)}
              className="flex h-11 w-11 items-center justify-center rounded-lg text-slate-600 hover:bg-white"
              aria-label="Previous chapter"
            >
              <ChevronLeft size={19} />
            </button>
            <button
              type="button"
              onClick={() => setShowBookPicker(true)}
              className="min-h-11 min-w-36 rounded-lg bg-white px-4 text-sm font-extrabold text-slate-900 shadow-sm"
            >
              {getBookName(book)} {chapter}
            </button>
            <button
              type="button"
              onClick={() => navigateChapter(1)}
              className="flex h-11 w-11 items-center justify-center rounded-lg text-slate-600 hover:bg-white"
              aria-label="Next chapter"
            >
              <ChevronRight size={19} />
            </button>
          </div>
          <select
            value=""
            disabled={!unselected.length}
            onChange={(event) => {
              if (event.target.value) setPreferences((current) => addCompareTranslation(current, event.target.value));
            }}
            aria-label="Add translation column"
            className="min-h-11 max-w-52 border-slate-200 bg-white px-3 text-sm font-bold text-slate-700 disabled:opacity-50"
          >
            <option value="">Add translation</option>
            {unselected.map((descriptor) => (
              <option key={descriptor.id} value={descriptor.id}>{descriptor.abbreviation} - {descriptor.displayName}</option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setPreferences(resetComparePreferences(new Set(catalogue.map((descriptor) => descriptor.id))))}
            className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 hover:text-blue-700"
            aria-label="Restore default three translations"
          >
            <RotateCcw size={17} />
          </button>
        </div>
      </header>

      <div
        ref={columnsRef}
        className="touch-scroll flex min-h-0 min-w-0 flex-1 snap-x snap-mandatory gap-3 overflow-x-auto overflow-y-hidden p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:p-4 md:pb-[max(1rem,env(safe-area-inset-bottom))]"
        aria-label="Translation comparison columns"
        data-visible-columns={layout.visibleColumns}
        data-horizontal-overflow={layout.horizontalOverflow}
      >
        {!preferencesReady && (
          <div className="flex h-full w-full items-center justify-center gap-3 text-sm font-bold text-slate-500" role="status">
            <Loader2 size={22} className="animate-spin text-blue-600" /> Preparing offline translations
          </div>
        )}
        {preferencesReady && descriptors.map((descriptor, index) => (
          <TranslationColumn
            key={descriptor.id}
            descriptor={descriptor}
            catalogue={catalogue.filter((candidate) => (
              candidate.id === descriptor.id || !preferences.selectedTranslationIds.includes(candidate.id)
            ))}
            state={columnStates[descriptor.id] || { status: "loading" }}
            index={index}
            total={descriptors.length}
            width={layout.columnWidth}
            onReplace={(replacementId) => setPreferences((current) => replaceCompareTranslation(current, descriptor.id, replacementId))}
            onRemove={() => setPreferences((current) => removeCompareTranslation(current, descriptor.id))}
            onMove={(direction) => setPreferences((current) => moveCompareTranslation(current, descriptor.id, direction))}
            onRetry={() => {
              translationService.clearMemoryCache();
              setRetryKey((current) => current + 1);
            }}
            onStudy={(verseId, translationId) => {
              setActiveEnglishTranslation(translationId as EnglishTranslationCode);
              setSelectedVerseId(verseId);
              onViewChange("read");
            }}
          />
        ))}
      </div>

      <BookChapterPickerModal
        isOpen={showBookPicker}
        onClose={() => setShowBookPicker(false)}
        selectedBook={book}
        selectedChapter={chapter}
        onSelect={(nextBook, nextChapter) => {
          setBook(nextBook);
          setChapter(nextChapter);
        }}
      />
    </section>
  );
}
