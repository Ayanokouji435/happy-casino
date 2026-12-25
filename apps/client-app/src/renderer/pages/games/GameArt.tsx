import type { CSSProperties } from 'react';
import type { GameType } from '@happy-casino/shared';
import './game-art.css';

// Pair each lobby illustration with the same palette on the table.
const themes: Record<Lowercase<GameType>, [string, string]> = {
  blackjack: ['#176554','#9ce8cf'], baccarat: ['#922848','#ffc7b6'],
  dragon: ['#a33d24','#ffd276'], war: ['#3c519d','#a9cfff'],
  three: ['#5553ae','#d0ceff'], caribbean: ['#08708a','#72ebeb'],
  reddog: ['#a52632','#ffb887'], hilo: ['#007862','#9bfad0'],
  videopoker: ['#404c97','#b9dbff'], roulette: ['#762541','#ffbe93'],
  dice: ['#216295','#9fe6ff'], keno: ['#7950a8','#e2caff'],
  sicbo: ['#9d3230','#ffb583'], craps: ['#1c684e','#9be7bc'],
  wheel: ['#953779','#ffc5e7'], bingo: ['#127b8c','#8aedfc'],
  mines: ['#563592','#c5a6ff'], plinko: ['#244e9f','#8dd9ff'],
  crash: ['#813561','#ffa5b3'], tower: ['#455c87','#cedfff'],
  limbo: ['#195a70','#72f1ea'], scratch: ['#9e5020','#ffcf8f'],
  slots: ['#a33251','#ffbfa1'], pharaoh: ['#80501b','#ffe395'],
  west: ['#8c3d27','#ffce80'], jaguar: ['#176654','#b4ed91'],
};

export function gameTheme(id: string) {
  const [ink, light] = themes[id as keyof typeof themes];
  return { '--ink': ink, '--light': light } as CSSProperties;
}

export function Die({ value }: { value: number }) {
  const dots = [[4], [0,8], [0,4,8], [0,2,6,8], [0,2,4,6,8], [0,2,3,5,6,8]];
  return <svg className="table-die" viewBox="0 0 60 60" role="img" aria-label={'Dado ' + value}>
    <rect width="60" height="60" rx="12" fill="#fff6e5" />
    {dots[value-1].map(i => <circle key={i} cx={14 + i%3*16} cy={14 + Math.floor(i/3)*16} r="5"
      fill={value === 1 ? '#c22540' : '#122438'} />)}
  </svg>;
}

export function ClassicHeading({ id, title }: { id: string; title: string }) {
  const mark: Record<string, string> = { blackjack: '21', slots: '777', roulette: '◎', keno: '10', dice: '⚄', videopoker: 'J♠' };
  return <header className="classic-heading" style={gameTheme(id)}>
    <div><small>HAPPY CASINO · DEMO</small><h1>{title}</h1></div>
    <b aria-hidden="true">{mark[id]}</b>
  </header>;
}

export function Flight({ clock, target }: { clock: number; target: number }) {
  const t = Math.min(1, clock / Math.max(1, (target - 1) * 4000));
  const x = 14 + t * 288;
  const y = 132 - t * t * 104;
  return <svg viewBox="0 0 320 150" className="mx-auto w-full max-w-md" aria-hidden="true">
    {[32, 65, 98, 131].map(y => <path key={y} d={'M12 ' + y + 'H308'} stroke="#ffffff24" strokeDasharray="3 4" />)}
    <path d={`M14 132 Q${(14+x)/2} 132 ${x} ${y} V132 Z`} fill="#ffac891f"/>
    <path d={`M14 132 Q${(14+x)/2} 132 ${x} ${y}`} fill="none" stroke="#ffae96" strokeWidth="3" />
    <g transform={`translate(${x} ${y}) rotate(${-36*t})`}>
      <path d="M-12 -5L13 0L-12 5L-6 0Z" fill="#ffeab8" />
      <path d="M-10 0L-24 -3L-21 1L-24 3Z" fill="#fa744a"/>
    </g>
  </svg>;
}

export function RouletteWheel({ number }: { number?: number }) {
  const step = 360 / 37;
  return <svg className="roulette-wheel" viewBox="-128 -128 256 256" aria-hidden="true">
    <circle r="118" fill="#582e23" stroke="#d6ad6a" strokeWidth="6" />
    <g transform={`rotate(${-(number ?? 0)*step})`}>
      {Array.from({length:37}, (_,i) => <g key={i} transform={`rotate(${i*step})`}>
        <path d="M-9.4 -111L9.4 -111L6 -70H-6Z" fill={i===0?'#158764':i%2?'#bc2a41':'#131624'} stroke="#ebcd86" strokeWidth=".75"/>
        <text x="0" y="-93" fontSize="11" fill="white" textAnchor="middle">{i}</text>
        {number === i && <circle cy="-80" r="5" fill="#fffce4" />}
      </g>)}
    </g>
    <circle r="68" fill="#392221" stroke="#d6ad6a" strokeWidth="4" />
    <circle r="56" fill="#23181a" stroke="#d6ad6a" />
    {[0,90,180,270].map(angle => <path key={angle} transform={`rotate(${angle})`} d="M-7 0L0 -49L7 0Z" fill="#e8cb8c" />)}
    <circle r="15" fill="#fce4ac" stroke="#af7c45" strokeWidth="5"/>
    <path d="M-9 -127H9L0 -111Z" fill="#fff1c9"/>
  </svg>;
}
