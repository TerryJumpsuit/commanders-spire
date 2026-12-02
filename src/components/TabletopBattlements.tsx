import React, { useState } from 'react';
import { Swords, RotateCcw, Plus, Minus, Crown, Sparkles, Users, Bot } from 'lucide-react';
import type { DeckRecord, InventoryCard, ScryfallCacheEntry } from '../db/ledgerDb';
import { OFFICIAL_PRECONS, fetchPreconCards, type PreconOption } from '../sim/preconDecks';
import { type TurnPhase, type TableCard, type StackItem, canPlayCard, getAnthemBonus, detectEtbEffects, pickFairestAttackTarget } from '../sim/mtgRulesEngine';

interface BattlementsProps {
  decks: DeckRecord[];
  allInventory: InventoryCard[];
  cacheMap: Map<string, ScryfallCacheEntry>;
  isPatron: boolean;
  onOpenAccount: () => void;
}

const PlaymatCard: React.FC<{
  card: TableCard; anthem: { power: number; toughness: number }; isAttacker?: boolean;
  onTap?: () => void; onCounter?: (delta: number) => void; onMove?: (dest: 'graveyard' | 'exile') => void; onInspect?: () => void;
}> = ({ card, anthem, isAttacker, onTap, onCounter, onMove, onInspect }) => {
  const isCreature = card.typeLine.toLowerCase().includes('creature');
  const effP = card.power + card.counters + (isCreature ? anthem.power : 0);
  const effT = card.toughness + card.counters + (isCreature ? anthem.toughness : 0);
  return (
    <div onClick={onTap} onContextMenu={(e) => { e.preventDefault(); onInspect?.(); }}
      className={`relative group w-20 h-28 rounded-lg border transition-transform duration-200 cursor-pointer select-none shadow-md ${card.tapped ? 'rotate-90 mx-3' : ''} ${isAttacker ? 'ring-2 ring-red-500 border-red-400' : 'border-amber-500/40 hover:border-amber-300'}`}>
      <img src={card.imageNormal} alt={card.name} className="w-full h-full object-cover rounded-lg" />
      {card.counters !== 0 && (
        <span className="absolute top-1 left-1 px-1.5 py-0.5 text-[10px] font-bold rounded bg-indigo-950/90 text-amber-300 border border-amber-400/50">
          {card.counters > 0 ? `+${card.counters}/+${card.counters}` : `${card.counters}/${card.counters}`}
        </span>
      )}
      {isCreature && (
        <span className="absolute bottom-1 right-1 px-1.5 py-0.5 text-[10px] font-extrabold rounded bg-stone-950/90 text-white border border-stone-600">
          {effP}/{effT}
        </span>
      )}
      {onCounter && onMove && (
        <div onClick={(e) => e.stopPropagation()} className="hidden group-hover:flex absolute -top-6 left-0 right-0 justify-center gap-0.5 bg-stone-950/95 border border-stone-700 rounded px-1 py-0.5 z-20">
          <button onClick={() => onCounter(1)} className="text-[10px] text-emerald-400 px-1" title="+1/+1">+1</button>
          <button onClick={() => onCounter(-1)} className="text-[10px] text-amber-400 px-1" title="-1/-1">-1</button>
          <button onClick={() => onMove('graveyard')} className="text-[10px] text-stone-300 px-1" title="Graveyard">GY</button>
          <button onClick={() => onMove('exile')} className="text-[10px] text-purple-300 px-1" title="Exile">EX</button>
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
  const [inspectCard, setInspectCard] = useState<TableCard | null>(null);
  const [zoneViewer, setZoneViewer] = useState<{ title: string; cards: TableCard[] } | null>(null);
  const [statusBanner, setStatusBanner] = useState('Ready to shuffle up.');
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
    setStack([]); setAttackers([]); setLoadingMatch(false); setStarted(true);
    setStatusBanner('Turn 1 — Main 1: Your Priority.');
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
    const check = canPlayCard({ ...card, cmc: card.cmc + tax }, { isMyTurn, hasPriority, phase, stackEmpty: stack.length === 0, landPlayed: seat.landPlayed, availableMana: openMana(seat) });
    if (!check.ok) { setStatusBanner(`Illegal Move: ${check.reason}`); return; }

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
      const anthem = getAnthemBonus(atkSeat.battlefield);
      const dmg = atkSeat.battlefield.filter((c) => attackers.includes(c.uid)).reduce((sum, c) => sum + Math.max(0, c.power + c.counters + anthem.power), 0);
      if (target && dmg > 0 && simMode === 'ai') updateSeat(target.id, (s) => ({ ...s, life: s.life - dmg }));
      setAttackers([]);
      setStatusBanner(`Combat dealt ${dmg} damage${target ? ` to ${target.name}` : ''}!`);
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
  return (
    <div className="space-y-3 select-none">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
        {seats.slice(1).map((opp) => (
          <div key={opp.id} className="p-2.5 rounded-xl bg-stone-900/90 border border-stone-700/80 space-y-2">
            <div className="flex items-center justify-between text-xs"><span className="font-bold text-amber-200 truncate">{opp.name}</span><div className="flex items-center gap-1">{simMode === 'pvp' && <button onClick={() => updateSeat(opp.id, (s) => ({ ...s, life: s.life - 1 }))} className="px-1.5 bg-stone-800 rounded">-</button>}<span className="px-2 py-0.5 rounded bg-red-950/80 border border-red-500/40 text-red-200 font-bold">{opp.life} HP</span>{simMode === 'pvp' && <button onClick={() => updateSeat(opp.id, (s) => ({ ...s, life: s.life + 1 }))} className="px-1.5 bg-stone-800 rounded">+</button>}</div></div>
            <div className="flex flex-wrap gap-1.5 min-h-[7rem]">{opp.battlefield.map((c) => <PlaymatCard key={c.uid} card={c} anthem={getAnthemBonus(opp.battlefield)} isAttacker={attackers.includes(c.uid)} onInspect={() => setInspectCard(c)} />)}</div>
          </div>
        ))}
      </div>

      <div className="p-3 rounded-xl bg-gradient-to-r from-stone-950 via-stone-900 to-stone-950 border border-amber-500/40 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2"><span className="px-2.5 py-1 rounded bg-amber-500/20 text-amber-300 text-xs font-bold">Turn {turnNumber} • {phase}</span><span className="text-xs text-stone-300">{statusBanner}</span></div>
        {stack.length > 0 && <div className="flex items-center gap-2 bg-indigo-950/80 border border-indigo-400/50 px-3 py-1 rounded-lg text-xs text-indigo-200"><Sparkles className="w-3.5 h-3.5" /> Stack ({stack.length}): <strong>{stack[0].card.name}</strong></div>}
        <div className="flex items-center gap-2">
          <button onClick={passPriorityOrAdvance} className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold">{stack.length > 0 ? 'Pass Priority / Resolve' : 'Next Phase'}</button>
          <button onClick={() => setStarted(false)} className="p-1.5 rounded-lg bg-stone-800 text-stone-300" title="Reset"><RotateCcw className="w-4 h-4" /></button>
        </div>
      </div>

      {mySeat && (
        <div className="p-3 rounded-2xl bg-stone-900/95 border border-amber-500/30 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-800 pb-2">
            <div className="flex items-center gap-2">
              <button onClick={() => updateSeat('p1', (s) => ({ ...s, life: s.life - 1 }))} className="p-1 rounded bg-stone-800 text-stone-300"><Minus className="w-3.5 h-3.5" /></button>
              <span className="px-3 py-1 rounded-lg bg-emerald-950 border border-emerald-500/40 text-emerald-300 font-extrabold text-sm">{mySeat.life} HP</span>
              <button onClick={() => updateSeat('p1', (s) => ({ ...s, life: s.life + 1 }))} className="p-1 rounded bg-stone-800 text-stone-300"><Plus className="w-3.5 h-3.5" /></button>
              <span className="text-xs text-amber-300 font-semibold">Open Mana: {openMana(mySeat)}</span>
            </div>
            <div className="flex flex-wrap gap-1.5 text-xs">
              <button onClick={() => drawCards('p1', 1)} className="px-2.5 py-1 rounded bg-stone-800 hover:bg-stone-700 text-stone-200">Draw ({mySeat.library.length})</button>
              <button onClick={() => setScryCards(mySeat.library.slice(0, 2))} className="px-2.5 py-1 rounded bg-stone-800 hover:bg-stone-700 text-stone-200">Scry 2</button>
              <button onClick={() => millCards('p1', 1)} className="px-2.5 py-1 rounded bg-stone-800 hover:bg-stone-700 text-stone-200">Mill 1</button>
              <button onClick={() => createToken('p1')} className="px-2.5 py-1 rounded bg-stone-800 hover:bg-stone-700 text-amber-300">+ Token</button>
              <button onClick={() => setZoneViewer({ title: 'Graveyard', cards: mySeat.graveyard })} className="px-2.5 py-1 rounded bg-stone-800 text-stone-300">GY ({mySeat.graveyard.length})</button>
              <button onClick={() => setZoneViewer({ title: 'Exile', cards: mySeat.exile })} className="px-2.5 py-1 rounded bg-stone-800 text-purple-300">Exile ({mySeat.exile.length})</button>
            </div>
          </div>
          <div className="flex flex-wrap gap-3 items-start">
            {mySeat.commandZone.map((cmd) => (
              <div key={cmd.uid} className="p-1.5 rounded-xl bg-amber-950/30 border border-amber-500/40 text-center">
                <div className="text-[10px] text-amber-300 font-bold mb-1 flex items-center justify-center gap-1"><Crown className="w-3 h-3" /> Cmd (+{mySeat.commanderTax})</div>
                <PlaymatCard card={cmd} anthem={myAnthem} onTap={() => playCardFromHand('p1', cmd, true)} onInspect={() => setInspectCard(cmd)} />
              </div>
            ))}
            <div className="flex-1 space-y-2">
              <div className="flex flex-wrap gap-2 min-h-[7rem]">{mySeat.battlefield.filter((c) => !c.typeLine.toLowerCase().includes('land')).map((c) => (<PlaymatCard key={c.uid} card={c} anthem={myAnthem} isAttacker={attackers.includes(c.uid)} onTap={() => phase === 'Combat' && c.typeLine.toLowerCase().includes('creature') && !c.summoningSick ? setAttackers((p) => (p.includes(c.uid) ? p.filter((x) => x !== c.uid) : [...p, c.uid])) : updateSeat('p1', (s) => ({ ...s, battlefield: s.battlefield.map((b) => (b.uid === c.uid ? { ...b, tapped: !b.tapped } : b)) }))} onCounter={(d) => updateSeat('p1', (s) => ({ ...s, battlefield: s.battlefield.map((b) => (b.uid === c.uid ? { ...b, counters: b.counters + d } : b)) }))} onMove={(dest) => updateSeat('p1', (s) => ({ ...s, battlefield: s.battlefield.filter((b) => b.uid !== c.uid), [dest]: [...s[dest], c] }))} onInspect={() => setInspectCard(c)} />))}</div>
              <div className="flex flex-wrap gap-2 pt-1 border-t border-stone-800/80">{mySeat.battlefield.filter((c) => c.typeLine.toLowerCase().includes('land')).map((c) => (<PlaymatCard key={c.uid} card={c} anthem={myAnthem} onTap={() => updateSeat('p1', (s) => ({ ...s, battlefield: s.battlefield.map((b) => (b.uid === c.uid ? { ...b, tapped: !b.tapped } : b)) }))} onCounter={(d) => updateSeat('p1', (s) => ({ ...s, battlefield: s.battlefield.map((b) => (b.uid === c.uid ? { ...b, counters: b.counters + d } : b)) }))} onMove={(dest) => updateSeat('p1', (s) => ({ ...s, battlefield: s.battlefield.filter((b) => b.uid !== c.uid), [dest]: [...s[dest], c] }))} onInspect={() => setInspectCard(c)} />))}</div>
            </div>
          </div>

          <div className="pt-2 border-t border-stone-800">
            <div className="text-[11px] text-stone-400 mb-1.5">Your Hand ({mySeat.hand.length}) — Click a highlighted legal card to play, Right-click to inspect</div>
            <div className="flex flex-wrap gap-2">
              {mySeat.hand.map((c) => {
                const legal = canPlayCard(c, { isMyTurn: seats[activeSeatIdx]?.id === 'p1', hasPriority: seats[prioritySeatIdx]?.id === 'p1', phase, stackEmpty: stack.length === 0, landPlayed: mySeat.landPlayed, availableMana: openMana(mySeat) }).ok;
                return (
                  <div key={c.uid} onClick={() => playCardFromHand('p1', c)} onContextMenu={(e) => { e.preventDefault(); setInspectCard(c); }}
                    className={`w-24 h-32 rounded-xl overflow-hidden border-2 cursor-pointer transition-transform hover:-translate-y-2 ${legal ? 'border-emerald-400 shadow-lg shadow-emerald-500/20' : 'border-stone-700 opacity-75'}`}>
                    <img src={c.imageNormal} alt={c.name} className="w-full h-full object-cover" />
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {scryCards.length > 0 && (<div className="fixed inset-0 bg-black/80 flex items-center justify-center z-50 p-4"><div className="bg-stone-900 border border-amber-500/40 rounded-2xl p-4 max-w-md w-full space-y-3"><h3 className="font-bold text-amber-300">Scry 2 — Top or Bottom of Library</h3><div className="flex gap-3 justify-center">{scryCards.map((c) => (<div key={c.uid} className="text-center space-y-1.5"><img src={c.imageNormal} alt={c.name} className="w-28 rounded-lg" /><div className="flex gap-1 justify-center"><button onClick={() => setScryCards((p) => p.filter((x) => x.uid !== c.uid))} className="px-2 py-1 text-xs bg-emerald-600 rounded text-white">Keep Top</button><button onClick={() => { updateSeat('p1', (s) => ({ ...s, library: [...s.library.filter((x) => x.uid !== c.uid), c] })); setScryCards((p) => p.filter((x) => x.uid !== c.uid)); }} className="px-2 py-1 text-xs bg-stone-700 rounded text-stone-200">Bottom</button></div></div>))}</div></div></div>)}
      {inspectCard && (<div onClick={() => setInspectCard(null)} className="fixed inset-0 bg-black/80 flex items-center justify-center z-50 p-4"><div onClick={(e) => e.stopPropagation()} className="bg-stone-900 border border-amber-500/40 rounded-2xl p-4 max-w-sm w-full space-y-2 text-center"><img src={inspectCard.imageNormal} alt={inspectCard.name} className="w-60 mx-auto rounded-xl" /><div className="font-bold text-amber-300">{inspectCard.name}</div><p className="text-xs text-stone-300">{inspectCard.oracleText}</p></div></div>)}
      {zoneViewer && (<div onClick={() => setZoneViewer(null)} className="fixed inset-0 bg-black/80 flex items-center justify-center z-50 p-4"><div onClick={(e) => e.stopPropagation()} className="bg-stone-900 border border-stone-700 rounded-2xl p-4 max-w-xl w-full space-y-3"><h3 className="font-bold text-amber-300">{zoneViewer.title} ({zoneViewer.cards.length})</h3><div className="flex flex-wrap gap-2 max-h-80 overflow-y-auto">{zoneViewer.cards.map((c) => <img key={c.uid} src={c.imageNormal} alt={c.name} className="w-24 rounded-lg" />)}</div></div></div>)}
    </div>
  );
};
