# Intercom control: what is public (Cardo and Sena)

Survey date: 10 December 2026. Only public, openly licensed sources were used. No leaked keys and no
authentication bypass were involved. Convoy implements these protocols itself from the documented facts and
copies no code from the projects below.

## Summary

| Brand | Public control protocol? | What Convoy supports |
|---|---|---|
| Cardo, newer units (Packtalk Edge / Neo / Pro / Outdoor, Freecom X, Spirit) | **Yes.** CAIP64 over BLE, documented by two independent projects | Full driver: DMC groups, Bluetooth intercom, music sharing, FM radio, volumes, battery, unit / call / DMC state |
| Cardo, older units (Packtalk Bold / Slim, Freecom 1–4, Smartpac) | **Yes.** Classic protocol over RFCOMM channel 12, one project | Driver for the Android RFCOMM bridge and Web Serial |
| Sena (50S / 50R / 30K / SRL / Spider / Outrush…) | **No.** Nothing public was found | Audio, battery (if exposed) and media-button push-to-talk. Controls can be learned from your own capture |

## Sources

### 1. TalkCtrl: `github.com/VoidedKN0X/TalkCtrl` (GPL-3.0)
An open-source Android app for Cardo units. Its `PROTOCOL.md` documents the CAIP64 protocol and marks
each item "verified-in-code" or "needs confirming".
- **Transport:** service `cd007f80-8b0b-11e6-ae22-56b6b6499611`, write `…7f81…`, notify `…7f82…`. BLE-only
  units use service `…7f83…`.
- **Framing:** `[opcode][payload]`. Control events are `30 <event hi> <event lo> <extra len> <extra…>`.
  GET is `00 <count> <type ids>`, SET is `10 <len> <records>`, and config updates from the unit are
  `40 <len> <records>`. Everything is big-endian.
- **Handshake:** `03 00 00` (version), `02` (serial), `04` (name), `01` (speed dial), GET config, then
  subscribe `22 F1 FF 80`.
- **Events:**
  - FM: 0x2000–0x2009.
  - DMC: create, join, add, cancel, delete (0x2100–0x2104), mobile bridge 0x2200, mute 0x2201, bridge 0x2202.
  - Intercom: call A/B/C 0x2250–52, end 0x2253–56, pair 0x2257–5A, stop pairing 0x225B,
    conference 0x225C/D, reset riders 0x225E.
  - Music sharing: 0x2300/01. Speed dial: 0x4005. Factory reset: 0x0555.
- **Notifications:** `51` battery (bit 7 charging, bits 6–0 percent), `50` unit state, `69` music sharing,
  `42` name, `43` serial.
- **Config records:** user config, volumes, capabilities, FM stations, EQ.
- **Firmware:** the update server and GAIA upgrade flow are covered, but out of scope for Convoy.

### 2. Gadgetbridge Cardo driver (AGPL-3.0)
Read at `github.com/Alessio-Olivieri/gadgetbridge-gear-s3`, under `service/devices/cardo/`. Gadgetbridge's
UUID table, `BleNamesResolver`, also lists `cd007f81…` as "Cardo BLE Write". This driver was written
separately from TalkCtrl and **independently confirms**:
- **UUIDs:** the same service, write and notify UUIDs.
- **Handshake:** `03 00 00`, then GET, then subscribe `22 F1 FF 80`. Its service bit masks produce the
  same bytes.
- **Battery `51`:** charging flag in the top bit, then a 7-bit percent.
- **State `50`:** fields read MSB-first, as unit state (8 bits), call direction (2), call state (6),
  FM state (4), preset index (4), station (16) and DMC group state (2). Station is MHz × 100, matching
  TalkCtrl. Its enums give the value names:
  - unit: Start, Standby, Pairing, Call, Music, FM;
  - call: Idle, Establishing, Active, Hold, Waiting, 3-way, Active-no-audio;
  - FM: Idle, Active, Scan ▲/▼, Auto-tune ▲/▼;
  - DMC: Ready, Talk, Mute.
- **FM control:** on `30 20 00 00`, off `30 20 01 00`, seek down/up `02`/`03`, scan `04`/`05`,
  auto-tune `06`, stop `09`, preset `30 20 07 01 n`, frequency `30 20 08 02 hi lo`.
  - Regions: worldwide 87.00–108.00 MHz, Japan 76.00–95.00 MHz.
- **Config records:** sizes and bit layouts agree with TalkCtrl (user config 3 bytes, volumes 6 bytes,
  capabilities 2 bytes, after the type byte).
- **Device name:** it matches the advertised name `UCS LS2`, LS2 helmet comms built on Cardo.

