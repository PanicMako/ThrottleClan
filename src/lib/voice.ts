// App-based group intercom over WebRTC (full mesh, best for up to ~8 riders).
//
// This is what makes Sena, Cardo and any other headset talk to each other:
// each rider's headset is just the computer's audio input/output (Bluetooth
// HFP), and the voice travels between riders over the internet, regardless of
// which brand of mesh/intercom hardware they own.
import type { SignalPayload } from '../../shared/protocol';
import type { GroupClient } from './groupClient';

export type TalkMode = 'ptt' | 'vox' | 'open';

export interface VoiceSettings {
  mode: TalkMode;
  inputDeviceId: string;
  outputDeviceId: string;
  voxThresholdDb: number;
  noiseSuppression: boolean;
  echoCancellation: boolean;
  autoGain: boolean;
  iceServers: RTCIceServer[];
}

export interface PeerInfo {
  id: string;
  state: RTCPeerConnectionState;
  level: number;
  muted: boolean;
  volume: number;
}

export interface VoiceState {
  active: boolean;
  talking: boolean;
  micLevel: number;
  peers: Record<string, PeerInfo>;
  error: string | null;
}

/** Device label patterns for common motorcycle comms (for auto-selecting the headset). */
export const HEADSET_RE =
  /\b(sena|cardo|packtalk|freecom|spirit|smartpac|50s|50r|30k|20s|10s|10c|srl|spider|outrush|impulse|momentum|stryker|interphone|uclear|lexin|fodsports|freedconn|ejeas|midland|bt pro|neotec)\b/i;

interface Peer {
  pc: RTCPeerConnection;
  audio: HTMLAudioElement;
  makingOffer: boolean;
  ignoreOffer: boolean;
  polite: boolean;
  analyser: AnalyserNode | null;
  muted: boolean;
  volume: number;
  pendingIce: RTCIceCandidateInit[];
}

export class VoiceMesh {
  private peers = new Map<string, Peer>();
  private stream: MediaStream | null = null;
  private ctx: AudioContext | null = null;
  private micAnalyser: AnalyserNode | null = null;
  private meterTimer: ReturnType<typeof setInterval> | null = null;
  private voxHangUntil = 0;
  private pttHeld = false;
  private duck = 1;
  private unsubSignal: (() => void) | null = null;
  private listeners = new Set<() => void>();
  settings: VoiceSettings = {
    mode: 'ptt',
    inputDeviceId: '',
    outputDeviceId: '',
    voxThresholdDb: -42,
    noiseSuppression: true,
    echoCancellation: true,
    autoGain: true,
    iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
  };
  state: VoiceState = { active: false, talking: false, micLevel: -100, peers: {}, error: null };

  constructor(private group: GroupClient) {}

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  getState = () => this.state;
  private set(patch: Partial<VoiceState>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((l) => l());
  }
  private publishPeers() {
    const peers: Record<string, PeerInfo> = {};
    for (const [id, p] of this.peers) peers[id] = { id, state: p.pc.connectionState, level: this.state.peers[id]?.level ?? 0, muted: p.muted, volume: p.volume };
    this.set({ peers });
  }

  static async listDevices() {
    const devices = await navigator.mediaDevices.enumerateDevices();
    return {
      inputs: devices.filter((d) => d.kind === 'audioinput'),
      outputs: devices.filter((d) => d.kind === 'audiooutput'),
    };
  }

  /** Pick a likely helmet headset if one is connected. */
  static async detectHeadset(): Promise<{ input?: MediaDeviceInfo; output?: MediaDeviceInfo }> {
    const { inputs, outputs } = await VoiceMesh.listDevices();
    return { input: inputs.find((d) => HEADSET_RE.test(d.label)), output: outputs.find((d) => HEADSET_RE.test(d.label)) };
  }

