import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Brush,
  Circle,
  Droplets,
  Eraser,
  Highlighter,
  Images,
  Minus,
  PaintBucket,
  Pencil,
  Pipette,
  Redo2,
  Save,
  Sparkles,
  SprayCan,
  Square,
  Star,
  Trash2,
  Trophy,
  Undo2,
  Users,
  X,
  Check,
  Clock,
  Download,
} from 'lucide-react';
import type { HeroRole } from '../shared/mpLogic.ts';
import {
  PAINTINGS_STORAGE_KEY,
  PAINT_BACKGROUNDS,
  PAINT_CANVAS_H,
  PAINT_CANVAS_W,
  PAINT_PALETTE,
  advancePaintMatchAfterJudging,
  createPaintMatch,
  evaluateCanvasMetrics,
  getBackgroundById,
  getThemeById,
  hexToRgb,
  resolvePaintRound,
  type DrawablePaintTool,
  type PaintBackgroundOption,
  type PaintMatchState,
  type PaintPoint,
  type PaintStroke,
  type PaintTool,
  type SavedPainting,
} from '../shared/paintLogic.ts';

export interface PartnerPaintCursor {
  role: HeroRole;
  name: string;
  x: number;
  y: number;
  color: string;
  size: number;
  drawing: boolean;
  tool: string;
  ts: number;
}

interface PaintingStudioModalProps {
  open: boolean;
  online: boolean;
  partnerOnline: boolean;
  selfRole: HeroRole;
  selfName: string;
  partnerName: string | null;
  coopBgId: PaintBackgroundOption['id'];
  coopStrokes: PaintStroke[];
  remoteMatch: PaintMatchState | null;
  partnerCursor: PartnerPaintCursor | null;
  onClose: () => void;
  onSendCoopStroke: (stroke: PaintStroke) => void;
  onSendCoopCursor: (cursor: {
    x: number;
    y: number;
    color: string;
    size: number;
    drawing: boolean;
    tool: string;
  }) => void;
  onSendCoopAction: (action: 'clear' | 'undo' | 'bg', opts?: { bgId?: PaintBackgroundOption['id']; strokeId?: string }) => void;
  onSendMatchEvent: (payload: {
    event: 'start' | 'submit' | 'vote' | 'next_round' | 'end';
    totalRounds?: number;
    roundDurationSec?: number;
    imageDataUrl?: string;
    metrics?: unknown;
    stars?: number;
  }) => void;
  onReward: (coins: number, stars: number, lovePts: number, message: string) => void;
  onHangInHome?: (item: { id: string; title: string; authorName: string; imageDataUrl: string }) => void;
  onSellInArkadia?: (item: { id: string; title: string; authorName: string; imageDataUrl: string; score?: number }) => void;
}

type StudioTab = 'coop' | 'battle' | 'gallery';

const TOOL_LIST: Array<{ id: PaintTool; label: string; icon: React.ReactNode }> = [
  { id: 'brush', label: 'Pędzel', icon: <Brush className="h-4 w-4" /> },
  { id: 'watercolor', label: 'Akwarela', icon: <Droplets className="h-4 w-4" /> },
  { id: 'pencil', label: 'Ołówek', icon: <Pencil className="h-4 w-4" /> },
  { id: 'marker', label: 'Marker', icon: <Highlighter className="h-4 w-4" /> },
  { id: 'spray', label: 'Spray', icon: <SprayCan className="h-4 w-4" /> },
  { id: 'line', label: 'Linia', icon: <Minus className="h-4 w-4" /> },
  { id: 'rect', label: 'Prostokąt', icon: <Square className="h-4 w-4" /> },
  { id: 'circle', label: 'Koło', icon: <Circle className="h-4 w-4" /> },
  { id: 'fill', label: 'Wiadro', icon: <PaintBucket className="h-4 w-4" /> },
  { id: 'eyedropper', label: 'Pipeta', icon: <Pipette className="h-4 w-4" /> },
  { id: 'eraser', label: 'Gumka', icon: <Eraser className="h-4 w-4" /> },
];

function hashSeed(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h) || 1;
}

function drawPaperBackground(ctx: CanvasRenderingContext2D, bgId: PaintBackgroundOption['id']) {
  const bg = getBackgroundById(bgId);
  ctx.save();
  ctx.globalAlpha = 1;
  ctx.fillStyle = bg.hex;
  ctx.fillRect(0, 0, PAINT_CANVAS_W, PAINT_CANVAS_H);
  // Subtle canvas weave lines
  ctx.fillStyle = bg.grainHex;
  ctx.globalAlpha = 0.22;
  for (let y = 0; y < PAINT_CANVAS_H; y += 16) {
    ctx.fillRect(0, y, PAINT_CANVAS_W, 1);
  }
  for (let x = 0; x < PAINT_CANVAS_W; x += 16) {
    ctx.fillRect(x, 0, 1, PAINT_CANVAS_H);
  }
  ctx.restore();
}

function floodFillCanvas(
  ctx: CanvasRenderingContext2D,
  startX: number,
  startY: number,
  fillHex: string,
) {
  const sx = Math.max(0, Math.min(PAINT_CANVAS_W - 1, Math.round(startX)));
  const sy = Math.max(0, Math.min(PAINT_CANVAS_H - 1, Math.round(startY)));
  const imgData = ctx.getImageData(0, 0, PAINT_CANVAS_W, PAINT_CANVAS_H);
  const data = imgData.data;
  const startIdx = (sy * PAINT_CANVAS_W + sx) * 4;
  const tr = data[startIdx];
  const tg = data[startIdx + 1];
  const tb = data[startIdx + 2];
  const [fr, fg, fb] = hexToRgb(fillHex);

  if (Math.abs(tr - fr) < 6 && Math.abs(tg - fg) < 6 && Math.abs(tb - fb) < 6) return;

  const tolerance = 34;
  const visited = new Uint8Array(PAINT_CANVAS_W * PAINT_CANVAS_H);
  const stack = new Int32Array(PAINT_CANVAS_W * PAINT_CANVAS_H);
  let sp = 0;
  stack[sp++] = sy * PAINT_CANVAS_W + sx;
  visited[sy * PAINT_CANVAS_W + sx] = 1;

  const matches = (pixelPos: number) => {
    const i = pixelPos * 4;
    return (
      Math.abs(data[i] - tr) <= tolerance &&
      Math.abs(data[i + 1] - tg) <= tolerance &&
      Math.abs(data[i + 2] - tb) <= tolerance
    );
  };

  while (sp > 0) {
    const pos = stack[--sp];
    const x = pos % PAINT_CANVAS_W;
    const y = (pos - x) / PAINT_CANVAS_W;
    const i = pos * 4;
    data[i] = fr;
    data[i + 1] = fg;
    data[i + 2] = fb;
    data[i + 3] = 255;

    if (x > 0) {
      const n = pos - 1;
      if (!visited[n] && matches(n)) {
        visited[n] = 1;
        stack[sp++] = n;
      }
    }
    if (x < PAINT_CANVAS_W - 1) {
      const n = pos + 1;
      if (!visited[n] && matches(n)) {
        visited[n] = 1;
        stack[sp++] = n;
      }
    }
    if (y > 0) {
      const n = pos - PAINT_CANVAS_W;
      if (!visited[n] && matches(n)) {
        visited[n] = 1;
        stack[sp++] = n;
      }
    }
    if (y < PAINT_CANVAS_H - 1) {
      const n = pos + PAINT_CANVAS_W;
      if (!visited[n] && matches(n)) {
        visited[n] = 1;
        stack[sp++] = n;
      }
    }
  }
  ctx.putImageData(imgData, 0, 0);
}

