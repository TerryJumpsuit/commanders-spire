import type { InventoryCard, ScryfallCacheEntry } from '../db/ledgerDb';
import { classifyRole } from '../services/scryfallService';

export interface CurveBucket {
  cmcLabel: string;
  currentTotal: number;
  upgradedTotal: number;
  currentColors: Record<'White' | 'Blue' | 'Black' | 'Red' | 'Green' | 'Multicolor' | 'Colorless', number>;
  colors: Record<'White' | 'Blue' | 'Black' | 'Red' | 'Green' | 'Multicolor' | 'Colorless', number>;
}

export interface AdvisorSuggestion {
  name: string;
  role: string;
  ownedStatus: 'Owned in Spares' | 'In Another Deck' | 'Not Owned';
  reason: string;
  cutCardId?: number;
  cutCardName?: string;
  cutCardSlot?: number;
}

export interface SimulationResult {
  totalCards: number;
  currentValueGbp: number;
  upgradedValueGbp: number;
  shoppingListCostGbp: number;
  avgCmcNoLandsCurrent: number;
  avgCmcNoLandsUpgraded: number;
  powerLevelCurrent: number;
  powerLevelUpgraded: number;
  bracketCurrent: string;
  bracketUpgraded: string;
  prob3LandsOpening7: number;
  prob1RampOpening7: number;
  prob1RampCurrent: number;
  probIdealOpening7: number;
  probIdealCurrent: number;
  probScrewOpening7: number;
  probScrewCurrent: number;
  probFloodOpening7: number;
  probFloodCurrent: number;
  compliance: {
    deckSize: { ok: boolean; label: string };
    commander: { ok: boolean; label: string };
    singleton: { ok: boolean; label: string };
    colorIdentity: { ok: boolean; label: string };
  };
  manaBalance: Array<{ code: 'W' | 'U' | 'B' | 'R' | 'G'; name: string; curPips: number; pips: number; curProducers: number; producers: number }>;
  roleDiagnostics: Array<{ label: string; target: string; current: number; actual: number; status: 'On Target' | 'Low' | 'High' }>;
  advisorSuggestions: AdvisorSuggestion[];
  manaCurve: CurveBucket[];
  top5Cards: { name: string; valueGbp: number; imageNormal: string }[];
  shoppingList: { slot: number; cut: string; add: string; costGbp: number; status: string }[];
}

const BASIC_LANDS = new Set(['plains', 'island', 'swamp', 'mountain', 'forest', 'wastes', 'snow-covered plains', 'snow-covered island', 'snow-covered swamp', 'snow-covered mountain', 'snow-covered forest']);

function hypergeomExact(N: number, K: number, n: number, k: number): number {
  const comb = (a: number, b: number): number => {
    if (b < 0 || b > a) return 0;
    if (b === 0 || b === a) return 1;
    let res = 1;
    for (let i = 1; i <= b; i++) res = (res * (a - i + 1)) / i;
    return res;
  };
  return N <= 0 ? 0 : (comb(K, k) * comb(N - K, n - k)) / comb(N, n);
}

