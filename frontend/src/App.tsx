import Game from "./pages/Game";
import { useEffect, useState } from "react";
import { Routes, Route, useNavigate, useSearchParams } from "react-router-dom";
import Lobby from "./pages/Lobby";
import AvatarFace from "./components/AvatarFace";
import {
  AVATAR_EYES,
  AVATAR_MOUTHS,
  AVATAR_SKINS,
  createAvatar
} from "./components/avatar";
import "./App.css";
import socket from "./socket";

const howToPlaySteps = [
  { title: "Choose a word", caption: "When it's your turn, choose one of the words." },
  { title: "Draw it", caption: "Draw clues on the canvas without writing the word." },
  { title: "Make a guess", caption: "Watch the drawing and guess in the chat." },
  { title: "Earn points", caption: "Guess quickly to earn more points." },
  { title: "Win the game", caption: "The player with the most points wins!" }
];

function HowToPlayAnimation() {
  const [activeStep, setActiveStep] = useState(0);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const timer = window.setTimeout(
      () => setActiveStep(step => (step + 1) % howToPlaySteps.length),
      4500
    );

    return () => window.clearTimeout(timer);
  }, [activeStep]);

  return (
    <div className="howto-animation">
      <p className="howto-art-heading">{howToPlaySteps[activeStep].title}</p>
      <svg
        className="howto-board"
        viewBox="0 0 320 230"
        role="img"
        aria-label={`How to play: ${howToPlaySteps[activeStep].caption}`}
      >
        <g className="howto-scene" key={activeStep}>
          {activeStep === 0 && (
            <g className="howto-choose-scene">
              <rect className="howto-word-option" x="28" y="70" width="264" height="35" rx="5" />
              <text className="howto-word-text" x="160" y="94" textAnchor="middle">APPLE</text>
              <rect className="howto-word-option selected" x="28" y="115" width="264" height="35" rx="5" />
              <text className="howto-word-text" x="160" y="139" textAnchor="middle">HOUSE</text>
              <rect className="howto-word-option" x="28" y="160" width="264" height="35" rx="5" />
              <text className="howto-word-text" x="160" y="184" textAnchor="middle">BICYCLE</text>
              <path className="howto-pointer" d="m220 128 8 34 8-9 9 12 7-5-10-12 12-2z" />
            </g>
          )}
          {activeStep === 1 && (
            <g className="howto-draw-scene">
              <path className="howto-ink howto-draw-line" pathLength={1} d="m61 133 99-78 99 78M82 120v78h157v-78M144 198v-48h34v48M104 139h28v27h-28zM188 139h28v27h-28z" />
              <path className="howto-pencil" d="m235 64 18 18-12 12-18-18zM223 76l-8 22 22-8" />
            </g>
          )}
          {activeStep === 2 && (
            <g className="howto-guess-scene">
              <path className="howto-ink" d="m25 157 66-52 66 52M40 145v54h102v-54M77 199v-32h23v32" />
              <path className="howto-chat-bubble" d="M178 63h105v57h-42l-20 17v-17h-43z" />
              <text className="howto-chat-text" x="230" y="98" textAnchor="middle">HOUSE?</text>
              <circle className="howto-thought-dot" cx="188" cy="151" r="5" />
              <circle className="howto-thought-dot" cx="176" cy="166" r="3" />
            </g>
          )}
          {activeStep === 3 && (
            <g className="howto-score-scene">
              <path className="howto-ink" d="m26 157 61-48 61 48M40 146v53h94v-53M77 199v-30h21v30" />
              <path className="howto-chat-bubble" d="M166 68h124v62h-49l-19 17v-17h-56z" />
              <text className="howto-chat-text" x="228" y="106" textAnchor="middle">HOUSE!</text>
              <circle className="howto-score-badge" cx="242" cy="181" r="25" />
              <text className="howto-score-text" x="242" y="186" textAnchor="middle">+100</text>
            </g>
          )}
          {activeStep === 4 && (
            <g className="howto-win-scene">
              <circle className="howto-character-head" cx="160" cy="79" r="18" />
              <path className="howto-ink" d="M149 77h1m19 0h1m-17 10q7 7 14 0M160 98v57m0-42-30-25m30 25 29-30m-29 72-27 37m27-37 28 37M74 199h174" />
              <path className="howto-winner-star" d="m225 55 6 13 14 1-10 9 3 14-13-7-12 7 3-14-10-9 14-1z" />
            </g>
          )}
        </g>
      </svg>
      <p className="howto-description">{howToPlaySteps[activeStep].caption}</p>
      <div className="howto-pagination" role="group" aria-label="How to play steps">
        {howToPlaySteps.map((step, index) => (
          <button
            className={`howto-dot${activeStep === index ? " active" : ""}`}
            key={step.title}
            type="button"
            aria-label={`Show step ${index + 1}: ${step.title}`}
            aria-pressed={activeStep === index}
            onClick={() => setActiveStep(index)}
          />
        ))}
      </div>
    </div>
  );
}

