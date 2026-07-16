"use client";

import { useState, useRef, useEffect } from "react";
import { motion } from "framer-motion";
import { Search, Loader2, BookMarked, BookOpen, Volume2, X } from "lucide-react";
import {
  searchLexicon,
  searchTopics,
  type DictionaryEntry,
  type DictionarySelectionContext,
  type LexiconEntry,
  type TopicEntry,
} from "@/lib/api";
import { setGlassDragImage } from "@/lib/drag";
import { invokeSpeech } from "@/lib/speech";
import { beginPointerDrag, endPointerDrag, movePointerDrag } from "@/lib/pointerDrag";
import StudyPane from "./StudyPane";
import HeaderActions from "@/components/HeaderActions";

interface DictionaryViewProps {
  onNavigate?: (book: string, chapter: number, verse?: number) => void;
  onViewChange?: (view: string) => void;
}

type WithoutContextId<T> = T extends unknown ? Omit<T, "contextId"> : never;
type DictionarySelectionInput = WithoutContextId<DictionarySelectionContext>;

export default function DictionaryView({ onNavigate, onViewChange }: DictionaryViewProps) {
  const [query, setQuery] = useState("");
  const [lexiconResults, setLexiconResults] = useState<LexiconEntry[]>([]);
  const [dictionaryResults, setDictionaryResults] = useState<DictionaryEntry[]>([]);
  const [topicResults, setTopicResults] = useState<TopicEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [speakingKey, setSpeakingKey] = useState<string | null>(null);
  const [expandedDefinitions, setExpandedDefinitions] = useState<Set<string>>(() => new Set());
  const [selectedContext, setSelectedContext] = useState<DictionarySelectionContext | null>(null);
  const speakTimerRef = useRef<any>(null);
  const contextIdRef = useRef(0);

  const selectContext = (
    context: DictionarySelectionInput,
  ) => {
    contextIdRef.current += 1;
    setSelectedContext({ ...context, contextId: contextIdRef.current } as DictionarySelectionContext);
  };

  useEffect(() => {
    return () => {
      if (speakTimerRef.current) {
        clearTimeout(speakTimerRef.current);
      }
    };
  }, []);

  const handleSpeakText = async (text: string, langCode: string, key: string) => {
    try {
      setSpeakingKey(key);
      await invokeSpeech("stop_speech", {}).catch(() => { });
      await invokeSpeech("speak_text", { text, lang: langCode });

      const duration = Math.max(2000, text.length * 95 + 600);
      if (speakTimerRef.current) {
        clearTimeout(speakTimerRef.current);
      }
      speakTimerRef.current = setTimeout(() => {
        setSpeakingKey(null);
      }, duration);
    } catch (err: any) {
      console.error("Speak failed", err);
      setSpeakingKey(null);
      alert(err || "Speech synthesis failed.");
    }
  };

  const handleDragStart = (e: React.DragEvent, name: string, definition: string, source: string) => {
    const text = `[${source}] ${name}: ${definition}`;
    const refId = `[DICT] ${name}`;
    e.dataTransfer.setData("text/plain", text);
    e.dataTransfer.setData("application/verse-id", refId);
    e.dataTransfer.effectAllowed = "copy";

    // Set glassmorphic drag visual feedback
    setGlassDragImage(e, `${name}`);

    const dragEvent = new CustomEvent("rhelo-drag-start", { detail: { verseId: refId, verseText: text } });
    window.dispatchEvent(dragEvent);
  };

  const handleDragEnd = () => {
    const dragEvent = new CustomEvent("rhelo-drag-end");
    window.dispatchEvent(dragEvent);
  };

  const toggleDefinition = (key: string) => {
    setExpandedDefinitions((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    setLoading(true);
    setSearched(true);
    setSelectedContext(null);
    try {
      const [lexData, topicData] = await Promise.all([
        searchLexicon(query),
        searchTopics(query),
      ]);
      setLexiconResults(lexData.lexicon || []);
      setDictionaryResults(lexData.dictionary || []);
      setTopicResults(topicData.topics || []);
    } catch {
      setLexiconResults([]);
      setDictionaryResults([]);
      setTopicResults([]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex flex-col h-full overflow-hidden bg-slate-50">
      {/* Header */}
      <div className="min-h-16 px-4 py-2 sm:px-6 border-b border-slate-200 bg-white shrink-0 flex flex-wrap items-center gap-2 shadow-sm">
        <h2 className="text-xl font-bold text-slate-900 font-sans">
          Dictionary & Lexicon
        </h2>
        <HeaderActions />
      </div>

      {/* Dictionary Query Area */}
      <div className="p-8 border-b border-slate-200 shrink-0 bg-slate-50 flex justify-center">
        <form onSubmit={handleSearch} className="w-full max-w-2xl">
          <div className="relative flex items-center bg-white rounded-xl shadow-sm border border-slate-300 transition-all duration-200 focus-within:ring-2 focus-within:ring-blue-500 focus-within:border-blue-500">
            <Search
              size={22}
              className="absolute left-5 pointer-events-none text-slate-400"
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={"Search Strong's, Easton's, Smith's, Nave's (e.g., \"grace\", \"baptism\")..."}
              className="w-full pl-14 pr-32 py-4 bg-transparent border-none outline-none text-lg text-slate-900 placeholder-slate-400 rounded-xl font-sans"
            />
            <button
              type="submit"
              className="absolute right-3 px-6 py-2.5 rounded-xl text-base font-semibold text-white bg-blue-600 hover:bg-blue-700 transition-all shadow-xs cursor-pointer font-sans"
            >
              Search
            </button>
          </div>
        </form>
      </div>

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
      {/* Results Viewport */}
      <div className="relative min-h-0 min-w-0 flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
        <div className="absolute top-1/3 left-1/3 w-80 h-80 rounded-full bg-purple-500/5 blur-[120px] pointer-events-none" />

        {loading && (
          <div className="flex flex-col items-center justify-center py-20 gap-2 text-slate-555 text-sm">
            <Loader2 size={32} className="animate-spin text-purple-600" />
            <span>Scanning lexicon and dictionary databases...</span>
          </div>
        )}

        {!loading && !searched && (
          <div className="text-center py-24 text-slate-400">
            <BookMarked size={56} className="mx-auto mb-4 opacity-20" />
            <h3 className="text-lg font-bold text-slate-500 mb-1.5 font-sans">Lexical Reference Center</h3>
            <p className="text-sm max-w-sm mx-auto leading-relaxed">
              Perform multi-index searches across Strong&apos;s Greek/Hebrew Lexicon, Easton&apos;s Bible Dictionary, Smith&apos;s Bible Dictionary, and Nave&apos;s Topical Index.
            </p>
          </div>
        )}

        {!loading && searched && (
          <div className="max-w-4xl mx-auto space-y-8 z-10 relative">

            {/* Strong's Lexicon */}
            {lexiconResults.length > 0 && (
              <div>
                <h3 className="text-sm font-bold uppercase tracking-wider mb-4 flex items-center gap-2 text-purple-700 font-sans">
                  <BookOpen size={16} /> Strong&apos;s Concordance ({lexiconResults.length})
                </h3>
                <div className="space-y-4">
                  {lexiconResults.map((r, i) => (
                    <motion.div
                      key={i}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      draggable
                      onDragStart={(e) => handleDragStart(e as any, r.lemma, r.definition, `Strong's ${r.strongs_id}`)}
                      onDragEnd={handleDragEnd}
                      onPointerDown={(event) => beginPointerDrag(event as any, {
                        payload: { verseId: `[DICT] ${r.lemma}`, translations: [{ label: `Strong's ${r.strongs_id}`, text: r.definition }] },
                        label: r.lemma,
                      })}
                      onPointerMove={(event) => movePointerDrag(event as any)}
                      onPointerUp={(event) => {
                        const outcome = endPointerDrag(event as any);
                        if (outcome === "tap") selectContext({
                          kind: "strong",
                          selectedResultId: r.strongs_id,
                          strongNumber: r.strongs_id,
                          language: r.strongs_id.toUpperCase().startsWith("G") ? "el" : "he",
                          lemma: r.lemma,
                          definition: r.definition,
                          source: `Strong's ${r.strongs_id}`,
                        });
                      }}
                      className="pointer-drag-source p-6 rounded-xl border border-slate-200 bg-white shadow-sm transition-all hover:border-purple-300 cursor-grab active:cursor-grabbing"
                    >
                      <div className="flex items-center justify-between mb-3">
                        <div className="flex items-center gap-2.5">
                          <span className="text-xs font-mono font-bold px-2.5 py-0.5 rounded-full bg-purple-100 text-purple-700">
                            {r.strongs_id}
                          </span>
                          <span className="text-base font-bold text-slate-900 font-sans">{r.lemma}</span>
                        </div>
                        <button
                          onPointerDown={(event) => event.stopPropagation()}
                          onClick={(event) => {
                            event.stopPropagation();
                            const isGreek = r.strongs_id?.toUpperCase().startsWith("G");
                            const lang = isGreek ? "el" : "he";
                            handleSpeakText(r.lemma, lang, `${r.strongs_id}-${i}`);
                          }}
                          className={`p-1.5 rounded-lg border transition-all cursor-pointer flex items-center justify-center hover:scale-105 active:scale-95 ${speakingKey === `${r.strongs_id}-${i}`
                              ? "bg-purple-100 text-purple-700 border-purple-300 animate-pulse"
                              : "bg-slate-50 text-slate-500 border-slate-200 hover:bg-slate-100 hover:text-slate-800 hover:border-slate-300"
                            }`}
                          title="Pronounce original word"
                        >
                          <Volume2 size={14} className={speakingKey === `${r.strongs_id}-${i}` ? "animate-[bounce_1.5s_infinite]" : ""} />
                        </button>
                      </div>
                      <p className="text-[17px] leading-relaxed text-slate-700 bg-slate-50 p-5 rounded-xl border border-slate-200 font-prose whitespace-pre-line">
                        {r.definition}
                      </p>
                    </motion.div>
                  ))}
                </div>
              </div>
            )}

            {/* Dictionary Entries */}
            {dictionaryResults.length > 0 && (
              <div>
                <h3 className="text-sm font-bold uppercase tracking-wider mb-4 flex items-center gap-2 text-sky-700 font-sans">
                  <BookMarked size={16} /> Easton&apos;s & Smith&apos;s Dictionaries ({dictionaryResults.length})
                </h3>
                <div className="space-y-4">
                  {dictionaryResults.map((r, i) => {
                    const definitionKey = `dictionary-${i}-${r.name}`;
                    const expanded = expandedDefinitions.has(definitionKey);
                    return (
                    <motion.div
                      key={`${r.slug}-${r.source}-${i}`}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      draggable
                      onDragStart={(e) => handleDragStart(e as any, r.name, r.definition_text, r.source || "Dictionary")}
                      onDragEnd={handleDragEnd}
                      onPointerDown={(event) => beginPointerDrag(event as any, {
                        payload: { verseId: `[DICT] ${r.name}`, translations: [{ label: r.source || "Dictionary", text: r.definition_text }] },
                        label: r.name,
                      })}
                      onPointerMove={(event) => movePointerDrag(event as any)}
                      onPointerUp={(event) => {
                        const outcome = endPointerDrag(event as any);
                        if (outcome === "tap") selectContext({
                          kind: "dictionary",
                          selectedResultId: `${r.slug}:${r.source}`,
                          entryId: r.slug,
                          headword: r.name,
                          definition: r.definition_text,
                          source: r.source || "Dictionary",
                        });
                      }}
                      className="pointer-drag-source p-6 rounded-xl border border-slate-200 bg-white shadow-sm transition-all hover:border-sky-300"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="font-bold text-base text-slate-950 mb-2 font-sans">{r.name}</div>
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">{r.source}</span>
                      </div>
                      <p className={`text-[17px] leading-relaxed text-slate-700 bg-slate-50 p-5 rounded-xl border border-slate-200 font-prose whitespace-pre-line ${expanded ? "touch-scroll max-h-[55dvh] overflow-y-auto select-text" : "line-clamp-4"}`}>
                        {r.definition_text}
                      </p>
                      {r.definition_text.length > 260 && (
                        <button
                          type="button"
                          onPointerDown={(event) => event.stopPropagation()}
                          onClick={(event) => {
                            event.stopPropagation();
                            toggleDefinition(definitionKey);
                          }}
                          className="mt-3 min-h-11 text-sm font-bold text-sky-700"
                        >
                          {expanded ? "Show less" : "Show more"}
                        </button>
                      )}
                    </motion.div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Nave's Topics */}
            {topicResults.length > 0 && (
              <div>
                <h3 className="text-sm font-bold uppercase tracking-wider mb-4 flex items-center gap-2 text-blue-700 font-sans">
                  <BookOpen size={16} /> Nave&apos;s Topical Index ({topicResults.length})
                </h3>
                <div className="space-y-4">
                  {topicResults.map((r, i) => (
                    <motion.div
                      key={i}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      draggable
                      onDragStart={(e) => handleDragStart(e as any, r.subject, r.entry, "Nave's Topical Index")}
                      onDragEnd={handleDragEnd}
                      onPointerDown={(event) => beginPointerDrag(event as any, {
                        payload: { verseId: `[TOPIC] ${r.subject}`, translations: [{ label: "Nave's Topical Index", text: r.entry }] },
                        label: r.subject,
                      })}
                      onPointerMove={(event) => movePointerDrag(event as any)}
                      onPointerUp={(event) => {
                        const outcome = endPointerDrag(event as any);
                        if (outcome === "tap") selectContext({
                          kind: "topic",
                          selectedResultId: `naves:${r.subject}:${i}`,
                          topicId: r.subject,
                          headword: r.subject,
                          definition: r.entry,
                          source: "Nave's Topical Index",
                        });
                      }}
                      className="pointer-drag-source p-6 rounded-xl border border-slate-200 bg-white shadow-sm transition-all hover:border-blue-300 cursor-grab active:cursor-grabbing"
                    >
                      <div className="font-bold text-base text-blue-600 mb-2 font-sans">{r.subject}</div>
                      <p className="text-[17px] leading-relaxed text-slate-700 bg-slate-50 p-5 rounded-xl border border-slate-200 font-prose italic">
                        {r.entry}
                      </p>
                    </motion.div>
                  ))}
                </div>
              </div>
            )}

            {lexiconResults.length === 0 && dictionaryResults.length === 0 && topicResults.length === 0 && (
              <div className="text-center py-20 text-slate-500 font-sans">
                <p className="text-base">No dictionary or lexicon results found for &quot;{query}&quot;.</p>
              </div>
            )}
          </div>
        )}
      </div>
      {selectedContext && (
        <aside className="min-h-[42%] min-w-0 shrink-0 border-t border-slate-200 bg-white lg:h-full lg:w-[44%] lg:max-w-[580px] lg:border-l lg:border-t-0">
          <div className="flex h-12 items-center justify-between border-b border-slate-200 px-4">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Study Pane</span>
            <button type="button" onClick={() => setSelectedContext(null)} className="flex min-h-10 min-w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100" aria-label="Close study pane">
              <X size={17} />
            </button>
          </div>
          <div className="h-[calc(100%-3rem)] min-h-0">
            <StudyPane
              dictionaryContext={selectedContext}
              initialTab={selectedContext.kind === "strong" ? "lexicon" : "verse"}
              onVerseClick={(verseId) => {
                const [bookCode, chapterNumber, verseNumber] = verseId.split(".");
                onNavigate?.(bookCode, Number(chapterNumber), Number(verseNumber));
                onViewChange?.("read");
              }}
            />
          </div>
        </aside>
      )}
      </div>
    </div>
  );
}
