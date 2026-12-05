import React, { useState, useEffect, useRef } from 'react';
import { Swords, Crown, Users, Bot, Shuffle } from 'lucide-react';
import type { DeckRecord, InventoryCard, ScryfallCacheEntry } from '../db/ledgerDb';
import { OFFICIAL_PRECONS, fetchPreconCards, type PreconOption } from '../sim/preconDecks';
import { OpeningHandOverlay } from './OpeningHandOverlay';
import {
  type TurnPhase, type TableCard, type StackItem, canPlayCard, canPayManaCost, getCardManaOutput, getCardManaUnits,
  entersTapped, getAnthemBonus, pickFairestAttackTarget, canCreatureAttack,
  canCreatureTapAbility, canBlockAttacker, getKeywords, resolveCombatMath, hasAnyLegalPlay,
  getEquipmentBonus, getEffectiveStats, tapManaForCost, getTargetSpec, getLegalTargets,
  selectBestAiTarget, applyStateBasedActions, resolveAbilityEffect, parseCardAbilities, canActivateAbility,
} from '../sim/mtgRulesEngine';

interface BattlementsProps {
  decks: DeckRecord[]; allInventory: InventoryCard[]; cacheMap: Map<string, ScryfallCacheEntry>; isPatron: boolean; onOpenAccount: () => void;
}

const MTG_CARD_BACK = ['https:/', 'cards.scryfall.io/normal/back/0/0/0aeebaf5-8c7d-4636-9e82-8c27447861f7.jpg'].join('/');
const COMMON_CREATURE_TYPES = ['Angel', 'Beast', 'Bird', 'Demon', 'Dinosaur', 'Dragon', 'Druid', 'Elf', 'Goblin', 'Human', 'Knight', 'Merfolk', 'Pirate', 'Rogue', 'Shaman', 'Soldier', 'Spirit', 'Vampire', 'Warrior', 'Wizard', 'Zombie'];
const MANA_COLORS = ['W', 'U', 'B', 'R', 'G'];
const fallbackCardImage = (event: React.SyntheticEvent<HTMLImageElement>) => {
  event.currentTarget.onerror = null;
  event.currentTarget.src = MTG_CARD_BACK;
};

const PlaymatCard: React.FC<{
  card: TableCard; anthem: { power: number; toughness: number }; isAttacker?: boolean; isBlocker?: boolean;
  combatAnim?: 'lunge' | 'recoil'; compact?: boolean; onTap?: () => void;
  onCounter?: (delta: number) => void; onMove?: (dest: 'graveyard' | 'exile') => void;
  onInspect?: (card: TableCard | null) => void; onEquip?: (card: TableCard) => void; onActivate?: (card: TableCard) => void; equipActive?: boolean;
  equipmentBonus?: { power: number; toughness: number }; battlefield?: TableCard[]; currentTurn?: number;
  attackerTarget?: string; blockerTarget?: string; blockedBy?: string; selectedBlocker?: boolean; combatText?: string;
}> = ({ card, isAttacker, isBlocker, combatAnim, compact, onTap, onCounter, onMove, onInspect, onEquip, onActivate, equipActive, battlefield = [], currentTurn, attackerTarget, blockerTarget, blockedBy, selectedBlocker, combatText }) => {
  const isCreature = card.typeLine.toLowerCase().includes('creature');
  const effectiveStats = getEffectiveStats(card, battlefield);
  const effP = isCreature ? effectiveStats.power : card.power;
  const effT = isCreature ? effectiveStats.toughness : card.toughness;
  const sick = isCreature && (card.summoningSick || (currentTurn !== undefined && card.enteredTurn === currentTurn)) && !getKeywords(card, battlefield).haste;
  return (
    <div onClick={onTap} onMouseEnter={() => onInspect?.(card)} onMouseLeave={() => onInspect?.(null)} className={`relative group ${compact ? 'w-24 h-16' : 'w-32 h-20'} rounded-lg overflow-hidden brass-riveted-frame transition-all duration-200 cursor-pointer select-none bg-stone-950 ${equipActive ? 'ring-2 ring-violet-400' : ''} ${selectedBlocker ? 'ring-2 ring-sky-400 border-sky-300' : ''} ${card.tapped ? 'rotate-12 opacity-80 translate-y-0.5' : ''} ${isAttacker ? 'ring-2 ring-red-500 border-red-400 -translate-y-1.5' : isBlocker ? 'ring-2 ring-emerald-400 border-emerald-300' : sick ? 'border-sky-400/70' : ''} ${combatAnim === 'lunge' ? 'animate-combat-lunge' : combatAnim === 'recoil' ? 'animate-combat-recoil' : ''}`}>
      <img src={card.imageNormal || MTG_CARD_BACK} alt={card.name} onError={fallbackCardImage} className="w-full h-full object-cover object-[50%_24%]" />
      <div className="absolute inset-0 bg-gradient-to-t from-stone-950/90 via-transparent to-stone-950/35" />
      {card.isFoil && <div className="absolute inset-0 foil-auto-sweep pointer-events-none" />}
      <div className="absolute bottom-0.5 left-1 right-8 text-[9px] font-bold text-amber-100 truncate drop-shadow">{card.name}</div>
      {sick && <span className="absolute top-0.5 right-0.5 px-1 text-[8px] font-bold rounded bg-sky-950/90 text-sky-300 border border-sky-400/50">ZZZ</span>}
      {isAttacker && attackerTarget && <span className="absolute top-0.5 left-0.5 px-1 text-[8px] font-bold rounded bg-red-950/95 text-red-200 border border-red-400/70">⚔ {attackerTarget}</span>}
      {blockerTarget && <span className="absolute top-0.5 left-0.5 px-1 text-[8px] font-bold rounded bg-sky-950/95 text-sky-200 border border-sky-400/70 truncate max-w-full">🛡 Blocking {blockerTarget}</span>}
      {blockedBy && <span className="absolute top-0.5 left-0.5 px-1 text-[8px] font-bold rounded bg-emerald-950/95 text-emerald-200 border border-emerald-400/70 truncate max-w-full">Blocked by {blockedBy}</span>}
      {selectedBlocker && <span className="absolute bottom-4 left-0.5 px-1 text-[8px] font-bold rounded bg-sky-950/95 text-sky-200 border border-sky-400/70">Selected Blocker</span>}
      {combatText && <span className="absolute inset-0 flex items-center justify-center bg-red-950/45 text-red-100 text-xs font-black animate-float-up pointer-events-none">{combatText}</span>}
      {card.counters !== 0 && <span className="absolute top-0.5 left-0.5 px-1 text-[9px] font-bold rounded bg-amber-950/95 text-amber-300 border border-amber-500/60">{card.counters > 0 ? `+${card.counters}/+${card.counters}` : `${card.counters}/${card.counters}`}</span>}
      {isCreature && <span className="absolute bottom-0.5 right-0.5 px-1.5 text-[10px] font-black rounded brass-plaque-badge text-amber-200">{effP}|{effT}</span>}
      {onCounter && onMove && (
        <div onClick={(e) => e.stopPropagation()} className="hidden group-hover:flex absolute top-0 left-0 right-0 justify-center gap-1 bg-stone-950/95 border-b border-amber-500/40 py-0.5 z-20">
          <button onClick={() => onCounter(1)} className="text-[9px] text-emerald-400 font-bold">+1</button>
          <button onClick={() => onCounter(-1)} className="text-[9px] text-amber-400 font-bold">-1</button>
          <button onClick={() => onMove('graveyard')} className="text-[9px] text-stone-300">GY</button>
          <button onClick={() => onMove('exile')} className="text-[9px] text-purple-300">EX</button>
          {onEquip && card.typeLine.toLowerCase().includes('equipment') && <button onClick={() => onEquip(card)} className="text-[9px] text-violet-300 font-bold">EQ</button>}
          {onActivate && parseCardAbilities(card.oracleText).some((ability) => ability.kind === 'activated') && <button onClick={() => onActivate(card)} className="text-[9px] text-sky-300 font-bold">ACT</button>}
        </div>
      )}
    </div>
  );
};

interface SeatState {
  id: string; name: string; isHuman: boolean; precon?: PreconOption; life: number; commanderTax: number; landPlayed: boolean;
  library: TableCard[]; hand: TableCard[]; battlefield: TableCard[]; graveyard: TableCard[]; exile: TableCard[]; commandZone: TableCard[];
  manaPool: Record<string, number>;
  commanderDamageBySource?: Record<string, number>; hasLost?: boolean;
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
  const [attackers, setAttackers] = useState<Record<string, string>>({});
  const [blockers, setBlockers] = useState<Record<string, string[]>>({});
  const [selectedAtkUid, setSelectedAtkUid] = useState<string | null>(null);
  const [selectedBlockerUid, setSelectedBlockerUid] = useState<string | null>(null);
  const [attackTargetId, setAttackTargetId] = useState<string>('');
  const [combatAnims, setCombatAnims] = useState<Record<string, 'lunge' | 'recoil'>>({});
  const [combatText, setCombatText] = useState<Record<string, string>>({});
  const [dmgPopups, setDmgPopups] = useState<Record<string, number>>({});
  const [cmdDamage, setCmdDamage] = useState<Record<string, number>>({});
  const [scryCards, setScryCards] = useState<TableCard[]>([]);
  const [zoneViewer, setZoneViewer] = useState<{ title: string; cards: TableCard[] } | null>(null);
  const [gameLog, setGameLog] = useState<Array<{ id: string; text: string; img?: string; isPhase?: boolean }>>([]);
  const [openingOverlay, setOpeningOverlay] = useState(false);
  const [podSize, setPodSize] = useState<3 | 4>(4);
  const [mulliganCount, setMulliganCount] = useState(0);
  const [mulliganBottomsLeft, setMulliganBottomsLeft] = useState(0);
  const [canMulligan, setCanMulligan] = useState(true);
  const [draggedCard, setDraggedCard] = useState<TableCard | null>(null);
  const [autoPassEnabled, setAutoPassEnabled] = useState(false);
  const [menuOpen, setMenuOpen] = useState<'actions' | 'more' | null>(null);
  const [combatAnimationsEnabled, setCombatAnimationsEnabled] = useState(true);
  const [chronicleExpanded, setChronicleExpanded] = useState(false);
  const [hoveredCard, setHoveredCard] = useState<TableCard | null>(null);
  const [equipSourceUid, setEquipSourceUid] = useState<string | null>(null);
  const [pendingSpellTarget, setPendingSpellTarget] = useState<{ seatId: string; card: TableCard; fromCommand: boolean; allowZero: boolean } | null>(null);
  const [stackPasses, setStackPasses] = useState<string[]>([]);
  const [attackerTargets, setAttackerTargets] = useState<Record<string, string>>({});
  const [declareBlockersStep, setDeclareBlockersStep] = useState(false);
  const [commanderDamageBySource, setCommanderDamageBySource] = useState<Record<string, Record<string, number>>>({});
  const [commanderReplacement, setCommanderReplacement] = useState<{ seatId: string; card: TableCard; destination: 'graveyard' | 'exile' } | null>(null);
  const [pendingAsEnters, setPendingAsEnters] = useState<{ seatId: string; card: TableCard; choice: 'creatureType' | 'color' } | null>(null);
  const [asEntersValue, setAsEntersValue] = useState('');
  const [customCreatureType, setCustomCreatureType] = useState('');
  const [pendingManaChoice, setPendingManaChoice] = useState<{ seatId: string; sourceUid: string; colors: string[]; amount: number } | null>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const combatResolutionRef = useRef(false);
  const blockersRef = useRef(blockers);
  const setBlockerAssignments = (next: Record<string, string[]>) => {
    blockersRef.current = next;
    setBlockers(next);
  };

