import React, { useState } from 'react';
import { Swords, Plus, Minus, Crown, Users, Bot, Shuffle } from 'lucide-react';
import type { DeckRecord, InventoryCard, ScryfallCacheEntry } from '../db/ledgerDb';
import { OFFICIAL_PRECONS, fetchPreconCards, type PreconOption } from '../sim/preconDecks';
import { OpeningHandOverlay } from './OpeningHandOverlay';
import { type TurnPhase, type TableCard, type StackItem, canPlayCard, getAnthemBonus, detectEtbEffects, pickFairestAttackTarget, canCreatureAttack, canCreatureTapAbility, canBlockAttacker, getKeywords, resolveCombatMath, hasAnyLegalPlay } from '../sim/mtgRulesEngine';


interface BattlementsProps {
  decks: DeckRecord[]; allInventory: InventoryCard[]; cacheMap: Map<string, ScryfallCacheEntry>; isPatron: boolean; onOpenAccount: () => void;
}

const MTG_CARD_BACK = ['https:/', 'cards.scryfall.io/normal/back/0/0/0aeebaf5-8c7d-4636-9e82-8c27447861f7.jpg'].join('/');

type ExtCard = TableCard & { isFoil?: boolean };
const PlaymatCard: React.FC<{
  card: ExtCard; anthem: { power: number; toughness: number }; isAttacker?: boolean; isBlocker?: boolean; combatAnim?: 'lunge' | 'recoil'; compact?: boolean;
  onTap?: () => void; onCounter?: (delta: number) => void; onMove?: (dest: 'graveyard' | 'exile') => void; onHover?: (c: TableCard | null) => void;
}> = ({ card, anthem, isAttacker, isBlocker, combatAnim, compact, onTap, onCounter, onMove, onHover }) => {
  const isCreature = card.typeLine.toLowerCase().includes('creature');
  const effP = card.power + card.counters + (isCreature ? anthem.power : 0);
  const effT = card.toughness + card.counters + (isCreature ? anthem.toughness : 0);
  const sick = isCreature && card.summoningSick && !getKeywords(card).haste;
  return (
    <div onClick={onTap} onMouseEnter={() => onHover?.(card)} onMouseLeave={() => onHover?.(null)}
      className={`relative group ${compact ? 'w-24 h-16' : 'w-32 h-20'} rounded-lg overflow-hidden brass-riveted-frame transition-all duration-200 cursor-pointer select-none bg-stone-950 ${card.tapped ? 'rotate-12 opacity-80 translate-y-0.5' : ''} ${isAttacker ? 'ring-2 ring-red-500 border-red-400 -translate-y-1.5' : isBlocker ? 'ring-2 ring-emerald-400 border-emerald-300' : sick ? 'border-sky-400/70' : ''} ${combatAnim === 'lunge' ? 'animate-combat-lunge' : combatAnim === 'recoil' ? 'animate-combat-recoil' : ''}`}>
      <img src={card.imageNormal} alt={card.name} className="w-full h-full object-cover object-[50%_24%] scale-125" />
      <div className="absolute inset-0 bg-gradient-to-t from-stone-950/90 via-transparent to-stone-950/35" />
      {card.isFoil && <div className="absolute inset-0 foil-auto-sweep pointer-events-none" />}
      <div className="absolute bottom-0.5 left-1 right-8 text-[9px] font-bold text-amber-100 truncate drop-shadow">{card.name}</div>
      {sick && <span className="absolute top-0.5 right-0.5 px-1 text-[8px] font-bold rounded bg-sky-950/90 text-sky-300 border border-sky-400/50">ZZZ</span>}
      {card.counters !== 0 && <span className="absolute top-0.5 left-0.5 px-1 text-[9px] font-bold rounded bg-amber-950/95 text-amber-300 border border-amber-500/60">{card.counters > 0 ? `+${card.counters}/+${card.counters}` : `${card.counters}/${card.counters}`}</span>}
      {isCreature && <span className="absolute bottom-0.5 right-0.5 px-1.5 py-0.2 text-[10px] font-black rounded brass-plaque-badge text-amber-200">{effP}|{effT}</span>}
      {onCounter && onMove && (<div onClick={(e) => e.stopPropagation()} className="hidden group-hover:flex absolute top-0 left-0 right-0 justify-center gap-1 bg-stone-950/95 border-b border-amber-500/40 py-0.5 z-20"><button onClick={() => onCounter(1)} className="text-[9px] text-emerald-400 font-bold">+1</button><button onClick={() => onCounter(-1)} className="text-[9px] text-amber-400 font-bold">-1</button><button onClick={() => onMove('graveyard')} className="text-[9px] text-stone-300">GY</button><button onClick={() => onMove('exile')} className="text-[9px] text-purple-300">EX</button></div>)}
    </div>
  );
};
interface SeatState {
  id: string;
  name: string;
  isHuman: boolean;
  precon?: PreconOption;
  life: number;
  commanderTax: number;
  landPlayed: boolean;
  library: TableCard[];
  hand: TableCard[];
  battlefield: TableCard[];
  graveyard: TableCard[];
  exile: TableCard[];
  commandZone: TableCard[];
}