### 3. HelmVox: `github.com/robdi123/helmvox` (MIT)
A voice assistant for Packtalk / Packtalk Bold. Its `PROTOCOL.md` documents the **classic** Cardo protocol
over Bluetooth Classic RFCOMM channel 12:
- **Packet:** `09 <len> <opcode> <data>`.
- **Event:** `09 03 20 <profile> <event> <n params>`.
- **Events:** DMC ⇄ Bluetooth toggle `CB`, DMC mute `F2`, mic `F1`, intercom `9E`/`17`, music share `2D`,
  FM `02`/`03`/`06`/`07`/`BB`, redial.
- **Status:** battery `82 01 …`; settings TLV, where type 0x13 is the intercom mode.
- **Verification:** its author tested the DMC toggle on a Packtalk Bold. This is the only public source
  for the classic protocol.

### 4. Other Cardo projects found
- **`cva68/open-cardo-gateway`:** ESP32 firmware that pairs with a Cardo unit as a Bluetooth HFP audio
  gateway, plus an HCI-log-to-btsnoop tool. It covers audio, not control, and confirms that units accept
  standard HFP.
- **`nicof38/cardo_update`:** a firmware-update workaround for Smartpac. Not relevant to control.

### 5. Sena: nothing public
- **GitHub:** no repository, Gadgetbridge driver, Home Assistant or ESPHome integration, or blog
  write-up documents a Sena BLE control protocol.
- **Hackaday:** the project
  "Reverse Engineering the Sena Firmware" (hackaday.io/project/183686) studies the CSR firmware image.
  It reports that DFU is signed. It has no app protocol and has been inactive for about 4 years.
- **Sena's public pages:** they list only standard profiles (HSP, HFP, A2DP, AVRCP) plus the Sena
  Motorcycles app. MeshON (June 2026) is a hardware bridge, not an API.

The Sena profile therefore stays a catalogue with **no payloads**. The route that works is the app's own
Capture Analyzer:
1. Turn on "Bluetooth HCI snoop log" on an Android phone.
2. Use the Sena Motorcycles app with your headset.
3. Load the log in Intercom → Capture Analyzer and use "Assign to action".

The profile JSON you get can be exported and shared.

## What changed in Convoy (`src/lib/intercom/`)

Confidence tags: **2 sources** means TalkCtrl and Gadgetbridge agree. **1 source** means TalkCtrl only.
Every Cardo profile is still `verified: false`, because nobody has run Convoy itself against a unit yet.

| Item | Confidence |
|---|---|
| UUIDs, handshake, battery / charging, FM on/off/seek/preset/tune (already present) | now **2 sources** |
| New actions: FM scan ▲/▼, auto-tune, stop scan | **2 sources** |
| New status fields from `50`: unit state, call state, call direction, DMC group (Ready / Talking / Muted); fuller FM state names | **2 sources** |
| FM tune range widened to 76.00–108.00 MHz (Japan band) | **2 sources** |
| New actions: end call A/B/C, pair rider B/C, wait to be paired, forget paired riders, phone ↔ DMC bridge | **1 source** |
| Name match for `UCS LS2` | **1 source** (Gadgetbridge) |
| Volumes: read from the `40` config reply, and set intercom, phone, music, FM and prompts volume | **2 sources** |
| GATT explorer now names the four Cardo UUIDs | n/a |

### How volume works
- **Reading:** "Refresh status" sends `00 03 00 02 82`. The unit answers `40 <len>` followed by records:
  `[00][3 bytes]`, `[02][6 bytes]`, `[82][2 bytes]`. These records have no length byte, so the profile
  carries a size table for every record type (`CARDO_RECORD_SIZES`, the same in both sources). A new status
  option, `record` / `recordSizes` / `recordOffset`, walks those records to reach the volume bytes.
- **Writing:** each volume slider sends the whole record back:
  `10 07 02 <id> <standby|intercom> <phone1|phone2> <fm|music1> <music2|under-intercom> <mix>`.
  - The channels you didn't move are filled from the values the unit last reported.
  - Phone and music set both of their slots at once, as Gadgetbridge does.
  - If nothing has been read yet, the app asks you to refresh rather than send guesses.
  - Each slider starts at the headset's current value.
- **Code:** the template language gained `{nib:hi,lo}`, which packs two 4-bit values into one byte.

Tests are in `tests/cardo.test.ts`. They check every new action's bytes against the published sequences and
decode a sample `50` notification field by field.

## Deliberately not added
- **Factory reset (event 0x0555):** destructive, with no place in a riding app.
- **Single-volume write (`[02][id][value]`):** TalkCtrl mentions it, but notes the official app doesn't use
  it, so Convoy writes the whole record instead.
- **The other config bits (language, EQ, noise gate, eco mode…):** they would use the same read-modify-write
  pattern, but a riding app doesn't need them.
- **DMC private chat (opcode 0xDA):** needs sequence numbers and member addresses. TalkCtrl marks it
  "needs confirming".
