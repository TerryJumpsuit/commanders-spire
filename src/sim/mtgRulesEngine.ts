export type TurnPhase =
  | 'Untap' | 'Upkeep' | 'Draw' | 'Main 1' | 'Begin Combat' | 'Declare Attackers'
  | 'Declare Blockers' | 'First Strike Damage' | 'Combat Damage' | 'End Combat'
  | 'Combat' | 'Main 2' | 'End' | 'End Step' | 'Cleanup';

export interface TableCard {
  uid: string; name: string; manaCost: string; cmc: number; typeLine: string; oracleText: string;
  imageNormal: string; power: number; toughness: number; counters: number; tapped: boolean;
  summoningSick: boolean; isCommander: boolean; isToken?: boolean; isFoil?: boolean; ownerId: string;
  attachedToUid?: string; enteredTurn?: number; damageMarked?: number; lastDamageSourceUid?: string; deathtouchDamage?: boolean; commanderCastCount?: number;
  plusCounters?: number; minusCounters?: number;
  temporaryPower?: number; temporaryToughness?: number; grantedKeywords?: string[];
  imageLarge?: string; colors?: string[];
}

export interface TargetSpec {
  zone: 'battlefield' | 'graveyard' | 'hand' | 'stack' | 'player';
  cardType?: 'creature' | 'artifact' | 'enchantment' | 'permanent' | 'spell' | 'player';
  controller?: 'you' | 'opponent' | 'any';
  sourceControllerId: string;
  allowZero?: boolean;
}

export interface PlayerGameState {
  id: string;
  name?: string;
  life: number;
  commanderDamageBySource: Record<string, number>;
  hasLost?: boolean;
  battlefield: TableCard[];
  graveyard: TableCard[];
  exile: TableCard[];
  hand: TableCard[];
  library: TableCard[];
}

export interface RulesGameState {
  players: PlayerGameState[];
  activePlayerId: string;
  turnNumber: number;
  stack: StackItem[];
  commandZone: Record<string, TableCard[]>;
}

export interface ParsedCardAbility {
  kind: 'activated' | 'triggered' | 'spell';
  text: string;
  cost?: string;
  effect: string;
  trigger?: string;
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
  abilityText?: string;
  isAbility?: boolean;
}

export function parseCardAbilities(oracleText: string): ParsedCardAbility[] {
  return oracleText.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).map((line) => {
    const activated = line.match(/^([^:]+):\s*(.+)$/);
    if (activated) return { kind: 'activated', text: line, cost: activated[1].trim(), effect: activated[2].trim() };
    const triggered = line.match(/^(When|Whenever|At)\b([^,]+),\s*(.+)$/i);
    if (triggered) return { kind: 'triggered', text: line, trigger: `${triggered[1]}${triggered[2]}`.trim(), effect: triggered[3].trim() };
    return { kind: 'spell', text: line, effect: line };
  });
}

