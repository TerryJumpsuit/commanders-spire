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
export interface CardKeywords {
  haste: boolean; flying: boolean; reach: boolean; vigilance: boolean; lifelink: boolean;
  deathtouch: boolean; trample: boolean; firstStrike: boolean; doubleStrike: boolean;
  menace: boolean; defender: boolean; hexproof: boolean; indestructible: boolean; flash: boolean;
}

export function getKeywords(card: TableCard): CardKeywords {
  const o = `${card.typeLine} ${card.oracleText}`.toLowerCase();
  return {
    haste: /\bhaste\b/.test(o), flying: /\bflying\b/.test(o), reach: /\breach\b/.test(o),
    vigilance: /\bvigilance\b/.test(o), lifelink: /\blifelink\b/.test(o), deathtouch: /\bdeathtouch\b/.test(o),
    trample: /\btrample\b/.test(o), firstStrike: /\bfirst strike\b/.test(o), doubleStrike: /\bdouble strike\b/.test(o),
    menace: /\bmenace\b/.test(o), defender: /\bdefender\b/.test(o), hexproof: /\bhexproof\b/.test(o),
    indestructible: /\bindestructible\b/.test(o), flash: /\bflash\b/.test(o),
  };
}

export function canCreatureAttack(card: TableCard): { ok: boolean; reason?: string } {
  if (!card.typeLine.toLowerCase().includes('creature')) return { ok: false, reason: 'Not a creature' };
  const kw = getKeywords(card);
  if (kw.defender) return { ok: false, reason: 'Defender cannot attack' };
  if (card.tapped) return { ok: false, reason: 'Already tapped' };
  if (card.summoningSick && !kw.haste) return { ok: false, reason: 'Summoning sickness (needs Haste)' };
  return { ok: true };
}

export function canCreatureTapAbility(card: TableCard): { ok: boolean; reason?: string } {
  if (card.tapped) return { ok: false, reason: 'Already tapped' };
  if (card.typeLine.toLowerCase().includes('creature') && card.summoningSick && !getKeywords(card).haste) {
    return { ok: false, reason: 'Summoning sickness (cannot tap creature yet)' };
  }
  return { ok: true };
}
export function canBlockAttacker(blocker: TableCard, attacker: TableCard): boolean {
  if (!blocker.typeLine.toLowerCase().includes('creature') || blocker.tapped) return false;
  const aKw = getKeywords(attacker), bKw = getKeywords(blocker);
  if (aKw.flying && !bKw.flying && !bKw.reach) return false;
  return true;
}

export function resolveCombatMath(
  attackers: TableCard[], blockersMap: Record<string, TableCard[]>,
  atkAnthem: { power: number; toughness: number }, defAnthem: { power: number; toughness: number }
): { playerDamage: number; attackerLifelink: number; deadUids: string[] } {
  let playerDamage = 0, attackerLifelink = 0;
  const deadUids: string[] = [];
  attackers.forEach((atk) => {
    const aKw = getKeywords(atk);
    const hits = aKw.doubleStrike ? 2 : 1;
    const atkPow = Math.max(0, atk.power + atk.counters + atkAnthem.power) * hits;
    const atkTgh = atk.toughness + atk.counters + atkAnthem.toughness;
    const blks = blockersMap[atk.uid] || [];
    if (blks.length === 0) {
      playerDamage += atkPow;
      if (aKw.lifelink) attackerLifelink += atkPow;
      return;
    }
    let remPow = atkPow, totalBlkPow = 0;
    blks.forEach((b) => {
      const bKw = getKeywords(b);
      const bTgh = b.toughness + b.counters + defAnthem.toughness;
      totalBlkPow += Math.max(0, b.power + b.counters + defAnthem.power) * (bKw.doubleStrike ? 2 : 1);
      const lethal = aKw.deathtouch ? 1 : bTgh;
      if (remPow >= lethal && !bKw.indestructible) deadUids.push(b.uid);
      remPow = Math.max(0, remPow - lethal);
    });
    if (aKw.trample && remPow > 0) playerDamage += remPow;
    if (aKw.lifelink) attackerLifelink += atkPow;
    const blkDeathtouch = blks.some((b) => getKeywords(b).deathtouch && Math.max(0, b.power + b.counters + defAnthem.power) > 0);
    if ((blkDeathtouch || totalBlkPow >= atkTgh) && !aKw.indestructible) deadUids.push(atk.uid);
  });
  return { playerDamage, attackerLifelink, deadUids };
}
export function hasAnyLegalPlay(opts: {
  hand: TableCard[]; commandZone: TableCard[]; battlefield: TableCard[]; commanderTax: number;
  isMyTurn: boolean; hasPriority: boolean; phase: TurnPhase; stackEmpty: boolean; landPlayed: boolean; availableMana: number;
}): boolean {
  if (!opts.hasPriority) return false;
  if (opts.hand.some((c) => canPlayCard(c, opts).ok)) return true;
  if (opts.commandZone.some((c) => canPlayCard({ ...c, cmc: c.cmc + opts.commanderTax }, opts).ok)) return true;
  if (opts.isMyTurn && opts.phase === 'Combat' && opts.stackEmpty && opts.battlefield.some((c) => canCreatureAttack(c).ok)) {
    return true;
  }
  return false;
}
