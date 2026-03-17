# Fair Play - Table Tennis Tournament Manager

A cross-platform mobile app for running fair, organized round-robin table tennis tournaments. Built with Expo/React Native.

## Features

- **Round-Robin Scheduling** — Every player faces every other player once per round (3-8 players)
- **Optimized Match Order** — Uses circle method + greedy reordering to minimize idle wait time on a single table
- **Match Tracking** — Record winners or skip matches (for draws)
- **Infinite Rounds** — After all matches complete, start the next round with a fresh schedule
- **Cumulative Standings** — Track wins/losses across all rounds with win percentage
- **Authentication** — User login with optional backend sync
- **Offline Support** — Local AsyncStorage persistence; syncs to server when authenticated

## Tech Stack

- **Frontend**: Expo SDK 52, React Native 0.76, Expo Router 4
- **Backend**: FastAPI (Python), Uvicorn
- **State**: React Context + AsyncStorage
- **HTTP**: Native fetch API

## Setup

### Prerequisites

- Node.js 18+
- Python 3.10+
- [uv](https://github.com/astral-sh/uv) (optional, for Python)

### Backend

```bash
cd backend
pip install -e .
python main.py
```

The API runs at `http://localhost:8000`.

### Frontend

```bash
cd frontend
npm install
npx expo start
```

- **iOS**: Scan QR code with Expo Go
- **Android**: Scan QR code with Expo Go
- **Web**: Run `npx expo start --web`

## Configuration

The frontend uses environment variables starting with `EXPO_PUBLIC_`.

1. Create a `frontend/.env` file for local development:
   ```env
   EXPO_PUBLIC_API_URL=http://localhost:8000/api
   ```
2. For production, create `frontend/.env.production` with your live backend URL:
   ```env
   EXPO_PUBLIC_API_URL=https://your-api.com/api
   ```

## Deployment (EAS)

This project uses **EAS (Expo Application Services)** for building and deploying.

### 1. Initialize EAS
```bash
cd frontend
npm install -g eas-cli
eas login
npx eas-cli@latest init
```

### 2. Web Deployment
Builds the static web files and hosts them on EAS:
```bash
npx expo export -p web
npx eas-cli@latest deploy --prod
```

### 3. Mobile Deployment (iOS/Android)
Creates a standalone app for the stores:
```bash
# Build for production
npx eas-cli@latest build -p ios --profile production
npx eas-cli@latest build -p android --profile production

# Submit to stores
npx eas-cli@latest submit -p ios
npx eas-cli@latest submit -p android
```

## API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/auth/login` | Authenticate user |
| POST | `/api/auth/logout` | Logout user |
| GET | `/api/auth/me` | Get current user |
| POST | `/api/tournament/save` | Save tournament state |
| GET | `/api/tournament/load` | Load tournament state |
| GET | `/api/health` | Health check |

## Project Structure

```
frontend/
├── app/                  # Expo Router pages
│   ├── _layout.tsx       # Root layout with auth
│   ├── login.tsx        # Login screen
│   └── (tabs)/          # Tab navigation
│       ├── index.tsx    # Matches/schedule
│       └── standings.tsx # Leaderboard
├── context/
│   └── ScheduleContext.tsx  # State management
└── constants/
    └── colors.ts         # Color scheme

backend/
└── main.py              # FastAPI app
```

## Usage

1. **Start the app** — Opens to login screen
2. **Login or Demo** — Enter any email/password or use "Continue with Demo"
3. **Set up players** — Tap the gear icon, choose 3-8 players, customize names
4. **Record matches** — Tap a player to mark them as winner
5. **Next round** — When all matches complete, tap "Start Round X+1"
6. **View standings** — Switch to Standings tab for cumulative stats

## Offline Mode

The app works fully offline using AsyncStorage. When logged in, it attempts to sync state to the backend. If the backend is unavailable, it falls back to local-only mode.
