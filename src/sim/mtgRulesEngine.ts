export type TurnPhase = 'Untap' | 'Upkeep' | 'Draw' | 'Main 1' | 'Combat' | 'Main 2' | 'End';

export interface TableCard {
  uid: string; name: string; manaCost: string; cmc: number; typeLine: string; oracleText: string;
  imageNormal: string; power: number; toughness: number; counters: number; tapped: boolean;
  summoningSick: boolean; isCommander: boolean; isToken?: boolean; isFoil?: boolean; ownerId: string;
  attachedToUid?: string;
}

export function getCardCostPips(card: TableCard): string[] {
  const pips = (card.manaCost.match(/\{[^}]+\}/g) || []).map((token) => token.replace(/[{}]/g, '').toUpperCase());
  if (pips.length > 0) return pips;
  if (card.cmc <= 0) return [];
  const generic = card.cmc;
  return generic > 0 ? Array.from({ length: generic }, () => 'C') : [];
}

export interface StackItem {
  id: string;
  card: TableCard;
  controllerId: string;
  controllerName: string;
  targetUid?: string;
  targetName?: string;
}

export function getKeywords(card: TableCard) {
  const hay = `${card.typeLine} ${card.oracleText}`.toLowerCase();
  const has = (w: string) => new RegExp(`\\b${w}\\b`).test(hay);
  return {
    haste: has('haste'), flying: has('flying'), reach: has('reach'), vigilance: has('vigilance'),
    lifelink: has('lifelink'), deathtouch: has('deathtouch'), trample: has('trample'),
    firstStrike: has('first strike'), doubleStrike: has('double strike'), menace: has('menace'),
    defender: has('defender'), hexproof: has('hexproof'), indestructible: has('indestructible'), flash: has('flash'),
  };
}

export function entersTapped(card: TableCard, existingLandsCount = 0): boolean {
  const txt = card.oracleText.toLowerCase();
  if (!/enters(?: the battlefield)? tapped/.test(txt)) return false;
  if (/unless you control two or more other lands/.test(txt) && existingLandsCount >= 2) return false;
  if (/unless you control two or fewer other lands/.test(txt) && existingLandsCount <= 2) return false;
  if (/you may pay 2 life/.test(txt)) return false;
  return true;
}
export function getCardManaOutput(card: TableCard): string[] {
  const txt = card.oracleText;
  const m = txt.match(/add ((?:\{[WUBRGC]\})+)/gi);
  if (m) {
    const cols = new Set<string>();
    m.forEach((seg) => seg.toUpperCase().replace(/[^WUBRGC]/g, '').split('').forEach((c) => cols.add(c)));
    if (cols.size > 0) return Array.from(cols);
  }
  if (/any color/i.test(txt)) return ['ANY'];
  const tl = card.typeLine.toLowerCase();
  const res: string[] = [];
  if (tl.includes('plains')) res.push('W');
  if (tl.includes('island')) res.push('U');
  if (tl.includes('swamp')) res.push('B');
  if (tl.includes('mountain')) res.push('R');
  if (tl.includes('forest')) res.push('G');
  return res.length > 0 ? res : tl.includes('land') ? ['C'] : [];
}

