const express = require("express");
const http = require("http");
const fs = require("fs");
const path = require("path");
const cors = require("cors");
const { Server } = require("socket.io");
const Player = require("./rooms/Player");
const Room = require("./rooms/Room");
const { WORD_CATEGORIES } = require("./game/wordBank");

const app = express();
app.use(cors());
app.use(express.json());

const server = http.createServer(app);

const io = new Server(server, {
    cors: {
        origin: "*",
        methods: ["GET", "POST"]
    }
});

const rooms = new Map();
const playerRooms = new Map();
const quickPlayQueue = new Set();
const PUBLIC_MATCH_WAIT_MS = 4000;
const PUBLIC_JOINABLE_STATUSES = new Set([
    "waiting",
    "starting",
    "choosing",
    "playing",
    "round_over"
]);

const GAME_MODES = new Set(["Normal", "Hidden", "Combination"]);
const SUPPORTED_LANGUAGES = new Set(["English", "Hindi"]);
const MAX_CUSTOM_WORDS_LENGTH = 20000;

function parseCustomWords(value) {
    const seen = new Set();
    return String(value || "")
        .split(/[,\n]/)
        .map(word => word.trim())
        .filter(word => {
            if (!word) return false;
            const key = word.toLocaleLowerCase();
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
        });
}

function getRoomSettings(input, playerCount) {
    const settings = input?.settings || {};
    const maxPlayers = Number(settings.maxPlayers);
    const drawTime = Number(settings.drawTime);
    const rounds = Number(settings.rounds);
    const wordCount = Number(settings.wordCount);
    const hints = Number(settings.hints);
    const language = settings.language;
    const gameMode = settings.gameMode;
    const category = settings.category || "All";
    const customWords = String(settings.customWords || "");
    const customWordsOnly = settings.customWordsOnly === true;
    const words = parseCustomWords(customWords);

    if (!Number.isInteger(maxPlayers) || maxPlayers < 2 || maxPlayers > 20) {
        return { error: "Players must be between 2 and 20." };
    }
    if (maxPlayers < playerCount) {
        return { error: "Players cannot be lower than the number already in the room." };
    }
    if (!SUPPORTED_LANGUAGES.has(language)) {
        return { error: "Choose a supported language." };
    }
    if (!Number.isInteger(drawTime) || drawTime < 15 || drawTime > 240) {
        return { error: "Draw time must be between 15 and 240 seconds." };
    }
    if (!Number.isInteger(rounds) || rounds < 2 || rounds > 10) {
        return { error: "Rounds must be between 2 and 10." };
    }
    if (!GAME_MODES.has(gameMode)) {
        return { error: "Choose a valid game mode." };
    }
    if (!WORD_CATEGORIES.includes(category)) {
        return { error: "Choose a valid word category." };
    }
    if (!Number.isInteger(wordCount) || wordCount < 1 || wordCount > 5) {
        return { error: "Word count must be between 1 and 5." };
    }
    if (!Number.isInteger(hints) || hints < 0 || hints > 5) {
        return { error: "Hints must be between 0 and 5." };
    }
    if (customWords.length > MAX_CUSTOM_WORDS_LENGTH) {
        return { error: "Custom words cannot exceed 20,000 characters." };
    }
    if (words.some(word => [...word].length > 32)) {
        return { error: "Each custom word must be 32 characters or fewer." };
    }
    if ((customWords.trim() !== "" || customWordsOnly) && words.length < 10) {
        return { error: "Enter at least 10 different custom words." };
    }

    return {
        value: {
            maxPlayers,
            language,
            drawTime,
            rounds,
            gameMode,
            wordCount,
            hints,
            category,
            customWords,
            customWordsOnly
        }
    };
}

function generateRoomCode() {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let code;

    do {
        code = "";
        for (let i = 0; i < 6; i++) {
            code += chars[Math.floor(Math.random() * chars.length)];
        }
    } while (rooms.has(code));

    return code;
}

function getPublicRoom(room) {
    return room.getPublicState();
}

function sendRoomUpdate(room) {
    io.to(room.roomCode).emit("room_updated", getPublicRoom(room));
}

function getPlayer(room, id) {
    return room.players.find(player => player.id === id);
}

function getRoomMember(room, id) {
    return room.findMember(id);
}

function addSystemChatMessage(room, player, action) {
    const message = {
        playerId: player.id,
        playerName: player.name,
        text: action === "join" ? "joined the room!" : "left the room!",
        type: `system-${action}`
    };

    room.chatMessages.push(message);
    io.to(room.roomCode).emit("chat_message", message);
}

function clearVotesForMember(room, playerId) {
    room.voteKicks.delete(playerId);
    for (const [targetId, voters] of room.voteKicks) {
        voters.delete(playerId);
        if (voters.size === 0) room.voteKicks.delete(targetId);
    }
}

