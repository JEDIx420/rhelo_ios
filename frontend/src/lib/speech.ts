type SpeechCommand = "speak_text" | "stop_speech";

interface SpeakArguments extends Record<string, unknown> {
  text: string;
  lang: string;
  voiceId?: string;
}

type SpeechArguments = SpeakArguments | Record<string, unknown>;

interface TauriWindow extends Window {
  __TAURI_INTERNALS__?: unknown;
}

const SUPPORTED_TTS_LANGUAGES = new Set(["en", "el", "he"]);
const normalizeLanguage = (language: string) =>
  language.toLowerCase().replace("_", "-").split("-")[0];

export async function invokeSpeech(command: SpeechCommand, args: SpeechArguments): Promise<void> {
  if ((window as TauriWindow).__TAURI_INTERNALS__ !== undefined) {
    const { invoke } = await import("@tauri-apps/api/core");
    const requestArgs = command === "speak_text"
      ? {
          ...args,
          voiceId: (args as SpeakArguments).voiceId
            || window.localStorage.getItem(`rhelo-tts-voice-${normalizeLanguage((args as SpeakArguments).lang)}`)
            || undefined,
          rate: 0.48,
          pitch: 1,
          volume: 1,
        }
      : args;
    await invoke(command, requestArgs);
    return;
  }

  if (command === "stop_speech") {
    window.speechSynthesis.cancel();
    return;
  }

  const { text, lang } = args as SpeakArguments;
  const normalizedLanguage = normalizeLanguage(lang);
  if (!SUPPORTED_TTS_LANGUAGES.has(normalizedLanguage)) {
    throw new Error("Rhelo TTS supports English, Hebrew, and Greek only.");
  }
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  const languages: Record<string, string> = {
    el: "el-GR", en: "en-US", he: "he-IL",
  };
  utterance.lang = languages[normalizedLanguage] || lang.replace("_", "-");
  window.speechSynthesis.speak(utterance);
}
