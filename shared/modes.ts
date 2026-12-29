export type ModeId = 'lobby' | 'bedwars' | 'skywars' | 'tntrun' | 'spleef' | 'build' | 'parkour' | 'murder' | 'bridge' | 'survival' | 'oneblock' | 'solo';
export type GameId = Exclude<ModeId, 'lobby'>;
export interface ModeInfo {
  id: GameId; name: string; tag: string; desc: string; how: string[];
  min: number; max: number; color: string; accent: string;
  /** Bloque con el que se decora su portal en el lobby. */
  block: string;
  variants?: { id: string; name: string }[];
}
export const MODES: ModeInfo[] = [
  { id: 'bedwars', name: 'Bed Wars', tag: 'Por equipos', min: 2, max: 8, color: '#c8352c', accent: '#ffb3a7', block: 'wool_red',
    desc: 'Protege tu cama, mejora tu isla y deja al resto sin reaparición.',
    how: ['Recoge hierro y oro en el generador de tu isla', 'Compra bloques y armas al tendero de tu isla', 'Tiende puentes y rompe las camas rivales', 'Sin cama no reapareces: gana el último equipo en pie'] },
  { id: 'skywars', name: 'SkyWars', tag: 'Todos contra todos', min: 2, max: 8, color: '#3aa0dc', accent: '#cdefff', block: 'end_stone',
    desc: 'Islas flotantes, cofres y un solo superviviente.',
    how: ['Saquea los cofres de tu isla', 'Construye hasta el centro: allí está el mejor botín', 'Empuja a tus rivales al vacío', 'Los cofres se rellenan a los 2 y a los 4 minutos'] },
  { id: 'tntrun', name: 'TNT Run', tag: 'Reflejos', min: 2, max: 16, color: '#e0532b', accent: '#ffd9a0', block: 'tnt',
    desc: 'El suelo desaparece bajo tus pies. No dejes de correr.',
    how: ['Cada bloque que pisas desaparece', 'Hay tres pisos antes del vacío', 'Salta otra vez en el aire para el doble salto: tienes 3', 'Gana quien caiga el último'] },
  { id: 'spleef', name: 'Spleef', tag: 'Precisión', min: 2, max: 16, color: '#7fd0e8', accent: '#ffffff', block: 'snow',
    desc: 'Rompe la nieve bajo tus rivales antes de que lo hagan contigo.',
    how: ['Tu pala rompe la nieve al instante', 'Cada bloque roto puede darte bolas de nieve', 'Las bolas de nieve también rompen bloques', 'Caer al vacío te elimina'] },
  { id: 'build', name: 'Build Battle', tag: 'Creatividad', min: 2, max: 8, color: '#d98a2b', accent: '#ffe7a8', block: 'crafting',
    desc: 'Un tema, una parcela, cuatro minutos. El público decide.',
    how: ['Construye el tema en tu parcela', 'Abre la mochila para ver todos los bloques y salta dos veces para volar', 'Después se visita cada parcela y se vota del 1 al 5', 'Gana la construcción con mejor media'] },
  { id: 'parkour', name: 'Parkour', tag: 'Contrarreloj', min: 1, max: 20, color: '#57b84a', accent: '#d4ffc2', block: 'slime',
    desc: 'Tres circuitos, cronómetro y récords para siempre.',
    how: ['Pisa la placa de hierro para arrancar el cronómetro', 'Las placas de oro guardan tu progreso', 'Si caes vuelves al último control', 'Tu mejor tiempo entra en la clasificación'] },
  { id: 'murder', name: 'Murder Mystery', tag: 'Roles ocultos', min: 3, max: 12, color: '#6b2d7c', accent: '#e9b8ff', block: 'bookshelf',
    desc: 'Una mansión, un asesino y nadie de quien fiarse.',
    how: ['Asesino: elimina a todos con el cuchillo', 'Detective: tienes un arco, no falles', 'Inocentes: con 10 lingotes de oro consigues un arco y una flecha', 'Si disparas a un inocente, mueres tú también'] },
  { id: 'bridge', name: 'The Bridge', tag: 'Dos equipos', min: 2, max: 8, color: '#3b57c4', accent: '#ffb0a0', block: 'concrete_blue',
    desc: 'Cruza el puente y salta en la portería rival. A cinco puntos.',
    how: ['Salta dentro de la portería del rival para puntuar', 'Tienes bloques, pico, arco y manzanas doradas', 'Morir no te elimina: reapareces en tu base', 'Gana el primero en llegar a 5'] },
  { id: 'survival', name: 'Survival Games', tag: 'Supervivencia', min: 2, max: 16, color: '#7d8f2f', accent: '#eaf5a5', block: 'log',
    desc: 'Bosque, cofres escondidos y una zona que se cierra.',
    how: ['Corre a la cornucopia o escóndete en el bosque', 'Hay cofres en ruinas, casas y campamentos', 'Los primeros 20 segundos no hay daño', 'El borde se cierra: fuera de él pierdes vida'] },
  { id: 'oneblock', name: 'OneBlock', tag: 'Progresión', min: 1, max: 4, color: '#5a9c3a', accent: '#fff2b8', block: 'grass',
    desc: 'Todo empieza con un único bloque sobre el vacío.',
    how: ['Rompe el bloque central: siempre vuelve a aparecer', 'Cada fase trae bloques, cofres y criaturas nuevas', 'Amplía tu isla y fabrica herramientas (E)', 'Completa las 6 fases para ganar'],
    variants: [{ id: 'coop', name: 'Cooperativo' }, { id: 'race', name: 'Competitivo' }] },
  { id: 'solo', name: 'Supervivencia', tag: 'En solitario', min: 1, max: 1, color: '#4c7a3a', accent: '#c8f0a0', block: 'diamond_ore',
    desc: 'Tu propio mundo, con cuevas, encantamientos y un Nether al otro lado del portal. Se guarda solo.',
    how: ['Tala, fabrica una mesa de trabajo y hazte un pico', 'Haz un refugio con luz: de noche salen monstruos', 'Come para recuperar vida; cultiva trigo y cuida tu despensa', 'Baja a las cuevas a por hierro, diamantes y lapislázuli para encantar', 'Enciende un marco de obsidiana con el mechero para ir al Nether'] },
];
export const modeInfo = (id: string) => MODES.find((m) => m.id === id);
export const isGame = (id: unknown): id is GameId => typeof id === 'string' && MODES.some((m) => m.id === id);