function createRoomForPlayer(
    socket,
    name,
    avatar,
    isQuickPlay = false,
    language = "English"
) {
    const roomCode = generateRoomCode();
    const hostPlayer = new Player({
        id: socket.id,
        name,
        avatar,
        ready: true
    });
    const room = new Room({
        roomCode,
        hostId: socket.id,
        hostPlayer,
        isQuickPlay,
        language: SUPPORTED_LANGUAGES.has(language) ? language : "English"
    });

    rooms.set(roomCode, room);
    playerRooms.set(socket.id, roomCode);
    socket.join(roomCode);

    return room;
}

function getHint(word, revealedCount) {
    return word.split("").map((letter, index) => {
        if (letter === " ") return " ";
        return index < revealedCount ? letter : "_";
    }).join(" ");
}

function getGameState(room, playerId) {
    const isDrawer = room.currentDrawerId === playerId;
    const isSpectator = room.spectators.some(player => player.id === playerId);
    const wordHidden = room.currentWordMode === "Hidden";
    const reactions = [...room.reactions.values()];
    const remaining = room.status === "playing" && room.roundEndsAt
        ? Math.max(0, Math.ceil((room.roundEndsAt - Date.now()) / 1000))
        : room.status === "round_over"
            ? 0
            : room.settings.drawTime;

    return {
        room: getPublicRoom(room),
        isSpectator,
        status: room.status,
        round: room.currentRound,
        drawerId: room.currentDrawerId,
        drawerName: getPlayer(room, room.currentDrawerId)?.name || "",
        remaining,
        wordLength: room.status === "playing" && !wordHidden
            ? room.word?.length || 0
            : 0,
        wordHidden: room.status === "playing" && wordHidden,
        secretWord: isDrawer && room.status === "playing" ? room.word : "",
        revealedWord: room.status === "round_over" ? room.word : "",
        hint: room.status === "playing" && !wordHidden
            ? getHint(room.word, room.revealedLetters)
            : "",
        wordOptions: isDrawer && room.status === "choosing"
            ? room.wordOptions
            : [],
        chatMessages: room.chatMessages,
        guessedPlayers: room.guessedPlayers,
        canvasHistory: room.canvasHistory,
        lastRoundReplay: room.lastRoundReplay,
        reactions: {
            likes: reactions.filter(reaction => reaction === "like").length,
            dislikes: reactions.filter(reaction => reaction === "dislike").length,
            yourReaction: room.reactions.get(playerId) || null
        }
    };
}

function clearRoundTimer(room) {
    if (room.roundTimer) {
        clearInterval(room.roundTimer);
        room.roundTimer = null;
    }

    room.roundEndsAt = null;
}

function sendRoundStart(room) {
    if (room.players.length < 2) {
        room.status = "waiting";
        sendRoomUpdate(room);
        return;
    }

    clearRoundTimer(room);

    const drawer = room.players[room.currentDrawerIndex];
    if (!drawer) return;

    room.status = "choosing";
    room.currentDrawerId = drawer.id;
    room.currentWordMode = room.game.getRoundMode();
    room.word = null;

    const customWords = parseCustomWords(room.settings.customWords);
    room.wordOptions = room.game.getWordOptions(customWords);

    room.canvasHistory = [];
    room.reactions = new Map();
    room.guessedPlayers = [];
    room.correctGuessCount = 0;
    room.revealedLetters = 0;
    room.chatMessages = [];
    room.lastHintRemaining = null;

    io.to(room.roomCode).emit("round_start", {
        round: room.currentRound,
        drawerId: drawer.id,
        drawerName: drawer.name,
        drawTime: room.settings.drawTime,
        gameMode: room.currentWordMode
    });

    io.to(drawer.id).emit("word_options", {
        words: room.wordOptions
    });

    io.to(room.roomCode).emit("canvas_clear");

    sendRoomUpdate(room);
}

function endRound(roomCode) {
    const room = rooms.get(roomCode);

    if (!room || room.status !== "playing") return;

    clearRoundTimer(room);
    room.status = "round_over";
    const drawer = getPlayer(room, room.currentDrawerId);
    room.lastRoundReplay = {
        round: room.currentRound,
        word: room.word,
        drawerId: room.currentDrawerId,
        drawerName: drawer?.name || "The drawer",
        actions: room.canvasHistory.map(action => ({ ...action }))
    };

    io.to(roomCode).emit("round_end", {
        round: room.currentRound,
        drawerName: drawer?.name,
        word: room.word,
        replay: room.lastRoundReplay,
        scores: room.players.map(player => ({
            id: player.id,
            name: player.name,
            score: player.score
        }))
    });

    sendRoomUpdate(room);

    room.nextRoundTimeout = setTimeout(() => {
        const currentRoom = rooms.get(roomCode);

        if (!currentRoom || currentRoom.status !== "round_over") {
            return;
        }

        currentRoom.nextRoundTimeout = null;
        if (currentRoom.game.advanceTurn()) {
            currentRoom.status = "finished";
            quickPlayQueue.delete(roomCode);

            const leaderboard = currentRoom.game.getLeaderboard();

            io.to(roomCode).emit("game_over", {
                winner: leaderboard[0],
                leaderboard
            });

            sendRoomUpdate(currentRoom);
            return;
        }

        sendRoundStart(currentRoom);
    }, 4000);
}

