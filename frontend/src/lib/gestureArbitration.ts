export interface CompletedTap {
  itemId: string;
  time: number;
}

export function isDoubleTap(
  previous: CompletedTap | null,
  current: CompletedTap,
  intervalMs = 320,
) {
  return Boolean(
    previous
      && previous.itemId === current.itemId
      && current.time >= previous.time
      && current.time - previous.time < intervalMs,
  );
}

export function movementCancelsTap(
  startX: number,
  startY: number,
  currentX: number,
  currentY: number,
  thresholdPx: number,
) {
  return Math.hypot(currentX - startX, currentY - startY) > thresholdPx;
}