export function canPayManaCost(manaCost: string, availableSources: string[][], extraTax = 0, cmc = 0): { ok: boolean; reason?: string } {
  const tokens = (manaCost.match(/\{[^}]+\}/g) || []).map((t) => t.replace(/[{}]/g, '').toUpperCase());
  const coloredReqs = tokens.filter((t) => ['W', 'U', 'B', 'R', 'G'].includes(t));
  const genericReq = tokens.filter((t) => /^\d+$/.test(t)).reduce((s, n) => s + Number(n), 0) + extraTax
    + tokens.filter((t) => t === 'C').length
    + (tokens.length === 0 ? cmc : 0);
  if (availableSources.length < coloredReqs.length + genericReq) return { ok: false, reason: `Need ${coloredReqs.length + genericReq} mana (have ${availableSources.length})` };
  const used = new Set<number>();
  for (const col of coloredReqs) {
    const idx = availableSources.findIndex((src, i) => !used.has(i) && (src.includes(col) || src.includes('ANY')));
    if (idx === -1) return { ok: false, reason: `Missing {${col}} mana source` };
    used.add(idx);
  }
  return { ok: true };
}
export function canPlayCard(card: TableCard, ctx: { isMyTurn: boolean; hasPriority: boolean; phase: TurnPhase; stackEmpty: boolean; landPlayed: boolean; availableMana: number }): { ok: boolean; reason?: string } {
  if (!ctx.hasPriority) return { ok: false, reason: 'You do not have priority' };
  const isLand = card.typeLine.toLowerCase().includes('land');
  const isMain = ctx.phase === 'Main 1' || ctx.phase === 'Main 2';
  if (isLand) return !ctx.isMyTurn || !isMain || !ctx.stackEmpty ? { ok: false, reason: 'Lands require your Main Phase and empty stack' } : ctx.landPlayed ? { ok: false, reason: 'Already played a land this turn' } : { ok: true };
  const isInstant = card.typeLine.toLowerCase().includes('instant') || getKeywords(card).flash;
  if (!isInstant && (!ctx.isMyTurn || !isMain || !ctx.stackEmpty)) return { ok: false, reason: 'Sorcery-speed requires your Main Phase and empty stack' };
  return ctx.availableMana < card.cmc ? { ok: false, reason: `Requires ${card.cmc} mana (have ${ctx.availableMana})` } : { ok: true };
}

export function canCreatureAttack(card: TableCard): { ok: boolean; reason?: string } {
  if (!card.typeLine.toLowerCase().includes('creature')) return { ok: false, reason: 'Not a creature' };
  const kw = getKeywords(card);
  if (kw.defender) return { ok: false, reason: 'Defender cannot attack' };
  if (card.tapped) return { ok: false, reason: 'Already tapped' };
  return card.summoningSick && !kw.haste ? { ok: false, reason: 'Summoning sickness' } : { ok: true };
}

export function canCreatureTapAbility(card: TableCard): { ok: boolean; reason?: string } {
  if (card.tapped) return { ok: false, reason: 'Already tapped' };
  return card.typeLine.toLowerCase().includes('creature') && card.summoningSick && !getKeywords(card).haste ? { ok: false, reason: 'Summoning sickness' } : { ok: true };
}

export function canBlockAttacker(blocker: TableCard, attacker: TableCard): boolean {
  if (!blocker.typeLine.toLowerCase().includes('creature') || blocker.tapped) return false;
  const aKw = getKeywords(attacker), bKw = getKeywords(blocker);
  return !(aKw.flying && !bKw.flying && !bKw.reach);
}
export function getAnthemBonus(battlefield: TableCard[]): { power: number; toughness: number } {
  let power = 0, toughness = 0;
  battlefield.forEach((c) => { const m = c.oracleText.match(/other creatures you control get \+(\d+)\/\+(\d+)/i); if (m) { power += Number(m[1]); toughness += Number(m[2]); } });
  return { power, toughness };
}

export function getEquipmentBonus(card: TableCard, battlefield: TableCard[]): { power: number; toughness: number } {
  let power = 0, toughness = 0;
  battlefield
    .filter((equipment) => equipment.attachedToUid === card.uid && equipment.typeLine.toLowerCase().includes('equipment'))
    .forEach((equipment) => {
      const m = equipment.oracleText.match(/(?:equipped creature gets )?\+(\d+)\/\+(\d+)/i);
      if (m) {
        power += Number(m[1]);
        toughness += Number(m[2]);
      }
    });
  return { power, toughness };
}

export type ResolvedSpellEffect =
  | { type: 'destroy-creatures'; indestructible: true }
  | { type: 'destroy-target'; targetUid: string }
  | { type: 'exile-target'; targetUid: string }
  | { type: 'draw'; count: number }
  | { type: 'gain-life'; count: number }
  | { type: 'create-token'; name: string; power: number; toughness: number; count: number }
  | { type: 'none' };

