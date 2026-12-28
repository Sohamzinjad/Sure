// Three scenes share a horizon and palette structure.
function Pine({
  x,
  y,
  h,
  fill,
}: {
  x: number;
  y: number;
  h: number;
  fill: string;
}) {
  return (
    <path
      fill={fill}
      transform={`translate(${x} ${y}) scale(${h / 100})`}
      d="M-2 0v-15h-19l11-22h-7l10-21h-6L0-100l13 42H7l10 21h-7l11 22H2V0Z"
    />
  );
}
export function Landscape({ profile }: { profile: string }) {
  const home = profile === "priya-v1" || profile === "priya-cards-v1",
    sky = profile === "sneha-v1" || profile === "sneha-student-v1";
  const [top, base, glow, far, mid, near, dark] = home
    ? [
        "#bcb2df",
        "#fce1ce",
        "#fff3ce",
        "#b39ac6",
        "#8778ad",
        "#524b83",
        "#2a2b58",
      ]
    : sky
      ? [
          "#ffb788",
          "#ffe7af",
          "#fff6ce",
          "#ec9964",
          "#d26946",
          "#a64437",
          "#662b32",
        ]
      : [
          "#77c8bd",
          "#fff0bd",
          "#fff6c7",
          "#79b3a0",
          "#379389",
          "#166660",
          "#083d40",
        ];
  const gradient = profile + "sky";
  return (
    <svg
      className="scene"
      aria-hidden="true"
      viewBox="0 0 400 226"
      preserveAspectRatio="xMidYMid slice"
    >
      <defs>
        <linearGradient id={gradient} x2="0" y2="1">
          <stop stopColor={top} />
          <stop offset=".78" stopColor={base} />
        </linearGradient>
        <linearGradient id={profile + "face"} x2="1" y2="1">
          <stop stopColor="#1b7c6b" />
          <stop offset="1" stopColor="#073437" />
        </linearGradient>
        <filter id={profile + "noise"}>
          <feTurbulence
            type="fractalNoise"
            baseFrequency=".65"
            numOctaves="3"
            stitchTiles="stitch"
          />
        </filter>
      </defs>
      <path fill={`url(#${gradient})`} d="M0 0h400v226H0z" />
      <circle
        cx={home ? 115 : sky ? 287 : 265}
        cy={home ? 84 : 76}
        r={sky ? 46 : 50}
        fill={glow}
      />
      <g fill={glow} opacity=".74">
        <path d="M-6 60h111c-4-8-17-9-29-8-4-15-31-20-43-2-10-3-24 1-26 6zM286 93h129V71c-14-6-31-5-40 6-14-6-33-2-37 8-29-2-34 8-52 8Z" />
        <path d="M78 82h79c-7-4-13-5-23-5-7-10-20-8-25 0-14-2-17 3-31 5Z" />
      </g>
      <path
        fill={far}
        d="M0 93 44 107 115 136 173 110 223 139 307 113 400 99V226H0Z"
      />
      <path
        fill={mid}
        d="M0 114Q82 129 155 175L241 140Q309 153 400 112V226H0Z"
      />
      <path fill={near} d="M0 132Q108 183 206 171T400 122V226H0Z" />
      {home ? (
        <g>
          <path fill={dark} d="M0 215Q170 145 400 168V226H0Z" />
          <Pine x={292} y={182} h={114} fill={near} />
          <Pine x={323} y={177} h={83} fill={near} />
          <path fill="#eb9778" d="M127 109h145v61H127z" />
          <path fill={dark} d="M122 111 157 57H248L282 111Z" />
          <path fill="#ffedcf" d="M120 113 167 56 214 113V175H120Z" />
          <path
            fill="none"
            stroke={dark}
            strokeWidth="8"
            d="M110 119 167 50 224 119"
          />
          <path
            fill={dark}
            d="M150 175v-36a15 15 0 0 1 30 0v36ZM222 127h16v24h-16zM247 127h16v24h-16zM229 67V43h12v24Z"
          />
          <circle cx="167" cy="96" r="10" fill={near} />
          <circle cx="171" cy="149" r="2" fill="#fddc83" />
          <path
            fill={far}
            d="M154 175h22c-38 25 71 24 60 53H140c70-27-49-30 14-53"
          />
        </g>
      ) : sky ? (
        <g>
          <path
            d="M-20 129C53 69 152 163 95 171S75 127 182 85"
            fill="none"
            stroke="#fff8df"
            strokeWidth="3"
            strokeDasharray="7 6"
          />
          <path fill={dark} d="m102 68 184-34-85 131-35-62Z" />
          <path
            fill="#fff9de"
            d="m102 68 184-34-120 69ZM176 116l110-82-61 124Z"
          />
          <path fill="#ffcc83" d="m166 103 120-69-110 82-19 29Z" />
          <path fill="#903b33" d="m157 145 19-29 12 11Z" />
        </g>
      ) : (
        <g transform="rotate(-13 200 112)">
          <rect
            x="124"
            y="58"
            width="162"
            height="102"
            rx="13"
            fill="#f3c571"
            transform="rotate(21 200 110)"
          />
          <rect
            x="109"
            y="67"
            width="164"
            height="104"
            rx="13"
            fill={`url(#${profile}face)`}
          />
          {Array.from({ length: 12 }, (_, i) => (
            <path
              key={i}
              stroke="#60b19a"
              strokeWidth=".85"
              opacity=".65"
              fill="none"
              d={`M${133 + i * 8} 171 Q${220 + i * 4} 153 ${218 + i * 5} 124T${222 + i * 4} 67`}
            />
          ))}
          <rect x="130" y="89" width="26" height="19" rx="4" fill="#f6d184" />
          <path
            d="M139 89v19m8-19v19m-17-10h9m8 0h9"
            stroke="#b88649"
            fill="none"
          />
          <circle cx="237" cy="147" r="11" fill="#ffc56d" />
          <circle cx="249" cy="147" r="11" fill="#fff4c8" opacity=".84" />
          <path
            d="M129 145h32m-32 7h56"
            stroke="#e7f5df"
            opacity=".9"
            strokeWidth="3"
            strokeLinecap="round"
          />
        </g>
      )}
      <path
        fill={dark}
        d="M0 160Q80 175 135 226H0ZM400 154Q291 180 264 226H400Z"
      />
      {[
        [-3, 193, 103],
        [27, 203, 71],
        [51, 205, 43],
        [71, 215, 39],
        [338, 206, 53],
        [360, 194, 68],
        [389, 191, 97],
      ].map(([x, y, h]) => (
        <Pine key={x} x={x} y={y} h={h} fill={dark} />
      ))}
      <g
        fill="none"
        stroke={near}
        strokeWidth="2"
        strokeLinecap="round"
        transform={home ? "translate(4 8)" : "translate(236 0)"}
      >
        <path d="M68 36q6 0 10 6 3-6 10-6M90 24q4 0 7 4 3-4 7-4M102 45q4 0 7 4 3-4 7-4" />
      </g>
      <rect
        width="400"
        height="226"
        opacity=".105"
        filter={`url(#${profile}noise)`}
      />
    </svg>
  );
}