  const addLog = (text: string, img?: string, isPhase = false) => setGameLog((p) => [{ id: `${Date.now()}-${Math.random()}`, text, img, isPhase }, ...p.slice(0, 69)]);
  const shuffle = (arr: TableCard[]) => {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  };
  const isManaSource = (card: TableCard) => /\bland\b/i.test(card.typeLine) || /\badd\s*(?:\{|(?:one|a|two|three)\s+mana)/i.test(card.oracleText);
  const getManaSources = (seat?: SeatState) => [
    ...(seat?.battlefield || []).filter((card) => !card.tapped && isManaSource(card)).flatMap(getCardManaUnits),
    ...Object.entries(seat?.manaPool || {}).flatMap(([color, count]) => Array.from({ length: count }, () => [color])),
  ];
  const getUntappedManaCards = (seat?: SeatState) => (seat?.battlefield || []).filter((card) => !card.tapped && isManaSource(card));
  const openMana = (seat?: SeatState) => getManaSources(seat).length;
  const assignBlocker = (attackerUid: string, blockerUid: string) => {
    const previous = blockersRef.current;
    const assignedToAttacker = previous[attackerUid] || [];
    if (assignedToAttacker.includes(blockerUid)) {
      setBlockerAssignments({ ...previous, [attackerUid]: assignedToAttacker.filter((uid) => uid !== blockerUid) });
      return;
    }
    const next = Object.fromEntries(Object.entries(previous).map(([uid, assigned]) => [uid, assigned.filter((candidate) => candidate !== blockerUid)]));
    next[attackerUid] = [...(next[attackerUid] || []), blockerUid];
    setBlockerAssignments(next);
  };
  const manaPoolCards = (seat?: SeatState): TableCard[] => Object.entries(seat?.manaPool || {}).flatMap(([color, count]) =>
    Array.from({ length: count }, (_, index) => ({
      uid: `pool:${color}:${index}`, name: `${color} mana`, manaCost: '', cmc: 0, typeLine: 'Mana', oracleText: `{T}: Add {${color}}`,
      imageNormal: MTG_CARD_BACK, power: 0, toughness: 0, counters: 0, tapped: false, summoningSick: false, isCommander: false, ownerId: seat?.id || 'p1',
    })),
  );
  const getPaidSources = (seat: SeatState, manaCost: string, extraTax = 0, cmc = 0) =>
    tapManaForCost([...getUntappedManaCards(seat), ...manaPoolCards(seat)], manaCost, extraTax, cmc);
  const payManaSources = (seatId: string, paidSources: TableCard[]) => updateSeat(seatId, (seat) => ({
    ...seat,
    battlefield: seat.battlefield.map((card) => paidSources.some((source) => source.uid === card.uid) ? { ...card, tapped: true } : card),
    manaPool: paidSources.filter((source) => source.uid.startsWith('pool:')).reduce((pool, source) => {
      const color = source.uid.split(':')[1];
      pool[color] = Math.max(0, (pool[color] || 0) - 1);
      return pool;
    }, { ...seat.manaPool }),
  }));
  useEffect(() => {
    if (!menuOpen) return;
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (!toolbarRef.current?.contains(event.target as Node)) setMenuOpen(null);
    };
    document.addEventListener('pointerdown', closeOnOutsideClick);
    return () => document.removeEventListener('pointerdown', closeOnOutsideClick);
  }, [menuOpen]);
  const startMatch = async () => {
    setLoadingMatch(true); setStarted(true); setOpeningOverlay(true);
    const activeDeck = decks.find((d) => d.name === selectedDeckName) || decks[0];
    const myCards: TableCard[] = [];
    if (activeDeck) {
      allInventory.filter((c) => c.assignedDeck === activeDeck.name).forEach((row) => {
        const key = (row.name.split('//').at(0) || row.name).trim().toLowerCase();
        const meta = cacheMap.get(key);
        for (let i = 0; i < Math.max(1, row.qty || 1); i++) {
          myCards.push({
            uid: `me-${row.id}-${i}`, name: meta?.displayName || row.name, manaCost: meta?.manaCost || '', cmc: meta?.cmc ?? 2,
            typeLine: meta?.typeLine || 'Spell', oracleText: meta?.oracleText || '', imageNormal: row.customImageUrl || meta?.imageLarge || meta?.imageNormal || MTG_CARD_BACK,
            power: Number(meta?.power) || 2, toughness: Number(meta?.toughness) || 2, counters: 0, tapped: false, summoningSick: true, isCommander: row.role === 'Commander', ownerId: 'p1',
            isFoil: Boolean((row as unknown as { isFoil?: boolean; foil?: boolean }).isFoil || (row as unknown as { foil?: boolean }).foil),
          });
        }
      });
    }
    if (myCards.length === 0) {
      const fb = await fetchPreconCards(OFFICIAL_PRECONS[3]);
      fb.forEach((c: any, i: number) => myCards.push({ uid: `me-fb-${i}-${c.id}`, name: c.name, manaCost: c.mana_cost || c.card_faces?.[0]?.mana_cost || '', cmc: c.cmc ?? 2, typeLine: c.type_line || c.card_faces?.[0]?.type_line || 'Spell', oracleText: c.oracle_text || c.card_faces?.[0]?.oracle_text || '', imageNormal: c.image_uris?.large || c.image_uris?.normal || c.card_faces?.[0]?.image_uris?.large || c.card_faces?.[0]?.image_uris?.normal || MTG_CARD_BACK, power: Number(c.power) || 2, toughness: Number(c.toughness) || 2, counters: 0, tapped: false, summoningSick: true, enteredTurn: undefined, isCommander: i === 0, ownerId: 'p1', colors: c.colors || [], isFoil: i % 5 === 0 }));
    }
    const myCmd = myCards.filter((c) => c.isCommander);
    const myLib = shuffle(myCards.filter((c) => !c.isCommander));
    const newSeats: SeatState[] = [{ id: 'p1', name: activeDeck?.name || 'You', isHuman: true, life: 40, commanderTax: 0, landPlayed: false, library: myLib.slice(7), hand: myLib.slice(0, 7), battlefield: [], graveyard: [], exile: [], commandZone: myCmd, commanderDamageBySource: {}, manaPool: {} }];
    setSeats([...newSeats]);
    for (let idx = 0; idx < podSize - 1; idx++) {
      await new Promise((r) => setTimeout(r, 120));
      const precon = OFFICIAL_PRECONS.find((p) => p.id === aiOpponents[idx]) || OFFICIAL_PRECONS[idx];
      const raw = await fetchPreconCards(precon);
      const cards: TableCard[] = raw.map((c: any, i: number) => ({ uid: `ai-${idx}-${i}-${c.id}`, name: c.name, manaCost: c.mana_cost || c.card_faces?.[0]?.mana_cost || '', cmc: c.cmc ?? 2, typeLine: c.type_line || c.card_faces?.[0]?.type_line || 'Spell', oracleText: c.oracle_text || c.card_faces?.[0]?.oracle_text || '', imageNormal: c.image_uris?.large || c.image_uris?.normal || c.card_faces?.[0]?.image_uris?.large || c.card_faces?.[0]?.image_uris?.normal || MTG_CARD_BACK, power: Number(c.power) || 2, toughness: Number(c.toughness) || 2, counters: 0, tapped: false, summoningSick: true, enteredTurn: undefined, isCommander: i === 0, ownerId: `ai-${idx}`, colors: c.colors || [] }));
      const cmd = cards.slice(0, 1), lib = shuffle(cards.slice(1));
      newSeats.push({ id: `ai-${idx}`, name: `${precon.commander.split(',')[0]} (${simMode === 'ai' ? 'AI' : `Seat ${idx + 2}`})`, isHuman: simMode === 'pvp', precon, life: 40, commanderTax: 0, landPlayed: false, library: lib.slice(7), hand: lib.slice(0, 7), battlefield: [], graveyard: [], exile: [], commandZone: cmd, commanderDamageBySource: {}, manaPool: {} });
      setSeats([...newSeats]);
    }
    const firstIdx = Math.floor(Math.random() * newSeats.length);
    setActiveSeatIdx(firstIdx); setPrioritySeatIdx(firstIdx); setPhase('Main 1'); setTurnNumber(1);
    setStack([]); setAttackers({}); setBlockerAssignments({}); setAttackTargetId('ai-0');
    setMulliganCount(0); setMulliganBottomsLeft(0); setCanMulligan(true);
    setGameLog([{ id: 'init', text: `${newSeats[firstIdx].name} won the roll and goes first!`, isPhase: true }]);
    setLoadingMatch(false);
  };

  const updateSeat = (seatId: string, fn: (s: SeatState) => SeatState) => setSeats((prev) => prev.map((s) => (s.id === seatId ? fn(s) : s)));
  const produceMana = (seatId: string, source: TableCard, color: string, amount = 1) => {
    updateSeat(seatId, (seat) => ({
      ...seat,
      battlefield: seat.battlefield.map((card) => card.uid === source.uid ? { ...card, tapped: true } : card),
      manaPool: { ...seat.manaPool, [color]: (seat.manaPool[color] || 0) + amount },
    }));
    addLog(`${source.name} added ${amount > 1 ? `${amount} ` : ''}{${color}}`);
  };
  const activateManaSource = (seatId: string, source: TableCard) => {
    if (seats[prioritySeatIdx]?.id !== seatId) {
      addLog(`${seats.find((seat) => seat.id === seatId)?.name || 'Player'} needs priority to activate a mana ability`);
      return;
    }
    if (source.tapped) {
      updateSeat(seatId, (seat) => ({ ...seat, battlefield: seat.battlefield.map((card) => card.uid === source.uid ? { ...card, tapped: false } : card) }));
      return;
    }
    const units = getCardManaUnits(source);
    if (units.length === 0) return;
    const choicesByUnit = units.map((unit) => unit.includes('ANY') ? MANA_COLORS : unit);
    if (choicesByUnit.every((choices) => choices.length === 1)) {
      updateSeat(seatId, (seat) => ({
        ...seat,
        battlefield: seat.battlefield.map((card) => card.uid === source.uid ? { ...card, tapped: true } : card),
        manaPool: choicesByUnit.reduce((pool, choices) => ({ ...pool, [choices[0]]: (pool[choices[0]] || 0) + 1 }), { ...seat.manaPool }),
      }));
      choicesByUnit.forEach((choices) => addLog(`${source.name} added {${choices[0]}}`));
      return;
    }
    const colors = Array.from(new Set(choicesByUnit.flat()));
    setPendingManaChoice({ seatId, sourceUid: source.uid, colors, amount: units.length });
  };
  const drawCards = (seatId: string, count = 1) => updateSeat(seatId, (s) => ({ ...s, hand: [...s.hand, ...s.library.slice(0, count)], library: s.library.slice(count) }));
  const millCards = (seatId: string, count = 1) => updateSeat(seatId, (s) => ({ ...s, graveyard: [...s.graveyard, ...s.library.slice(0, count)], library: s.library.slice(count) }));
    const createToken = (seatId: string, name = 'Soldier Token', pt: [number, number] = [1, 1] as [number, number]) => updateSeat(seatId, (s) => ({
    ...s, battlefield: [...s.battlefield, { uid: `tok-${Date.now()}-${Math.random()}`, name, manaCost: '', cmc: 0, typeLine: 'Token Creature', oracleText: '', imageNormal: MTG_CARD_BACK, power: pt[0], toughness: pt[1], counters: 0, tapped: false, summoningSick: true, enteredTurn: turnNumber, isCommander: false, isToken: true, ownerId: seatId }],
  }));

