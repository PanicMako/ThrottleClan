// Copied from the Convoy web app (src/lib or shared/). Keep in sync by hand.
// Wire protocol shared by the desktop client and the ride server.
// Every message is a JSON object with a `t` (type) discriminator.

export type LatLng = [number, number];

export interface MemberInfo {
  id: string;
  name: string;
  bike: string;
  color: string;
  /** Intercom headset in use, e.g. "Sena 50S" — purely informational for the group. */
  headset?: string;
  role: 'leader' | 'rider' | 'sweep';
  joinedAt: number;
}

export interface MemberPosition {
  lat: number;
  lng: number;
  speedKmh: number | null;
  heading: number | null;
  accuracy: number | null;
  ts: number;
}

export interface MemberState extends MemberInfo {
  position: MemberPosition | null;
  talking: boolean;
  voice: boolean;
  online: boolean;
  lastSeen: number;
}

export type HazardKind = 'police' | 'debris' | 'gravel' | 'accident' | 'roadworks' | 'fuel' | 'stop' | 'other';

export interface Hazard {
  id: string;
  kind: HazardKind;
  lat: number;
  lng: number;
  note: string;
  by: string;
  ts: number;
}

export interface ChatMessage {
  id: string;
  from: string;
  text: string;
  ts: number;
  kind: 'chat' | 'system' | 'regroup' | 'sos';
}

export interface SharedRoute {
  name: string;
  geometry: LatLng[];
  waypoints: LatLng[];
  distanceM: number;
  durationS: number;
  sharedBy: string;
  ts: number;
}

export interface RoomSnapshot {
  code: string;
  name: string;
  members: MemberState[];
  hazards: Hazard[];
  chat: ChatMessage[];
  route: SharedRoute | null;
}

export type SignalPayload =
  | { kind: 'offer'; sdp: string }
  | { kind: 'answer'; sdp: string }
  | { kind: 'ice'; candidate: unknown };

// ---------- client -> server ----------
export type ClientMessage =
  | { t: 'create'; roomName: string; member: Omit<MemberInfo, 'id' | 'role' | 'joinedAt'> }
  | { t: 'join'; code: string; member: Omit<MemberInfo, 'id' | 'role' | 'joinedAt'>; resumeId?: string }
  | { t: 'leave' }
  | { t: 'pos'; pos: MemberPosition }
  | { t: 'chat'; text: string; kind?: 'chat' | 'regroup' | 'sos' }
  | { t: 'hazard'; kind: HazardKind; lat: number; lng: number; note?: string }
  | { t: 'hazard-clear'; id: string }
  | { t: 'route'; route: Omit<SharedRoute, 'sharedBy' | 'ts'> }
  | { t: 'role'; memberId: string; role: MemberInfo['role'] }
  | { t: 'voice'; enabled: boolean; talking: boolean }
  | { t: 'signal'; to: string; payload: SignalPayload }
  | { t: 'ping'; ts: number };

// ---------- server -> client ----------
export type ServerMessage =
  | { t: 'welcome'; you: string; room: RoomSnapshot }
  | { t: 'error'; code: string; message: string }
  | { t: 'member-join'; member: MemberState }
  | { t: 'member-update'; member: MemberState }
  | { t: 'member-leave'; id: string }
  | { t: 'pos'; id: string; pos: MemberPosition }
  | { t: 'chat'; msg: ChatMessage }
  | { t: 'hazard'; hazard: Hazard }
  | { t: 'hazard-clear'; id: string }
  | { t: 'route'; route: SharedRoute }
  | { t: 'voice'; id: string; enabled: boolean; talking: boolean }
  | { t: 'signal'; from: string; payload: SignalPayload }
  | { t: 'pong'; ts: number; serverTs: number };

export const DEFAULT_SERVER_PORT = 41234;
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const MAX_MEMBERS_PER_ROOM = 24;
export const MAX_CHAT_HISTORY = 200;
