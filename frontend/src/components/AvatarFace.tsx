import {
    AVATAR_EYES,
    AVATAR_MOUTHS,
    AVATAR_SKINS,
    readAvatar
} from "./avatar";
import type { EyeStyle, MouthStyle } from "./avatar";

interface AvatarFaceProps {
    avatar: string;
    size?: number;
}

export default function AvatarFace({ avatar, size = 42 }: AvatarFaceProps) {
    const profile = readAvatar(avatar);

    if (!profile) {
        return (
            <span
                className="avatar-legacy"
                style={{ width: size, height: size, fontSize: size * 0.68 }}
                aria-label="Player avatar"
            >
                {avatar || "🙂"}
            </span>
        );
    }

    const eyeStyle: EyeStyle = AVATAR_EYES[profile.eyes];
    const mouthStyle: MouthStyle = AVATAR_MOUTHS[profile.mouth];

    return (
        <svg
            className="avatar-face"
            width={size}
            height={size}
            viewBox="0 0 64 64"
            role="img"
            aria-label="Custom player avatar"
        >
            <circle cx="32" cy="32" r="30" fill="#fff" />
            <circle
                cx="32"
                cy="32"
                r="27"
                fill={AVATAR_SKINS[profile.skin]}
                stroke="#202331"
                strokeWidth="2"
            />
            {eyeStyle === "wink" ? (
                <>
                    <circle cx="23" cy="27" r="2.5" fill="#202331" />
                    <path
                        d="M37 27q4 4 8 0"
                        fill="none"
                        stroke="#202331"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                    />
                </>
            ) : eyeStyle === "happy" ? (
                <>
                    <path
                        d="M19 28q4-6 8 0M37 28q4-6 8 0"
                        fill="none"
                        stroke="#202331"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                    />
                </>
            ) : (
                <>
                    <ellipse cx="23" cy="27" rx="2.5" ry="3.5" fill="#202331" />
                    <ellipse cx="41" cy="27" rx="2.5" ry="3.5" fill="#202331" />
                </>
            )}
            {mouthStyle === "surprised" ? (
                <ellipse
                    cx="32"
                    cy="43"
                    rx="4"
                    ry="5"
                    fill="#202331"
                />
            ) : (
                <path
                    d={mouthStyle === "grin" ? "M21 39q11 16 22 0" : "M23 39q9 11 18 0"}
                    fill={mouthStyle === "grin" ? "#fff" : "none"}
                    stroke="#202331"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                />
            )}
            <circle cx="15" cy="38" r="3" fill="#f08d83" opacity=".55" />
            <circle cx="49" cy="38" r="3" fill="#f08d83" opacity=".55" />
        </svg>
    );
}
