class Player {
    constructor({ id, name, avatar, score = 0, ready = false, spectator = false }) {
        this.id = id;
        this.name = name;
        this.avatar = avatar || "😀";
        this.score = score;
        this.ready = ready;
        this.spectator = spectator;
    }
}

module.exports = Player;
