"use client";

import { createContext, useContext, useEffect, useState } from "react";
import Image from "next/image";
import type { UnlistenFn } from "@tauri-apps/api/event";
import { getBackendStatus, type BackendStatus } from "@/lib/api";
import { UI_TIMING } from "@/lib/uiTiming";

interface IpcGateContextValue {
  status: BackendStatus;
}

const INITIAL_STATUS: BackendStatus = {
  database: "initializing",
  whisper: "loading",
  tts: "initializing",
};

const IpcGateContext = createContext<IpcGateContextValue | null>(null);

const wait = (milliseconds: number) =>
  new Promise<void>((resolve) => window.setTimeout(resolve, milliseconds));

async function waitForTauriBridge(isCancelled: () => boolean) {
  const deadline = Date.now() + 15_000;
  while (!isCancelled() && Date.now() < deadline) {
    if ((window as Window & { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__) return;
    await wait(100);
  }
  throw new Error("The native iOS bridge did not become available.");
}

export default function IpcGateProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<BackendStatus>(INITIAL_STATUS);
  const [bridgeReady, setBridgeReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [gateVisible, setGateVisible] = useState(true);
  const [fading, setFading] = useState(false);
  const startedAt = useState(() => Date.now())[0];

  useEffect(() => {
    let cancelled = false;
    let unlisten: UnlistenFn | undefined;

    const updateStatus = (nextStatus: BackendStatus) => {
      if (!cancelled) setStatus(nextStatus);
    };

    const initialize = async () => {
      try {
        setError(null);
        await waitForTauriBridge(() => cancelled);
        if (cancelled) return;
        setBridgeReady(true);

        const { listen } = await import("@tauri-apps/api/event");
        unlisten = await listen<BackendStatus>("rhelo-backend-updated", (event) => {
          updateStatus(event.payload);
        });

        // Query after subscribing so an update cannot disappear between those operations.
        let current = await getBackendStatus();
        updateStatus(current);

        while (!cancelled && current.database === "initializing") {
          await wait(500);
          if (cancelled) return;
          current = await getBackendStatus();
          updateStatus(current);
        }
      } catch (cause) {
        if (!cancelled) {
          setError(cause instanceof Error ? cause.message : String(cause));
        }
      }
    };

    void initialize();
    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, [attempt]);

  const databaseReady = status.database === "ready";
  useEffect(() => {
    if (!databaseReady) return;
    const remaining = Math.max(0, UI_TIMING.startupMinimumMs - (Date.now() - startedAt));
    const fadeTimer = window.setTimeout(() => setFading(true), remaining);
    const hideTimer = window.setTimeout(
      () => setGateVisible(false),
      remaining + UI_TIMING.startupFadeMs,
    );
    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(hideTimer);
    };
  }, [databaseReady, startedAt]);

  if (gateVisible) {
    const databaseFailed = status.database === "failed";
    const message = error
      ? "Rhelo could not connect to its local engine."
      : databaseFailed
        ? "Rhelo could not prepare the offline library."
        : bridgeReady
          ? "Preparing your offline library..."
          : "Starting the local engine...";
    const progress = error || databaseFailed ? 100 : bridgeReady ? 58 : 18;

    return (
      <main className={`app-shell relative flex w-full items-center justify-center overflow-hidden bg-[#fbfdff] px-6 text-slate-900 transition-opacity duration-[240ms] motion-reduce:transition-none ${fading ? "opacity-0" : "opacity-100"}`}>
        <div className="absolute left-1/2 top-[44%] h-72 w-[42rem] -translate-x-1/2 rounded-full bg-blue-200/30 blur-[90px]" />
        <div className="absolute inset-x-0 bottom-0 h-[30vh] min-h-52 overflow-hidden" aria-hidden="true">
          <svg className="h-full w-full" viewBox="0 0 1440 320" preserveAspectRatio="none">
            <path d="M0 205C210 128 356 254 574 192C810 125 919 78 1112 151C1252 204 1349 195 1440 154V320H0Z" fill="#eff6ff" />
            <path d="M0 242C232 162 392 282 630 223C861 166 1008 137 1198 199C1305 234 1378 221 1440 195V320H0Z" fill="#dbeafe" fillOpacity="0.62" />
            <path d="M0 205C210 128 356 254 574 192C810 125 919 78 1112 151C1252 204 1349 195 1440 154" fill="none" stroke="#93c5fd" strokeOpacity="0.65" strokeWidth="2" />
          </svg>
        </div>

        <section
          className="relative z-10 flex w-full max-w-md flex-col items-center text-center"
          aria-live="polite"
          aria-busy={!error && !databaseFailed}
        >
          <div className="mb-7 h-24 w-24 overflow-hidden rounded-[2rem] shadow-[0_22px_60px_rgba(37,99,235,0.14)]">
            <Image
              src="/rhelo-logo.png"
              alt="Rhelo"
              width={192}
              height={192}
              priority
              className="h-full w-full object-cover object-center"
            />
          </div>
          <p className="text-[11px] font-bold uppercase tracking-[0.34em] text-blue-600">Rhelo</p>
          <h1 className="mt-3 text-3xl font-semibold tracking-[-0.03em]">Your study space is waking up</h1>
          <p className="mt-3 min-h-12 max-w-sm text-sm leading-6 text-slate-500">{message}</p>

          <div className="mt-8 h-1.5 w-full overflow-hidden rounded-full bg-blue-100">
            <div
              className={`h-full rounded-full transition-[width] duration-700 ease-out ${error || databaseFailed ? "bg-amber-400" : "bg-blue-600"}`}
              style={{ width: `${progress}%` }}
            />
          </div>
          <div className="mt-3 flex w-full justify-between text-[10px] font-bold uppercase tracking-[0.18em] text-slate-400">
            <span>{bridgeReady ? "Native bridge ready" : "Connecting securely"}</span>
            <span>{bridgeReady ? "Preparing library" : "Please wait"}</span>
          </div>

          {error && (
            <button
              type="button"
              onClick={() => {
                setStatus(INITIAL_STATUS);
                setBridgeReady(false);
                setAttempt((value) => value + 1);
              }}
              className="mt-8 min-h-11 rounded-full bg-blue-600 px-6 py-2.5 text-sm font-bold text-white shadow-lg shadow-blue-200 transition-transform active:scale-95"
            >
              Try again
            </button>
          )}
          {databaseFailed && !error && (
            <p className="mt-8 rounded-2xl border border-amber-200 bg-amber-50 px-5 py-3 text-sm leading-6 text-amber-800">
              Restart Rhelo to try preparing the local library again.
            </p>
          )}
        </section>
      </main>
    );
  }

  return <IpcGateContext.Provider value={{ status }}>{children}</IpcGateContext.Provider>;
}

export function useBackendStatus() {
  const context = useContext(IpcGateContext);
  if (!context) throw new Error("useBackendStatus must be used inside IpcGateProvider");
  return context.status;
}
