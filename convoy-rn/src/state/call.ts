// Crew call: everyone in the crew talks to everyone (WebRTC, full mesh, fine
// for up to ~8 riders). Port of the web app's src/lib/voice.ts using
// react-native-webrtc. The crew server only relays the call setup; the voice
// itself goes phone to phone. Open mic with a mute button: you're riding.
import { useSyncExternalStore } from 'react';
import { RTCPeerConnection, RTCSessionDescription, mediaDevices, type MediaStream } from 'react-native-webrtc';
import type { SignalPayload } from '../lib/protocol';
import { group } from './crew';

export interface CallState {
  active: boolean;
  muted: boolean;
  /** Connection state per rider id. */
  peers: Record<string, string>;
  error: string | null;
}

interface Peer {
  pc: RTCPeerConnection;
  polite: boolean;
  makingOffer: boolean;
  ignoreOffer: boolean;
  pendingIce: any[];
}

// Public STUN finds a direct path for most networks. Some mobile carriers
// (carrier-grade NAT) need a TURN relay; add one here if calls connect on
// Wi-Fi but not on mobile data.
const ICE = [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }];

class CrewCall {
  private peers = new Map<string, Peer>();
  private stream: MediaStream | null = null;
  private unsub: (() => void) | null = null;
  private unsubRoom: (() => void) | null = null;
  private listeners = new Set<() => void>();
  state: CallState = { active: false, muted: false, peers: {}, error: null };

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  getState = () => this.state;
  private set(p: Partial<CallState>) {
    this.state = { ...this.state, ...p };
    this.listeners.forEach((l) => l());
  }
  private publish() {
    const peers: Record<string, string> = {};
    for (const [id, p] of this.peers) peers[id] = String(p.pc.connectionState);
    this.set({ peers });
  }

  async start() {
    if (this.state.active) return;
    if (!group.state.room) return this.set({ error: 'Join a crew first.' });
    try {
      this.stream = (await mediaDevices.getUserMedia({ audio: true, video: false })) as MediaStream;
    } catch {
      return this.set({ error: 'Convoy needs the microphone for crew calls. Allow it in Settings → Convoy.' });
    }
    this.unsub = group.onSignal((from, p) => void this.onSignal(from, p));
    this.unsubRoom = group.subscribe(() => this.sync());
    this.set({ active: true, muted: false, error: null });
    group.setVoice(true, true);
    this.sync();
  }

  stop() {
    this.unsub?.();
    this.unsubRoom?.();
    this.unsub = this.unsubRoom = null;
    for (const id of [...this.peers.keys()]) this.close(id);
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    if (group.state.room) group.setVoice(false, false);
    this.set({ active: false, muted: false, peers: {} });
  }

  toggleMute() {
    const muted = !this.state.muted;
    this.stream?.getAudioTracks().forEach((t) => (t.enabled = !muted));
    this.set({ muted });
    group.setVoice(true, !muted);
  }

  /** Connect to everyone else who's on the call; drop whoever left. */
  private sync() {
    if (!this.state.active) return;
    const room = group.state.room;
    const you = group.state.you;
    if (!room || !you) return this.stop();
    const want = new Set(room.members.filter((m) => m.id !== you && m.online && m.voice).map((m) => m.id));
    for (const id of [...this.peers.keys()]) if (!want.has(id)) this.close(id);
    for (const id of want) if (!this.peers.has(id)) this.create(id, you > id);
  }

  private create(id: string, polite: boolean): Peer {
    const pc = new RTCPeerConnection({ iceServers: ICE });
    const peer: Peer = { pc, polite, makingOffer: false, ignoreOffer: false, pendingIce: [] };
    this.peers.set(id, peer);
    this.stream?.getTracks().forEach((t) => pc.addTrack(t, this.stream!));
    const on = pc as any;
    on.addEventListener('icecandidate', (ev: any) => group.signal(id, { kind: 'ice', candidate: ev.candidate ? ev.candidate.toJSON?.() ?? ev.candidate : null }));
    // "Perfect negotiation": whichever side offers first wins, the polite side yields.
    on.addEventListener('negotiationneeded', async () => {
      try {
        peer.makingOffer = true;
        const offer = await pc.createOffer({});
        await pc.setLocalDescription(offer);
        group.signal(id, { kind: 'offer', sdp: pc.localDescription!.sdp });
      } catch {
        /* retried on the next change */
      } finally {
        peer.makingOffer = false;
      }
    });
    on.addEventListener('connectionstatechange', () => {
      if (pc.connectionState === 'failed') (pc as any).restartIce?.();
      this.publish();
    });
    this.publish();
    return peer;
  }

  private close(id: string) {
    this.peers.get(id)?.pc.close();
    this.peers.delete(id);
    this.publish();
  }

  private async onSignal(from: string, payload: SignalPayload) {
    if (!this.state.active) return;
    const you = group.state.you!;
    const peer = this.peers.get(from) ?? this.create(from, you > from);
    const pc = peer.pc;
    try {
      if (payload.kind === 'offer' || payload.kind === 'answer') {
        const collision = payload.kind === 'offer' && (peer.makingOffer || pc.signalingState !== 'stable');
        peer.ignoreOffer = !peer.polite && collision;
        if (peer.ignoreOffer) return;
        await pc.setRemoteDescription(new RTCSessionDescription({ type: payload.kind, sdp: payload.sdp }));
        for (const c of peer.pendingIce.splice(0)) await pc.addIceCandidate(c).catch(() => {});
        if (payload.kind === 'offer') {
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          group.signal(from, { kind: 'answer', sdp: pc.localDescription!.sdp });
        }
      } else if (payload.kind === 'ice' && payload.candidate) {
        if (!pc.remoteDescription) peer.pendingIce.push(payload.candidate);
        else await pc.addIceCandidate(payload.candidate as any).catch(() => {});
      }
    } catch {
      /* a bad message from one rider shouldn't end the call */
    }
  }
}

export const call = new CrewCall();
export const useCall = () => useSyncExternalStore(call.subscribe, call.getState);
