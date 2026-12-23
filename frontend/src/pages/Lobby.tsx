import { useEffect, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import socket from "../socket";
import AvatarFace from "../components/AvatarFace";

interface Player {
    id: string;
    name: string;
    avatar: string;
    score: number;
    ready: boolean;
}

type GameMode = "Normal" | "Hidden" | "Combination";
type WordCategory = "All" | "Animals" | "Objects" | "Food" | "Nature" | "Travel";

interface RoomSettings {
    maxPlayers: number;
    language: string;
    drawTime: number;
    rounds: number;
    gameMode: GameMode;
    wordCount: number;
    hints: number;
    category: WordCategory;
    customWords: string;
    customWordsOnly: boolean;
}

interface Room {
    roomCode: string;
    hostId: string;
    players: Player[];
    spectators?: Player[];
    status: string;
    isQuickPlay?: boolean;
    settings: RoomSettings;
}

const DEFAULT_ROOM_SETTINGS: RoomSettings = {
    maxPlayers: 8,
    language: "English",
    drawTime: 80,
    rounds: 3,
    gameMode: "Normal",
    wordCount: 3,
    hints: 2,
    category: "All",
    customWords: "",
    customWordsOnly: false
};

const DRAW_TIME_OPTIONS = [15, 30, 45, 60, 80, 100, 120, 180, 240];

function Lobby() {
    const { roomCode } = useParams();
    const location = useLocation();
    const navigate = useNavigate();

    const [room, setRoom] = useState<Room | null>(
        location.state?.room || null
    );

    const [message, setMessage] = useState("");
    const [settingsDraft, setSettingsDraft] = useState<RoomSettings>(() => ({
        ...DEFAULT_ROOM_SETTINGS,
        ...(location.state?.room?.settings || {})
    }));

    useEffect(() => {
        const updateRoom = (updatedRoom: Room) => {
            setRoom(updatedRoom);
        };

        const handleGameStarted = (startedRoom: Room) => {
            navigate(`/game/${startedRoom.roomCode}`, {
                state: {
                    room: startedRoom,
                    isSpectator: location.state?.isSpectator
                }
            });
        };

        socket.on("room_updated", updateRoom);
        socket.on("game_started", handleGameStarted);

        return () => {
            socket.off("room_updated", updateRoom);
            socket.off("game_started", handleGameStarted);
        };
    }, [navigate, location.state?.isSpectator]);

    const copyRoomCode = async () => {
        if (!roomCode) return;

        try {
            await navigator.clipboard.writeText(roomCode);
            setMessage("Room code copied!");
        } catch {
            setMessage("Could not copy room code.");
        }
    };

    const copyInviteLink = async () => {
        if (!roomCode) return;
        try {
            const inviteUrl = new URL("/", window.location.origin);
            inviteUrl.searchParams.set("room", roomCode);
            await navigator.clipboard.writeText(inviteUrl.toString());
            setMessage("Invite link copied!");
        } catch {
            setMessage("Could not copy invite link.");
        }
    };

    const leaveRoom = () => {
        socket.emit("leave_room");
        navigate("/");
    };

    const toggleReady = () => {
        socket.emit("toggle_ready", (response: any) => {
            if (!response?.success) {
                setMessage(response?.message || "Could not update status.");
            } else {
                setMessage("");
            }
        });
    };

    const startGame = () => {
        socket.emit("start_game", (response: any) => {
            if (!response?.success) {
                setMessage(response?.message || "Could not start game.");
            } else {
                setMessage("");
            }
        });
    };

    const saveRoomSettings = () => {
        socket.emit(
            "update_room_settings",
            { settings: settingsDraft },
            (response: { success?: boolean; message?: string; room?: Room }) => {
                if (!response?.success || !response.room) {
                    setMessage(response?.message || "Could not save room settings.");
                    return;
                }

                setRoom(response.room);
                setSettingsDraft(response.room.settings);
                setMessage("Room settings saved.");
            }
        );
    };

    if (!room) {
        return (
            <div className="lobby-page">
                <h2>Loading room...</h2>
                <button onClick={() => navigate("/")}>Back to Home</button>
            </div>
        );
    }

    const isHost = socket.id === room.hostId;
    const isSpectator = Boolean(
        location.state?.isSpectator ||
        room.spectators?.some(player => player.id === socket.id)
    );
    const roomSpectators = room.spectators || [];

    const currentPlayer = room.players.find(
        player => player.id === socket.id
    );

    const allReady = room.players.every(player => player.ready);
    const settingsDirty = (
        Object.keys(DEFAULT_ROOM_SETTINGS) as (keyof RoomSettings)[]
    ).some(key => settingsDraft[key] !== room.settings[key]);
    const customWordCount = new Set(
        settingsDraft.customWords
            .split(/[,\n]/)
            .map(word => word.trim().toLocaleLowerCase())
            .filter(Boolean)
    ).size;
    const maxPlayerOptions = Array.from({ length: 19 }, (_, index) => index + 2).filter(
        value => value >= room.players.length || value === settingsDraft.maxPlayers
    );

    if (room.status === "playing") {
        return (
            <div className="lobby-page">
                <div className="lobby-card">
                    <h1>🎨 skribbl.io Game Starting!</h1>
                    <p>All players are connected. Get ready to draw and guess!</p>

                    <div className="player-grid">
                        {room.players.map(player => (
                            <div className="player-card" key={player.id}>
                                <AvatarFace avatar={player.avatar} size={44} />
                                <strong>{player.name}</strong>
                            </div>
                        ))}
                    </div>

                    <p>Next step: Game Canvas and live drawing.</p>
                </div>
            </div>
        );
    }

    return (
        <div className="lobby-page">
            <header className="lobby-header">
                <h1>🎨 skribbl.io Lobby</h1>

                <button className="leave-button" onClick={leaveRoom}>
                    Leave Room
                </button>
            </header>

            <main className="lobby-container">
                <section className="lobby-card">
                    <h2>{room.isQuickPlay ? "Public Matchmaking" : "Waiting for Players"}</h2>

                    <div className="room-code-box">
                        <span>{room.isQuickPlay ? "PUBLIC MATCH" : "ROOM CODE"}</span>
                        <h1>{room.roomCode}</h1>

                        <button onClick={copyRoomCode}>
                            Copy Code
                        </button>
                        {!room.isQuickPlay && (
                            <button onClick={copyInviteLink}>
                                Copy invite link
                            </button>
                        )}
                    </div>

                    <h3 className="player-heading">
                        Players ({room.players.length}/{room.settings.maxPlayers})
                    </h3>

                    {room.isQuickPlay && (
                        <div className="public-match-status" role="status" aria-live="polite">
                            <span className="public-match-pulse" aria-hidden="true" />
                            <span>
                                <strong>
                                    {room.players.length < 2
                                        ? "Searching for players"
                                        : room.players.length >= room.settings.maxPlayers
                                            ? "Match full"
                                            : "Players matched"}
                                </strong>
                                <small>
                                    {room.players.length < 2
                                        ? "The match starts when another player joins."
                                        : room.players.length >= room.settings.maxPlayers
                                            ? "Match full — starting now."
                                            : `${room.players.length} players found. Gathering up to ${room.settings.maxPlayers} before the match starts.`}
                                </small>
                            </span>
                        </div>
                    )}

                    <div className="player-grid">
                        {room.players.map(player => (
                            <div className="player-card" key={player.id}>
                                <AvatarFace avatar={player.avatar} size={44} />

                                <strong>{player.name}</strong>

                                {player.id === room.hostId && (
                                    <span className="player-status">HOST</span>
                                )}

                                <span className="player-status">
                                    {player.ready ? "✓ READY" : "WAITING"}
                                </span>
                            </div>
                        ))}
                    </div>
                    {roomSpectators.length > 0 && (
                        <section className="spectator-list" aria-label="Room spectators">
                            <h3>Spectators ({roomSpectators.length})</h3>
                            <div className="player-grid">
                                {roomSpectators.map(spectator => (
                                    <div className="player-card" key={spectator.id}>
                                        <AvatarFace avatar={spectator.avatar} size={44} />
                                        <strong>{spectator.name}</strong>
                                        <span className="player-status">WATCHING</span>
                                    </div>
                                ))}
                            </div>
                        </section>
                    )}

                    <section className="lobby-settings" aria-label="Game settings">
                        <div className="lobby-settings-heading">
                            <div>
                                <h3>{room.isQuickPlay ? "Public match rules" : "Game settings"}</h3>
                                <p>
                                    {room.isQuickPlay
                                        ? "Public match rules are fixed. Create a private room to customize them."
                                        : "Set up the rules before the first round."}
                                </p>
                            </div>
                            {!room.isQuickPlay && isHost && (
                                <span className="settings-host-badge">HOST CONTROLS</span>
                            )}
                        </div>

                        {!room.isQuickPlay && isHost ? (
                            <>
                                <div className="lobby-settings-grid">
                                    <label className="lobby-setting-field">
                                        <span>Players</span>
                                        <select
                                            value={settingsDraft.maxPlayers}
                                            onChange={event => setSettingsDraft(current => ({
                                                ...current,
                                                maxPlayers: Number(event.target.value)
                                            }))}
                                            disabled={room.status !== "waiting"}
                                        >
                                            {maxPlayerOptions.map(value => (
                                                <option key={value} value={value}>{value}</option>
                                            ))}
                                        </select>
                                    </label>

                                    <label className="lobby-setting-field">
                                        <span>Language</span>
                                        <select
                                            value={settingsDraft.language}
                                            onChange={event => setSettingsDraft(current => ({
                                                ...current,
                                                language: event.target.value
                                            }))}
                                            disabled={room.status !== "waiting"}
                                        >
                                            <option value="English">English</option>
                                            <option value="Hindi">Hindi</option>
                                        </select>
                                    </label>

                                    <label className="lobby-setting-field">
                                        <span>Draw time</span>
                                        <select
                                            value={settingsDraft.drawTime}
                                            onChange={event => setSettingsDraft(current => ({
                                                ...current,
                                                drawTime: Number(event.target.value)
                                            }))}
                                            disabled={room.status !== "waiting"}
                                        >
                                            {DRAW_TIME_OPTIONS.map(value => (
                                                <option key={value} value={value}>{value} seconds</option>
                                            ))}
                                        </select>
                                    </label>

                                    <label className="lobby-setting-field">
                                        <span>Rounds</span>
                                        <select
                                            value={settingsDraft.rounds}
                                            onChange={event => setSettingsDraft(current => ({
                                                ...current,
                                                rounds: Number(event.target.value)
                                            }))}
                                            disabled={room.status !== "waiting"}
                                        >
                                            {Array.from({ length: 9 }, (_, index) => index + 2).map(value => (
                                                <option key={value} value={value}>{value}</option>
                                            ))}
                                        </select>
                                    </label>

                                    <label className="lobby-setting-field">
                                        <span>Game mode</span>
                                        <select
                                            value={settingsDraft.gameMode}
                                            onChange={event => setSettingsDraft(current => ({
                                                ...current,
                                                gameMode: event.target.value as GameMode
                                            }))}
                                            disabled={room.status !== "waiting"}
                                        >
                                            <option value="Normal">Normal</option>
                                            <option value="Hidden">Hidden</option>
                                            <option value="Combination">Combination</option>
                                        </select>
                                    </label>

                                    <label className="lobby-setting-field">
                                        <span>Word count</span>
                                        <select
                                            value={settingsDraft.wordCount}
                                            onChange={event => setSettingsDraft(current => ({
                                                ...current,
                                                wordCount: Number(event.target.value)
                                            }))}
                                            disabled={room.status !== "waiting"}
                                        >
                                            {[1, 2, 3, 4, 5].map(value => (
                                                <option key={value} value={value}>{value}</option>
                                            ))}
                                        </select>
                                    </label>

                                    <label className="lobby-setting-field">
                                        <span>Word category</span>
                                        <select
                                            value={settingsDraft.category}
                                            onChange={event => setSettingsDraft(current => ({
                                                ...current,
                                                category: event.target.value as WordCategory
                                            }))}
                                            disabled={room.status !== "waiting"}
                                        >
                                            {["All", "Animals", "Objects", "Food", "Nature", "Travel"].map(value => (
                                                <option key={value} value={value}>{value}</option>
                                            ))}
                                        </select>
                                    </label>

                                    <label className="lobby-setting-field">
                                        <span>Hints</span>
                                        <select
                                            value={settingsDraft.hints}
                                            onChange={event => setSettingsDraft(current => ({
                                                ...current,
                                                hints: Number(event.target.value)
                                            }))}
                                            disabled={room.status !== "waiting"}
                                        >
                                            {[0, 1, 2, 3, 4, 5].map(value => (
                                                <option key={value} value={value}>
                                                    {value === 0 ? "Off" : value}
                                                </option>
                                            ))}
                                        </select>
                                    </label>
                                </div>

                                <label className="custom-words-field">
                                    <span className="custom-words-heading">
                                        <b>Custom words</b>
                                        <small>{customWordCount} words · minimum 10</small>
                                    </span>
                                    <textarea
                                        value={settingsDraft.customWords}
                                        onChange={event => setSettingsDraft(current => ({
                                            ...current,
                                            customWords: event.target.value
                                        }))}
                                        maxLength={20000}
                                        placeholder="Add words separated by commas. Each word can be up to 32 characters."
                                        disabled={room.status !== "waiting"}
                                    />
                                </label>

                                <label className="custom-words-only">
                                    <input
                                        type="checkbox"
                                        checked={settingsDraft.customWordsOnly}
                                        onChange={event => setSettingsDraft(current => ({
                                            ...current,
                                            customWordsOnly: event.target.checked
                                        }))}
                                        disabled={room.status !== "waiting"}
                                    />
                                    <span>Use custom words only</span>
                                </label>

                                <button
                                    className="save-settings-button"
                                    onClick={saveRoomSettings}
                                    disabled={
                                        !settingsDirty ||
                                        room.status !== "waiting" ||
                                        ((customWordCount > 0 || settingsDraft.customWordsOnly) &&
                                            customWordCount < 10)
                                    }
                                >
                                    Save settings
                                </button>
                            </>
                        ) : (
                            <div className="lobby-settings-summary">
                                <p><span>Players</span><b>{room.settings.maxPlayers}</b></p>
                                <p><span>Language</span><b>{room.settings.language}</b></p>
                                <p><span>Draw time</span><b>{room.settings.drawTime} sec</b></p>
                                <p><span>Rounds</span><b>{room.settings.rounds}</b></p>
                                <p><span>Game mode</span><b>{room.settings.gameMode}</b></p>
                                <p><span>Word count</span><b>{room.settings.wordCount}</b></p>
                                <p><span>Word category</span><b>{room.settings.category}</b></p>
                                <p><span>Hints</span><b>{room.settings.hints || "Off"}</b></p>
                                <p><span>Custom words</span><b>{room.settings.customWordsOnly ? "Only" : "Mixed"}</b></p>
                            </div>
                        )}
                    </section>

                    {isSpectator && (
                        <p className="spectator-notice">You are watching this room as a spectator.</p>
                    )}

                    {!room.isQuickPlay && !isHost && !isSpectator && (
                        <button
                            className="start-game-button"
                            onClick={toggleReady}
                            disabled={room.status !== "waiting"}
                        >
                            {currentPlayer?.ready ? "Not Ready" : "I'm Ready"}
                        </button>
                    )}

                    {!room.isQuickPlay && isHost && (
                        <button
                            className="start-game-button"
                            onClick={startGame}
                            disabled={
                                room.players.length < 2 ||
                                !allReady ||
                                settingsDirty ||
                                room.status !== "waiting"
                            }
                        >
                            Start Game
                        </button>
                    )}

                    {!room.isQuickPlay && isHost && (
                        <p>
                            {room.players.length < 2
                                ? "Waiting for at least one more player..."
                                : settingsDirty
                                    ? "Save your settings before starting."
                                : allReady
                                    ? "Everyone is ready. You can start the game!"
                                    : "Waiting for all players to get ready..."}
                        </p>
                    )}

                    {message && (
                        <p className="success-message">{message}</p>
                    )}
                </section>
            </main>
        </div>
    );
}

export default Lobby;