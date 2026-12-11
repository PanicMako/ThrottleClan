# Convoy

A riding companion for motorcycles and cars: plan a curvy route or a round trip, let it plan breaks, fuel, lunch and hotels for long trips, ride together with your crew, and play free, ad-free music.

It runs as a **website**, an **Android app** and an **iOS app** from one codebase (React + Vite, wrapped with Capacitor for phones). The older Electron desktop build still exists in `electron/` but isn't a target any more.

## What it does

| Area | What you get |
|---|---|
| **Plan a ride** | Works like Google Maps: type *Where to?*, your location is the start, and the route appears. Swap, add stops, or tap the map. Pick the road: Fastest, Curvy or Twistiest, and avoid motorways, tolls or ferries. |
| **Round trip** | Choose how long (1 h, 2 h, ½ day, all day or any km) and a direction, and it finds a loop from where you are. |
| **Long trips** | A few questions: motorcycle or car, *in one go*, *comfortable* or *take it easy*, when you leave, towns you want to sleep in (for example Hyderabad on Vizag → Mumbai) with rest days, what kind of hotel, and how many of you. It plans every day: breaks (every 1 h 45 on a bike, 2 h in a car), fuel before the tank runs low, lunch, and the night stop before dark on a bike, with real pumps, dhabas and hotels from OpenStreetMap and the weather at each stop. |
| **Hotels** | Each night shows a hotel matched to your budget (Budget, Comfort, Premium), other options nearby, and one-tap links to **Google Hotels** (compares prices across sites), **Booking.com**, **Agoda**, **MakeMyTrip** and **OYO**, already searched for that hotel, those dates and your group size. |
| **Riding** | Big turn card, speed, arrival time, spoken directions, rerouting, live traffic (optional TomTom key), and a ride simulator to preview a route. |
| **Crew** | Start a crew, share the code, see everyone on the map, push-to-talk voice, hazards, regroup and SOS. Needs the small ride server in `server/` (run `npm run server`) or any host running it. |
| **Music** | Free, ad-free songs from Audius and the Internet Archive, internet radio, and your own files. Music dips when directions or the crew talk. |
| **Garage** | Your bike or car, and the settings people change most as simple rows: Look (Light, Dark, Auto), break interval, location sharing, spoken directions, units. Everything else is under *All settings*. |
| **Maps** | Free OpenFreeMap maps that follow light and dark mode, Bright, Topo, or **Google Maps** drawn in Convoy's colours if you add your own key. |

## Run it

You need Node 20 or newer.

```bash
npm install
```

```bash
npm run dev
```

The dev server runs at http://localhost:5199.

```bash
npm test
```

## Build

**Website (recommended: with its server).** One Node process serves the website, the YouTube Music search hop and crew rides, all on one address. The website connects to crew rides on the address it was opened from, so nobody has to type a server address. Open it in any browser on Windows, Mac, Linux or a phone, and it can be added to the home screen.

```bash
npm run site
```

That builds everything and starts on port 41234; set `PORT` to change it. To put it online, use any host that runs Node or Docker (Render, Railway, Fly.io, a VPS) with the included `Dockerfile`:

```bash
docker build -t convoy . && docker run -p 8080:8080 convoy
```

Serve it over HTTPS (those hosts do it for you): browsers only share location and the microphone with secure sites. `/health` returns JSON for uptime checks.

**Crew server on Render (free).** `render.yaml` is a one-click blueprint: Render dashboard → New → Blueprint → pick this repository. You get an address like `https://convoy-crew.onrender.com`; put `wss://convoy-crew.onrender.com` in each rider's app (Garage → Servers → Crew server) and everyone with the same crew code finds each other, chats and can join the crew call. The free plan sleeps after 15 idle minutes and takes about a minute to wake.

**Website on Vercel.** `vercel.json` and `api/ytm.ts` deploy the static site with YouTube Music search as a Vercel function. Vercel can't keep crew connections open, so crews and calls on the Vercel site need the crew server above.

**Website (static only).** `npm run web` writes a plain static site to `dist/` for Netlify, Vercel, Cloudflare Pages or S3. Maps, planning, trips and the profile all work, but YouTube Music search and crew rides need the server above.

```bash
npm run web
```

**Android.** Needs JDK 21 and the Android SDK; set `JAVA_HOME` and `ANDROID_HOME`. The APK is written to `android/app/build/outputs/apk/debug/app-debug.apk`.

```bash
npm run android
```

**iOS.** Needs Xcode. This opens the project in Xcode, where you pick a simulator or your iPhone and press Run.

```bash
npm run ios
```

## Optional keys

Both keys stay on the device and are entered in **Garage → All settings**.

- **TomTom** (free developer tier): live traffic colours and traffic-aware arrival times.
- **Google Maps Platform** with the *Map Tiles API* turned on: the Google map option. Google has a free monthly quota and bills past it, and its terms require showing Google's attribution.

## Data sources

OpenStreetMap via OpenFreeMap (maps), OSRM (routing), Photon (search and places), Overpass (fallback places), Open-Meteo (weather), AWS Terrain Tiles (hill shading), Audius and the Internet Archive (music), Radio Browser (radio).

## Limits worth knowing

- **Hotel prices and booking** happen on the booking sites. Booking.com, Agoda, MakeMyTrip and OYO only give their booking APIs to approved partners, so Convoy opens their search pages with your dates instead. If you get partner access, `src/lib/hotels.ts` is where an API would plug in.
- **Hotel budget tiers** are inferred from the hotel's star rating, brand and type in OpenStreetMap, which is a good hint, not a guarantee. In India "hotel" often means a restaurant, so obvious eateries are filtered out.
- **Photos** in `public/img/` are stand-ins from Wikimedia Commons (credited in the design board). Replace them with your own (see `docs/IMAGE_PROMPTS.md`) before a public release.
- **Spotify:** connect your Spotify account (Music → Library, or Settings) to bring in your playlists and liked songs. Each song plays from YouTube Music, matched by title, artist and length, as in [Melo](https://github.com/aarush-io/melo). Spotify needs your own free developer app (the setup card walks through it; its owner needs Premium, and up to 5 friends can be added). In the phone apps, sign-in returns through the `convoy://spotify-callback` link, so add that as a second Redirect URI.
- **Headsets:** music and crew voice play through any Bluetooth earphones or helmet headset paired to the phone. The app doesn't control intercom hardware (Sena, Cardo).
- **Free public services** (OSRM, Photon, Overpass) have rate limits. For heavy use, run your own or point the app at another server in settings.
