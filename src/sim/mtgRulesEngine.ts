export type TurnPhase = 'Untap' | 'Upkeep' | 'Draw' | 'Main 1' | 'Combat' | 'Main 2' | 'End';

export interface TableCard {
  uid: string;
  name: string;
  manaCost: string;
  cmc: number;
  typeLine: string;
  oracleText: string;
  imageNormal: string;
  power: number;
  toughness: number;
  counters: number; // +1/+1 or -1/-1
  tapped: boolean;
  summoningSick: boolean;
  isCommander: boolean;
  isToken?: boolean;
  ownerId: string;
}

export interface StackItem {
  id: string;
  card: TableCard;
  controllerId: string;
  controllerName: string;
  targetSeatId?: string;
}
export function isInstantSpeed(card: TableCard): boolean {
  const t = card.typeLine.toLowerCase();
  const o = card.oracleText.toLowerCase();
  return t.includes('instant') || o.includes('flash');
}

export function canPlayCard(
  card: TableCard,
  opts: { isMyTurn: boolean; hasPriority: boolean; phase: TurnPhase; stackEmpty: boolean; landPlayed: boolean; availableMana: number }
): { ok: boolean; reason?: string } {
  if (!opts.hasPriority) return { ok: false, reason: 'Wait for Priority' };
  const isLand = card.typeLine.toLowerCase().includes('land');
  if (isLand) {
    if (!opts.isMyTurn || (opts.phase !== 'Main 1' && opts.phase !== 'Main 2') || !opts.stackEmpty) {
      return { ok: false, reason: 'Lands: Main Phase only (empty stack)' };
    }
    return opts.landPlayed ? { ok: false, reason: '1 land per turn limit' } : { ok: true };
  }
  if (card.cmc > opts.availableMana) return { ok: false, reason: `Need ${card.cmc} mana (${opts.availableMana} open)` };
  if (isInstantSpeed(card)) return { ok: true };
  if (!opts.isMyTurn || (opts.phase !== 'Main 1' && opts.phase !== 'Main 2') || !opts.stackEmpty) {
    return { ok: false, reason: 'Sorcery speed: Main Phase & empty stack only' };
  }
  return { ok: true };
}
export function getAnthemBonus(battlefield: TableCard[]): { power: number; toughness: number } {
  let power = 0, toughness = 0;
  battlefield.forEach((c) => {
    const m = c.oracleText.toLowerCase().match(/creatures you control get \+(\d+)\/\+(\d+)/);
    if (m) { power += Number(m[1]); toughness += Number(m[2]); }
  });
  return { power, toughness };
}

export function detectEtbEffects(card: TableCard): { draw: number; gainLife: number; tokenName?: string; tokenPT?: [number, number] } {
  const o = card.oracleText.toLowerCase();
  const drawMatch = o.match(/when .* enters.* draw (\d+|a) card/);
  const lifeMatch = o.match(/when .* enters.* gain (\d+) life/);
  const tokMatch = o.match(/create (?:a|an|two|three|\d+) (\d+)\/(\d+) ([a-z ]+?) creature token/);
  return {
    draw: drawMatch ? (drawMatch[1] === 'a' ? 1 : Number(drawMatch[1])) : 0,
    gainLife: lifeMatch ? Number(lifeMatch[1]) : 0,
    tokenName: tokMatch ? `${tokMatch[3].trim()} Token` : undefined,
    tokenPT: tokMatch ? [Number(tokMatch[1]), Number(tokMatch[2])] : undefined,
  };
}

export function pickFairestAttackTarget<T extends { id: string; life: number; battlefield: TableCard[]; eliminated?: boolean }>(
  attackerId: string,
  seats: T[]
): T | undefined {
  const candidates = seats.filter((s) => s.id !== attackerId && !s.eliminated);
  return candidates.sort((a, b) => {
    const threatA = a.life + a.battlefield.reduce((sum, c) => sum + (c.typeLine.includes('Creature') ? c.power * 2 : 1), 0);
    const threatB = b.life + b.battlefield.reduce((sum, c) => sum + (c.typeLine.includes('Creature') ? c.power * 2 : 1), 0);
    return threatB - threatA;
  })[0];
}
