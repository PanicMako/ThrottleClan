// Group ride server: rooms, presence, live positions, chat, hazards, shared
// routes and WebRTC signalling for app-based group voice.
import { WebSocketServer, WebSocket, type RawData } from 'ws';
import { randomBytes, randomUUID } from 'node:crypto';
import type { Server as HttpServer } from 'node:http';
import {
  type ClientMessage,
  type ServerMessage,
  type MemberState,
  type Hazard,
  type ChatMessage,
  type SharedRoute,
  type RoomSnapshot,
  type HazardKind,
  ROOM_CODE_ALPHABET,
  MAX_MEMBERS_PER_ROOM,
  MAX_CHAT_HISTORY,
} from '../shared/protocol';

const HAZARD_KINDS: HazardKind[] = ['police', 'debris', 'gravel', 'accident', 'roadworks', 'fuel', 'stop', 'other'];
const MAX_MESSAGE_BYTES = 512 * 1024; // shared routes can be large polylines
const OFFLINE_GRACE_MS = 2 * 60_000; // keep a dropped rider's slot so they can resume
const EMPTY_ROOM_TTL_MS = 30 * 60_000;
const HAZARD_TTL_MS = 3 * 60 * 60_000;

interface Room {
  code: string;
  name: string;
  members: Map<string, MemberState>;
  sockets: Map<string, WebSocket>;
  hazards: Hazard[];
  chat: ChatMessage[];
  route: SharedRoute | null;
  emptySince: number | null;
}

interface Conn {
  ws: WebSocket;
  room: Room | null;
  memberId: string | null;
  msgBudget: number;
}

export interface RideServerOptions {
  port?: number;
  host?: string;
  server?: HttpServer;
  log?: (msg: string) => void;
}

export interface RideServerHandle {
  port: number;
  close(): Promise<void>;
  stats(): { rooms: number; riders: number };
}

const clampStr = (v: unknown, max: number, fallback = ''): string =>
  typeof v === 'string' ? v.trim().slice(0, max) : fallback;
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const validLat = (v: unknown) => isNum(v) && v >= -90 && v <= 90;
const validLng = (v: unknown) => isNum(v) && v >= -180 && v <= 180;

export function makeRoomCode(exists: (c: string) => boolean): string {
  for (;;) {
    const bytes = randomBytes(6);
    let code = '';
    for (const b of bytes) code += ROOM_CODE_ALPHABET[b % ROOM_CODE_ALPHABET.length];
    if (!exists(code)) return code;
  }
}

