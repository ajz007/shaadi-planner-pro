// Wedding Express artwork, drawn freshly in SVG: a generic steam engine, a
// passenger coach, station lamps and small railway marks. No real railway's
// livery, crest or lettering. Colours come from the template's CSS tokens.

function Wheel({ x, y, r, spokes = 8 }: { x: number; y: number; r: number; spokes?: number }) {
  return <g transform={`translate(${x} ${y})`}>
    <g className="vt-spin">
      <circle r={r} className="vt-a-wheel" />
      {Array.from({ length: spokes }, (_, i) => {
        const a = (i / spokes) * Math.PI * 2
        return <path key={i} d={`M0 0L${(Math.cos(a) * r * 0.78).toFixed(2)} ${(Math.sin(a) * r * 0.78).toFixed(2)}`} className="vt-a-spoke" />
      })}
      <circle r={r * 0.2} className="vt-a-brass" />
    </g>
  </g>
}

// A side-on steam engine facing right.
export function Engine({ className }: { className?: string }) {
  return <svg className={className} viewBox="0 0 300 150" aria-hidden="true" focusable="false">
    <path className="vt-a-body" d="M14 34Q56 16 100 34V40H14Z" />
    <path className="vt-a-body" d="M20 40H94V112H20Z" />
    <rect className="vt-a-glass" x="31" y="49" width="24" height="22" rx="3" />
    <rect className="vt-a-glass" x="62" y="49" width="20" height="22" rx="3" />
    <path className="vt-a-line" d="M20 80H94" />
    <rect className="vt-a-body" x="92" y="56" width="164" height="50" rx="7" />
    <rect className="vt-a-brass" x="128" y="56" width="4" height="50" />
    <rect className="vt-a-brass" x="176" y="56" width="4" height="50" />
    <rect className="vt-a-brass" x="224" y="56" width="4" height="50" />
    <rect className="vt-a-dark" x="250" y="50" width="30" height="60" rx="6" />
    <path className="vt-a-body" d="M257 50V27H251V19H281V27H275V50Z" />
    <rect className="vt-a-brass" x="249" y="15" width="34" height="5" rx="2" />
    <path className="vt-a-brass" d="M192 56V47Q192 36 204 36Q216 36 216 47V56Z" />
    <rect className="vt-a-body" x="146" y="45" width="16" height="11" rx="3" />
    <path className="vt-a-brass" d="M100 34V26H106V34Z" />
    <rect className="vt-a-lamp" x="280" y="60" width="11" height="13" rx="2" />
    <rect className="vt-a-brass" x="12" y="108" width="276" height="6" rx="2" />
    <rect className="vt-a-red" x="280" y="104" width="14" height="16" rx="2" />
    <path className="vt-a-brass" d="M282 120H298L288 140H276Z" />
    <path className="vt-a-rod" d="M118 128H236" />
    <Wheel x={118} y={124} r={22} /><Wheel x={177} y={124} r={22} /><Wheel x={236} y={124} r={22} />
    <Wheel x={52} y={132} r={14} spokes={6} />
  </svg>
}

// A tiny engine for the route line and the whistle run.
export function TinyEngine({ className }: { className?: string }) {
  return <svg className={className} viewBox="0 0 64 40" aria-hidden="true" focusable="false">
    <path className="vt-a-body" d="M4 10Q14 5 24 10V30H4Z" />
    <rect className="vt-a-glass" x="8" y="13" width="10" height="8" rx="1.5" />
    <rect className="vt-a-body" x="22" y="15" width="32" height="15" rx="3" />
    <path className="vt-a-body" d="M46 15V6H43V3H53V6H50V15Z" />
    <rect className="vt-a-brass" x="34" y="15" width="2" height="15" />
    <rect className="vt-a-lamp" x="54" y="17" width="4" height="5" rx="1" />
    <path className="vt-a-brass" d="M54 30H62L57 37H52Z" />
    <circle className="vt-a-wheel" cx="14" cy="33" r="5" /><circle className="vt-a-wheel" cx="30" cy="33" r="6" /><circle className="vt-a-wheel" cx="44" cy="33" r="6" />
    <circle className="vt-a-brass" cx="30" cy="33" r="1.6" /><circle className="vt-a-brass" cx="44" cy="33" r="1.6" />
  </svg>
}

// The coach's two bogies sit under the body; the body itself is HTML so its door can swing.
export function Bogie({ className }: { className?: string }) {
  return <svg className={className} viewBox="0 0 100 34" aria-hidden="true" focusable="false">
    <rect className="vt-a-dark" x="8" y="2" width="84" height="12" rx="3" />
    <path className="vt-a-rod" d="M20 20H80" />
    <Wheel x={24} y={20} r={13} spokes={6} /><Wheel x={76} y={20} r={13} spokes={6} />
  </svg>
}

// A cast-iron platform lamp post.
export function LampPost({ className }: { className?: string }) {
  return <svg className={className} viewBox="0 0 60 240" aria-hidden="true" focusable="false">
    <ellipse className="vt-a-glow" cx="30" cy="40" rx="28" ry="28" />
    <path className="vt-a-iron" d="M22 16H38L41 22H19Z" />
    <path className="vt-a-pane" d="M21 22H39L36 54H24Z" />
    <path className="vt-a-iron" d="M30 22V54M19 22H41M23 54H37L35 60H25Z" />
    <path className="vt-a-iron" d="M26 10H34L36 16H24Z" />
    <circle className="vt-a-iron" cx="30" cy="8" r="3" />
    <path className="vt-a-iron" d="M27 60H33V214H27Z" />
    <path className="vt-a-iron" d="M30 76Q18 80 14 92M30 76Q42 80 46 92" />
    <path className="vt-a-iron" d="M22 214H38L42 236H18Z" />
  </svg>
}

