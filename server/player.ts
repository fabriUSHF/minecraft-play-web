import type { Extra } from '../shared/enchants.ts';
import type { Slot } from '../shared/items.ts';
import { Bucket } from './limits.ts';
import { emptyInv } from './inventory.ts';
import type { Session } from './session.ts';

/** Estado autoritativo de un jugador dentro de una sala. */
export class Player {
  readonly id: number; readonly s: Session;
  x = 0; y = 0; z = 0; yaw = 0; pitch = 0; flags = 0; slot = 0;
  hp = 20; abs = 0; armor = 0; armorX: Extra | undefined; inv: Slot[] = emptyInv(); invDirty = true;
  /** Hambre y aire: −1 si el modo no los usa. */
  food = -1; sat = 0; air = 10; tired = 0;
  /** Experiencia de Supervivencia (nivel −1 si el modo no la usa) y hasta cuándo arde. */
  lv = -1; xp = 0; fire = 0;
  team = -1; alive = true; spec = false; away = false;
  kills = 0; deaths = 0; score = 0;
  // Movimiento
  tpSeq = 0; lastMove = 0; hBudget = 6; boost = 0; groundY = 0; lift = 0; airMsgs = 0; airFrom = 0; peak = 0; grounded = true; lastDy = 0;
  /** Contacto con el suelo deducido entre dos mensajes. */
  touched: [number, number, number] | null = null;
  hist: { t: number; x: number; y: number; z: number }[] = [];
  moved = true;
  // Capacidades
  fly = false; build = true; creative = false; djump = 0;
  // Combate y uso
  hurtUntil = 0; safeUntil = 0; lastHitAt = 0; lastHitBy: Player | null = null; nextAttack = 0; useAt = 0; useItem = 0; nextRegen = 0; cool = new Map<string, number>();
  dig: { x: number; y: number; z: number; t: number } | null = null;
  readonly acts = new Bucket(14, 16);
  open: string | null = null; tableOpen = false;
  /** Datos propios de cada modo. */
  d: Record<string, any> = {};
  sideCache = '';
  constructor(id: number, s: Session) { this.id = id; this.s = s; }
  get name() { return this.s.name; }
  get held() { return this.inv[this.slot]?.[0] ?? 0; }
  send: Session['send'] = (m) => this.s.send(m);
}
