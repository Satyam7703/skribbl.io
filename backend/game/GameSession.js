const { WORD_BANK } = require("./wordBank");

function shuffle(items) {
    const shuffled = items.slice();
    for (let index = shuffled.length - 1; index > 0; index--) {
        const swapIndex = Math.floor(Math.random() * (index + 1));
        [shuffled[index], shuffled[swapIndex]] = [
            shuffled[swapIndex],
            shuffled[index]
        ];
    }
    return shuffled;
}

class GameSession {
    constructor(room) {
        this.room = room;
    }

    getRoundMode() {
        const { gameMode } = this.room.settings;
        if (gameMode === "Combination") {
            return this.room.currentRound % 2 === 0 ? "Hidden" : "Normal";
        }
        return gameMode;
    }

    getWordOptions(customWords) {
        const { language, category, customWordsOnly, wordCount } = this.room.settings;
        const builtInWords = WORD_BANK
            .filter(word => category === "All" || word.category === category)
            .map(word => word[language])
            .filter(Boolean);
        const pool = customWordsOnly
            ? customWords
            : [...builtInWords, ...customWords];

        return shuffle(pool).slice(0, Math.min(wordCount, pool.length));
    }

    advanceTurn() {
        const room = this.room;
        room.currentDrawerIndex++;

        if (room.currentDrawerIndex >= room.players.length) {
            room.currentDrawerIndex = 0;
            room.currentRound++;
        }

        return room.currentRound > room.settings.rounds;
    }

    awardCorrectGuess(guesser, drawer, remaining) {
        const drawTime = this.room.settings.drawTime;
        const points = Math.max(10, Math.round(100 * (remaining / drawTime)));
        const drawerPoints = Math.max(10, Math.round(50 * (remaining / drawTime)));

        guesser.score += points;
        if (drawer) drawer.score += drawerPoints;

        return { points, drawerPoints };
    }

    getLeaderboard() {
        return [...this.room.players].sort((a, b) => b.score - a.score);
    }
}

module.exports = GameSession;
