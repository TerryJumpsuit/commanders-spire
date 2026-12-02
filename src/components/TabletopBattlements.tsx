import React, { useState } from 'react';
import { Swords, RotateCcw, Plus, Minus, Crown, Sparkles, Users, Bot, Shuffle } from 'lucide-react';
import type { DeckRecord, InventoryCard, ScryfallCacheEntry } from '../db/ledgerDb';
import { OFFICIAL_PRECONS, fetchPreconCards, type PreconOption } from '../sim/preconDecks';
import { type TurnPhase, type TableCard, type StackItem, canPlayCard, getAnthemBonus, detectEtbEffects, pickFairestAttackTarget, canCreatureAttack, canCreatureTapAbility, getKeywords, resolveCombatMath, hasAnyLegalPlay } from '../sim/mtgRulesEngine';

interface BattlementsProps {
  decks: DeckRecord[]; allInventory: InventoryCard[]; cacheMap: Map<string, ScryfallCacheEntry>; isPatron: boolean; onOpenAccount: () => void;
}

const MTG_CARD_BACK = 'https://scryfall.io';

const PlaymatCard: React.FC<{
  card: TableCard; anthem: { power: number; toughness: number }; isAttacker?: boolean;
  onTap?: () => void; onCounter?: (delta: number) => void; onMove?: (dest: 'graveyard' | 'exile') => void; onHover?: (c: TableCard | null) => void;
}> = ({ card, anthem, isAttacker, onTap, onCounter, onMove, onHover }) => {
  const isCreature = card.typeLine.toLowerCase().includes('creature');
  const effP = card.power + card.counters + (isCreature ? anthem.power : 0);
  const effT = card.toughness + card.counters + (isCreature ? anthem.toughness : 0);
  const sick = isCreature && card.summoningSick && !getKeywords(card).haste;
  return (
    <div onClick={onTap} onMouseEnter={() => onHover?.(card)} onMouseLeave={() => onHover?.(null)}
      className={`relative group w-24 h-32 rounded-lg border transition-transform duration-150 cursor-pointer select-none shadow-md ${card.tapped ? 'rotate-90 mx-4' : ''} ${isAttacker ? 'ring-2 ring-red-500 border-red-400' : sick ? 'border-sky-400/60' : 'border-amber-500/40 hover:border-amber-300'}`}>
      <img src={card.imageNormal} alt={card.name} className="w-full h-full object-cover rounded-lg" />
      {sick && <span className="absolute top-1 right-1 px-1 text-[9px] font-bold rounded bg-sky-950/90 text-sky-300 border border-sky-400/50">ZZZ</span>}
      {card.counters !== 0 && <span className="absolute top-1 left-1 px-1 py-0.5 text-[10px] font-bold rounded bg-indigo-950/90 text-amber-300">{card.counters > 0 ? `+${card.counters}/+${card.counters}` : `${card.counters}/${card.counters}`}</span>}
      {isCreature && <span className="absolute bottom-1 right-1 px-1.5 py-0.5 text-[10px] font-extrabold rounded bg-stone-950/90 text-white border border-stone-600">{effP}/{effT}</span>}
      {onCounter && onMove && (
        <div onClick={(e) => e.stopPropagation()} className="hidden group-hover:flex absolute -top-6 left-0 right-0 justify-center gap-0.5 bg-stone-950/95 border border-stone-700 rounded px-1 py-0.5 z-20">
          <button onClick={() => onCounter(1)} className="text-[10px] text-emerald-400 px-1">+1</button>
          <button onClick={() => onCounter(-1)} className="text-[10px] text-amber-400 px-1">-1</button>
          <button onClick={() => onMove('graveyard')} className="text-[10px] text-stone-300 px-1">GY</button>
          <button onClick={() => onMove('exile')} className="text-[10px] text-purple-300 px-1">EX</button>
        </div>
      )}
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
  const [statusBanner, setStatusBanner] = useState('Ready to shuffle up.');
  const [mulliganCount, setMulliganCount] = useState(0);
  const [mulliganBottomsLeft, setMulliganBottomsLeft] = useState(0);
  const [canMulligan, setCanMulligan] = useState(true);
  const [hoverCard, setHoverCard] = useState<TableCard | null>(null);
  const [draggedCard, setDraggedCard] = useState<TableCard | null>(null);
  const [autoPassEnabled, setAutoPassEnabled] = useState(true);
  const shuffle = (arr: TableCard[]) => {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  };

  const startMatch = async () => {
    setLoadingMatch(true);
    const activeDeck = decks.find((d) => d.name === selectedDeckName) || decks[0];
    const myCards: TableCard[] = [];
    if (activeDeck) {
      allInventory.filter((c) => c.assignedDeck === activeDeck.name).forEach((row) => {
        const key = (row.name.split('//').at(0) || row.name).trim().toLowerCase();
        const meta = cacheMap.get(key);
        for (let i = 0; i < Math.max(1, row.qty || 1); i++) {
          myCards.push({
            uid: `me-${row.id}-${i}`, name: meta?.displayName || row.name, manaCost: meta?.manaCost || '', cmc: meta?.cmc ?? 2,
            typeLine: meta?.typeLine || 'Spell', oracleText: meta?.oracleText || '', imageNormal: row.customImageUrl || meta?.imageNormal || '',
            power: 2, toughness: 2, counters: 0, tapped: false, summoningSick: true, isCommander: row.role === 'Commander', ownerId: 'p1',
          });
        }
      });
    }
    const myCmd = myCards.filter((c) => c.isCommander);
    const myLib = shuffle(myCards.filter((c) => !c.isCommander));
    const newSeats: SeatState[] = [{
      id: 'p1', name: activeDeck?.name || 'You', isHuman: true, life: 40, commanderTax: 0, landPlayed: false,
      library: myLib.slice(7), hand: myLib.slice(0, 7), battlefield: [], graveyard: [], exile: [], commandZone: myCmd,
    }];
    for (let idx = 0; idx < aiOpponents.length; idx++) {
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
       setSeats(newSeats); setActiveSeatIdx(0); setPrioritySeatIdx(0); setPhase('Main 1'); setTurnNumber(1);
    setStack([]); setAttackers([]); setMulliganCount(0); setMulliganBottomsLeft(0); setCanMulligan(true);
    setLoadingMatch(false); setStarted(true);
    setStatusBanner('Turn 1 — Main 1: Your Priority (Mulligan available).');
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
    const nextCount = mulliganCount + 1;
    const combined = shuffle([...mySeat.library, ...mySeat.hand]);
    updateSeat('p1', (s) => ({ ...s, hand: combined.slice(0, 7), library: combined.slice(7) }));
    setMulliganCount(nextCount);
    setMulliganBottomsLeft(nextCount);
    setStatusBanner(`London Mulligan #${nextCount}: Click ${nextCount} card(s) in your hand to put on the bottom of your library.`);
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
        if (toTap > 0 && !b.tapped && (b.typeLine.toLowerCase().includes('land') || b.oracleText.toLowerCase().includes('add {'))) { toTap--; return { ...b, tapped: true }; }
        return b;
      }),
    }));

    if (card.typeLine.toLowerCase().includes('land')) {
      updateSeat(seatId, (s) => ({ ...s, battlefield: [...s.battlefield, { ...card, tapped: false }] }));
      setStatusBanner(`${seat.name} played ${card.name}.`);
      return;
    }
    setStack((prev) => [{ id: `stk-${Date.now()}`, card, controllerId: seatId, controllerName: seat.name }, ...prev]);
    setPrioritySeatIdx((prioritySeatIdx + 1) % seats.length);
    setStatusBanner(`${seat.name} cast ${card.name} — Priority passed!`);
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
      const target = pickFairestAttackTarget(seats[activeSeatIdx].id, seats);
      const atkSeat = seats[activeSeatIdx];
      const atkCards = atkSeat.battlefield.filter((c) => attackers.includes(c.uid));
      const res = resolveCombatMath(atkCards, {}, getAnthemBonus(atkSeat.battlefield), getAnthemBonus(target?.battlefield || []));
      updateSeat(atkSeat.id, (s) => ({
        ...s,
        life: simMode === 'ai' ? s.life + res.attackerLifelink : s.life,
        battlefield: s.battlefield.map((b) => (attackers.includes(b.uid) && !getKeywords(b).vigilance ? { ...b, tapped: true } : b)),
      }));
      if (target && res.playerDamage > 0 && simMode === 'ai') updateSeat(target.id, (s) => ({ ...s, life: s.life - res.playerDamage }));
      setAttackers([]);
      setStatusBanner(`Combat: ${res.playerDamage} dmg${target ? ` to ${target.name}` : ''}${res.attackerLifelink ? ` (+${res.attackerLifelink} lifelink)` : ''}!`);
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
    if (!started || simMode !== 'ai') return;
    const active = seats[activeSeatIdx];
    if (!active || active.isHuman) return;
    const timer = setTimeout(() => {
      const land = active.hand.find((c) => c.typeLine.toLowerCase().includes('land'));
      if (!active.landPlayed && land) { playCardFromHand(active.id, land); return; }
      const spell = active.hand.find((c) => canPlayCard(c, { isMyTurn: true, hasPriority: true, phase, stackEmpty: stack.length === 0, landPlayed: active.landPlayed, availableMana: openMana(active) }).ok);
      if (spell && stack.length === 0) { playCardFromHand(active.id, spell); return; }
      if (phase === 'Combat' && attackers.length === 0) {
        const ready = active.battlefield.filter((c) => c.typeLine.toLowerCase().includes('creature') && !c.tapped && !c.summoningSick).map((c) => c.uid);
        if (ready.length > 0) { setAttackers(ready); return; }
      }
      passPriorityOrAdvance();
    }, 650);
     return () => clearTimeout(timer);
  }, [started, simMode, activeSeatIdx, prioritySeatIdx, phase, stack.length, seats]);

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
        <div className="grid md:grid-cols-2 gap-4">
          <div><label className="text-xs uppercase text-stone-400">Your Deck</label><select value={selectedDeckName} onChange={(e) => setSelectedDeckName(e.target.value)} className="w-full mt-1 p-2.5 rounded-lg bg-stone-950 border border-stone-700 text-stone-100">{decks.map((d) => <option key={d.name} value={d.name}>{d.name}</option>)}</select></div>
          <div><label className="text-xs uppercase text-stone-400">Mode (Auto AI vs Manual PVP)</label><div className="grid grid-cols-2 gap-2 mt-1"><button onClick={() => setSimMode('ai')} className={`p-2.5 rounded-lg border text-sm font-semibold flex items-center justify-center gap-1.5 ${simMode === 'ai' ? 'bg-amber-500/20 border-amber-400 text-amber-200' : 'bg-stone-950 border-stone-800 text-stone-400'}`}><Bot className="w-4 h-4" /> Smart AI Pod</button><button onClick={() => setSimMode('pvp')} className={`p-2.5 rounded-lg border text-sm font-semibold flex items-center justify-center gap-1.5 ${simMode === 'pvp' ? 'bg-indigo-500/20 border-indigo-400 text-indigo-200' : 'bg-stone-950 border-stone-800 text-stone-400'}`}><Users className="w-4 h-4" /> Manual PVP</button></div></div>
        </div>
        <div className="grid md:grid-cols-3 gap-3">{aiOpponents.map((id, i) => (<div key={i}><label className="text-xs text-stone-400">Seat {i + 2} Precon</label><select value={id} onChange={(e) => setAiOpponents((p) => p.map((v, idx) => (idx === i ? e.target.value : v)))} className="w-full mt-1 p-2 rounded-lg bg-stone-950 border border-stone-700 text-xs text-stone-200">{OFFICIAL_PRECONS.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>))}</div>
        <button onClick={startMatch} disabled={loadingMatch} className="w-full py-3 rounded-xl bg-gradient-to-r from-amber-500 to-yellow-600 text-stone-950 font-bold text-sm hover:brightness-110">{loadingMatch ? 'Shuffling & Fetching Scryfall Precons...' : 'Enter The Battlements'}</button>
      </div>
    );
  }
   const myAnthem = getAnthemBonus(mySeat?.battlefield || []);
  const renderOpponentSeat = (opp: SeatState) => (
    <div key={opp.id} className="p-2.5 rounded-xl bg-stone-900/95 border border-stone-700/80 space-y-2 flex flex-col justify-between min-h-[15rem]">
      <div className="flex items-center justify-between text-xs gap-2">
        <span className="font-bold text-amber-200 truncate">{opp.name}</span>
        <div className="flex items-center gap-1.5">
          <div className="flex -space-x-2" title={`${opp.hand.length} cards in hand`}>
            {opp.hand.map((h) => <img key={h.uid} src={MTG_CARD_BACK} alt="Card back" className="w-5 h-7 rounded border border-stone-600 shadow" />)}
          </div>
          {simMode === 'pvp' && <button onClick={() => updateSeat(opp.id, (s) => ({ ...s, life: s.life - 1 }))} className="px-1.5 bg-stone-800 rounded">-</button>}
          <span className="px-2 py-0.5 rounded bg-red-950/80 border border-red-500/40 text-red-200 font-bold">{opp.life} HP</span>
          {simMode === 'pvp' && <button onClick={() => updateSeat(opp.id, (s) => ({ ...s, life: s.life + 1 }))} className="px-1.5 bg-stone-800 rounded">+</button>}
        </div>
      </div>
      <div className="flex flex-wrap gap-1.5 items-start">
        {opp.commandZone.map((cmd) => <PlaymatCard key={cmd.uid} card={cmd} anthem={getAnthemBonus(opp.battlefield)} onHover={setHoverCard} />)}
        {opp.battlefield.filter((c) => !c.typeLine.toLowerCase().includes('land')).map((c) => <PlaymatCard key={c.uid} card={c} anthem={getAnthemBonus(opp.battlefield)} isAttacker={attackers.includes(c.uid)} onHover={setHoverCard} />)}
      </div>
      <div className="flex flex-wrap gap-1 pt-1 border-t border-stone-800/80">
        {opp.battlefield.filter((c) => c.typeLine.toLowerCase().includes('land')).map((c) => <PlaymatCard key={c.uid} card={c} anthem={getAnthemBonus(opp.battlefield)} onHover={setHoverCard} />)}
      </div>
    </div>
  );

  return (
    <div className="space-y-3 select-none relative">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
        {seats.slice(1, 3).map(renderOpponentSeat)}
      </div>

      <div className="p-3 rounded-xl bg-gradient-to-r from-stone-950 via-stone-900 to-stone-950 border border-amber-500/40 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2"><span className="px-2.5 py-1 rounded bg-amber-500/20 text-amber-300 text-xs font-bold">Turn {turnNumber} • {phase}</span><span className="text-xs text-stone-300">{statusBanner}</span></div>
        {stack.length > 0 && <div className="flex items-center gap-2 bg-indigo-950/80 border border-indigo-400/50 px-3 py-1 rounded-lg text-xs text-indigo-200"><Sparkles className="w-3.5 h-3.5" /> Stack ({stack.length}): <strong>{stack[0].card.name}</strong></div>}
        <div className="flex items-center gap-2">
          <button onClick={passPriorityOrAdvance} className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold">{stack.length > 0 ? 'Pass Priority / Resolve' : 'Next Phase'}</button>
          <button onClick={() => setStarted(false)} className="p-1.5 rounded-lg bg-stone-800 text-stone-300" title="Reset"><RotateCcw className="w-4 h-4" /></button>
        </div>
      </div>

           <div className={`grid grid-cols-1 ${seats.length === 4 ? 'md:grid-cols-2' : ''} gap-2.5`}>
        {seats[3] && renderOpponentSeat(seats[3])}
        {mySeat && (
          <div onDragOver={(e) => e.preventDefault()} onDrop={() => { if (draggedCard) { playCardFromHand('p1', draggedCard); setDraggedCard(null); } }}
            className={`p-3 rounded-2xl bg-stone-900/95 border-2 ${draggedCard ? 'border-emerald-400 bg-emerald-950/10' : 'border-amber-500/30'} space-y-3`}>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-800 pb-2">
              <div className="flex items-center gap-1.5">
                <button onClick={() => updateSeat('p1', (s) => ({ ...s, life: s.life - 1 }))} className="p-1 rounded bg-stone-800 text-stone-300"><Minus className="w-3.5 h-3.5" /></button>
                <span className="px-2.5 py-1 rounded-lg bg-emerald-950 border border-emerald-500/40 text-emerald-300 font-extrabold text-sm">{mySeat.life} HP</span>
                <button onClick={() => updateSeat('p1', (s) => ({ ...s, life: s.life + 1 }))} className="p-1 rounded bg-stone-800 text-stone-300"><Plus className="w-3.5 h-3.5" /></button>
                <span className="text-xs text-amber-300 font-semibold">Mana: {openMana(mySeat)}</span>
              </div>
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
                <div className="flex flex-wrap gap-2 min-h-[8rem]">{mySeat.battlefield.filter((c) => !c.typeLine.toLowerCase().includes('land')).map((c) => (<PlaymatCard key={c.uid} card={c} anthem={myAnthem} isAttacker={attackers.includes(c.uid)} onTap={() => { if (phase === 'Combat' && c.typeLine.toLowerCase().includes('creature')) { const chk = canCreatureAttack(c); if (!chk.ok) { setStatusBanner(chk.reason!); return; } setAttackers((p) => (p.includes(c.uid) ? p.filter((x) => x !== c.uid) : [...p, c.uid])); return; } const tapChk = canCreatureTapAbility(c); if (!c.tapped && !tapChk.ok) { setStatusBanner(tapChk.reason!); return; } updateSeat('p1', (s) => ({ ...s, battlefield: s.battlefield.map((b) => (b.uid === c.uid ? { ...b, tapped: !b.tapped } : b)) })); }} onCounter={(d) => updateSeat('p1', (s) => ({ ...s, battlefield: s.battlefield.map((b) => (b.uid === c.uid ? { ...b, counters: b.counters + d } : b)) }))} onMove={(dest) => updateSeat('p1', (s) => ({ ...s, battlefield: s.battlefield.filter((b) => b.uid !== c.uid), [dest]: [...s[dest], c] }))} onHover={setHoverCard} />))}</div>
                <div className="flex flex-wrap gap-1.5 pt-1 border-t border-stone-800/80">{mySeat.battlefield.filter((c) => c.typeLine.toLowerCase().includes('land')).map((c) => (<PlaymatCard key={c.uid} card={c} anthem={myAnthem} onTap={() => updateSeat('p1', (s) => ({ ...s, battlefield: s.battlefield.map((b) => (b.uid === c.uid ? { ...b, tapped: !b.tapped } : b)) }))} onCounter={(d) => updateSeat('p1', (s) => ({ ...s, battlefield: s.battlefield.map((b) => (b.uid === c.uid ? { ...b, counters: b.counters + d } : b)) }))} onMove={(dest) => updateSeat('p1', (s) => ({ ...s, battlefield: s.battlefield.filter((b) => b.uid !== c.uid), [dest]: [...s[dest], c] }))} onHover={setHoverCard} />))}</div>
              </div>
            </div>
          </div>
        )}
      </div>

      {mySeat && (
        <div className="p-3 rounded-2xl bg-stone-950/95 border border-amber-500/40">
          <div className="text-xs text-stone-300 mb-2">{mulliganBottomsLeft > 0 ? <strong className="text-amber-300">Click {mulliganBottomsLeft} card(s) to put on the bottom of your library:</strong> : `Your Hand (${mySeat.hand.length}) — Drag onto playmat or click a green legal card to play • Hover any card to zoom`}</div>
          <div className="flex flex-wrap gap-2.5">
            {mySeat.hand.map((c) => {
              const legal = canPlayCard(c, { isMyTurn: seats[activeSeatIdx]?.id === 'p1', hasPriority: seats[prioritySeatIdx]?.id === 'p1', phase, stackEmpty: stack.length === 0, landPlayed: mySeat.landPlayed, availableMana: openMana(mySeat) }).ok;
              return (
                <div key={c.uid} draggable onDragStart={() => setDraggedCard(c)} onDragEnd={() => setDraggedCard(null)}
                  onMouseEnter={() => setHoverCard(c)} onMouseLeave={() => setHoverCard(null)}
                  onClick={() => (mulliganBottomsLeft > 0 ? bottomCardFromHand(c) : playCardFromHand('p1', c))}
                  className={`w-36 h-52 rounded-xl overflow-hidden border-2 cursor-grab transition-transform duration-150 hover:scale-125 hover:-translate-y-4 hover:z-30 ${mulliganBottomsLeft > 0 ? 'border-amber-400 ring-2 ring-amber-400/50' : legal ? 'border-emerald-400 shadow-lg shadow-emerald-500/20' : 'border-stone-700'}`}>
                  <img src={c.imageNormal} alt={c.name} className="w-full h-full object-cover" />
                </div>
              );
            })}
          </div>
        </div>
      )}

      {hoverCard && (
        <div className="fixed bottom-4 right-4 z-40 pointer-events-none hidden lg:block bg-stone-950/95 border-2 border-amber-400/70 rounded-2xl p-2 shadow-2xl w-72">
          <img src={hoverCard.imageNormal} alt={hoverCard.name} className="w-full rounded-xl" />
          <div className="mt-1.5 text-xs font-bold text-amber-300 text-center">{hoverCard.name}</div>
        </div>
      )}
      {scryCards.length > 0 && (<div className="fixed inset-0 bg-black/80 flex items-center justify-center z-50 p-4"><div className="bg-stone-900 border border-amber-500/40 rounded-2xl p-4 max-w-md w-full space-y-3"><h3 className="font-bold text-amber-300">Scry 2 — Top or Bottom of Library</h3><div className="flex gap-3 justify-center">{scryCards.map((c) => (<div key={c.uid} className="text-center space-y-1.5"><img src={c.imageNormal} alt={c.name} className="w-28 rounded-lg" /><div className="flex gap-1 justify-center"><button onClick={() => setScryCards((p) => p.filter((x) => x.uid !== c.uid))} className="px-2 py-1 text-xs bg-emerald-600 rounded text-white">Keep Top</button><button onClick={() => { updateSeat('p1', (s) => ({ ...s, library: [...s.library.filter((x) => x.uid !== c.uid), c] })); setScryCards((p) => p.filter((x) => x.uid !== c.uid)); }} className="px-2 py-1 text-xs bg-stone-700 rounded text-stone-200">Bottom</button></div></div>))}</div></div></div>)}
      {zoneViewer && (<div onClick={() => setZoneViewer(null)} className="fixed inset-0 bg-black/80 flex items-center justify-center z-50 p-4"><div onClick={(e) => e.stopPropagation()} className="bg-stone-900 border border-stone-700 rounded-2xl p-4 max-w-xl w-full space-y-3"><h3 className="font-bold text-amber-300">{zoneViewer.title} ({zoneViewer.cards.length})</h3><div className="flex flex-wrap gap-2 max-h-80 overflow-y-auto">{zoneViewer.cards.map((c) => <img key={c.uid} src={c.imageNormal} alt={c.name} className="w-28 rounded-lg" />)}</div></div></div>)}
    </div>
  );
};