function hypergeomRange(N: number, K: number, n: number, minK: number, maxK: number): number {
  let prob = 0;
  for (let x = minK; x <= Math.min(n, K, maxK); x++) prob += hypergeomExact(N, K, n, x);
  return +(prob * 100).toFixed(1);
}
export function simulateDeck(
  deckCards: InventoryCard[],
  allInventory: InventoryCard[],
  cache: Map<string, ScryfallCacheEntry>
): SimulationResult {
  const labels = ['0', '1', '2', '3', '4', '5', '6+'];
  const curve: CurveBucket[] = labels.map((cmcLabel) => ({
    cmcLabel, currentTotal: 0, upgradedTotal: 0,
    currentColors: { White: 0, Blue: 0, Black: 0, Red: 0, Green: 0, Multicolor: 0, Colorless: 0 },
    colors: { White: 0, Blue: 0, Black: 0, Red: 0, Green: 0, Multicolor: 0, Colorless: 0 }
  }));
  let totalCards = 0, curVal = 0, upgVal = 0, buyCost = 0;
  let curNonLandCmc = 0, curNonLandCount = 0, upgNonLandCmc = 0, upgNonLandCount = 0;
  let curLands = 0, upgLands = 0, curRamp = 0, upgRamp = 0, curDraw = 0, upgDraw = 0, curInt = 0, upgInt = 0, curTutors = 0, upgTutors = 0, curGC = 0, upgGC = 0;

  const curPips: Record<'W' | 'U' | 'B' | 'R' | 'G', number> = { W: 0, U: 0, B: 0, R: 0, G: 0 };
  const pips: Record<'W' | 'U' | 'B' | 'R' | 'G', number> = { W: 0, U: 0, B: 0, R: 0, G: 0 };
  const curProducers: Record<'W' | 'U' | 'B' | 'R' | 'G', number> = { W: 0, U: 0, B: 0, R: 0, G: 0 };
  const producers: Record<'W' | 'U' | 'B' | 'R' | 'G', number> = { W: 0, U: 0, B: 0, R: 0, G: 0 };
  const nameCounts = new Map<string, number>();
  const commanderCard = deckCards.find((c) => c.role === 'Commander');
  const cmdMeta = commanderCard ? cache.get((commanderCard.name.split('//').at(0) || '').trim().toLowerCase()) : undefined;
  const cmdColors = new Set(cmdMeta?.colorIdentity || []);
  const offColorCards: string[] = [];

  const shoppingList: SimulationResult['shoppingList'] = [];
  const cardValues: { name: string; valueGbp: number; imageNormal: string }[] = [];

  for (const card of deckCards) {
    const qty = Math.max(1, card.qty || 1);
    totalCards += qty;
    const cleanCur = (card.name.split('//').at(0) || card.name).trim().toLowerCase();
    nameCounts.set(cleanCur, (nameCounts.get(cleanCur) || 0) + qty);

    const curMeta = cache.get(cleanCur);
    const cPrice = (curMeta ? (card.foil ? curMeta.priceFoilGbp : curMeta.priceGbp) : 0) * qty;
    curVal += cPrice;
    cardValues.push({ name: card.name, valueGbp: cPrice, imageNormal: curMeta?.imageNormal || '' });

    if (cmdColors.size > 0 && curMeta?.colorIdentity?.some((col) => !cmdColors.has(col))) offColorCards.push(card.name);

    const isCurLand = (curMeta && curMeta.typeLine.toLowerCase().includes('land')) || card.role === 'Lands';
    if (isCurLand) {
      curLands += qty;
      (['W', 'U', 'B', 'R', 'G'] as const).forEach((col) => { if (curMeta?.producedMana?.includes(col)) curProducers[col] += qty; });
    } else if (curMeta) {
      curNonLandCmc += curMeta.cmc * qty;
      curNonLandCount += qty;
      const b = curve.at(Math.min(6, Math.floor(curMeta.cmc)));
      if (b) {
        b.currentTotal += qty;
        if (curMeta.color !== 'Land') b.currentColors[curMeta.color] += qty;
      }
      const mc = curMeta.manaCost || '';
      (['W', 'U', 'B', 'R', 'G'] as const).forEach((col) => {
        const matches = mc.match(new RegExp(`\\{[^}]*${col}[^}]*\\}`, 'g'));
        curPips[col] += matches ? matches.length * qty : (curMeta.colorIdentity.includes(col) ? qty : 0);
      });
    }
    if (card.role === 'Ramp') curRamp += qty;
    if (card.role === 'Card Draw') curDraw += qty;
    if (card.role === 'Removal' || card.role === 'Protection') curInt += qty;
    if (card.role === 'Tutor') curTutors += qty;
    if (curMeta?.isGameChanger) curGC += qty;

    const upgName = card.plannedUpgrade?.targetName?.trim() || '';
    const cleanUpg = upgName ? (upgName.split('//').at(0) || upgName).trim().toLowerCase() : '';
    const upgMeta = cleanUpg ? cache.get(cleanUpg) : curMeta;
    const effectiveMeta = upgMeta || curMeta;
    const effectiveRole = upgName && upgMeta ? classifyRole(upgMeta.typeLine, upgMeta.oracleText) : card.role;

    if (upgName) {
      const spareMatch = allInventory.find((i) => i.assignedDeck === null && i.name.toLowerCase() === upgName.toLowerCase());
      const otherDeckMatch = allInventory.find((i) => i.assignedDeck && i.assignedDeck !== card.assignedDeck && i.name.toLowerCase() === upgName.toLowerCase());
      let status = 'BUY';
      let itemCost = card.plannedUpgrade?.manualCostGbp ?? (upgMeta ? upgMeta.priceGbp : 0);
      if (spareMatch) { status = 'OWNED (In Spares)'; itemCost = 0; }
      else if (otherDeckMatch) { status = `OWNED (${otherDeckMatch.assignedDeck})`; itemCost = 0; }
      else { buyCost += itemCost; shoppingList.push({ slot: card.slot || 0, cut: card.name, add: upgName, costGbp: itemCost, status }); }
      upgVal += upgMeta ? upgMeta.priceGbp : itemCost;
    } else {
      upgVal += cPrice;
    }

    const isUpgLand = (effectiveMeta && effectiveMeta.typeLine.toLowerCase().includes('land')) || effectiveRole === 'Lands';
    if (isUpgLand) {
      upgLands += qty;
      (['W', 'U', 'B', 'R', 'G'] as const).forEach((col) => { if (effectiveMeta?.producedMana?.includes(col)) producers[col] += qty; });
    } else if (effectiveMeta) {
      upgNonLandCmc += effectiveMeta.cmc * qty;
      upgNonLandCount += qty;
      const b = curve.at(Math.min(6, Math.floor(effectiveMeta.cmc)));
      if (b) { b.upgradedTotal += qty; if (effectiveMeta.color !== 'Land') b.colors[effectiveMeta.color] += qty; }
      const mc = effectiveMeta.manaCost || '';
      (['W', 'U', 'B', 'R', 'G'] as const).forEach((col) => {
        const matches = mc.match(new RegExp(`\\{[^}]*${col}[^}]*\\}`, 'g'));
        pips[col] += matches ? matches.length * qty : (effectiveMeta.colorIdentity.includes(col) ? qty : 0);
      });
    }
    if (effectiveRole === 'Ramp') upgRamp += qty;
    if (effectiveRole === 'Card Draw') upgDraw += qty;
    if (effectiveRole === 'Removal' || effectiveRole === 'Protection') upgInt += qty;
    if (effectiveRole === 'Tutor') upgTutors += qty;
    if (effectiveMeta?.isGameChanger) upgGC += qty;
  }
  const duplicates = Array.from(nameCounts.entries()).filter(([n, cnt]) => cnt > 1 && !BASIC_LANDS.has(n)).map(([n]) => n);
  const deckN = Math.max(totalCards, 7);
  const avgCur = curNonLandCount ? +(curNonLandCmc / curNonLandCount).toFixed(2) : 0;
  const avgUpg = upgNonLandCount ? +(upgNonLandCmc / upgNonLandCount).toFixed(2) : 0;
  const calcPower = (avgCmc: number, tutors: number, gc: number) => +Math.min(10, Math.max(1, 7.5 - avgCmc * 0.7 + tutors * 0.35 + gc * 0.45)).toFixed(2);
  const calcBracket = (gc: number, tutors: number) => (gc >= 4 || tutors >= 4 ? 'Bracket 4 (Optimized)' : gc >= 1 || tutors >= 1 ? 'Bracket 3 (Upgraded)' : 'Bracket 2 (Core / Precon)');

  const activeColors = (['W', 'U', 'B', 'R', 'G'] as const).filter((c) => cmdColors.size === 0 || cmdColors.has(c) || pips[c] > 0 || curPips[c] > 0);
  const colorNames: Record<'W' | 'U' | 'B' | 'R' | 'G', string> = { W: 'White', U: 'Blue', B: 'Black', R: 'Red', G: 'Green' };

  const rawRecs: Array<{ name: string; role: string; colors: string[]; reason: string }> = [
    { name: 'Arcane Signet', role: 'Ramp', colors: [], reason: '2-mana untapped rock fixing every Commander color' },
    { name: 'Swords to Plowshares', role: 'Removal', colors: ['W'], reason: '1-mana instant exile removal for any threat' },
    { name: "Teferi's Protection", role: 'Protection', colors: ['W'], reason: 'Phases out your board & life total against wipes' },
    { name: 'Rhystic Study', role: 'Card Draw', colors: ['U'], reason: 'Premier repeatable draw engine in blue' },
    { name: 'Cyclonic Rift', role: 'Removal', colors: ['U'], reason: 'Asymmetric instant board bounce' },
    { name: 'Demonic Tutor', role: 'Tutor', colors: ['B'], reason: '2-mana unconditional tutor for win conditions' },
    { name: 'Toxic Deluge', role: 'Removal', colors: ['B'], reason: '3-mana scalable board wipe bypassing indestructible' },
    { name: "Jeska's Will", role: 'Ramp', colors: ['R'], reason: 'Explosive red mana ritual plus exile impulse draw 3' },
    { name: 'Deflecting Swat', role: 'Protection', colors: ['R'], reason: 'Free spell redirection while Commander is in play' },
    { name: 'Heroic Intervention', role: 'Protection', colors: ['G'], reason: '2-mana instant hexproof & indestructible for your board' },
    { name: 'Three Visits', role: 'Ramp', colors: ['G'], reason: '2-mana untapped Forest ramp fixing duals' },
    { name: 'Roaming Throne', role: 'Copy', colors: [], reason: 'Doubles every triggered ability of your Commander' },
  ];

    const existingNames = new Set(deckCards.map((c) => c.name.toLowerCase()));
  const usedCutIds = new Set<number>();
  const cutPool = deckCards
    .filter((c) => c.id != null && c.role !== 'Commander' && !c.plannedUpgrade?.targetName && !BASIC_LANDS.has(c.name.toLowerCase()))
    .map((c) => {
      const m = cache.get((c.name.split('//').at(0) || c.name).trim().toLowerCase());
      return { card: c, cmc: m?.cmc ?? 0, isGameChanger: Boolean(m?.isGameChanger) };
    })
    .filter((x) => !x.isGameChanger)
    .sort((a, b) => b.cmc - a.cmc);

  const advisorSuggestions: AdvisorSuggestion[] = rawRecs
    .filter((r) => !existingNames.has(r.name.toLowerCase()) && (cmdColors.size === 0 || r.colors.every((c) => cmdColors.has(c))))
    .slice(0, 6)
    .map((r) => {
      const inSpares = allInventory.some((i) => i.assignedDeck === null && i.name.toLowerCase() === r.name.toLowerCase());
      const inOther = allInventory.some((i) => i.assignedDeck && i.name.toLowerCase() === r.name.toLowerCase());
      const sameRole = cutPool.find((x) => !usedCutIds.has(x.card.id!) && x.card.role.toLowerCase().includes(r.role.toLowerCase()));
      const fallback = cutPool.find((x) => !usedCutIds.has(x.card.id!) && !x.card.role.toLowerCase().includes('land'));
      const target = sameRole || fallback;
      if (target?.card.id != null) usedCutIds.add(target.card.id);
      return {
        name: r.name,
        role: r.role,
        ownedStatus: inSpares ? 'Owned in Spares' : inOther ? 'In Another Deck' : 'Not Owned',
        reason: r.reason,
        cutCardId: target?.card.id,
        cutCardName: target?.card.name,
        cutCardSlot: target?.card.slot,
      };
    });

  return {
    totalCards,
    currentValueGbp: +curVal.toFixed(2),
    upgradedValueGbp: +upgVal.toFixed(2),
    shoppingListCostGbp: +buyCost.toFixed(2),
    avgCmcNoLandsCurrent: avgCur,
    avgCmcNoLandsUpgraded: avgUpg,
    powerLevelCurrent: calcPower(avgCur, curTutors, curGC),
    powerLevelUpgraded: calcPower(avgUpg, upgTutors, upgGC),
    bracketCurrent: calcBracket(curGC, curTutors),
    bracketUpgraded: calcBracket(upgGC, upgTutors),
    prob3LandsOpening7: hypergeomRange(deckN, upgLands, 7, 3, 7),
    prob1RampOpening7: hypergeomRange(deckN, upgRamp, 7, 1, 7),
    prob1RampCurrent: hypergeomRange(deckN, curRamp, 7, 1, 7),
    probIdealOpening7: hypergeomRange(deckN, upgLands, 7, 2, 4),
    probIdealCurrent: hypergeomRange(deckN, curLands, 7, 2, 4),
    probScrewOpening7: hypergeomRange(deckN, upgLands, 7, 0, 1),
    probScrewCurrent: hypergeomRange(deckN, curLands, 7, 0, 1),
    probFloodOpening7: hypergeomRange(deckN, upgLands, 7, 5, 7),
    probFloodCurrent: hypergeomRange(deckN, curLands, 7, 5, 7),
    compliance: {
      deckSize: { ok: totalCards === 100, label: totalCards === 100 ? 'PASS (100 Cards)' : `${totalCards} / 100 Cards` },
      commander: { ok: Boolean(commanderCard), label: commanderCard ? 'PASS (1 Commander)' : 'Missing Commander' },
      singleton: { ok: duplicates.length === 0, label: duplicates.length === 0 ? 'PASS (Singleton)' : `Duplicate: ${duplicates}` },
      colorIdentity: { ok: offColorCards.length === 0, label: offColorCards.length === 0 ? 'PASS (Color Legal)' : `Off-Color: ${offColorCards}` },
    },
    manaBalance: activeColors.map((code) => ({ code, name: colorNames[code], curPips: curPips[code], pips: pips[code], curProducers: curProducers[code], producers: producers[code] })),
    roleDiagnostics: [
      { label: 'Lands', target: '36–38', current: curLands, actual: upgLands, status: upgLands < 36 ? 'Low' : upgLands > 39 ? 'High' : 'On Target' },
      { label: 'Ramp', target: '10–12', current: curRamp, actual: upgRamp, status: upgRamp < 10 ? 'Low' : upgRamp > 15 ? 'High' : 'On Target' },
      { label: 'Card Draw', target: '10–12', current: curDraw, actual: upgDraw, status: upgDraw < 10 ? 'Low' : 'On Target' },
      { label: 'Removal & Protection', target: '10–12', current: curInt, actual: upgInt, status: upgInt < 10 ? 'Low' : 'On Target' },
    ],
    advisorSuggestions,
    manaCurve: curve,
    top5Cards: cardValues.sort((a, b) => b.valueGbp - a.valueGbp).slice(0, 5),
    shoppingList
  };
}
