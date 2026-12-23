const test = require("node:test");
const assert = require("node:assert/strict");
const GameSession = require("../game/GameSession");
const Player = require("../rooms/Player");
const Room = require("../rooms/Room");
const { WORD_BANK } = require("../game/wordBank");

function createRoom(settings = {}) {
    const host = new Player({ id: "host", name: "Host" });
    const room = new Room({
        roomCode: "ABC123",
        hostId: host.id,
        hostPlayer: host
    });
    room.settings = {
        ...room.settings,
        ...settings
    };
    return room;
}

test("word options respect the selected category", () => {
    const room = createRoom({
        language: "English",
        category: "Animals",
        wordCount: 5
    });

    const options = room.game.getWordOptions([]);
    const animalWords = new Set(
        WORD_BANK
            .filter(word => word.category === "Animals")
            .map(word => word.English)
    );

    assert.ok(options.length > 0);
    assert.ok(options.every(word => animalWords.has(word)));
});

test("custom-only mode does not mix in built-in words", () => {
    const room = createRoom({
        category: "Animals",
        customWordsOnly: true,
        wordCount: 3
    });

    const options = room.game.getWordOptions([
        "Custom one",
        "Custom two",
        "Custom three",
        "Custom four"
    ]);

    assert.equal(options.length, 3);
    assert.ok(options.every(word => word.startsWith("Custom ")));
});

test("turn advancement moves to the next round after all players draw", () => {
    const room = createRoom({ rounds: 2 });
    room.addPlayer(new Player({ id: "guest", name: "Guest" }));
    const session = new GameSession(room);

    assert.equal(session.advanceTurn(), false);
    assert.equal(room.currentDrawerIndex, 1);
    assert.equal(room.currentRound, 1);
    assert.equal(session.advanceTurn(), false);
    assert.equal(room.currentDrawerIndex, 0);
    assert.equal(room.currentRound, 2);
    assert.equal(session.advanceTurn(), false);
    assert.equal(session.advanceTurn(), true);
});

test("correct guesses award points to both guesser and drawer", () => {
    const room = createRoom({ drawTime: 100 });
    const guesser = new Player({ id: "guest", name: "Guest" });
    const result = room.game.awardCorrectGuess(guesser, room.players[0], 50);

    assert.deepEqual(result, { points: 50, drawerPoints: 25 });
    assert.equal(guesser.score, 50);
    assert.equal(room.players[0].score, 25);
});

test("room state keeps spectators separate from player capacity", () => {
    const room = createRoom({ maxPlayers: 2 });
    room.addSpectator(new Player({
        id: "watcher",
        name: "Watcher",
        spectator: true
    }));
    const state = room.getPublicState();

    assert.equal(state.players.length, 1);
    assert.equal(state.spectators.length, 1);
    assert.equal(state.spectators[0].spectator, true);
});