function renderStrokeToCtx(
  ctx: CanvasRenderingContext2D,
  stroke: PaintStroke,
  bgHex: string,
) {
  const pts = stroke.points;
  if (!pts || pts.length === 0) return;

  if (stroke.tool === 'fill') {
    floodFillCanvas(ctx, pts[0].x, pts[0].y, stroke.color);
    return;
  }

  ctx.save();
  const color = stroke.tool === 'eraser' ? bgHex : stroke.color;
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineJoin = 'round';
  ctx.lineCap = stroke.tool === 'marker' ? 'square' : 'round';

  if (stroke.tool === 'watercolor') {
    ctx.globalAlpha = Math.max(0.08, stroke.opacity * 0.34);
    ctx.lineWidth = stroke.size * 1.45;
    ctx.shadowColor = color;
    ctx.shadowBlur = Math.max(4, stroke.size * 0.65);
  } else if (stroke.tool === 'pencil') {
    ctx.globalAlpha = Math.max(0.25, stroke.opacity * 0.85);
    ctx.lineWidth = Math.max(1.2, stroke.size * 0.38);
  } else if (stroke.tool === 'marker') {
    ctx.globalAlpha = Math.max(0.2, stroke.opacity * 0.68);
    ctx.lineWidth = stroke.size * 1.2;
  } else if (stroke.tool === 'eraser') {
    ctx.globalAlpha = 1;
    ctx.lineWidth = stroke.size * 1.35;
  } else {
    ctx.globalAlpha = stroke.opacity;
    ctx.lineWidth = stroke.size;
  }

  if (stroke.tool === 'spray') {
    let seed = hashSeed(stroke.id);
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    const radius = Math.max(6, stroke.size * 1.4);
    const dotsPerPt = Math.max(8, Math.min(26, Math.round(stroke.size * 0.9)));
    ctx.globalAlpha = Math.max(0.15, stroke.opacity * 0.65);
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      for (let d = 0; d < dotsPerPt; d++) {
        const ang = rand() * Math.PI * 2;
        const r = Math.sqrt(rand()) * radius;
        const dotSize = 0.8 + rand() * 1.8;
        ctx.fillRect(p.x + Math.cos(ang) * r, p.y + Math.sin(ang) * r, dotSize, dotSize);
      }
    }
    ctx.restore();
    return;
  }

  if (stroke.tool === 'line' || stroke.tool === 'rect' || stroke.tool === 'circle') {
    const a = pts[0];
    const b = pts[pts.length - 1];
    ctx.beginPath();
    if (stroke.tool === 'line') {
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
    } else if (stroke.tool === 'rect') {
      ctx.rect(a.x, a.y, b.x - a.x, b.y - a.y);
    } else {
      const rx = Math.abs(b.x - a.x) / 2;
      const ry = Math.abs(b.y - a.y) / 2;
      const cx = (a.x + b.x) / 2;
      const cy = (a.y + b.y) / 2;
      ctx.ellipse(cx, cy, Math.max(1, rx), Math.max(1, ry), 0, 0, Math.PI * 2);
    }
    ctx.stroke();
    ctx.restore();
    return;
  }

  // Smooth quadratic midpoint Bezier curve for brush / watercolor / pencil / marker / eraser
  ctx.beginPath();
  if (pts.length === 1) {
    ctx.arc(pts[0].x, pts[0].y, Math.max(1, ctx.lineWidth / 2), 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length - 1; i++) {
      const midX = (pts[i].x + pts[i + 1].x) / 2;
      const midY = (pts[i].y + pts[i + 1].y) / 2;
      ctx.quadraticCurveTo(pts[i].x, pts[i].y, midX, midY);
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(last.x, last.y);
    ctx.stroke();
  }
  ctx.restore();
}

function loadSavedPaintings(): SavedPainting[] {
  try {
    const raw = localStorage.getItem(PAINTINGS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 12) : [];
  } catch {
    return [];
  }
}

function savePaintingsList(items: SavedPainting[]) {
  try {
    localStorage.setItem(PAINTINGS_STORAGE_KEY, JSON.stringify(items.slice(0, 12)));
  } catch {
    // storage quota guard
  }
}