function startRoundTimer(room) {
    clearRoundTimer(room);

    room.roundEndsAt = Date.now() + room.settings.drawTime * 1000;
    room.lastHintRemaining = null;

    function updateTimer() {
        if (room.status !== "playing") return;

        const remaining = Math.max(
            0,
            Math.ceil((room.roundEndsAt - Date.now()) / 1000)
        );

        io.to(room.roomCode).emit("timer_update", { remaining });

        const hintCount = room.settings.hints;
        const elapsed = room.settings.drawTime - remaining;
        const hintInterval = room.settings.drawTime / (hintCount + 1);
        const dueHints = hintCount > 0
            ? Math.min(hintCount, Math.floor(elapsed / hintInterval))
            : 0;

        if (dueHints > room.revealedLetters) {
            room.revealedLetters = dueHints;
            io.to(room.roomCode).emit("hint_update", {
                hint: room.currentWordMode === "Hidden"
                    ? ""
                    : getHint(room.word, room.revealedLetters)
            });
        }

        if (remaining <= 0) {
            endRound(room.roomCode);
        }
    }

    updateTimer();
    room.roundTimer = setInterval(updateTimer, 250);
}

function startGame(room) {
    if (room.isQuickPlay && room.players.length < room.settings.maxPlayers) {
        quickPlayQueue.add(room.roomCode);
    } else {
        quickPlayQueue.delete(room.roomCode);
    }

    if (room.quickStartTimeout) {
        clearTimeout(room.quickStartTimeout);
        room.quickStartTimeout = null;
    }

    room.quickMatchStarting = false;
    room.status = "starting";
    room.currentRound = 1;
    room.currentDrawerIndex = 0;

    room.players.forEach(player => {
        player.score = 0;
    });

    io.to(room.roomCode).emit(
        "game_started",
        getPublicRoom(room)
    );

    sendRoomUpdate(room);

    setTimeout(() => {
        const currentRoom = rooms.get(room.roomCode);

        if (currentRoom && currentRoom.status === "starting") {
            sendRoundStart(currentRoom);
        }
    }, 500);
}

function scheduleQuickMatchStart(room) {
    if (
        !room.isQuickPlay ||
        room.status !== "waiting" ||
        room.players.length < 2
    ) {
        return;
    }

    if (room.players.length >= room.settings.maxPlayers) {
        startGame(room);
        return;
    }

    if (room.quickMatchStarting) return;

    room.quickMatchStarting = true;
    room.quickStartTimeout = setTimeout(() => {
        const currentRoom = rooms.get(room.roomCode);

        if (!currentRoom || currentRoom.status !== "waiting") {
            return;
        }

        currentRoom.quickStartTimeout = null;

        if (currentRoom.players.length < 2) {
            currentRoom.quickMatchStarting = false;
            quickPlayQueue.add(currentRoom.roomCode);
            return;
        }

        startGame(currentRoom);
    }, PUBLIC_MATCH_WAIT_MS);
}

