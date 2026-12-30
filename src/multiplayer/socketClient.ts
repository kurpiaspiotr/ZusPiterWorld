import type {
  ClientMessage,
  HeroRole,
  PlayerSnapshot,
  SceneId,
  ServerMessage,
  SharedActionPayload,
  WorldSyncPayload,
} from '../shared/mpLogic.ts';
import type { PaintBackgroundOption, PaintStroke } from '../shared/paintLogic.ts';

type Listener = (msg: ServerMessage) => void;
type StatusListener = (status: ConnectionStatus) => void;

export type ConnectionStatus = 'disconnected' | 'connecting' | 'connected';

export class MultiplayerSocketClient {
  private ws: WebSocket | null = null;
  private status: ConnectionStatus = 'disconnected';
  private listeners = new Set<Listener>();
  private statusListeners = new Set<StatusListener>();
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private intentionalClose = false;
  private reconnectAttempts = 0;
  private lastJoin: { roomCode?: string; role: HeroRole; name?: string } | null = null;
  private pingMs = 0;
  private pingListeners = new Set<(ms: number) => void>();

  public getStatus(): ConnectionStatus {
    return this.status;
  }

  public getPingMs(): number {
    return this.pingMs;
  }

  public onMessage(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  public onStatus(fn: StatusListener): () => void {
    this.statusListeners.add(fn);
    fn(this.status);
    return () => this.statusListeners.delete(fn);
  }

  public onPing(fn: (ms: number) => void): () => void {
    this.pingListeners.add(fn);
    fn(this.pingMs);
    return () => this.pingListeners.delete(fn);
  }

  private setStatus(next: ConnectionStatus): void {
    if (this.status === next) return;
    this.status = next;
    for (const fn of this.statusListeners) fn(next);
  }

  private buildWsUrl(): string {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${window.location.host}/ws`;
  }

  public connect(joinParams?: { roomCode?: string; role: HeroRole; name?: string }): void {
    if (joinParams) this.lastJoin = joinParams;
    this.intentionalClose = false;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      if (this.ws.readyState === WebSocket.OPEN && this.lastJoin) {
        this.send({ type: 'room:join', ...this.lastJoin });
      }
      return;
    }

    this.setStatus('connecting');
    const ws = new WebSocket(this.buildWsUrl());
    this.ws = ws;

    ws.onopen = () => {
      this.reconnectAttempts = 0;
      this.setStatus('connected');
      if (this.lastJoin) {
        this.send({ type: 'room:join', ...this.lastJoin });
      }
      this.startPingLoop();
    };

    ws.onmessage = (ev) => {
      let msg: ServerMessage;
      try {
        msg = JSON.parse(String(ev.data)) as ServerMessage;
      } catch {
        return;
      }
      if (msg.type === 'pong') {
        const rtt = Math.max(1, Date.now() - msg.clientTs);
        this.pingMs = rtt;
        for (const fn of this.pingListeners) fn(rtt);
        return;
      }
      for (const fn of this.listeners) fn(msg);
    };

    ws.onerror = () => {
      // handled in onclose
    };

    ws.onclose = () => {
      this.stopPingLoop();
      this.ws = null;
      this.setStatus('disconnected');
      if (!this.intentionalClose && this.lastJoin) {
        const delay = Math.min(8000, 600 * Math.pow(1.6, this.reconnectAttempts++));
        this.reconnectTimer = setTimeout(() => this.connect(), delay);
      }
    };
  }

  public disconnect(): void {
    this.intentionalClose = true;
    this.lastJoin = null;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.stopPingLoop();
    if (this.ws) {
      if (this.ws.readyState === WebSocket.OPEN) {
        this.send({ type: 'room:leave' });
      }
      this.ws.close();
      this.ws = null;
    }
    this.setStatus('disconnected');
  }

  private startPingLoop(): void {
    this.stopPingLoop();
    const sendPing = () => this.send({ type: 'ping', clientTs: Date.now() });
    sendPing();
    this.pingTimer = setInterval(sendPing, 5000);
  }

  private stopPingLoop(): void {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  public send(msg: ClientMessage): boolean {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    this.ws.send(JSON.stringify(msg));
    return true;
  }

  public sendState(snapshot: Partial<PlayerSnapshot>): void {
    this.send({ type: 'state:update', snapshot });
  }

  public sendChat(text: string): void {
    this.send({ type: 'chat:send', text });
  }

  public sendEmote(emoteId: string, emoji: string, label?: string): void {
    this.send({ type: 'emote:send', emoteId, emoji, label });
  }

  public sendInvite(scene: SceneId, subScene?: string): void {
    this.send({ type: 'invite:send', scene, subScene });
  }

  public respondInvite(inviteId: string, accept: boolean): void {
    this.send({ type: 'invite:respond', inviteId, accept });
  }

  public sendAction(payload: SharedActionPayload): void {
    this.send({ type: 'action:send', payload });
  }

  public followPartner(): void {
    this.send({ type: 'follow:partner' });
  }

  public swapRole(): void {
    this.send({ type: 'room:swap_role' });
  }

  public sleepTogether(reason: 'sleep' | 'nap' = 'sleep'): void {
    this.send({ type: 'clock:sleep', reason });
  }

  public sendWorldSync(save: WorldSyncPayload): void {
    this.send({ type: 'world:sync_save', save });
  }

  public sendPaintStroke(stroke: PaintStroke): void {
    this.send({ type: 'paint:stroke', stroke });
  }

  public sendPaintCursor(cursor: { x: number; y: number; color: string; size: number; drawing: boolean; tool: string }): void {
    this.send({ type: 'paint:cursor', ...cursor });
  }

  public sendPaintAction(
    action: 'clear' | 'undo' | 'bg',
    opts?: { bgId?: PaintBackgroundOption['id']; strokeId?: string },
  ): void {
    this.send({ type: 'paint:action', action, bgId: opts?.bgId, strokeId: opts?.strokeId });
  }

  public sendPaintMatch(payload: {
    event: 'start' | 'submit' | 'vote' | 'next_round' | 'end';
    totalRounds?: number;
    roundDurationSec?: number;
    imageDataUrl?: string;
    metrics?: unknown;
    stars?: number;
  }): void {
    this.send({ type: 'paint:match', ...payload });
  }
}