export interface TeamInfo { key: string; name: string; hex: string; dye: string }
export const TEAMS: TeamInfo[] = [
  { key: 'red', name: 'Rojo', hex: '#ff5a4d', dye: 'red' }, { key: 'blue', name: 'Azul', hex: '#5b8cff', dye: 'blue' },
  { key: 'green', name: 'Verde', hex: '#66d94c', dye: 'lime' }, { key: 'yellow', name: 'Amarillo', hex: '#ffd83d', dye: 'yellow' },
];
export const BUILD_THEMES = ['Castillo', 'Dragón', 'Cohete espacial', 'Barco pirata', 'Pizza gigante', 'Casa del árbol', 'Robot', 'Volcán', 'Submarino', 'Isla tropical', 'Faro', 'Pastel de cumpleaños', 'Dinosaurio', 'Tren', 'Molino', 'Pulpo', 'Ovni', 'Parque de atracciones', 'Guitarra', 'Castillo encantado', 'Gato', 'Montaña nevada', 'Hamburguesa', 'Mariposa', 'Templo antiguo', 'Coche de carreras'];
export const PARKOUR_COURSES = [
  { id: 'bosque', name: 'Copas del Bosque', level: 'Fácil', color: '#66d94c' },
  { id: 'canteras', name: 'Canteras Rotas', level: 'Medio', color: '#ffd83d' },
  { id: 'abismo', name: 'Abismo del End', level: 'Difícil', color: '#ff5a4d' },
];
