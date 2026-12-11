# Convoy (React Native)

A React Native (Expo) version of Convoy, the riding companion for motorcycles and cars. It sits beside the Capacitor app, which is still the version that ships, and shares its logic. The files in `src/lib/` are copies of the web app's `src/lib/` and `shared/protocol.ts`.

- **Home**: greeting, "Where to?", ride style (Curvy, Twistiest, Fastest) and shortcuts.
- **Ride**: a MapLibre map with OpenFreeMap tiles (the web app's "Convoy" night look in dark mode, Liberty in light mode). Plan A→B with Photon search and OSRM, using Fastest, Curvy or Twistiest. The route is coloured by twistiness and has a 0–100 score. Slide to ride starts turn-by-turn: expo-location (foreground, plus background while navigating), spoken prompts through expo-speech, automatic rerouting when you go off route, and the screen kept awake.
- **Crew**: create or join a ride on the Convoy ride server, using the same WebSocket protocol as `server/standalone.ts`. You get live rider positions on the map, hazards, regroup, SOS with your location, and chat.
- **Music**: YouTube Music search (InnerTube, called directly with no proxy), liked songs, playlists and recents saved on the phone. Playback uses YouTube's normal embedded player in a WebView, shown in the mini-player above the nav.
- **Garage**: name, vehicle (motorcycle or car), bike, map colour, look (Light, Dark, Match phone), units, voice guidance, position sharing, crew and routing servers, sign out and reset.

## Run it on iOS

You need Xcode, CocoaPods and Node 20 or newer.

```bash
cd convoy-rn
npm install
npx expo run:ios
```

`expo run:ios` generates `ios/`, installs pods, builds a development build, starts Metro and opens the app in the Simulator. To pick a simulator or device, add `--device`. After the first build, `npx expo start` is enough until you add a native module.

To test turn-by-turn in the Simulator, plan a route, slide to ride, then use Features → Location → Freeway Drive (or `xcrun simctl location`).

## Run it on Android

You need Android Studio with an SDK and an emulator, or a phone with USB debugging on.

```bash
cd convoy-rn
npm install
npx expo run:android
```

## Crew server

The crew screen connects to the Convoy ride server (port 41234). From the main project folder:

```bash
npm run server
```

The default address is `ws://localhost:41234`, which works in the iOS Simulator. On a real phone or the Android emulator, change Garage → Crew server to your computer's address, for example `ws://192.168.1.20:41234` (or `ws://10.0.2.2:41234` in the Android emulator). The website's own server works too (`wss://…`).

## Notes

- `ios/` and `android/` are generated (Continuous Native Generation). Configure native settings in `app.json`, not in those folders.
- Expo Go can't run this app because MapLibre is a native module. Use a development build (`expo run:*`).
- Out of scope by decision: a Windows app (use the website), headset or intercom features, and any ad-free or direct-stream YouTube playback.
- Typecheck: `npx tsc --noEmit`. There is no ESLint config yet.
- Fabric (the new architecture) can keep a style key after it's removed from a view's style. Set the reset value explicitly instead of dropping the key. For example, inputs set `letterSpacing: 0`, and the nav only changes `flexGrow` between tabs.
- Tabs use `detachInactiveScreens={false}`, so the root `StatusBar` controls the iOS status bar. Native screens would make it follow the phone and ignore Look → Light/Dark.
- Known gaps: the app icon and splash are still the Expo template's. Android has not been built yet. Spoken prompts can't be heard in the iOS Simulator. Like the web app, chat from a rider who has left shows as "Rider", because the protocol only sends ids.
