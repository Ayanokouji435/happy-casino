import { Link } from 'react-router-dom';
import { Card } from '@happy-casino/ui';
import { Dice5, Flame, Grid3X3, PlayingCards, Trophy, Zap } from 'lucide-react';

const games = [
  { id: 'slots', name: 'Tragaperras', desc: 'Gira la fortuna', icon: Zap, color: 'from-purple-600/20 to-pink-600/20', border: 'group-hover:border-purple-500/50' },
  { id: 'roulette', name: 'Ruleta', desc: 'Rojo o negro', icon: Flame, color: 'from-red-600/20 to-orange-600/20', border: 'group-hover:border-red-500/50' },
  { id: 'blackjack', name: 'Blackjack', desc: 'Llega a 21', icon: Trophy, color: 'from-emerald-600/20 to-teal-600/20', border: 'group-hover:border-emerald-500/50' },
  { id: 'dice', name: 'Dados Alto/Bajo', desc: 'Pronostica la suma de dos dados', icon: Dice5, color: 'from-blue-600/20 to-cyan-600/20', border: 'group-hover:border-blue-500/50' },
  { id: 'keno', name: 'Keno', desc: 'Elige tres números del 1 al 10', icon: Grid3X3, color: 'from-amber-600/20 to-yellow-600/20', border: 'group-hover:border-amber-500/50' },
  { id: 'videopoker', name: 'Videopóquer', desc: 'Jotas o mejor · conserva hasta cinco cartas', icon: PlayingCards, color: 'from-indigo-600/20 to-violet-600/20', border: 'group-hover:border-indigo-500/50' },
];

export function Lobby() {
  return (
    <div className="max-h-[calc(100dvh-4rem)] overflow-y-auto p-2 sm:p-8">
      <div className="mb-10">
        <h1 className="text-3xl font-display font-bold text-white mb-2">Bienvenido al Lobby</h1>
        <p className="text-gray-400">Elige tu juego y demuestra que la suerte está de tu lado.</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {games.map((g) => {
          const Icon = g.icon;
          return (
            <Link
              key={g.id} 
              to={'/game/' + g.id}
              className="group relative rounded-xl text-center focus-visible:outline-2 focus-visible:outline-casino-gold"
            >
              <Card className={`h-64 flex flex-col items-center justify-center transition-all duration-300 hover:-translate-y-2 hover:shadow-[0_15px_30px_rgba(0,0,0,0.5)] ${g.border}`}>
                <div className={`absolute inset-0 bg-gradient-to-br ${g.color} opacity-0 group-hover:opacity-100 transition-opacity duration-300`} />
                
                <div className="relative z-10 w-20 h-20 mb-4 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center group-hover:scale-110 transition-transform duration-300">
                  <Icon size={40} className="text-white" />
                </div>
                
                <h3 className="relative z-10 text-2xl font-display font-bold text-white mb-1">{g.name}</h3>
                <p className="relative z-10 text-sm text-gray-400">{g.desc}</p>
                
                <div className="absolute bottom-0 w-full h-1 bg-gradient-to-r from-transparent via-casino-gold to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
              </Card>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
