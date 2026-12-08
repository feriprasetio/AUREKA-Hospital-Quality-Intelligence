import type { CSSProperties } from 'react'

export default function NaraAvatar({ size = 34 }: { size?: number }) {
  return <span className="naraAvatar naraOrangutan" style={{width:size,height:size} as CSSProperties}>
    <svg viewBox="0 0 140 140" role="img" aria-label="NARA, maskot orangutan medis" xmlns="http://www.w3.org/2000/svg">
      <g className="naraMascotBody">
        <path d="M25 139V114Q25 91 70 91T115 114V139" fill="#f8fafc" stroke="#94a3b8" strokeWidth="2"/>
        <path d="M53 95L70 115 87 95M70 115V139" fill="none" stroke="#64748b" strokeWidth="2"/>
        <path d="M49 98V117Q49 131 60 131Q71 131 71 119M91 98V111" stroke="#334155" strokeWidth="3" fill="none"/>
        <circle cx="91" cy="115" r="5" fill="#94a3b8"/>
        <rect x="83" y="124" width="17" height="11" rx="2" fill="var(--accent, #2876bd)"/>
        <path d="M91.5 126v7m-3.5-3.5h7" stroke="#fff" strokeWidth="1.5"/>
        <g className="naraMascotArm">
          <path d="M31 110Q15 114 13 92" fill="none" stroke="#f8fafc" strokeWidth="12" strokeLinecap="round"/>
          <path d="M13 92l-1-9" stroke="#a64d27" strokeWidth="11" strokeLinecap="round"/>
          <path d="M8 86l-3-6m8 4 1-8m3 11 5-5" stroke="#a64d27" strokeWidth="4" strokeLinecap="round"/>
        </g>
        <g className="naraMascotTrack"><g className="naraMascotHead">
          <ellipse cx="31" cy="63" rx="13" ry="18" fill="#a64d27"/>
          <ellipse cx="109" cy="63" rx="13" ry="18" fill="#a64d27"/>
          <path d="M25 54Q20 25 48 17L59 6 65 16 79 5 84 16Q116 21 115 54L109 81Q100 102 70 102T31 81Z" fill="#ad522b"/>
          <path d="M37 56Q40 32 57 34Q70 34 70 44Q70 34 83 34Q100 32 103 56L99 77Q94 94 70 94T41 77Z" fill="#deb08a"/>
          <g className="naraMascotEyes">
            <ellipse cx="54" cy="59" rx="5" ry="6" fill="#30221d"/>
            <ellipse cx="86" cy="59" rx="5" ry="6" fill="#30221d"/>
            <circle cx="55.5" cy="57" r="1.6" fill="#fff"/><circle cx="87.5" cy="57" r="1.6" fill="#fff"/>
          </g>
          <ellipse cx="70" cy="75" rx="9" ry="6" fill="#a96f51"/>
          <path className="naraMascotSmile" d="M59 82Q70 91 81 82" fill="none" stroke="#523328" strokeWidth="2.5" strokeLinecap="round"/>
          <ellipse className="naraMascotMouth" cx="70" cy="85" rx="7" ry="4" fill="#523328"/>
        </g></g>
      </g>
    </svg>
  </span>
}