  async start() {
    if (this.state.active) return;
    try {
      await window.tc?.askMic();
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          deviceId: this.settings.inputDeviceId ? { exact: this.settings.inputDeviceId } : undefined,
          echoCancellation: this.settings.echoCancellation,
          noiseSuppression: this.settings.noiseSuppression,
          autoGainControl: this.settings.autoGain,
          channelCount: 1,
        },
      });
    } catch (e) {
      this.set({ error: `Microphone unavailable: ${(e as Error).message}` });
      return;
    }
    this.ctx = new AudioContext();
    const src = this.ctx.createMediaStreamSource(this.stream);
    this.micAnalyser = this.ctx.createAnalyser();
    this.micAnalyser.fftSize = 1024;
    src.connect(this.micAnalyser);
    this.applyTalk(this.settings.mode === 'open');
    this.unsubSignal = this.group.onSignal((from, p) => this.onSignal(from, p));
    this.meterTimer = setInterval(() => this.meter(), 80);
    this.set({ active: true, error: null });
    this.group.setVoice(true, this.state.talking);
    this.sync();
  }

  stop() {
    this.unsubSignal?.();
    this.unsubSignal = null;
    if (this.meterTimer) clearInterval(this.meterTimer);
    for (const id of [...this.peers.keys()]) this.closePeer(id);
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.ctx?.close().catch(() => {});
    this.ctx = null;
    this.group.setVoice(false, false);
    this.set({ active: false, talking: false, micLevel: -100, peers: {} });
  }

  async restartWithSettings(patch: Partial<VoiceSettings>) {
    this.settings = { ...this.settings, ...patch };
    if (patch.outputDeviceId !== undefined) for (const p of this.peers.values()) this.applySink(p.audio);
    if (this.state.active && (patch.inputDeviceId !== undefined || patch.noiseSuppression !== undefined || patch.echoCancellation !== undefined || patch.autoGain !== undefined)) {
      this.stop();
      await this.start();
    }
    if (patch.mode !== undefined) this.applyTalk(patch.mode === 'open');
  }

  /** Push-to-talk input (keyboard, on-screen button, headset media button). */
  ptt(down: boolean) {
    this.pttHeld = down;
    if (this.settings.mode === 'ptt') this.applyTalk(down);
  }
  togglePtt() {
    this.ptt(!this.pttHeld);
  }

  private applyTalk(talking: boolean) {
    this.stream?.getAudioTracks().forEach((t) => (t.enabled = talking));
    if (talking !== this.state.talking) {
      this.set({ talking });
      if (this.state.active) this.group.setVoice(true, talking);
    }
  }

  /** Lower remote voices while navigation speaks. */
  setDuck(on: boolean) {
    this.duck = on ? 0.25 : 1;
    for (const p of this.peers.values()) p.audio.volume = p.muted ? 0 : p.volume * this.duck;
  }

  setPeerVolume(id: string, volume: number, muted?: boolean) {
    const p = this.peers.get(id);
    if (!p) return;
    p.volume = volume;
    if (muted !== undefined) p.muted = muted;
    p.audio.volume = p.muted ? 0 : p.volume * this.duck;
    this.publishPeers();
  }

  private rms(an: AnalyserNode): number {
    const buf = new Float32Array(an.fftSize);
    an.getFloatTimeDomainData(buf);
    let s = 0;
    for (const v of buf) s += v * v;
    return 20 * Math.log10(Math.sqrt(s / buf.length) + 1e-9);
  }

  private meter() {
    if (!this.micAnalyser) return;
    // Measure the raw mic even when the outgoing track is disabled (VOX needs it).
    const db = this.rms(this.micAnalyser);
    if (this.settings.mode === 'vox') {
      const now = performance.now();
      if (db > this.settings.voxThresholdDb) this.voxHangUntil = now + 900;
      this.applyTalk(now < this.voxHangUntil);
    }
    const peers = { ...this.state.peers };
    let changed = false;
    for (const [id, p] of this.peers) {
      if (!p.analyser || !peers[id]) continue;
      const lvl = Math.max(0, Math.min(1, (this.rms(p.analyser) + 60) / 50));
      if (Math.abs(lvl - peers[id].level) > 0.05) {
        peers[id] = { ...peers[id], level: lvl };
        changed = true;
      }
    }
    this.set(changed ? { micLevel: db, peers } : { micLevel: db });
  }

  /** Reconcile peer connections with the room roster. Call whenever members change. */
  sync() {
    if (!this.state.active) return;
    const room = this.group.state.room;
    const you = this.group.state.you;
    if (!room || !you) return;
    const want = new Set(room.members.filter((m) => m.id !== you && m.online && m.voice).map((m) => m.id));
    for (const id of this.peers.keys()) if (!want.has(id)) this.closePeer(id);
    for (const id of want) if (!this.peers.has(id)) this.createPeer(id, you > id);
  }

  private applySink(audio: HTMLAudioElement) {
    const sinkId = this.settings.outputDeviceId;
    const a = audio as HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> };
    if (a.setSinkId) a.setSinkId(sinkId || '').catch(() => {});
  }

  private createPeer(id: string, polite: boolean): Peer {
    const pc = new RTCPeerConnection({ iceServers: this.settings.iceServers });
    const audio = new Audio();
    audio.autoplay = true;
    this.applySink(audio);
    const peer: Peer = { pc, audio, makingOffer: false, ignoreOffer: false, polite, analyser: null, muted: false, volume: 1, pendingIce: [] };
    this.peers.set(id, peer);

    this.stream?.getTracks().forEach((t) => pc.addTrack(t, this.stream!));
    pc.ontrack = (ev) => {
      const stream = ev.streams[0] ?? new MediaStream([ev.track]);
      audio.srcObject = stream;
      audio.play().catch(() => {});
      if (this.ctx) {
        const an = this.ctx.createAnalyser();
        an.fftSize = 512;
        this.ctx.createMediaStreamSource(stream).connect(an);
        peer.analyser = an;
      }
    };
    pc.onicecandidate = (ev) => this.group.signal(id, { kind: 'ice', candidate: ev.candidate?.toJSON() ?? null });
    // "Perfect negotiation" pattern — handles offer glare between two peers.
    pc.onnegotiationneeded = async () => {
      try {
        peer.makingOffer = true;
        await pc.setLocalDescription();
        this.group.signal(id, { kind: 'offer', sdp: pc.localDescription!.sdp });
      } catch (e) {
        console.warn('negotiation failed', e);
      } finally {
        peer.makingOffer = false;
      }
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed') pc.restartIce();
      this.publishPeers();
    };
    this.publishPeers();
    return peer;
  }

  private closePeer(id: string) {
    const p = this.peers.get(id);
    if (!p) return;
    p.pc.close();
    p.audio.srcObject = null;
    this.peers.delete(id);
    this.publishPeers();
  }

  private async onSignal(from: string, payload: SignalPayload) {
    if (!this.state.active) return;
    const you = this.group.state.you!;
    const peer = this.peers.get(from) ?? this.createPeer(from, you > from);
    const pc = peer.pc;
    try {
      if (payload.kind === 'offer' || payload.kind === 'answer') {
        const collision = payload.kind === 'offer' && (peer.makingOffer || pc.signalingState !== 'stable');
        peer.ignoreOffer = !peer.polite && collision;
        if (peer.ignoreOffer) return;
        await pc.setRemoteDescription({ type: payload.kind, sdp: payload.sdp });
        for (const c of peer.pendingIce.splice(0)) await pc.addIceCandidate(c).catch(() => {});
        if (payload.kind === 'offer') {
          await pc.setLocalDescription();
          this.group.signal(from, { kind: 'answer', sdp: pc.localDescription!.sdp });
        }
      } else if (payload.kind === 'ice') {
        if (!payload.candidate) return;
        if (!pc.remoteDescription) peer.pendingIce.push(payload.candidate);
        else await pc.addIceCandidate(payload.candidate).catch((e) => !peer.ignoreOffer && console.warn(e));
      }
    } catch (e) {
      console.warn('signal error', e);
    }
  }
}