export function detectSpellEffect(card: TableCard, targetUid?: string): ResolvedSpellEffect {
  const text = card.oracleText.toLowerCase();
  if (/destroy all creatures/.test(text)) return { type: 'destroy-creatures', indestructible: true };
  if (/destroy target/.test(text) && targetUid) return { type: 'destroy-target', targetUid };
  if (/exile target/.test(text) && targetUid) return { type: 'exile-target', targetUid };
  if (/draw (a card|\d+ cards)/.test(text)) {
    const match = text.match(/draw (a card|(\d+) cards)/);
    return { type: 'draw', count: match?.[1] === 'a card' ? 1 : Number(match?.[2] || 1) };
  }
  const lifeMatch = text.match(/gain (\d+) life/);
  if (lifeMatch) return { type: 'gain-life', count: Number(lifeMatch[1]) };
  const tokenMatch = text.match(/create (a|two|\d+) (?:\d+\/\d+ )?([a-z][a-z -]*?) creature token/);
  if (tokenMatch) {
    const ptMatch = text.match(/(\d+)\/(\d+)/);
    const count = tokenMatch[1] === 'a' ? 1 : tokenMatch[1] === 'two' ? 2 : Number(tokenMatch[1]);
    return { type: 'create-token', name: `${tokenMatch[2].trim().replace(/(^|\s)\S/g, (s) => s.toUpperCase())} Token`, power: Number(ptMatch?.[1] || 1), toughness: Number(ptMatch?.[2] || 1), count };
  }
  return { type: 'none' };
}

export function detectEtbEffects(card: TableCard): { draw: number; gainLife: number; tokenName?: string; tokenPT?: [number, number] } {
  const txt = card.oracleText.toLowerCase();
  const draw = /enters.*draw a card/.test(txt) ? 1 : 0;
  const lifeM = txt.match(/enters.*gain (\d+) life/);
  const tokM = txt.match(/create (?:a|two) (\d+)\/(\d+) ([a-z]+) creature token/);
  return { draw, gainLife: lifeM ? Number(lifeM[1]) : 0, tokenName: tokM ? `${tokM[3][0].toUpperCase()}${tokM[3].slice(1)} Token` : undefined, tokenPT: tokM ? [Number(tokM[1]), Number(tokM[2])] : undefined };
}

export function pickFairestAttackTarget<T extends { id: string; life: number }>(attackerId: string, seats: T[]): T | undefined {
  return seats.filter((s) => s.id !== attackerId && s.life > 0).sort((a, b) => b.life - a.life)[0];
}