// Steam curling from a chimney, used in the closing scene.
export function Departure({ className }: { className?: string }) {
  return <svg className={className} viewBox="0 0 320 120" aria-hidden="true" focusable="false">
    <path className="vt-a-track" d="M0 108H320" />
    <path className="vt-a-sleepers" d="M0 112H320" />
    <g transform="translate(150 34) scale(.5)">
      <path className="vt-a-body" d="M14 34Q56 16 100 34V40H14Z" />
      <path className="vt-a-body" d="M20 40H94V112H20Z" />
      <rect className="vt-a-glass" x="31" y="49" width="24" height="22" rx="3" />
      <rect className="vt-a-body" x="92" y="56" width="164" height="50" rx="7" />
      <rect className="vt-a-brass" x="176" y="56" width="4" height="50" />
      <path className="vt-a-body" d="M257 50V27H251V19H281V27H275V50Z" />
      <rect className="vt-a-dark" x="250" y="50" width="30" height="60" rx="6" />
      <rect className="vt-a-brass" x="12" y="108" width="276" height="6" rx="2" />
      <circle className="vt-a-wheel" cx="118" cy="124" r="22" /><circle className="vt-a-wheel" cx="177" cy="124" r="22" />
      <circle className="vt-a-wheel" cx="236" cy="124" r="22" /><circle className="vt-a-wheel" cx="52" cy="132" r="14" />
    </g>
    <g transform="translate(28 59)">
      <rect className="vt-a-coach" x="0" y="0" width="116" height="38" rx="5" />
      <rect className="vt-a-glass" x="10" y="9" width="18" height="13" rx="2" /><rect className="vt-a-glass" x="36" y="9" width="18" height="13" rx="2" />
      <rect className="vt-a-glass" x="62" y="9" width="18" height="13" rx="2" /><rect className="vt-a-glass" x="88" y="9" width="18" height="13" rx="2" />
      <path className="vt-a-brass-line" d="M4 28H112" />
      <circle className="vt-a-wheel" cx="22" cy="42" r="7" /><circle className="vt-a-wheel" cx="94" cy="42" r="7" />
    </g>
    <g className="vt-a-steam">
      <circle cx="283" cy="32" r="7" /><circle cx="268" cy="22" r="10" /><circle cx="247" cy="15" r="12" />
      <circle cx="222" cy="13" r="10" /><circle cx="200" cy="16" r="7" />
    </g>
  </svg>
}

// The far side of the line: hills, a station roofline, a water tower and telegraph wires.
export function Distance({ className }: { className?: string }) {
  const poles = [70, 330, 590, 850, 1110]
  return <svg className={className} viewBox="0 0 1200 220" preserveAspectRatio="xMidYMax slice" aria-hidden="true" focusable="false">
    <path className="vt-f1" d="M0 120Q140 70 300 110T620 96T930 88T1200 112V220H0Z" />
    <g className="vt-f2">
      <path d="M0 170Q220 138 420 160T820 150T1200 164V220H0Z" />
      <path d="M760 160V108H800V96L846 70L892 96V108H1012V160Z" />
      <path d="M836 70V44H856V70ZM832 44L846 30L860 44Z" />
      <path d="M150 160V104H158V160ZM196 160V104H204V160ZM142 104H212V74H142Z" />
      <circle cx="470" cy="146" r="22" /><circle cx="498" cy="138" r="28" /><circle cx="528" cy="150" r="20" />
      <circle cx="1080" cy="150" r="20" /><circle cx="1104" cy="142" r="26" />
    </g>
    <g className="vt-f3">
      {poles.map(x => <path key={x} d={`M${x} 214V128M${x - 12} 134H${x + 12}M${x - 9} 142H${x + 9}`} />)}
      {poles.slice(1).map((x, i) => <path key={x} className="vt-wire" d={`M${poles[i]} 134Q${(poles[i] + x) / 2} 152 ${x} 134M${poles[i]} 142Q${(poles[i] + x) / 2} 160 ${x} 142`} />)}
    </g>
    <circle className="vt-f4" cx="846" cy="56" r="7" />
  </svg>
}

// A semaphore signal whose arm lifts to clear the line for the train.
export function Signal({ className }: { className?: string }) {
  return <svg className={className} viewBox="0 0 80 220" aria-hidden="true" focusable="false">
    <path className="vt-a-iron" d="M14 30H20V214H14ZM8 214H26L28 220H6Z" />
    <path className="vt-sig-ladder" d="M24 40V210M24 60H30M24 90H30M24 120H30M24 150H30M24 180H30" />
    <rect className="vt-a-iron" x="9" y="16" width="16" height="16" rx="3" />
    <circle className="vt-sig-red" cx="17" cy="24" r="4.5" /><circle className="vt-sig-green" cx="17" cy="24" r="4.5" />
    <g className="vt-arm">
      <rect className="vt-sig-arm" x="20" y="38" width="56" height="11" rx="1.5" />
      <rect className="vt-sig-stripe" x="62" y="38" width="6" height="11" />
    </g>
  </svg>
}

export const Whistle = <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 10h11a5 5 0 1 1-4.6 7H6a3 3 0 0 1-3-3v-4Z" /><path d="M14 10V6h3M17.5 15a1.5 1.5 0 1 1-3 0" /></svg>
export const Seat = <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4h7a2 2 0 0 1 2 2v7H7Z" /><path d="M5 13h14v3H5ZM7 16v4M17 16v4" /></svg>
