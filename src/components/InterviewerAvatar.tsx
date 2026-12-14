/** The conversational mock interview's interviewer: an illustrated HR
 * professional who visibly speaks (moving mouth, pulsing rings like Boss's
 * voice orb), listens (green glow) and thinks (dots). Drawn in SVG so it
 * needs no image files and stays sharp at any size. */

export type InterviewerMood = "idle" | "speaking" | "listening" | "thinking";

interface Props {
  mood: InterviewerMood;
  name?: string;
  title?: string;
  size?: number;
}

const MOOD_LABEL: Record<InterviewerMood, string> = {
  idle: "Ready",
  speaking: "Speaking",
  listening: "Listening",
  thinking: "Thinking",
};

export default function InterviewerAvatar({ mood, name = "Alex", title = "HR Interviewer", size = 132 }: Props) {
  return <figure className={`interviewer-avatar mood-${mood}`} style={{ ["--avatar-size" as string]: `${size}px` }}>
    <div className="interviewer-avatar-stage">
      <span className="interviewer-avatar-ring" aria-hidden="true" />
      <span className="interviewer-avatar-ring second" aria-hidden="true" />
      <svg className="interviewer-avatar-art" viewBox="0 0 200 200" role="img" aria-label={`${name}, ${title}, ${MOOD_LABEL[mood].toLowerCase()}`}>
        <defs>
          <linearGradient id="ia-bg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#e8f1ff" />
            <stop offset="1" stopColor="#c9dcf7" />
          </linearGradient>
          <linearGradient id="ia-suit" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#24365c" />
            <stop offset="1" stopColor="#16223d" />
          </linearGradient>
          <clipPath id="ia-circle"><circle cx="100" cy="100" r="96" /></clipPath>
        </defs>
        <g clipPath="url(#ia-circle)">
          <circle cx="100" cy="100" r="96" fill="url(#ia-bg)" />
          {/* Shoulders: blazer, shirt, tie */}
          <path d="M28 200 C30 160 58 142 100 140 C142 142 170 160 172 200 Z" fill="url(#ia-suit)" />
          <path d="M82 141 L100 172 L118 141 C112 139 106 138 100 138 C94 138 88 139 82 141 Z" fill="#f7f9fc" />
          <path d="M96 150 L104 150 L107 176 L100 186 L93 176 Z" fill="#3b6fd8" />
          <path d="M82 141 L100 172 L90 178 L72 150 Z" fill="#1d2c4c" />
          <path d="M118 141 L100 172 L110 178 L128 150 Z" fill="#1d2c4c" />
          {/* Neck and head */}
          <path d="M88 118 L112 118 L112 142 C106 147 94 147 88 142 Z" fill="#d9a07a" />
          <ellipse cx="100" cy="88" rx="34" ry="40" fill="#e8b48f" />
          <ellipse cx="66" cy="92" rx="6" ry="9" fill="#dca582" />
          <ellipse cx="134" cy="92" rx="6" ry="9" fill="#dca582" />
          {/* Hair */}
          <path d="M65 84 C62 56 80 42 101 42 C124 42 140 56 136 84 C131 70 122 62 108 60 C96 66 80 68 65 84 Z" fill="#2b2220" />
          {/* Brows */}
          <path d="M80 77 Q88 73 95 77" stroke="#2b2220" strokeWidth="3" strokeLinecap="round" fill="none" />
          <path d="M105 77 Q112 73 120 77" stroke="#2b2220" strokeWidth="3" strokeLinecap="round" fill="none" />
          {/* Eyes (blink) */}
          <g className="interviewer-avatar-eyes">
            <ellipse cx="88" cy="88" rx="4" ry="4.5" fill="#2b2220" />
            <ellipse cx="112" cy="88" rx="4" ry="4.5" fill="#2b2220" />
          </g>
          {/* Nose */}
          <path d="M100 92 Q97 102 101 104" stroke="#c98d68" strokeWidth="2.4" strokeLinecap="round" fill="none" />
          {/* Mouth: a smile at rest, opening and closing while speaking */}
          <path className="interviewer-avatar-smile" d="M88 111 Q100 120 112 111" stroke="#9c4f3f" strokeWidth="3" strokeLinecap="round" fill="none" />
          <ellipse className="interviewer-avatar-mouth" cx="100" cy="113" rx="9" ry="6" fill="#7a2f2a" />
        </g>
      </svg>
      <span className="interviewer-avatar-dots" aria-hidden="true"><i /><i /><i /></span>
    </div>
    <figcaption>
      <strong>{name}</strong>
      <small>{title}</small>
      <span className="interviewer-avatar-status" aria-live="polite"><i aria-hidden="true" />{MOOD_LABEL[mood]}</span>
    </figcaption>
  </figure>;
}
