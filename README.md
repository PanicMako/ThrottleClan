# ThrottleClan 🏍️

A cross-platform mobile app for motorcycle riders — plan trips anywhere in the world, build communities, and ride together.

## Features

### 🌍 Global Route Planning
Custom route generation using **OSRM** (Open Source Routing Machine) — works worldwide without Google Maps restrictions. Choose from:
- **Fastest** — shortest time
- **Winding** — curvy roads
- **Twisty** — maximum corners

### 👥 Communities (Reddit-like)
Create and join riding communities. Each community has:
- Discussions / posts with comments
- Ride events with RSVPs
- Member roles (admin / mod / member)

### 🚴 Ride Events
Organize group rides:
- Set date, time, start/end locations, difficulty
- Participants can join / leave / mark interest
- **Live location tracking** via Socket.IO during rides

### ✅ Smart Trip Checklists
Auto-generated checklists based on countries the trip passes through:
- **Documents**: Passport, IDP, bike registration, insurance
- **Gear**: Helmet, jacket, gloves, rain gear, first aid kit
- **Permits/Visa**: Border permits, national park entries, vehicle import
- **Emergency**: Local police, ambulance, embassy, roadside assistance
- **Road Rules**: Drive side, tolls, speed limits, helmet laws

### 📍 GPX Import
Import existing routes from GPX files.

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Frontend | React Native + Expo SDK 54 |
| Backend | Node.js + Express 5 + TypeScript |
| Database | SQLite + Prisma ORM |
| Routing | OSRM (Open Source Routing Machine) |
| Auth | JWT (bcrypt + jsonwebtoken) |
| Live Tracking | Socket.IO |
| Maps | react-native-maps + Photon geocoding |
| Icons | lucide-react-native |
| Fonts | Open Sans (expo-google-fonts) |

## Project Structure

```
ThrottleClan/
├── api/                    # Backend
│   ├── src/
│   │   ├── index.ts        # Server entry (Express + Socket.IO)
│   │   ├── seed.ts         # Database seeder
│   │   ├── db/prisma.ts    # Prisma client
│   │   ├── middleware/auth.ts  # JWT middleware
│   │   └── routes/         # API route modules
│   │       ├── auth.ts         # Login, Register, Me
│   │       ├── communities.ts  # CRUD + join/leave
│   │       ├── posts.ts        # Posts + comments
│   │       ├── rides.ts        # Rides + tracking
│   │       ├── trips.ts        # Saved trips + checklists
│   │       ├── countries.ts    # Country info
│   │       └── routing.ts      # OSRM route generation
│   ├── prisma/schema.prisma
│   └── .env
└── app/                    # Frontend (React Native / Expo)
    ├── App.tsx             # Navigation setup
    └── src/
        ├── screens/
        │   ├── LoginScreen.tsx
        │   ├── RegisterScreen.tsx
        │   ├── MapScreen.tsx
        │   ├── PlanTripScreen.tsx
        │   ├── CommunityScreen.tsx
        │   ├── CommunityDetailScreen.tsx
        │   ├── RideDetailScreen.tsx
        │   ├── ChecklistScreen.tsx
        │   └── SettingsScreen.tsx
        ├── components/
        │   ├── AnimatedButton.tsx
        │   └── CustomText.tsx
        ├── context/
        │   └── ThemeContext.tsx
        └── services/
            └── api.ts
```

## Quick Start

### Prerequisites
- Node.js 18+
- Expo Go app on your phone (or an emulator)

### 1. Backend

```bash
cd api
cp .env .env.local        # Edit if needed
npm install
npx prisma generate
npx prisma db push
npx ts-node src/seed.ts   # Seed sample data
npx ts-node src/index.ts  # Starts on port 3000
```

### 2. Frontend

```bash
cd app
npm install
npx expo start            # Scan QR with Expo Go
```

> If running on a physical device, update `API_URL` in `app/src/services/api.ts` to your computer's local IP.

## Seed Data

| User | Email | Password |
|------|-------|----------|
| RiderX | riderx@example.com | password123 |
| MotoNomad | nomad@example.com | password123 |

**Seed includes**: 3 communities, 4 posts, 2 rides, 1 sample trip, country info for India/Nepal/Thailand/Vietnam.

## API Endpoints

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| POST | /api/auth/register | No | Create account |
| POST | /api/auth/login | No | Login |
| GET | /api/auth/me | Yes | Current user |
| GET | /api/communities | Yes | List communities |
| POST | /api/communities | Yes | Create community |
| GET | /api/communities/:id | Yes | Community detail |
| POST | /api/communities/:id/join | Yes | Join community |
| POST | /api/communities/:id/leave | Yes | Leave community |
| GET | /api/posts | Yes | List posts |
| POST | /api/posts | Yes | Create post |
| GET | /api/posts/:id/comments | Yes | Get comments |
| POST | /api/posts/:id/comments | Yes | Add comment |
| GET | /api/rides | Yes | List rides |
| POST | /api/rides | Yes | Create ride |
| GET | /api/rides/:id | Yes | Ride detail |
| POST | /api/rides/:id/join | Yes | Join ride |
| POST | /api/rides/:id/leave | Yes | Leave ride |
| POST | /api/rides/:id/tracking | Yes | Update location |
| GET | /api/rides/:id/tracking | Yes | Get locations |
| GET | /api/trips | Yes | List my trips |
| POST | /api/trips | Yes | Create trip |
| GET | /api/trips/:id | Yes | Trip detail |
| PUT | /api/trips/:id/checklist | Yes | Update checklist |
| DELETE | /api/trips/:id | Yes | Delete trip |
| GET | /api/countries | Yes | List countries |
| GET | /api/countries/:code | Yes | Country info |
| POST | /api/routing/route | Yes | Generate route |

## Unique Value Proposition

Unlike Google Maps which has restricted routing in many countries, **ThrottleClan** uses OSRM to generate motorcycle routes **anywhere in the world**. Combined with per-country smart checklists (documents, gear, permits, emergency contacts, road rules), it's the ultimate companion for international motorcycle travel.

## License

MIT