function leaveRoom(socket) {
    const roomCode = playerRooms.get(socket.id);
    if (!roomCode) return;

    const room = rooms.get(roomCode);

    playerRooms.delete(socket.id);
    socket.leave(roomCode);

    if (!room) return;

    const leavingPlayer = getRoomMember(room, socket.id);
    const wasSpectator = room.spectators.some(player => player.id === socket.id);
    const currentDrawerId = room.currentDrawerId;
    const wasActive = room.status !== "waiting" && room.status !== "finished";
    room.removeMember(socket.id);
    clearVotesForMember(room, socket.id);

    if (wasSpectator) {
        if (room.players.length === 0 && room.spectators.length === 0) {
            rooms.delete(roomCode);
            return;
        }
        sendRoomUpdate(room);
        return;
    }

    if (room.players.length === 0) {
        quickPlayQueue.delete(roomCode);
        clearRoundTimer(room);

        if (room.nextRoundTimeout) {
            clearTimeout(room.nextRoundTimeout);
        }
        if (room.quickStartTimeout) {
            clearTimeout(room.quickStartTimeout);
        }

        room.spectators.forEach(spectator => {
            const spectatorSocket = io.sockets.sockets.get(spectator.id);
            spectatorSocket?.emit("room_closed", {
                message: "The room owner has closed the room."
            });
            spectatorSocket?.leave(roomCode);
            playerRooms.delete(spectator.id);
        });
        rooms.delete(roomCode);
        return;
    }

    if (room.hostId === socket.id) {
        room.hostId = room.players[0].id;
    }

    const canContinuePublicGame =
        wasActive &&
        room.isQuickPlay &&
        room.players.length >= 2 &&
        currentDrawerId !== socket.id;

    if (canContinuePublicGame) {
        const nextDrawerIndex = room.players.findIndex(
            player => player.id === currentDrawerId
        );
        if (nextDrawerIndex >= 0) {
            room.currentDrawerIndex = nextDrawerIndex;
        }
        if (leavingPlayer) {
            addSystemChatMessage(room, leavingPlayer, "leave");
        }
    } else if (wasActive) {
        clearRoundTimer(room);

        if (room.nextRoundTimeout) {
            clearTimeout(room.nextRoundTimeout);
            room.nextRoundTimeout = null;
        }

        room.status = "waiting";
        room.currentDrawerId = null;
        room.word = null;
        room.wordOptions = [];
        room.canvasHistory = [];
        room.reactions.clear();
        room.guessedPlayers = [];
        room.correctGuessCount = 0;
        room.currentRound = 1;
        room.currentDrawerIndex = 0;

        room.players.forEach(player => {
            player.ready = player.id === room.hostId;
            player.score = 0;
        });

        io.to(room.roomCode).emit("game_cancelled", {
            message: "A player left. The game has returned to the lobby."
        });
    }

    if (
        room.isQuickPlay &&
        PUBLIC_JOINABLE_STATUSES.has(room.status) &&
        room.players.length < room.settings.maxPlayers
    ) {
        quickPlayQueue.add(roomCode);
    } else {
        quickPlayQueue.delete(roomCode);
    }

    sendRoomUpdate(room);
}

app.get("/", (req, res) => {
    const indexFile = path.join(__dirname, "../frontend/dist/index.html");
    if (fs.existsSync(indexFile)) {
        return res.sendFile(indexFile);
    }
    return res.send("skribbl.io Backend is Running!");
});

app.get("/healthz", (req, res) => {
    res.status(200).send("ok");
});

const frontendDist = path.join(__dirname, "../frontend/dist");
if (fs.existsSync(frontendDist)) {
    app.use(express.static(frontendDist));
    app.get(/.*/, (req, res, next) => {
        if (path.extname(req.path)) return next();
        res.sendFile(path.join(frontendDist, "index.html"));
    });
}

