let audioContext: AudioContext | null = null;
let masterGain: GainNode | null = null;
let musicTimer: number | null = null;
let musicStep = 0;
let effectsEnabled = false;
let musicEnabled = false;
let masterVolume = 0.6;

const melody = [523.25, 659.25, 783.99, 659.25, 587.33, 698.46, 880, 698.46];

function getAudioContext() {
    if (!audioContext) {
        audioContext = new window.AudioContext();
        masterGain = audioContext.createGain();
        masterGain.gain.value = masterVolume;
        masterGain.connect(audioContext.destination);
    }

    if (audioContext.state === "suspended") void audioContext.resume();
    return audioContext;
}

function playTone(
    frequency: number,
    startAt: number,
    duration: number,
    volume: number,
    waveform: OscillatorType = "sine"
) {
    const context = getAudioContext();
    const oscillator = context.createOscillator();
    const envelope = context.createGain();

    oscillator.type = waveform;
    oscillator.frequency.setValueAtTime(frequency, startAt);
    envelope.gain.setValueAtTime(0.0001, startAt);
    envelope.gain.exponentialRampToValueAtTime(volume, startAt + 0.025);
    envelope.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);

    oscillator.connect(envelope);
    envelope.connect(masterGain!);
    oscillator.start(startAt);
    oscillator.stop(startAt + duration + 0.02);
    oscillator.onended = () => {
        oscillator.disconnect();
        envelope.disconnect();
    };
}

function stopMusic() {
    if (musicTimer !== null) {
        window.clearInterval(musicTimer);
        musicTimer = null;
    }
}

export function setBackgroundMusicEnabled(enabled: boolean) {
    musicEnabled = enabled;
    stopMusic();

    if (!enabled) return;

    const context = getAudioContext();
    musicStep = 0;
    const playNextNote = () => {
        if (!musicEnabled) return;
        const note = melody[musicStep % melody.length];
        playTone(note, context.currentTime, 0.32, 0.12);
        musicStep += 1;
    };

    playNextNote();
    musicTimer = window.setInterval(playNextNote, 420);
}

export function setGameAudioEnabled(enabled: boolean) {
    effectsEnabled = enabled;
}

export function playTurnCue() {
    if (!musicEnabled) return;

    const context = getAudioContext();
    [659.25, 783.99, 1046.5].forEach((note, index) => {
        playTone(
            note,
            context.currentTime + index * 0.12,
            0.18,
            0.1,
            "triangle"
        );
    });
}

export function setGameAudioVolume(volume: number) {
    masterVolume = Math.max(0, Math.min(1, volume));

    if (audioContext && masterGain) {
        const now = audioContext.currentTime;
        masterGain.gain.setTargetAtTime(
            masterVolume,
            now,
            0.015
        );
    }
}

export function stopGameMusic() {
    musicEnabled = false;
    stopMusic();
}

function playCue(notes: number[], duration: number, spacing: number) {
    if (!effectsEnabled) return;

    const context = getAudioContext();
    notes.forEach((note, index) => {
        playTone(
            note,
            context.currentTime + index * spacing,
            duration,
            0.075,
            "triangle"
        );
    });
}

export function playWinCue() {
    playCue(
        [523.25, 659.25, 783.99, 1046.5, 1318.51, 1046.5, 1318.51],
        0.38,
        0.16
    );
}

export function playLoseCue() {
    playCue([392, 369.99, 329.63, 261.63], 0.38, 0.2);
}