function HomePage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [name, setName] = useState("");
  const [skinIndex, setSkinIndex] = useState(0);
  const [eyeIndex, setEyeIndex] = useState(0);
  const [mouthIndex, setMouthIndex] = useState(0);
  const [language, setLanguage] = useState("English");
  const [roomCode, setRoomCode] = useState(
    () => searchParams.get("room")?.trim().toUpperCase() || ""
  );
  const [loading, setLoading] = useState(false);
  const avatar = createAvatar(skinIndex, eyeIndex, mouthIndex);
  const paradeAvatars = [
    createAvatar(1, 0, 0),
    createAvatar(2, 1, 1),
    createAvatar(3, 2, 0),
    createAvatar(4, 0, 2),
    createAvatar(5, 1, 0),
    createAvatar(0, 2, 1),
    createAvatar(2, 0, 1),
    createAvatar(5, 2, 2)
  ];

  const createRoom = () => {
    if (!name.trim()) {
      alert("Please enter your nickname!");
      return;
    }

    setLoading(true);

    socket.emit(
      "create_room",
      {
        name: name.trim(),
        avatar,
        language
      },
      (response: any) => {
        setLoading(false);

        if (!response?.success) {
          alert(response?.message || "Unable to create room.");
          return;
        }

        navigate(`/lobby/${response.roomCode}`, {
          state: {
            room: response.room,
            playerName: name.trim(),
            avatar,
            language
          }
        });
      }
    );
  };

  const quickPlay = () => {
    if (!name.trim()) {
      alert("Please enter your nickname!");
      return;
    }

    setLoading(true);

    socket.emit(
      "quick_play",
      {
        name: name.trim(),
        avatar
      },
      (response: any) => {
        setLoading(false);

        if (!response?.success) {
          alert(response?.message || "Unable to find a game.");
          return;
        }

        const liveStatuses = ["starting", "choosing", "playing", "round_over"];
        const destination = liveStatuses.includes(response.room?.status)
          ? `/game/${response.roomCode}`
          : `/lobby/${response.roomCode}`;

        navigate(destination, {
          state: {
            room: response.room,
            playerName: name.trim(),
            avatar,
            language
          }
        });
      }
    );
  };

  const joinRoom = (spectate = false) => {
    if (!name.trim()) {
      alert("Please enter your nickname!");
      return;
    }

    if (!roomCode.trim()) {
      alert("Please enter room code!");
      return;
    }

    setLoading(true);

    socket.emit(
      spectate ? "join_spectator" : "join_room",
      {
        roomCode: roomCode.trim().toUpperCase(),
        name: name.trim(),
        avatar
      },
      (response: any) => {
        setLoading(false);

        if (!response?.success) {
          alert(response?.message || "Unable to join room.");
          return;
        }

        const liveStatuses = ["starting", "choosing", "playing", "round_over"];
        const destination = spectate && liveStatuses.includes(response.room?.status)
          ? `/game/${response.roomCode}`
          : `/lobby/${response.roomCode}`;
        navigate(destination, {
          state: {
            room: response.room,
            playerName: name.trim(),
            avatar,
            language,
            isSpectator: spectate
          }
        });
      }
    );
  };

  const randomizeAvatar = () => {
    setSkinIndex(Math.floor(Math.random() * AVATAR_SKINS.length));
    setEyeIndex(Math.floor(Math.random() * AVATAR_EYES.length));
    setMouthIndex(Math.floor(Math.random() * AVATAR_MOUTHS.length));
  };

  return (
    <div className="home-page">
      <svg className="home-doodles" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <defs>
          <pattern id="drawly-doodle-pattern" width="210" height="150" patternUnits="userSpaceOnUse">
            <g fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
              <path d="M22 23c7-12 14 12 21 0s14 12 21 0M31 54l8-10 8 10-8 10z" />
              <circle cx="105" cy="34" r="13" />
              <path d="M101 34h8m-4-4v8M162 20l5 10 11 2-8 8 2 11-10-5-10 5 2-11-8-8 11-2z" />
              <path d="M22 117c8-10 20-10 28 0m-14-14v28m-13-8h26M96 106h22l-3 29H99zM101 100h12M151 115q12-13 24 0v15h-24z" />
              <path d="M154 130h19m-9-26v12m-5-7 5 7 5-7" />
            </g>
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#drawly-doodle-pattern)" />
      </svg>

      <main className="home-shell">
        <header className="home-masthead">
          <div className="home-logo" aria-label="skribbl.io">
            <span className="home-logo-word">
              {"skribbl.io".split("").map((letter, index) => (
                <span key={`${letter}-${index}`} style={{ animationDelay: `${index * 90}ms` }}>
                  {letter}
                </span>
              ))}
            </span>
            <svg className="home-logo-pencil" viewBox="0 0 40 72" aria-hidden="true">
              <path d="M13 11h14v42l-7 15-7-15z" />
              <path d="M13 11 20 3l7 8M13 18h14M13 49h14" />
            </svg>
          </div>

          <div className="avatar-parade" aria-hidden="true">
            {paradeAvatars.map((sample, index) => (
              <span className="parade-avatar" key={sample} style={{ animationDelay: `${index * 90}ms` }}>
                <AvatarFace avatar={sample} size={70} />
              </span>
            ))}
          </div>
        </header>

        <section className="home-card">
          <div className="home-player-fields">
            <label className="home-field">
              <span>Nickname</span>
              <input
                type="text"
                aria-label="Nickname"
                placeholder="Nickname"
                maxLength={15}
                value={name}
                onChange={event => setName(event.target.value)}
                autoComplete="nickname"
              />
            </label>

            <label className="home-field home-language-field">
              <span>Language</span>
              <select
                aria-label="Language"
                value={language}
                onChange={event => setLanguage(event.target.value)}
              >
                <option value="English">English</option>
                <option value="Hindi">Hindi</option>
              </select>
            </label>
          </div>

          <section className="home-avatar-picker" aria-label="Customize your avatar">
            <div className="home-arrow-column" aria-label="Face color, eyes, and expression">
              <button
                className="home-avatar-arrow"
                onClick={() => setSkinIndex(index => (index - 1 + AVATAR_SKINS.length) % AVATAR_SKINS.length)}
                type="button"
                aria-label="Previous face color"
              >
                ‹
              </button>
              <button
                className="home-avatar-arrow"
                onClick={() => setEyeIndex(index => (index - 1 + AVATAR_EYES.length) % AVATAR_EYES.length)}
                type="button"
                aria-label="Previous eye style"
              >
                ‹
              </button>
              <button
                className="home-avatar-arrow"
                onClick={() => setMouthIndex(index => (index - 1 + AVATAR_MOUTHS.length) % AVATAR_MOUTHS.length)}
                type="button"
                aria-label="Previous mouth expression"
              >
                ‹
              </button>
            </div>
            <div className="home-avatar-preview">
              <AvatarFace avatar={avatar} size={116} />
              <button
                className="random-avatar-button"
                onClick={randomizeAvatar}
                type="button"
                aria-label="Randomize all avatar features"
                title="Surprise me"
              >
                ⚄
              </button>
            </div>
            <div className="home-arrow-column" aria-label="Face color, eyes, and expression">
              <button
                className="home-avatar-arrow"
                onClick={() => setSkinIndex(index => (index + 1) % AVATAR_SKINS.length)}
                type="button"
                aria-label="Next face color"
              >
                ›
              </button>
              <button
                className="home-avatar-arrow"
                onClick={() => setEyeIndex(index => (index + 1) % AVATAR_EYES.length)}
                type="button"
                aria-label="Next eye style"
              >
                ›
              </button>
              <button
                className="home-avatar-arrow"
                onClick={() => setMouthIndex(index => (index + 1) % AVATAR_MOUTHS.length)}
                type="button"
                aria-label="Next mouth expression"
              >
                ›
              </button>
            </div>
          </section>

          <button
            className="home-play-button"
            onClick={quickPlay}
            disabled={loading}
            type="button"
          >
            {loading ? "Finding a match..." : "Play!"}
          </button>

          <button
            className="home-private-button"
            onClick={createRoom}
            disabled={loading}
            type="button"
          >
            {loading ? "Creating room..." : "Create Private Room"}
          </button>

          <details className="home-join-details" open={Boolean(roomCode)}>
            <summary>Join a room with a code</summary>
            <div className="home-join-row">
              <input
                type="text"
                placeholder="Room code"
                aria-label="Room code"
                maxLength={6}
                value={roomCode}
                onChange={event => setRoomCode(event.target.value.toUpperCase())}
              />
              <button onClick={() => joinRoom()} disabled={loading} type="button">
                Join
              </button>
              <button
                className="home-watch-button"
                onClick={() => joinRoom(true)}
                disabled={loading}
                type="button"
              >
                Watch
              </button>
            </div>
          </details>
        </section>

        <section className="home-info-grid" aria-label="About and how to play">
          <article className="home-info-card" id="about">
            <div className="info-card-heading">
              <span className="info-card-icon" aria-hidden="true">?</span>
              <h2>About</h2>
            </div>
            <p>
              skribbl.io is a free online multiplayer drawing and guessing
              game for friends, family, and creative players.
            </p>
            <p>
              A player chooses a secret word and sketches it while the rest of
              the room try to guess. Correct answers earn points, and faster
              guesses earn more.
            </p>
            <p>
              Keep playing through every round and finish at the top of the
              leaderboard to win!
            </p>
          </article>

          <article className="home-info-card updates-card" id="updates">
            <div className="info-card-heading">
              <span className="info-card-icon" aria-hidden="true">✦</span>
              <h2>News</h2>
            </div>
            <div className="update-highlight">
              <span className="update-badge">LATEST UPDATES</span>
              <b>More ways to play together</b>
            </div>
            <ul className="update-list" aria-label="Latest game updates" tabIndex={0}>
              <li><b>Public matches</b><span>Jump into a game with other players.</span></li>
              <li><b>Private rooms</b><span>Invite friends with a shareable room link.</span></li>
              <li><b>Make it yours</b><span>Customize your face, eyes, and expression.</span></li>
              <li><b>More game settings</b><span>Choose language, rounds, hints, and word categories.</span></li>
              <li><b>Drawing tools</b><span>Use colors, fill, undo, and canvas controls.</span></li>
              <li><b>Player reactions</b><span>Like or dislike a drawing while the round is live.</span></li>
              <li><b>Spectator mode</b><span>Watch a match without taking a player slot.</span></li>
              <li><b>Round replay</b><span>Replay the last drawing after the word is revealed.</span></li>
            </ul>
          </article>

          <article className="home-info-card tutorial-card" id="how-to-play">
            <div className="info-card-heading">
              <span className="info-card-icon" aria-hidden="true">✎</span>
              <h2>How to play</h2>
            </div>
            <HowToPlayAnimation />
          </article>
        </section>
      </main>
    </div>
  );
}

function App() {
  return (
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/lobby/:roomCode" element={<Lobby />} />
      <Route path="/game/:roomCode" element={<Game />} />
    </Routes>
  );
}

export default App;