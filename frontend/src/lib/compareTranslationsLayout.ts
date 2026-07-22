export interface CompareLayoutMetrics {
  columnWidth: number;
  visibleColumns: 1 | 2 | 3;
  horizontalOverflow: boolean;
}

export function compareLayoutForWidth(containerWidth: number, selectedCount: number): CompareLayoutMetrics {
  const safeWidth = Math.max(280, containerWidth);
  const gap = 12;
  if (safeWidth >= 900) {
    const columnWidth = Math.max(280, Math.floor((safeWidth - gap * 2) / 3));
    return { columnWidth, visibleColumns: 3, horizontalOverflow: selectedCount > 3 };
  }
  if (safeWidth >= 620) {
    const columnWidth = Math.max(290, Math.floor((safeWidth - gap) / 2));
    return { columnWidth, visibleColumns: 2, horizontalOverflow: selectedCount > 2 };
  }
  const columnWidth = Math.max(272, Math.min(520, safeWidth - 24));
  return { columnWidth, visibleColumns: 1, horizontalOverflow: selectedCount > 1 };
}