export function resolveCombatMath(attackers: TableCard[], blockersMap: Record<string, TableCard[]>, atkAnthem: { power: number; toughness: number }, defAnthem: { power: number; toughness: number }): { playerDamage: number; attackerLifelink: number; deadUids: string[] } {
  let playerDamage = 0, attackerLifelink = 0; const deadUids: string[] = [];
  attackers.forEach((atk) => {
    const aKw = getKeywords(atk), hits = aKw.doubleStrike ? 2 : 1, atkPow = Math.max(0, atk.power + atk.counters + atkAnthem.power) * hits, atkTgh = atk.toughness + atk.counters + atkAnthem.toughness, blks = blockersMap[atk.uid] || [];
    if (blks.length === 0) { playerDamage += atkPow; if (aKw.lifelink) attackerLifelink += atkPow; return; }
    let remPow = atkPow, totalBlkPow = 0;
    blks.forEach((b) => { const bKw = getKeywords(b), bTgh = b.toughness + b.counters + defAnthem.toughness; totalBlkPow += Math.max(0, b.power + b.counters + defAnthem.power) * (bKw.doubleStrike ? 2 : 1); const lethal = aKw.deathtouch ? 1 : bTgh; if (remPow >= lethal && !bKw.indestructible) deadUids.push(b.uid); remPow = Math.max(0, remPow - lethal); });
    if (aKw.trample && remPow > 0) playerDamage += remPow;
    if (aKw.lifelink) attackerLifelink += atkPow;
    if ((blks.some((b) => getKeywords(b).deathtouch && Math.max(0, b.power + b.counters + defAnthem.power) > 0) || totalBlkPow >= atkTgh) && !aKw.indestructible) deadUids.push(atk.uid);
  });
  return { playerDamage, attackerLifelink, deadUids };
}
export function hasAnyLegalPlay(opts: { hand: TableCard[]; commandZone: TableCard[]; battlefield: TableCard[]; commanderTax: number; isMyTurn: boolean; hasPriority: boolean; phase: TurnPhase; stackEmpty: boolean; landPlayed: boolean; availableMana: number }): boolean {
  if (!opts.hasPriority) return false;
  if (opts.hand.some((c) => canPlayCard(c, opts).ok)) return true;
  if (opts.commandZone.some((c) => canPlayCard({ ...c, cmc: c.cmc + opts.commanderTax }, opts).ok)) return true;
  return Boolean(opts.isMyTurn && opts.phase === 'Combat' && opts.stackEmpty && opts.battlefield.some((c) => canCreatureAttack(c).ok));
}

export const KEYWORD_DEFINITIONS: Record<string, string> = {
  Haste: 'Can attack and tap for abilities the turn it enters.', Flying: 'Can only be blocked by creatures with flying or reach.',
  Reach: 'This creature can block creatures with flying.', Vigilance: 'Attacking does not cause this creature to tap.',
  Lifelink: 'Damage dealt by this creature also heals you for that much life.', Deathtouch: 'Any amount of damage this deals to a creature is lethal.',
  Trample: 'Excess combat damage carries over to the defending player.', 'First Strike': 'Deals combat damage before creatures without first strike.',
  'Double Strike': 'Deals both first-strike and regular combat damage.', Menace: 'Cannot be blocked except by two or more creatures.',
  Defender: 'This creature cannot attack.', Hexproof: 'Cannot be the target of spells or abilities opponents control.',
  Indestructible: 'Damage and destroy effects do not destroy this permanent.', Flash: 'You may cast this spell any time you could cast an instant.',
};

export function getCardKeywordReminders(card: TableCard): Array<{ keyword: string; text: string }> {
  const hay = `${card.typeLine} ${card.oracleText}`.toLowerCase();
  return Object.entries(KEYWORD_DEFINITIONS).filter(([kw]) => new RegExp(`\\b${kw.toLowerCase()}\\b`).test(hay)).map(([keyword, text]) => ({ keyword, text }));
}

export function evaluateOpeningHand(hand: TableCard[]): { verdict: 'KEEP' | 'MULLIGAN'; summary: string; lands: number; ramp: number; earlyPlays: number; avgCmc: string } {
  const lands = hand.filter((c) => c.typeLine.toLowerCase().includes('land')).length, nonLands = hand.filter((c) => !c.typeLine.toLowerCase().includes('land'));
  const ramp = nonLands.filter((c) => c.cmc <= 2 && /add \{|search your library for a .*land/i.test(c.oracleText)).length, earlyPlays = nonLands.filter((c) => c.cmc <= 3).length;
  const avgCmc = nonLands.length ? (nonLands.reduce((s, c) => s + c.cmc, 0) / nonLands.length).toFixed(1) : '0.0';
  return lands >= 2 && lands <= 4 && earlyPlays >= 2 ? { verdict: 'KEEP', summary: `${lands} lands and ${earlyPlays} early plays. A solid start.`, lands, ramp, earlyPlays, avgCmc } : { verdict: 'MULLIGAN', summary: lands < 2 ? 'Low on lands.' : lands > 4 ? 'Land-heavy hand.' : 'Slow opening curve.', lands, ramp, earlyPlays, avgCmc };
}
