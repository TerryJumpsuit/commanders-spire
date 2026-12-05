export type TurnPhase = 'Untap' | 'Upkeep' | 'Draw' | 'Main 1' | 'Combat' | 'Main 2' | 'End';

export interface TableCard {
  uid: string; name: string; manaCost: string; cmc: number; typeLine: string; oracleText: string;
  imageNormal: string; power: number; toughness: number; counters: number; tapped: boolean;
  summoningSick: boolean; isCommander: boolean; isToken?: boolean; isFoil?: boolean; ownerId: string;
  attachedToUid?: string; enteredTurn?: number;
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

export function getKeywords(card: TableCard, battlefield: TableCard[] = []) {
  const hay = `${card.typeLine} ${card.oracleText}`.toLowerCase();
  const has = (w: string) => new RegExp(`\\b${w}\\b`).test(hay);
  const staticHasHaste = battlefield.some((permanent) => {
    const text = permanent.oracleText.toLowerCase();
    return /creatures you control .*have haste/.test(text)
      || /creatures you control gain haste/.test(text)
      || /other creatures you control.*haste/.test(text);
  });
  return {
    haste: has('haste') || staticHasHaste, flying: has('flying'), reach: has('reach'), vigilance: has('vigilance'),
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
  const txt = card.oracleText.toUpperCase();
  const added = txt.match(/\{[WUBRGC]\}/g) || [];
  if (/ADD/.test(txt) && added.length > 0) {
    const cols = Array.from(new Set(added.map((pip) => pip.replace(/[{}]/g, ''))));
    if (/ANY (?:OF )?(?:COLOR|THESE COLORS)/.test(txt) || /\{W\}\,\s*\{U\}/.test(txt)) cols.push('ANY');
    return cols;
  }
  if (/ADD ONE MANA OF ANY COLOR/i.test(txt)) return ['ANY'];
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
  const genericReq = tokens
    .filter((t) => /^\d+$/.test(t) || t === 'C' || /^X$/.test(t))
    .reduce((s, t) => s + (/^\d+$/.test(t) ? Number(t) : t === 'C' ? 1 : 0), 0) + extraTax
    + (tokens.length === 0 ? cmc : 0);
  if (availableSources.length < coloredReqs.length + genericReq) {
    return { ok: false, reason: `Need ${coloredReqs.length + genericReq} mana (have ${availableSources.length})` };
  }
  const used = new Set<number>();
  for (const col of coloredReqs) {
    const idx = availableSources.findIndex((src, i) => !used.has(i) && (src.includes(col) || src.includes('ANY')));
    if (idx === -1) return { ok: false, reason: `Missing {${col}} mana source` };
    used.add(idx);
  }
  return { ok: true };
}

export function tapManaForCost(
  sources: TableCard[],
  manaCost: string,
  extraTax = 0,
  cmc = 0,
): TableCard[] {
  const tokens = (manaCost.match(/\{[^}]+\}/g) || []).map((token) => token.replace(/[{}]/g, '').toUpperCase());
  const colored = tokens.filter((token) => ['W', 'U', 'B', 'R', 'G'].includes(token));
  const genericCount = tokens
    .filter((token) => /^\d+$/.test(token) || token === 'C')
    .reduce((sum, token) => sum + (/^\d+$/.test(token) ? Number(token) : 1), 0) + extraTax
    + (tokens.length === 0 ? cmc : 0);
  const tapped: TableCard[] = [];
  const used = new Set<string>();

  for (const color of colored) {
    const source = sources.find((card) => !used.has(card.uid) && (
      getCardManaOutput(card).includes(color) || getCardManaOutput(card).includes('ANY')
    ));
    if (source) {
      used.add(source.uid);
      tapped.push(source);
    }
  }

  let remaining = genericCount;
  for (const source of sources) {
    if (remaining <= 0) break;
    if (!used.has(source.uid)) {
      used.add(source.uid);
      tapped.push(source);
      remaining--;
    }
  }
  return tapped;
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

export function canCreatureAttack(card: TableCard, currentTurn?: number, battlefield: TableCard[] = []): { ok: boolean; reason?: string } {
  if (!card.typeLine.toLowerCase().includes('creature')) return { ok: false, reason: 'Not a creature' };
  const kw = getKeywords(card, battlefield);
  if (kw.defender) return { ok: false, reason: 'Defender cannot attack' };
  if (card.tapped) return { ok: false, reason: 'Already tapped' };
  const enteredThisTurn = currentTurn !== undefined && card.enteredTurn === currentTurn;
  return (card.summoningSick || enteredThisTurn) && !kw.haste ? { ok: false, reason: 'Summoning sickness' } : { ok: true };
}

export function canCreatureTapAbility(card: TableCard, currentTurn?: number, battlefield: TableCard[] = []): { ok: boolean; reason?: string } {
  if (card.tapped) return { ok: false, reason: 'Already tapped' };
  const kw = getKeywords(card, battlefield);
  const enteredThisTurn = currentTurn !== undefined && card.enteredTurn === currentTurn;
  return card.typeLine.toLowerCase().includes('creature') && (card.summoningSick || enteredThisTurn) && !kw.haste
    ? { ok: false, reason: 'Summoning sickness' } : { ok: true };
}

export function canBlockAttacker(blocker: TableCard, attacker: TableCard): boolean {
  if (!blocker.typeLine.toLowerCase().includes('creature') || blocker.tapped) return false;
  const aKw = getKeywords(attacker), bKw = getKeywords(blocker);
  return !(aKw.flying && !bKw.flying && !bKw.reach);
}
export function getAnthemBonus(battlefield: TableCard[]): { power: number; toughness: number } {
  let power = 0, toughness = 0;
  battlefield.forEach((source) => {
    const text = source.oracleText.toLowerCase();
    const matches = text.matchAll(/(?:creatures|other creatures|[a-z][a-z '-]+ creatures) you control (?:get|gain) \+(\d+)\/\+(\d+)/gi);
    for (const match of matches) {
      power += Number(match[1]);
      toughness += Number(match[2]);
    }
  });
  battlefield.forEach((source) => {
    const text = source.oracleText.toLowerCase();
    const staticLord = text.match(/([a-z][a-z '-]*) you control get \+(\d+)\/\+(\d+)/i);
    if (staticLord) {
      const subtype = staticLord[1].replace(/^other\s+/, '').trim();
      const applies = battlefield.some((card) => card.typeLine.toLowerCase().includes(subtype));
      if (applies) {
        power += Number(staticLord[2]);
        toughness += Number(staticLord[3]);
      }
    }
  });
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
  | { type: 'destroy-creatures'; indestructible: boolean }
  | { type: 'exile-creatures'; indestructible: boolean }
  | { type: 'destroy-target'; targetUid: string }
  | { type: 'exile-target'; targetUid: string }
  | { type: 'draw'; count: number }
  | { type: 'gain-life'; count: number }
  | { type: 'create-token'; name: string; power: number; toughness: number; count: number }
  | { type: 'counter-target'; targetUid: string }
  | { type: 'put-counters'; targetUid: string; count: number }
  | { type: 'none' };

export function detectSpellEffect(card: TableCard, targetUid?: string): ResolvedSpellEffect {
  const text = card.oracleText.toLowerCase();
  if (/destroy all creatures/.test(text) || /destroy each creature/.test(text)) {
    return { type: 'destroy-creatures', indestructible: true };
  }
  if (/exile all creatures/.test(text) || /exile each creature/.test(text)) {
    return { type: 'exile-creatures', indestructible: false };
  }
  if (/destroy target (?:creature|artifact|enchantment|permanent)/.test(text) && targetUid) return { type: 'destroy-target', targetUid };
  if (/destroy target/.test(text) && targetUid) return { type: 'destroy-target', targetUid };
  if (/exile target/.test(text) && targetUid) return { type: 'exile-target', targetUid };
  if (/counter target/.test(text) && targetUid) return { type: 'counter-target', targetUid };
  const counterMatch = text.match(/put (\d+|\w+) \+1\/\+1 counters? on target (?:creature|permanent)/);
  if (counterMatch && targetUid) {
    const count = /^\d+$/.test(counterMatch[1]) ? Number(counterMatch[1]) : counterMatch[1] === 'a' ? 1 : 1;
    return { type: 'put-counters', targetUid, count };
  }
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
  const etbClause = /(?:when(?:ever)? .* enters the battlefield|when this (?:creature|permanent) enters|when ~ enters)/i.test(txt);
  if (!etbClause) return { draw: 0, gainLife: 0 };
  const draw = /(?:enters.*draw (?:a card|(\d+) cards)|draw (?:a card|(\d+) cards).*enters)/.test(txt)
    ? (/draw (?:a card)/.test(txt) ? 1 : Number(txt.match(/draw (\d+) cards/)?.[1] || 1))
    : 0;
  const lifeM = txt.match(/(?:enters.*gain (\d+) life|gain (\d+) life.*enters)/);
  const tokM = txt.match(/create (?:a|two|\d+) (?:a )?(\d+)\/(\d+) ([a-z][a-z -]*) creature token/);
  return {
    draw,
    gainLife: lifeM ? Number(lifeM[1] || lifeM[2]) : 0,
    tokenName: tokM ? `${tokM[3].trim().replace(/(^|\s)\S/g, (match) => match.toUpperCase())} Token` : undefined,
    tokenPT: tokM ? [Number(tokM[1]), Number(tokM[2])] : undefined,
  };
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
