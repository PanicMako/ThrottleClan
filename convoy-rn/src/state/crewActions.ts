// Crew actions and alerts (after the web app's src/state/controller.ts):
// SOS with position, hazards at your position, spoken alerts for the crew.
import * as Location from 'expo-location';
import { Linking, Platform } from 'react-native';
import { group } from './crew';
import { getState, toast } from './store';
import { speak } from './ride';
import type { HazardKind } from '../lib/protocol';
import type { LatLng } from '../lib/geo';

let wired = false;
export function wireCrewEvents() {
  if (wired) return;
  wired = true;
  group.onEvent((m) => {
    const you = group.state.you;
    const nameOf = (id: string) => group.state.room?.members.find((x) => x.id === id)?.name ?? 'A rider';
    if (m.t === 'chat' && m.msg.from !== you) {
      if (m.msg.kind === 'sos') {
        speak(`Emergency from ${nameOf(m.msg.from)}. ${m.msg.text}`, true);
        toast(`🚨 SOS from ${nameOf(m.msg.from)}: ${m.msg.text}`, 'bad');
      } else if (m.msg.kind === 'regroup') {
        speak(`${nameOf(m.msg.from)} asks to regroup. ${m.msg.text}`);
        toast(`⟲ Regroup: ${m.msg.text}`);
      }
    }
    if (m.t === 'hazard' && m.hazard.by !== you) {
      toast(`⚠ ${nameOf(m.hazard.by)} reported ${m.hazard.kind}`);
      speak(`${nameOf(m.hazard.by)} reported ${m.hazard.kind} ahead`);
    }
    if (m.t === 'member-join' && m.member.id !== you) speak(`${m.member.name} joined the ride`);
  });
}

async function position(): Promise<LatLng | null> {
  const f = getState().fix;
  if (f) return [f.lat, f.lng];
  try {
    const l = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
    return [l.coords.latitude, l.coords.longitude];
  } catch {
    return null;
  }
}

/** SOS always tries to carry a position: the live fix, else a one-shot reading. */
export async function sendSos() {
  const p = await position();
  if (p) {
    group.chat(`Needs help at ${p[0].toFixed(5)}, ${p[1].toFixed(5)}`, 'sos');
    toast('SOS sent with your location', 'ok');
  } else {
    group.chat('Needs help (location is off)', 'sos');
    toast('SOS sent, but without your location. Turn on location so your crew can find you.', 'bad');
  }
}

export async function reportHazard(kind: HazardKind) {
  const p = await position();
  if (!p) return toast('Turn on location to report a hazard where you are', 'bad');
  group.hazard(kind, p[0], p[1]);
  toast('Hazard shared with the crew', 'ok');
}

/** Where an SOS came from: the coordinates in it, else the rider's last shared position. */
export function sosPoint(text: string, from: string): LatLng | null {
  const m = /(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)/.exec(text);
  if (m) return [Number(m[1]), Number(m[2])];
  const pos = group.state.room?.members.find((x) => x.id === from)?.position;
  return pos ? [pos.lat, pos.lng] : null;
}

/** Open a point in the phone's maps app (for riding to an SOS). */
export function openInMaps(p: LatLng, label: string) {
  const q = `${p[0]},${p[1]}`;
  const url = Platform.OS === 'ios' ? `http://maps.apple.com/?ll=${q}&q=${encodeURIComponent(label)}` : `geo:${q}?q=${q}(${encodeURIComponent(label)})`;
  void Linking.openURL(url);
}
