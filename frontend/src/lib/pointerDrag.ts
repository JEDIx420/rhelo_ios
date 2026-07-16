import type { VerseDragPayload } from "@/lib/verseDrop";
import { UI_TIMING } from "@/lib/uiTiming";
import type { PointerEvent as ReactPointerEvent } from "react";

export const POINTER_DRAG_END_EVENT = "rhelo-pointer-drag-end";
export const POINTER_DRAG_CANCEL_EVENT = "rhelo-pointer-drag-cancel";

interface PointerDragOptions {
  payload: VerseDragPayload;
  label: string;
}

export type PointerGestureOutcome = "drag" | "tap" | "cancel" | "none";

interface ActivePointerDrag {
  pointerId: number;
  pointerType: string;
  element: HTMLElement;
  startX: number;
  startY: number;
  x: number;
  y: number;
  active: boolean;
  cancelled: boolean;
  timer: number;
  frame: number;
  payload: VerseDragPayload;
  label: string;
  preview: HTMLDivElement | null;
  highlightedTarget: HTMLElement | null;
}

let currentDrag: ActivePointerDrag | null = null;
let lifecycleListenersInstalled = false;

function dispatch(name: string, detail?: Record<string, unknown>) {
  window.dispatchEvent(new CustomEvent(name, { detail }));
}

function clearNativeSelection() {
  document.getSelection()?.removeAllRanges();
}

function preventActiveSelection(event: Event) {
  if (currentDrag?.active) {
    event.preventDefault();
  }
}

function enableDragSelectionSuppression() {
  clearNativeSelection();
  document.documentElement.classList.add("rhelo-drag-active");
  document.body.classList.add("rhelo-drag-active");
  document.addEventListener("selectstart", preventActiveSelection, true);
}

function disableDragSelectionSuppression() {
  document.removeEventListener("selectstart", preventActiveSelection, true);
  document.documentElement.classList.remove("rhelo-drag-active");
  document.body.classList.remove("rhelo-drag-active");
  clearNativeSelection();
}

function blockActiveTouchScroll(event: TouchEvent) {
  if (currentDrag?.active && currentDrag.pointerType === "touch") {
    event.preventDefault();
  }
}

function installScrollBlocker() {
  document.addEventListener("touchmove", blockActiveTouchScroll, {
    passive: false,
    capture: true,
  });
}

function removeScrollBlocker() {
  document.removeEventListener("touchmove", blockActiveTouchScroll, true);
}

function clearHighlight(drag: ActivePointerDrag) {
  drag.highlightedTarget?.classList.remove("is-pointer-drag-over");
  drag.highlightedTarget = null;
}

function updatePreview(drag: ActivePointerDrag) {
  drag.frame = 0;
  if (!drag.preview) return;
  drag.preview.style.transform = `translate3d(${Math.round(drag.x)}px, ${Math.round(drag.y)}px, 0) translate(-50%, -115%)`;

  const target = document
    .elementFromPoint(drag.x, drag.y)
    ?.closest<HTMLElement>("[data-rhelo-drop-zone='session']") ?? null;
  if (target !== drag.highlightedTarget) {
    clearHighlight(drag);
    drag.highlightedTarget = target;
    target?.classList.add("is-pointer-drag-over");
  }
}

function schedulePreviewUpdate(drag: ActivePointerDrag) {
  if (!drag.frame) {
    drag.frame = window.requestAnimationFrame(() => updatePreview(drag));
  }
}

function createPreview(drag: ActivePointerDrag) {
  const preview = document.createElement("div");
  preview.className = "rhelo-pointer-drag-preview";
  preview.textContent = drag.label;
  document.body.appendChild(preview);
  drag.preview = preview;
  schedulePreviewUpdate(drag);
}