export const PaintingStudioModal: React.FC<PaintingStudioModalProps> = ({
  open,
  online,
  partnerOnline,
  selfRole,
  selfName,
  partnerName,
  coopBgId,
  coopStrokes,
  remoteMatch,
  partnerCursor,
  onClose,
  onSendCoopStroke,
  onSendCoopCursor,
  onSendCoopAction,
  onSendMatchEvent,
  onReward,
  onHangInHome,
  onSellInArkadia,
}) => {
  const [tab, setTab] = useState<StudioTab>('coop');
  const [tool, setTool] = useState<PaintTool>('brush');
  const [prevBrushTool, setPrevBrushTool] = useState<PaintTool>('brush');
  const [color, setColor] = useState<string>('#E11D48');
  const [size, setSize] = useState<number>(10);
  const [opacity, setOpacity] = useState<number>(1);

  // Local Co-op fallback (when playing offline/solo)
  const [localCoopBgId, setLocalCoopBgId] = useState<PaintBackgroundOption['id']>('canvas_white');
  const [localCoopStrokes, setLocalCoopStrokes] = useState<PaintStroke[]>([]);
  const [coopRedoStack, setCoopRedoStack] = useState<PaintStroke[]>([]);

  // Battle state (local solo fallback OR synced online remoteMatch)
  const [soloMatch, setSoloMatch] = useState<PaintMatchState | null>(null);
  const [battleRoundsPick, setBattleRoundsPick] = useState<number>(3);
  const [battleSecPick, setBattleSecPick] = useState<number>(60);
  const [battleBgId, setBattleBgId] = useState<PaintBackgroundOption['id']>('canvas_white');
  const [battleStrokes, setBattleStrokes] = useState<PaintStroke[]>([]);
  const [battleRedoStack, setBattleRedoStack] = useState<PaintStroke[]>([]);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  // Gallery state
  const [gallery, setGallery] = useState<SavedPainting[]>(() => loadSavedPaintings());
  const [previewPainting, setPreviewPainting] = useState<SavedPainting | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Drawing pointer refs
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef<boolean>(false);
  const activeStrokeRef = useRef<PaintStroke | null>(null);
  const lastCursorSentRef = useRef<number>(0);
  const lastMatchRoundKeyRef = useRef<string>('');
  const autoSubmittedRoundRef = useRef<string>('');
  const rewardedMatchIdRef = useRef<string>('');

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 2600);
  }, []);

  const activeMatch = online ? remoteMatch : soloMatch;
  const activeBgId: PaintBackgroundOption['id'] =
    tab === 'battle' ? battleBgId : online ? coopBgId : localCoopBgId;
  const activeStrokes: PaintStroke[] =
    tab === 'battle' ? battleStrokes : online ? coopStrokes : localCoopStrokes;

  // Auto-switch to Battle tab when partner starts a synchronized Painting Battle
  useEffect(() => {
    if (open && online && remoteMatch && remoteMatch.phase === 'drawing') {
      setTab('battle');
    }
  }, [open, online, remoteMatch?.id, remoteMatch?.phase]);

  // Escape key closes modal (or preview first)
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        if (previewPainting) setPreviewPainting(null);
        else onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose, previewPainting]);

  // Timer tick during active battle drawing phase
  useEffect(() => {
    if (!open || !activeMatch || activeMatch.phase !== 'drawing') return;
    setNowMs(Date.now());
    const id = setInterval(() => setNowMs(Date.now()), 250);
    return () => clearInterval(id);
  }, [open, activeMatch?.id, activeMatch?.phase, activeMatch?.round]);

  // Clear battle canvas when a new round begins
  useEffect(() => {
    if (!activeMatch) {
      lastMatchRoundKeyRef.current = '';
      return;
    }
    const roundKey = `${activeMatch.id}:${activeMatch.round}:${activeMatch.phase}`;
    if (activeMatch.phase === 'drawing' && lastMatchRoundKeyRef.current !== roundKey) {
      lastMatchRoundKeyRef.current = roundKey;
      setBattleStrokes([]);
      setBattleRedoStack([]);
      setBattleBgId('canvas_white');
      activeStrokeRef.current = null;
    }
  }, [activeMatch?.id, activeMatch?.round, activeMatch?.phase]);

  // Award match completion coins & Couple Love once per finished match
  useEffect(() => {
    if (!activeMatch || activeMatch.phase !== 'match_end') return;
    if (rewardedMatchIdRef.current === activeMatch.id) return;
    rewardedMatchIdRef.current = activeMatch.id;
    const selfWon = activeMatch.winner === selfRole;
    const isDraw = activeMatch.winner === 'draw';
    const coins = selfWon ? 75 : isDraw ? 50 : 35;
    const stars = selfWon ? 5 : 3;
    const lovePts = 18;
    onReward(
      coins,
      stars,
      lovePts,
      selfWon
        ? `🏆 Wygrywasz Pojedynek Malarski! +${coins}🪙 +${lovePts}♥`
        : `🎨 Ukończono Pojedynek Malarski! +${coins}🪙 +${lovePts}♥`,
    );
  }, [activeMatch, selfRole, onReward]);

  // Redraw full canvas whenever strokes or background change
  const redrawCanvas = useCallback(
    (extraStroke?: PaintStroke | null) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;
      const bgHex = getBackgroundById(activeBgId).hex;
      drawPaperBackground(ctx, activeBgId);
      for (const st of activeStrokes) {
        renderStrokeToCtx(ctx, st, bgHex);
      }
      if (extraStroke) {
        renderStrokeToCtx(ctx, extraStroke, bgHex);
      }
    },
    [activeBgId, activeStrokes],
  );

  useEffect(() => {
    if (!open || tab === 'gallery') return;
    if (tab === 'battle' && (!activeMatch || activeMatch.phase !== 'drawing')) return;
    redrawCanvas(activeStrokeRef.current);
  }, [open, tab, activeMatch?.phase, redrawCanvas]);

  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>): PaintPoint => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const scaleX = PAINT_CANVAS_W / rect.width;
    const scaleY = PAINT_CANVAS_H / rect.height;
    return {
      x: Math.max(0, Math.min(PAINT_CANVAS_W, (e.clientX - rect.left) * scaleX)),
      y: Math.max(0, Math.min(PAINT_CANVAS_H, (e.clientY - rect.top) * scaleY)),
    };
  };

  const canDrawOnCanvas =
    tab === 'coop' ||
    (tab === 'battle' &&
      activeMatch?.phase === 'drawing' &&
      activeMatch.submissions[selfRole] === null);

  const commitStroke = useCallback(
    (stroke: PaintStroke) => {
      if (tab === 'battle') {
        setBattleStrokes((prev) => [...prev, stroke]);
        setBattleRedoStack([]);
      } else if (online) {
        onSendCoopStroke(stroke);
        setCoopRedoStack([]);
      } else {
        setLocalCoopStrokes((prev) => [...prev, stroke]);
        setCoopRedoStack([]);
      }
    },
    [tab, online, onSendCoopStroke],
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!canDrawOnCanvas) return;
    e.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;
    const pt = getCanvasPoint(e);

    if (tool === 'eyedropper') {
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (ctx) {
        const px = ctx.getImageData(Math.round(pt.x), Math.round(pt.y), 1, 1).data;
        const hex =
          '#' +
          [px[0], px[1], px[2]]
            .map((v) => v.toString(16).padStart(2, '0'))
            .join('')
            .toUpperCase();
        setColor(hex);
        setTool(prevBrushTool === 'eyedropper' ? 'brush' : prevBrushTool);
        showToast(`Pobrano kolor ${hex}`);
      }
      return;
    }

    if (tool === 'fill') {
      const fillStroke: PaintStroke = {
        id: `fl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        author: selfRole,
        tool: 'fill',
        color,
        size,
        opacity: 1,
        points: [pt],
        createdAt: Date.now(),
      };
      commitStroke(fillStroke);
      return;
    }

    canvas.setPointerCapture(e.pointerId);
    drawingRef.current = true;
    const stroke: PaintStroke = {
      id: `st_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      author: selfRole,
      tool: tool as DrawablePaintTool,
      color,
      size,
      opacity,
      points: [pt],
      createdAt: Date.now(),
    };
    activeStrokeRef.current = stroke;
    redrawCanvas(stroke);

    if (tab === 'coop' && online) {
      onSendCoopCursor({ x: pt.x, y: pt.y, color, size, drawing: true, tool });
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = getCanvasPoint(e);
    if (tab === 'coop' && online) {
      const now = Date.now();
      if (now - lastCursorSentRef.current >= 42) {
        lastCursorSentRef.current = now;
        onSendCoopCursor({ x: pt.x, y: pt.y, color, size, drawing: drawingRef.current, tool });
      }
    }

    if (!drawingRef.current || !activeStrokeRef.current) return;
    const st = activeStrokeRef.current;
    if (st.tool === 'line' || st.tool === 'rect' || st.tool === 'circle') {
      st.points = [st.points[0], pt];
    } else {
      const last = st.points[st.points.length - 1];
      const dx = pt.x - last.x;
      const dy = pt.y - last.y;
      if (dx * dx + dy * dy < 3.5) return;
      st.points = [...st.points, pt];
    }
    redrawCanvas(st);
  };

  const finishStroke = () => {
    if (!drawingRef.current || !activeStrokeRef.current) return;
    const finished = activeStrokeRef.current;
    drawingRef.current = false;
    activeStrokeRef.current = null;
    commitStroke(finished);
  };

  const handleUndo = () => {
    if (tab === 'battle') {
      setBattleStrokes((prev) => {
        if (prev.length === 0) return prev;
        const removed = prev[prev.length - 1];
        setBattleRedoStack((r) => [...r, removed]);
        return prev.slice(0, -1);
      });
    } else if (online) {
      const myLast = [...coopStrokes].reverse().find((s) => s.author === selfRole);
      if (myLast) {
        setCoopRedoStack((r) => [...r, myLast]);
        onSendCoopAction('undo', { strokeId: myLast.id });
      }
    } else {
      setLocalCoopStrokes((prev) => {
        if (prev.length === 0) return prev;
        const removed = prev[prev.length - 1];
        setCoopRedoStack((r) => [...r, removed]);
        return prev.slice(0, -1);
      });
    }
  };

  const handleRedo = () => {
    if (tab === 'battle') {
      setBattleRedoStack((prev) => {
        if (prev.length === 0) return prev;
        const restore = prev[prev.length - 1];
        setBattleStrokes((s) => [...s, restore]);
        return prev.slice(0, -1);
      });
    } else {
      setCoopRedoStack((prev) => {
        if (prev.length === 0) return prev;
        const restore = prev[prev.length - 1];
        if (online) onSendCoopStroke(restore);
        else setLocalCoopStrokes((s) => [...s, restore]);
        return prev.slice(0, -1);
      });
    }
  };

  const handleClearCanvas = () => {
    if (tab === 'battle') {
      setBattleStrokes([]);
      setBattleRedoStack([]);
    } else if (online) {
      onSendCoopAction('clear');
    } else {
      setLocalCoopStrokes([]);
      setCoopRedoStack([]);
    }
  };

  const handleChangeBg = (bgId: PaintBackgroundOption['id']) => {
    if (tab === 'battle') {
      setBattleBgId(bgId);
    } else if (online) {
      onSendCoopAction('bg', { bgId });
    } else {
      setLocalCoopBgId(bgId);
    }
  };

  const captureCanvasDataUrl = useCallback((): string => {
    const src = canvasRef.current;
    if (!src) return '';
    // Export crisp 640x412 JPEG (~30-50KB) for fast WS sync & Firestore/localStorage savings
    const off = document.createElement('canvas');
    off.width = 640;
    off.height = Math.round((640 * PAINT_CANVAS_H) / PAINT_CANVAS_W);
    const octx = off.getContext('2d');
    if (!octx) return '';
    octx.drawImage(src, 0, 0, off.width, off.height);
    return off.toDataURL('image/jpeg', 0.82);
  }, []);

  const handleSaveToGallery = (customDataUrl?: string, customTitle?: string, customScore?: number) => {
    const img = customDataUrl || captureCanvasDataUrl();
    if (!img) return;
    const isBattle = tab === 'battle' && activeMatch;
    const themeTitle = isBattle ? getThemeById(activeMatch.currentThemeId).title : undefined;
    const entry: SavedPainting = {
      id: `art_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title: customTitle || themeTitle || `Obraz #${gallery.length + 1}`,
      mode: isBattle ? 'battle' : 'coop',
      authorLabel:
        !isBattle && partnerOnline && partnerName
          ? `${selfName} & ${partnerName}`
          : selfName,
      themeTitle,
      score: customScore,
      imageDataUrl: img,
      createdAt: Date.now(),
    };
    const next = [entry, ...gallery].slice(0, 12);
    setGallery(next);
    savePaintingsList(next);
    onReward(20, 2, 8, `🖼️ Zapisano obraz „${entry.title}” w Galerii Domu! +20🪙 +8♥`);
    showToast(`Zapisano „${entry.title}” w Galerii Domu!`);
  };

  const handleDeletePainting = (id: string) => {
    const next = gallery.filter((g) => g.id !== id);
    setGallery(next);
    savePaintingsList(next);
    if (previewPainting?.id === id) setPreviewPainting(null);
  };

  // Battle Actions
  const handleStartBattle = () => {
    if (online) {
      onSendMatchEvent({
        event: 'start',
        totalRounds: battleRoundsPick,
        roundDurationSec: battleSecPick,
      });
    } else {
      setSoloMatch(
        createPaintMatch({
          totalRounds: battleRoundsPick,
          roundDurationSec: battleSecPick,
          nowMs: Date.now(),
        }),
      );
    }
  };

  const handleSubmitBattleArtwork = useCallback(() => {
    if (!activeMatch || activeMatch.phase !== 'drawing') return;
    if (activeMatch.submissions[selfRole] !== null) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;

    const theme = getThemeById(activeMatch.currentThemeId);
    const bgHex = getBackgroundById(battleBgId).hex;
    const imgData = ctx.getImageData(0, 0, PAINT_CANVAS_W, PAINT_CANVAS_H);
    const metrics = evaluateCanvasMetrics({
      pixels: imgData.data,
      width: PAINT_CANVAS_W,
      height: PAINT_CANVAS_H,
      bgHex,
      themePalette: theme.palette,
      strokeCount: battleStrokes.length,
    });
    const imageDataUrl = captureCanvasDataUrl();

    if (online) {
      onSendMatchEvent({ event: 'submit', imageDataUrl, metrics });
    } else {
      setSoloMatch((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          phase: 'judging',
          submissions: {
            ...prev.submissions,
            [selfRole]: {
              role: selfRole,
              imageDataUrl,
              metrics,
              submittedAt: Date.now(),
            },
          },
        };
      });
    }
  }, [activeMatch, selfRole, battleBgId, battleStrokes.length, captureCanvasDataUrl, online, onSendMatchEvent]);

  // Auto-submit when timer expires during drawing phase
  useEffect(() => {
    if (!open || tab !== 'battle' || !activeMatch || activeMatch.phase !== 'drawing') return;
    const key = `${activeMatch.id}:${activeMatch.round}`;
    if (nowMs >= activeMatch.roundEndsAt && autoSubmittedRoundRef.current !== key) {
      autoSubmittedRoundRef.current = key;
      handleSubmitBattleArtwork();
    }
  }, [open, tab, activeMatch, nowMs, handleSubmitBattleArtwork]);

  const handleVotePartner = (stars: number) => {
    if (!activeMatch || activeMatch.phase !== 'judging') return;
    if (online) {
      onSendMatchEvent({ event: 'vote', stars });
    } else {
      setSoloMatch((prev) => (prev ? advancePaintMatchAfterJudging(prev, Date.now()) : prev));
    }
  };

  const handleAdvanceRound = () => {
    if (!activeMatch || activeMatch.phase !== 'judging') return;
    if (online) {
      onSendMatchEvent({ event: 'next_round' });
    } else {
      setSoloMatch((prev) => (prev ? advancePaintMatchAfterJudging(prev, Date.now()) : prev));
    }
  };

  const handleEndBattle = () => {
    if (online) {
      onSendMatchEvent({ event: 'end' });
    } else {
      setSoloMatch(null);
    }
  };

  const currentTheme = useMemo(
    () => (activeMatch ? getThemeById(activeMatch.currentThemeId) : null),
    [activeMatch],
  );

  const timeRemainingSec = activeMatch && activeMatch.phase === 'drawing'
    ? Math.max(0, Math.ceil((activeMatch.roundEndsAt - nowMs) / 1000))
    : 0;

  const partnerRole: HeroRole = selfRole === 'girl' ? 'boy' : 'girl';
  const partnerLabel = partnerName || (partnerRole === 'girl' ? 'Zus' : 'Piter');
  const cursorVisible =
    tab === 'coop' &&
    online &&
    partnerOnline &&
    partnerCursor &&
    Date.now() - partnerCursor.ts < 5000;

  if (!open) return null;

  const showDrawingWorkspace =
    tab === 'coop' || (tab === 'battle' && activeMatch?.phase === 'drawing');

  const roundPreview = activeMatch && activeMatch.phase === 'judging' ? resolvePaintRound(activeMatch) : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#07060b]/88 p-2 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="painting-studio-title"
      data-painting-studio="true"
    >
      <div className="zpw-panel zpw-pop-in relative flex h-[94dvh] w-full max-w-[1180px] flex-col overflow-hidden rounded-3xl border border-[#e8c987]/30 bg-[#12101a]/96 text-[#faf6ef] shadow-2xl">
        {/* Top Studio Bar */}
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-black/25 px-4 py-2.5">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-2xl border border-[#e8c987]/35 bg-gradient-to-br from-[#e8c987]/25 to-[#ec4899]/20 text-[#f6e1ad]">
              <Brush className="h-4 w-4" />
            </div>
            <div>
              <h2
                id="painting-studio-title"
                className="text-base font-bold tracking-wide text-white"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                Pracownia Malarska w Domu
              </h2>
              <div className="text-[11px] text-[#faf6ef]/60">
                {online && partnerOnline
                  ? `Na żywo 2P: ${selfName} i ${partnerLabel} zsynchronizowani`
                  : online
                    ? `Pokój online · czekasz na ${partnerLabel}`
                    : 'Tryb Solo · Zaproś partnera aby malować razem'}
              </div>
            </div>
          </div>

          {/* Mode Tabs */}
          <div className="flex items-center gap-1 rounded-2xl border border-white/10 bg-black/35 p-1">
            <button
              type="button"
              data-paint-tab="coop"
              onClick={() => setTab('coop')}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                tab === 'coop'
                  ? 'bg-[#e8c987] text-[#1a130b]'
                  : 'text-[#faf6ef]/72 hover:bg-white/8 hover:text-white'
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              <span>Wspólne Płótno</span>
            </button>
            <button
              type="button"
              data-paint-tab="battle"
              onClick={() => setTab('battle')}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                tab === 'battle'
                  ? 'bg-[#e8c987] text-[#1a130b]'
                  : 'text-[#faf6ef]/72 hover:bg-white/8 hover:text-white'
              }`}
            >
              <Trophy className="h-3.5 w-3.5" />
              <span>Pojedynek Tematyczny</span>
            </button>
            <button
              type="button"
              data-paint-tab="gallery"
              onClick={() => setTab('gallery')}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                tab === 'gallery'
                  ? 'bg-[#e8c987] text-[#1a130b]'
                  : 'text-[#faf6ef]/72 hover:bg-white/8 hover:text-white'
              }`}
            >
              <Images className="h-3.5 w-3.5" />
              <span>Galeria ({gallery.length})</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Zamknij Pracownię Malarską"
            className="rounded-full border border-white/12 bg-white/[0.05] p-2 text-[#faf6ef]/75 hover:bg-white/12 hover:text-white transition cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        {toast && (
          <div className="pointer-events-none absolute left-1/2 top-16 z-30 -translate-x-1/2 rounded-full border border-[#e8c987]/45 bg-[#191423]/95 px-4 py-1.5 text-xs font-semibold text-[#f6e1ad] shadow-lg">
            {toast}
          </div>
        )}

        {/* Battle Prompt Banner when drawing */}
        {tab === 'battle' && activeMatch?.phase === 'drawing' && currentTheme && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e8c987]/25 bg-gradient-to-r from-[#e8c987]/12 via-[#ec4899]/10 to-[#38bdf8]/12 px-4 py-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="rounded-lg bg-[#e8c987] px-2 py-0.5 text-[11px] font-extrabold text-[#1a130b]">
                RUNDA {activeMatch.round}/{activeMatch.totalRounds}
              </span>
              <div>
                <div className="text-sm font-bold text-white" data-battle-theme="true">
                  Temat: „{currentTheme.title}”
                </div>
                <div className="text-[11px] text-[#faf6ef]/68">{currentTheme.hint}</div>
              </div>
              <div className="hidden items-center gap-1 sm:flex" title="Paleta inspiracji do tematu">
                {currentTheme.palette.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => setColor(hex)}
                    style={{ backgroundColor: hex }}
                    aria-label={`Użyj koloru tematu ${hex}`}
                    className="h-4 w-4 rounded-full border border-white/40 transition hover:scale-125 cursor-pointer"
                  />
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <div
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1 font-mono text-sm font-bold tabular-nums ${
                  timeRemainingSec <= 10
                    ? 'border-rose-400/60 bg-rose-500/20 text-rose-200'
                    : 'border-white/15 bg-black/35 text-[#f6e1ad]'
                }`}
              >
                <Clock className="h-3.5 w-3.5" />
                <span>
                  {String(Math.floor(timeRemainingSec / 60)).padStart(2, '0')}:
                  {String(timeRemainingSec % 60).padStart(2, '0')}
                </span>
              </div>

              {activeMatch.submissions[selfRole] ? (
                <div className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/40 bg-emerald-500/18 px-3 py-1.5 text-xs font-bold text-emerald-200">
                  <Check className="h-3.5 w-3.5" />
                  <span>Wysłano! Czekam na {partnerLabel}…</span>
                </div>
              ) : (
                <button
                  type="button"
                  data-battle-submit="true"
                  onClick={handleSubmitBattleArtwork}
                  className="zpw-btn-primary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-bold cursor-pointer"
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>Gotowe — Oddaj obraz</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* MAIN CONTENT AREA */}
        <div className="flex min-h-0 flex-1 overflow-hidden">
          {showDrawingWorkspace && (
            <>
              {/* Left Compact Artist Tool Rail */}
              <aside className="flex w-[72px] shrink-0 flex-col items-center gap-1.5 overflow-y-auto border-r border-white/10 bg-black/25 py-3 px-1.5 sm:w-[82px]">
                {TOOL_LIST.map((t) => {
                  const active = tool === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      data-paint-tool={t.id}
                      title={t.label}
                      onClick={() => {
                        if (t.id !== 'eyedropper') setPrevBrushTool(t.id);
                        setTool(t.id);
                      }}
                      className={`flex w-full flex-col items-center gap-0.5 rounded-xl px-1 py-1.5 text-[10px] font-medium transition cursor-pointer ${
                        active
                          ? 'border border-[#e8c987]/60 bg-[#e8c987]/20 text-[#f6e1ad]'
                          : 'border border-transparent text-[#faf6ef]/68 hover:bg-white/8 hover:text-white'
                      }`}
                    >
                      {t.icon}
                      <span className="truncate">{t.label}</span>
                    </button>
                  );
                })}
              </aside>

              {/* Center Canvas Stage */}
              <main className="relative flex min-w-0 flex-1 flex-col items-center justify-center bg-[#0b0912] p-2 sm:p-4">
                <div
                  className="relative w-full max-w-[900px] overflow-hidden rounded-2xl border border-[#e8c987]/28 shadow-[0_24px_60px_rgba(0,0,0,0.65)]"
                  style={{ aspectRatio: `${PAINT_CANVAS_W} / ${PAINT_CANVAS_H}` }}
                >
                  <canvas
                    ref={canvasRef}
                    width={PAINT_CANVAS_W}
                    height={PAINT_CANVAS_H}
                    data-paint-canvas="true"
                    onPointerDown={handlePointerDown}
                    onPointerMove={handlePointerMove}
                    onPointerUp={finishStroke}
                    onPointerCancel={finishStroke}
                    onPointerLeave={finishStroke}
                    className={`h-full w-full touch-none select-none ${
                      canDrawOnCanvas ? 'cursor-crosshair' : 'cursor-not-allowed opacity-90'
                    }`}
                  />

                  {/* Partner Live Cursor in Co-op Mode */}
                  {cursorVisible && partnerCursor && (
                    <div
                      className="pointer-events-none absolute z-20 -translate-x-1/2 -translate-y-1/2 transition-transform duration-75"
                      style={{
                        left: `${(partnerCursor.x / PAINT_CANVAS_W) * 100}%`,
                        top: `${(partnerCursor.y / PAINT_CANVAS_H) * 100}%`,
                      }}
                    >
                      <div
                        className="rounded-full border-2 border-white shadow-md"
                        style={{
                          width: Math.max(10, Math.min(34, partnerCursor.size)),
                          height: Math.max(10, Math.min(34, partnerCursor.size)),
                          backgroundColor: partnerCursor.drawing ? partnerCursor.color : 'transparent',
                          opacity: 0.85,
                        }}
                      />
                      <div className="mt-1 whitespace-nowrap rounded-md bg-black/80 px-1.5 py-0.5 text-[10px] font-bold text-[#f6e1ad]">
                        {partnerCursor.name}
                      </div>
                    </div>
                  )}
                </div>

                {/* Bottom Quick Controls Strip */}
                <div className="mt-2.5 flex w-full max-w-[900px] flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/10 bg-black/35 px-3 py-2">
                  {/* Brush Size & Opacity */}
                  <div className="flex flex-wrap items-center gap-3">
                    <label className="flex items-center gap-2 text-[11px] text-[#faf6ef]/75">
                      <span>Rozmiar</span>
                      <input
                        type="range"
                        min={2}
                        max={48}
                        value={size}
                        onChange={(e) => setSize(Number(e.target.value))}
                        className="w-20 accent-[#e8c987]"
                      />
                      <span className="w-6 text-right font-mono text-[11px] text-white">{size}</span>
                    </label>

                    <label className="flex items-center gap-2 text-[11px] text-[#faf6ef]/75">
                      <span>Krycie</span>
                      <input
                        type="range"
                        min={15}
                        max={100}
                        value={Math.round(opacity * 100)}
                        onChange={(e) => setOpacity(Number(e.target.value) / 100)}
                        className="w-20 accent-[#e8c987]"
                      />
                      <span className="w-8 text-right font-mono text-[11px] text-white">
                        {Math.round(opacity * 100)}%
                      </span>
                    </label>
                  </div>

                  {/* Paper Background Selector */}
                  <div className="flex items-center gap-1.5">
                    {PAINT_BACKGROUNDS.map((bg) => (
                      <button
                        key={bg.id}
                        type="button"
                        onClick={() => handleChangeBg(bg.id)}
                        className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10.5px] font-medium transition cursor-pointer ${
                          activeBgId === bg.id
                            ? 'border-[#e8c987] bg-[#e8c987]/18 text-[#f6e1ad]'
                            : 'border-white/10 bg-white/[0.03] text-[#faf6ef]/70 hover:bg-white/10'
                        }`}
                      >
                        <span
                          className="h-2.5 w-2.5 rounded-full border border-white/30"
                          style={{ backgroundColor: bg.hex }}
                        />
                        <span>{bg.label}</span>
                      </button>
                    ))}
                  </div>

                  {/* Undo / Redo / Clear / Save */}
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleUndo}
                      title="Cofnij"
                      aria-label="Cofnij"
                      className="rounded-lg border border-white/12 bg-white/[0.05] p-1.5 text-[#faf6ef]/80 hover:bg-white/12 hover:text-white transition cursor-pointer"
                    >
                      <Undo2 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={handleRedo}
                      disabled={(tab === 'battle' ? battleRedoStack : coopRedoStack).length === 0}
                      title="Ponów"
                      aria-label="Ponów"
                      className="rounded-lg border border-white/12 bg-white/[0.05] p-1.5 text-[#faf6ef]/80 hover:bg-white/12 hover:text-white disabled:opacity-35 transition cursor-pointer"
                    >
                      <Redo2 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={handleClearCanvas}
                      title="Wyczyść płótno"
                      aria-label="Wyczyść płótno"
                      className="rounded-lg border border-rose-400/25 bg-rose-500/12 p-1.5 text-rose-200 hover:bg-rose-500/25 transition cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                    {tab === 'coop' && (
                      <button
                        type="button"
                        data-paint-save="true"
                        onClick={() => handleSaveToGallery()}
                        className="zpw-btn-primary inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-bold cursor-pointer"
                      >
                        <Save className="h-3.5 w-3.5" />
                        <span>Zapisz</span>
                      </button>
                    )}
                  </div>
                </div>
              </main>

              {/* Right Palette Sidebar */}
              <aside className="flex w-[88px] shrink-0 flex-col items-center gap-2.5 overflow-y-auto border-l border-white/10 bg-black/25 p-2.5 sm:w-[116px]">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#faf6ef]/55">
                  Kolory
                </div>
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                  {PAINT_PALETTE.map((hex) => {
                    const selected = color.toUpperCase() === hex.toUpperCase();
                    return (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => setColor(hex)}
                        aria-label={`Kolor ${hex}`}
                        style={{ backgroundColor: hex }}
                        className={`h-6 w-6 rounded-lg border transition cursor-pointer ${
                          selected
                            ? 'scale-110 border-white ring-2 ring-[#e8c987]'
                            : 'border-white/25 hover:scale-105'
                        }`}
                      />
                    );
                  })}
                </div>

                {/* Custom Color Picker */}
                <label className="mt-1 flex w-full cursor-pointer flex-col items-center gap-1 rounded-xl border border-white/12 bg-white/[0.04] p-2 text-[10px] text-[#faf6ef]/75 hover:bg-white/10">
                  <span
                    className="h-6 w-full rounded-md border border-white/30"
                    style={{ backgroundColor: color }}
                  />
                  <span>Własny kolor</span>
                  <input
                    type="color"
                    value={color}
                    onChange={(e) => setColor(e.target.value.toUpperCase())}
                    className="sr-only"
                  />
                </label>

                <div className="mt-auto text-center text-[10px] text-[#faf6ef]/48">
                  Pociągnięcia: <strong className="text-white">{activeStrokes.length}</strong>
                </div>
              </aside>
            </>
          )}

          {/* BATTLE LOBBY */}
          {tab === 'battle' && !activeMatch && (
            <div className="flex flex-1 flex-col items-center justify-center overflow-y-auto p-6">
              <div className="w-full max-w-xl rounded-3xl border border-[#e8c987]/30 bg-white/[0.03] p-6 text-center shadow-xl">
                <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl border border-[#e8c987]/40 bg-[#e8c987]/15 text-[#f6e1ad]">
                  <Sparkles className="h-7 w-7" />
                </div>
                <h3
                  className="text-2xl font-bold text-white"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  Pojedynek Tematyczny: Kto Lepiej Narysuje!
                </h3>
                <p className="mt-2 text-xs leading-relaxed text-[#faf6ef]/70">
                  {online && partnerOnline
                    ? `Ty (${selfName}) i ${partnerLabel} dostaniecie ten sam wylosowany temat. Malujecie na czas, a potem odsłaniacie obrazy obok siebie, porównujecie ocenę kunsztu i przyznajecie sobie gwiazdki!`
                    : 'Wylosuj temat i stwórz obraz na czas — system przeanalizuje kompozycję, kolory, detale i zgodność z tematem. Zaproś partnera do pokoju, by rywalizować 1 na 1!'}
                </p>

                <div className="mt-5 grid grid-cols-2 gap-3 text-left">
                  <div className="rounded-2xl border border-white/10 bg-black/30 p-3">
                    <div className="mb-2 text-[10.5px] font-bold uppercase tracking-wider text-[#e8c987]">
                      Liczba rund
                    </div>
                    <div className="flex gap-1.5">
                      {[1, 3, 5].map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() => setBattleRoundsPick(n)}
                          className={`flex-1 rounded-xl py-1.5 text-xs font-bold transition cursor-pointer ${
                            battleRoundsPick === n
                              ? 'bg-[#e8c987] text-[#1a130b]'
                              : 'border border-white/12 bg-white/[0.04] text-white hover:bg-white/10'
                          }`}
                        >
                          {n} {n === 1 ? 'runda' : 'rundy'}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="rounded-2xl border border-white/10 bg-black/30 p-3">
                    <div className="mb-2 text-[10.5px] font-bold uppercase tracking-wider text-[#e8c987]">
                      Czas na rysunek
                    </div>
                    <div className="flex gap-1.5">
                      {[45, 60, 90].map((sec) => (
                        <button
                          key={sec}
                          type="button"
                          onClick={() => setBattleSecPick(sec)}
                          className={`flex-1 rounded-xl py-1.5 text-xs font-bold transition cursor-pointer ${
                            battleSecPick === sec
                              ? 'bg-[#e8c987] text-[#1a130b]'
                              : 'border border-white/12 bg-white/[0.04] text-white hover:bg-white/10'
                          }`}
                        >
                          {sec}s
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  data-battle-start="true"
                  onClick={handleStartBattle}
                  className="zpw-btn-primary mt-5 inline-flex w-full items-center justify-center gap-2 rounded-2xl px-6 py-3 text-sm font-extrabold cursor-pointer"
                >
                  <Trophy className="h-4 w-4" />
                  <span>
                    {online && partnerOnline
                      ? `Rozpocznij Pojedynek 2P (${battleRoundsPick} × ${battleSecPick}s)`
                      : `Rozpocznij Wyzwanie Tematyczne (${battleRoundsPick} × ${battleSecPick}s)`}
                  </span>
                </button>
              </div>
            </div>
          )}

          {/* BATTLE JUDGING & REVEAL */}
          {tab === 'battle' && activeMatch?.phase === 'judging' && currentTheme && roundPreview && (
            <div className="flex flex-1 flex-col overflow-y-auto p-4 sm:p-6">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[#e8c987]">
                    Odsłonięcie · Runda {activeMatch.round}/{activeMatch.totalRounds}
                  </div>
                  <h3 className="text-xl font-bold text-white" style={{ fontFamily: 'var(--font-display)' }}>
                    Temat: „{currentTheme.title}”
                  </h3>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    data-battle-next="true"
                    onClick={handleAdvanceRound}
                    className="zpw-btn-primary rounded-xl px-4 py-2 text-xs font-bold cursor-pointer"
                  >
                    {activeMatch.round >= activeMatch.totalRounds ? 'Zobacz Podium 🏆' : 'Następna Runda →'}
                  </button>
                </div>
              </div>

              {/* Side-by-side artworks (only show partner card if partner is actually present/submitted!) */}
              <div
                className={`grid gap-4 ${
                  partnerOnline || activeMatch.submissions[partnerRole]
                    ? 'grid-cols-1 md:grid-cols-2'
                    : 'mx-auto w-full max-w-xl grid-cols-1'
                }`}
              >
                {(['girl', 'boy'] as HeroRole[])
                  .filter((r) => r === selfRole || partnerOnline || activeMatch.submissions[r] !== null)
                  .map((roleKey) => {
                    const sub = activeMatch.submissions[roleKey];
                    const isSelf = roleKey === selfRole;
                    const label = isSelf ? `${selfName} (Ty)` : partnerLabel;
                    const artistry = sub?.metrics.artistryScore ?? 0;
                    const total = roleKey === 'girl' ? roundPreview.girlScore : roundPreview.boyScore;
                    const myVote = activeMatch.votes[selfRole];

                    return (
                      <div
                        key={roleKey}
                        className="flex flex-col overflow-hidden rounded-2xl border border-white/12 bg-white/[0.04]"
                      >
                        <div className="flex items-center justify-between border-b border-white/10 px-4 py-2.5">
                          <div className="flex items-center gap-2">
                            <span
                              className={`h-2.5 w-2.5 rounded-full ${
                                roleKey === 'girl' ? 'bg-pink-400' : 'bg-sky-400'
                              }`}
                            />
                            <span className="text-sm font-bold text-white">{label}</span>
                          </div>
                          <span className="rounded-lg bg-[#e8c987]/20 px-2.5 py-0.5 font-mono text-xs font-bold text-[#f6e1ad]">
                            {total} pkt
                          </span>
                        </div>

                        <div className="relative aspect-[900/580] w-full bg-[#110f19]">
                          {sub?.imageDataUrl ? (
                            <img
                              src={sub.imageDataUrl}
                              alt={`Obraz: ${label}`}
                              className="h-full w-full object-contain"
                            />
                          ) : (
                            <div className="flex h-full items-center justify-center text-xs text-[#faf6ef]/45">
                              Brak oddanego rysunku w tej rundzie
                            </div>
                          )}
                        </div>

                        <div className="space-y-2 p-3.5 text-xs">
                          {sub && (
                            <div className="grid grid-cols-4 gap-1.5 text-center text-[10.5px]">
                              <div className="rounded-lg bg-black/30 p-1.5">
                                <div className="text-[#faf6ef]/55">Kompozycja</div>
                                <div className="font-bold text-white">{sub.metrics.breakdown.kompozycja}/15</div>
                              </div>
                              <div className="rounded-lg bg-black/30 p-1.5">
                                <div className="text-[#faf6ef]/55">Kolory</div>
                                <div className="font-bold text-white">{sub.metrics.breakdown.kolory}/15</div>
                              </div>
                              <div className="rounded-lg bg-black/30 p-1.5">
                                <div className="text-[#faf6ef]/55">Detale</div>
                                <div className="font-bold text-white">{sub.metrics.breakdown.detale}/10</div>
                              </div>
                              <div className="rounded-lg bg-black/30 p-1.5">
                                <div className="text-[#faf6ef]/55">Temat</div>
                                <div className="font-bold text-white">{sub.metrics.breakdown.zgodnosc}/10</div>
                              </div>
                            </div>
                          )}

                          <div className="flex items-center justify-between pt-1">
                            <span className="text-[11px] text-[#faf6ef]/65">
                              Analiza kunsztu: <strong className="text-white">{artistry}/50</strong>
                            </span>
                            {sub?.imageDataUrl && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleSaveToGallery(
                                    sub.imageDataUrl,
                                    `${currentTheme.title} (${roleKey === 'girl' ? 'Zus' : 'Piter'})`,
                                    total,
                                  )
                                }
                                className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/[0.06] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-white/12 cursor-pointer"
                              >
                                <Save className="h-3 w-3" />
                                <span>Zapisz</span>
                              </button>
                            )}
                          </div>

                          {/* Live Peer Star Rating for Partner's Artwork */}
                          {!isSelf && partnerOnline && (
                            <div className="mt-2 rounded-xl border border-[#e8c987]/30 bg-[#e8c987]/[0.08] p-2.5">
                              <div className="mb-1.5 text-[11px] font-semibold text-[#f6e1ad]">
                                {myVote
                                  ? `Twoja ocena dla ${partnerLabel}: ${myVote}/5 ★`
                                  : `Oceń dzieło ${partnerLabel} (1–5 gwiazdek):`}
                              </div>
                              <div className="flex items-center gap-1.5">
                                {[1, 2, 3, 4, 5].map((st) => (
                                  <button
                                    key={st}
                                    type="button"
                                    data-paint-vote={st}
                                    onClick={() => handleVotePartner(st)}
                                    className={`inline-flex flex-1 items-center justify-center gap-1 rounded-lg py-1.5 text-xs font-bold transition cursor-pointer ${
                                      myVote !== null && st <= myVote
                                        ? 'bg-[#e8c987] text-[#1a130b]'
                                        : 'border border-white/12 bg-black/30 text-[#faf6ef]/80 hover:bg-[#e8c987]/25'
                                    }`}
                                  >
                                    <Star className="h-3.5 w-3.5 fill-current" />
                                    <span>{st}</span>
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
              </div>
            </div>
          )}

          {/* BATTLE MATCH END PODIUM */}
          {tab === 'battle' && activeMatch?.phase === 'match_end' && (
            <div className="flex flex-1 flex-col items-center justify-center overflow-y-auto p-6">
              <div className="w-full max-w-xl rounded-3xl border border-[#e8c987]/40 bg-gradient-to-b from-[#e8c987]/12 to-black/40 p-6 text-center shadow-2xl">
                <Trophy className="mx-auto mb-2 h-12 w-12 text-[#f6e1ad]" />
                <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#e8c987]">
                  Finał Pojedynku Malarskiego
                </div>
                <h3
                  className="mt-1 text-2xl font-bold text-white"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  {!partnerOnline
                    ? `Świetna robota, ${selfName}!`
                    : activeMatch.winner === 'girl'
                      ? 'Wygrała Zus! 🎨🏆'
                      : activeMatch.winner === 'boy'
                        ? 'Wygrał Piter! 🎨🏆'
                        : 'Artystyczny Remis! 🤝'}
                </h3>

                <div className="mt-4 grid grid-cols-2 gap-3">
                  <div className="rounded-2xl border border-pink-400/30 bg-pink-500/10 p-3">
                    <div className="text-xs font-bold text-pink-200">Zus</div>
                    <div className="mt-1 font-mono text-2xl font-extrabold text-white">
                      {activeMatch.totalScores.girl} pkt
                    </div>
                    <div className="text-[11px] text-[#faf6ef]/65">
                      Wygrane rundy: {activeMatch.roundWins.girl}
                    </div>
                  </div>
                  <div className="rounded-2xl border border-sky-400/30 bg-sky-500/10 p-3">
                    <div className="text-xs font-bold text-sky-200">Piter</div>
                    <div className="mt-1 font-mono text-2xl font-extrabold text-white">
                      {activeMatch.totalScores.boy} pkt
                    </div>
                    <div className="text-[11px] text-[#faf6ef]/65">
                      Wygrane rundy: {activeMatch.roundWins.boy}
                    </div>
                  </div>
                </div>

                {activeMatch.roundHistory.length > 0 && (
                  <div className="mt-4 space-y-1.5 text-left">
                    {activeMatch.roundHistory.map((r) => (
                      <div
                        key={r.round}
                        className="flex items-center justify-between rounded-xl border border-white/10 bg-black/30 px-3 py-1.5 text-xs"
                      >
                        <span className="truncate text-[#faf6ef]/85">
                          R{r.round}: {r.themeTitle}
                        </span>
                        <span className="shrink-0 font-mono text-[11px] text-[#f6e1ad]">
                          Zus {r.girlScore} : {r.boyScore} Piter
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="mt-5 flex gap-2">
                  <button
                    type="button"
                    onClick={handleStartBattle}
                    className="zpw-btn-primary flex-1 rounded-xl px-4 py-2.5 text-xs font-extrabold cursor-pointer"
                  >
                    Zagraj Ponownie
                  </button>
                  <button
                    type="button"
                    onClick={handleEndBattle}
                    className="rounded-xl border border-white/15 bg-white/[0.06] px-4 py-2.5 text-xs font-bold text-white hover:bg-white/12 cursor-pointer"
                  >
                    Wróć do Lobby
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* HOME GALLERY TAB */}
          {tab === 'gallery' && (
            <div className="flex-1 overflow-y-auto p-5">
              {gallery.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center text-center text-[#faf6ef]/55">
                  <Images className="mb-2 h-10 w-10 opacity-45" />
                  <div className="text-sm font-semibold text-white">Galeria Domu jest pusta</div>
                  <p className="mt-1 max-w-sm text-xs">
                    Namaluj coś wspólnie lub w pojedynku tematycznym i kliknij „Zapisz”, aby powiesić obraz w domowej galerii!
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {gallery.map((item) => (
                    <div
                      key={item.id}
                      className="overflow-hidden rounded-2xl border border-white/12 bg-white/[0.04] transition hover:border-[#e8c987]/45"
                    >
                      <button
                        type="button"
                        onClick={() => setPreviewPainting(item)}
                        className="block aspect-[900/580] w-full bg-black/40 cursor-pointer"
                      >
                        <img src={item.imageDataUrl} alt={item.title} className="h-full w-full object-cover" />
                      </button>
                      <div className="space-y-2 p-3">
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="truncate text-xs font-bold text-white">{item.title}</div>
                            <div className="text-[10.5px] text-[#faf6ef]/60">
                              {item.authorLabel}
                              {item.score !== undefined ? ` · ${item.score} pkt` : ''}
                            </div>
                          </div>
                          <div className="flex items-center gap-1">
                            <a
                              href={item.imageDataUrl}
                              download={`${item.title.replace(/\s+/g, '_')}.jpg`}
                              title="Pobierz obraz"
                              className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/12 bg-white/[0.05] text-[#faf6ef]/80 hover:bg-white/12"
                            >
                              <Download className="h-3.5 w-3.5" />
                            </a>
                            <button
                              type="button"
                              onClick={() => handleDeletePainting(item.id)}
                              aria-label={`Usuń obraz ${item.title}`}
                              className="flex h-9 w-9 items-center justify-center rounded-lg border border-rose-400/25 bg-rose-500/12 text-rose-200 hover:bg-rose-500/25 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                        {(onHangInHome || onSellInArkadia) && (
                          <div className="grid grid-cols-2 gap-1.5 pt-1">
                            {onHangInHome && (
                              <button
                                type="button"
                                onClick={() =>
                                  onHangInHome({
                                    id: item.id,
                                    title: item.title,
                                    authorName: item.authorLabel,
                                    imageDataUrl: item.imageDataUrl,
                                  })
                                }
                                className="min-h-[40px] rounded-xl border border-[#e8c987]/35 bg-[#e8c987]/14 px-2 text-[11px] font-bold text-[#f6e1ad] hover:bg-[#e8c987]/24 active:scale-95 transition cursor-pointer"
                              >
                                🖼️ Powieś w Domu
                              </button>
                            )}
                            {onSellInArkadia && (
                              <button
                                type="button"
                                onClick={() =>
                                  onSellInArkadia({
                                    id: item.id,
                                    title: item.title,
                                    authorName: item.authorLabel,
                                    imageDataUrl: item.imageDataUrl,
                                    score: item.score,
                                  })
                                }
                                className="min-h-[40px] rounded-xl bg-emerald-400/90 px-2 text-[11px] font-bold text-[#0c1a12] hover:bg-emerald-300 active:scale-95 transition cursor-pointer"
                              >
                                🛍️ Arkadia (+🪙)
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Fullscreen Lightbox for Gallery */}
      {previewPainting && (
        <div
          className="fixed inset-0 z-60 flex items-center justify-center bg-black/90 p-4"
          onClick={() => setPreviewPainting(null)}
        >
          <div
            className="relative max-w-4xl overflow-hidden rounded-3xl border border-[#e8c987]/40 bg-[#14111d] p-3"
            onClick={(e) => e.stopPropagation()}
          >
            <img
              src={previewPainting.imageDataUrl}
              alt={previewPainting.title}
              className="max-h-[78dvh] w-full rounded-2xl object-contain"
            />
            <div className="mt-2 flex items-center justify-between px-2">
              <div>
                <div className="text-sm font-bold text-white">{previewPainting.title}</div>
                <div className="text-xs text-[#faf6ef]/65">{previewPainting.authorLabel}</div>
              </div>
              <button
                type="button"
                onClick={() => setPreviewPainting(null)}
                className="rounded-xl border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-bold text-white cursor-pointer"
              >
                Zamknij
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
