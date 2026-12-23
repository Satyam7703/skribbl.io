import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import socket from "../socket";
import AvatarFace from "../components/AvatarFace";
import {
    setBackgroundMusicEnabled,
    playLoseCue,
    playTurnCue,
    playWinCue,
    setGameAudioEnabled,
    setGameAudioVolume,
    stopGameMusic
} from "../gameAudio";
import "./Game.css";

interface Player {
    id: string;
    name: string;
    avatar: string;
    score: number;
}

interface Stroke {
    type?: "stroke";
    x0: number;
    y0: number;
    x1: number;
    y1: number;
    color: string;
    size: number;
}

interface FillAction {
    type: "fill";
    x: number;
    y: number;
    color: string;
}

type CanvasAction = Stroke | FillAction;

interface ChatMessage {
    playerId: string;
    playerName: string;
    text: string;
    type?: string;
}

interface DrawingReactions {
    likes: number;
    dislikes: number;
    yourReaction: "like" | "dislike" | null;
}

interface RoundReplay {
    round: number;
    word: string;
    drawerName: string;
    actions: CanvasAction[];
}

type HotkeyAction = "brush" | "fill" | "undo" | "clear" | "swap";
type Hotkeys = Record<HotkeyAction, string>;
type MobileKeyboardLayout = "qwerty" | "azerty";
type MobileChatInputLayout = "bottom" | "top";

const DEFAULT_HOTKEYS: Hotkeys = {
    brush: "B",
    fill: "F",
    undo: "U",
    clear: "C",
    swap: "S"
};

const HOTKEY_ACTIONS: { action: HotkeyAction; label: string }[] = [
    { action: "brush", label: "Brush" },
    { action: "fill", label: "Fill" },
    { action: "undo", label: "Undo" },
    { action: "clear", label: "Clear" },
    { action: "swap", label: "Swap" }
];

const COLORS = [
    "#000000", "#ffffff", "#7f7f7f", "#c3c3c3",
    "#880015", "#ed1c24", "#ff7f27", "#fff200",
    "#22b14c", "#00a2e8", "#3f48cc", "#a349a4",
    "#ffaec9", "#ffc90e", "#efe4b0", "#b5e61d",
    "#99d9ea", "#7092be", "#c8bfe7", "#ffb6a1",
    "#795548", "#ff69b4", "#008080", "#6a5acd"
];

