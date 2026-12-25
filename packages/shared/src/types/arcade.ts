export type Category = 'Cartas' | 'Mesa' | 'Interactivos' | 'Tragamonedas';

function game<const Id extends string>(
  id: Id,
  name: string,
  category: Category,
  rules: string,
  choices: string[] = [],
) {
  return { id, name, category, rules, choices };
}

export const arcade = [
  game(
    'baccarat',
    'Baccarat',
    'Cartas',
    'Gana la mano más cercana a 9. Figuras y dieces valen 0. Jugador paga 2×, banca 1,95× y empate 9×. El empate devuelve las otras apuestas.',
    ['Jugador', 'Banca', 'Empate'],
  ),
  game(
    'dragon',
    'Dragon Tiger',
    'Cartas',
    'El as es bajo. Elige la carta mayor por 2× o empate por 12×. Un empate devuelve la mitad si elegiste un lado.',
    ['Dragón', 'Tigre', 'Empate'],
  ),
  game(
    'war',
    'Casino War',
    'Cartas',
    'La carta más alta gana 2×. En empate, retírate por la mitad o juega la guerra con tres cartas quemadas. En guerra ganas también si empatas.',
  ),
  game(
    'three',
    'Three Card Poker',
    'Cartas',
    'Tres cartas contra la mesa. Decide si sigues al ver tu mano. La banca abre con Q o más. Si no abre recibes 1,5×. Victoria 2× y empate 1×. Retirarte devuelve la mitad.',
  ),
  game(
    'caribbean',
    'Caribbean Stud',
    'Cartas',
    'Cinco cartas contra la banca, que abre con as y rey o pareja. Retirarte devuelve la mitad. Si no abre recibes 1,5×. Empate 1×. Victoria 2×, dos pares 3×, trío 4×, escalera 5×, color 6×, full 8×, póquer 15× y escalera de color 30×.',
  ),
  game(
    'reddog',
    'Red Dog',
    'Cartas',
    'La tercera carta debe caer entre las dos primeras. Con 1, 2 o 3 valores intermedios paga 12×, 6× o 4×. Con más paga 2×. Consecutivas devuelven la apuesta. Pareja devuelve 1× o paga 12× con trío.',
  ),
  game(
    'hilo',
    'Hi-Lo',
    'Cartas',
    'Adivina si la próxima carta será mayor o menor. As alto. Empatar pierde. Cada acierto aumenta el cobro según las cartas restantes. Puedes cobrar o seguir hasta cinco aciertos.',
  ),
  game(
    'sicbo',
    'Sic Bo',
    'Mesa',
    'Tres dados. Pequeño (4–10) y grande (11–17) pagan 2× salvo triples. Cualquier triple paga 30×.',
    ['Pequeño', 'Grande', 'Triple'],
  ),
  game(
    'craps',
    'Craps',
    'Mesa',
    'Primer tiro de pase. 7 u 11 pagan 2×. 2, 3 o 12 pierden. Para el resto repite el punto antes de sacar 7 y cobra 2×.',
  ),
  game(
    'wheel',
    'Rueda de la fortuna',
    'Mesa',
    'Elige un sector. La rueda tiene 20 espacios con 10 de 2×, 5 de 3×, 3 de 5×, 1 de 10× y 1 de 15×.',
    ['2×', '3×', '5×', '10×', '15×'],
  ),
  game(
    'bingo',
    'Bingo 75',
    'Mesa',
    'Cartón de 5 × 5 con centro libre. Extrae hasta 35 bolas en grupos de cinco. La primera línea horizontal, vertical o diagonal paga 2×.',
  ),
  game(
    'mines',
    'Minas',
    'Interactivos',
    'Encuentra gemas evitando tres minas en 16 casillas. Tras cada acierto puedes cobrar o seguir. La primera gema paga 1,19× y las 13 pagan 543,20×.',
  ),
  game(
    'plinko',
    'Plinko',
    'Interactivos',
    'Una bola, ocho rebotes. De izquierda a derecha los pagos son 10, 4, 2, 0,5, 0,2, 0,5, 2, 4 y 10×.',
  ),
  game(
    'crash',
    'Crash',
    'Interactivos',
    'Elige un cobro automático o cobra antes. El multiplicador sube 0,25× por segundo. Cuenta el instante en que el servidor recibe el cobro. Si alcanza el punto de caída antes o al cobrar, pierdes. El servidor cierra la ronda al llegar al límite o a la caída aunque te desconectes.',
    ['1.5×', '2×', '3×', '5×'],
  ),
  game(
    'tower',
    'Torre del tesoro',
    'Interactivos',
    'Una trampa entre tres puertas por piso. Sube hasta ocho niveles o cobra tras cualquier acierto. Cada piso multiplica por 1,45 el cobro.',
  ),
  game(
    'limbo',
    'Limbo',
    'Interactivos',
    'Elige un objetivo. Si el número sorteado lo alcanza o supera recibes el multiplicador elegido.',
    ['1.5×', '2×', '3×', '5×', '10×', '25×'],
  ),
  game(
    'scratch',
    'Raspaditos',
    'Interactivos',
    'Destapa las nueve casillas. Tres estrellas o más pagan 2×. Cinco o más pagan 6×. Puedes revelar todo en un toque.',
  ),
  game(
    'pharaoh',
    'Tesoro del Faraón',
    'Tragamonedas',
    'Cinco carretes. El escarabajo es comodín. Desde la izquierda, 3, 4 o 5 iguales pagan 3×, 8× o 20×. Dos o más comodines en el primer giro dan tres giros gratis.',
  ),
  game(
    'west',
    'Oro del Oeste',
    'Tragamonedas',
    'Cada moneda queda fija. Con dos o más en el primer giro recibes dos giros extra. Acumula 3, 4 o 5 monedas para recibir 2×, 5× o 15×.',
  ),
  game(
    'jaguar',
    'Templo del Jaguar',
    'Tragamonedas',
    'Cada fila o columna de tres iguales desaparece y caen símbolos nuevos. Cada línea paga 2× en la primera cascada, 4× en la segunda y así hasta diez cascadas.',
  ),
];
export type ArcadeId = (typeof arcade)[number]['id'];
export function isArcade(id: unknown): id is ArcadeId {
  return arcade.some((g) => g.id === id);
}
export interface ArcadeView {
  tiles: string[];
  message: string;
  moves: string[];
  factor: number;
  frames?: string[][];
  marks?: number[];
  target?: number;
  stopped?: boolean;
  elapsed?: number;
}
export type ArcadeCommand = { gameId: ArcadeId; requestId: string } & (
  { amount: number; choice: number } | { roundId: string; version: number; move: string }
);