function activateDrag(drag: ActivePointerDrag) {
  if (currentDrag !== drag || drag.cancelled) return;
  drag.active = true;
  drag.element.classList.add("is-pointer-dragging");
  if (!drag.element.hasPointerCapture(drag.pointerId)) {
    drag.element.setPointerCapture(drag.pointerId);
  }
  enableDragSelectionSuppression();
  installScrollBlocker();
  createPreview(drag);
  dispatch("rhelo-drag-start", {
    verseId: drag.payload.verseId,
    payload: drag.payload,
  });
}

function cleanupDrag(drag: ActivePointerDrag) {
  window.clearTimeout(drag.timer);
  if (drag.frame) window.cancelAnimationFrame(drag.frame);
  removeScrollBlocker();
  disableDragSelectionSuppression();
  clearHighlight(drag);
  drag.preview?.remove();
  drag.element.classList.remove("is-pointer-dragging");
  if (drag.element.hasPointerCapture(drag.pointerId)) {
    drag.element.releasePointerCapture(drag.pointerId);
  }
}

export function cancelPointerDrag() {
  const drag = currentDrag;
  if (!drag) return;
  currentDrag = null;
  cleanupDrag(drag);
  if (drag.active) {
    dispatch(POINTER_DRAG_CANCEL_EVENT);
    dispatch("rhelo-drag-end");
  }
}

export function beginPointerDrag(event: ReactPointerEvent<Element>, options: PointerDragOptions) {
  if (event.button !== 0) return;
  if (event.pointerType === "mouse") return;
  cancelPointerDrag();

  const drag: ActivePointerDrag = {
    pointerId: event.pointerId,
    pointerType: event.pointerType,
    element: event.currentTarget as HTMLElement,
    startX: event.clientX,
    startY: event.clientY,
    x: event.clientX,
    y: event.clientY,
    active: false,
    cancelled: false,
    timer: 0,
    frame: 0,
    payload: options.payload,
    label: options.label,
    preview: null,
    highlightedTarget: null,
  };
  drag.timer = window.setTimeout(
    () => activateDrag(drag),
    UI_TIMING.pointerDragLongPressMs,
  );
  currentDrag = drag;
}

export function movePointerDrag(event: ReactPointerEvent<Element>) {
  const drag = currentDrag;
  if (!drag || drag.pointerId !== event.pointerId) return false;
  drag.x = event.clientX;
  drag.y = event.clientY;

  if (!drag.active) {
    const distance = Math.hypot(drag.x - drag.startX, drag.y - drag.startY);
    if (distance > UI_TIMING.pointerDragMovementPx) {
      drag.cancelled = true;
      window.clearTimeout(drag.timer);
    }
    return false;
  }

  event.preventDefault();
  schedulePreviewUpdate(drag);
  return true;
}

export function endPointerDrag(event: ReactPointerEvent<Element>): PointerGestureOutcome {
  const drag = currentDrag;
  if (!drag || drag.pointerId !== event.pointerId) return "none";
  currentDrag = null;
  drag.x = event.clientX;
  drag.y = event.clientY;
  const wasActive = drag.active;
  const wasCancelled = drag.cancelled;
  const validTarget = Boolean(
    document
      .elementFromPoint(drag.x, drag.y)
      ?.closest("[data-rhelo-drop-zone='session']"),
  );
  cleanupDrag(drag);

  if (wasActive) {
    event.preventDefault();
    dispatch(POINTER_DRAG_END_EVENT, {
      x: drag.x,
      y: drag.y,
      payload: drag.payload,
      validTarget,
    });
    dispatch("rhelo-drag-end");
    return "drag";
  }
  return wasCancelled ? "cancel" : "tap";
}

function installLifecycleListeners() {
  if (lifecycleListenersInstalled || typeof window === "undefined") return;
  lifecycleListenersInstalled = true;
  window.addEventListener("blur", cancelPointerDrag);
  window.addEventListener("orientationchange", cancelPointerDrag);
  window.addEventListener("pagehide", cancelPointerDrag);
  document.addEventListener("pointercancel", cancelPointerDrag, true);
  document.addEventListener("lostpointercapture", cancelPointerDrag, true);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) cancelPointerDrag();
  });
}

installLifecycleListeners();
