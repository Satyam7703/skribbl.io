export const AVATAR_SKINS = [
    "#f8d6ad",
    "#e8b88e",
    "#c98f67",
    "#9a6246",
    "#704b3b",
    "#f0c7a4"
];

export const AVATAR_EYES = ["round", "happy", "wink"] as const;
export const AVATAR_MOUTHS = ["smile", "grin", "surprised"] as const;

export type EyeStyle = (typeof AVATAR_EYES)[number];
export type MouthStyle = (typeof AVATAR_MOUTHS)[number];

interface AvatarProfile {
    skin: number;
    eyes: number;
    mouth: number;
}

export function createAvatar(skin: number, eyes: number, mouth: number) {
    return `drawly-v1:${skin}.${eyes}.${mouth}`;
}

export function readAvatar(avatar: string): AvatarProfile | null {
    const match = /^drawly-v1:(\d+)\.(\d+)\.(\d+)$/.exec(avatar);

    if (!match) return null;

    return {
        skin: Number(match[1]) % AVATAR_SKINS.length,
        eyes: Number(match[2]) % AVATAR_EYES.length,
        mouth: Number(match[3]) % AVATAR_MOUTHS.length
    };
}