export default function Game() {
    const { roomCode } = useParams();
    const location = useLocation();
    const navigate = useNavigate();

    const canvasRef = useRef<HTMLCanvasElement>(null);
    const drawingRef = useRef(false);
    const lastPointRef = useRef<{ x: number; y: number } | null>(null);
    const chatEndRef = useRef<HTMLDivElement>(null);
    const lastSoundRef = useRef<number>(-1);
    const turnAnnouncementTimeoutRef = useRef<number | null>(null);
    const roundIntroTimeoutRef = useRef<number | null>(null);
    const didGuessCorrectlyRef = useRef(false);
    const wasDrawerThisRoundRef = useRef(false);

    const [players, setPlayers] = useState<Player[]>(
        location.state?.room?.players || []
    );
    const [spectators, setSpectators] = useState<Player[]>(
        location.state?.room?.spectators || []
    );
    const [hostId, setHostId] = useState(location.state?.room?.hostId || "");
    const [roomSettings, setRoomSettings] = useState(
        location.state?.room?.settings || { rounds: 3, drawTime: 80 }
    );
    const [isSpectator, setIsSpectator] = useState(
        Boolean(location.state?.isSpectator)
    );

    const [drawerId, setDrawerId] = useState("");
    const [isDrawer, setIsDrawer] = useState(false);
    const [wordOptions, setWordOptions] = useState<string[]>([]);
    const [chosenWord, setChosenWord] = useState("");
    const [displayWord, setDisplayWord] = useState("");

    const [color, setColor] = useState("#000000");
    const [brushSize, setBrushSize] = useState(5);
    const [tool, setTool] = useState<"brush" | "eraser" | "fill">("brush");

    const [remaining, setRemaining] = useState(80);
    const [round, setRound] = useState(1);
    const [message, setMessage] = useState("Waiting for drawer...");
    const [roundIntro, setRoundIntro] = useState<number | null>(null);
    const [turnAnnouncement, setTurnAnnouncement] = useState<{
        playerId: string;
        playerName: string;
    } | null>(null);
    const [gameOver, setGameOver] = useState(false);

    const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
    const [guessedPlayerIds, setGuessedPlayerIds] = useState<string[]>([]);
    const [chatInput, setChatInput] = useState("");
    const [hint, setHint] = useState("");

    const [settingsOpen, setSettingsOpen] = useState(false);
    const [showHints, setShowHints] = useState(true);
    const [showGrid, setShowGrid] = useState(false);
    const [soundEnabled, setSoundEnabled] = useState(false);
    const [musicEnabled, setMusicEnabled] = useState(true);
    const [musicVolume, setMusicVolume] = useState(60);
    const [hotkeys, setHotkeys] = useState<Hotkeys>(DEFAULT_HOTKEYS);
    const [capturingHotkey, setCapturingHotkey] = useState<HotkeyAction | null>(null);
    const [hotkeyNotice, setHotkeyNotice] = useState("");
    const [mobileKeyboardEnabled, setMobileKeyboardEnabled] = useState(false);
    const [mobileKeyboardLayout, setMobileKeyboardLayout] =
        useState<MobileKeyboardLayout>("qwerty");
    const [mobileChatInputLayout, setMobileChatInputLayout] =
        useState<MobileChatInputLayout>("bottom");
    const [brushPressureEnabled, setBrushPressureEnabled] = useState(true);
    const [mobileChatBubblesEnabled, setMobileChatBubblesEnabled] = useState(true);
    const [roundActive, setRoundActive] = useState(false);
    const [reactions, setReactions] = useState<DrawingReactions>({
        likes: 0,
        dislikes: 0,
        yourReaction: null
    });
    const [lastRoundReplay, setLastRoundReplay] = useState<RoundReplay | null>(null);
    const [replayPlaying, setReplayPlaying] = useState(false);
    const [moderationNotice, setModerationNotice] = useState("");
    const [voteKickProgress, setVoteKickProgress] = useState<
        Record<string, { votes: number; required: number }>
    >({});
    const replayTimerRef = useRef<number | null>(null);

    function playLastReplay() {
        if (!lastRoundReplay) return;
        if (replayTimerRef.current !== null) {
            window.clearInterval(replayTimerRef.current);
        }
        clearCanvas();
        setReplayPlaying(true);
        let actionIndex = 0;
        replayTimerRef.current = window.setInterval(() => {
            if (actionIndex >= lastRoundReplay.actions.length) {
                if (replayTimerRef.current !== null) {
                    window.clearInterval(replayTimerRef.current);
                    replayTimerRef.current = null;
                }
                setReplayPlaying(false);
                return;
            }
            applyAction(lastRoundReplay.actions[actionIndex]);
            actionIndex++;
        }, 35);
    }

    // Canvas clear
    function clearCanvas() {
        const canvas = canvasRef.current;
        const ctx = canvas?.getContext("2d");

        if (!canvas || !ctx) return;

        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
    }

    // Draw stroke
    function drawStroke(stroke: Stroke) {
        const ctx = canvasRef.current?.getContext("2d");

        if (!ctx) return;

        ctx.beginPath();
        ctx.moveTo(stroke.x0, stroke.y0);
        ctx.lineTo(stroke.x1, stroke.y1);

        ctx.strokeStyle = stroke.color;
        ctx.lineWidth = stroke.size;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";

        ctx.stroke();
    }

    // Bucket / Fill tool
    function fillAt(x: number, y: number, fillColor: string) {
        const canvas = canvasRef.current;

        const ctx = canvas?.getContext("2d", {
            willReadFrequently: true
        });

        if (!canvas || !ctx) return;

        const sx = Math.max(
            0,
            Math.min(canvas.width - 1, Math.floor(x))
        );

        const sy = Math.max(
            0,
            Math.min(canvas.height - 1, Math.floor(y))
        );

        const image = ctx.getImageData(
            0,
            0,
            canvas.width,
            canvas.height
        );

        const pixels = image.data;

        const start = (sy * canvas.width + sx) * 4;

        const target = [
            pixels[start],
            pixels[start + 1],
            pixels[start + 2],
            pixels[start + 3]
        ];

        const hex = fillColor.replace("#", "");

        const replacement = [
            parseInt(hex.slice(0, 2), 16),
            parseInt(hex.slice(2, 4), 16),
            parseInt(hex.slice(4, 6), 16),
            255
        ];

        if (
            target.every(
                (value, index) => value === replacement[index]
            )
        ) return;

        const matches = (index: number) =>
            pixels[index] === target[0] &&
            pixels[index + 1] === target[1] &&
            pixels[index + 2] === target[2] &&
            pixels[index + 3] === target[3];

        const stack: number[] = [sx, sy];

        let visited = 0;

        while (
            stack.length &&
            visited < canvas.width * canvas.height
        ) {
            const py = stack.pop()!;
            const px = stack.pop()!;

            if (
                px < 0 ||
                py < 0 ||
                px >= canvas.width ||
                py >= canvas.height
            ) continue;

            const current = (py * canvas.width + px) * 4;

            if (!matches(current)) continue;

            let left = px;

            while (
                left > 0 &&
                matches((py * canvas.width + left - 1) * 4)
            ) {
                left--;
            }

            let spanUp = false;
            let spanDown = false;

            for (
                let xx = left;
                xx < canvas.width &&
                matches((py * canvas.width + xx) * 4);
                xx++
            ) {
                const index = (py * canvas.width + xx) * 4;

                pixels[index] = replacement[0];
                pixels[index + 1] = replacement[1];
                pixels[index + 2] = replacement[2];
                pixels[index + 3] = replacement[3];

                visited++;

                if (py > 0) {
                    const upMatches = matches(
                        ((py - 1) * canvas.width + xx) * 4
                    );

                    if (upMatches && !spanUp) {
                        stack.push(xx, py - 1);
                    }

                    spanUp = upMatches;
                }

                if (py < canvas.height - 1) {
                    const downMatches = matches(
                        ((py + 1) * canvas.width + xx) * 4
                    );

                    if (downMatches && !spanDown) {
                        stack.push(xx, py + 1);
                    }

                    spanDown = downMatches;
                }
            }
        }

        ctx.putImageData(image, 0, 0);
    }

    function applyAction(action: CanvasAction) {
        if (action.type === "fill") {
            fillAt(action.x, action.y, action.color);
        } else {
            drawStroke(action);
        }
    }

    // Mouse position
    function getPoint(
        event: React.PointerEvent<HTMLCanvasElement>
    ) {
        const canvas = canvasRef.current!;

        const rect = canvas.getBoundingClientRect();

        return {
            x:
                (event.clientX - rect.left) *
                (canvas.width / rect.width),

            y:
                (event.clientY - rect.top) *
                (canvas.height / rect.height)
        };
    }

    // Start drawing
    function startDrawing(
        event: React.PointerEvent<HTMLCanvasElement>
    ) {
        if (!isDrawer || !chosenWord) return;

        const point = getPoint(event);

        if (tool === "fill") {
            socket.emit(
                "canvas_fill",
                {
                    x: point.x,
                    y: point.y,
                    color
                },
                (response: any) => {
                    if (!response?.success) {
                        setMessage(
                            response?.message || "Fill action failed."
                        );
                    }
                }
            );

            return;
        }

        drawingRef.current = true;
        lastPointRef.current = point;

        event.currentTarget.setPointerCapture(event.pointerId);
    }

    // Drawing movement
    function moveDrawing(
        event: React.PointerEvent<HTMLCanvasElement>
    ) {
        if (
            !drawingRef.current ||
            !lastPointRef.current
        ) return;

        const point = getPoint(event);
        const previous = lastPointRef.current;

        const stroke: Stroke = {
            x0: previous.x,
            y0: previous.y,
            x1: point.x,
            y1: point.y,

            color:
                tool === "eraser" ? "#ffffff" : color,

            size:
                tool === "eraser"
                    ? brushSize * 4
                    : brushSize * (
                        brushPressureEnabled && event.pointerType !== "mouse"
                            ? Math.max(0.2, event.pressure) * 2
                            : 1
                    )
        };

        drawStroke(stroke);

        socket.emit("draw_data", stroke);

        lastPointRef.current = point;
    }

    function stopDrawing() {
        drawingRef.current = false;
        lastPointRef.current = null;
    }

    // Choose word
    function chooseWord(word: string) {
        socket.emit(
            "word_chosen",
            { word },
            (response: any) => {
                if (!response?.success) {
                    setMessage(
                        response?.message || "Unable to choose word."
                    );
                }
            }
        );
    }

    function undoDrawing() {
        if (isDrawer && chosenWord) {
            socket.emit("draw_undo");
        }
    }

    function clearDrawing() {
        if (isDrawer && chosenWord) {
            socket.emit("canvas_clear");
        }
    }

    function swapDrawingTool() {
        setTool(current => current === "brush" ? "eraser" : "brush");
    }

    function assignHotkey(action: HotkeyAction, key: string) {
        const normalizedKey = key.length === 1 ? key.toUpperCase() : key;
        const isAlreadyUsed = Object.entries(hotkeys).some(
            ([assignedAction, assignedKey]) =>
                assignedAction !== action &&
                assignedKey.toLowerCase() === normalizedKey.toLowerCase()
        );

        if (isAlreadyUsed) {
            setHotkeyNotice(`${normalizedKey} is already assigned to another action.`);
            return;
        }

        setHotkeys(current => ({ ...current, [action]: normalizedKey }));
        setHotkeyNotice("");
        setCapturingHotkey(null);
    }

    function reactToDrawing(reaction: "like" | "dislike") {
        if (!roundActive || isDrawer || isSpectator) return;

        socket.emit("drawing_reaction", { reaction }, (response: any) => {
            if (!response?.success) {
                setMessage(response?.message || "Could not send reaction.");
            }
        });
    }

    // Chat / guessing
    function submitGuess(text: string) {
        const guess = text.trim();
        if (!guess || isDrawer || isSpectator || remaining <= 0) return;

        socket.emit(
            "guess",
            { text: guess },
            (response: any) => {
                if (!response?.success) {
                    setMessage(
                        response?.message || "Unable to send guess."
                    );
                }
            }
        );

        setChatInput("");
    }

    function sendMessage(event: React.FormEvent) {
        event.preventDefault();
        submitGuess(chatInput);
    }

    function reportPlayer(player: Player) {
        const reason = window.prompt(`Why are you reporting ${player.name}?`);
        if (reason === null) return;
        socket.emit(
            "report_player",
            { playerId: player.id, reason },
            (response: any) => {
                setModerationNotice(
                    response?.success
                        ? `Report sent for ${player.name}.`
                        : response?.message || "Could not send report."
                );
            }
        );
    }

    function moderatePlayer(player: Player, action: "kick" | "ban") {
        const verb = action === "ban" ? "ban" : "remove";
        if (!window.confirm(`Are you sure you want to ${verb} ${player.name}?`)) {
            return;
        }
        socket.emit(
            "moderate_player",
            { playerId: player.id, action },
            (response: any) => {
                setModerationNotice(
                    response?.success
                        ? `${player.name} was ${action === "ban" ? "banned" : "removed"}.`
                        : response?.message || "Moderation action failed."
                );
            }
        );
    }

    function voteKickPlayer(player: Player) {
        socket.emit("vote_kick", { playerId: player.id }, (response: any) => {
            if (!response?.success) {
                setModerationNotice(response?.message || "Vote could not be submitted.");
                return;
            }
            setModerationNotice(
                response.removed
                    ? `${player.name} was removed by vote.`
                    : `Vote recorded: ${response.votes}/${response.required}.`
            );
        });
    }

    function enterMobileKeyboardKey(key: string) {
        if (key === "Backspace") {
            setChatInput(current => current.slice(0, -1));
            return;
        }

        const addition = key === "Space" ? " " : key;
        setChatInput(current => current.length < 150 ? current + addition : current);
    }

    // Countdown tick sound
    useEffect(() => {
        if (!soundEnabled || remaining > 5 || remaining <= 0) {
            lastSoundRef.current = -1;
            return;
        }

        if (lastSoundRef.current === remaining) return;

        lastSoundRef.current = remaining;

        try {
            const AudioContextClass =
                window.AudioContext ||
                (window as any).webkitAudioContext;

            const audio = new AudioContextClass();

            const oscillator = audio.createOscillator();
            const gain = audio.createGain();

            oscillator.connect(gain);
            gain.connect(audio.destination);

            oscillator.frequency.value = 750;
            gain.gain.value = 0.08;

            oscillator.start();

            oscillator.stop(audio.currentTime + 0.08);

            oscillator.onended = () => audio.close();
        } catch {
            // Sound unavailable: game continues normally.
        }
    }, [remaining, soundEnabled]);

    useEffect(() => {
        setGameAudioEnabled(soundEnabled);
    }, [soundEnabled]);

    useEffect(() => {
        setBackgroundMusicEnabled(musicEnabled);
    }, [musicEnabled]);

    useEffect(() => {
        setGameAudioVolume(musicVolume / 100);
    }, [musicVolume]);

    useEffect(() => () => {
        stopGameMusic();
        if (replayTimerRef.current !== null) {
            window.clearInterval(replayTimerRef.current);
        }
        if (turnAnnouncementTimeoutRef.current !== null) {
            window.clearTimeout(turnAnnouncementTimeoutRef.current);
        }
        if (roundIntroTimeoutRef.current !== null) {
            window.clearTimeout(roundIntroTimeoutRef.current);
        }
    }, []);

    // Socket events
    useEffect(() => {
        const onRoundStart = (data: any) => {
            if (replayTimerRef.current !== null) {
                window.clearInterval(replayTimerRef.current);
                replayTimerRef.current = null;
            }
            setReplayPlaying(false);
            didGuessCorrectlyRef.current = false;
            wasDrawerThisRoundRef.current = data.drawerId === socket.id;
            if (roundIntroTimeoutRef.current !== null) {
                window.clearTimeout(roundIntroTimeoutRef.current);
            }
            setRoundIntro(data.round);
            roundIntroTimeoutRef.current = window.setTimeout(() => {
                setRoundIntro(null);
                roundIntroTimeoutRef.current = null;
            }, 2400);
            if (turnAnnouncementTimeoutRef.current !== null) {
                window.clearTimeout(turnAnnouncementTimeoutRef.current);
            }
            setTurnAnnouncement({
                playerId: data.drawerId,
                playerName: data.drawerName || "A player"
            });
            if (data.drawerId !== socket.id) {
                playTurnCue();
            }
            turnAnnouncementTimeoutRef.current = window.setTimeout(() => {
                setTurnAnnouncement(null);
                turnAnnouncementTimeoutRef.current = null;
            }, 3000);
            setRound(data.round);
            setDrawerId(data.drawerId);
            setIsDrawer(data.drawerId === socket.id);

            setWordOptions([]);
            setChosenWord("");
            setDisplayWord("");
            setHint("");
            setRoundActive(false);
            setReactions({ likes: 0, dislikes: 0, yourReaction: null });
            setGuessedPlayerIds([]);

            setRemaining(data.drawTime);
            setChatMessages([]);

            setMessage("Drawer is choosing a word...");

            clearCanvas();
        };

        const onWordOptions = (data: any) => {
            setWordOptions(data.words || []);
            setMessage("Choose a word to draw");
        };

        const onWordChosen = (data: any) => {
            wasDrawerThisRoundRef.current = data.drawerId === socket.id;
            setDrawerId(data.drawerId);
            setIsDrawer(data.drawerId === socket.id);
            setRoundActive(true);

            setDisplayWord(data.wordHidden
                ? "The word is hidden"
                : "_ ".repeat(data.wordLength).trim());

            setMessage("Draw and guess the word!");
        };

        const onYourWord = (data: any) => {
            setChosenWord(data.word);
        };

        const onDrawData = (stroke: Stroke) => {
            drawStroke(stroke);
        };

        const onCanvasFill = (action: FillAction) => {
            fillAt(action.x, action.y, action.color);
        };

        const onCanvasClear = () => clearCanvas();

        const onCanvasHistory = (
            history: CanvasAction[]
        ) => {
            clearCanvas();
            history.forEach(applyAction);
        };

        const onTimer = (data: any) => {
            setRemaining(data.remaining);
        };

        const onHint = (data: any) => {
            setHint(data.hint);
        };

        const onRoomUpdated = (room: any) => {
            setPlayers(room.players || []);
            setSpectators(room.spectators || []);
            setHostId(room.hostId || "");
            setRoomSettings(room.settings || { rounds: 3, drawTime: 80 });
        };

        const onChatMessage = (data: ChatMessage) => {
            setChatMessages(previous => [
                ...previous,
                data
            ]);
        };

        const onGuessResult = (data: any) => {
            if (data.correct) {
                setGuessedPlayerIds(current =>
                    current.includes(data.playerId)
                        ? current
                        : [...current, data.playerId]
                );
            }

            if (data.playerId === socket.id && data.correct) {
                didGuessCorrectlyRef.current = true;
                playWinCue();
            }

            setChatMessages(previous => [
                ...previous,
                {
                    playerId: data.playerId,
                    playerName: data.playerName,
                    text: data.message,
                    type: data.correct ? "correct" : "guess"
                }
            ]);
        };

        const onRoundEnd = (data: any) => {
            if (roundIntroTimeoutRef.current !== null) {
                window.clearTimeout(roundIntroTimeoutRef.current);
                roundIntroTimeoutRef.current = null;
            }
            setRoundIntro(null);
            if (turnAnnouncementTimeoutRef.current !== null) {
                window.clearTimeout(turnAnnouncementTimeoutRef.current);
                turnAnnouncementTimeoutRef.current = null;
            }
            setTurnAnnouncement(null);

            if (
                !wasDrawerThisRoundRef.current &&
                !didGuessCorrectlyRef.current
            ) {
                playLoseCue();
            }

            setMessage(
                data.word
                    ? `${data.drawerName || "The drawer"} picked "${data.word}".`
                    : "No word was selected."
            );
            setDisplayWord(
                data.word ? `The word was: ${data.word}` : "No word was selected."
            );
            setLastRoundReplay(data.replay || null);
            setChosenWord("");
            setWordOptions([]);
            setRoundActive(false);
        };

        const onGameOver = (data: any) => {
            if (data.leaderboard?.[0]?.id === socket.id) {
                playWinCue();
            } else {
                playLoseCue();
            }

            setGameOver(true);
            setMessage("Game finished!");

            setPlayers(data.leaderboard || []);
        };

        const onGameCancelled = (data: any) => {
            alert(data.message);
            navigate("/");
        };

        const onDrawingReactions = (data: {
            likes: number;
            dislikes: number;
            playerId: string;
            reaction: "like" | "dislike" | null;
        }) => {
            setReactions(current => ({
                likes: data.likes,
                dislikes: data.dislikes,
                yourReaction: data.playerId === socket.id
                    ? data.reaction
                    : current.yourReaction
            }));
        };

        const onGameState = (data: any) => {
            const isDrawerNow = data.drawerId === socket.id;
            const isRoundOver = data.status === "round_over";
            const isPlaying = data.status === "playing";

            setPlayers(data.room?.players || []);
            setSpectators(data.room?.spectators || []);
            setHostId(data.room?.hostId || "");
            setRoomSettings(data.room?.settings || { rounds: 3, drawTime: 80 });
            setIsSpectator(Boolean(data.isSpectator || location.state?.isSpectator));
            setLastRoundReplay(data.lastRoundReplay || null);
            setRound(data.round ?? 1);
            setDrawerId(data.drawerId || "");
            setIsDrawer(isDrawerNow);
            setChosenWord(data.secretWord || "");
            setWordOptions(data.wordOptions || []);
            setRoundActive(isPlaying);
            setRemaining(data.remaining ?? data.room?.settings?.drawTime ?? 0);
            setDisplayWord(
                isRoundOver
                    ? data.revealedWord
                        ? `The word was: ${data.revealedWord}`
                        : "No word was selected."
                    : isPlaying && data.wordHidden
                        ? "The word is hidden"
                        : isPlaying && data.wordLength
                            ? "_ ".repeat(data.wordLength).trim()
                            : ""
            );
            setHint(data.hint || "");
            setChatMessages(data.chatMessages || []);
            setGuessedPlayerIds(data.guessedPlayers || []);
            setReactions(data.reactions || {
                likes: 0,
                dislikes: 0,
                yourReaction: null
            });
            setMessage(
                isRoundOver
                    ? data.revealedWord
                        ? `${data.drawerName || "The drawer"} picked "${data.revealedWord}".`
                        : "No word was selected."
                    : isPlaying
                        ? "Draw and guess the word!"
                        : data.status === "choosing"
                            ? isDrawerNow ? "Choose a word to draw" : "Drawer is choosing a word..."
                            : "The game is starting..."
            );
            didGuessCorrectlyRef.current = false;
            wasDrawerThisRoundRef.current = isDrawerNow;
            setTurnAnnouncement(null);

            if (roundIntroTimeoutRef.current !== null) {
                window.clearTimeout(roundIntroTimeoutRef.current);
                roundIntroTimeoutRef.current = null;
            }
            if (data.status === "choosing" || isPlaying) {
                setRoundIntro(data.round);
                roundIntroTimeoutRef.current = window.setTimeout(() => {
                    setRoundIntro(null);
                    roundIntroTimeoutRef.current = null;
                }, 2400);
            } else {
                setRoundIntro(null);
            }

            clearCanvas();
            if (Array.isArray(data.canvasHistory)) {
                data.canvasHistory.forEach((action: CanvasAction) => applyAction(action));
            }
        };

        const onModerationReport = (data: {
            reporterName: string;
            playerName: string;
            reason: string;
        }) => {
            setModerationNotice(
                `Report from ${data.reporterName} about ${data.playerName}: ${data.reason}`
            );
        };

        const onVoteKickUpdate = (data: {
            playerId: string;
            votes: number;
            required: number;
        }) => {
            setVoteKickProgress(current => ({
                ...current,
                [data.playerId]: {
                    votes: data.votes,
                    required: data.required
                }
            }));
        };

        const onRoomKicked = (data: { message?: string }) => {
            alert(data.message || "You were removed from the room.");
            navigate("/");
        };

        const onRoomClosed = (data: { message?: string }) => {
            alert(data.message || "This room has closed.");
            navigate("/");
        };

        socket.on("round_start", onRoundStart);
        socket.on("word_options", onWordOptions);
        socket.on("word_chosen", onWordChosen);
        socket.on("your_word", onYourWord);
        socket.on("draw_data", onDrawData);
        socket.on("canvas_fill", onCanvasFill);
        socket.on("canvas_clear", onCanvasClear);
        socket.on("canvas_history", onCanvasHistory);
        socket.on("timer_update", onTimer);
        socket.on("hint_update", onHint);
        socket.on("room_updated", onRoomUpdated);
        socket.on("chat_message", onChatMessage);
        socket.on("guess_result", onGuessResult);
        socket.on("round_end", onRoundEnd);
        socket.on("game_over", onGameOver);
        socket.on("game_cancelled", onGameCancelled);
        socket.on("drawing_reactions", onDrawingReactions);
        socket.on("game_state", onGameState);
        socket.on("moderation_report", onModerationReport);
        socket.on("vote_kick_update", onVoteKickUpdate);
        socket.on("room_kicked", onRoomKicked);
        socket.on("room_closed", onRoomClosed);

        socket.emit("request_game_state", (response: any) => {
            if (!response?.success) {
                setMessage(response?.message || "Unable to sync game state.");
            }
        });

        return () => {
            socket.off("round_start", onRoundStart);
            socket.off("word_options", onWordOptions);
            socket.off("word_chosen", onWordChosen);
            socket.off("your_word", onYourWord);
            socket.off("draw_data", onDrawData);
            socket.off("canvas_fill", onCanvasFill);
            socket.off("canvas_clear", onCanvasClear);
            socket.off("canvas_history", onCanvasHistory);
            socket.off("timer_update", onTimer);
            socket.off("hint_update", onHint);
            socket.off("room_updated", onRoomUpdated);
            socket.off("chat_message", onChatMessage);
            socket.off("guess_result", onGuessResult);
            socket.off("round_end", onRoundEnd);
            socket.off("game_over", onGameOver);
            socket.off("game_cancelled", onGameCancelled);
            socket.off("drawing_reactions", onDrawingReactions);
            socket.off("game_state", onGameState);
            socket.off("moderation_report", onModerationReport);
            socket.off("vote_kick_update", onVoteKickUpdate);
            socket.off("room_kicked", onRoomKicked);
            socket.off("room_closed", onRoomClosed);
        };
    }, [navigate, location.state?.isSpectator]);

    // Auto scroll chat
    useEffect(() => {
        chatEndRef.current?.scrollIntoView({
            behavior: "smooth"
        });
    }, [chatMessages]);

    // Keyboard shortcuts
    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.defaultPrevented) return;

            if (
                event.target instanceof HTMLInputElement ||
                event.target instanceof HTMLTextAreaElement ||
                event.target instanceof HTMLSelectElement ||
                (event.target instanceof HTMLElement && event.target.isContentEditable)
            ) return;

            const key = event.key === " " ? "space" : event.key.toLowerCase();

            if (key === "escape") {
                setSettingsOpen(false);
                setCapturingHotkey(null);
                return;
            }

            if (settingsOpen) return;

            if (
                (event.ctrlKey || event.metaKey) &&
                key === "z"
            ) {
                event.preventDefault();
                undoDrawing();
                return;
            }

            const action = HOTKEY_ACTIONS.find(
                item => hotkeys[item.action].toLowerCase() === key
            )?.action;

            if (!action) return;

            event.preventDefault();
            switch (action) {
                case "brush":
                    setTool("brush");
                    break;
                case "fill":
                    setTool("fill");
                    break;
                case "undo":
                    undoDrawing();
                    break;
                case "clear":
                    clearDrawing();
                    break;
                case "swap":
                    swapDrawingTool();
                    break;
            }
        };

        window.addEventListener("keydown", onKeyDown);

        return () => {
            window.removeEventListener("keydown", onKeyDown);
        };
    });

    // Sort players by score
    const sortedPlayers = [...players].sort(
        (a, b) => b.score - a.score
    );
    const currentDrawer = players.find(player => player.id === drawerId);
    const isHost = socket.id === hostId;
    const totalRounds = roomSettings.rounds ?? 3;
    const turnIsActive =
        roundActive ||
        wordOptions.length > 0 ||
        message === "Drawer is choosing a word...";
    const mobileKeyboardRows = mobileKeyboardLayout === "qwerty"
        ? ["QWERTYUIOP", "ASDFGHJKL", "ZXCVBNM"]
        : ["AZERTYUIOP", "QSDFGHJKLM", "WXCVBN"];

    // Game over screen
    if (gameOver) {
        return (
            <div className="game-page">
                <div className="game-finish">
                    <div className="trophy">🏆</div>

                    <h1>Game Finished!</h1>
                    <h2>Leaderboard</h2>

                    {sortedPlayers.map((player, index) => (
                        <div className="leader-row" key={player.id}>
                            <b>
                                <span className="leader-player">
                                    <span className="leader-rank">#{index + 1}</span>
                                    <AvatarFace avatar={player.avatar} size={36} />
                                    {player.name}
                                </span>
                            </b>

                            <strong>{player.score} pts</strong>
                        </div>
                    ))}

                    <button onClick={() => navigate("/")}>
                        Back to Home
                    </button>
                </div>
            </div>
        );
    }

    return (
        <div className="game-page">

            {/* HEADER */}
            <header className="game-header">
                <div className="game-brand">
                    <span className="game-brand-icon" aria-hidden="true">✎</span>
                    <div>
                        <h1>skribbl.io</h1>
                        <span className="game-brand-caption">DRAW · GUESS · REPEAT</span>
                    </div>
                </div>

                <div className="game-header-details">
                    <div className="header-pill">
                        ROOM <b>{roomCode}</b>
                    </div>

                    <div
                        className="header-pill round-pill"
                        aria-label={`Round ${round} of ${totalRounds}`}
                    >
                        ROUND <b>{round} / {totalRounds}</b>
                    </div>

                    <div
                        className={`game-timer ${remaining <= 15 ? "urgent" : ""}`}
                        aria-live="polite"
                    >
                        <span aria-hidden="true">◷</span> {remaining}s
                    </div>
                </div>

                <div className="game-header-actions">
                    {isSpectator && <span className="spectator-badge">SPECTATING</span>}
                    <button
                        className="settings-trigger"
                        onClick={() => setSettingsOpen(true)}
                        type="button"
                    >
                        Settings
                    </button>
                </div>
            </header>

            {turnAnnouncement && (
                <div
                    className={`turn-announcement ${turnAnnouncement.playerId === socket.id ? "local-turn" : ""}`}
                    role="status"
                    aria-live="polite"
                >
                    <span className="turn-announcement-icon" aria-hidden="true">✎</span>
                    <span className="turn-announcement-copy">
                        <small>
                            ROUND {round} · {turnAnnouncement.playerId === socket.id ? "YOUR TURN" : "NOW DRAWING"}
                        </small>
                        <strong>{turnAnnouncement.playerName}</strong>
                        <span>
                            {turnAnnouncement.playerId === socket.id
                                ? "Choose a word and start drawing!"
                                : "Watch the canvas and get ready to guess!"}
                        </span>
                    </span>
                </div>
            )}

            <div className="game-layout">

                {/* PLAYER SIDEBAR */}
                <aside className="game-sidebar">
                    <div className="sidebar-heading">
                        <div>
                            <span className="section-eyebrow">IN THIS ROOM</span>
                            <h2>Players</h2>
                        </div>
                        <span className="player-count">{players.length}</span>
                    </div>

                    {sortedPlayers.map((player, index) => (
                        <div
                            className={`game-player ${index % 2 === 1 ? "striped" : ""} ${player.id === drawerId && turnIsActive ? "active-drawer" : ""} ${guessedPlayerIds.includes(player.id) ? "correct-guesser" : ""} ${player.id === socket.id ? "is-you" : ""}`}
                            key={player.id}
                        >
                            <span className="player-rank">#{index + 1}</span>
                            <span className="player-summary">
                                <b className="player-name">
                                    {turnIsActive && player.id === drawerId && (
                                        <span className="drawer-pencil" title="Current drawer" aria-label="Current drawer">
                                            ✏
                                        </span>
                                    )}
                                    <span className="player-name-text">{player.name}</span>
                                    {player.id === socket.id && (
                                        <small className="you-label">YOU</small>
                                    )}
                                </b>
                                <span className="player-meta">
                                    <small className="player-score">{player.score} points</small>
                                    {turnIsActive && player.id === drawerId && (
                                        <small className="drawer-status">DRAWING</small>
                                    )}
                                    {guessedPlayerIds.includes(player.id) && (
                                        <small className="guessed-status">GUESSED</small>
                                    )}
                                </span>
                            </span>
                            <AvatarFace avatar={player.avatar} size={40} />
                            {player.id !== socket.id && (
                                <details className="player-menu">
                                    <summary aria-label={`Actions for ${player.name}`}>⋯</summary>
                                    <div className="player-menu-actions">
                                        <button type="button" onClick={() => reportPlayer(player)}>
                                            Report
                                        </button>
                                        {isHost && player.id !== hostId && (
                                            <>
                                                <button type="button" onClick={() => moderatePlayer(player, "kick")}>
                                                    Kick
                                                </button>
                                                <button type="button" onClick={() => moderatePlayer(player, "ban")}>
                                                    Ban
                                                </button>
                                            </>
                                        )}
                                        {!isHost && !isSpectator && player.id !== hostId && players.length >= 3 && (
                                            <button type="button" onClick={() => voteKickPlayer(player)}>
                                                Vote kick
                                                {voteKickProgress[player.id] && (
                                                    <small>
                                                        {voteKickProgress[player.id].votes}/{voteKickProgress[player.id].required}
                                                    </small>
                                                )}
                                            </button>
                                        )}
                                    </div>
                                </details>
                            )}
                        </div>
                    ))}
                    {spectators.length > 0 && (
                        <section className="game-spectators" aria-label="Spectators">
                            <span className="section-eyebrow">WATCHING ({spectators.length})</span>
                            {spectators.map(spectator => (
                                <div className="game-spectator" key={spectator.id}>
                                    <AvatarFace avatar={spectator.avatar} size={28} />
                                    <span>{spectator.name}</span>
                                </div>
                            ))}
                        </section>
                    )}
                </aside>

                {/* DRAWING AREA */}
                <main className="drawing-area">

                    <div className="word-display">
                        {isDrawer && chosenWord
                            ? `Your word: ${chosenWord}`
                            : displayWord || message}
                    </div>
                    {lastRoundReplay && (
                        <div className="replay-banner">
                            <span>
                                Round {lastRoundReplay.round}: {lastRoundReplay.drawerName} drew “{lastRoundReplay.word}”
                            </span>
                            <button
                                type="button"
                                onClick={playLastReplay}
                                disabled={
                                    replayPlaying ||
                                    roundActive ||
                                    lastRoundReplay.actions.length === 0
                                }
                            >
                                {replayPlaying ? "Playing replay…" : "Replay drawing"}
                            </button>
                        </div>
                    )}

                    {!isDrawer && hint && showHints && (
                        <div className="game-hint">
                            💡 Hint: {hint}
                        </div>
                    )}

                    {/* WORD SELECTION */}
                    {isDrawer && wordOptions.length > 0 && (
                        <div className="word-options">
                            <h3>Choose a word to draw</h3>

                            {wordOptions.map(word => (
                                <button
                                    key={word}
                                    onClick={() => chooseWord(word)}
                                >
                                    {word}
                                </button>
                            ))}
                        </div>
                    )}

                    <div className="game-main-content">

                        {/* CANVAS */}
                        <div className="canvas-column">

                            <div className="canvas-label">
                                <span className="drawer-card" aria-live="polite">
                                    {currentDrawer && (
                                        <AvatarFace avatar={currentDrawer.avatar} size={38} />
                                    )}
                                    <span>
                                        <span className="section-eyebrow">
                                            {roundActive ? "NOW DRAWING" : "UP NEXT"}
                                        </span>
                                        <b>{currentDrawer?.name || "Waiting for a player"}</b>
                                    </span>
                                </span>
                                <span className={`turn-indicator ${isDrawer ? "your-turn" : ""}`}>
                                    {isDrawer
                                        ? "Your turn to draw"
                                        : "Watch & guess"}
                                </span>
                            </div>

                            <div className="canvas-stage">
                                <canvas
                                    ref={canvasRef}
                                    width={900}
                                    height={500}
                                    className={`drawing-canvas ${showGrid ? "grid-canvas" : ""
                                        }`}
                                    onPointerDown={startDrawing}
                                    onPointerMove={moveDrawing}
                                    onPointerUp={stopDrawing}
                                    onPointerCancel={stopDrawing}
                                    onPointerLeave={stopDrawing}
                                />

                                {roundIntro !== null && (
                                    <div className="round-intro" role="status" aria-live="polite">
                                        <div className="round-intro-card">
                                            <span>ROUND</span>
                                            <strong>{roundIntro}</strong>
                                            <small>OF {totalRounds}</small>
                                        </div>
                                    </div>
                                )}

                                {mobileChatBubblesEnabled && chatMessages.length > 0 && (
                                    <div className="canvas-chat-bubbles" aria-live="polite">
                                        {chatMessages.slice(-3).map((item, index) => (
                                            <div
                                                className={`canvas-chat-bubble ${item.type === "correct" ? "correct" : ""}`}
                                                key={`${item.playerId}-${chatMessages.length - 3 + index}`}
                                            >
                                                <b>{item.playerName}</b>
                                                <span>{item.text}</span>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>

                            <div className="reaction-bar" aria-label="Drawing reactions">
                                <span className="reaction-prompt">React to the drawing</span>
                                <div className="reaction-buttons">
                                    <button
                                        className={`reaction-button ${reactions.yourReaction === "like" ? "selected" : ""}`}
                                        onClick={() => reactToDrawing("like")}
                                        disabled={!roundActive || isDrawer || isSpectator}
                                        aria-label={`Like drawing, ${reactions.likes} likes`}
                                        aria-pressed={reactions.yourReaction === "like"}
                                        type="button"
                                    >
                                        <span aria-hidden="true">👍</span>
                                        <b>{reactions.likes}</b>
                                    </button>
                                    <button
                                        className={`reaction-button dislike ${reactions.yourReaction === "dislike" ? "selected" : ""}`}
                                        onClick={() => reactToDrawing("dislike")}
                                        disabled={!roundActive || isDrawer || isSpectator}
                                        aria-label={`Dislike drawing, ${reactions.dislikes} dislikes`}
                                        aria-pressed={reactions.yourReaction === "dislike"}
                                        type="button"
                                    >
                                        <span aria-hidden="true">👎</span>
                                        <b>{reactions.dislikes}</b>
                                    </button>
                                </div>
                            </div>

                            {isDrawer && chosenWord && (
                                <div className="drawing-toolbar">
                                    <div className="tool-buttons">
                                        <button
                                            className={tool === "brush" ? "tool-active" : ""}
                                            onClick={() => setTool("brush")}
                                            type="button"
                                        >
                                            🖌 Brush <kbd>{hotkeys.brush}</kbd>
                                        </button>
                                        <button
                                            className={tool === "fill" ? "tool-active" : ""}
                                            onClick={() => setTool("fill")}
                                            type="button"
                                        >
                                            🪣 Fill <kbd>{hotkeys.fill}</kbd>
                                        </button>
                                        <button
                                            className={tool === "eraser" ? "tool-active" : ""}
                                            onClick={() => setTool("eraser")}
                                            type="button"
                                        >
                                            ⌫ Eraser
                                        </button>
                                        <button
                                            className={tool === "eraser" ? "tool-active" : ""}
                                            onClick={swapDrawingTool}
                                            type="button"
                                        >
                                            ⇄ Swap <kbd>{hotkeys.swap}</kbd>
                                        </button>
                                        <button onClick={undoDrawing} type="button">
                                            ↶ Undo <kbd>{hotkeys.undo}</kbd>
                                        </button>
                                        <button onClick={clearDrawing} type="button">
                                            🗑 Clear <kbd>{hotkeys.clear}</kbd>
                                        </button>
                                    </div>

                                    <div className="color-options">
                                        {COLORS.map(item => (
                                            <button
                                                key={item}
                                                className={`color-button ${color === item ? "selected" : ""}`}
                                                style={{ backgroundColor: item }}
                                                onClick={() => {
                                                    setColor(item);
                                                    setTool("brush");
                                                }}
                                                aria-label={`Select ${item}`}
                                                type="button"
                                            />
                                        ))}
                                    </div>

                                    <label className="brush-control">
                                        Brush size <b>{brushSize}px</b>
                                        <input
                                            type="range"
                                            min="2"
                                            max="30"
                                            value={brushSize}
                                            onChange={event =>
                                                setBrushSize(Number(event.target.value))
                                            }
                                        />
                                    </label>
                                </div>
                            )}
                        </div>

                        {/* CHAT */}
                        <section className={`game-chat ${mobileChatInputLayout === "top" ? "chat-input-top" : ""}`}>
                            <div className="chat-heading">
                                <div>
                                    <span className="section-eyebrow">LIVE</span>
                                    <h3>Chat & guesses</h3>
                                </div>
                                <span className="chat-online-dot" aria-label="Live" />
                            </div>

                            <div className="chat-messages">
                                {chatMessages.map((item, index) => (
                                    <div
                                        key={`${item.playerId}-${index}`}
                                        className={`chat-message ${item.type || ""
                                            }`}
                                    >
                                        {item.type === "system-join" || item.type === "system-leave"
                                            ? <span>{item.playerName} {item.text}</span>
                                            : item.type === "correct"
                                                ? <><strong>{item.playerName}</strong> {item.text}</>
                                                : <><strong>{item.playerName}: </strong>{item.text}</>}
                                    </div>
                                ))}

                                <div ref={chatEndRef} />
                            </div>

                            <form
                                onSubmit={sendMessage}
                                className="chat-form"
                            >
                                <input
                                    value={chatInput}
                                    onChange={event =>
                                        setChatInput(event.target.value)
                                    }
                                    placeholder={
                                        isDrawer
                                            ? "You are drawing..."
                                            : "Type your guess here..."
                                    }
                                    disabled={isDrawer || isSpectator || remaining <= 0}
                                    maxLength={150}
                                />

                                <button
                                    type="submit"
                                    disabled={
                                        isDrawer ||
                                        isSpectator ||
                                        !chatInput.trim() ||
                                        remaining <= 0
                                    }
                                >
                                    Send
                                </button>
                            </form>

                            {mobileKeyboardEnabled && !isDrawer && !isSpectator && (
                                <div className="mobile-keyboard" aria-label="On-screen keyboard">
                                    {mobileKeyboardRows.map((row, rowIndex) => (
                                        <div className="mobile-keyboard-row" key={`keyboard-row-${rowIndex}`}>
                                            {Array.from(row).map(letter => (
                                                <button
                                                    key={letter}
                                                    onClick={() => enterMobileKeyboardKey(letter)}
                                                    type="button"
                                                    disabled={remaining <= 0}
                                                >
                                                    {letter}
                                                </button>
                                            ))}
                                        </div>
                                    ))}
                                    <div className="mobile-keyboard-actions">
                                        <button
                                            onClick={() => enterMobileKeyboardKey("Backspace")}
                                            type="button"
                                            aria-label="Delete last character"
                                            disabled={remaining <= 0}
                                        >
                                            ⌫
                                        </button>
                                        <button
                                            className="keyboard-space"
                                            onClick={() => enterMobileKeyboardKey("Space")}
                                            type="button"
                                            disabled={remaining <= 0}
                                        >
                                            Space
                                        </button>
                                        <button
                                            className="keyboard-submit"
                                            onClick={() => submitGuess(chatInput)}
                                            type="button"
                                            disabled={!chatInput.trim() || remaining <= 0}
                                        >
                                            Guess
                                        </button>
                                    </div>
                                </div>
                            )}
                        </section>
                    </div>

                    <p className="game-message" aria-live="polite">
                        {moderationNotice || (isSpectator ? "You are watching as a spectator." : message)}
                    </p>
                </main>
            </div>

            {/* SETTINGS POPUP */}
            {settingsOpen && (
                <div
                    className="settings-backdrop"
                    onMouseDown={event => {
                        if (event.target === event.currentTarget) {
                            setSettingsOpen(false);
                        }
                    }}
                >
                    <div
                        className="settings-modal"
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="game-settings-title"
                    >

                        <button
                            className="modal-close"
                            onClick={() => setSettingsOpen(false)}
                            type="button"
                            aria-label="Close settings"
                        >
                            ×
                        </button>

                        <h2 id="game-settings-title">Settings</h2>

                        <section className="settings-section">
                            <h3>🔊 Volume</h3>
                            <label className="setting-row">
                                <span>Background music</span>
                                <input
                                    type="checkbox"
                                    checked={musicEnabled}
                                    onChange={event => setMusicEnabled(event.target.checked)}
                                />
                            </label>

                            <label className="volume-setting">
                                <span>
                                    <span>Volume</span>
                                    <b>{musicVolume}%</b>
                                </span>
                                <input
                                    type="range"
                                    min="0"
                                    max="100"
                                    step="1"
                                    value={musicVolume}
                                    onChange={event => {
                                        const volume = Number(event.target.value);
                                        setMusicVolume(volume);
                                        setGameAudioVolume(volume / 100);
                                    }}
                                    aria-label="Music and effects volume"
                                />
                            </label>

                            <label className="setting-row">
                                <span>Win, lose & countdown sounds</span>
                                <input
                                    type="checkbox"
                                    checked={soundEnabled}
                                    onChange={event => setSoundEnabled(event.target.checked)}
                                />
                            </label>
                        </section>

                        <section className="settings-section">
                            <div className="settings-section-title">
                                <h3>⌨ Hotkeys</h3>
                                <button
                                    className="reset-hotkeys-button"
                                    onClick={() => {
                                        setHotkeys(DEFAULT_HOTKEYS);
                                        setHotkeyNotice("");
                                        setCapturingHotkey(null);
                                    }}
                                    type="button"
                                >
                                    Reset
                                </button>
                            </div>
                            <div className="hotkey-grid">
                                {HOTKEY_ACTIONS.map(({ action, label }) => (
                                    <label className="hotkey-field" key={action}>
                                        <span>{label}</span>
                                        <input
                                            className={capturingHotkey === action ? "capturing" : ""}
                                            type="text"
                                            value={capturingHotkey === action ? "Press a key" : hotkeys[action]}
                                            readOnly
                                            aria-label={`${label} hotkey`}
                                            onFocus={() => setCapturingHotkey(action)}
                                            onBlur={() => setCapturingHotkey(current => current === action ? null : current)}
                                            onKeyDown={event => {
                                                if (["Tab", "Shift", "Control", "Alt", "Meta"].includes(event.key)) return;
                                                event.preventDefault();
                                                assignHotkey(action, event.key === " " ? "Space" : event.key);
                                            }}
                                        />
                                    </label>
                                ))}
                            </div>
                            <p className="hotkey-notice" aria-live="polite">
                                {hotkeyNotice || "Select a box and press a key to change its shortcut."}
                            </p>
                        </section>

                        <section className="settings-section">
                            <h3>❔ Miscellaneous</h3>
                            <label className="settings-select-row">
                                <span>Mobile Keyboard (Experimental)</span>
                                <select
                                    value={mobileKeyboardEnabled ? "enabled" : "disabled"}
                                    onChange={event => setMobileKeyboardEnabled(event.target.value === "enabled")}
                                >
                                    <option value="disabled">Disabled</option>
                                    <option value="enabled">Enabled</option>
                                </select>
                            </label>

                            <label className="settings-select-row">
                                <span>Mobile Keyboard Language Layout</span>
                                <select
                                    value={mobileKeyboardLayout}
                                    onChange={event => setMobileKeyboardLayout(event.target.value === "azerty" ? "azerty" : "qwerty")}
                                >
                                    <option value="qwerty">English (QWERTY)</option>
                                    <option value="azerty">English (AZERTY)</option>
                                </select>
                            </label>

                            <label className="settings-select-row">
                                <span>Mobile Chat Input Layout</span>
                                <select
                                    value={mobileChatInputLayout}
                                    onChange={event => setMobileChatInputLayout(event.target.value === "top" ? "top" : "bottom")}
                                >
                                    <option value="bottom">Bottom</option>
                                    <option value="top">Top</option>
                                </select>
                            </label>

                            <label className="settings-select-row">
                                <span>Brush Pressure Sensitivity</span>
                                <select
                                    value={brushPressureEnabled ? "on" : "off"}
                                    onChange={event => setBrushPressureEnabled(event.target.value === "on")}
                                >
                                    <option value="on">On</option>
                                    <option value="off">Off</option>
                                </select>
                            </label>

                            <label className="settings-select-row">
                                <span>Mobile Chat Bubbles</span>
                                <select
                                    value={mobileChatBubblesEnabled ? "enabled" : "disabled"}
                                    onChange={event => setMobileChatBubblesEnabled(event.target.value === "enabled")}
                                >
                                    <option value="enabled">Enabled</option>
                                    <option value="disabled">Disabled</option>
                                </select>
                            </label>

                            <label className="setting-row">
                                <span>Show word hints</span>
                                <input
                                    type="checkbox"
                                    checked={showHints}
                                    onChange={event => setShowHints(event.target.checked)}
                                />
                            </label>

                            <label className="setting-row">
                                <span>Canvas grid</span>
                                <input
                                    type="checkbox"
                                    checked={showGrid}
                                    onChange={event => setShowGrid(event.target.checked)}
                                />
                            </label>
                        </section>

                        <p className="shortcut-note">
                            Shortcuts: {hotkeys.brush} = Brush · {hotkeys.fill} = Fill · {hotkeys.undo} = Undo
                            · {hotkeys.clear} = Clear · {hotkeys.swap} = Swap brush/eraser · Ctrl/Cmd + Z = Undo · Esc = Close settings
                        </p>

                        <button
                            className="done-button"
                            onClick={() => setSettingsOpen(false)}
                            type="button"
                        >
                            Done
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}