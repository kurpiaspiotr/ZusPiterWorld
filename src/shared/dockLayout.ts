export interface DockPoint {
  x: number;
  y: number;
}

export interface RectSize {
  width: number;
  height: number;
}

export interface PopoverPlacement {
  left: number;
  top: number;
  maxHeight: number;
}

export const DOCK_MARGIN_PX = 8;
export const DOCK_DRAG_THRESHOLD_PX = 5;
export const DOCK_POS_STORAGE_KEY = 'zpw_dock_pos_v1';

/**
 * Checks whether a pointer movement exceeds the drag threshold
 * so quick clicks never turn into accidental drags.
 */
export function isDragExceeded(
  start: DockPoint,
  current: DockPoint,
  thresholdPx: number = DOCK_DRAG_THRESHOLD_PX
): boolean {
  const dx = current.x - start.x;
  const dy = current.y - start.y;
  return dx * dx + dy * dy >= thresholdPx * thresholdPx;
}

/**
 * Clamps a floating dock's top-left corner so it always stays fully
 * visible inside the viewport with a safe margin.
 */
export function clampDockPosition(
  pos: DockPoint,
  dockSize: RectSize,
  viewport: RectSize,
  margin: number = DOCK_MARGIN_PX
): DockPoint {
  const safeW = Math.max(0, dockSize.width);
  const safeH = Math.max(0, dockSize.height);
  const maxX = Math.max(margin, viewport.width - safeW - margin);
  const maxY = Math.max(margin, viewport.height - safeH - margin);
  const x = Math.min(Math.max(margin, Math.round(pos.x)), Math.round(maxX));
  const y = Math.min(Math.max(margin, Math.round(pos.y)), Math.round(maxY));
  return { x, y };
}

/**
 * Returns the default bottom-center resting coordinate for the dock.
 */
export function getDefaultDockPosition(
  dockSize: RectSize,
  viewport: RectSize,
  bottomOffset: number = 10
): DockPoint {
  return clampDockPosition(
    {
      x: (viewport.width - dockSize.width) / 2,
      y: viewport.height - dockSize.height - bottomOffset,
    },
    dockSize,
    viewport
  );
}

/**
 * Computes safe screen coordinates for a popover anchored to the movable dock.
 * Opens above the dock when space allows; flips below if the dock is near the top edge.
 */
export function computePopoverPlacement(
  dockPos: DockPoint,
  dockSize: RectSize,
  popoverSize: RectSize,
  viewport: RectSize,
  gap: number = 10,
  margin: number = DOCK_MARGIN_PX
): PopoverPlacement {
  const centerX = dockPos.x + dockSize.width / 2;
  const maxLeft = Math.max(margin, viewport.width - popoverSize.width - margin);
  const left = Math.min(Math.max(margin, Math.round(centerX - popoverSize.width / 2)), Math.round(maxLeft));

  const spaceAbove = dockPos.y - gap - margin;
  const spaceBelow = viewport.height - (dockPos.y + dockSize.height + gap) - margin;

  if (spaceAbove >= Math.min(popoverSize.height, 260) || spaceAbove >= spaceBelow) {
    const usableHeight = Math.max(180, Math.min(popoverSize.height, spaceAbove));
    const top = Math.max(margin, Math.round(dockPos.y - gap - usableHeight));
    return { left, top, maxHeight: Math.round(usableHeight) };
  }

  const usableHeight = Math.max(180, Math.min(popoverSize.height, spaceBelow));
  const top = Math.min(
    Math.max(margin, Math.round(dockPos.y + dockSize.height + gap)),
    Math.max(margin, Math.round(viewport.height - usableHeight - margin))
  );
  return { left, top, maxHeight: Math.round(usableHeight) };
}

/**
 * Safely parses a saved dock position from storage JSON.
 */
export function parseStoredDockPosition(raw: string | null): DockPoint | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (
      parsed &&
      typeof parsed === 'object' &&
      'x' in parsed &&
      'y' in parsed &&
      typeof (parsed as DockPoint).x === 'number' &&
      typeof (parsed as DockPoint).y === 'number' &&
      Number.isFinite((parsed as DockPoint).x) &&
      Number.isFinite((parsed as DockPoint).y)
    ) {
      return { x: (parsed as DockPoint).x, y: (parsed as DockPoint).y };
    }
  } catch {
    return null;
  }
  return null;
}
