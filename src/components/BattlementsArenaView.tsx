import React, { useState, useMemo } from 'react';
import { Swords, Shield, Play, RotateCcw, Plus, Minus, Crown, Users, Bot, Lock } from 'lucide-react';
import type { DeckRecord, InventoryCard, ScryfallCacheEntry } from '../db/ledgerDb';

interface BattlementsProps {
  decks: DeckRecord[];
  allInventory: InventoryCard[];
  cacheMap: Map<string, ScryfallCacheEntry>;
  isPatron: boolean;
  onOpenAccount: () => void;
}

interface SimCard {
  uid: string;
  name: string;
  cmc: number;
  typeLine: string;
  isLand: boolean;
  isCreature: boolean;
  isCommander: boolean;
  imageNormal: string;
  tapped?: boolean;
}

interface AiSeat {
  id: string;
  name: string;
  archetype: string;
  life: number;
  boardPower: number;
  lands: number;
  handCount: number;
  commanderTax: number;
}
export const BattlementsArenaView: React.FC<BattlementsProps> = ({
  decks, allInventory, cacheMap, isPatron, onOpenAccount,
}) => {
  const [mode, setMode] = useState<'crucible' | 'battlements'>('crucible');
  const [selectedDeckName, setSelectedDeckName] = useState<string>(decks[0]?.name || '');
  const [includeUpgrades, setIncludeUpgrades] = useState<boolean>(true);
   const [aiCount, setAiCount] = useState<1 | 2 | 3>(isPatron ? 3 : 2);

  const activeDeck = decks.find((d) => d.name === selectedDeckName) || decks[0];

  const resolvedDeckCards = useMemo<SimCard[]>(() => {
    if (!activeDeck) return [];
    const rows = allInventory.filter((c) => c.assignedDeck === activeDeck.name);
    const expanded: SimCard[] = [];
    rows.forEach((row) => {
      const effectiveName = includeUpgrades && row.plannedUpgrade?.targetName ? row.plannedUpgrade.targetName : row.name;
      const key = (effectiveName.split('//').at(0) || effectiveName).trim().toLowerCase();
      const meta = cacheMap.get(key);
      const count = Math.max(1, row.qty || 1);
      for (let i = 0; i < count; i++) {
        expanded.push({
          uid: `${row.id}-${i}-${effectiveName}`,
          name: meta?.displayName || effectiveName,
          cmc: meta?.cmc ?? 2,
          typeLine: meta?.typeLine || 'Spell',
          isLand: (meta?.typeLine || '').toLowerCase().includes('land'),
          isCreature: (meta?.typeLine || '').toLowerCase().includes('creature'),
          isCommander: row.role === 'Commander',
          imageNormal: (!includeUpgrades || !row.plannedUpgrade?.targetName ? row.customImageUrl : '') || meta?.imageNormal || '',
        });
      }
    });
    return expanded;
  }, [activeDeck, allInventory, cacheMap, includeUpgrades]);
  const [turn, setTurn] = useState(1);
  const [playerLife, setPlayerLife] = useState(40);
  const [commanderTax, setCommanderTax] = useState(0);
  const [commanderInZone, setCommanderInZone] = useState(true);
  const [landPlayedThisTurn, setLandPlayedThisTurn] = useState(false);
  const [library, setLibrary] = useState<SimCard[]>([]);
  const [hand, setHand] = useState<SimCard[]>([]);
  const [battlefield, setBattlefield] = useState<SimCard[]>([]);
  const [graveyard, setGraveyard] = useState<SimCard[]>([]);
  const [aiSeats, setAiSeats] = useState<AiSeat[]>([]);
  const [battleLog, setBattleLog] = useState<string[]>(['Select a deck and press "Start Drill" to enter the Sparring Crucible.']);

  const shuffle = (cards: SimCard[]) => {
    const arr = [...cards];
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  };

  const startSkirmish = (mulliganCount = 0) => {
    const cmdr = resolvedDeckCards.find((c) => c.isCommander);
    const ninetyNine = shuffle(resolvedDeckCards.filter((c) => !c.isCommander));
    const drawSize = Math.max(4, 7 - mulliganCount);
    setLibrary(ninetyNine.slice(drawSize));
    setHand(ninetyNine.slice(0, drawSize));
    setBattlefield([]);
    setGraveyard([]);
    setPlayerLife(40);
    setCommanderTax(0);
    setCommanderInZone(Boolean(cmdr));
    setLandPlayedThisTurn(false);
    setTurn(1);
    const pool: AiSeat[] = [
      { id: 'ai-1', name: 'Seat 2 • Azorius Warden', archetype: 'Control & Flyers', life: 40, boardPower: 0, lands: 0, handCount: 7, commanderTax: 0 },
      { id: 'ai-2', name: 'Seat 3 • Gruul Warlord', archetype: 'Ramp & Stompy', life: 40, boardPower: 0, lands: 0, handCount: 7, commanderTax: 0 },
      { id: 'ai-3', name: 'Seat 4 • Golgari Lich', archetype: 'Aristocrats Drain', life: 40, boardPower: 0, lands: 0, handCount: 7, commanderTax: 0 },
    ];
       setAiSeats(pool.slice(0, isPatron ? aiCount : Math.min(2, aiCount)));
    setBattleLog([`Turn 1: Drew ${drawSize} cards${includeUpgrades ? ' (Queued Upgrades Active)' : ''}. Self-contained simulation ready.`]);
  };
  const untappedLands = battlefield.filter((c) => c.isLand && !c.tapped).length;
  const cmdrCard = resolvedDeckCards.find((c) => c.isCommander);

  const playCardFromHand = (card: SimCard) => {
    if (card.isLand) {
      if (landPlayedThisTurn) { setBattleLog((l) => ['Already played a land this turn.', ...l]); return; }
      setHand((h) => h.filter((c) => c.uid !== card.uid));
      setBattlefield((b) => [...b, { ...card, tapped: false }]);
      setLandPlayedThisTurn(true);
      setBattleLog((l) => [`Played land: ${card.name}.`, ...l]);
      return;
    }
    if (untappedLands < card.cmc) { setBattleLog((l) => [`Need ${card.cmc} untapped mana for ${card.name} (${untappedLands} available).`, ...l]); return; }
    let toTap = card.cmc;
    setBattlefield((b) => [
      ...b.map((c) => { if (c.isLand && !c.tapped && toTap > 0) { toTap--; return { ...c, tapped: true }; } return c; }),
      { ...card, tapped: false },
    ]);
    setHand((h) => h.filter((c) => c.uid !== card.uid));
    setBattleLog((l) => [`Cast ${card.name} (${card.cmc} mana).`, ...l]);
  };

  const castCommander = () => {
    if (!cmdrCard || !commanderInZone) return;
    const cost = cmdrCard.cmc + commanderTax;
    if (untappedLands < cost) { setBattleLog((l) => [`Need ${cost} mana for Commander ${cmdrCard.name}.`, ...l]); return; }
    let toTap = cost;
    setBattlefield((b) => [
      ...b.map((c) => { if (c.isLand && !c.tapped && toTap > 0) { toTap--; return { ...c, tapped: true }; } return c; }),
      { ...cmdrCard, tapped: false },
    ]);
    setCommanderInZone(false);
    setCommanderTax((t) => t + 2);
    setBattleLog((l) => [`Summoned Commander ${cmdrCard.name} for ${cost} mana!`, ...l]);
  };
  const attackAi = (aiId: string) => {
    const attackers = battlefield.filter((c) => c.isCreature && !c.tapped);
    if (!attackers.length) { setBattleLog((l) => ['No untapped creatures to attack with.', ...l]); return; }
    const dmg = attackers.reduce((sum, c) => sum + Math.max(2, c.cmc), 0);
    setBattlefield((b) => b.map((c) => (c.isCreature && !c.tapped ? { ...c, tapped: true } : c)));
    setAiSeats((seats) => seats.map((s) => (s.id === aiId ? { ...s, life: Math.max(0, s.life - dmg) } : s)));
    setBattleLog((l) => [`Swung with ${attackers.length} creature(s) for ${dmg} combat damage!`, ...l]);
  };

  const passTurnToAi = () => {
    const nextTurn = turn + 1;
    let incomingDmg = 0;
    const summary: string[] = [];
    setAiSeats((seats) => seats.map((s) => {
      if (s.life <= 0) return s;
      const newLands = Math.min(10, s.lands + 1);
      const addedPower = s.archetype.includes('Gruul') ? Math.min(6, nextTurn) : Math.min(4, Math.ceil(nextTurn / 2));
      const swing = nextTurn >= 3 ? Math.max(2, Math.floor((s.boardPower + addedPower) / 2)) : 0;
      incomingDmg += swing;
      summary.push(`${s.name.split('•')[1]?.trim() || s.name}: +1 land, ${swing > 0 ? `swings for ${swing}` : 'holds mana'}`);
      return { ...s, lands: newLands, boardPower: s.boardPower + addedPower };
    }));
    setPlayerLife((lp) => Math.max(0, lp - incomingDmg));
    setBattlefield((b) => b.map((c) => ({ ...c, tapped: false })));
    setLandPlayedThisTurn(false);
    if (library.length > 0) {
      setHand((h) => [...h, library[0]]);
      setLibrary((lib) => lib.slice(1));
    }
    setTurn(nextTurn);
    setBattleLog((l) => [`Turn ${nextTurn}: Untapped & drew a card. AI actions: ${summary.join(' | ')}`, ...l]);
  };
  const [pvpPlayers, setPvpPlayers] = useState([
    { id: 'p1', name: 'Commander 1', life: 40, tax: 0, poison: 0 },
    { id: 'p2', name: 'Commander 2', life: 40, tax: 0, poison: 0 },
    { id: 'p3', name: 'Commander 3', life: 40, tax: 0, poison: 0 },
    { id: 'p4', name: 'Commander 4', life: 40, tax: 0, poison: 0 },
  ]);

  return (
    <div className="space-y-4">
      <div className="leather-panel rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-codex text-base font-bold text-[#F5C767] flex items-center gap-2"><Swords className="w-4 h-4" /> The Battlements &amp; Sparring Crucible</h2>
          <p className="text-xs text-[#B5A692]">Self-contained match testing — your physical Library and saved decks are never modified.</p>
        </div>
        <div className="flex gap-2 text-xs">
          <button type="button" onClick={() => setMode('crucible')} className={`px-3.5 py-2 rounded-xl font-bold flex items-center gap-1.5 cursor-pointer ${mode === 'crucible' ? 'arcane-active' : 'bg-[#14100E] text-[#B5A692]'}`}><Bot className="w-4 h-4" /> Sparring Crucible (vs. AI)</button>
          <button type="button" onClick={() => setMode('battlements')} className={`px-3.5 py-2 rounded-xl font-bold flex items-center gap-1.5 cursor-pointer ${mode === 'battlements' ? 'arcane-active' : 'bg-[#14100E] text-[#B5A692]'}`}><Users className="w-4 h-4" /> The Battlements (PvP Pod)</button>
        </div>
      </div>

      {mode === 'crucible' ? (
        <div className="space-y-4">
          <div className="leather-panel rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-2.5">
              <select value={activeDeck?.name || ''} onChange={(e) => setSelectedDeckName(e.target.value)} className="bg-[#14100E] border border-[#B5945B] rounded-xl px-3 py-1.5 font-codex font-bold text-[#F5C767] outline-none">
                {decks.map((d) => <option key={d.name} value={d.name}>{d.name} ({d.isSandbox ? 'Proving Grounds' : 'War Room'})</option>)}
              </select>
              <label className="flex items-center gap-1.5 bg-[#14100E] border border-[#4A3828] px-3 py-1.5 rounded-xl cursor-pointer">
                <input type="checkbox" checked={includeUpgrades} onChange={(e) => setIncludeUpgrades(e.target.checked)} />
                <span>Include Queued Upgrades</span>
              </label>
                           <div className="flex items-center gap-1 bg-[#14100E] border border-[#4A3828] p-1 rounded-xl">
                <button type="button" onClick={() => setAiCount(1)} className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer ${aiCount === 1 ? 'arcane-active' : 'text-[#B5A692]'}`}>1v1 (vs. 1 AI)</button>
                <button type="button" onClick={() => setAiCount(2)} className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer ${(aiCount === 2 || (!isPatron && aiCount === 3)) ? 'arcane-active' : 'text-[#B5A692]'}`}>3-Pod (vs. 2 AI)</button>
                {isPatron ? (
                  <button type="button" onClick={() => setAiCount(3)} className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer ${aiCount === 3 ? 'arcane-active' : 'text-[#B5A692]'}`}>4-Pod (vs. 3 AI)</button>
                ) : (
                  <button type="button" onClick={onOpenAccount} className="px-2.5 py-1 rounded-lg text-[#F5C767] inline-flex items-center gap-1 cursor-pointer"><Lock className="w-3 h-3" /> 4-Pod (Patron)</button>
                )}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => startSkirmish(0)} className="arcane-btn px-4 py-2 rounded-xl font-bold inline-flex items-center gap-1.5 cursor-pointer"><Play className="w-4 h-4" /> Start Drill</button>
              <button type="button" onClick={() => startSkirmish(1)} className="px-3 py-2 rounded-xl bg-[#14100E] border border-[#7C643E] text-[#F3EAD8] inline-flex items-center gap-1 cursor-pointer"><RotateCcw className="w-3.5 h-3.5" /> Mulligan (6)</button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {aiSeats.map((ai) => (
              <div key={ai.id} className="leather-panel rounded-xl p-3.5 flex items-center justify-between text-xs">
                <div>
                  <div className="font-codex font-bold text-[#F5C767]">{ai.name}</div>
                  <div className="text-[11px] text-[#B5A692]">{ai.archetype} • {ai.lands} Lands • Power {ai.boardPower}</div>
                </div>
                <div className="text-right space-y-1">
                  <div className="font-mono text-base font-bold text-rose-400">{ai.life} HP</div>
                  <button type="button" onClick={() => attackAi(ai.id)} className="px-2.5 py-1 rounded bg-[#281F18] hover:bg-[#3A2C21] border border-[#B5945B]/60 text-[10px] font-bold text-[#F5C767] cursor-pointer">Swing Here</button>
                </div>
              </div>
            ))}
          </div>

          <div className="leather-panel rounded-2xl p-4 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b brass-divider pb-2.5">
              <div className="flex items-center gap-3">
                <span className="font-codex font-bold text-sm text-[#F5C767]">Turn {turn}</span>
                <span className="px-2.5 py-1 rounded-lg bg-[#1E3A2F] text-[#8EE4B5] font-mono font-bold">Your Life: {playerLife}</span>
                <span className="px-2.5 py-1 rounded-lg bg-[#14100E] border border-[#4A3828] font-mono">Mana: {untappedLands}/{battlefield.filter((c) => c.isLand).length}</span>
                <span className="text-[#B5A692]">Library: {library.length} • Graveyard: {graveyard.length}</span>
              </div>
              <div className="flex items-center gap-2">
                {cmdrCard && commanderInZone && (
                  <button type="button" onClick={castCommander} className="px-3 py-1.5 rounded-lg bg-[#281F18] border border-[#F5C767] text-[#F5C767] font-bold inline-flex items-center gap-1 cursor-pointer"><Crown className="w-3.5 h-3.5" /> Cast {cmdrCard.name} ({cmdrCard.cmc + commanderTax})</button>
                )}
                <button type="button" onClick={passTurnToAi} className="arcane-btn px-4 py-1.5 rounded-lg font-bold cursor-pointer">End Turn → AI Pod</button>
              </div>
            </div>

            <div>
              <div className="text-[11px] font-codex uppercase text-[#B5A692] mb-1.5">Battlefield ({battlefield.length}) — Click Permanent to Tap/Untap</div>
              <div className="flex flex-wrap gap-2 min-h-[48px] bg-[#120E0B] p-2.5 rounded-xl border border-[#3A2D22]">
                {battlefield.length === 0 ? <span className="text-[#7C643E]">No permanents on battlefield yet.</span> : battlefield.map((c) => (
                  <button key={c.uid} type="button" onClick={() => setBattlefield((b) => b.map((x) => (x.uid === c.uid ? { ...x, tapped: !x.tapped } : x)))} className={`px-2.5 py-1.5 rounded-lg border text-left transition cursor-pointer ${c.tapped ? 'bg-[#1A1410] border-[#4A3828] opacity-60 rotate-2' : 'bg-[#241B17] border-[#B5945B] text-[#F3EAD8]'}`}>
                    <div className="font-semibold">{c.name}</div>
                    <div className="text-[10px] text-[#B5A692]">{c.isLand ? 'Land' : `CMC ${c.cmc}`} • {c.tapped ? 'Tapped' : 'Ready'}</div>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="text-[11px] font-codex uppercase text-[#B5A692] mb-1.5">Your Hand ({hand.length}) — Click Card to Play / Cast</div>
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
                {hand.map((c) => (
                  <button key={c.uid} type="button" onClick={() => playCardFromHand(c)} className="bg-[#16110E] hover:bg-[#241B17] border border-[#4A3828] hover:border-[#F5C767] rounded-xl p-2 text-left transition cursor-pointer">
                    {c.imageNormal && <img src={c.imageNormal} alt={c.name} className="w-full h-28 object-cover rounded-lg mb-1.5" />}
                    <div className="font-semibold text-[#F3EAD8] line-clamp-1">{c.name}</div>
                    <div className="text-[10px] text-[#F5C767]">{c.isLand ? 'Play Land (0)' : `Cast (${c.cmc} Mana)`}</div>
                  </button>
                ))}
              </div>
            </div>

            <div className="bg-[#120E0B] border border-[#3A2D22] rounded-xl p-2.5 max-h-24 overflow-y-auto space-y-1 text-[11px] text-[#B5A692] font-mono">
              {battleLog.map((line, i) => <div key={i}>{line}</div>)}
            </div>
          </div>
        </div>
      ) : (
        <div className="leather-panel rounded-2xl p-5 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b brass-divider pb-3">
            <div>
              <h3 className="font-codex text-sm font-bold text-[#F5C767] flex items-center gap-1.5"><Shield className="w-4 h-4" /> The Battlements — Unrestricted PvP Tabletop Pod ({pvpPlayers.length} Commanders)</h3>
              <p className="text-[11px] text-[#B5A692]">No player-count cap — add seats for 2-player duels up to 8+ player Kingdom/Emperor pods.</p>
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={() => setPvpPlayers((p) => [...p, { id: `p${Date.now()}`, name: `Commander ${p.length + 1}`, life: 40, tax: 0, poison: 0 }])} className="arcane-btn px-3 py-1.5 rounded-xl font-bold inline-flex items-center gap-1 cursor-pointer"><Plus className="w-3.5 h-3.5" /> Add Commander Seat</button>
                        <button type="button" onClick={() => setPvpPlayers((p) => p.map((x) => ({ ...x, life: 40, tax: 0, poison: 0 })))} className="px-3 py-1.5 rounded-xl bg-[#14100E] border border-[#7C643E] text-[#F3EAD8] cursor-pointer">Reset Pod (40 HP)</button>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {pvpPlayers.map((p, idx) => (
              <div key={p.id} className="bg-[#16110E] border border-[#4A3828] rounded-xl p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <input type="text" value={p.name} onChange={(e) => setPvpPlayers((list) => list.map((x) => (x.id === p.id ? { ...x, name: e.target.value } : x)))} className="bg-transparent font-codex font-bold text-[#F5C767] outline-none border-b border-[#4A3828] w-full" />
                  {pvpPlayers.length > 2 && <button type="button" onClick={() => setPvpPlayers((list) => list.filter((x) => x.id !== p.id))} className="text-rose-400 text-[10px] cursor-pointer">Remove</button>}
                </div>
                <div className="flex items-center justify-between bg-[#120E0B] rounded-lg p-2">
                  <button type="button" onClick={() => setPvpPlayers((list) => list.map((x) => (x.id === p.id ? { ...x, life: x.life - 1 } : x)))} className="p-1.5 rounded bg-[#241B17] text-rose-400 cursor-pointer"><Minus className="w-3.5 h-3.5" /></button>
                  <span className="font-mono text-2xl font-bold text-[#F3EAD8]">{p.life}</span>
                  <button type="button" onClick={() => setPvpPlayers((list) => list.map((x) => (x.id === p.id ? { ...x, life: x.life + 1 } : x)))} className="p-1.5 rounded bg-[#241B17] text-[#8EE4B5] cursor-pointer"><Plus className="w-3.5 h-3.5" /></button>
                </div>
                <div className="flex items-center justify-between text-[11px] text-[#B5A692]">
                  <span>Seat #{idx + 1} • Tax: +{p.tax}</span>
                  <button type="button" onClick={() => setPvpPlayers((list) => list.map((x) => (x.id === p.id ? { ...x, tax: x.tax + 2 } : x)))} className="px-2 py-0.5 rounded bg-[#241B17] border border-[#4A3828] text-[#F5C767] cursor-pointer">+2 Tax</button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
