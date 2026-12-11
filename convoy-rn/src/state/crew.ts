// Crew client: port of the web app's src/lib/groupClient.ts (same wire
// protocol as server/standalone.ts). Changes: AsyncStorage instead of
// sessionStorage for resume, and a useCrew() hook.
import { useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type {
  ClientMessage,
  ServerMessage,
  RoomSnapshot,
  MemberInfo,
  MemberPosition,
  SignalPayload,
  HazardKind,
  SharedRoute,
  ChatMessage,
} from '../lib/protocol';
import { haversine } from '../lib/geo';

export type ConnState = 'offline' | 'connecting' | 'online' | 'reconnecting';

export interface GroupState {
  conn: ConnState;
  you: string | null;
  room: RoomSnapshot | null;
  error: string | null;
  latencyMs: number | null;
  unread: number;
}

type Profile = Omit<MemberInfo, 'id' | 'role' | 'joinedAt'>;

export class GroupClient {
  private ws: WebSocket | null = null;
  private url = '';
  private intent: { kind: 'create'; roomName: string } | { kind: 'join'; code: string } | null = null;
  private profile: Profile = { name: 'Rider', bike: '', color: '#ff6f61' };
  private retry = 0;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private lastSentPos: { pos: MemberPosition; at: number } | null = null;
  private listeners = new Set<() => void>();
  private signalHandlers = new Set<(from: string, p: SignalPayload) => void>();
  private eventHandlers = new Set<(m: ServerMessage) => void>();
  private resumeId: string | null = null;
  state: GroupState = { conn: 'offline', you: null, room: null, error: null, latencyMs: null, unread: 0 };

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  getState = () => this.state;
  private set(patch: Partial<GroupState>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((l) => l());
  }
  private setRoom(fn: (r: RoomSnapshot) => RoomSnapshot) {
    if (this.state.room) this.set({ room: fn(this.state.room) });
  }

  onSignal(fn: (from: string, p: SignalPayload) => void) {
    this.signalHandlers.add(fn);
    return () => this.signalHandlers.delete(fn);
  }
  onEvent(fn: (m: ServerMessage) => void) {
    this.eventHandlers.add(fn);
    return () => this.eventHandlers.delete(fn);
  }

  setProfile(p: Profile) {
    this.profile = p;
  }

  create(url: string, roomName: string) {
    this.intent = { kind: 'create', roomName };
    this.resumeId = null;
    this.open(url);
  }

  join(url: string, code: string, resumeId?: string) {
    this.intent = { kind: 'join', code: code.trim().toUpperCase() };
    this.resumeId = resumeId ?? null;
    this.open(url);
  }

  leave() {
    this.send({ t: 'leave' });
    this.intent = null;
    this.teardown();
    this.set({ conn: 'offline', room: null, you: null, error: null, unread: 0 });
    void AsyncStorage.removeItem('convoy:resume');
  }

  markRead() {
    if (this.state.unread) this.set({ unread: 0 });
  }

  private teardown() {
    if (this.retryTimer) clearTimeout(this.retryTimer);
    if (this.pingTimer) clearInterval(this.pingTimer);
    this.retryTimer = this.pingTimer = null;
    if (this.ws) {
      this.ws.onclose = null;
      this.ws.close();
      this.ws = null;
    }
  }

  private open(url: string) {
    this.teardown();
    this.url = url;
    this.set({ conn: this.retry ? 'reconnecting' : 'connecting', error: null });
    let ws: WebSocket;
    try {
      ws = new WebSocket(url);
    } catch (e) {
      this.set({ conn: 'offline', error: `Invalid server address: ${(e as Error).message}` });
      return;
    }
    this.ws = ws;
    ws.onopen = () => {
      if (!this.intent) return;
      if (this.intent.kind === 'create' && !this.state.room) this.send({ t: 'create', roomName: this.intent.roomName, member: this.profile });
      else {
        const code = this.intent.kind === 'join' ? this.intent.code : this.state.room!.code;
        this.send({ t: 'join', code, member: this.profile, resumeId: this.resumeId ?? undefined });
      }
      this.pingTimer = setInterval(() => this.send({ t: 'ping', ts: performance.now() }), 10_000);
    };
    ws.onmessage = (ev: { data: string }) => {
      let msg: ServerMessage;
      try {
        msg = JSON.parse(ev.data);
      } catch {
        return;
      }
      this.handle(msg);
    };
    ws.onclose = () => {
      this.ws = null;
      if (this.pingTimer) clearInterval(this.pingTimer);
      if (!this.intent) return this.set({ conn: 'offline' });
      // Exponential backoff reconnect, keeping our member slot via resumeId.
      const delay = Math.min(15000, 800 * 2 ** this.retry++);
      this.set({ conn: 'reconnecting' });
      this.retryTimer = setTimeout(() => this.open(this.url), delay);
    };
    ws.onerror = () => {
      if (!this.state.room && this.retry === 0) this.set({ error: `Can't reach ride server at ${url}` });
    };
  }

  private handle(msg: ServerMessage) {
    switch (msg.t) {
      case 'welcome':
        this.retry = 0;
        this.resumeId = msg.you;
        this.intent = { kind: 'join', code: msg.room.code };
        void AsyncStorage.setItem('convoy:resume', JSON.stringify({ url: this.url, code: msg.room.code, id: msg.you }));
        this.set({ conn: 'online', you: msg.you, room: msg.room, error: null });
        break;
      case 'error':
        if (msg.code === 'no-room' || msg.code === 'room-full') {
          this.intent = null;
          this.teardown();
          this.set({ conn: 'offline', room: null });
        }
        this.set({ error: msg.message });
        break;
      case 'member-join':
        this.setRoom((r) => ({ ...r, members: [...r.members.filter((m) => m.id !== msg.member.id), msg.member] }));
        break;
      case 'member-update':
        this.setRoom((r) => ({ ...r, members: r.members.map((m) => (m.id === msg.member.id ? msg.member : m)) }));
        break;
      case 'member-leave':
        this.setRoom((r) => ({ ...r, members: r.members.filter((m) => m.id !== msg.id) }));
        break;
      case 'pos':
        this.setRoom((r) => ({ ...r, members: r.members.map((m) => (m.id === msg.id ? { ...m, position: msg.pos, online: true } : m)) }));
        break;
      case 'chat':
        this.setRoom((r) => ({ ...r, chat: [...r.chat, msg.msg].slice(-200) }));
        if (msg.msg.from !== this.state.you) this.set({ unread: this.state.unread + 1 });
        break;
      case 'hazard':
        this.setRoom((r) => ({ ...r, hazards: [...r.hazards, msg.hazard] }));
        break;
      case 'hazard-clear':
        this.setRoom((r) => ({ ...r, hazards: r.hazards.filter((h) => h.id !== msg.id) }));
        break;
      case 'route':
        this.setRoom((r) => ({ ...r, route: msg.route }));
        break;
      case 'voice':
        this.setRoom((r) => ({ ...r, members: r.members.map((m) => (m.id === msg.id ? { ...m, voice: msg.enabled, talking: msg.talking } : m)) }));
        break;
      case 'signal':
        this.signalHandlers.forEach((h) => h(msg.from, msg.payload));
        break;
      case 'pong':
        this.set({ latencyMs: Math.round(performance.now() - msg.ts) });
        break;
    }
    this.eventHandlers.forEach((h) => h(msg));
  }

  private send(msg: ClientMessage) {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
      return true;
    }
    return false;
  }

  /** Publish position, throttled to every 2 s or 30 m, whichever first (always on big heading change). */
  publishPosition(pos: MemberPosition) {
    if (this.state.conn !== 'online') return;
    const last = this.lastSentPos;
    const now = Date.now();
    if (last) {
      const moved = haversine([last.pos.lat, last.pos.lng], [pos.lat, pos.lng]);
      const turned = pos.heading !== null && last.pos.heading !== null ? Math.abs(((pos.heading - last.pos.heading + 540) % 360) - 180) : 0;
      if (now - last.at < 2000 && moved < 30 && turned < 30) return;
      if (now - last.at < 700) return;
    }
    if (this.send({ t: 'pos', pos })) {
      this.lastSentPos = { pos, at: now };
      // Reflect our own position locally too.
      const you = this.state.you;
      this.setRoom((r) => ({ ...r, members: r.members.map((m) => (m.id === you ? { ...m, position: pos } : m)) }));
    }
  }

  chat(text: string, kind: ChatMessage['kind'] = 'chat') {
    if (kind === 'system') return;
    this.send({ t: 'chat', text, kind });
  }
  hazard(kind: HazardKind, lat: number, lng: number, note?: string) {
    this.send({ t: 'hazard', kind, lat, lng, note });
  }
  clearHazard(id: string) {
    this.send({ t: 'hazard-clear', id });
  }
  shareRoute(route: Omit<SharedRoute, 'sharedBy' | 'ts'>) {
    this.send({ t: 'route', route });
  }
  setRole(memberId: string, role: MemberInfo['role']) {
    this.send({ t: 'role', memberId, role });
  }
  setVoice(enabled: boolean, talking: boolean) {
    this.send({ t: 'voice', enabled, talking });
  }
  signal(to: string, payload: SignalPayload) {
    this.send({ t: 'signal', to, payload });
  }

  get me() {
    return this.state.room?.members.find((m) => m.id === this.state.you) ?? null;
  }

  /** Re-join after an app reload within the same session. */
  async tryResume() {
    try {
      const r = JSON.parse((await AsyncStorage.getItem('convoy:resume')) || 'null');
      if (r?.url && r?.code) this.join(r.url, r.code, r.id);
    } catch {
      /* nothing to resume */
    }
  }
}

export const group = new GroupClient();

export function useCrew(): GroupState {
  return useSyncExternalStore(group.subscribe, group.getState);
}