export const BattlementsArenaView: React.FC<BattlementsProps> = ({ decks, allInventory, cacheMap }) => {
  const [started, setStarted] = useState(false);
  const [loadingMatch, setLoadingMatch] = useState(false);
  const [simMode, setSimMode] = useState<'ai' | 'pvp'>('ai');
  const [selectedDeckName, setSelectedDeckName] = useState(decks[0]?.name || '');
  const [aiOpponents, setAiOpponents] = useState<string[]>([OFFICIAL_PRECONS[0].id, OFFICIAL_PRECONS[1].id, OFFICIAL_PRECONS[2].id]);
  const [seats, setSeats] = useState<SeatState[]>([]);
  const [activeSeatIdx, setActiveSeatIdx] = useState(0);
  const [prioritySeatIdx, setPrioritySeatIdx] = useState(0);
  const [phase, setPhase] = useState<TurnPhase>('Main 1');
  const [turnNumber, setTurnNumber] = useState(1);
  const [stack, setStack] = useState<StackItem[]>([]);
  const [attackers, setAttackers] = useState<string[]>([]);
  const [scryCards, setScryCards] = useState<TableCard[]>([]);
   const [zoneViewer, setZoneViewer] = useState<{ title: string; cards: TableCard[] } | null>(null);
    const [, setStatusBanner] = useState('Ready to shuffle up.');
  const [gameLog, setGameLog] = useState<Array<{ id: string; text: string; img?: string; isPhase?: boolean }>>([]);
  const [openingOverlay, setOpeningOverlay] = useState(false);
  const [podSize, setPodSize] = useState<3 | 4>(4);
  const [mulliganCount, setMulliganCount] = useState(0);
  const [mulliganBottomsLeft, setMulliganBottomsLeft] = useState(0);
  const [canMulligan, setCanMulligan] = useState(true);
  const [hoverCard, setHoverCard] = useState<TableCard | null>(null);
  const [draggedCard, setDraggedCard] = useState<TableCard | null>(null);
  const [autoPassEnabled, setAutoPassEnabled] = useState(false);
   const [menuOpen, setMenuOpen] = useState<'actions' | 'more' | null>(null);
  const [blockers, setBlockers] = useState<Record<string, string[]>>({});
  const [selectedAtkUid, setSelectedAtkUid] = useState<string | null>(null);
  const [combatAnims, setCombatAnims] = useState<Record<string, 'lunge' | 'recoil'>>({});
  const [dmgPopups, setDmgPopups] = useState<Record<string, number>>({});
  const [cmdDamage, setCmdDamage] = useState<Record<string, number>>({});
  const addLog = (text: string, img?: string, isPhase = false) => setGameLog((p) => [{ id: `${Date.now()}-${Math.random()}`, text, img, isPhase }, ...p.slice(0, 39)]);
  const shuffle = (arr: ExtCard[]) => {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  };

  const startMatch = async () => {
    setLoadingMatch(true);
    const activeDeck = decks.find((d) => d.name === selectedDeckName) || decks[0];
    const myCards: ExtCard[] = [];
    if (activeDeck) {
      allInventory.filter((c) => c.assignedDeck === activeDeck.name).forEach((row) => {
        const key = (row.name.split('//').at(0) || row.name).trim().toLowerCase();
        const meta = cacheMap.get(key);
        for (let i = 0; i < Math.max(1, row.qty || 1); i++) {
          myCards.push({
            uid: `me-${row.id}-${i}`, name: meta?.displayName || row.name, manaCost: meta?.manaCost || '', cmc: meta?.cmc ?? 2,
            typeLine: meta?.typeLine || 'Spell', oracleText: meta?.oracleText || '', imageNormal: row.customImageUrl || meta?.imageNormal || '',
            power: 2, toughness: 2, counters: 0, tapped: false, summoningSick: true, isCommander: row.role === 'Commander', ownerId: 'p1', isFoil: Boolean((row as any).isFoil || (row as any).foil),
          });
        }
      });
    }
 if (myCards.length === 0) {
   const fb = await fetchPreconCards(OFFICIAL_PRECONS[3]);
   fb.forEach((c: any, i: number) => myCards.push({ uid: `me-fb-${i}-${c.id}`, name: c.name, manaCost: c.mana_cost || '', cmc: c.cmc ?? 2, typeLine: c.type_line || 'Spell', oracleText: c.oracle_text || '', imageNormal: c.image_uris?.normal || '', power: Number(c.power) || 2, toughness: Number(c.toughness) || 2, counters: 0, tapped: false, summoningSick: true, isCommander: i === 0, ownerId: 'p1', isFoil: i % 5 === 0 }));
 }
 const myCmd = myCards.filter((c) => c.isCommander);
 const myLib = shuffle(myCards.filter((c) => !c.isCommander));
    const newSeats: SeatState[] = [{
      id: 'p1', name: activeDeck?.name || 'You', isHuman: true, life: 40, commanderTax: 0, landPlayed: false,
      library: myLib.slice(7), hand: myLib.slice(0, 7), battlefield: [], graveyard: [], exile: [], commandZone: myCmd,
    }];
       for (let idx = 0; idx < podSize - 1; idx++) {
      const precon = OFFICIAL_PRECONS.find((p) => p.id === aiOpponents[idx]) || OFFICIAL_PRECONS[idx];
      const raw = await fetchPreconCards(precon);
      const cards: TableCard[] = raw.map((c: any, i: number) => ({
        uid: `ai-${idx}-${i}-${c.id}`, name: c.name, manaCost: c.mana_cost || '', cmc: c.cmc ?? 2, typeLine: c.type_line || 'Spell',
        oracleText: c.oracle_text || '', imageNormal: c.image_uris?.normal || c.card_faces?.at(0)?.image_uris?.normal || '',
        power: Number(c.power) || 2, toughness: Number(c.toughness) || 2, counters: 0, tapped: false, summoningSick: true,
        isCommander: c.name.toLowerCase().includes(precon.commander.split(',').at(0)!.toLowerCase()), ownerId: `ai-${idx}`,
      }));
      const cmd = cards.filter((c) => c.isCommander).slice(0, 1);
      const lib = shuffle(cards.filter((c) => !cmd.includes(c)));
      newSeats.push({
        id: `ai-${idx}`, name: `${precon.commander.split(',')[0]} (${simMode === 'ai' ? 'AI' : `Seat ${idx + 2}`})`,
        isHuman: simMode === 'pvp', precon, life: 40, commanderTax: 0, landPlayed: false,
        library: lib.slice(7), hand: lib.slice(0, 7), battlefield: [], graveyard: [], exile: [], commandZone: cmd,
      });
    }
    const firstIdx = Math.floor(Math.random() * newSeats.length);
    setSeats(newSeats); setActiveSeatIdx(firstIdx); setPrioritySeatIdx(firstIdx); setPhase('Main 1'); setTurnNumber(1);
    setStack([]); setAttackers([]); setMulliganCount(0); setMulliganBottomsLeft(0); setCanMulligan(true);
    setGameLog([{ id: 'init', text: `${newSeats[firstIdx].name} won the roll and goes first!`, isPhase: true }]);
    setLoadingMatch(false); setStarted(true); setOpeningOverlay(true);
    setStatusBanner(`Turn 1 — ${newSeats[firstIdx].name}'s Main 1`);
  };
  const mySeat = seats[0];
  const openMana = (seat?: SeatState) => (seat?.battlefield || []).filter((c) => !c.tapped && (c.typeLine.toLowerCase().includes('land') || c.oracleText.toLowerCase().includes('add {'))).length;

  const updateSeat = (seatId: string, fn: (s: SeatState) => SeatState) => setSeats((prev) => prev.map((s) => (s.id === seatId ? fn(s) : s)));

  const drawCards = (seatId: string, count = 1) => updateSeat(seatId, (s) => ({
    ...s, hand: [...s.hand, ...s.library.slice(0, count)], library: s.library.slice(count),
  }));

  const millCards = (seatId: string, count = 1) => updateSeat(seatId, (s) => ({
    ...s, graveyard: [...s.graveyard, ...s.library.slice(0, count)], library: s.library.slice(count),
  }));

  const takeLondonMulligan = () => {
    if (!mySeat || !canMulligan || mulliganBottomsLeft > 0) return;
       const bottomsNeeded = mulliganCount; // 1st mulligan in Commander is FREE (0 bottoms)!
    const nextCount = mulliganCount + 1;
    const combined = shuffle([...mySeat.library, ...mySeat.hand]);
    updateSeat('p1', (s) => ({ ...s, hand: combined.slice(0, 7), library: combined.slice(7) }));
    setMulliganCount(nextCount);
    setMulliganBottomsLeft(bottomsNeeded);
    setStatusBanner(bottomsNeeded === 0 ? 'Free Commander Mulligan taken — 7 fresh cards!' : `Mulligan #${nextCount}: Put ${bottomsNeeded} card(s) on the bottom.`);
  };

  const bottomCardFromHand = (card: TableCard) => {
    if (mulliganBottomsLeft <= 0) return;
    updateSeat('p1', (s) => ({ ...s, hand: s.hand.filter((c) => c.uid !== card.uid), library: [...s.library, card] }));
    const left = mulliganBottomsLeft - 1;
    setMulliganBottomsLeft(left);
    setStatusBanner(left > 0 ? `Put ${left} more card(s) on the bottom of your library.` : 'Mulligan complete — Main 1: Your Priority.');
  };

   const createToken = (seatId: string, name = 'Soldier Token', pt: number[] = [1, 1]) => updateSeat(seatId, (s) => ({
    ...s, battlefield: [...s.battlefield, {
      uid: `tok-${Date.now()}-${Math.random()}`, name, manaCost: '', cmc: 0, typeLine: 'Token Creature', oracleText: '',
      imageNormal: 'https://scryfall.io',
      power: pt[0], toughness: pt[1], counters: 0, tapped: false, summoningSick: true, isCommander: false, isToken: true, ownerId: seatId,
    }],
  }));

  const playCardFromHand = (seatId: string, card: TableCard, fromCommand = false) => {
    const seat = seats.find((s) => s.id === seatId);
    if (!seat) return;
    const isMyTurn = seats[activeSeatIdx]?.id === seatId;
    const hasPriority = seats[prioritySeatIdx]?.id === seatId;
    const tax = fromCommand ? seat.commanderTax : 0;
       if (seatId === 'p1' && mulliganBottomsLeft > 0) { setStatusBanner(`Finish tucking ${mulliganBottomsLeft} mulligan card(s) first.`); return; }
    const check = canPlayCard({ ...card, cmc: card.cmc + tax }, { isMyTurn, hasPriority, phase, stackEmpty: stack.length === 0, landPlayed: seat.landPlayed, availableMana: openMana(seat) });
    if (!check.ok) { setStatusBanner(`Illegal Move: ${check.reason}`); return; }
    if (seatId === 'p1') setCanMulligan(false);
    let toTap = card.cmc + tax;
    updateSeat(seatId, (s) => ({
      ...s,
      landPlayed: card.typeLine.toLowerCase().includes('land') ? true : s.landPlayed,
      commanderTax: fromCommand ? s.commanderTax + 2 : s.commanderTax,
      hand: fromCommand ? s.hand : s.hand.filter((c) => c.uid !== card.uid),
      commandZone: fromCommand ? s.commandZone.filter((c) => c.uid !== card.uid) : s.commandZone,
          battlefield: s.battlefield.map((b) => {
        if (toTap > 0 && !b.tapped && b.typeLine.toLowerCase().includes('land')) { toTap--; return { ...b, tapped: true }; }
        return b;
      }),
    }));
    if (card.typeLine.toLowerCase().includes('land')) {
      updateSeat(seatId, (s) => ({ ...s, battlefield: [...s.battlefield, { ...card, tapped: false }] }));
      addLog(`${seat.name} played ${card.name}`, card.imageNormal);
      return;
    }
    setStack((prev) => [{ id: `stk-${Date.now()}`, card, controllerId: seatId, controllerName: seat.name }, ...prev]);
    setPrioritySeatIdx((prioritySeatIdx + 1) % seats.length);
    setStatusBanner(`${seat.name} cast ${card.name} — Priority passed!`);
    addLog(`${seat.name} cast ${card.name}`, card.imageNormal);
  };
  const resolveTopOfStack = () => {
    const top = stack[0];
    if (!top) return;
    setStack((prev) => prev.slice(1));
    const t = top.card.typeLine.toLowerCase();
    const isPermanent = !t.includes('instant') && !t.includes('sorcery');
    updateSeat(top.controllerId, (s) => ({
      ...s,
      battlefield: isPermanent ? [...s.battlefield, { ...top.card, tapped: false, summoningSick: true }] : s.battlefield,
      graveyard: !isPermanent ? [...s.graveyard, top.card] : s.graveyard,
    }));
    const etb = detectEtbEffects(top.card);
    if (etb.draw > 0) drawCards(top.controllerId, etb.draw);
    if (etb.gainLife > 0 && simMode === 'ai') updateSeat(top.controllerId, (s) => ({ ...s, life: s.life + etb.gainLife }));
    if (etb.tokenName && etb.tokenPT) createToken(top.controllerId, etb.tokenName, etb.tokenPT);
    setPrioritySeatIdx(activeSeatIdx);
    setStatusBanner(`${top.card.name} resolved!`);
  };

  const passPriorityOrAdvance = () => {
    if (stack.length > 0) {
      const nextPrio = (prioritySeatIdx + 1) % seats.length;
      if (nextPrio === activeSeatIdx) { resolveTopOfStack(); return; }
      setPrioritySeatIdx(nextPrio);
      const nextSeat = seats[nextPrio];
      if (simMode === 'ai' && !nextSeat.isHuman) {
        const instant = nextSeat.hand.find((c) => canPlayCard(c, { isMyTurn: false, hasPriority: true, phase, stackEmpty: false, landPlayed: true, availableMana: openMana(nextSeat) }).ok);
        if (instant) { playCardFromHand(nextSeat.id, instant); return; }
        setTimeout(() => resolveTopOfStack(), 350);
      }
      return;
    }
    const order: TurnPhase[] = ['Untap', 'Upkeep', 'Draw', 'Main 1', 'Combat', 'Main 2', 'End'];
    const idx = order.indexOf(phase);
     if (phase === 'Combat' && attackers.length > 0) {
      const atkSeat = seats[activeSeatIdx];
      const target = atkSeat.isHuman ? pickFairestAttackTarget(atkSeat.id, seats) : mySeat;
      const atkCards = atkSeat.battlefield.filter((c) => attackers.includes(c.uid));
      const blkMap: Record<string, TableCard[]> = {};
      Object.entries(blockers).forEach(([aUid, bUids]) => { blkMap[aUid] = (target?.battlefield || []).filter((c) => bUids.includes(c.uid)); });
      const res = resolveCombatMath(atkCards, blkMap, getAnthemBonus(atkSeat.battlefield), getAnthemBonus(target?.battlefield || []));
      const anims: Record<string, 'lunge' | 'recoil'> = {};
      atkCards.forEach((a) => { anims[a.uid] = 'lunge'; if ((blkMap[a.uid] || []).length > 0) anims[a.uid] = 'recoil'; });
      setCombatAnims(anims); setTimeout(() => setCombatAnims({}), 550);
      const cmdDmgDealt = atkCards.filter((a) => a.isCommander && !(blkMap[a.uid]?.length)).reduce((s, a) => s + Math.max(0, a.power + a.counters), 0);
      if (target && cmdDmgDealt > 0) setCmdDamage((p) => ({ ...p, [`${atkSeat.id}->${target.id}`]: (p[`${atkSeat.id}->${target.id}`] || 0) + cmdDmgDealt }));
      updateSeat(atkSeat.id, (s) => ({ ...s, life: s.life + res.attackerLifelink, graveyard: [...s.graveyard, ...s.battlefield.filter((b) => res.deadUids.includes(b.uid))], battlefield: s.battlefield.filter((b) => !res.deadUids.includes(b.uid)).map((b) => (attackers.includes(b.uid) && !getKeywords(b).vigilance ? { ...b, tapped: true } : b)) }));
      if (target) {
        if (res.playerDamage > 0) { setDmgPopups((p) => ({ ...p, [target.id]: res.playerDamage })); setTimeout(() => setDmgPopups((p) => { const n = { ...p }; delete n[target.id]; return n; }), 1150); }
        updateSeat(target.id, (s) => ({ ...s, life: s.life - res.playerDamage, graveyard: [...s.graveyard, ...s.battlefield.filter((b) => res.deadUids.includes(b.uid))], battlefield: s.battlefield.filter((b) => !res.deadUids.includes(b.uid)) }));
      }
      addLog(`Combat: ${res.playerDamage} dmg${target ? ` to ${target.name}` : ''}${res.deadUids.length ? ` (${res.deadUids.length} slain)` : ''}`);
      setAttackers([]); setBlockers({}); setSelectedAtkUid(null);
    }
    if (idx < order.length - 1) {
      const nextPhase = order[idx + 1];
      setPhase(nextPhase);
      setStatusBanner(`${seats[activeSeatIdx]?.name} — ${nextPhase}`);
    } else {
      const nextActive = (activeSeatIdx + 1) % seats.length;
      if (nextActive === 0) setTurnNumber((t) => t + 1);
      setActiveSeatIdx(nextActive); setPrioritySeatIdx(nextActive); setPhase('Main 1');
      updateSeat(seats[nextActive].id, (s) => ({ ...s, landPlayed: false, battlefield: s.battlefield.map((b) => ({ ...b, tapped: false, summoningSick: false })) }));
      drawCards(seats[nextActive].id, 1);
      setStatusBanner(`Turn ${nextActive === 0 ? turnNumber + 1 : turnNumber} — ${seats[nextActive].name}'s Main 1`);
    }
  };
  React.useEffect(() => {
    if (!started || openingOverlay || simMode !== 'ai') return;
    const active = seats[activeSeatIdx];
    if (!active || active.isHuman) return;
    if (phase === 'Combat' && attackers.length > 0 && seats[prioritySeatIdx]?.id === 'p1') return;
    const timer = setTimeout(() => {
      if (stack.length > 0) { resolveTopOfStack(); return; }
      const land = active.hand.find((c) => c.typeLine.toLowerCase().includes('land'));
      if (!active.landPlayed && land) { playCardFromHand(active.id, land); return; }
      const spell = active.hand.find((c) => canPlayCard(c, { isMyTurn: true, hasPriority: true, phase, stackEmpty: true, landPlayed: active.landPlayed, availableMana: openMana(active) }).ok);
      if (spell) { playCardFromHand(active.id, spell); return; }
      if (phase === 'Combat' && attackers.length === 0) {
        const ready = active.battlefield.filter((c) => canCreatureAttack(c).ok).map((c) => c.uid);
        if (ready.length > 0) { setAttackers(ready); setSelectedAtkUid(ready[0]); setPrioritySeatIdx(0); addLog(`${active.name} attacks with ${ready.length} creature(s) — Assign blockers!`); return; }
      }
      passPriorityOrAdvance();
    }, 650);
    return () => clearTimeout(timer);
  }, [started, openingOverlay, simMode, activeSeatIdx, prioritySeatIdx, phase, stack.length, attackers.length, seats]);

  React.useEffect(() => {
    if (!started || simMode !== 'ai' || !autoPassEnabled || mulliganBottomsLeft > 0 || scryCards.length > 0) return;
    if (seats[prioritySeatIdx]?.id !== 'p1' || !mySeat) return;
    if (canMulligan && turnNumber === 1 && phase === 'Main 1') return;
    const hasMove = hasAnyLegalPlay({
      hand: mySeat.hand, commandZone: mySeat.commandZone, battlefield: mySeat.battlefield, commanderTax: mySeat.commanderTax,
      isMyTurn: seats[activeSeatIdx]?.id === 'p1', hasPriority: true, phase, stackEmpty: stack.length === 0,
      landPlayed: mySeat.landPlayed, availableMana: openMana(mySeat),
    });
    if (!hasMove) {
      const t = setTimeout(() => passPriorityOrAdvance(), 550);
      return () => clearTimeout(t);
    }
  }, [started, simMode, autoPassEnabled, mulliganBottomsLeft, scryCards.length, prioritySeatIdx, activeSeatIdx, phase, stack.length, seats, canMulligan, turnNumber]);

  if (!started) {
    return (
      <div className="max-w-4xl mx-auto p-6 rounded-2xl bg-stone-900/90 border border-amber-500/30 space-y-5">
        <div className="flex items-center justify-between"><h2 className="text-2xl font-serif font-bold text-amber-300 flex items-center gap-2"><Swords className="w-6 h-6" /> The Battlements — Tabletop Simulator</h2></div>
              <div className="grid md:grid-cols-3 gap-4">
          <div><label className="text-xs uppercase text-amber-300/80">Your Deck</label><select value={selectedDeckName} onChange={(e) => setSelectedDeckName(e.target.value)} className="w-full mt-1 p-2.5 rounded-lg bg-stone-950 border border-amber-700/40 text-stone-100">{decks.map((d) => <option key={d.name} value={d.name}>{d.name}</option>)}</select></div>
          <div><label className="text-xs uppercase text-amber-300/80">Battle Mode</label><div className="grid grid-cols-2 gap-2 mt-1"><button onClick={() => setSimMode('ai')} className={`p-2.5 rounded-lg border text-xs font-bold flex items-center justify-center gap-1.5 ${simMode === 'ai' ? 'bg-amber-500/20 border-amber-400 text-amber-200' : 'bg-stone-950 border-stone-800 text-stone-400'}`}><Bot className="w-4 h-4" /> Training (AI)</button><button onClick={() => setSimMode('pvp')} className={`p-2.5 rounded-lg border text-xs font-bold flex items-center justify-center gap-1.5 ${simMode === 'pvp' ? 'bg-blue-900/40 border-amber-400 text-amber-200' : 'bg-stone-950 border-stone-800 text-stone-400'}`}><Users className="w-4 h-4" /> War-Table (PVP)</button></div></div>
          <div><label className="text-xs uppercase text-amber-300/80">Pod Size</label><div className="grid grid-cols-2 gap-2 mt-1"><button onClick={() => setPodSize(3)} className={`p-2.5 rounded-lg border text-xs font-bold ${podSize === 3 ? 'bg-amber-500/20 border-amber-400 text-amber-200' : 'bg-stone-950 border-stone-800 text-stone-400'}`}>3-Player Pod</button><button onClick={() => setPodSize(4)} className={`p-2.5 rounded-lg border text-xs font-bold ${podSize === 4 ? 'bg-amber-500/20 border-amber-400 text-amber-200' : 'bg-stone-950 border-stone-800 text-stone-400'}`}>4-Player Pod</button></div></div>
        </div>
        <div className={`grid md:grid-cols-${podSize - 1} gap-3`}>{aiOpponents.slice(0, podSize - 1).map((id, i) => (<div key={i}><label className="text-xs text-amber-200/70">Seat {i + 2} Precon</label><select value={id} onChange={(e) => setAiOpponents((p) => p.map((v, idx) => (idx === i ? e.target.value : v)))} className="w-full mt-1 p-2 rounded-lg bg-stone-950 border border-amber-700/40 text-xs text-stone-200">{OFFICIAL_PRECONS.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>))}</div>
        <button onClick={startMatch} disabled={loadingMatch} className="w-full py-3 rounded-xl bg-gradient-to-r from-amber-500 to-yellow-600 text-stone-950 font-bold text-sm hover:brightness-110">{loadingMatch ? 'Shuffling & Fetching Scryfall Precons...' : 'Enter The Battlements'}</button>
      </div>
    );
  }
    const myAnthem = getAnthemBonus(mySeat?.battlefield || []);
  const isMyTurn = seats[activeSeatIdx]?.id === 'p1';
  const passSubLabel = stack.length > 0 ? 'RESOLVE STACK' : !isMyTurn ? 'PRIORITY' : phase === 'Main 1' ? 'TO COMBAT' : phase === 'Combat' ? 'TO MAIN 2' : phase === 'Main 2' ? 'END TURN' : `TO ${phase.toUpperCase()}`;
  const legalActions = mySeat ? [
    ...mySeat.hand.filter((c) => canPlayCard(c, { isMyTurn, hasPriority: seats[prioritySeatIdx]?.id === 'p1', phase, stackEmpty: stack.length === 0, landPlayed: mySeat.landPlayed, availableMana: openMana(mySeat) }).ok).map((c) => ({ label: `${c.typeLine.includes('Land') ? 'Play' : 'Cast'} ${c.name}`, run: () => playCardFromHand('p1', c) })),
    ...mySeat.commandZone.filter((c) => canPlayCard({ ...c, cmc: c.cmc + mySeat.commanderTax }, { isMyTurn, hasPriority: seats[prioritySeatIdx]?.id === 'p1', phase, stackEmpty: stack.length === 0, landPlayed: mySeat.landPlayed, availableMana: openMana(mySeat) }).ok).map((c) => ({ label: `Cast Commander ${c.name}`, run: () => playCardFromHand('p1', c, true) })),
  ] : [];

  const renderStackedLands = (lands: TableCard[], isMine: boolean) => {
    const groups = lands.reduce<Record<string, TableCard[]>>((acc, l) => { (acc[l.name] ||= []).push(l); return acc; }, {});
    return Object.entries(groups).map(([name, stackCards]) => (
      <div key={name} className="flex items-center -space-x-12 pr-2" title={`${stackCards.length}x ${name}`}>
        {stackCards.map((c) => (
          <PlaymatCard key={c.uid} card={c} anthem={myAnthem} compact onHover={setHoverCard}
            onTap={isMine ? () => updateSeat('p1', (s) => ({ ...s, battlefield: s.battlefield.map((b) => (b.uid === c.uid ? { ...b, tapped: !b.tapped } : b)) })) : undefined}
            onMove={isMine ? (dest) => updateSeat('p1', (s) => ({ ...s, battlefield: s.battlefield.filter((b) => b.uid !== c.uid), [dest]: [...s[dest], c] })) : undefined} />
        ))}
      </div>
    ));
  };

   const renderOpponentSeat = (opp: SeatState) => {
    const active = seats[activeSeatIdx]?.id === opp.id;
    const cmdArt = opp.commandZone[0]?.imageNormal || opp.battlefield.find((c) => c.isCommander)?.imageNormal;
    const myCmdDealt = cmdDamage[`p1->${opp.id}`] || 0;
    return (
      <div key={opp.id} className={`relative overflow-hidden p-2.5 rounded-xl leather-panel brass-riveted-frame transition-all ${active ? 'ring-2 ring-amber-400 shadow-xl shadow-amber-500/20' : ''} flex flex-col justify-between min-h-[13.5rem]`}>
        {cmdArt && <img src={cmdArt} alt="" className="absolute inset-0 w-full h-full object-cover object-top opacity-15 pointer-events-none" />}
        <div className="relative flex items-center justify-between text-xs gap-2 border-b border-amber-700/40 pb-1.5">
          <div className="flex items-center gap-1.5 truncate">
            {active && <span className="px-1.5 py-0.5 rounded pin-brass font-black text-[9px] uppercase">Active</span>}
            <span className="font-serif font-bold text-amber-200 truncate">{opp.name}</span>
          </div>
          <div className="flex items-center gap-1.5 text-[10px] font-bold">
            <span className="px-1.5 py-0.5 rounded bg-stone-950/80 border border-amber-700/40 text-amber-200">🃏{opp.hand.length}</span>
            <span className="px-1.5 py-0.5 rounded bg-stone-950/80 border border-amber-700/40 text-stone-300">📚{opp.library.length}</span>
            <span className="px-1.5 py-0.5 rounded bg-stone-950/80 border border-amber-700/40 text-stone-400">🪦{opp.graveyard.length}</span>
            <span className="px-1.5 py-0.5 rounded bg-stone-950/80 border border-amber-700/40 text-blue-300">🌀{opp.exile.length}</span>
            {myCmdDealt > 0 && <span className="px-1.5 py-0.5 rounded bg-amber-950 border border-amber-400 text-amber-300">👑{myCmdDealt}/21</span>}
            <span className="relative px-2 py-0.5 rounded bg-red-950/95 border border-amber-400/70 text-amber-100 font-extrabold text-xs">{opp.life}{dmgPopups[opp.id] && <span className="absolute -bottom-5 right-0 text-red-400 font-black text-sm animate-float-up">-{dmgPopups[opp.id]}</span>}</span>
          </div>
        </div>
        <div className="relative flex flex-wrap gap-1.5 py-1">{opp.commandZone.map((cmd) => <PlaymatCard key={cmd.uid} card={cmd} anthem={getAnthemBonus(opp.battlefield)} compact onHover={setHoverCard} />)}{opp.battlefield.filter((c) => !c.typeLine.toLowerCase().includes('land')).map((c) => <PlaymatCard key={c.uid} card={c} anthem={getAnthemBonus(opp.battlefield)} compact isAttacker={attackers.includes(c.uid)} combatAnim={combatAnims[c.uid]} onTap={() => attackers.includes(c.uid) && setSelectedAtkUid(c.uid)} onHover={setHoverCard} />)}</div>
        <div className="relative flex flex-wrap gap-1 pt-1 border-t border-amber-800/30">{renderStackedLands(opp.battlefield.filter((c) => c.typeLine.toLowerCase().includes('land')), false)}</div>
      </div>
    );
  };

   const allBlockedUids = Object.values(blockers).flat();
  return (
    <div className="grid grid-cols-1 xl:grid-cols-[120px_1fr_270px] gap-2.5 select-none relative p-2.5 rounded-2xl keep-oak-table brass-riveted-frame">
      <div className="rounded-xl cobalt-velvet-well p-2 flex flex-col">
        <div className="text-[10px] font-bold tracking-widest text-amber-300 uppercase border-b border-amber-700/40 pb-1 mb-2">Stack ({stack.length})</div>
        <div className="space-y-2 overflow-y-auto flex-1">{stack.length === 0 ? <div className="text-[10px] text-stone-500 italic">Empty</div> : stack.map((st) => <div key={st.id} className="relative rounded-lg overflow-hidden border border-amber-400/70"><img src={st.card.imageNormal} alt={st.card.name} onMouseEnter={() => setHoverCard(st.card)} onMouseLeave={() => setHoverCard(null)} className="w-full" />{(st.card as ExtCard).isFoil && <div className="absolute inset-0 foil-auto-sweep pointer-events-none" />}</div>)}</div>
      </div>
      <div className="space-y-2.5">
     <div className={`grid grid-cols-1 ${seats.length === 4 ? 'md:grid-cols-3' : 'md:grid-cols-2'} gap-2.5`}>{seats.slice(1).map(renderOpponentSeat)}</div>
     <div>
     {mySeat && (
          <div onDragOver={(e) => e.preventDefault()} onDrop={() => { if (draggedCard) { playCardFromHand('p1', draggedCard); setDraggedCard(null); } }}
            className={`p-3 rounded-2xl leather-panel brass-riveted-frame ${draggedCard ? 'ring-2 ring-emerald-400' : ''} space-y-2.5`}>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-700/35 pb-2">
              <div className="flex items-center gap-1.5">
                <button onClick={() => updateSeat('p1', (s) => ({ ...s, life: s.life - 1 }))} className="p-1 rounded bg-stone-900 border border-amber-700/40 text-amber-200"><Minus className="w-3.5 h-3.5" /></button>
                <span className="relative px-2.5 py-1 rounded-lg pin-emerald-enamel font-extrabold text-sm">{mySeat.life} HP{dmgPopups['p1'] && <span className="absolute -top-6 right-0 text-red-400 font-black text-base animate-float-up">-{dmgPopups['p1']}</span>}</span>
                <button onClick={() => updateSeat('p1', (s) => ({ ...s, life: s.life + 1 }))} className="p-1 rounded bg-stone-900 border border-amber-700/40 text-amber-200"><Plus className="w-3.5 h-3.5" /></button>
                <span className="px-2 py-0.5 rounded bg-amber-950/80 border border-amber-500/50 text-xs text-amber-300 font-bold">Mana: {openMana(mySeat)} • Land: {mySeat.landPlayed ? '0/1' : '1/1'}</span>
              </div>
              <div className="flex items-center gap-1">{(['Untap', 'Upkeep', 'Draw', 'Main 1', 'Combat', 'Main 2', 'End'] as TurnPhase[]).map((ph) => (<span key={ph} className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ${phase === ph ? 'pin-brass' : 'bg-stone-950/70 text-stone-500 border border-stone-800'}`}>{ph === 'Main 1' ? 'M1' : ph === 'Main 2' ? 'M2' : ph.slice(0, 3)}</span>))}</div>

              <div className="flex flex-wrap gap-1 text-xs">
                {canMulligan && turnNumber === 1 && <button onClick={takeLondonMulligan} className="px-2 py-1 rounded bg-amber-600/80 hover:bg-amber-500 text-stone-950 font-bold flex items-center gap-1"><Shuffle className="w-3 h-3" /> Mulligan ({mulliganCount})</button>}
                <button onClick={() => setAutoPassEnabled((v) => !v)} className={`px-2 py-1 rounded border ${autoPassEnabled ? 'bg-emerald-950/70 border-emerald-500/50 text-emerald-300' : 'bg-stone-800 border-stone-700 text-stone-400'}`}>Auto-Pass: {autoPassEnabled ? 'ON' : 'OFF'}</button>
                <button onClick={() => drawCards('p1', 1)} className="px-2 py-1 rounded bg-stone-800 text-stone-200">Draw ({mySeat.library.length})</button>
                <button onClick={() => setScryCards(mySeat.library.slice(0, 2))} className="px-2 py-1 rounded bg-stone-800 text-stone-200">Scry 2</button>
                <button onClick={() => millCards('p1', 1)} className="px-2 py-1 rounded bg-stone-800 text-stone-200">Mill</button>
                <button onClick={() => createToken('p1')} className="px-2 py-1 rounded bg-stone-800 text-amber-300">+Token</button>
                <button onClick={() => setZoneViewer({ title: 'Graveyard', cards: mySeat.graveyard })} className="px-2 py-1 rounded bg-stone-800 text-stone-300">GY ({mySeat.graveyard.length})</button>
                <button onClick={() => setZoneViewer({ title: 'Exile', cards: mySeat.exile })} className="px-2 py-1 rounded bg-stone-800 text-purple-300">Exile ({mySeat.exile.length})</button>
              </div>
            </div>
                     <div className="flex flex-wrap gap-2.5 items-start">
              {mySeat.commandZone.map((cmd) => (<div key={cmd.uid} className="p-1 rounded-xl bg-amber-950/30 border border-amber-500/40 text-center"><div className="text-[10px] text-amber-300 font-bold mb-1 flex items-center justify-center gap-1"><Crown className="w-3 h-3" /> +{mySeat.commanderTax}</div><PlaymatCard card={cmd} anthem={myAnthem} onTap={() => playCardFromHand('p1', cmd, true)} onHover={setHoverCard} /></div>))}
              <div className="flex-1 space-y-2">
                <div className="flex flex-wrap gap-2 min-h-[5.5rem]">{mySeat.battlefield.filter((c) => !c.typeLine.toLowerCase().includes('land')).map((c) => (<PlaymatCard key={c.uid} card={c} anthem={myAnthem} isAttacker={attackers.includes(c.uid)} isBlocker={allBlockedUids.includes(c.uid)} combatAnim={combatAnims[c.uid]} onTap={() => {
                  if (!isMyTurn && phase === 'Combat' && attackers.length > 0 && selectedAtkUid) {
                    const atkCard = seats[activeSeatIdx]?.battlefield.find((a) => a.uid === selectedAtkUid);
                    if (atkCard && canBlockAttacker(c, atkCard)) { setBlockers((p) => { const cur = p[selectedAtkUid] || []; return { ...p, [selectedAtkUid]: cur.includes(c.uid) ? cur.filter((x) => x !== c.uid) : [...cur, c.uid] }; }); }
                    return;
                  }
                  if (isMyTurn && phase === 'Combat' && c.typeLine.toLowerCase().includes('creature')) { const chk = canCreatureAttack(c); if (chk.ok) setAttackers((p) => (p.includes(c.uid) ? p.filter((x) => x !== c.uid) : [...p, c.uid])); return; }
                  if (!c.tapped && !canCreatureTapAbility(c).ok) return;
                  updateSeat('p1', (s) => ({ ...s, battlefield: s.battlefield.map((b) => (b.uid === c.uid ? { ...b, tapped: !b.tapped } : b)) }));
                }} onCounter={(d) => updateSeat('p1', (s) => ({ ...s, battlefield: s.battlefield.map((b) => (b.uid === c.uid ? { ...b, counters: b.counters + d } : b)) }))} onMove={(dest) => updateSeat('p1', (s) => ({ ...s, battlefield: s.battlefield.filter((b) => b.uid !== c.uid), [dest]: [...s[dest], c] }))} onHover={setHoverCard} />))}</div>
                <div className="flex flex-wrap gap-1 pt-1 border-t border-amber-800/30">{renderStackedLands(mySeat.battlefield.filter((c) => c.typeLine.toLowerCase().includes('land')), true)}</div>
              </div>
            </div>
            <div className="flex items-end justify-center gap-1 pt-3 border-t border-amber-700/35 min-h-[11rem]">
              {mySeat.hand.map((c, idx) => {
                const mid = (mySeat.hand.length - 1) / 2;
                const playable = canPlayCard(c, { isMyTurn, hasPriority: seats[prioritySeatIdx]?.id === 'p1', phase, stackEmpty: stack.length === 0, landPlayed: mySeat.landPlayed, availableMana: openMana(mySeat) }).ok;
                const costTxt = c.manaCost.replace(/[{}]/g, '') || (c.typeLine.toLowerCase().includes('land') ? 'L' : '0');
                return (<div key={c.uid} draggable onDragStart={() => setDraggedCard(c)} onDragEnd={() => setDraggedCard(null)} onClick={() => playCardFromHand('p1', c)} onMouseEnter={() => setHoverCard(c)} onMouseLeave={() => setHoverCard(null)} style={{ transform: `rotate(${(idx - mid) * 2}deg) translateY(${Math.abs(idx - mid) * 3}px)` }} className={`relative w-28 h-40 rounded-xl overflow-hidden bg-stone-950 border-2 transition-all duration-150 hover:scale-125 hover:!rotate-0 hover:!-translate-y-5 hover:z-30 cursor-pointer shadow-xl ${playable ? 'border-emerald-400 ring-2 ring-emerald-400/50' : 'border-amber-700/60'}`}><img src={c.imageNormal} alt={c.name} className="w-full h-full object-contain" />{(c as ExtCard).isFoil && <div className="absolute inset-0 foil-auto-sweep pointer-events-none" />}<span className="absolute top-1 right-1 px-1.5 py-0.5 rounded-full pin-brass text-[10px] font-black shadow-md">{costTxt}</span></div>);
              })}
            </div>
          </div>
        )}
        </div>
      </div>
      <div className="rounded-xl bg-[#160f0a] border-2 border-amber-700/50 p-2.5 flex flex-col justify-between gap-2">
        <div><div className="text-[10px] font-bold uppercase tracking-widest text-amber-300/80 border-b border-amber-800/40 pb-1 mb-1.5 flex justify-between"><span>Chronicle Log</span><span>T{turnNumber} • {phase}</span></div><div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">{gameLog.map((g) => (<div key={g.id} className={`text-[11px] flex items-center gap-1.5 ${g.isPhase ? 'text-amber-300 font-bold border-y border-amber-800/30 py-0.5' : 'text-stone-300'}`}>{g.img && <img src={g.img} alt="" className="w-5 h-7 rounded object-cover" />}<span>{g.text}</span></div>))}</div></div>
        {mySeat && (<div className="space-y-2">
          <div className="grid grid-cols-4 gap-1 text-center text-[10px] font-bold">
            <div onClick={() => drawCards('p1', 1)} className="p-1 rounded bg-stone-900 border border-amber-700/40 cursor-pointer hover:border-amber-400"><div className="text-amber-300">LIB {mySeat.library.length}</div><img src={MTG_CARD_BACK} alt="Lib" className="w-10 h-14 mx-auto mt-1 rounded" /></div>
            <div onClick={() => setZoneViewer({ title: 'Graveyard', cards: mySeat.graveyard })} className="p-1 rounded bg-stone-900 border border-amber-700/40 cursor-pointer hover:border-amber-400"><div className="text-stone-300">GY {mySeat.graveyard.length}</div><div className="h-14 flex items-center justify-center text-amber-500/70">🪦</div></div>
            <div onClick={() => mySeat.commandZone[0] && playCardFromHand('p1', mySeat.commandZone[0], true)} className="p-1 rounded bg-stone-900 border border-amber-500/50 cursor-pointer hover:border-amber-300"><div className="text-amber-300">CMD {mySeat.commandZone.length}</div>{mySeat.commandZone[0] ? <img src={mySeat.commandZone[0].imageNormal} alt="Cmd" className="w-10 h-14 mx-auto mt-1 rounded object-cover" /> : <div className="h-14 flex items-center justify-center text-stone-500">In Play</div>}</div>
            <div onClick={() => setZoneViewer({ title: 'Exile', cards: mySeat.exile })} className="p-1 rounded bg-stone-900 border border-amber-700/40 cursor-pointer hover:border-amber-400"><div className="text-blue-300">EXL {mySeat.exile.length}</div><div className="h-14 flex items-center justify-center text-blue-400/70">🌀</div></div>
          </div>
          <div className="flex gap-1.5"><button onClick={passPriorityOrAdvance} className="flex-1 py-2.5 rounded-xl bg-gradient-to-b from-amber-300 via-amber-500 to-amber-700 text-stone-950 border border-amber-200 shadow-lg hover:brightness-110"><div className="text-sm font-serif font-black tracking-wider">PASS</div><div className="text-[9px] font-extrabold tracking-widest">{passSubLabel}</div></button><button onClick={() => setAutoPassEnabled((v) => !v)} title="Toggle Auto-Pass" className={`px-3 rounded-xl border font-black text-xs ${autoPassEnabled ? 'bg-amber-500 text-stone-950 border-amber-200' : 'bg-stone-900 text-amber-300 border-amber-700/50'}`}>&gt;&gt;</button></div>
          <div className="grid grid-cols-2 gap-1.5 relative"><button onClick={() => setMenuOpen((m) => (m === 'actions' ? null : 'actions'))} className="py-1.5 rounded-lg bg-stone-900 border border-amber-700/50 text-xs font-bold text-amber-200">ACTIONS ({legalActions.length})</button><button onClick={() => setMenuOpen((m) => (m === 'more' ? null : 'more'))} className="py-1.5 rounded-lg bg-stone-900 border border-amber-700/50 text-xs font-bold text-amber-200">MORE</button>
            {menuOpen === 'actions' && (<div className="absolute bottom-9 left-0 right-0 bg-stone-950 border border-amber-500/60 rounded-xl p-2 space-y-1 z-30 shadow-2xl">{legalActions.length === 0 ? <div className="text-[11px] text-stone-400">No legal plays right now.</div> : legalActions.map((a, i) => <button key={i} onClick={() => { a.run(); setMenuOpen(null); }} className="w-full text-left text-xs px-2 py-1 rounded hover:bg-amber-500/20 text-emerald-300">{a.label}</button>)}</div>)}
            {menuOpen === 'more' && (<div className="absolute bottom-9 left-0 right-0 bg-stone-950 border border-amber-500/60 rounded-xl p-2 grid grid-cols-2 gap-1 z-30 shadow-2xl text-xs"><button onClick={() => { drawCards('p1', 1); setMenuOpen(null); }} className="p-1 rounded bg-stone-900 text-stone-200">Draw Card</button><button onClick={() => { setScryCards(mySeat.library.slice(0, 2)); setMenuOpen(null); }} className="p-1 rounded bg-stone-900 text-stone-200">Scry 2</button><button onClick={() => { millCards('p1', 1); setMenuOpen(null); }} className="p-1 rounded bg-stone-900 text-stone-200">Mill 1</button><button onClick={() => { createToken('p1'); setMenuOpen(null); }} className="p-1 rounded bg-stone-900 text-amber-300">+ Token</button><button onClick={() => { setStarted(false); setMenuOpen(null); }} className="col-span-2 p-1 rounded bg-red-950/80 text-red-200">Leave Table</button></div>)}
          </div>
        </div>)}
      </div>
      {openingOverlay && mySeat && <OpeningHandOverlay seats={seats.map((s) => ({ id: s.id, name: s.name, commanderName: s.commandZone[0]?.name || s.name, commanderImage: s.commandZone[0]?.imageNormal || MTG_CARD_BACK }))} firstSeatName={seats[activeSeatIdx]?.name || 'You'} hand={mySeat.hand} mulliganCount={mulliganCount} bottomsLeft={mulliganBottomsLeft} onMulligan={takeLondonMulligan} onBottomCard={bottomCardFromHand} onKeep={() => setOpeningOverlay(false)} />}
      {hoverCard && !openingOverlay && <div className="fixed bottom-4 left-4 z-40 pointer-events-none hidden lg:block bg-stone-950/95 border-2 border-amber-400 rounded-2xl p-2 shadow-2xl w-72"><img src={hoverCard.imageNormal} alt={hoverCard.name} className="w-full rounded-xl" /></div>}
      {scryCards.length > 0 && <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-50 p-4"><div className="bg-stone-900 border border-amber-500/40 rounded-2xl p-4 max-w-md w-full space-y-3"><h3 className="font-bold text-amber-300">Scry 2 — Top or Bottom</h3><div className="flex gap-3 justify-center">{scryCards.map((c) => (<div key={c.uid} className="text-center space-y-1.5"><img src={c.imageNormal} alt={c.name} className="w-28 rounded-lg" /><div className="flex gap-1 justify-center"><button onClick={() => setScryCards((p) => p.filter((x) => x.uid !== c.uid))} className="px-2 py-1 text-xs bg-emerald-600 rounded text-white">Top</button><button onClick={() => { updateSeat('p1', (s) => ({ ...s, library: [...s.library.filter((x) => x.uid !== c.uid), c] })); setScryCards((p) => p.filter((x) => x.uid !== c.uid)); }} className="px-2 py-1 text-xs bg-stone-700 rounded text-stone-200">Bottom</button></div></div>))}</div></div></div>}
      {zoneViewer && <div onClick={() => setZoneViewer(null)} className="fixed inset-0 bg-black/80 flex items-center justify-center z-50 p-4"><div onClick={(e) => e.stopPropagation()} className="bg-stone-900 border border-stone-700 rounded-2xl p-4 max-w-xl w-full space-y-3"><h3 className="font-bold text-amber-300">{zoneViewer.title} ({zoneViewer.cards.length})</h3><div className="flex flex-wrap gap-2 max-h-80 overflow-y-auto">{zoneViewer.cards.map((c) => <img key={c.uid} src={c.imageNormal} alt={c.name} className="w-28 rounded-lg" />)}</div></div></div>}
    </div>
  );
};
