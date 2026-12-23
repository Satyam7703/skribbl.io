const GameSession = require("../game/GameSession");

class Room {
    constructor({ roomCode, hostId, hostPlayer, isQuickPlay = false, language = "English" }) {
        this.roomCode = roomCode;
        this.hostId = hostId;
        this.players = [hostPlayer];
        this.spectators = [];
        this.status = "waiting";
        this.settings = {
            maxPlayers: 8,
            language,
            rounds: 3,
            drawTime: 80,
            gameMode: "Normal",
            wordCount: 3,
            hints: 2,
            category: "All",
            customWords: "",
            customWordsOnly: false
        };
        this.currentRound = 1;
        this.currentDrawerIndex = 0;
        this.currentDrawerId = null;
        this.currentWordMode = null;
        this.word = null;
        this.wordOptions = [];
        this.canvasHistory = [];
        this.lastRoundReplay = null;
        this.reactions = new Map();
        this.roundTimer = null;
        this.roundEndsAt = null;
        this.nextRoundTimeout = null;
        this.quickStartTimeout = null;
        this.isQuickPlay = isQuickPlay;
        this.guessedPlayers = [];
        this.correctGuessCount = 0;
        this.revealedLetters = 0;
        this.lastHintRemaining = null;
        this.chatMessages = [];
        this.bannedNames = new Set();
        this.voteKicks = new Map();
        this.reports = [];
        this.game = new GameSession(this);
    }

    addPlayer(player) {
        this.players.push(player);
    }

    addSpectator(player) {
        this.spectators.push(player);
    }

    removeMember(id) {
        for (const members of [this.players, this.spectators]) {
            const index = members.findIndex(member => member.id === id);
            if (index !== -1) return members.splice(index, 1)[0];
        }
        return null;
    }

    findMember(id) {
        return this.players.find(player => player.id === id) ||
            this.spectators.find(player => player.id === id);
    }

    getPublicState() {
        return {
            roomCode: this.roomCode,
            hostId: this.hostId,
            players: this.players,
            spectators: this.spectators,
            status: this.status,
            isQuickPlay: this.isQuickPlay,
            settings: this.settings,
            currentRound: this.currentRound,
            currentDrawerIndex: this.currentDrawerIndex,
            currentDrawerId: this.currentDrawerId
        };
    }
}

module.exports = Room;