function appliesStaticBonus(source: TableCard, target: TableCard): boolean {
  const text = source.oracleText.toLowerCase();
  const match = text.match(/(creatures|other creatures|[a-z][a-z '-]+ creatures) you control (?:get|gain|have)/);
  if (!match || !target.typeLine.toLowerCase().includes('creature')) return false;
  const qualifier = match[1].replace(/^other\s+/, '').replace(/\s+creatures$/, '').trim();
  return qualifier === 'creatures' || qualifier === '' || target.typeLine.toLowerCase().includes(qualifier);
}

export function getTargetSpec(oracleText: string, sourceControllerId: string): TargetSpec | undefined {
  const text = oracleText.toLowerCase();
  const typeMatch = text.match(/target (creature|artifact|enchantment|permanent|spell|player)/);
  if (!typeMatch) return undefined;
  const zone = /from your graveyard|from a graveyard/.test(text) ? 'graveyard' : typeMatch[1] === 'spell' ? 'stack' : typeMatch[1] === 'player' ? 'player' : 'battlefield';
  const controller = /you control|your graveyard/.test(text) ? 'you' : /opponent controls|opponent's/.test(text) ? 'opponent' : 'any';
  return {
    zone,
    cardType: typeMatch[1] as TargetSpec['cardType'],
    controller,
    sourceControllerId,
    allowZero: /up to (?:one|two|three|\d+) target/.test(text),
  };
}

export function getLegalTargets(state: RulesGameState, spec: TargetSpec): Array<{ player: PlayerGameState; card: TableCard }> {
  return state.players.flatMap((player) => {
    if (spec.controller === 'you' && player.id !== spec.sourceControllerId) return [];
    if (spec.controller === 'opponent' && player.id === spec.sourceControllerId) return [];
    const zone = spec.zone === 'graveyard' ? player.graveyard : spec.zone === 'hand' ? player.hand : player.battlefield;
    return zone.filter((card) => {
      const typeLine = card.typeLine.toLowerCase();
      if (spec.cardType === 'creature' && !typeLine.includes('creature')) return false;
      if (spec.cardType === 'artifact' && !typeLine.includes('artifact')) return false;
      if (spec.cardType === 'enchantment' && !typeLine.includes('enchantment')) return false;
      if (spec.cardType === 'permanent' && /instant|sorcery/.test(typeLine)) return false;
      if (player.id !== spec.sourceControllerId && /\b(hexproof|shroud)\b/i.test(card.oracleText)) return false;
      return true;
    }).map((card) => ({ player, card }));
  });
}

export function selectBestAiTarget(
  state: RulesGameState,
  aiPlayerId: string,
  targetSpec: Omit<TargetSpec, 'sourceControllerId'>,
): { player: PlayerGameState; card: TableCard } | undefined {
  const legal = getLegalTargets(state, { ...targetSpec, sourceControllerId: aiPlayerId });
  return legal.sort((a, b) => {
    const score = (card: TableCard) => (card.isCommander ? 8 : 0)
      + (card.typeLine.toLowerCase().includes('creature') ? Math.max(0, card.power) : 0)
      + (/add \{|creatures you control get/i.test(card.oracleText) ? 5 : 0);
    return score(b.card) - score(a.card);
  })[0];
}

export function getKeywords(card: TableCard, battlefield: TableCard[] = []) {
  const hay = `${card.typeLine} ${card.oracleText}`.toLowerCase();
  const has = (w: string) => new RegExp(`\\b${w}\\b`).test(hay);
  const granted = battlefield.filter((source) => source.uid !== card.uid || !card.typeLine.toLowerCase().includes('creature'))
    .filter((source) => appliesStaticBonus(source, card))
    .flatMap((source) => {
      const text = source.oracleText.toLowerCase();
      const clause = text.match(/(?:creatures|other creatures|[a-z][a-z '-]+ creatures) you control (?:have|gain) ([a-z ,]+?)(?:\.|$)/);
      return clause ? clause[1].split(/,| and /).map((keyword) => keyword.trim()) : [];
    });
  const equipped = battlefield.filter((equipment) => equipment.attachedToUid === card.uid);
  const equipmentKeywords = equipped.flatMap((equipment) => {
    const text = equipment.oracleText.toLowerCase();
    const clause = text.match(/equipped creature (?:has|gains) ([a-z ,]+?)(?:\.|$)/);
    return clause ? clause[1].split(/,| and /).map((keyword) => keyword.trim()) : [];
  });
  const hasEffective = (keyword: string) => has(keyword) || granted.includes(keyword) || equipmentKeywords.includes(keyword) || (card.grantedKeywords || []).includes(keyword);
  return {
    haste: hasEffective('haste'), flying: hasEffective('flying'), reach: hasEffective('reach'), vigilance: hasEffective('vigilance'),
    lifelink: hasEffective('lifelink'), deathtouch: hasEffective('deathtouch'), trample: hasEffective('trample'),
    firstStrike: hasEffective('first strike'), doubleStrike: hasEffective('double strike'), menace: hasEffective('menace'),
    defender: hasEffective('defender'), hexproof: hasEffective('hexproof'), indestructible: hasEffective('indestructible'), flash: hasEffective('flash'),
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

type ManaRequirement = { alternatives: string[] } | { generic: number };

function parseManaRequirements(manaCost: string, extraTax: number, cmc: number, xValue: number): ManaRequirement[][] {
  const tokens = manaCost.match(/\{[^}]+\}/g) || [];
  if (tokens.length === 0) {
    return [Array.from({ length: Math.max(0, Math.ceil(cmc + extraTax)) }, () => ({ generic: 1 }))];
  }

  let alternatives: ManaRequirement[][] = [[]];
  for (const token of tokens) {
    const symbol = token.slice(1, -1).toUpperCase();
    let choices: ManaRequirement[][] = [];
    if (/^\d+$/.test(symbol)) {
      choices = [Array.from({ length: Number(symbol) }, () => ({ generic: 1 }))];
    } else if (symbol === 'X') {
      choices = [Array.from({ length: Math.max(0, Math.ceil(xValue)) }, () => ({ generic: 1 }))];
    } else if (symbol === 'S') {
      choices = [[{ alternatives: ['S'] }]];
    } else if (['W', 'U', 'B', 'R', 'G', 'C'].includes(symbol)) {
      choices = [[{ alternatives: [symbol] }]];
    } else if (symbol.includes('/')) {
      const options = symbol.split('/');
      choices = options.filter((option) => option !== 'P').map((option) => /^\d+$/.test(option)
        ? Array.from({ length: Number(option) }, () => ({ generic: 1 }))
        : [{ alternatives: [option] }]);
      if (options.includes('P') && choices.length === 0) return [];
    } else {
      return [];
    }
    if (choices.length === 0) return [];
    alternatives = alternatives.flatMap((current) => choices.map((choice) => [...current, ...choice]));
  }
  return alternatives.map((requirements) => [
    ...requirements,
    ...Array.from({ length: Math.max(0, Math.ceil(extraTax)) }, () => ({ generic: 1 })),
  ]);
}

function planManaPayment(
  requirements: ManaRequirement[],
  availableSources: string[][],
): number[] | undefined {
  if (requirements.length > availableSources.length) return undefined;
  const exact = requirements.filter((requirement): requirement is { alternatives: string[] } => 'alternatives' in requirement);
  const genericCount = requirements.filter((requirement) => 'generic' in requirement).length;
  const ordered = [...exact].sort((a, b) => {
    const countOptions = (requirement: { alternatives: string[] }) => availableSources.filter((source) =>
      requirement.alternatives.some((color) => source.includes(color) || source.includes('ANY')),
    ).length;
    return countOptions(a) - countOptions(b);
  });
  const chosen: number[] = [];
  const used = new Set<number>();
  const assign = (index: number): boolean => {
    if (index >= ordered.length) return true;
    const requirement = ordered[index];
    for (let sourceIndex = 0; sourceIndex < availableSources.length; sourceIndex++) {
      if (used.has(sourceIndex)) continue;
      if (!requirement.alternatives.some((color) =>
        availableSources[sourceIndex].includes(color) || availableSources[sourceIndex].includes('ANY'),
      )) continue;
      used.add(sourceIndex);
      chosen.push(sourceIndex);
      if (assign(index + 1)) return true;
      chosen.pop();
      used.delete(sourceIndex);
    }
    return false;
  };
  if (!assign(0)) return undefined;
  for (let sourceIndex = 0; sourceIndex < availableSources.length && chosen.length < exact.length + genericCount; sourceIndex++) {
    if (!used.has(sourceIndex)) {
      used.add(sourceIndex);
      chosen.push(sourceIndex);
    }
  }
  return chosen.length === exact.length + genericCount ? chosen : undefined;
}

export function canPayManaCost(
  manaCost: string,
  availableSources: string[][],
  extraTax = 0,
  cmc = 0,
  xValue = 0,
): { ok: boolean; reason?: string } {
  const alternatives = parseManaRequirements(manaCost, extraTax, cmc, xValue);
  if (alternatives.length === 0 && (manaCost.match(/\{[^}]+\}/g) || []).length > 0) {
    return { ok: false, reason: 'Unsupported mana symbol' };
  }
  if (!alternatives.some((requirements) => planManaPayment(requirements, availableSources))) {
    return { ok: false, reason: `Cannot pay ${manaCost || `${cmc} generic mana`} with available sources` };
  }
  return { ok: true };
}

export function tapManaForCost(
  sources: TableCard[],
  manaCost: string,
  extraTax = 0,
  cmc = 0,
): TableCard[] {
  const alternatives = parseManaRequirements(manaCost, extraTax, cmc, 0);
  const outputs = sources.map(getCardManaOutput);
  const plan = alternatives.map((requirements) => planManaPayment(requirements, outputs)).find((candidate) => candidate !== undefined);
  return plan ? plan.map((sourceIndex) => sources[sourceIndex]) : [];
}

export function canActivateAbility(
  card: TableCard,
  ability: ParsedCardAbility,
  availableSources: TableCard[],
  currentTurn: number,
  battlefield: TableCard[],
): { ok: boolean; reason?: string } {
  if (ability.kind !== 'activated' || !ability.cost) return { ok: false, reason: 'Not an activated ability' };
  const cost = ability.cost;
  const hasTapCost = /\{T\}/i.test(cost);
  if (hasTapCost && card.tapped) return { ok: false, reason: 'Source is tapped' };
  if (hasTapCost && card.typeLine.toLowerCase().includes('creature')) {
    const sickness = canCreatureTapAbility(card, currentTurn, battlefield);
    if (!sickness.ok) return sickness;
  }
  const mana = (cost.match(/\{[^}]+\}/g) || []).filter((pip) => !/^\{[TQ]\}$/i.test(pip)).join('');
  const manaResult = canPayManaCost(mana, availableSources.map(getCardManaOutput));
  if (!manaResult.ok) return manaResult;
  if (/sacrifice (?:a|an|this|~)/i.test(cost) && /sacrifice (?:this|~)/i.test(cost) && !battlefield.some((permanent) => permanent.uid === card.uid)) {
    return { ok: false, reason: 'Source cannot be sacrificed' };
  }
  if (/pay (\d+) life/i.test(cost) && Number(cost.match(/pay (\d+) life/i)?.[1]) > 40) return { ok: false, reason: 'Not enough life' };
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

export function getEffectiveStats(card: TableCard, battlefield: TableCard[]): { power: number; toughness: number; keywords: ReturnType<typeof getKeywords> } {
  let power = 0;
  let toughness = 0;
  battlefield.filter((source) => source.ownerId === card.ownerId && appliesStaticBonus(source, card)).forEach((source) => {
    const text = source.oracleText.toLowerCase();
    const matches = text.matchAll(/(?:creatures|other creatures|[a-z][a-z '-]+ creatures) you control (?:get|gain) \+(\d+)\/\+(\d+)/gi);
    for (const match of matches) {
      power += Number(match[1]);
      toughness += Number(match[2]);
    }
  });
  const equipment = getEquipmentBonus(card, battlefield);
  const plusCounters = card.plusCounters ?? Math.max(0, card.counters);
  const minusCounters = card.minusCounters ?? Math.max(0, -card.counters);
  const netCounters = Math.max(0, plusCounters - minusCounters) - Math.max(0, minusCounters - plusCounters);
  return {
    power: card.power + (card.temporaryPower || 0) + power + equipment.power + netCounters,
    toughness: card.toughness + (card.temporaryToughness || 0) + toughness + equipment.toughness + netCounters,
    keywords: getKeywords(card, battlefield),
  };
}

export interface StateBasedActionResult {
  state: RulesGameState;
  commanderReplacementPrompts: Array<{ playerId: string; card: TableCard; destination: 'graveyard' | 'exile' }>;
  eliminatedPlayerIds: string[];
}

export function applyStateBasedActions(
  input: RulesGameState,
  humanPlayerId?: string,
  commanderChoices: Record<string, 'command' | 'graveyard' | 'exile'> = {},
): StateBasedActionResult {
  const state: RulesGameState = {
    ...input,
    players: input.players.map((player) => ({ ...player, battlefield: [...player.battlefield], graveyard: [...player.graveyard], exile: [...player.exile], hand: [...player.hand], library: [...player.library], commanderDamageBySource: { ...player.commanderDamageBySource } })),
    commandZone: Object.fromEntries(Object.entries(input.commandZone).map(([id, cards]) => [id, [...cards]])),
  };
  const prompts: StateBasedActionResult['commanderReplacementPrompts'] = [];
  const eliminated: string[] = [];

  state.players = state.players.map((player) => {
    const battlefield: TableCard[] = [];
    const graveyard = [...player.graveyard];
    const exile = [...player.exile];
    const auraMoves: TableCard[] = [];
    for (const card of player.battlefield) {
      const plusCounters = card.plusCounters ?? Math.max(0, card.counters);
      const minusCounters = card.minusCounters ?? Math.max(0, -card.counters);
      const annihilated = Math.min(plusCounters, minusCounters);
      const adjusted = { ...card, plusCounters: plusCounters - annihilated, minusCounters: minusCounters - annihilated };
      if (adjusted.typeLine.toLowerCase().includes('creature')) {
        const stats = getEffectiveStats(adjusted, player.battlefield);
        if (stats.toughness <= 0 || (adjusted.damageMarked || 0) >= stats.toughness
          || Boolean(adjusted.deathtouchDamage && (adjusted.damageMarked || 0) > 0)) {
          if (stats.toughness > 0 && getKeywords(adjusted, player.battlefield).indestructible) battlefield.push(adjusted);
          else if (adjusted.isCommander) {
            const choice = commanderChoices[adjusted.uid];
            if (!choice && player.id === humanPlayerId) {
              prompts.push({ playerId: player.id, card: adjusted, destination: 'graveyard' });
              battlefield.push(adjusted);
            } else if (choice === 'command' || (!choice && player.id !== humanPlayerId)) {
              state.commandZone[player.id] = [...(state.commandZone[player.id] || []), adjusted];
            } else graveyard.push(adjusted);
          } else graveyard.push(adjusted);
          continue;
        }
      }
      const attached = card.attachedToUid ? state.players.flatMap((owner) => owner.battlefield).find((target) => target.uid === card.attachedToUid) : undefined;
      if (card.typeLine.toLowerCase().includes('aura') && !attached) auraMoves.push(card);
      else if (card.typeLine.toLowerCase().includes('equipment') && !attached) battlefield.push({ ...card, attachedToUid: undefined });
      else battlefield.push(adjusted);
    }
    graveyard.push(...auraMoves);
    return { ...player, battlefield: battlefield.map((card) => card.isToken ? card : card), graveyard: graveyard.filter((card) => !card.isToken), exile: exile.filter((card) => !card.isToken) };
  });

  state.players = state.players.map((player) => {
    const commanderDamage = Object.values(player.commanderDamageBySource).some((damage) => damage >= 21);
    const hasLost = player.life <= 0 || commanderDamage;
    if (hasLost && !player.hasLost) eliminated.push(player.id);
    return { ...player, hasLost: Boolean(player.hasLost || hasLost) };
  });
  return { state, commanderReplacementPrompts: prompts, eliminatedPlayerIds: eliminated };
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
  | { type: 'bounce-target'; targetUid: string }
  | { type: 'damage-target'; targetUid: string; amount: number }
  | { type: 'life-loss'; count: number }
  | { type: 'draw'; count: number }
  | { type: 'gain-life'; count: number }
  | { type: 'create-token'; name: string; power: number; toughness: number; count: number }
  | { type: 'counter-target'; targetUid: string }
  | { type: 'put-counters'; targetUid: string; count: number }
  | { type: 'none' };

export function detectSpellEffect(card: TableCard, targetUid?: string): ResolvedSpellEffect {
  const text = card.oracleText.toLowerCase();
  if (/destroy (?:all|each) (?:creatures|creature|non[a-z -]* creatures)/.test(text)) {
    return { type: 'destroy-creatures', indestructible: true };
  }
  if (/exile (?:all|each) (?:creatures|creature|non[a-z -]* creatures)/.test(text)) {
    return { type: 'exile-creatures', indestructible: false };
  }
  if (targetUid && /return target .* to (?:its|their) owner's hand/.test(text)) return { type: 'bounce-target', targetUid };
  const damageMatch = text.match(/(?:deals?|deal) (\d+) damage to target/);
  if (targetUid && damageMatch) return { type: 'damage-target', targetUid, amount: Number(damageMatch[1]) };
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
  const lifeLoss = text.match(/(?:loses|lose) (\d+) life/);
  if (lifeLoss) return { type: 'life-loss', count: Number(lifeLoss[1]) };
  const tokenMatch = text.match(/create (a|two|\d+) (?:\d+\/\d+ )?([a-z][a-z -]*?) creature token/);
  if (tokenMatch) {
    const ptMatch = text.match(/(\d+)\/(\d+)/);
    const count = tokenMatch[1] === 'a' ? 1 : tokenMatch[1] === 'two' ? 2 : Number(tokenMatch[1]);
    return { type: 'create-token', name: `${tokenMatch[2].trim().replace(/(^|\s)\S/g, (s) => s.toUpperCase())} Token`, power: Number(ptMatch?.[1] || 1), toughness: Number(ptMatch?.[2] || 1), count };
  }
  return { type: 'none' };
}

export function detectEtbEffects(card: TableCard): { draw: number; gainLife: number; tokenName?: string; tokenPT?: [number, number] } {
  const etbText = parseCardAbilities(card.oracleText)
    .filter((ability) => ability.kind === 'triggered' && /^when\b/i.test(ability.trigger || '')
      && /\benters(?: the battlefield)?\b/i.test(ability.trigger || ''))
    .map((ability) => ability.effect)
    .join('\n')
    .toLowerCase();
  if (!etbText) return { draw: 0, gainLife: 0 };
  const draw = /draw (?:a card|\d+ cards)/.test(etbText)
    ? (/draw a card/.test(etbText) ? 1 : Number(etbText.match(/draw (\d+) cards/)?.[1] || 1))
    : 0;
  const lifeM = etbText.match(/gain (\d+) life/);
  const tokM = etbText.match(/create (?:a|two|\d+) (?:a )?(\d+)\/(\d+) ([a-z][a-z -]*) creature token/);
  return {
    draw,
    gainLife: lifeM ? Number(lifeM[1]) : 0,
    tokenName: tokM ? `${tokM[3].trim().replace(/(^|\s)\S/g, (match) => match.toUpperCase())} Token` : undefined,
    tokenPT: tokM ? [Number(tokM[1]), Number(tokM[2])] : undefined,
  };
}

export function resolveAbilityEffect(
  input: RulesGameState,
  item: StackItem,
): { state: RulesGameState; logs: string[]; commanderReplacementPrompts: StateBasedActionResult['commanderReplacementPrompts'] } {
  const state: RulesGameState = {
    ...input,
    players: input.players.map((player) => ({ ...player, battlefield: [...player.battlefield], graveyard: [...player.graveyard], exile: [...player.exile], hand: [...player.hand], library: [...player.library], commanderDamageBySource: { ...player.commanderDamageBySource } })),
    commandZone: Object.fromEntries(Object.entries(input.commandZone).map(([id, cards]) => [id, [...cards]])),
  };
  const logs: string[] = [];
  const prompts: StateBasedActionResult['commanderReplacementPrompts'] = [];
  const spell = { ...item.card, oracleText: item.abilityText || item.card.oracleText };
  const permanent = !/instant|sorcery/i.test(spell.typeLine);
  const controller = state.players.find((player) => player.id === item.controllerId);

  if (permanent && controller && !item.isAbility) {
    controller.battlefield.push({ ...spell, enteredTurn: state.turnNumber, summoningSick: spell.typeLine.toLowerCase().includes('creature') });
    const etb = detectEtbEffects(spell);
    if (etb.draw) {
      controller.hand.push(...controller.library.splice(0, etb.draw));
      logs.push(`${controller.name || controller.id} drew ${etb.draw} card(s)`);
    }
    if (etb.gainLife) controller.life += etb.gainLife;
    if (etb.tokenName && etb.tokenPT) {
      controller.battlefield.push({
        ...spell, uid: `token-${Date.now()}-${Math.random()}`, name: etb.tokenName,
        typeLine: 'Token Creature', manaCost: '', cmc: 0, power: etb.tokenPT[0], toughness: etb.tokenPT[1],
        oracleText: '', isCommander: false, isToken: true, tapped: false, summoningSick: true, enteredTurn: state.turnNumber,
      });
    }
    return { state, logs, commanderReplacementPrompts: prompts };
  } else if (!permanent && !item.isAbility && controller) {
    controller.graveyard.push(spell);
  }

  const effect = detectSpellEffect(spell, item.targetUid);
  if (effect.type === 'destroy-creatures' || effect.type === 'exile-creatures') {
    let destroyedCount = 0;
    state.players.forEach((player) => {
      const affected = player.battlefield.filter((card) =>
        card.typeLine.toLowerCase().includes('creature')
        && (effect.type === 'exile-creatures' || !getKeywords(card).indestructible));
      destroyedCount += affected.length;
      player.battlefield = player.battlefield.filter((card) => !affected.includes(card));
      affected.forEach((card) => {
        const destination = effect.type === 'exile-creatures' ? player.exile : player.graveyard;
        if (card.isCommander && player.id === 'p1') prompts.push({ playerId: player.id, card, destination: effect.type === 'exile-creatures' ? 'exile' : 'graveyard' });
        else if (card.isCommander) state.commandZone[player.id] = [...(state.commandZone[player.id] || []), card];
        else destination.push(card);
      });
    });
    if (/fumigate/i.test(spell.name)) {
      if (controller) controller.life += destroyedCount;
      logs.push(`${spell.name} gained ${destroyedCount} life`);
    }
    logs.push(`${destroyedCount} creature(s) ${effect.type === 'exile-creatures' ? 'exiled' : 'destroyed'}`);
  } else if ('targetUid' in effect) {
    const owner = state.players.find((player) => player.battlefield.some((card) => card.uid === effect.targetUid));
    const target = owner?.battlefield.find((card) => card.uid === effect.targetUid);
    if (owner && target) {
      if (effect.type === 'destroy-target' || effect.type === 'exile-target' || effect.type === 'bounce-target') {
        owner.battlefield = owner.battlefield.filter((card) => card.uid !== target.uid);
        if (effect.type === 'exile-target' && /path to exile/i.test(spell.name)) {
          const basic = owner.library.find((card) => /basic land/i.test(card.typeLine));
          if (basic) {
            owner.library = owner.library.filter((card) => card.uid !== basic.uid);
            owner.battlefield.push({ ...basic, tapped: true, enteredTurn: state.turnNumber, summoningSick: false });
            logs.push(`${owner.name || owner.id} searched for ${basic.name}`);
          }
        }
        const destination = effect.type === 'destroy-target' ? owner.graveyard : effect.type === 'exile-target' ? owner.exile : owner.hand;
        if (target.isCommander && destination !== owner.hand && owner.id === 'p1') {
          prompts.push({ playerId: owner.id, card: target, destination: effect.type === 'exile-target' ? 'exile' : 'graveyard' });
        } else if (target.isCommander && destination !== owner.hand) {
          state.commandZone[owner.id] = [...(state.commandZone[owner.id] || []), target];
        } else destination.push(target);
      } else if (effect.type === 'damage-target') {
        target.damageMarked = (target.damageMarked || 0) + effect.amount;
        if (getKeywords(spell).deathtouch) target.deathtouchDamage = true;
        target.lastDamageSourceUid = spell.uid;
      } else if (effect.type === 'put-counters') {
        target.plusCounters = (target.plusCounters ?? Math.max(0, target.counters)) + effect.count;
      }
      logs.push(`${target.name}: ${effect.type}`);
    } else logs.push('No legal targets; effect fizzles');
  } else if (effect.type === 'draw' && controller) {
    controller.hand.push(...controller.library.splice(0, effect.count));
  } else if (effect.type === 'gain-life' && controller) {
    controller.life += effect.count;
  } else if (effect.type === 'life-loss' && controller) {
    controller.life -= effect.count;
  } else if (effect.type === 'create-token' && controller) {
    for (let index = 0; index < effect.count; index++) controller.battlefield.push({
      ...spell, uid: `token-${Date.now()}-${index}-${Math.random()}`, name: effect.name, typeLine: 'Token Creature',
      manaCost: '', cmc: 0, oracleText: '', power: effect.power, toughness: effect.toughness,
      isCommander: false, isToken: true, tapped: false, summoningSick: true, enteredTurn: state.turnNumber,
    });
  }

  return { state, logs, commanderReplacementPrompts: prompts };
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
