import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import WebSocket from 'ws';
import { startRideServer, type RideServerHandle } from '../server/rideServer';
import type { ServerMessage, ClientMessage } from '../shared/protocol';

let srv: RideServerHandle;
beforeAll(async () => {
  srv = await startRideServer({ port: 0, host: '127.0.0.1' });
});
afterAll(async () => srv.close());

class Client {
  ws: WebSocket;
  msgs: ServerMessage[] = [];
  waiters: { pred: (m: ServerMessage) => boolean; res: (m: ServerMessage) => void }[] = [];
  constructor() {
    this.ws = new WebSocket(`ws://127.0.0.1:${srv.port}`);
    this.ws.on('message', (d) => {
      const m = JSON.parse(d.toString());
      this.msgs.push(m);
      this.waiters = this.waiters.filter((w) => (w.pred(m) ? (w.res(m), false) : true));
    });
  }
  open() {
    return new Promise<void>((r) => this.ws.once('open', () => r()));
  }
  send(m: ClientMessage) {
    this.ws.send(JSON.stringify(m));
  }
  next<T extends ServerMessage['t']>(t: T, pred: (m: Extract<ServerMessage, { t: T }>) => boolean = () => true): Promise<Extract<ServerMessage, { t: T }>> {
    const found = this.msgs.find((m) => m.t === t && pred(m as any));
    if (found) {
      this.msgs.splice(this.msgs.indexOf(found), 1);
      return Promise.resolve(found as any);
    }
    return new Promise((res, rej) => {
      const to = setTimeout(() => rej(new Error(`timeout waiting for ${t}`)), 2000);
      this.waiters.push({ pred: (m) => m.t === t && pred(m as any), res: (m) => (clearTimeout(to), this.msgs.splice(this.msgs.indexOf(m), 1), res(m as any)) });
    });
  }
  close() {
    this.ws.close();
  }
}

const member = (name: string) => ({ name, bike: 'Tracer 9', color: '#22aaff' });

describe('ride server', () => {
  it('create/join, positions, chat, hazards, route sharing, roles, signalling', async () => {
    const a = new Client();
    await a.open();
    a.send({ t: 'create', roomName: 'Sunday Alps', member: member('Ana') });
    const wa = await a.next('welcome');
    expect(wa.room.code).toMatch(/^[A-Z2-9]{6}$/);
    expect(wa.room.members[0].role).toBe('leader');

    const b = new Client();
    await b.open();
    b.send({ t: 'join', code: wa.room.code.toLowerCase(), member: member('Ben') });
    const wb = await b.next('welcome');
    expect(wb.room.members.length).toBe(2);
    const joined = await a.next('member-join');
    expect(joined.member.name).toBe('Ben');

    b.send({ t: 'pos', pos: { lat: 46.5, lng: 8.3, speedKmh: 72, heading: 370, accuracy: 5, ts: 0 } });
    const pos = await a.next('pos');
    expect(pos.id).toBe(wb.you);
    expect(pos.pos.heading).toBe(10);

    b.send({ t: 'pos', pos: { lat: 999, lng: 8, speedKmh: 0, heading: 0, accuracy: 1, ts: 0 } });
    b.send({ t: 'chat', text: 'Fuel stop in 10', kind: 'regroup' });
    const chat = await a.next('chat', (m) => m.msg.kind === 'regroup');
    expect(chat.msg.text).toBe('Fuel stop in 10');
    expect(a.msgs.filter((m) => m.t === 'pos').length).toBe(0); // invalid position dropped

    b.send({ t: 'hazard', kind: 'gravel', lat: 46.51, lng: 8.31, note: 'Gravel in hairpin' });
    const hz = await a.next('hazard');
    expect(hz.hazard.kind).toBe('gravel');

    // Only the leader may share a route.
    b.send({ t: 'route', route: { name: 'x', geometry: [[1, 1], [2, 2]], waypoints: [], distanceM: 1, durationS: 1 } });
    expect((await b.next('error')).code).toBe('not-leader');
    a.send({ t: 'route', route: { name: 'Grimsel loop', geometry: [[46.5, 8.3], [46.6, 8.4]], waypoints: [[46.5, 8.3]], distanceM: 120000, durationS: 7200 } });
    expect((await b.next('route')).route.name).toBe('Grimsel loop');

    // Signalling is delivered only to the addressee, tagged with the sender.
    a.send({ t: 'signal', to: wb.you, payload: { kind: 'offer', sdp: 'v=0' } });
    const sig = await b.next('signal');
    expect(sig.from).toBe(wa.you);

    // Leader hands over leadership.
    a.send({ t: 'role', memberId: wb.you, role: 'leader' });
    const up = await b.next('member-update', (m) => m.member.id === wb.you && m.member.role === 'leader');
    expect(up.member.role).toBe('leader');

    // Disconnect keeps the slot (offline) and resume restores it.
    b.close();
    const off = await a.next('member-update', (m) => m.member.id === wb.you && !m.member.online);
    expect(off.member.online).toBe(false);
    const b2 = new Client();
    await b2.open();
    b2.send({ t: 'join', code: wa.room.code, member: member('Ben'), resumeId: wb.you });
    const wb2 = await b2.next('welcome');
    expect(wb2.you).toBe(wb.you);
    expect(wb2.room.members.find((m) => m.id === wb.you)!.role).toBe('leader');

    a.close();
    b2.close();
  });

  it('rejects unknown room codes', async () => {
    const c = new Client();
    await c.open();
    c.send({ t: 'join', code: 'ZZZZZZ', member: member('X') });
    expect((await c.next('error')).code).toBe('no-room');
    c.close();
  });
});
