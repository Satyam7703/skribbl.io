# Drawly

**Draw a clue. Guess the word. Race the clock.**

Drawly is a real-time multiplayer drawing and word-guessing game. Play a quick
public match or create a private room and invite friends. The app is built with
React, TypeScript, Express, and Socket.IO.

## Features

- Quick play with public matchmaking, plus private rooms with shareable codes
- Live drawing canvas, chat-based guesses, turn timers, scoring, and leaderboard
- Room settings for player count, rounds, drawing time, hints, word count, and
  game mode
- English and Hindi word banks, word categories, and optional custom word lists
- Normal, Hidden, and Combination game modes
- Customizable avatar face, including skin, eyes, and mouth
- Spectator mode for watching an active game without taking a player slot
- Drawing reactions, last-round replay, and room moderation tools
- In-game background music, sound effects, and a volume control
- Responsive layouts for desktop and mobile

## How to play

1. Choose a name and customize your avatar.
2. Select **Play** to find a public match, or create/join a private room.
3. When it is your turn to draw, choose a word and illustrate it on the canvas.
4. Guess the drawing in chat before the timer runs out.
5. Earn points for correct guesses and drawing; the player with the highest
   score at the end wins.

## Run locally

### Requirements

- Node.js **20.19+** or **22.12+**
- npm

Clone the repository and install the frontend and backend dependencies:

```powershell
git clone https://github.com/Satyam7703/skribbl.io.git
cd skribbl.io
npm ci --prefix backend
npm ci --prefix frontend
```

Start the backend and frontend in **separate terminals**:

```powershell
npm run dev --prefix backend
```

```powershell
npm run dev --prefix frontend
```

Open the Vite URL shown in the frontend terminal (by default,
`http://localhost:5173`). The frontend connects to the backend at
`http://localhost:5000` during development.

### Environment variables

| Variable | Used by | Default | Purpose |
| --- | --- | --- | --- |
| `PORT` | Backend | `5000` | Port for the Express and Socket.IO server. |
| `VITE_SOCKET_URL` | Frontend | `http://localhost:5000` in development; current origin in production | Socket.IO server URL when the frontend and backend use different origins. |

For example, to point the frontend at a different backend, set
`VITE_SOCKET_URL` in a frontend environment file before starting or building
the frontend. Vite variables are included in the browser bundle, so do not put
secrets in them.

## Project structure

```text
.
├── backend/
│   ├── game/          # Game session logic and English/Hindi word bank
│   ├── rooms/         # Room and player models
│   ├── test/          # Backend tests
│   └── server.js      # Express server and Socket.IO game events
├── frontend/
│   └── src/
│       ├── components/
│       ├── pages/     # Lobby and game screens
│       ├── App.tsx    # Home page and room entry flows
│       └── socket.ts  # Socket.IO client configuration
└── render.yaml        # Render Blueprint deployment configuration
```

The frontend uses Vite while developing. For a production build, Express serves
the generated `frontend/dist` files when they are present. The backend also
exposes `GET /healthz` for deployment health checks.

## Available commands

| Command | Description |
| --- | --- |
| `npm run dev --prefix frontend` | Start the Vite development server. |
| `npm run build --prefix frontend` | Type-check and build the frontend. |
| `npm run lint --prefix frontend` | Run the frontend linter. |
| `npm run preview --prefix frontend` | Preview the built frontend locally. |
| `npm run dev --prefix backend` | Start the backend with automatic reloads. |
| `npm start --prefix backend` | Start the backend for production. |
| `npm test --prefix backend` | Run the backend test suite. |

## Deploy to Render

The repository includes a Render Blueprint in [`render.yaml`](./render.yaml).
To deploy:

1. Push the repository to a Git provider supported by Render.
2. In Render, create a **Blueprint** and select this repository.
3. Review the `drawly` web service and deploy it.
4. Open the service URL provided by Render.

The Blueprint installs both applications, builds the frontend, starts the
backend, and uses `/healthz` as its health check. In production, the frontend
and Socket.IO connect through the same origin.

## Current limitations

Room and game state are held in the backend process's memory. Restarting or
redeploying the server ends active rooms, and running multiple backend instances
is not supported without shared storage and Socket.IO coordination. Render's
free plan may also spin down after inactivity.

## Validation

Run the frontend checks and backend tests with:

```powershell
npm run build --prefix frontend
npm run lint --prefix frontend
npm test --prefix backend
node --check backend\server.js
```