  const mySeat = seats[0];
  const toRulesState = () => ({
    players: seats.map((seat) => ({
      id: seat.id, life: seat.life, commanderDamageBySource: commanderDamageBySource[seat.id] || {},
      hasLost: seat.hasLost, battlefield: seat.battlefield, graveyard: seat.graveyard,
      exile: seat.exile, hand: seat.hand, library: seat.library,
    })),
    activePlayerId: seats[activeSeatIdx]?.id || 'p1',
    turnNumber,
    stack,
    commandZone: Object.fromEntries(seats.map((seat) => [seat.id, seat.commandZone])),
  });
  const hasLegalTargetForText = (oracleText: string) => {
    const spec = getTargetSpec(oracleText, 'p1');
    if (!spec) return true;
    return getLegalTargets(toRulesState(), { ...spec, sourceControllerId: 'p1' }).length > 0 || Boolean(spec.allowZero);
  };
  const chooseAiCreatureType = (seat: SeatState) => {
    const counts: Record<string, number> = {};
    [...seat.hand, ...seat.library, ...seat.battlefield].forEach((card) => {
      if (!/creature/i.test(card.typeLine)) return;
      const subtypes = card.typeLine.split(/[—–-]/).slice(1).join(' ').split(/\s+/).filter(Boolean);
      subtypes.forEach((subtype) => { counts[subtype] = (counts[subtype] || 0) + 1; });
    });
    return Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] || 'Human';
  };
  const chooseAiColor = (seat: SeatState) => {
    const counts: Record<string, number> = {};
    [...seat.hand, ...seat.library, ...seat.battlefield].forEach((card) => {
      const colors = card.colors?.length ? card.colors : Array.from(new Set(card.manaCost.match(/[WUBRG]/g) || []));
      colors.forEach((color) => { counts[color.toUpperCase()] = (counts[color.toUpperCase()] || 0) + 1; });
    });
    return MANA_COLORS.slice().sort((a, b) => (counts[b] || 0) - (counts[a] || 0))[0];
  };
  const takeLondonMulligan = () => {
    if (!mySeat || !canMulligan || mulliganBottomsLeft > 0) return;
    const bottomsNeeded = mulliganCount, combined = shuffle([...mySeat.library, ...mySeat.hand]);
    updateSeat('p1', (s) => ({ ...s, hand: combined.slice(0, 7), library: combined.slice(7) }));
    setMulliganCount((c) => c + 1); setMulliganBottomsLeft(bottomsNeeded);
  };
  const bottomCardFromHand = (card: TableCard) => {
    if (mulliganBottomsLeft <= 0) return;
    updateSeat('p1', (s) => ({ ...s, hand: s.hand.filter((c) => c.uid !== card.uid), library: [...s.library, card] }));
    setMulliganBottomsLeft((l) => l - 1);
  };
  const activateEquip = (equipment: TableCard) => {
    const seat = mySeat;
    if (!seat) return;
    if ((phase !== 'Main 1' && phase !== 'Main 2') || seats[activeSeatIdx]?.id !== 'p1'
      || seats[prioritySeatIdx]?.id !== 'p1' || stack.length > 0) {
      addLog('Equip can only be activated at sorcery speed');
      return;
    }
    const equipCost = equipment.oracleText.match(/\bequip\s+(\{[^}]+\}|\d+)/i)?.[1];
    const cost = equipCost ? /^\d+$/.test(equipCost) ? `{${equipCost}}` : equipCost : '';
    const costCard = { ...equipment, manaCost: cost };
    const pay = canPayManaCost(costCard.manaCost, getManaSources(seat), 0, costCard.cmc);
    if (!pay.ok) {
      addLog(`Cannot equip ${equipment.name}: ${pay.reason}`);
      return;
    }
    const sources = getPaidSources(seat, costCard.manaCost);
    payManaSources('p1', sources);
    setEquipSourceUid(equipment.uid);
    addLog(`Choose a creature to equip ${equipment.name}`);
  };
  const activateCardAbility = (source: TableCard) => {
    if (!mySeat || seats[prioritySeatIdx]?.id !== 'p1') return;
    const abilities = parseCardAbilities(source.oracleText).filter((ability) => ability.kind === 'activated');
    const ability = abilities.find((candidate) =>
      canActivateAbility(
        source,
        candidate,
        [...getUntappedManaCards(mySeat), ...manaPoolCards(mySeat)].filter((card) => card.uid !== source.uid),
        turnNumber,
        mySeat.battlefield,
      ).ok,
    );
    if (!ability) {
      addLog(`No legal activated ability on ${source.name}`);
      return;
    }
    const manaCost = (ability.cost?.match(/\{[^}]+\}/g) || []).filter((pip) => !/^\{[TQ]\}$/i.test(pip)).join('');
    const manaSources = [...getUntappedManaCards(mySeat), ...manaPoolCards(mySeat)].filter((card) => card.uid !== source.uid);
    const paidSources = tapManaForCost(manaSources, manaCost);
    payManaSources('p1', paidSources);
    const sacrificesSource = /sacrifice (?:this|~)/i.test(ability.cost || '');
    updateSeat('p1', (seat) => ({
      ...seat,
      battlefield: seat.battlefield
        .filter((card) => !(sacrificesSource && card.uid === source.uid))
        .map((card) => card.uid === source.uid && /\{T\}/i.test(ability.cost || '')
          ? { ...card, tapped: true }
          : paidSources.some((manaSource) => manaSource.uid === card.uid) ? { ...card, tapped: true } : card),
      graveyard: sacrificesSource ? [...seat.graveyard, source] : seat.graveyard,
    }));
    setStack((previous) => [{
      id: `ability-${Date.now()}-${Math.random()}`, card: source, controllerId: 'p1',
      controllerName: mySeat.name, abilityText: ability.effect, isAbility: true,
    }, ...previous]);
    setStackPasses([]);
    setPrioritySeatIdx((prioritySeatIdx + 1) % seats.length);
    addLog(`${source.name} ability activated`);
  };
  const handleOwnedPermanentClick = (card: TableCard) => {
    const humanTurn = seats[activeSeatIdx]?.id === 'p1';
    if (equipSourceUid && /creature/i.test(card.typeLine)) {
      updateSeat('p1', (seat) => ({ ...seat, battlefield: seat.battlefield.map((permanent) => permanent.uid === equipSourceUid ? { ...permanent, attachedToUid: card.uid } : permanent) }));
      setEquipSourceUid(null);
      addLog(`${mySeat?.battlefield.find((permanent) => permanent.uid === equipSourceUid)?.name || 'Equipment'} attached to ${card.name}`);
      return;
    }
    if (declareBlockersStep && !humanTurn) {
      const currentAttackerUid = Object.entries(blockers).find(([, assigned]) => assigned.includes(card.uid))?.[0];
      if (currentAttackerUid && (!selectedAtkUid || selectedAtkUid === currentAttackerUid)) {
        assignBlocker(currentAttackerUid, card.uid);
        setSelectedAtkUid(null);
        setSelectedBlockerUid(null);
        return;
      }
      if (selectedAtkUid) {
        const attacker = seats.flatMap((seat) => seat.battlefield).find((permanent) => permanent.uid === selectedAtkUid);
        if (attacker && canBlockAttacker(card, attacker)) {
          assignBlocker(attacker.uid, card.uid);
          setSelectedAtkUid(null);
          setSelectedBlockerUid(null);
        }
        return;
      }
      if (selectedBlockerUid === card.uid) {
        setSelectedBlockerUid(null);
        return;
      }
      const canBlockAny = Object.keys(attackers).some((attackerUid) => {
        if (attackers[attackerUid] !== 'p1') return false;
        const attacker = seats.flatMap((seat) => seat.battlefield).find((permanent) => permanent.uid === attackerUid);
        return Boolean(attacker && canBlockAttacker(card, attacker));
      });
      if (canBlockAny) setSelectedBlockerUid(card.uid);
      return;
    }
    if (phase === 'Combat' && humanTurn && canCreatureAttack(card, turnNumber, mySeat?.battlefield || []).ok) {
      if (attackers[card.uid]) {
        setAttackers((previous) => { const next = { ...previous }; delete next[card.uid]; return next; });
        setAttackerTargets((previous) => { const next = { ...previous }; delete next[card.uid]; return next; });
      } else {
        setSelectedAtkUid(card.uid);
        setAttackers((previous) => ({ ...previous, [card.uid]: attackTargetId || seats.find((seat) => seat.id !== 'p1')?.id || '' }));
      }
      return;
    }
    if (getCardManaOutput(card).length > 0) {
      if (!card.tapped && /creature/i.test(card.typeLine)) {
        const tapCheck = canCreatureTapAbility(card, turnNumber, mySeat?.battlefield || []);
        if (!tapCheck.ok) {
          addLog(`Cannot activate ${card.name}: ${tapCheck.reason}`);
          return;
        }
      }
      activateManaSource('p1', card);
      return;
    }
    const tapCheck = canCreatureTapAbility(card, turnNumber, mySeat?.battlefield || []);
    if (!tapCheck.ok) {
      addLog(`Cannot activate ${card.name}: ${tapCheck.reason}`);
      return;
    }
    updateSeat('p1', (seat) => ({ ...seat, battlefield: seat.battlefield.map((permanent) => permanent.uid === card.uid ? { ...permanent, tapped: !permanent.tapped } : permanent) }));
  };
  const playCardFromHand = (seatId: string, card: TableCard, fromCommand = false, targetUid?: string, targetSelectionDone = false) => {
    const seat = seats.find((s) => s.id === seatId);
    if (!seat || (seatId === 'p1' && mulliganBottomsLeft > 0)) return;
    const isMyTurn = seats[activeSeatIdx]?.id === seatId, hasPriority = seats[prioritySeatIdx]?.id === seatId;
    const tax = fromCommand ? seat.commanderTax : 0, isLand = card.typeLine.toLowerCase().includes('land');
    const check = canPlayCard({ ...card, cmc: card.cmc + tax }, { isMyTurn, hasPriority, phase, stackEmpty: stack.length === 0, landPlayed: seat.landPlayed, availableMana: openMana(seat) });
    if (!check.ok) { addLog(`Illegal move: ${check.reason}`); return; }
    if (!isLand) {
      const pipChk = canPayManaCost(card.manaCost, getManaSources(seat), tax, card.cmc);
      if (!pipChk.ok) { addLog(`Cannot cast ${card.name}: ${pipChk.reason}`); return; }
    }
    const targetSpec = getTargetSpec(card.oracleText, seatId);
    let resolvedTargetUid = targetUid;
    if (targetSpec) {
      const legalTargets = getLegalTargets(toRulesState(), targetSpec);
      if (legalTargets.length === 0 && !targetSpec.allowZero) {
        addLog(`No legal targets for ${card.name}; it cannot be cast`);
        return;
      }
      if (resolvedTargetUid && !legalTargets.some(({ card: target }) => target.uid === resolvedTargetUid)) {
        addLog(`Illegal target for ${card.name}`);
        return;
      }
      if (!resolvedTargetUid && seat.isHuman && !targetSelectionDone && legalTargets.length > 0) {
        setPendingSpellTarget({ seatId, card, fromCommand, allowZero: Boolean(targetSpec.allowZero) });
        addLog(`Choose a legal target for ${card.name}`);
        return;
      }
      if (!resolvedTargetUid && !seat.isHuman) {
        resolvedTargetUid = selectBestAiTarget(toRulesState(), seatId, targetSpec)?.card.uid;
        if (!resolvedTargetUid && !targetSpec.allowZero) {
          addLog(`No legal targets for ${card.name}; it fizzles`);
          return;
        }
      }
    }
    if (seatId === 'p1') setCanMulligan(false);
    const tappedMana = isLand ? [] : getPaidSources(seat, card.manaCost, tax, card.cmc);
    const etbTapped = entersTapped(card, seat.battlefield);
    updateSeat(seatId, (s) => ({
      ...s, landPlayed: isLand ? true : s.landPlayed, commanderTax: fromCommand ? s.commanderTax + 2 : s.commanderTax,
      hand: fromCommand ? s.hand : s.hand.filter((c) => c.uid !== card.uid), commandZone: fromCommand ? s.commandZone.filter((c) => c.uid !== card.uid) : s.commandZone,
    }));
    payManaSources(seatId, tappedMana);
    if (isLand) { updateSeat(seatId, (s) => ({ ...s, battlefield: [...s.battlefield, { ...card, tapped: etbTapped, enteredTurn: turnNumber, summoningSick: false }] })); addLog(`${seat.name} played ${card.name}${etbTapped ? ' (enters tapped)' : ''}`, card.imageNormal); return; }
    setStack((prev) => [{ id: `stk-${Date.now()}-${Math.random()}`, card, controllerId: seatId, controllerName: seat.name, targetUid: resolvedTargetUid, targetName: resolvedTargetUid ? seats.flatMap((s) => s.battlefield).find((c) => c.uid === resolvedTargetUid)?.name : undefined }, ...prev]);
    setStackPasses([]);
    const nextPrio = (prioritySeatIdx + 1) % seats.length;
    setPrioritySeatIdx(nextPrio); addLog(`${seat.name} cast ${card.name} → Priority to ${seats[nextPrio]?.name}`, card.imageNormal);
  };
  const resolveTopOfStack = () => {
    const top = stack[0];
    if (!top) return;
    setStack((prev) => prev.slice(1));
    const controller = seats.find((seat) => seat.id === top.controllerId);
    const asksCreatureType = /\bas .+? enters(?: the battlefield)?,? choose a creature type\b/i.test(top.card.oracleText);
    const asksColor = /\bas .+? enters(?: the battlefield)?,? choose a color\b/i.test(top.card.oracleText);
    const resolvedItem = controller && !controller.isHuman && (asksCreatureType || asksColor)
      ? {
        ...top,
        card: {
          ...top.card,
          chosenCreatureType: asksCreatureType ? chooseAiCreatureType(controller) : top.card.chosenCreatureType,
          chosenColor: asksColor ? chooseAiColor(controller) : top.card.chosenColor,
        },
      }
      : top;
    const resolved = resolveAbilityEffect(toRulesState(), resolvedItem);
    const sba = applyStateBasedActions(resolved.state, 'p1');
    setSeats((previous) => previous.map((seat) => {
      const statePlayer = sba.state.players.find((player) => player.id === seat.id);
      if (!statePlayer) return seat;
      return {
        ...seat, life: statePlayer.life, hand: statePlayer.hand, library: statePlayer.library,
        battlefield: statePlayer.battlefield, graveyard: statePlayer.graveyard, exile: statePlayer.exile,
        commandZone: sba.state.commandZone[seat.id] || seat.commandZone, hasLost: statePlayer.hasLost,
      };
    }));
    sba.eliminatedPlayerIds.forEach((id) => addLog(`${seats.find((seat) => seat.id === id)?.name || id} loses the game`));
    const replacementPrompt = resolved.commanderReplacementPrompts[0] || sba.commanderReplacementPrompts[0];
    if (replacementPrompt) {
      const prompt = replacementPrompt;
      setCommanderReplacement({ seatId: prompt.playerId, card: prompt.card, destination: prompt.destination });
    }
    if (controller?.isHuman && asksCreatureType) {
      setAsEntersValue(COMMON_CREATURE_TYPES[0]);
      setPendingAsEnters({ seatId: controller.id, card: top.card, choice: 'creatureType' });
    } else if (controller?.isHuman && asksColor) {
      setAsEntersValue(MANA_COLORS[0]);
      setPendingAsEnters({ seatId: controller.id, card: top.card, choice: 'color' });
    }
    resolved.logs.forEach((message) => addLog(message));
    setPrioritySeatIdx(activeSeatIdx);
    setStackPasses([]);
    addLog(`${top.card.name} resolved (${top.controllerName})`, top.card.imageNormal);
  };

  const passPriorityOrAdvance = async (confirmedBlocks = false) => {
    if ((declareBlockersStep && !confirmedBlocks) || combatResolutionRef.current) return;
    const currentBlockers = blockersRef.current;
    const resolvingCombat = stack.length === 0 && phase === 'Combat' && Object.keys(attackers).length > 0;
    if (resolvingCombat) {
      combatResolutionRef.current = true;
      if (combatAnimationsEnabled) {
        const clashAnimations: Record<string, 'lunge' | 'recoil'> = {};
        const clashLabels: Record<string, string> = {};
        Object.keys(attackers).forEach((attackerUid) => {
          clashAnimations[attackerUid] = 'lunge';
          clashLabels[attackerUid] = 'CLASH';
          (currentBlockers[attackerUid] || []).forEach((blockerUid) => {
            clashAnimations[blockerUid] = 'recoil';
            clashLabels[blockerUid] = 'CLASH';
          });
        });
        setCombatAnims(clashAnimations);
        setCombatText(clashLabels);
        await new Promise((resolve) => setTimeout(resolve, 700));
        setCombatText({});
      }
    }
    if (stack.length > 0) {
      const passer = seats[prioritySeatIdx];
      const nextPasses = Array.from(new Set([...stackPasses, passer?.id].filter(Boolean))) as string[];
      const nextPrio = (prioritySeatIdx + 1) % seats.length;
      addLog(`${passer?.name || 'Player'} passed priority`);
      setStackPasses(nextPasses);
      if (nextPasses.length >= seats.length) { resolveTopOfStack(); return; }
      setPrioritySeatIdx(nextPrio);
      const nextSeat = seats[nextPrio];
      if (simMode === 'ai' && !nextSeat.isHuman) {
        const instant = nextSeat.hand.find((c) => canPlayCard(c, { isMyTurn: false, hasPriority: true, phase, stackEmpty: false, landPlayed: true, availableMana: openMana(nextSeat) }).ok && canPayManaCost(c.manaCost, getManaSources(nextSeat), 0, c.cmc).ok);
        if (instant) {
          const target = /\b(target)\b/i.test(instant.oracleText)
            ? seats.flatMap((s) => s.battlefield).find((c) => c.uid !== instant.uid)?.uid
            : undefined;
          playCardFromHand(nextSeat.id, instant, false, target);
          return;
        }
      }
      return;
    }
    const order: TurnPhase[] = ['Untap', 'Upkeep', 'Draw', 'Main 1', 'Combat', 'Main 2', 'End'];
    const idx = order.indexOf(phase);
    if (phase === 'Combat' && Object.keys(attackers).length > 0) {
      const atkSeat = seats[activeSeatIdx];
      const atkCards = atkSeat.battlefield.filter((c) => attackers[c.uid]);
      const grouped = new Map<string, TableCard[]>();
      const deadAttackerUids = new Set<string>();
      atkCards.forEach((attacker) => {
        const targetId = attackers[attacker.uid] || attackerTargets[attacker.uid] || attackTargetId || pickFairestAttackTarget(atkSeat.id, seats)?.id;
        if (targetId) grouped.set(targetId, [...(grouped.get(targetId) || []), attacker]);
      });
      let totalLifelink = 0;
      for (const [targetId, targetAttackers] of grouped) {
        const target = seats.find((seat) => seat.id === targetId);
        if (!target) continue;
        const blkMap: Record<string, TableCard[]> = {};
        Object.entries(currentBlockers).forEach(([attackerUid, blockerUids]) => {
          if (targetAttackers.some((attacker) => attacker.uid === attackerUid)) {
            blkMap[attackerUid] = target.battlefield.filter((card) => blockerUids.includes(card.uid));
          }
        });
        if (!target.isHuman && Object.keys(blkMap).length === 0) {
          const used = new Set<string>();
          targetAttackers.forEach((attacker) => {
            const blocker = target.battlefield.find((candidate) => {
              if (used.has(candidate.uid) || !candidate.typeLine.toLowerCase().includes('creature')) return false;
              return canBlockAttacker(candidate, attacker);
            });
            if (blocker) {
              used.add(blocker.uid);
              blkMap[attacker.uid] = [blocker];
            }
          });
        }
        const res = resolveCombatMath(targetAttackers, blkMap, getAnthemBonus(atkSeat.battlefield), getAnthemBonus(target.battlefield), atkSeat.battlefield, target.battlefield);
        if (combatAnimationsEnabled && res.deadUids.length > 0) {
          const text = Object.fromEntries(Object.entries(res.damageByUid).map(([uid, damage]) => [uid, res.deadUids.includes(uid) ? '☠ LETHAL' : `-${damage} DMG`]));
          const impactAnims = Object.fromEntries(res.deadUids.map((uid) => [uid, 'recoil' as const]));
          setCombatText(text);
          setCombatAnims((previous) => ({ ...previous, ...impactAnims }));
          await new Promise((resolve) => setTimeout(resolve, 700));
        } else if (Object.keys(res.damageByUid).length > 0) {
          setCombatText(Object.fromEntries(Object.entries(res.damageByUid).map(([uid, damage]) => [uid, `-${damage} DMG`])));
          setTimeout(() => setCombatText({}), 1000);
        }
        res.deadUids.forEach((uid) => deadAttackerUids.add(uid));
        totalLifelink += res.attackerLifelink;
        const anims: Record<string, 'lunge' | 'recoil'> = {};
        targetAttackers.forEach((attacker) => { anims[attacker.uid] = blkMap[attacker.uid]?.length ? 'recoil' : 'lunge'; });
        if (combatAnimationsEnabled) {
          setCombatAnims((previous) => ({ ...previous, ...anims }));
          setTimeout(() => setCombatAnims({}), 550);
        }
        const commanderDamageDealt = targetAttackers
          .filter((attacker) => attacker.isCommander && !(blkMap[attacker.uid]?.length))
          .reduce<Record<string, number>>((damage, attacker) => {
            damage[attacker.uid] = Math.max(0, attacker.power + attacker.counters);
            return damage;
          }, {});
        const cmdDmgDealt = Object.values(commanderDamageDealt).reduce((sum, damage) => sum + damage, 0);
        if (cmdDmgDealt > 0) {
          setCommanderDamageBySource((previous) => ({
            ...previous,
            [target.id]: Object.entries(commanderDamageDealt).reduce(
              (damage, [sourceId, amount]) => ({ ...damage, [sourceId]: (previous[target.id]?.[sourceId] || 0) + amount }),
              { ...(previous[target.id] || {}) },
            ),
          }));
        }
        if (cmdDmgDealt > 0) setCmdDamage((p) => ({ ...p, [`${atkSeat.id}->${target.id}`]: (p[`${atkSeat.id}->${target.id}`] || 0) + cmdDmgDealt }));
        if (res.playerDamage > 0) {
          setDmgPopups((p) => ({ ...p, [target.id]: res.playerDamage }));
          setTimeout(() => setDmgPopups((p) => { const next = { ...p }; delete next[target.id]; return next; }), 1150);
        }
        updateSeat(target.id, (seat) => ({
          ...seat,
          life: seat.life - res.playerDamage + res.defenderLifelink,
          hasLost: seat.life - res.playerDamage + res.defenderLifelink <= 0 || Object.entries({
            ...(commanderDamageBySource[target.id] || {}),
            ...Object.fromEntries(Object.entries(commanderDamageDealt).map(([sourceId, amount]) => [sourceId, (commanderDamageBySource[target.id]?.[sourceId] || 0) + amount])),
          }).some(([, damage]) => damage >= 21),
          graveyard: [...seat.graveyard, ...seat.battlefield.filter((card) => res.deadUids.includes(card.uid))],
          battlefield: seat.battlefield.filter((card) => !res.deadUids.includes(card.uid)),
        }));
        targetAttackers.forEach((attacker) => {
          const assigned = blkMap[attacker.uid] || [];
          if (res.deadUids.includes(attacker.uid) && assigned.length > 0) {
            addLog(`${attacker.name} was blocked by ${assigned.map((blocker) => blocker.name).join(', ')} and destroyed`);
          }
        });
        addLog(`Combat: ${res.playerDamage} dmg to ${target.name}${res.deadUids.length ? ` (${res.deadUids.length} slain)` : ''}`);
      }
      updateSeat(atkSeat.id, (seat) => ({
        ...seat,
        life: seat.life + totalLifelink,
        graveyard: [
          ...seat.graveyard,
          ...seat.battlefield.filter((card) => deadAttackerUids.has(card.uid)),
        ],
        battlefield: seat.battlefield
          .filter((card) => !deadAttackerUids.has(card.uid))
          .map((card) => atkCards.some((attacker) => attacker.uid === card.uid)
            ? { ...card, tapped: !getKeywords(card, seat.battlefield).vigilance }
            : card),
      }));
      setAttackers({}); setBlockerAssignments({}); setSelectedAtkUid(null);
      setSelectedBlockerUid(null);
      setAttackerTargets({});
      setDeclareBlockersStep(false);
      setTimeout(() => setCombatText({}), 1000);
      combatResolutionRef.current = false;
    }
    if (idx < order.length - 1) { const nextPhase = order[idx + 1]; setPhase(nextPhase); addLog(`${seats[activeSeatIdx]?.name} → ${nextPhase}`, undefined, true); }
    else {
      const nextActive = (activeSeatIdx + 1) % seats.length, nextTurn = nextActive === 0 ? turnNumber + 1 : turnNumber;
      if (nextActive === 0) setTurnNumber(nextTurn);
      setActiveSeatIdx(nextActive); setPrioritySeatIdx(nextActive); setPhase('Main 1');
      setSeats((previous) => previous.map((seat, index) => index === nextActive
        ? { ...seat, landPlayed: false, manaPool: {}, battlefield: seat.battlefield.map((card) => ({ ...card, tapped: false, summoningSick: false })) }
        : { ...seat, manaPool: {} }));
      drawCards(seats[nextActive].id, 1); addLog(`Turn ${nextTurn} — ${seats[nextActive]?.name} untaps, draws, enters Main 1`, undefined, true);
    }
  };
  useEffect(() => {
    if (!started || openingOverlay || simMode !== 'ai' || stack.length === 0) return;
    const prioritySeat = seats[prioritySeatIdx];
    if (!prioritySeat || prioritySeat.isHuman) return;
    const timer = setTimeout(() => passPriorityOrAdvance(), 500);
    return () => clearTimeout(timer);
  }, [started, openingOverlay, simMode, stack.length, prioritySeatIdx, seats]);

  useEffect(() => {
    if (!started || openingOverlay || simMode !== 'ai') return;
    const active = seats[activeSeatIdx];
    if (!active || active.isHuman) return;
    if (stack.length > 0) {
      if (seats[prioritySeatIdx]?.isHuman) return;
      const timer = setTimeout(() => passPriorityOrAdvance(), 650);
      return () => clearTimeout(timer);
    }
    if (phase === 'Combat' && Object.keys(attackers).length > 0 && seats[prioritySeatIdx]?.id === 'p1') return;
    const timer = setTimeout(() => {
      const land = active.hand.find((c) => c.typeLine.toLowerCase().includes('land'));
      if (!active.landPlayed && land) { playCardFromHand(active.id, land); return; }
      const spell = active.hand.find((c) => canPlayCard(c, { isMyTurn: true, hasPriority: true, phase, stackEmpty: true, landPlayed: active.landPlayed, availableMana: openMana(active) }).ok && canPayManaCost(c.manaCost, getManaSources(active), 0, c.cmc).ok);
      if (spell) { playCardFromHand(active.id, spell); return; }
      if (phase === 'Combat' && Object.keys(attackers).length === 0) {
        const ready = active.battlefield.filter((c) => canCreatureAttack(c, turnNumber, active.battlefield).ok).map((c) => c.uid);
        if (ready.length > 0) {
          const targetId = pickFairestAttackTarget(active.id, seats)?.id || 'p1';
          setAttackers(Object.fromEntries(ready.map((uid) => [uid, targetId])));
          setSelectedAtkUid(null);
          setSelectedBlockerUid(null);
          setAttackerTargets(Object.fromEntries(ready.map((uid) => [uid, targetId])));
          setPrioritySeatIdx(mySeat ? 0 : activeSeatIdx);
          setDeclareBlockersStep(true);
          addLog(`${active.name} attacks! Declare blockers or take damage.`);
          return;
        }
      }
      passPriorityOrAdvance();
    }, 650);
    return () => clearTimeout(timer);
  }, [started, openingOverlay, simMode, activeSeatIdx, prioritySeatIdx, phase, stack.length, attackers, seats]);

  useEffect(() => {
    if (!started || openingOverlay || simMode !== 'ai' || stack.length === 0 || activeSeatIdx === 0 || !mySeat) return;
    if (seats[prioritySeatIdx]?.id !== 'p1' || pendingSpellTarget || pendingAsEnters || pendingManaChoice) return;
    const canRespond = hasAnyLegalPlay({
      hand: mySeat.hand, commandZone: mySeat.commandZone, battlefield: mySeat.battlefield, commanderTax: mySeat.commanderTax,
      isMyTurn: false, hasPriority: true, phase, stackEmpty: false, landPlayed: true, availableMana: openMana(mySeat),
      manaSources: [...getUntappedManaCards(mySeat), ...manaPoolCards(mySeat)], currentTurn: turnNumber,
      instantOnly: true, hasLegalTargets: hasLegalTargetForText,
    });
    if (canRespond) return;
    const timer = setTimeout(() => passPriorityOrAdvance(), 350);
    return () => clearTimeout(timer);
  }, [started, openingOverlay, simMode, stack.length, activeSeatIdx, prioritySeatIdx, seats, mySeat, phase, turnNumber, pendingSpellTarget, pendingAsEnters, pendingManaChoice]);

  useEffect(() => {
    if (!started || openingOverlay || simMode !== 'ai' || mulliganBottomsLeft > 0 || scryCards.length > 0 || !mySeat) return;
    if (seats[prioritySeatIdx]?.id !== 'p1' || seats[activeSeatIdx]?.id !== 'p1' || stack.length > 0) return;
    if (!['Main 1', 'Combat', 'Main 2'].includes(phase) || pendingSpellTarget || pendingAsEnters || pendingManaChoice || declareBlockersStep) return;
    if (canMulligan && turnNumber === 1 && phase === 'Main 1') return;
    const hasMove = hasAnyLegalPlay({
      hand: mySeat.hand, commandZone: mySeat.commandZone, battlefield: mySeat.battlefield, commanderTax: mySeat.commanderTax,
      isMyTurn: true, hasPriority: true, phase, stackEmpty: true, landPlayed: mySeat.landPlayed, availableMana: openMana(mySeat),
      manaSources: [...getUntappedManaCards(mySeat), ...manaPoolCards(mySeat)], currentTurn: turnNumber,
      hasLegalTargets: hasLegalTargetForText,
    });
    if (!autoPassEnabled && hasMove) return;
    const timer = setTimeout(() => passPriorityOrAdvance(), 600);
    return () => clearTimeout(timer);
  }, [started, openingOverlay, simMode, autoPassEnabled, mulliganBottomsLeft, scryCards.length, prioritySeatIdx, activeSeatIdx, phase, stack.length, seats, mySeat, canMulligan, turnNumber, pendingSpellTarget, pendingAsEnters, pendingManaChoice, declareBlockersStep]);
  if (!started) {
    return (
      <div className="max-w-4xl mx-auto p-6 rounded-2xl leather-panel brass-riveted-frame space-y-5">
        <h2 className="text-2xl font-serif font-bold text-amber-300 flex items-center gap-2"><Swords className="w-6 h-6" /> The Battlements — Tabletop Simulator</h2>
        <div className="grid md:grid-cols-3 gap-4">
          <div><label className="text-xs uppercase text-amber-300/80">Your Deck</label><select value={selectedDeckName} onChange={(e) => setSelectedDeckName(e.target.value)} className="w-full mt-1 p-2.5 rounded-lg bg-stone-950 border border-amber-700/40 text-stone-100">{decks.map((d) => <option key={d.name} value={d.name}>{d.name}</option>)}</select></div>
          <div><label className="text-xs uppercase text-amber-300/80">Battle Mode</label><div className="grid grid-cols-2 gap-2 mt-1"><button onClick={() => setSimMode('ai')} className={`p-2.5 rounded-lg border text-xs font-bold flex items-center justify-center gap-1.5 ${simMode === 'ai' ? 'bg-amber-500/20 border-amber-400 text-amber-200' : 'bg-stone-950 border-stone-800 text-stone-400'}`}><Bot className="w-4 h-4" /> Training (AI)</button><button onClick={() => setSimMode('pvp')} className={`p-2.5 rounded-lg border text-xs font-bold flex items-center justify-center gap-1.5 ${simMode === 'pvp' ? 'bg-blue-900/40 border-amber-400 text-amber-200' : 'bg-stone-950 border-stone-800 text-stone-400'}`}><Users className="w-4 h-4" /> War-Table (PVP)</button></div></div>
          <div><label className="text-xs uppercase text-amber-300/80">Pod Size</label><div className="grid grid-cols-2 gap-2 mt-1"><button onClick={() => setPodSize(3)} className={`p-2.5 rounded-lg border text-xs font-bold ${podSize === 3 ? 'bg-amber-500/20 border-amber-400 text-amber-200' : 'bg-stone-950 border-stone-800 text-stone-400'}`}>3-Player Pod</button><button onClick={() => setPodSize(4)} className={`p-2.5 rounded-lg border text-xs font-bold ${podSize === 4 ? 'bg-amber-500/20 border-amber-400 text-amber-200' : 'bg-stone-950 border-stone-800 text-stone-400'}`}>4-Player Pod</button></div></div>
        </div>
        <div className={`grid md:grid-cols-${podSize - 1} gap-3`}>{aiOpponents.slice(0, podSize - 1).map((id, i) => (<div key={i}><label className="text-xs text-amber-200/70">Seat {i + 2} Precon</label><select value={id} onChange={(e) => setAiOpponents((p) => p.map((v, idx) => (idx === i ? e.target.value : v)))} className="w-full mt-1 p-2 rounded-lg bg-stone-950 border border-amber-700/40 text-xs text-stone-200">{OFFICIAL_PRECONS.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>))}</div>
        <button onClick={startMatch} disabled={loadingMatch} className="w-full py-3 rounded-xl bg-gradient-to-r from-amber-500 to-yellow-600 text-stone-950 font-bold text-sm hover:brightness-110">Enter The Battlements</button>
      </div>
    );
  }

  const myAnthem = getAnthemBonus(mySeat?.battlefield || []);
  const isMyTurn = seats[activeSeatIdx]?.id === 'p1';
  const allBlockedUids = Object.values(blockers).flat();
  const passSubLabel = stack.length > 0 ? 'RESOLVE STACK' : !isMyTurn ? 'PASS PRIORITY' : phase === 'Main 1' ? 'TO COMBAT' : phase === 'Combat' ? 'TO MAIN 2' : phase === 'Main 2' ? 'END TURN' : `TO ${phase.toUpperCase()}`;

  const renderStackedLands = (lands: TableCard[], isMine: boolean) => {
    const groups = lands.reduce<Record<string, TableCard[]>>((acc, land) => { (acc[`${land.name}|${land.tapped}`] ||= []).push(land); return acc; }, {});
    return Object.entries(groups).map(([groupKey, stackCards]) => (
      <div key={groupKey} className="flex items-center -space-x-14 pr-2" title={`${stackCards.length}x ${stackCards[0]?.name || ''}${stackCards[0]?.tapped ? ' (tapped)' : ''}`}>
        {stackCards.map((c) => (
          <PlaymatCard key={c.uid} card={c} anthem={myAnthem} compact onInspect={setHoveredCard}
            onTap={isMine ? () => activateManaSource('p1', c) : undefined}
            onMove={isMine ? (dest) => updateSeat('p1', (s) => ({ ...s, battlefield: s.battlefield.filter((b) => b.uid !== c.uid), [dest]: [...s[dest], c] })) : undefined} />
        ))}
      </div>
    ));
  };
  const renderOpponentSeat = (opp: SeatState) => {
    const active = seats[activeSeatIdx]?.id === opp.id;
    const cmdArt = opp.commandZone[0]?.imageNormal || opp.battlefield.find((c) => c.isCommander)?.imageNormal;
    const myCmdDealt = cmdDamage[`p1->${opp.id}`] || 0;
    const isTarget = attackTargetId === opp.id || (!attackTargetId && opp.id === seats[1]?.id);
    return (
      <div key={opp.id} className={`relative overflow-hidden p-2.5 rounded-xl leather-panel brass-riveted-frame transition-all ${active ? 'ring-2 ring-amber-400 shadow-xl shadow-amber-500/20' : ''} flex flex-col justify-between min-h-[13.5rem]`}>
        {cmdArt && <img src={cmdArt} alt="" onError={fallbackCardImage} className="absolute inset-0 w-full h-full object-cover object-top opacity-20 pointer-events-none" />}
        <div className="relative flex flex-wrap items-center justify-between text-xs gap-1.5 border-b border-amber-700/40 pb-1.5">
          <div className="flex items-center gap-1.5 truncate">
            {active && <span className="px-1.5 py-0.5 rounded pin-brass font-black text-[9px] uppercase">Active</span>}
            <span className="font-serif font-bold text-amber-200 truncate">{opp.name}</span>
            {opp.commandZone.map((commander) => (
              <button key={commander.uid} onMouseEnter={() => setHoveredCard(commander)} onMouseLeave={() => setHoveredCard(null)} className="inline-flex items-center gap-1 px-1 py-0.5 rounded bg-amber-950/90 border border-amber-500/60 text-[8px] uppercase text-amber-200">
                <img src={commander.imageNormal || MTG_CARD_BACK} onError={fallbackCardImage} alt="" className="h-7 w-5 object-cover rounded" /> Command Zone
              </button>
            ))}
            <button onClick={() => {
              setAttackTargetId(opp.id);
              const targetUids = selectedAtkUid ? [selectedAtkUid] : Object.keys(attackers).filter((uid) => attackers[uid] === 'p1');
              setAttackerTargets((prev) => ({ ...prev, ...Object.fromEntries(targetUids.map((uid) => [uid, opp.id])) }));
              if (targetUids.length) setAttackers((prev) => ({ ...prev, ...Object.fromEntries(targetUids.map((uid) => [uid, opp.id])) }));
            }} className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase border ${isTarget ? 'bg-red-900 border-red-400 text-red-100' : 'bg-stone-900/90 border-amber-700/40 text-stone-400 hover:text-amber-200'}`}>🎯 Target</button>
          </div>
          <div className="flex items-center gap-1 text-[10px] font-bold">
            <span className="px-1.5 py-0.5 rounded bg-stone-950/85 border border-amber-700/40 text-amber-200">🃏{opp.hand.length}</span>
            <span title={`Library ${opp.library.length}; ${opp.library.length + opp.hand.length + opp.battlefield.length + opp.graveyard.length + opp.exile.length + opp.commandZone.length} cards currently in deck zones`} className="px-1.5 py-0.5 rounded bg-stone-950/85 border border-amber-700/40 text-stone-300">📚{opp.library.length} / 100</span>
            <span className="px-1.5 py-0.5 rounded bg-stone-950/85 border border-amber-700/40 text-stone-400">🪦{opp.graveyard.length}</span>
            {myCmdDealt > 0 && <span className="px-1.5 py-0.5 rounded bg-amber-950 border border-amber-400 text-amber-300">👑{myCmdDealt}/21</span>}
            <span className="relative px-2 py-0.5 rounded bg-red-950/95 border border-amber-400/70 text-amber-100 font-extrabold text-xs">{opp.life}{dmgPopups[opp.id] && <span className="absolute -bottom-5 right-0 text-red-400 font-black text-sm animate-float-up">-{dmgPopups[opp.id]}</span>}</span>
          </div>
        </div>
        <div className="relative py-1">
          <div className="text-[8px] uppercase tracking-wider text-amber-300/60 mb-1">Frontline — Creatures &amp; Planeswalkers</div>
          <div className="flex flex-wrap gap-1.5">{opp.battlefield.filter((card) => /creature|planeswalker/i.test(card.typeLine)).map((card) => {
            const assignedBlockers = (blockers[card.uid] || [])
              .map((uid) => mySeat?.battlefield.find((blocker) => blocker.uid === uid)?.name)
              .filter(Boolean);
            return <PlaymatCard key={card.uid} card={card} anthem={getAnthemBonus(opp.battlefield)} equipmentBonus={getEquipmentBonus(card, opp.battlefield)} battlefield={opp.battlefield} currentTurn={turnNumber} compact isAttacker={Boolean(attackers[card.uid])} attackerTarget={seats.find((seat) => seat.id === attackers[card.uid])?.name} blockedBy={assignedBlockers.join(', ') || undefined} combatText={combatText[card.uid]} combatAnim={combatAnims[card.uid]} onInspect={setHoveredCard} onTap={() => {
              if (!declareBlockersStep || isMyTurn || attackers[card.uid] !== 'p1') return;
              if (selectedBlockerUid) {
                assignBlocker(card.uid, selectedBlockerUid);
                setSelectedBlockerUid(null);
                setSelectedAtkUid(null);
              } else {
                setSelectedAtkUid(card.uid);
              }
            }} />;
          })}</div>
        </div>
        <div className="grid grid-cols-2 gap-2 pt-1 border-t border-amber-800/30">
          <div><div className="text-[8px] uppercase tracking-wider text-amber-300/60 mb-1">Lands</div><div className="flex flex-wrap gap-1">{renderStackedLands(opp.battlefield.filter((card) => /\bland\b/i.test(card.typeLine)), false)}</div></div>
          <div><div className="text-[8px] uppercase tracking-wider text-amber-300/60 mb-1">Artifacts &amp; Enchantments</div><div className="flex flex-wrap gap-1">{opp.battlefield.filter((card) => !/\bland\b/i.test(card.typeLine) && !/creature|planeswalker/i.test(card.typeLine)).map((card) => <PlaymatCard key={card.uid} card={card} anthem={getAnthemBonus(opp.battlefield)} compact battlefield={opp.battlefield} onInspect={setHoveredCard} />)}</div></div>
        </div>
      </div>
    );
  };
  return (
    <div className="grid grid-cols-1 xl:grid-cols-[125px_1fr_275px] gap-2.5 select-none relative p-2.5 rounded-2xl keep-oak-table brass-riveted-frame">
      <div className="rounded-xl cobalt-velvet-well p-2 flex flex-col">
        <div className="text-[10px] font-bold tracking-widest text-amber-300 uppercase border-b border-amber-700/40 pb-1 mb-2">Stack ({stack.length})</div>
        <div className="space-y-2 overflow-y-auto flex-1">{stack.length === 0 ? <div className="text-[10px] text-stone-500 italic">Empty</div> :         stack.map((st) => <div key={st.id} className="relative rounded-lg overflow-hidden border border-amber-400/80 shadow-lg"><img src={st.card.imageNormal || MTG_CARD_BACK} alt={st.card.name} onError={fallbackCardImage} className="w-full" />{st.card.isFoil && <div className="absolute inset-0 foil-auto-sweep pointer-events-none" />}</div>)}</div>
      </div>
      <div className="space-y-2.5">
        <div className={`grid grid-cols-1 ${seats.length === 4 ? 'md:grid-cols-3' : 'md:grid-cols-2'} gap-2.5`}>{seats.slice(1).map(renderOpponentSeat)}</div>
        {mySeat && (
          <div onDragOver={(e) => e.preventDefault()} onDrop={() => { if (draggedCard) { playCardFromHand('p1', draggedCard); setDraggedCard(null); } }}
            className={`p-3 rounded-2xl leather-panel brass-riveted-frame ${draggedCard ? 'ring-2 ring-emerald-400' : ''} space-y-2.5`}>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-700/35 pb-2">
              <div className="flex items-center gap-1.5">
                <span className="relative px-2.5 py-1 rounded-lg pin-emerald-enamel font-extrabold text-sm">{mySeat.life} HP{dmgPopups['p1'] && <span className="absolute -top-6 right-0 text-red-400 font-black text-base animate-float-up">-{dmgPopups['p1']}</span>}</span>
                <span className="px-2 py-0.5 rounded bg-amber-950/80 border border-amber-500/50 text-xs text-amber-300 font-bold">Mana: {openMana(mySeat)} • Land: {mySeat.landPlayed ? '0/1' : '1/1'}</span>
                {canMulligan && turnNumber === 1 && <button onClick={takeLondonMulligan} className="px-2 py-0.5 rounded bg-amber-600/80 text-stone-950 text-xs font-bold flex items-center gap-1"><Shuffle className="w-3 h-3" /> Mulligan ({mulliganCount})</button>}
              </div>
              <div className="flex items-center gap-1">{(['Untap', 'Upkeep', 'Draw', 'Main 1', 'Combat', 'Main 2', 'End'] as TurnPhase[]).map((ph) => (<span key={ph} className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ${phase === ph ? 'pin-brass' : 'bg-stone-950/70 text-stone-500 border border-stone-800'}`}>{ph === 'Main 1' ? 'M1' : ph === 'Main 2' ? 'M2' : ph.slice(0, 3)}</span>))}</div>
            </div>
            {phase === 'Combat' && isMyTurn && <div className="w-full text-center text-[10px] font-bold uppercase text-red-300">Select each attacker, then choose its defending opponent</div>}
            {phase === 'Combat' && !isMyTurn && Object.keys(attackers).length > 0 && <div className="w-full text-center text-[10px] font-bold uppercase text-emerald-300">Select an enemy attacker, then click your creatures to block</div>}
            {declareBlockersStep && (
              <div className="flex items-center justify-center gap-2">
                <button onClick={() => { setDeclareBlockersStep(false); setSelectedAtkUid(null); setSelectedBlockerUid(null); setTimeout(() => passPriorityOrAdvance(true), 0); }} className="px-3 py-1.5 rounded-lg border border-amber-500/60 bg-emerald-900/50 text-emerald-200 text-xs font-bold">
                  Confirm Blocks ({allBlockedUids.length})
                </button>
                <button onClick={() => { setBlockerAssignments({}); setDeclareBlockersStep(false); setSelectedAtkUid(null); setSelectedBlockerUid(null); setTimeout(() => passPriorityOrAdvance(true), 0); }} className="px-3 py-1.5 rounded-lg border border-red-500/60 bg-red-950/60 text-red-200 text-xs font-bold">
                  No Blockers / Take Damage
                </button>
              </div>
            )}
            <div className="min-h-[5.5rem]">
              <div className="text-[9px] uppercase tracking-wider text-amber-300/70 mb-1">Frontline — Creatures &amp; Planeswalkers</div>
              <div className="flex flex-wrap gap-2">{mySeat.battlefield.filter((card) => /creature|planeswalker/i.test(card.typeLine)).map((card) => {
                const attackerBlockedBy = (blockers[card.uid] || []).map((uid) => mySeat.battlefield.find((permanent) => permanent.uid === uid)?.name).filter(Boolean).join(', ');
                const blockingAttackerUid = Object.entries(blockers).find(([, blockerUids]) => blockerUids.includes(card.uid))?.[0];
                const blockingAttackerName = blockingAttackerUid
                  ? seats.flatMap((seat) => seat.battlefield).find((permanent) => permanent.uid === blockingAttackerUid)?.name
                  : undefined;
                return <PlaymatCard key={card.uid} card={card} anthem={myAnthem} equipmentBonus={getEquipmentBonus(card, mySeat.battlefield)} battlefield={mySeat.battlefield} currentTurn={turnNumber} isAttacker={Boolean(attackers[card.uid])} attackerTarget={seats.find((seat) => seat.id === attackers[card.uid])?.name} isBlocker={allBlockedUids.includes(card.uid)} selectedBlocker={selectedBlockerUid === card.uid} blockerTarget={blockingAttackerName} blockedBy={attackerBlockedBy || undefined} combatText={combatText[card.uid]} combatAnim={combatAnims[card.uid]} onInspect={setHoveredCard} equipActive={equipSourceUid === card.uid} onEquip={activateEquip} onActivate={activateCardAbility} onCounter={(delta) => updateSeat('p1', (seat) => ({ ...seat, battlefield: seat.battlefield.map((permanent) => permanent.uid === card.uid ? { ...permanent, counters: permanent.counters + delta } : permanent) }))} onMove={(destination) => updateSeat('p1', (seat) => ({ ...seat, battlefield: seat.battlefield.filter((permanent) => permanent.uid !== card.uid), [destination]: [...seat[destination], card] }))} onTap={() => handleOwnedPermanentClick(card)} />;
              })}</div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-[1fr_auto] gap-3 pt-1.5 border-t border-amber-700/30">
              <div>
                <div className="text-[9px] uppercase tracking-wider text-amber-300/70 mb-1">Backline — Lands</div>
                <div className="flex flex-wrap gap-1">{renderStackedLands(mySeat.battlefield.filter((card) => /\bland\b/i.test(card.typeLine)), true)}</div>
              </div>
              <div>
                <div className="text-[9px] uppercase tracking-wider text-amber-300/70 mb-1">Artifacts &amp; Enchantments</div>
                <div className="flex flex-wrap gap-1">{mySeat.battlefield.filter((card) => !/\bland\b/i.test(card.typeLine) && !/creature|planeswalker/i.test(card.typeLine)).map((card) => <PlaymatCard key={card.uid} card={card} anthem={myAnthem} compact battlefield={mySeat.battlefield} onInspect={setHoveredCard} onTap={() => handleOwnedPermanentClick(card)} onEquip={activateEquip} onActivate={activateCardAbility} onCounter={(delta) => updateSeat('p1', (seat) => ({ ...seat, battlefield: seat.battlefield.map((permanent) => permanent.uid === card.uid ? { ...permanent, counters: permanent.counters + delta } : permanent) }))} onMove={(destination) => updateSeat('p1', (seat) => ({ ...seat, battlefield: seat.battlefield.filter((permanent) => permanent.uid !== card.uid), [destination]: [...seat[destination], card] }))} />)}</div>
                <div className="flex flex-wrap gap-1.5 mt-2">{mySeat.commandZone.map((cmd) => (<div key={cmd.uid} onClick={() => playCardFromHand('p1', cmd, true)} title={`Cast Commander (Tax +${mySeat.commanderTax})`} className="relative cursor-pointer"><PlaymatCard card={cmd} anthem={myAnthem} compact onInspect={setHoveredCard} /><span className="absolute -top-1.5 -right-1.5 px-1.5 py-0.5 rounded-full bg-amber-500 text-stone-950 text-[9px] font-black shadow flex items-center gap-0.5"><Crown className="w-2.5 h-2.5" />+{mySeat.commanderTax}</span></div>))}</div>
              </div>
            </div>
            <div className="pt-2 border-t border-amber-700/30"><div className="flex items-center justify-between text-[11px] mb-1.5"><span className="text-amber-300/80 font-bold uppercase tracking-wider">Hand ({mySeat.hand.length}) {mulliganBottomsLeft > 0 && <span className="text-red-400">— Click {mulliganBottomsLeft} card(s) to bottom</span>}</span><div className="flex items-center gap-2 text-[10px] font-bold"><button onClick={() => setZoneViewer({ title: 'Your Graveyard', cards: mySeat.graveyard })} className="px-2 py-0.5 rounded bg-stone-900 border border-amber-700/40 text-stone-300 hover:text-amber-200">🪦 Graveyard ({mySeat.graveyard.length})</button><button onClick={() => setZoneViewer({ title: 'Your Exile', cards: mySeat.exile })} className="px-2 py-0.5 rounded bg-stone-900 border border-amber-700/40 text-purple-300 hover:text-amber-200">🌀 Exile ({mySeat.exile.length})</button><span className="px-2 py-0.5 rounded bg-stone-900 border border-amber-700/40 text-amber-200">📚 Library ({mySeat.library.length})</span></div></div>
            <div className="flex items-end justify-center pt-4 pb-1 px-4 overflow-x-auto min-h-[11.5rem]">{mySeat.hand.map((c, idx) => { const mid = (mySeat.hand.length - 1) / 2, rot = (idx - mid) * 2.4, yOff = Math.abs(idx - mid) * 2.5, isLand = c.typeLine.toLowerCase().includes('land'), playable = canPlayCard(c, { isMyTurn, hasPriority: seats[prioritySeatIdx]?.id === 'p1', phase, stackEmpty: stack.length === 0, landPlayed: mySeat.landPlayed, availableMana: openMana(mySeat) }).ok && (isLand || canPayManaCost(c.manaCost, getManaSources(mySeat), 0, c.cmc).ok); return (<div key={c.uid} draggable onDragStart={() => setDraggedCard(c)} onDragEnd={() => setDraggedCard(null)} onMouseEnter={() => setHoveredCard(c)} onMouseLeave={() => setHoveredCard(null)} onClick={() => (mulliganBottomsLeft > 0 ? bottomCardFromHand(c) : playCardFromHand('p1', c))} style={{ transform: `rotate(${rot}deg) translateY(${yOff}px)` }} className={`relative w-32 h-44 -ml-5 first:ml-0 rounded-xl overflow-hidden border-2 transition-all duration-150 hover:!rotate-0 hover:!-translate-y-7 hover:z-30 cursor-pointer flex-shrink-0 shadow-2xl ${mulliganBottomsLeft > 0 ? 'border-red-500 ring-2 ring-red-500/60' : playable ? 'border-emerald-400 ring-2 ring-emerald-400/50' : 'border-amber-700/60 opacity-90'}`}><img src={c.imageNormal || MTG_CARD_BACK} alt={c.name} onError={fallbackCardImage} className="w-full h-full object-cover" />{c.isFoil && <div className="absolute inset-0 foil-auto-sweep pointer-events-none" />}</div>); })}</div></div>
          </div>
        )}
      </div>
      <div className="rounded-xl leather-panel brass-riveted-frame p-3 flex flex-col justify-between">
        <div>
          <div className="flex items-center justify-between border-b border-amber-700/40 pb-1.5 mb-2"><span className="text-[11px] font-serif font-bold tracking-wider text-amber-300 uppercase">Chronicle & Controls</span><span className="text-[10px] text-amber-200/70">Turn {turnNumber}</span></div>
          <div className={`space-y-1.5 ${chronicleExpanded ? 'max-h-[70vh]' : 'max-h-[26rem]'} overflow-y-auto pr-1 text-[11px]`}>{gameLog.map((g) => (<div key={g.id} className={`p-1.5 rounded-lg border ${g.isPhase ? 'bg-amber-950/50 border-amber-500/50 text-amber-200 font-bold' : 'bg-stone-950/75 border-amber-800/30 text-stone-200'} flex items-center gap-2`}>{g.img && <img src={g.img} alt="" onError={fallbackCardImage} className="w-6 h-8 rounded object-cover flex-shrink-0" />}<span>{g.text}</span></div>))}</div>
        </div>
        <div ref={toolbarRef} className="space-y-2 pt-2 border-t border-amber-700/40 relative">
          {menuOpen === 'actions' && mySeat && (<div className="absolute bottom-full left-0 right-0 mb-1.5 p-2 rounded-xl bg-stone-950 border border-amber-500/60 shadow-2xl space-y-1.5 z-[100] text-xs"><button onClick={() => { drawCards('p1', 1); setMenuOpen(null); }} className="w-full py-1.5 px-2 rounded bg-stone-900 hover:bg-amber-950/60 text-left text-amber-200 font-bold">+ Draw Card</button><button onClick={() => { createToken('p1', 'Soldier Token', [1, 1]); setMenuOpen(null); }} className="w-full py-1.5 px-2 rounded bg-stone-900 hover:bg-amber-950/60 text-left text-emerald-300 font-bold">+ Create 1/1 Token</button><button onClick={() => { setScryCards(mySeat.library.slice(0, 2)); setMenuOpen(null); }} className="w-full py-1.5 px-2 rounded bg-stone-900 hover:bg-amber-950/60 text-left text-sky-300 font-bold">👁 Scry 2</button><button onClick={() => { millCards('p1', 1); setMenuOpen(null); }} className="w-full py-1.5 px-2 rounded bg-stone-900 hover:bg-amber-950/60 text-left text-purple-300 font-bold">🪦 Mill 1</button><button onClick={() => { updateSeat('p1', (seat) => ({ ...seat, battlefield: seat.battlefield.map((card) => ({ ...card, tapped: false })) })); setMenuOpen(null); }} className="w-full py-1.5 px-2 rounded bg-stone-900 hover:bg-amber-950/60 text-left text-amber-200 font-bold">↻ Untap All Permanents</button><button onClick={() => { updateSeat('p1', (seat) => ({ ...seat, library: shuffle(seat.library) })); setMenuOpen(null); }} className="w-full py-1.5 px-2 rounded bg-stone-900 hover:bg-amber-950/60 text-left text-stone-200 font-bold">🔀 Shuffle Library</button></div>)}
          {menuOpen === 'more' && mySeat && (<div className="absolute bottom-full left-0 right-0 mb-1.5 p-2 rounded-xl bg-stone-950 border border-amber-500/60 shadow-2xl space-y-1.5 z-[100] text-xs"><button onClick={() => setAutoPassEnabled((enabled) => !enabled)} className="w-full py-1.5 px-2 rounded bg-stone-900 hover:bg-amber-950/60 text-left text-amber-200 font-bold">{autoPassEnabled ? '✓' : '○'} Auto-Pass Priority</button><button onClick={() => setCombatAnimationsEnabled((enabled) => !enabled)} className="w-full py-1.5 px-2 rounded bg-stone-900 hover:bg-amber-950/60 text-left text-sky-200 font-bold">{combatAnimationsEnabled ? '✓' : '○'} Combat Animations</button><button onClick={() => { setChronicleExpanded((expanded) => !expanded); setMenuOpen(null); }} className="w-full py-1.5 px-2 rounded bg-stone-900 hover:bg-amber-950/60 text-left text-emerald-200 font-bold">📜 View Pod Log / Chronicle</button><button onClick={() => { setStarted(false); setMenuOpen(null); }} className="w-full py-1.5 px-2 rounded bg-red-950/70 hover:bg-red-900 text-left text-red-200 font-bold">🚪 Leave Table</button></div>)}
          <div className="grid grid-cols-2 gap-1.5"><button onClick={() => setMenuOpen((m) => (m === 'actions' ? null : 'actions'))} className="py-1.5 rounded-lg bg-stone-900 border border-amber-700/50 text-amber-200 text-xs font-bold">⚡ Actions</button><button onClick={() => setMenuOpen((m) => (m === 'more' ? null : 'more'))} className="py-1.5 rounded-lg bg-stone-900 border border-amber-700/50 text-stone-300 text-xs font-bold">⚙ Table</button></div>
          <button onClick={() => passPriorityOrAdvance()} className="w-full py-2.5 rounded-xl bg-gradient-to-r from-amber-500 via-yellow-500 to-amber-600 text-stone-950 font-black text-xs tracking-wider shadow-lg hover:brightness-110 flex flex-col items-center leading-tight"><span>PASS / ADVANCE</span><span className="text-[9px] font-extrabold opacity-80">{passSubLabel}</span></button>
        </div>
      </div>
      {hoveredCard && (
        <div className="fixed right-4 top-24 z-[70] pointer-events-none w-56 rounded-2xl bg-stone-950 border-2 border-amber-400/80 shadow-2xl overflow-hidden">
          <img src={hoveredCard.imageNormal || MTG_CARD_BACK} alt={hoveredCard.name} onError={fallbackCardImage} className="w-full max-h-[19rem] object-contain bg-stone-950" />
          <div className="p-3 border-t border-amber-700/50 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-serif font-bold text-amber-200">{hoveredCard.name}</span>
              {hoveredCard.manaCost && <span className="text-xs text-amber-300">{hoveredCard.manaCost}</span>}
            </div>
            <div className="text-[11px] text-stone-300">{hoveredCard.typeLine}</div>
            {hoveredCard.oracleText && <div className="text-xs text-stone-100 whitespace-pre-wrap leading-relaxed">{hoveredCard.oracleText}</div>}
          </div>
        </div>
      )}
      {commanderReplacement && (
        <div className="fixed inset-0 z-[90] bg-black/75 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl leather-panel brass-riveted-frame p-5 space-y-3">
            <h3 className="font-serif font-bold text-amber-200">Commander replacement</h3>
            <p className="text-sm text-stone-200">{commanderReplacement.card.name} would go to your {commanderReplacement.destination}. Move it to the Command Zone instead?</p>
            <div className="grid grid-cols-2 gap-2">
              <button onClick={() => {
                const prompt = commanderReplacement;
                updateSeat(prompt.seatId, (seat) => ({
                  ...seat,
                  battlefield: seat.battlefield.filter((card) => card.uid !== prompt.card.uid),
                  commandZone: [...seat.commandZone, prompt.card],
                }));
                setCommanderReplacement(null);
              }} className="py-2 rounded-lg bg-amber-600 text-stone-950 text-xs font-bold">Move to Command Zone</button>
              <button onClick={() => {
                const prompt = commanderReplacement;
                updateSeat(prompt.seatId, (seat) => ({
                  ...seat,
                  battlefield: seat.battlefield.filter((card) => card.uid !== prompt.card.uid),
                  [prompt.destination]: [...seat[prompt.destination], prompt.card],
                }));
                setCommanderReplacement(null);
              }} className="py-2 rounded-lg border border-stone-700 text-stone-200 text-xs font-bold">Leave in {commanderReplacement.destination}</button>
            </div>
          </div>
        </div>
      )}
      {pendingAsEnters && (
        <div className="fixed inset-0 z-[95] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl leather-panel brass-riveted-frame p-5 space-y-4">
            <h3 className="font-serif font-bold text-amber-200">{pendingAsEnters.card.name} — choose {pendingAsEnters.choice === 'creatureType' ? 'a creature type' : 'a color'}</h3>
            {pendingAsEnters.choice === 'creatureType' ? (
              <>
                <select value={asEntersValue} onChange={(event) => setAsEntersValue(event.target.value)} className="w-full p-2 rounded bg-stone-950 border border-amber-700/60 text-stone-100">
                  {COMMON_CREATURE_TYPES.map((type) => <option key={type} value={type}>{type}</option>)}
                </select>
                <input value={customCreatureType} onChange={(event) => setCustomCreatureType(event.target.value)} placeholder="Or enter another creature type" className="w-full p-2 rounded bg-stone-950 border border-amber-700/60 text-stone-100 text-sm" />
              </>
            ) : (
              <select value={asEntersValue} onChange={(event) => setAsEntersValue(event.target.value)} className="w-full p-2 rounded bg-stone-950 border border-amber-700/60 text-stone-100">
                {MANA_COLORS.map((color) => <option key={color} value={color}>{({ W: 'White', U: 'Blue', B: 'Black', R: 'Red', G: 'Green' } as Record<string, string>)[color]}</option>)}
              </select>
            )}
            <button onClick={() => {
              const value = pendingAsEnters.choice === 'creatureType' ? customCreatureType.trim() || asEntersValue : asEntersValue;
              updateSeat(pendingAsEnters.seatId, (seat) => ({
                ...seat,
                battlefield: seat.battlefield.map((card) => card.uid === pendingAsEnters.card.uid
                  ? pendingAsEnters.choice === 'creatureType' ? { ...card, chosenCreatureType: value } : { ...card, chosenColor: value }
                  : card),
              }));
              setPendingAsEnters(null);
              setCustomCreatureType('');
            }} className="w-full py-2 rounded-lg bg-amber-600 text-stone-950 text-xs font-bold">Confirm choice</button>
          </div>
        </div>
      )}
      {pendingManaChoice && (
        <div className="fixed inset-0 z-[95] bg-black/75 flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl leather-panel brass-riveted-frame p-5 space-y-3">
            <h3 className="font-serif font-bold text-amber-200">Choose mana to add</h3>
            <div className="grid grid-cols-2 gap-2">
              {pendingManaChoice.colors.map((color) => (
                <button key={color} onClick={() => {
                  const seat = seats.find((candidate) => candidate.id === pendingManaChoice.seatId);
                  const source = seat?.battlefield.find((card) => card.uid === pendingManaChoice.sourceUid);
                  if (source) produceMana(pendingManaChoice.seatId, source, color, pendingManaChoice.amount);
                  setPendingManaChoice(null);
                }} className="py-2 rounded-lg bg-stone-900 border border-amber-700/60 text-amber-100 font-bold hover:border-amber-300">{color}</button>
              ))}
            </div>
            <button onClick={() => setPendingManaChoice(null)} className="w-full py-2 rounded-lg border border-stone-700 text-stone-300 text-xs">Cancel</button>
          </div>
        </div>
      )}
      {pendingSpellTarget && (
        <div className="fixed inset-0 z-[80] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-3xl rounded-2xl leather-panel brass-riveted-frame p-5 space-y-4">
            <div>
              <h3 className="font-serif font-bold text-amber-200">Choose a target for {pendingSpellTarget.card.name}</h3>
              <p className="text-xs text-stone-400 mt-1">{pendingSpellTarget.card.oracleText}</p>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 max-h-[60vh] overflow-y-auto">
              {getLegalTargets(toRulesState(), getTargetSpec(pendingSpellTarget.card.oracleText, pendingSpellTarget.seatId)!).map(({ player, card }) => (
                <button key={`${player.id}-${card.uid}`} onClick={() => { playCardFromHand(pendingSpellTarget.seatId, pendingSpellTarget.card, pendingSpellTarget.fromCommand, card.uid); setPendingSpellTarget(null); }} className="rounded-lg border border-amber-700/60 bg-stone-950 p-2 text-left hover:border-amber-300">
                  <img src={card.imageNormal || MTG_CARD_BACK} alt={card.name} onError={fallbackCardImage} className="w-full h-32 object-cover rounded" />
                  <div className="mt-1 text-xs font-bold text-amber-200 truncate">{card.name}</div>
                  <div className="text-[10px] text-stone-400">{player.name || player.id}</div>
                </button>
              ))}
            </div>
            {pendingSpellTarget.allowZero && <button onClick={() => { playCardFromHand(pendingSpellTarget.seatId, pendingSpellTarget.card, pendingSpellTarget.fromCommand, undefined, true); setPendingSpellTarget(null); }} className="w-full py-2 rounded-lg bg-amber-800/60 text-amber-100 text-xs font-bold">Choose 0 Targets / Done</button>}
            <button onClick={() => setPendingSpellTarget(null)} className="w-full py-2 rounded-lg border border-stone-700 text-stone-300 text-xs font-bold">Cancel</button>
          </div>
        </div>
      )}
           {openingOverlay && mySeat && <OpeningHandOverlay hand={mySeat.hand} seats={seats.map((s) => ({ id: s.id, name: s.name, commanderName: s.commandZone[0]?.name || 'Commander', commanderImage: s.commandZone[0]?.imageNormal || MTG_CARD_BACK }))} firstSeatName={seats[activeSeatIdx]?.name || 'You'} mulliganCount={mulliganCount} bottomsLeft={mulliganBottomsLeft} onKeep={() => { setOpeningOverlay(false); setCanMulligan(false); }} onMulligan={takeLondonMulligan} onBottomCard={bottomCardFromHand} />}
      {scryCards.length > 0 && (<div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"><div className="p-5 rounded-2xl leather-panel brass-riveted-frame max-w-md w-full space-y-3"><h3 className="font-serif font-bold text-amber-300">Scry ({scryCards.length}) — Keep on Top or Bottom</h3><div className="grid grid-cols-2 gap-3">{scryCards.map((sc) => (<div key={sc.uid} className="space-y-1.5"><img src={sc.imageNormal || MTG_CARD_BACK} alt={sc.name} onError={fallbackCardImage} className="rounded-lg border border-amber-500/40" /><div className="grid grid-cols-2 gap-1 text-[10px] font-bold"><button onClick={() => setScryCards((p) => p.filter((x) => x.uid !== sc.uid))} className="py-1 rounded bg-emerald-700 text-white">Top</button><button onClick={() => { updateSeat('p1', (s) => ({ ...s, library: [...s.library.filter((x) => x.uid !== sc.uid), sc] })); setScryCards((p) => p.filter((x) => x.uid !== sc.uid)); }} className="py-1 rounded bg-amber-800 text-amber-100">Bottom</button></div></div>))}</div></div></div>)}
      {zoneViewer && (<div onClick={() => setZoneViewer(null)} className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"><div onClick={(e) => e.stopPropagation()} className="p-5 rounded-2xl leather-panel brass-riveted-frame max-w-2xl w-full max-h-[80vh] overflow-y-auto space-y-3"><div className="flex justify-between items-center"><h3 className="font-serif font-bold text-amber-300">{zoneViewer.title} ({zoneViewer.cards.length})</h3><button onClick={() => setZoneViewer(null)} className="text-xs text-stone-400 hover:text-amber-200">Close ✕</button></div><div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">{zoneViewer.cards.map((zc) => <img key={zc.uid} src={zc.imageNormal || MTG_CARD_BACK} alt={zc.name} onError={fallbackCardImage} className="rounded-lg border border-amber-600/40" />)}</div></div></div>)}
    </div>
  );
};