export function startRideServer(opts: RideServerOptions = {}): Promise<RideServerHandle> {
  const log = opts.log ?? (() => {});
  const rooms = new Map<string, Room>();
  const wss = opts.server
    ? new WebSocketServer({ server: opts.server, maxPayload: MAX_MESSAGE_BYTES })
    : new WebSocketServer({ port: opts.port ?? 0, host: opts.host, maxPayload: MAX_MESSAGE_BYTES });

  const snapshot = (room: Room): RoomSnapshot => ({
    code: room.code,
    name: room.name,
    members: [...room.members.values()],
    hazards: room.hazards,
    chat: room.chat.slice(-50),
    route: room.route,
  });

  const send = (ws: WebSocket | undefined, msg: ServerMessage) => {
    if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
  };
  const broadcast = (room: Room, msg: ServerMessage, except?: string) => {
    const data = JSON.stringify(msg);
    for (const [id, ws] of room.sockets) if (id !== except && ws.readyState === WebSocket.OPEN) ws.send(data);
  };
  const pushChat = (room: Room, msg: Omit<ChatMessage, 'id' | 'ts'>) => {
    const full: ChatMessage = { ...msg, id: randomUUID(), ts: Date.now() };
    room.chat.push(full);
    if (room.chat.length > MAX_CHAT_HISTORY) room.chat.splice(0, room.chat.length - MAX_CHAT_HISTORY);
    broadcast(room, { t: 'chat', msg: full });
  };

  const leave = (conn: Conn, graceful: boolean) => {
    const { room, memberId } = conn;
    if (!room || !memberId) return;
    if (room.sockets.get(memberId) === conn.ws) room.sockets.delete(memberId);
    const m = room.members.get(memberId);
    if (m) {
      if (graceful) {
        room.members.delete(memberId);
        broadcast(room, { t: 'member-leave', id: memberId });
        pushChat(room, { from: 'system', text: `${m.name} left the ride`, kind: 'system' });
        // Hand leadership to the longest-standing rider if the leader leaves.
        if (m.role === 'leader') {
          const next = [...room.members.values()].sort((a, b) => a.joinedAt - b.joinedAt)[0];
          if (next) {
            next.role = 'leader';
            broadcast(room, { t: 'member-update', member: next });
          }
        }
      } else {
        m.online = false;
        m.talking = false;
        m.lastSeen = Date.now();
        broadcast(room, { t: 'member-update', member: m });
      }
    }
    if (room.sockets.size === 0) room.emptySince = Date.now();
    conn.room = null;
    conn.memberId = null;
  };

  const handle = (conn: Conn, msg: ClientMessage) => {
    const { ws } = conn;
    switch (msg.t) {
      case 'ping':
        return send(ws, { t: 'pong', ts: isNum(msg.ts) ? msg.ts : 0, serverTs: Date.now() });

      case 'create':
      case 'join': {
        if (conn.room) leave(conn, true);
        let room: Room | undefined;
        if (msg.t === 'create') {
          const code = makeRoomCode((c) => rooms.has(c));
          room = {
            code,
            name: clampStr(msg.roomName, 60) || 'Group ride',
            members: new Map(),
            sockets: new Map(),
            hazards: [],
            chat: [],
            route: null,
            emptySince: null,
          };
          rooms.set(code, room);
          log(`room ${code} created`);
        } else {
          room = rooms.get(clampStr(msg.code, 12).toUpperCase());
          if (!room) return send(ws, { t: 'error', code: 'no-room', message: 'No ride with that code. Check the code with your ride leader.' });
        }

        const resume = msg.t === 'join' && msg.resumeId ? room.members.get(clampStr(msg.resumeId, 64)) : undefined;
        if (!resume && room.members.size >= MAX_MEMBERS_PER_ROOM)
          return send(ws, { t: 'error', code: 'room-full', message: `Ride is full (${MAX_MEMBERS_PER_ROOM} riders max).` });

        const m = msg.member ?? ({} as any);
        const member: MemberState = resume ?? {
          id: randomUUID(),
          name: '',
          bike: '',
          color: '#ff6b2c',
          role: room.members.size === 0 ? 'leader' : 'rider',
          joinedAt: Date.now(),
          position: null,
          talking: false,
          voice: false,
          online: true,
          lastSeen: Date.now(),
        };
        member.name = clampStr(m.name, 32) || 'Rider';
        member.bike = clampStr(m.bike, 48);
        member.color = /^#[0-9a-fA-F]{6}$/.test(m.color) ? m.color : member.color;
        member.headset = clampStr(m.headset, 48) || undefined;
        member.online = true;
        member.lastSeen = Date.now();

        // A resumed session may still have a stale socket; close it.
        const old = room.sockets.get(member.id);
        if (old && old !== ws) old.close(4000, 'replaced');

        room.members.set(member.id, member);
        room.sockets.set(member.id, ws);
        room.emptySince = null;
        conn.room = room;
        conn.memberId = member.id;
        send(ws, { t: 'welcome', you: member.id, room: snapshot(room) });
        broadcast(room, resume ? { t: 'member-update', member } : { t: 'member-join', member }, member.id);
        if (!resume) pushChat(room, { from: 'system', text: `${member.name} joined the ride`, kind: 'system' });
        return;
      }
    }

    // Everything below requires room membership.
    const room = conn.room;
    const me = room && conn.memberId ? room.members.get(conn.memberId) : undefined;
    if (!room || !me) return send(ws, { t: 'error', code: 'not-in-room', message: 'Join a ride first.' });
    me.lastSeen = Date.now();

    switch (msg.t) {
      case 'leave':
        return leave(conn, true);

      case 'pos': {
        const p = msg.pos;
        if (!p || !validLat(p.lat) || !validLng(p.lng)) return;
        me.position = {
          lat: p.lat,
          lng: p.lng,
          speedKmh: isNum(p.speedKmh) ? Math.max(0, Math.min(p.speedKmh, 500)) : null,
          heading: isNum(p.heading) ? ((p.heading % 360) + 360) % 360 : null,
          accuracy: isNum(p.accuracy) ? p.accuracy : null,
          ts: Date.now(),
        };
        return broadcast(room, { t: 'pos', id: me.id, pos: me.position }, me.id);
      }

      case 'chat': {
        const text = clampStr(msg.text, 500);
        const kind = msg.kind === 'regroup' || msg.kind === 'sos' ? msg.kind : 'chat';
        if (!text && kind === 'chat') return;
        return pushChat(room, { from: me.id, text, kind });
      }

      case 'hazard': {
        if (!validLat(msg.lat) || !validLng(msg.lng)) return;
        const hazard: Hazard = {
          id: randomUUID(),
          kind: HAZARD_KINDS.includes(msg.kind) ? msg.kind : 'other',
          lat: msg.lat,
          lng: msg.lng,
          note: clampStr(msg.note, 140),
          by: me.id,
          ts: Date.now(),
        };
        room.hazards.push(hazard);
        if (room.hazards.length > 200) room.hazards.shift();
        return broadcast(room, { t: 'hazard', hazard });
      }

      case 'hazard-clear': {
        const idx = room.hazards.findIndex((h) => h.id === msg.id);
        if (idx < 0) return;
        room.hazards.splice(idx, 1);
        return broadcast(room, { t: 'hazard-clear', id: msg.id });
      }

      case 'route': {
        if (me.role !== 'leader') return send(ws, { t: 'error', code: 'not-leader', message: 'Only the ride leader can share the route.' });
        const r = msg.route;
        const okPts = (a: unknown): a is [number, number][] =>
          Array.isArray(a) && a.length <= 20000 && a.every((p) => Array.isArray(p) && validLat(p[0]) && validLng(p[1]));
        if (!r || !okPts(r.geometry) || !okPts(r.waypoints) || r.geometry.length < 2) return;
        room.route = {
          name: clampStr(r.name, 80) || 'Ride route',
          geometry: r.geometry,
          waypoints: r.waypoints,
          distanceM: isNum(r.distanceM) ? r.distanceM : 0,
          durationS: isNum(r.durationS) ? r.durationS : 0,
          sharedBy: me.id,
          ts: Date.now(),
        };
        broadcast(room, { t: 'route', route: room.route });
        return pushChat(room, { from: 'system', text: `${me.name} shared the route "${room.route.name}"`, kind: 'system' });
      }

      case 'role': {
        if (me.role !== 'leader') return send(ws, { t: 'error', code: 'not-leader', message: 'Only the ride leader can assign roles.' });
        const target = room.members.get(msg.memberId);
        if (!target || !['leader', 'rider', 'sweep'].includes(msg.role)) return;
        if (msg.role === 'leader' && target.id !== me.id) {
          me.role = 'rider';
          broadcast(room, { t: 'member-update', member: me });
        }
        target.role = msg.role;
        return broadcast(room, { t: 'member-update', member: target });
      }

      case 'voice': {
        me.voice = !!msg.enabled;
        me.talking = !!msg.enabled && !!msg.talking;
        return broadcast(room, { t: 'voice', id: me.id, enabled: me.voice, talking: me.talking }, me.id);
      }

      case 'signal': {
        const target = room.sockets.get(msg.to);
        if (!target || !msg.payload) return;
        return send(target, { t: 'signal', from: me.id, payload: msg.payload });
      }
    }
  };

  wss.on('connection', (ws) => {
    const conn: Conn = { ws, room: null, memberId: null, msgBudget: 60 };
    (ws as any).isAlive = true;
    ws.on('pong', () => ((ws as any).isAlive = true));
    ws.on('message', (raw: RawData) => {
      // Simple token bucket: ~60 messages burst, refilled 30/s.
      if (conn.msgBudget <= 0) return;
      conn.msgBudget--;
      let msg: ClientMessage;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return send(ws, { t: 'error', code: 'bad-json', message: 'Malformed message' });
      }
      if (!msg || typeof msg !== 'object' || typeof (msg as any).t !== 'string') return;
      try {
        handle(conn, msg);
      } catch (e) {
        log(`handler error: ${(e as Error).message}`);
      }
    });
    const refill = setInterval(() => (conn.msgBudget = Math.min(60, conn.msgBudget + 30)), 1000);
    ws.on('close', () => {
      clearInterval(refill);
      leave(conn, false);
    });
  });

  // Heartbeat + housekeeping.
  const sweep = setInterval(() => {
    for (const ws of wss.clients) {
      if (!(ws as any).isAlive) ws.terminate();
      else {
        (ws as any).isAlive = false;
        ws.ping();
      }
    }
    const now = Date.now();
    for (const [code, room] of rooms) {
      for (const [id, m] of room.members) {
        if (!m.online && now - m.lastSeen > OFFLINE_GRACE_MS) {
          room.members.delete(id);
          broadcast(room, { t: 'member-leave', id });
        }
      }
      for (const h of room.hazards.filter((h) => now - h.ts >= HAZARD_TTL_MS)) broadcast(room, { t: 'hazard-clear', id: h.id });
      room.hazards = room.hazards.filter((h) => now - h.ts < HAZARD_TTL_MS);
      if (room.emptySince && now - room.emptySince > EMPTY_ROOM_TTL_MS) {
        rooms.delete(code);
        log(`room ${code} expired`);
      }
    }
  }, 15_000);

  return new Promise((resolve, reject) => {
    const ready = () => {
      const addr = (opts.server ?? wss).address();
      const port = typeof addr === 'object' && addr ? addr.port : opts.port ?? 0;
      log(`ride server listening on ${port}`);
      resolve({
        port,
        stats: () => ({ rooms: rooms.size, riders: [...rooms.values()].reduce((n, r) => n + r.sockets.size, 0) }),
        close: () =>
          new Promise<void>((res) => {
            clearInterval(sweep);
            for (const ws of wss.clients) ws.terminate();
            wss.close(() => res());
          }),
      });
    };
    if (opts.server) {
      if (opts.server.listening) ready();
      else opts.server.once('listening', ready);
    } else {
      wss.once('listening', ready);
      wss.once('error', reject);
    }
  });
}