io.on("connection", socket => {
    console.log("Player connected:", socket.id);

    // CREATE ROOM
    socket.on("create_room", (data, callback) => {
        const name = data?.name?.trim();

        if (playerRooms.has(socket.id)) {
            return callback?.({
                success: false,
                message: "Leave your current room before creating another."
            });
        }

        if (!name) {
            return callback?.({
                success: false,
                message: "Please enter your name."
            });
        }

        const room = createRoomForPlayer(
            socket,
            name,
            data.avatar,
            false,
            data.language
        );

        callback?.({
            success: true,
            roomCode: room.roomCode,
            room: getPublicRoom(room)
        });
    });

    // QUICK PLAY
    socket.on("quick_play", (data, callback) => {
        const name = data?.name?.trim();

        if (!name) {
            return callback?.({
                success: false,
                message: "Please enter your name."
            });
        }

        if (playerRooms.has(socket.id)) {
            return callback?.({
                success: false,
                message: "Leave your current room before starting quick play."
            });
        }

        let room = null;

        for (const roomCode of quickPlayQueue) {
            const queuedRoom = rooms.get(roomCode);

            if (
                !queuedRoom ||
                !queuedRoom.isQuickPlay ||
                !PUBLIC_JOINABLE_STATUSES.has(queuedRoom.status) ||
                queuedRoom.players.length >= queuedRoom.settings.maxPlayers
            ) {
                quickPlayQueue.delete(roomCode);
                continue;
            }

            if (queuedRoom.players.concat(queuedRoom.spectators).some(
                player => player.name.toLocaleLowerCase() === name.toLocaleLowerCase()
            )) {
                continue;
            }

            if (queuedRoom.bannedNames.has(name.toLocaleLowerCase())) {
                continue;
            }

            room = queuedRoom;
            break;
        }

        if (!room) {
            room = createRoomForPlayer(socket, name, data.avatar, true);
            quickPlayQueue.add(room.roomCode);
        } else {
            const wasAlreadyStarted = room.status !== "waiting";
            const player = new Player({
                id: socket.id,
                name,
                avatar: data.avatar || "😀",
                ready: true
            });
            room.addPlayer(player);
            playerRooms.set(socket.id, room.roomCode);
            socket.join(room.roomCode);
            sendRoomUpdate(room);
            if (wasAlreadyStarted) {
                addSystemChatMessage(room, player, "join");
            }
            if (room.players.length >= room.settings.maxPlayers) {
                quickPlayQueue.delete(room.roomCode);
            }
            scheduleQuickMatchStart(room);
        }

        callback?.({
            success: true,
            roomCode: room.roomCode,
            room: getPublicRoom(room)
        });
    });

    socket.on("request_game_state", callback => {
        const room = rooms.get(playerRooms.get(socket.id));

        if (!room || room.status === "waiting" || room.status === "finished") {
            return callback?.({
                success: false,
                message: "There is no active game to join."
            });
        }

        socket.emit("game_state", getGameState(room, socket.id));
        callback?.({ success: true });
    });

    // JOIN ROOM
    socket.on("join_room", (data, callback) => {
        const roomCode = data?.roomCode?.trim().toUpperCase();
        const name = data?.name?.trim();

        if (playerRooms.has(socket.id)) {
            return callback?.({
                success: false,
                message: "Leave your current room before joining another."
            });
        }

        if (!roomCode || !name) {
            return callback?.({
                success: false,
                message: "Room code and name are required."
            });
        }

        const room = rooms.get(roomCode);

        if (!room || room.status !== "waiting") {
            return callback?.({
                success: false,
                message: "Room not found or game already started."
            });
        }

        if (room.bannedNames.has(name.toLocaleLowerCase())) {
            return callback?.({
                success: false,
                message: "You are banned from this room."
            });
        }

        if (room.players.length >= room.settings.maxPlayers) {
            return callback?.({
                success: false,
                message: "Room is full."
            });
        }

        if (room.players.concat(room.spectators).some(
            player => player.name.toLocaleLowerCase() === name.toLocaleLowerCase()
        )) {
            return callback?.({
                success: false,
                message: "This name is already taken."
            });
        }

        room.addPlayer(new Player({
            id: socket.id,
            name,
            avatar: data.avatar || "😀",
            ready: room.isQuickPlay
        }));

        playerRooms.set(socket.id, roomCode);
        socket.join(roomCode);

        sendRoomUpdate(room);
        scheduleQuickMatchStart(room);

        callback?.({
            success: true,
            roomCode,
            room: getPublicRoom(room)
        });
    });

    // SPECTATE
    socket.on("join_spectator", (data, callback) => {
        const roomCode = data?.roomCode?.trim().toUpperCase();
        const name = data?.name?.trim();

        if (playerRooms.has(socket.id)) {
            return callback?.({
                success: false,
                message: "Leave your current room before watching another."
            });
        }

        if (!roomCode || !name) {
            return callback?.({
                success: false,
                message: "Room code and name are required."
            });
        }

        const room = rooms.get(roomCode);
        if (!room || room.status === "finished") {
            return callback?.({
                success: false,
                message: "That room is not available to watch."
            });
        }

        if (room.bannedNames.has(name.toLocaleLowerCase())) {
            return callback?.({
                success: false,
                message: "You are banned from this room."
            });
        }

        if (room.players.concat(room.spectators).some(
            player => player.name.toLocaleLowerCase() === name.toLocaleLowerCase()
        )) {
            return callback?.({
                success: false,
                message: "This name is already taken."
            });
        }

        const spectator = new Player({
            id: socket.id,
            name,
            avatar: data.avatar,
            spectator: true
        });
        room.addSpectator(spectator);
        playerRooms.set(socket.id, roomCode);
        socket.join(roomCode);
        sendRoomUpdate(room);

        callback?.({
            success: true,
            roomCode,
            room: getPublicRoom(room),
            isSpectator: true
        });

        if (room.status !== "waiting") {
            socket.emit("game_state", getGameState(room, socket.id));
        }
    });

    // READY
    socket.on("toggle_ready", callback => {
        const room = rooms.get(playerRooms.get(socket.id));

        if (!room || room.status !== "waiting") {
            return callback?.({
                success: false,
                message: "Room is not available."
            });
        }

        const player = getPlayer(room, socket.id);
        if (!player) {
            return callback?.({
                success: false,
                message: "Spectators cannot ready up."
            });
        }

        player.ready = !player.ready;
        sendRoomUpdate(room);

        callback?.({
            success: true,
            ready: player.ready
        });
    });

    // REPORT A PLAYER
    socket.on("report_player", (data, callback) => {
        const room = rooms.get(playerRooms.get(socket.id));
        const reporter = room && getRoomMember(room, socket.id);
        const target = room && getRoomMember(room, data?.playerId);
        const reason = String(data?.reason || "").trim();

        if (!room || !reporter || !target || reporter.id === target.id) {
            return callback?.({
                success: false,
                message: "Choose another room member to report."
            });
        }

        if (reason.length > 200) {
            return callback?.({
                success: false,
                message: "Report details cannot exceed 200 characters."
            });
        }

        const report = {
            reporterId: reporter.id,
            reporterName: reporter.name,
            playerId: target.id,
            playerName: target.name,
            reason: reason || "No details provided.",
            createdAt: Date.now()
        };
        room.reports.push(report);
        io.to(room.hostId).emit("moderation_report", report);
        callback?.({ success: true });
    });

    // HOST KICK OR BAN
    socket.on("moderate_player", (data, callback) => {
        const room = rooms.get(playerRooms.get(socket.id));
        const action = data?.action;
        const target = room && getRoomMember(room, data?.playerId);

        if (!room || room.hostId !== socket.id) {
            return callback?.({
                success: false,
                message: "Only the host can moderate room members."
            });
        }

        if (!target || target.id === room.hostId || !["kick", "ban"].includes(action)) {
            return callback?.({
                success: false,
                message: "Choose a valid player and moderation action."
            });
        }

        if (action === "ban") {
            room.bannedNames.add(target.name.toLocaleLowerCase());
        }

        const targetSocket = io.sockets.sockets.get(target.id);
        targetSocket?.emit("room_kicked", {
            message: action === "ban"
                ? "You were banned from this room."
                : "The host removed you from this room."
        });
        addSystemChatMessage(room, target, "leave");
        if (targetSocket) leaveRoom(targetSocket);

        callback?.({ success: true, action });
    });

    // VOTE TO KICK A PLAYER
    socket.on("vote_kick", (data, callback) => {
        const room = rooms.get(playerRooms.get(socket.id));
        const voter = room && getPlayer(room, socket.id);
        const target = room && getPlayer(room, data?.playerId);

        if (!room || !voter || !target || voter.id === target.id || target.id === room.hostId) {
            return callback?.({
                success: false,
                message: "Choose another eligible player to vote against."
            });
        }

        if (room.players.length < 3) {
            return callback?.({
                success: false,
                message: "Vote-kick requires at least 3 players."
            });
        }

        const votes = room.voteKicks.get(target.id) || new Set();
        if (votes.has(voter.id)) {
            return callback?.({
                success: false,
                message: "You have already voted against this player."
            });
        }

        votes.add(voter.id);
        room.voteKicks.set(target.id, votes);
        const required = Math.floor((room.players.length - 1) / 2) + 1;
        const update = {
            playerId: target.id,
            votes: votes.size,
            required
        };
        io.to(room.roomCode).emit("vote_kick_update", update);

        if (votes.size >= required) {
            room.voteKicks.delete(target.id);
            const targetSocket = io.sockets.sockets.get(target.id);
            targetSocket?.emit("room_kicked", {
                message: "The room voted to remove you."
            });
            addSystemChatMessage(room, target, "leave");
            if (targetSocket) leaveRoom(targetSocket);
            return callback?.({ success: true, ...update, removed: true });
        }

        callback?.({ success: true, ...update, removed: false });
    });

    // ROOM SETTINGS
    socket.on("update_room_settings", (data, callback) => {
        const room = rooms.get(playerRooms.get(socket.id));

        if (!room || room.status !== "waiting") {
            return callback?.({
                success: false,
                message: "Room settings can only be changed before the game starts."
            });
        }

        if (room.isQuickPlay || room.hostId !== socket.id) {
            return callback?.({
                success: false,
                message: "Only the host can change private room settings."
            });
        }

        const result = getRoomSettings(data, room.players.length);
        if (result.error) {
            return callback?.({
                success: false,
                message: result.error
            });
        }

        room.settings = result.value;
        sendRoomUpdate(room);
        callback?.({
            success: true,
            room: getPublicRoom(room)
        });
    });

    // START GAME
    socket.on("start_game", callback => {
        const room = rooms.get(playerRooms.get(socket.id));

        if (!room) {
            return callback?.({
                success: false,
                message: "Room not found."
            });
        }

        if (room.hostId !== socket.id) {
            return callback?.({
                success: false,
                message: "Only host can start the game."
            });
        }

        if (room.players.length < 2) {
            return callback?.({
                success: false,
                message: "At least 2 players are required."
            });
        }

        if (!room.players.every(player => player.ready)) {
            return callback?.({
                success: false,
                message: "All players must be ready."
            });
        }

        if (room.status !== "waiting") return;

        startGame(room);
        callback?.({ success: true });
    });

    // CHOOSE WORD
    socket.on("word_chosen", (data, callback) => {
        const room = rooms.get(playerRooms.get(socket.id));

        if (!room || room.status !== "choosing") {
            return callback?.({
                success: false,
                message: "Word selection is not available."
            });
        }

        if (room.currentDrawerId !== socket.id) {
            return callback?.({
                success: false,
                message: "Only the drawer can choose the word."
            });
        }

        const chosenWord = data?.word?.trim();

        if (!room.wordOptions.includes(chosenWord)) {
            return callback?.({
                success: false,
                message: "Invalid word."
            });
        }

        room.word = chosenWord;
        room.status = "playing";
        room.guessedPlayers = [];
        room.correctGuessCount = 0;
        room.revealedLetters = 0;

        io.to(room.roomCode).emit("word_chosen", {
            drawerId: room.currentDrawerId,
            wordLength: room.currentWordMode === "Hidden" ? 0 : chosenWord.length,
            wordHidden: room.currentWordMode === "Hidden",
            drawTime: room.settings.drawTime
        });

        io.to(socket.id).emit("your_word", {
            word: chosenWord
        });

        if (room.currentWordMode !== "Hidden") {
            io.to(room.roomCode).emit("hint_update", {
                hint: getHint(chosenWord, 0)
            });
        }

        startRoundTimer(room);
        sendRoomUpdate(room);

        callback?.({ success: true });
    });

    // DRAW STROKE
    socket.on("draw_data", data => {
        const room = rooms.get(playerRooms.get(socket.id));

        if (!room || room.status !== "playing") return;
        if (room.currentDrawerId !== socket.id) return;

        const values = [
            data.x0,
            data.y0,
            data.x1,
            data.y1,
            data.size
        ].map(Number);

        if (!values.every(Number.isFinite)) return;

        const stroke = {
            type: "stroke",
            x0: values[0],
            y0: values[1],
            x1: values[2],
            y1: values[3],
            color: String(data.color || "#000000"),
            size: Math.max(1, Math.min(30, values[4]))
        };

        room.canvasHistory.push(stroke);

        socket.to(room.roomCode).emit("draw_data", stroke);
    });

    // FILL CANVAS
    socket.on("canvas_fill", (data, callback) => {
        const room = rooms.get(playerRooms.get(socket.id));

        if (!room || room.status !== "playing") {
            return callback?.({
                success: false,
                message: "Fill is not available right now."
            });
        }

        if (room.currentDrawerId !== socket.id) {
            return callback?.({
                success: false,
                message: "Only the drawer can fill the canvas."
            });
        }

        const x = Number(data?.x);
        const y = Number(data?.y);
        const color = String(data?.color || "");

        if (
            !Number.isFinite(x) ||
            !Number.isFinite(y) ||
            x < 0 || x > 900 ||
            y < 0 || y > 500 ||
            !/^#[0-9a-fA-F]{6}$/.test(color)
        ) {
            return callback?.({
                success: false,
                message: "Invalid fill action."
            });
        }

        const fillAction = {
            type: "fill",
            x,
            y,
            color
        };

        room.canvasHistory.push(fillAction);

        // Send to everyone, including the drawer.
        io.to(room.roomCode).emit("canvas_fill", fillAction);

        callback?.({ success: true });
    });

    // CLEAR CANVAS
    socket.on("canvas_clear", () => {
        const room = rooms.get(playerRooms.get(socket.id));

        if (!room || room.status !== "playing") return;
        if (room.currentDrawerId !== socket.id) return;

        room.canvasHistory = [];

        io.to(room.roomCode).emit("canvas_clear");
    });

    // UNDO LAST ACTION
    socket.on("draw_undo", () => {
        const room = rooms.get(playerRooms.get(socket.id));

        if (!room || room.status !== "playing") return;
        if (room.currentDrawerId !== socket.id) return;

        room.canvasHistory.pop();

        io.to(room.roomCode).emit(
            "canvas_history",
            room.canvasHistory
        );
    });

    // DRAWING REACTIONS
    socket.on("drawing_reaction", (data, callback) => {
        const room = rooms.get(playerRooms.get(socket.id));
        const reaction = data?.reaction;

        if (!room || room.status !== "playing") {
            return callback?.({
                success: false,
                message: "Reactions are only available during a drawing round."
            });
        }

        if (socket.id === room.currentDrawerId) {
            return callback?.({
                success: false,
                message: "The drawer cannot react to their own drawing."
            });
        }

        if (reaction !== "like" && reaction !== "dislike") {
            return callback?.({
                success: false,
                message: "Choose a valid drawing reaction."
            });
        }

        const currentReaction = room.reactions.get(socket.id);
        const nextReaction = currentReaction === reaction ? null : reaction;

        if (nextReaction) {
            room.reactions.set(socket.id, nextReaction);
        } else {
            room.reactions.delete(socket.id);
        }

        let likes = 0;
        let dislikes = 0;

        for (const value of room.reactions.values()) {
            if (value === "like") likes++;
            if (value === "dislike") dislikes++;
        }

        const update = {
            likes,
            dislikes,
            playerId: socket.id,
            reaction: nextReaction
        };

        io.to(room.roomCode).emit("drawing_reactions", update);
        callback?.({ success: true, ...update });
    });

    // NORMAL CHAT
    socket.on("chat", (data, callback) => {
        const room = rooms.get(playerRooms.get(socket.id));
        const messageText = data?.text?.trim();

        if (!room || !messageText || room.status !== "playing") {
            return callback?.({
                success: false,
                message: "Message cannot be sent."
            });
        }

        if (messageText.length > 150) {
            return callback?.({
                success: false,
                message: "Message is too long."
            });
        }

        const player = getPlayer(room, socket.id);
        if (!player) {
            return callback?.({
                success: false,
                message: "Spectators cannot send chat messages."
            });
        }

        if (socket.id === room.currentDrawerId) {
            return callback?.({
                success: false,
                message: "Drawer cannot send chat during drawing."
            });
        }

        const message = {
            playerId: socket.id,
            playerName: player.name,
            text: messageText,
            type: "chat"
        };

        room.chatMessages.push(message);
        io.to(room.roomCode).emit("chat_message", message);

        callback?.({ success: true });
    });

    // GUESS WORD
    socket.on("guess", (data, callback) => {
        const room = rooms.get(playerRooms.get(socket.id));
        const text = data?.text?.trim();

        if (!room || room.status !== "playing" || !text) {
            return callback?.({
                success: false,
                message: "Guess cannot be submitted."
            });
        }

        if (text.length > 150) {
            return callback?.({
                success: false,
                message: "Guess is too long."
            });
        }

        if (socket.id === room.currentDrawerId) {
            return callback?.({
                success: false,
                message: "Drawer cannot guess their own word."
            });
        }

        const player = getPlayer(room, socket.id);
        if (!player) {
            return callback?.({
                success: false,
                message: "Spectators cannot submit guesses."
            });
        }

        if (room.guessedPlayers.includes(socket.id)) {
            return callback?.({
                success: true,
                correct: true,
                alreadyGuessed: true
            });
        }

        const normalizedGuess = text.toLowerCase().replace(/\s+/g, " ");
        const normalizedWord = room.word.toLowerCase().replace(/\s+/g, " ");

        const correct = normalizedGuess === normalizedWord;

        if (correct) {
            room.guessedPlayers.push(socket.id);
            room.correctGuessCount++;

            const remaining = Math.max(
                0,
                Math.ceil((room.roundEndsAt - Date.now()) / 1000)
            );

            const drawer = getPlayer(room, room.currentDrawerId);
            const { points } = room.game.awardCorrectGuess(
                player,
                drawer,
                remaining
            );

            const chatMessage = {
                playerId: socket.id,
                playerName: player.name,
                text: "guessed the word!",
                type: "correct"
            };
            room.chatMessages.push(chatMessage);

            io.to(room.roomCode).emit("guess_result", {
                correct: true,
                playerId: socket.id,
                playerName: player.name,
                points,
                message: chatMessage.text
            });

            sendRoomUpdate(room);

            callback?.({
                success: true,
                correct: true,
                points
            });

            const eligiblePlayers = room.players.filter(
                item => item.id !== room.currentDrawerId
            );

            const allGuessed = eligiblePlayers.every(
                item => room.guessedPlayers.includes(item.id)
            );

            if (allGuessed) {
                endRound(room.roomCode);
            }

            return;
        }

        const chatMessage = {
            playerId: socket.id,
            playerName: player.name,
            text,
            type: "guess"
        };
        room.chatMessages.push(chatMessage);

        io.to(room.roomCode).emit("guess_result", {
            correct: false,
            playerId: socket.id,
            playerName: player.name,
            points: 0,
            message: chatMessage.text
        });

        callback?.({
            success: true,
            correct: false
        });
    });

    // LEAVE ROOM
    socket.on("leave_room", () => {
        leaveRoom(socket);
    });

    // DISCONNECT
    socket.on("disconnect", () => {
        console.log("Player disconnected:", socket.id);
        leaveRoom(socket);
    });
});

const PORT = process.env.PORT || 5000;

server.listen(PORT, () => {
    console.log(`skribbl.io server running on port ${ PORT } `);
});