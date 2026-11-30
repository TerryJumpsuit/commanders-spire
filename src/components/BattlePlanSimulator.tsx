import React, { useState, useRef, useEffect } from 'react';
import { ArrowRight, Sparkles, CheckCircle2, ShoppingBag, Layers, ChevronDown, ChevronUp, ShieldCheck, AlertTriangle, Bot, ListChecks, Plus, Undo2 } from 'lucide-react';
import type { InventoryCard, ScryfallCacheEntry, CurrencyCode } from '../db/ledgerDb';
import type { SimulationResult } from '../engine/deckSimulator';
import { formatMoney, autocompleteCards, fetchCardByName } from '../services/scryfallService';
import { TactileCard } from './TactileCard';
import { getCardPrice } from './CardStackBoard';

const COLOR_SERIES = [
  { key: 'White', stroke: '#F8E7B9', fill: 'rgba(248, 231, 185, 0.22)' },
  { key: 'Blue', stroke: '#38BDF8', fill: 'rgba(56, 189, 248, 0.22)' },
  { key: 'Black', stroke: '#A855F7', fill: 'rgba(168, 85, 247, 0.22)' },
  { key: 'Red', stroke: '#F87171', fill: 'rgba(248, 113, 113, 0.22)' },
  { key: 'Green', stroke: '#4ADE80', fill: 'rgba(74, 222, 128, 0.22)' },
  { key: 'Multicolor', stroke: '#F5C767', fill: 'rgba(245, 199, 103, 0.22)' },
  { key: 'Colorless', stroke: '#94A3B8', fill: 'rgba(148, 163, 184, 0.18)' },
] as const;

const PIP_BAR_COLORS: Record<'W' | 'U' | 'B' | 'R' | 'G', string> = {
  W: '#F8E7B9', U: '#38BDF8', B: '#A855F7', R: '#F87171', G: '#4ADE80'
};
interface Props {
  deckCards: InventoryCard[];
  allInventory: InventoryCard[];
  cacheMap: Map<string, ScryfallCacheEntry>;
  sim: SimulationResult;
  currency: CurrencyCode;
  middleSlot?: React.ReactNode;
  onSwapCard: (cardId: number | undefined, targetName: string) => void;
  onAddCandidate?: (cardId: number | undefined, candidateName: string) => void;
  onCommitToDeck?: (cardId: number | undefined, newCardName: string) => void;
  lastUndoName?: string;
  onUndoCommit?: () => void;
  onGoToRequisitions?: () => void;
}


const LeylineSpellOverlay: React.FC<{
  arc: { id: number; target: 'sim' | 'deck'; sx: number; sy: number; ex: number; ey: number };
}> = ({ arc }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cvs = canvasRef.current;
    const ctx = cvs?.getContext('2d');
    if (!cvs || !ctx) return;
    cvs.width = window.innerWidth;
    cvs.height = window.innerHeight;
    const isSim = arc.target === 'sim';
    const cx = Math.max(arc.sx, arc.ex) + (isSim ? 175 : 195);
    const cy = isSim ? Math.min(arc.sy, arc.ey) - 45 : (arc.sy + arc.ey) / 2 + 30;
    const qBez = (t: number, p0: number, p1: number, p2: number) =>
      (1 - t) * (1 - t) * p0 + 2 * (1 - t) * t * p1 + t * t * p2;
    const dust = Array.from({ length: 135 }, () => ({
      tPos: Math.pow(Math.random(), 0.75),
      spread: (Math.random() - 0.5) * (6 + Math.random() * 26),
      driftX: (Math.random() - 0.35) * 24,
      driftY: (Math.random() - 0.65) * 24,
      r: 0.5 + Math.random() * 1.35,
      phase: Math.random() * Math.PI * 2,
    }));
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / 1100);
      ctx.clearRect(0, 0, cvs.width, cvs.height);
      const head = 1 - Math.pow(1 - Math.min(1, p / 0.82), 2.6);
      const tail = Math.max(0, head - 0.48);
      const fade = p > 0.72 ? 1 - (p - 0.72) / 0.28 : 1;
      for (let s = tail; s < head; s += 0.015) {
        const prog = (s - tail) / Math.max(0.01, head - tail);
        const x1 = qBez(s, arc.sx, cx, arc.ex), y1 = qBez(s, arc.sy, cy, arc.ey);
        const x2 = qBez(s + 0.016, arc.sx, cx, arc.ex), y2 = qBez(s + 0.016, arc.sy, cy, arc.ey);
        ctx.strokeStyle = `rgba(255, 218, 128, ${prog * prog * 0.78 * fade})`;
        ctx.lineWidth = 0.5 + prog * 2.6;
        ctx.shadowColor = '#F5C767'; ctx.shadowBlur = 12 * prog;
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
      }
      dust.forEach((d) => {
        if (d.tPos > head) return;
        const age = Math.min(1, (head - d.tPos) * 2.2 + (p > 0.75 ? (p - 0.75) * 3 : 0));
        const a = Math.max(0, (1 - age) * (0.5 + 0.5 * Math.sin(now * 0.02 + d.phase)) * fade);
        if (a <= 0.02) return;
        const bx = qBez(d.tPos, arc.sx, cx, arc.ex) + d.spread + d.driftX * age;
        const by = qBez(d.tPos, arc.sy, cy, arc.ey) + d.spread * 0.7 + d.driftY * age;
        ctx.fillStyle = `rgba(255, 226, 150, ${a})`;
        ctx.beginPath(); ctx.arc(bx, by, d.r, 0, Math.PI * 2); ctx.fill();
      });
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [arc]);
  return <canvas ref={canvasRef} className="fixed inset-0 pointer-events-none z-50" />;
};


export const BattlePlanSimulator: React.FC<Props> = ({
  deckCards, allInventory, cacheMap, sim, currency, middleSlot, onSwapCard, onAddCandidate, onCommitToDeck, lastUndoName, onUndoCommit, onGoToRequisitions
}) => {
  const [selectedSlotId, setSelectedSlotId] = useState<number | undefined>(
    () => (deckCards.find((c) => c.plannedUpgrade?.targetName) || deckCards.at(0))?.id
  );
    const [swapView, setSwapView] = useState<'leyline' | 'list'>('leyline');
  const [draftUpgradeName, setDraftUpgradeName] = useState('');
  const [stagedUpgradeName, setStagedUpgradeName] = useState('');
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [highlightIdx, setHighlightIdx] = useState(-1);
   const [openHelp, setOpenHelp] = useState<Record<string, boolean>>({});
  const toggleHelp = (key: string) => setOpenHelp((p) => ({ ...p, [key]: !p[key] }));
  const [advisorQuery, setAdvisorQuery] = useState('');
  const [advisorLoading, setAdvisorLoading] = useState(false);
  const [advisorNote, setAdvisorNote] = useState('');
  const [customAdvisorList, setCustomAdvisorList] = useState<SimulationResult['advisorSuggestions'] | null>(null);
  const [whyOpen, setWhyOpen] = useState<Record<string, boolean>>({});
    const askAdvisor = async (rawPrompt: string) => {
    const q = rawPrompt.trim();
    if (!q) { setCustomAdvisorList(null); setAdvisorNote(''); return; }
    setAdvisorQuery(q);
    setAdvisorLoading(true);
    setAdvisorNote('');
    try {
      const low = q.toLowerCase();
      const cmdCard = deckCards.find((c) => c.role === 'Commander');
      const cmdColors = cmdCard ? (cacheMap.get((cmdCard.name.split('//')[0] || '').trim().toLowerCase())?.colorIdentity || []) : [];
      const idClause = cmdColors.length > 0 ? `id<=${cmdColors.join('')}` : 'id=c';
      const budgetMatch = low.match(/(?:under|below|<|max)\s*[£$€]?\s*(\d+(?:\.\d+)?)/);
      const maxUsd = budgetMatch ? ` usd<=${(Number(budgetMatch[1]) * (currency === 'GBP' ? 1.27 : currency === 'EUR' ? 1.15 : 1)).toFixed(2)}` : '';
      let scryQ = `${idClause} f:commander${maxUsd} `;
      let roleTag = 'Synergy';
      if (low.includes('wipe') || low.includes('wrath') || low.includes('board')) { scryQ += '(o:"destroy all" or o:"exile all" or o:"damage to each creature") cmc<=5'; roleTag = 'Board Wipe'; }
      else if (low.includes('ramp') || low.includes('mana')) { scryQ += '(o:"search your library for a" o:"land" or (t:artifact o:"add {")) cmc<=3'; roleTag = 'Ramp'; }
      else if (low.includes('draw') || low.includes('card')) { scryQ += '(o:"draw two" or o:"draw three" or o:"whenever" o:"draw a card") cmc<=4'; roleTag = 'Card Draw'; }
      else if (low.includes('remov') || low.includes('destroy') || low.includes('exile') || low.includes('counter')) { scryQ += '(o:"destroy target" or o:"exile target" or o:"counter target") cmc<=3'; roleTag = 'Removal'; }
      else if (low.includes('tutor') || low.includes('search')) { scryQ += 'o:"search your library for a card" cmc<=4'; roleTag = 'Tutor'; }
      else if (low.includes('grave') || low.includes('yard')) { scryQ += '(o:"exile all graveyards" or o:"exile target card from a graveyard") cmc<=3'; roleTag = 'Graveyard Hate'; }
      else if (low.includes('cmc') || low.includes('curve') || low.includes('cheap')) { scryQ += 'cmc<=2 -t:land'; roleTag = 'Low-CMC Curve'; }
      else { scryQ += `o:"${q.replace(/"/g, '')}" cmc<=5`; roleTag = 'Custom Query'; }
      const res = await fetch(`/scryfall-api/cards/search?q=${encodeURIComponent(scryQ)}&order=edhrec`);
      const data = await res.json();
      const existing = new Set(deckCards.map((c) => c.name.toLowerCase()));
      const cutPool = deckCards
        .filter((c) => c.id != null && c.role !== 'Commander' && !c.plannedUpgrade?.targetName && !c.role.toLowerCase().includes('land'))
        .map((c) => ({ card: c, cmc: cacheMap.get((c.name.split('//')[0] || c.name).trim().toLowerCase())?.cmc ?? 0 }))
        .sort((a, b) => b.cmc - a.cmc);
      const picks = ((data.data || []) as Array<{ name: string; cmc?: number }>).filter((c) => !existing.has(c.name.toLowerCase())).slice(0, 5);
      if (picks.length === 0) { setAdvisorNote('No legal matches found in your Commander colors—try broader terms.'); setCustomAdvisorList([]); }
      else {
        setCustomAdvisorList(picks.map((card, idx) => {
          const cut = cutPool[idx];
          const inSpares = allInventory.some((i) => i.assignedDeck === null && i.name.toLowerCase() === card.name.toLowerCase());
          const inOther = allInventory.some((i) => i.assignedDeck && i.name.toLowerCase() === card.name.toLowerCase());
          return {
            name: card.name, role: roleTag,
            ownedStatus: inSpares ? 'Owned in Spares' : inOther ? 'In Another Deck' : 'Not Owned',
            reason: `${roleTag} (${card.cmc ?? 0} CMC)${cut ? ` • Cuts ${cut.cmc}-CMC slot` : ''}`,
            cutCardId: cut?.card.id, cutCardName: cut?.card.name, cutCardSlot: cut?.card.slot,
          };
        }));
      }
    } catch { setAdvisorNote('Scryfall search unavailable—check connection.'); }
    finally { setAdvisorLoading(false); }
  };

  const upgradeSlotRef = useRef<HTMLDivElement>(null);
  const listTabBtnRef = useRef<HTMLButtonElement>(null);
  const [dissolving, setDissolving] = useState(false);
  const [listPulse, setListPulse] = useState(false);
  const [spellArc, setSpellArc] = useState<{
    id: number; target: 'sim' | 'deck'; sx: number; sy: number; ex: number; ey: number;
  } | null>(null);

   const triggerSpellCast = (target: 'sim' | 'deck', cardNameHint?: string) => {
    const src = upgradeSlotRef.current?.getBoundingClientRect();
    if (!src) return;
    const sx = src.left + src.width / 2;
    const sy = src.top + src.height / 2;
    const hint = (cardNameHint || upgName || '').split('//')[0].trim().toLowerCase();
    const hintMeta = hint ? cacheMap.get(hint) : undefined;
    const stackEl = target === 'deck'
      ? (activeCard?.id ? document.querySelector(`[data-card-id="${activeCard.id}"]`) : null) ||
        (hintMeta?.typeLine ? document.querySelector(`[data-stack-title*="${hintMeta.typeLine.toLowerCase().includes('land') ? 'land' : hintMeta.typeLine.toLowerCase().includes('creature') ? 'creature' : ''}"]`) : null)
      : null;
    const dst = target === 'sim' ? listTabBtnRef.current?.getBoundingClientRect() : stackEl?.getBoundingClientRect();
    const ex = dst ? dst.left + dst.width / 2 : sx - 140;
    const ey = dst ? Math.min(window.innerHeight - 16, Math.max(16, dst.top + 18)) : Math.min(window.innerHeight - 24, src.bottom + 150);
    setDissolving(true);
    setSpellArc({ id: Date.now(), target, sx, sy, ex, ey });
    window.setTimeout(() => setDissolving(false), 580);
    if (target === 'sim') {
      window.setTimeout(() => setListPulse(true), 780);
      window.setTimeout(() => setListPulse(false), 1450);
    }
    window.setTimeout(() => setSpellArc(null), 1200);
  };
    const rate = currency === 'GBP' ? 1 : currency === 'EUR' ? 1 / 0.85 : 1.27;
  const activeCard = deckCards.find((c) => c.id === selectedSlotId) || deckCards.at(0);
  const sortedDeckCards = [...deckCards].sort((a, b) => a.name.localeCompare(b.name));
  const jumpSelectByLetter = (e: React.KeyboardEvent<HTMLSelectElement>) => {
    if (e.key.length !== 1 || !/[a-z0-9]/i.test(e.key) || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    const ch = e.key.toLowerCase();
    const matches = sortedDeckCards.filter((c) => c.name.toLowerCase().startsWith(ch));
    if (matches.length === 0) return;
    const curIdx = matches.findIndex((c) => c.id === activeCard?.id);
    const next = matches[(curIdx + 1) % matches.length];
    if (next?.id != null) { setSelectedSlotId(next.id); setDraftUpgradeName(''); setSuggestions([]); }
  };

  const curMeta = activeCard ? cacheMap.get((activeCard.name.split('//').at(0) || activeCard.name).trim().toLowerCase()) : undefined;
  const curPrice = activeCard ? getCardPrice(activeCard, curMeta, currency) : 0;
    const upgName = stagedUpgradeName || activeCard?.plannedUpgrade?.targetName?.trim() || '';
  const upgMeta = upgName ? cacheMap.get((upgName.split('//').at(0) || upgName).trim().toLowerCase()) : undefined;

  const getUpgradeOwnership = (target: string, deckName: string | null) => {
    const meta = cacheMap.get((target.split('//').at(0) || target).trim().toLowerCase());
    const inSpares = allInventory.find((i) => i.assignedDeck === null && i.name.toLowerCase() === target.toLowerCase());
    if (inSpares) return { type: 'in-spares' as const, label: 'Owned in Spares', cost: 0, meta };
    const inDeck = allInventory.find((i) => i.assignedDeck && i.assignedDeck !== deckName && i.name.toLowerCase() === target.toLowerCase());
    if (inDeck) return { type: 'in-other-deck' as const, label: `In ${inDeck.assignedDeck}`, cost: 0, meta };
    return { type: 'to-buy' as const, label: 'Send to Requisitions', cost: (meta?.priceGbp || 0) * rate, meta };
  };

  const ownershipStatus = upgName && activeCard ? getUpgradeOwnership(upgName, activeCard.assignedDeck) : null;
  const powerDelta = +(sim.powerLevelUpgraded - sim.powerLevelCurrent).toFixed(2);
  const valueDelta = +((sim.upgradedValueGbp - sim.currentValueGbp) * rate).toFixed(2);
  const cmcDelta = +(sim.avgCmcNoLandsUpgraded - sim.avgCmcNoLandsCurrent).toFixed(2);
  const idealDelta = +(sim.probIdealOpening7 - sim.probIdealCurrent).toFixed(1);
  const maxCurve = Math.max(...sim.manaCurve.map((b) => Math.max(b.currentTotal, b.upgradedTotal)), 4);
  const maxCurrentColorCurve = Math.max(
    ...sim.manaCurve.flatMap((b) => COLOR_SERIES.map((s) => b.currentColors[s.key])),
    3
  );
  const maxPipBar = Math.max(...sim.manaBalance.map((m) => Math.max(m.curPips, m.curProducers, m.pips, m.producers)), 1);
   const stageCandidateCard = async (rawName: string) => {
    const clean = rawName.trim();
    if (!clean) return;
    setDraftUpgradeName('');
    setSuggestions([]);
    setHighlightIdx(-1);
    const exact = await fetchCardByName(clean);
    setStagedUpgradeName(exact?.displayName || clean);
  };

  const commitUpgrade = async (rawName: string, castSpell = false) => {
    const clean = rawName.trim();
    if (!activeCard || !clean) return;
    if (castSpell) triggerSpellCast('sim');
    setDraftUpgradeName('');
    setSuggestions([]);
    setHighlightIdx(-1);
    const exact = await fetchCardByName(clean);
    const resolvedName = exact?.displayName || clean;
    setStagedUpgradeName(resolvedName);
    onSwapCard(activeCard.id, resolvedName);
    if (onAddCandidate) onAddCandidate(activeCard.id, resolvedName);
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' && suggestions.length > 0) {
      e.preventDefault();
      setHighlightIdx((p) => (p + 1) % suggestions.length);
    } else if (e.key === 'ArrowUp' && suggestions.length > 0) {
      e.preventDefault();
      setHighlightIdx((p) => (p <= 0 ? suggestions.length - 1 : p - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const chosen = highlightIdx >= 0 && suggestions[highlightIdx] ? suggestions[highlightIdx] : suggestions[0] || draftUpgradeName;
      stageCandidateCard(chosen);
    }
  };


  const buildSmoothPath = (pts: Array<{ x: number; y: number }>) => {
    if (pts.length === 0) return '';
    return pts.reduce((acc, pt, i, arr) => {
      if (i === 0) return `M ${pt.x},${pt.y}`;
      const prev = arr[i - 1];
      const cx = (prev.x + pt.x) / 2;
      return `${acc} C ${cx},${prev.y} ${cx},${pt.y} ${pt.x},${pt.y}`;
    }, '');
  };
  return (
    <div className="deck-mat-felt rounded-2xl p-3.5 sm:p-4 space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-2.5">
        <MetricPlaque label="Current Deck Size" mainValue={`${sim.totalCards} / 100`} subText={sim.totalCards === 100 ? 'Commander Legal' : `${100 - sim.totalCards} remaining`} deltaText={sim.totalCards === 100 ? 'LEGAL' : `${sim.totalCards - 100}`} highlight={sim.totalCards === 100} helpOpen={!!openHelp.size} onToggleHelp={() => toggleHelp('size')} helpText="Current card count in your active deck (100 required)." />
        <MetricPlaque label="Current Deck Value" mainValue={formatMoney(sim.currentValueGbp * rate, currency)} subText="Active Deck Total" deltaText="Baseline" highlight={false} helpOpen={!!openHelp.val} onToggleHelp={() => toggleHelp('val')} helpText="Live market value of your currently equipped deck." />
        <MetricPlaque label="Current Power Scale" mainValue={`${sim.powerLevelCurrent.toFixed(2)} / 10`} subText="Active Deck Rating" deltaText="Baseline" highlight={false} helpOpen={!!openHelp.pow} onToggleHelp={() => toggleHelp('pow')} helpText="Calculated from current non-land Avg Mana Value, Tutors (+0.35), and Game Changers (+0.45)." />
        <MetricPlaque label="Current Bracket" mainValue={sim.bracketCurrent.replace(/\s*\(.*\)/, '')} subText={sim.bracketCurrent.match(/\((.*)\)/)?.at(1) || 'Core'} deltaText="Baseline" highlight={false} helpOpen={!!openHelp.brk} onToggleHelp={() => toggleHelp('brk')} helpText="Bracket 2 (Core): 0 Tutors/GCs. Bracket 3 (Upgraded): 1–3. Bracket 4 (Optimized): 4+." />
        <MetricPlaque label="Current Avg CMC" mainValue={sim.avgCmcNoLandsCurrent.toFixed(2)} subText="Non-Land Spells" deltaText="Baseline" highlight={false} helpOpen={!!openHelp.cmc} onToggleHelp={() => toggleHelp('cmc')} helpText="Average mana cost of non-land spells in your current deck." />
        <MetricPlaque label="Current Opening 7" mainValue={`${sim.probIdealCurrent}% Ideal`} subText={`Screw: ${sim.probScrewOpening7}% • Flood: ${sim.probFloodOpening7}%`} deltaText="2–4 Lands" highlight={sim.probIdealCurrent >= 55} helpOpen={!!openHelp.odds} onToggleHelp={() => toggleHelp('odds')} helpText="Hypergeometric opening 7-card draw probabilities for your current mana base." />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="deck-mat-slate rounded-2xl p-4 space-y-2">
          <div className="flex items-center justify-between">
            <h4 className="font-codex text-xs font-bold text-[#F5C767]">Current Mana Curve by Color</h4>
            <button type="button" onClick={() => toggleHelp('curve')} className="text-[10px] text-[#B5A692] hover:text-[#F5C767] cursor-pointer">How to read ▾</button>
          </div>
          {openHelp.curve && <p className="text-[10px] text-[#B5A692] bg-[#111317] p-2 rounded">Y-Axis = Number of non-land spells. X-Axis = Mana Value (0 to 6+). Each colored leyline represents a color in your current deck.</p>}
                           <svg viewBox="0 0 460 225" className="w-full h-60 bg-[#111317] rounded-xl px-2 py-1.5">
            <text x="11" y="108" textAnchor="middle" fill="#B5A692" fontSize="10" transform="rotate(-90 11 108)">Spells</text>
            <text x="242" y="220" textAnchor="middle" fill="#B5A692" fontSize="10">Mana Cost (CMC)</text>
            {[0, 0.5, 1].map((t) => {
              const gy = 190 - Math.round(t * 162);
              const val = Math.round(t * maxCurrentColorCurve);
              return (
                <g key={t}>
                  <line x1="38" y1={gy} x2="442" y2={gy} stroke="#262930" strokeDasharray="3 3" strokeWidth="1" />
                  <text x="33" y={gy + 3.5} textAnchor="end" fill="#B5A692" fontSize="10">{val}</text>
                </g>
              );
            })}
            {Array.from({ length: 7 }, (_, i) => (
              <text key={i} x={46 + i * 64.5} y={205} textAnchor="middle" fill="#B5A692" fontSize="11">{i === 6 ? '6+' : i}</text>
            ))}
            {COLOR_SERIES.map((s) => {
              const vals = sim.manaCurve.map((b) => b.currentColors[s.key]);
              if (vals.every((v) => v === 0)) return null;
              const pts = vals.map((v, idx) => ({ x: 46 + idx * 64.5, y: 190 - Math.round((v / maxCurrentColorCurve) * 162) }));
              const curveD = buildSmoothPath(pts);
              return (
                <g key={s.key}>
                  <path d={`${curveD} L 433,190 L 46,190 Z`} fill={s.fill} />
                  <path d={curveD} fill="none" stroke={s.stroke} strokeWidth="2.4" strokeLinecap="round" />
                </g>
              );
            })}
          </svg>

          <div className="flex flex-wrap gap-2 text-[10px] text-[#B5A692]">
            {COLOR_SERIES.filter((s) => sim.manaCurve.some((b) => b.currentColors[s.key] > 0)).map((s) => (
              <span key={s.key} className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full" style={{ backgroundColor: s.stroke }} />{s.key}</span>
            ))}
          </div>
        </div>
        <div className="deck-mat-slate rounded-2xl p-4 space-y-2">
          <h4 className="font-codex text-xs font-bold text-[#F5C767]">Current Mana Pips vs. Producers</h4>
          <div className="flex items-end justify-around h-36 bg-[#111317] rounded-xl p-3 pt-5">
            {sim.manaBalance.map((m) => (
              <div key={m.code} className="flex flex-col items-center gap-1 h-full justify-end">
                <span className="text-[9px] font-mono text-[#B5A692] codex-num">{m.curPips}/{m.curProducers}</span>
                <div className="flex items-end gap-1 h-20">
                  <div title={`${m.name} Pips: ${m.curPips}`} style={{ height: `${Math.max(4, Math.round((m.curPips / maxPipBar) * 76))}px`, backgroundColor: PIP_BAR_COLORS[m.code], opacity: 0.45 }} className="w-3 rounded-t" />
                  <div title={`${m.name} Producers: ${m.curProducers}`} style={{ height: `${Math.max(4, Math.round((m.curProducers / maxPipBar) * 76))}px`, backgroundColor: PIP_BAR_COLORS[m.code] }} className="w-3 rounded-t shadow" />
                </div>
                <span className="text-[9px] font-bold text-[#F3EAD8]">{m.name}</span>
              </div>
            ))}
          </div>
          <div className="flex justify-between text-[10px] text-[#B5A692]">
            <span>Faded Bar = Spell Pips</span><span>Solid Bar = Land Producers</span>
          </div>
          <div className="space-y-1 text-[11px] pt-1 border-t border-[#3A2D22]">
            {sim.roleDiagnostics.map((r) => (
              <div key={r.label} className="flex justify-between">
                <span className="text-[#F3EAD8]">{r.label} ({r.target})</span>
                <span className={`font-mono font-bold codex-num ${r.status === 'On Target' ? 'text-[#68B684]' : 'text-amber-300'}`}>{r.current} ({r.status})</span>
              </div>
            ))}
          </div>
        </div>
         <div className="deck-mat-slate rounded-2xl p-4 space-y-2 flex flex-col justify-between">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-1">
              <h4 className="font-codex text-xs font-bold text-[#F5C767] flex items-center gap-1.5"><Bot className="w-4 h-4" /> Bound Arcane Advisor</h4>
              {customAdvisorList !== null && (
                <button type="button" onClick={() => { setCustomAdvisorList(null); setAdvisorQuery(''); setAdvisorNote(''); }} className="text-[10px] text-[#F5C767] hover:underline cursor-pointer">Reset</button>
              )}
            </div>
            <div className="flex flex-wrap gap-1">
              {['Ramp', 'Draw', 'Removal', 'Lower CMC'].map((chip) => (
                <button key={chip} type="button" onClick={() => askAdvisor(chip)} className="px-2 py-0.5 rounded bg-[#14100E] hover:bg-[#281F18] border border-[#4A3828] text-[10px] text-[#D8CBB8] hover:text-[#F5C767] cursor-pointer">{chip}</button>
              ))}
            </div>
            {advisorNote && <p className="text-[10px] text-amber-300">{advisorNote}</p>}
            <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1 text-[11px]">
              {(customAdvisorList ?? sim.advisorSuggestions).map((sug) => {
                const cutMeta = sug.cutCardName ? cacheMap.get((sug.cutCardName.split('//')[0] || sug.cutCardName).trim().toLowerCase()) : undefined;
                const isWhy = Boolean(whyOpen[sug.name]);
                return (
                  <div key={sug.name} className="bg-[#111317] border border-[#2C241D] rounded-lg p-2 space-y-1">
                    <div className="flex items-center justify-between gap-1">
                      <strong className="text-[#F3EAD8] truncate">{sug.name}</strong>
                      <div className="flex items-center gap-1 shrink-0">
                        <button type="button" onClick={() => setWhyOpen((p) => ({ ...p, [sug.name]: !p[sug.name] }))} className="px-1.5 py-0.5 rounded bg-[#1A1410] text-[#B5A692] hover:text-[#F5C767] border border-[#3A2D22] text-[10px] cursor-pointer">Why?</button>
                        <button type="button" onClick={() => { const tid = sug.cutCardId ?? activeCard?.id; if (!tid) return; setSelectedSlotId(tid); stageCandidateCard(sug.name); }} className="px-2 py-0.5 rounded bg-[#281F18] text-[#F5C767] border border-[#7C643E] text-[10px] font-semibold hover:bg-[#3A2C21] cursor-pointer">+ Stage</button>
                      </div>
                    </div>
                    {sug.cutCardName && (
                      <div className="text-[10px] text-amber-300/90 flex items-center gap-1">
                        <span>Replace:</span>
                        <strong className="text-[#F3EAD8] truncate">#{sug.cutCardSlot} {sug.cutCardName}</strong>
                      </div>
                    )}
                    <div className="text-[10px] text-[#B5A692]">{sug.reason} • <span className={sug.ownedStatus === 'Not Owned' ? 'text-rose-300' : 'text-[#68B684]'}>{sug.ownedStatus}</span></div>
                    {isWhy && (
                      <div className="text-[10px] text-[#D8CBB8] bg-[#16110E] border border-[#3A2D22] rounded px-2 py-1 leading-snug">
                        Targets <strong>{sug.role}</strong> slot.{sug.cutCardName ? ` Replaces #${sug.cutCardSlot} ${sug.cutCardName} (${cutMeta?.cmc ?? '?'} CMC, ${cutMeta?.typeLine?.split('—')[0]?.trim() || 'Spell'}) to streamline curve and improve consistency.` : ''}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
          <form onSubmit={(e) => { e.preventDefault(); askAdvisor(advisorQuery); }} className="flex gap-1 pt-1 border-t border-[#2C241D]">
            <input type="text" value={advisorQuery} onChange={(e) => setAdvisorQuery(e.target.value)} placeholder='Ask e.g. "board wipes", "draw under £5"...' className="flex-1 min-w-0 bg-[#14100E] border border-[#4A3828] rounded-lg px-2 py-1 text-[10px] text-[#F3EAD8] outline-none focus:border-[#B5945B]" />
            <button type="submit" disabled={advisorLoading} className="arcane-btn px-2.5 py-1 rounded-lg text-[10px] font-bold cursor-pointer shrink-0">{advisorLoading ? '...' : 'Ask'}</button>
          </form>
        </div>

      </div>

      <div className="leather-panel rounded-xl px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-codex font-bold text-[#F5C767] flex items-center gap-1.5">
          <ShieldCheck className="w-4 h-4" /> Rules Compliance:
        </span>
        <div className="flex flex-wrap gap-2">
          {Object.values(sim.compliance).map((c) => (
            <span key={c.label} className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold flex items-center gap-1 ${c.ok ? 'bg-[#1E3A2F] text-[#8EE4B5] border border-[#4CA67A]/50' : 'bg-rose-950 text-rose-200 border border-rose-500/60'}`}>
              {c.ok ? <CheckCircle2 className="w-3 h-3" /> : <AlertTriangle className="w-3 h-3" />} {c.label}
            </span>
          ))}
        </div>
      </div>

      {middleSlot}
      <div className="leather-panel rounded-2xl p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b brass-divider pb-3">
          <div>
            <h3 className="font-codex text-sm font-bold text-[#F5C767]">Tactical Upgrade Simulator — Leyline &amp; Side-by-Side Impact</h3>
            <p className="text-[11px] text-[#B5A692]">Inspect single-card deltas on Leyline Stage or full upgraded deck impact in Side-by-Side List</p>
          </div>
                   <div className="flex items-center gap-2">
            {onUndoCommit && lastUndoName && (
              <button type="button" onClick={onUndoCommit} title={`Restore ${lastUndoName} (Ctrl+Z)`} className="px-2.5 py-1 rounded-lg bg-[#281F18] hover:bg-[#3A2C21] border border-[#F5C767]/70 text-[#F5C767] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer">
                <Undo2 className="w-3.5 h-3.5" /> Undo ({lastUndoName})
              </button>
            )}
            <div className="bg-[#14100E] border border-[#4A3828] rounded-lg p-0.5 flex text-[11px]">
              <button type="button" onClick={() => setSwapView('leyline')} className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer ${swapView === 'leyline' ? 'arcane-active' : 'text-[#B5A692]'}`}>Leyline Stage</button>
             <button
              ref={listTabBtnRef}
              type="button"
              onClick={() => setSwapView('list')}
              className={`px-2.5 py-1 rounded-md font-semibold flex items-center gap-1 cursor-pointer transition-all duration-500 ${
                swapView === 'list' ? 'arcane-active' : 'text-[#B5A692]'
              } ${listPulse ? 'ring-2 ring-[#F5C767]/80 shadow-[0_0_16px_rgba(245,199,103,0.45)] text-[#F5C767]' : ''}`}
            >
                           <ListChecks className="w-3.5 h-3.5" /> Side-by-Side List
            </button>

            </div>
          </div>
        </div>

        {swapView === 'leyline' ? (
          <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] gap-4 items-center">
            <div className="recessed-card-slot rounded-2xl p-3.5 flex flex-col items-center space-y-2.5">
              <span className="text-[10px] font-codex uppercase tracking-widest text-[#B5A692]">Current Slot #{activeCard?.slot}</span>
              {activeCard && <div className="w-56"><TactileCard name={activeCard.name} imageUrl={activeCard.customImageUrl || curMeta?.imageNormal} priceLabel={formatMoney(curPrice, currency)} setBadge={activeCard.setCode || curMeta?.setCode} isFoil={activeCard.foil} draggable={false} /></div>}
                           <select value={activeCard?.id || ''} onKeyDown={jumpSelectByLetter} onChange={(e) => { setSelectedSlotId(Number(e.target.value)); setDraftUpgradeName(''); setSuggestions([]); }} className="w-full max-w-[235px] bg-[#14100E] border border-[#B5945B]/50 rounded-lg px-2.5 py-1.5 text-[11px] text-[#F3EAD8] outline-none">
                {sortedDeckCards.map((c) => <option key={c.uid} value={c.id}>{c.name} (#{c.slot}) {c.plannedUpgrade?.targetName ? `→ ${c.plannedUpgrade.targetName}` : ''}</option>)}
              </select>
            </div>
            <div className="flex flex-col items-center justify-center py-2 min-w-[230px]">
              <svg className="w-44 h-10 overflow-visible" viewBox="0 0 160 40">
                <path d="M 6 20 C 48 2, 112 38, 154 20" fill="none" stroke="#F5C767" strokeWidth="2.5" className={upgName ? 'leyline-active-stroke' : 'opacity-30'} />
                <circle cx="6" cy="20" r="3.5" fill="#F5C767" /><circle cx="154" cy="20" r="3.5" fill="#F5C767" />
              </svg>
              <div className="brass-plaque-badge rounded-xl px-3.5 py-2.5 text-center space-y-1.5 -mt-1 z-10 w-full text-[11px] codex-num">
                {upgName && ownershipStatus ? (
                  <>
                    <div className="text-[10px] font-bold uppercase text-[#F5C767] flex items-center justify-center gap-1">
                      {ownershipStatus.type === 'to-buy' ? <><ShoppingBag className="w-3 h-3 text-rose-400" /><span className="text-rose-300">Buy: {formatMoney(ownershipStatus.cost, currency)}</span></> : <><Layers className="w-3 h-3 text-[#68B684]" /><span className="text-[#68B684]">{ownershipStatus.label}</span></>}
                    </div>
                    <div className="font-mono font-bold text-[#F3EAD8]">
                      Cost Delta: {((upgMeta ? upgMeta.priceGbp * rate : ownershipStatus.cost) - curPrice) >= 0 ? '+' : ''}{formatMoney((upgMeta ? upgMeta.priceGbp * rate : ownershipStatus.cost) - curPrice, currency)}
                    </div>
                    <div className="border-t border-[#7C643E]/40 pt-1.5 space-y-1 text-left text-[10px] text-[#D8CBB8]">
                      <div className="flex justify-between"><span>CMC Change:</span><strong>{curMeta?.cmc ?? 0} → {upgMeta?.cmc ?? 0}</strong></div>
                      <div className="flex justify-between"><span>Power Scale:</span><strong className={powerDelta >= 0 ? 'text-[#68B684]' : 'text-amber-300'}>{sim.powerLevelCurrent.toFixed(2)} → {sim.powerLevelUpgraded.toFixed(2)} ({powerDelta >= 0 ? `+${powerDelta}` : powerDelta})</strong></div>
                      <div className="flex justify-between"><span>Bracket Impact:</span><strong>{sim.bracketUpgraded.replace(/\s*\(.*\)/, '')}</strong></div>
                      <div className="flex justify-between"><span>Avg Mana Value:</span><strong>{sim.avgCmcNoLandsCurrent.toFixed(2)} → {sim.avgCmcNoLandsUpgraded.toFixed(2)} ({cmcDelta >= 0 ? `+${cmcDelta}` : cmcDelta})</strong></div>
                      <div className="flex justify-between"><span>Opening 7 Odds:</span><strong>{sim.probIdealCurrent}% → {sim.probIdealOpening7}% ({idealDelta >= 0 ? `+${idealDelta}%` : `${idealDelta}%`})</strong></div>
                    </div>
                  </>
                ) : (
                  <div className="text-[11px] text-[#B5A692] flex items-center justify-center gap-1"><ArrowRight className="w-3 h-3 text-[#B5945B]" /> Stage Upgrade</div>
                )}
              </div>
            </div>
            <div className="recessed-card-slot rounded-2xl p-3.5 flex flex-col items-center space-y-2.5">
               <span className="text-[10px] font-codex uppercase tracking-widest text-[#F5C767]">Planned Upgrade</span>
              <div
                ref={upgradeSlotRef}
                className={`w-56 transition-all duration-500 ease-out ${
                  dissolving
                    ? 'opacity-0 -translate-y-4 scale-75 -rotate-6 blur-sm brightness-200 drop-shadow-[0_0_24px_rgba(245,199,103,0.95)]'
                    : 'opacity-100 translate-y-0 scale-100 rotate-0'
                }`}
              >
                {upgName ? (
                  <TactileCard
                    name={upgName}
                    imageUrl={upgMeta?.imageNormal}
                    priceLabel={formatMoney((upgMeta ? upgMeta.priceGbp * rate : ownershipStatus?.cost || 0), currency)}
                    setBadge={upgMeta?.setCode}
                    draggable={false}
                  />
                ) : (
                  <div className="w-56 h-72 rounded-xl border border-dashed border-[#B5945B]/35 flex flex-col items-center justify-center p-3 text-center text-xs text-[#B5A692]"><Sparkles className="w-5 h-5 text-[#B5945B]/60 mb-1" />Empty Upgrade Slot</div>
                )}
              </div>
              {upgName && ownershipStatus && (
                <div className="flex items-center justify-center gap-1.5 w-full max-w-[260px]">
                  <button type="button" onClick={() => onGoToRequisitions && onGoToRequisitions()} className={`px-2.5 py-1 rounded text-[10px] font-bold cursor-pointer flex items-center gap-1 ${ownershipStatus.type === 'to-buy' ? 'bg-rose-950 text-rose-200 border border-rose-500/60' : 'bg-[#1E3A2F] text-[#8EE4B5] border border-[#4CA67A]/50'}`}>
                    <ShoppingBag className="w-3 h-3" /> {ownershipStatus.label}
                  </button>
                                   <button type="button" onClick={() => { setStagedUpgradeName(''); onSwapCard(activeCard?.id, ''); }} className="px-2.5 py-1 rounded text-[10px] bg-[#241B17] hover:bg-rose-950 text-rose-300 border border-[#4A3828] cursor-pointer">Clear</button>
                </div>
              )}
              <div className="relative w-full max-w-[290px] flex gap-1">
                <input type="text" value={draftUpgradeName} onChange={async (e) => { const v = e.target.value; setDraftUpgradeName(v); setHighlightIdx(-1); setSuggestions(v.trim().length >= 2 ? (await autocompleteCards(v)).slice(0, 6) : []); }} placeholder="Search upgrade card..." onKeyDown={handleSearchKeyDown} className="flex-1 min-w-0 bg-[#14100E] border border-[#4A3828] rounded-lg px-2 py-1 text-[11px] text-[#F3EAD8] outline-none" />
                             <button type="button" onClick={() => { const t = draftUpgradeName.trim() || upgName; if (t && onCommitToDeck) { triggerSpellCast('deck', t); onCommitToDeck(activeCard?.id, t); setDraftUpgradeName(''); setStagedUpgradeName(''); } }} className="px-2 py-1 rounded-lg bg-[#1E3A2F] hover:bg-[#274B3C] text-[#8EE4B5] border border-[#4CA67A]/60 text-[10px] font-bold cursor-pointer shrink-0">+ Deck</button>
                <button type="button" onClick={() => commitUpgrade(draftUpgradeName || upgName, true)} className="arcane-btn px-2 py-1 rounded-lg text-[10px] font-bold cursor-pointer shrink-0">+ Sim</button>
                {suggestions.length > 0 && (
                  <div className="absolute left-0 right-0 bottom-full mb-1 bg-[#1A1410] border border-[#B5945B] rounded-lg shadow-2xl z-50 overflow-hidden">
                    {suggestions.map((s, idx) => <button key={s} type="button" onMouseDown={() => stageCandidateCard(s)} className={`w-full text-left px-2.5 py-1.5 text-[11px] cursor-pointer ${idx === highlightIdx ? 'bg-[#3A2C21] text-[#F5C767] font-bold' : 'text-[#F3EAD8] hover:bg-[#281F18]'}`}>{s}</button>)}
                  </div>
                )}

              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            <div className="bg-[#16110E] border border-[#4A3828] rounded-xl p-3 flex flex-wrap items-center gap-2 text-xs">
              <span className="font-codex font-bold text-[#F5C767]">Queue Upgrade:</span>
                           <select value={activeCard?.id || ''} onKeyDown={jumpSelectByLetter} onChange={(e) => setSelectedSlotId(Number(e.target.value))} className="bg-[#14100E] border border-[#4A3828] rounded-lg px-2.5 py-1.5 text-xs text-[#F3EAD8] outline-none max-w-[230px]">
                {sortedDeckCards.map((c) => <option key={c.uid} value={c.id}>{c.name} (#{c.slot})</option>)}
              </select>
              <div className="relative flex-1 min-w-[200px] flex gap-1.5">
                <input type="text" value={draftUpgradeName} onChange={async (e) => { const v = e.target.value; setDraftUpgradeName(v); setHighlightIdx(-1); setSuggestions(v.trim().length >= 2 ? (await autocompleteCards(v)).slice(0, 6) : []); }} placeholder="Search upgrade card (↓ & Enter)..." onKeyDown={handleSearchKeyDown} className="flex-1 bg-[#14100E] border border-[#4A3828] rounded-lg px-3 py-1.5 text-xs text-[#F3EAD8] outline-none" />
                <button type="button" onClick={() => { if (draftUpgradeName.trim() && onCommitToDeck) { onCommitToDeck(activeCard?.id, draftUpgradeName.trim()); setDraftUpgradeName(''); } }} className="px-2.5 py-1.5 rounded-lg bg-[#1E3A2F] text-[#8EE4B5] border border-[#4CA67A]/60 text-xs font-bold cursor-pointer shrink-0">+ Deck</button>
                <button type="button" onClick={() => commitUpgrade(draftUpgradeName)} className="arcane-btn px-2.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer flex items-center gap-1 shrink-0"><Plus className="w-3.5 h-3.5" /> Sim</button>
                {suggestions.length > 0 && (
                  <div className="absolute left-0 right-0 top-full mt-1 bg-[#1A1410] border border-[#B5945B] rounded-lg shadow-2xl z-50 overflow-hidden">
                    {suggestions.map((s, idx) => <button key={s} type="button" onMouseDown={() => commitUpgrade(s)} className={`w-full text-left px-3 py-1.5 text-xs cursor-pointer ${idx === highlightIdx ? 'bg-[#3A2C21] text-[#F5C767] font-bold' : 'text-[#F3EAD8] hover:bg-[#281F18]'}`}>{s}</button>)}
                  </div>
                )}
              </div>
            </div>
            <div className="overflow-x-auto">
              {deckCards.filter((c) => c.plannedUpgrade?.targetName).length === 0 ? (
                <p className="text-xs text-[#B5A692] py-4 text-center">No upgrades staged yet. Queue upgrades above to see full Upgraded Deck Impact metrics below.</p>
              ) : (
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#7C643E]/50 text-[10px] font-codex uppercase text-[#B5A692]">
                      <th className="py-2 px-2">Slot</th><th className="py-2 px-2">Current Card (Cut)</th><th className="py-2 px-2">Planned Upgrade (Add)</th><th className="py-2 px-2">CMC</th><th className="py-2 px-2">Value Shift</th><th className="py-2 px-2">Requisitions Status</th><th className="py-2 px-2 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#3A2D22]">
                    {deckCards.filter((c) => c.plannedUpgrade?.targetName).map((c) => {
                      const cMeta = cacheMap.get((c.name.split('//').at(0) || c.name).trim().toLowerCase());
                      const cVal = getCardPrice(c, cMeta, currency);
                      const target = c.plannedUpgrade!.targetName;
                      const st = getUpgradeOwnership(target, c.assignedDeck);
                      const uVal = st.meta ? st.meta.priceGbp * rate : st.cost;
                      const delta = uVal - cVal;
                      return (
                        <tr key={c.uid} className="hover:bg-[#1E1713]">
                          <td className="py-2 px-2 font-mono text-[#B5A692]">#{c.slot}</td>
                          <td className="py-2 px-2"><div className="font-semibold text-[#F3EAD8]">{c.name}</div><div className="text-[10px] text-[#B5A692]">{c.role} • {formatMoney(cVal, currency)}</div></td>
                          <td className="py-2 px-2"><div className="font-bold text-[#F5C767]">{target}</div><div className="text-[10px] text-[#B5A692]">{st.meta?.typeLine || 'Candidate'} • {formatMoney(uVal, currency)}</div></td>
                          <td className="py-2 px-2 font-mono codex-num">{cMeta?.cmc ?? 0} → <strong className="text-[#F3EAD8]">{st.meta?.cmc ?? 0}</strong></td>
                          <td className={`py-2 px-2 font-mono font-bold codex-num ${delta >= 0 ? 'text-[#68B684]' : 'text-amber-300'}`}>{delta >= 0 ? '+' : ''}{formatMoney(delta, currency)}</td>
                          <td className="py-2 px-2"><span className={`px-2 py-0.5 rounded text-[10px] font-mono ${st.type === 'to-buy' ? 'bg-rose-950 text-rose-300' : 'bg-[#1E3A2F] text-[#8EE4B5]'}`}>{st.label} {st.type === 'to-buy' ? `(${formatMoney(st.cost, currency)})` : ''}</span></td>
                                                   <td className="py-2 px-2 text-right space-x-1">
                                                      {onCommitToDeck && <button type="button" onClick={() => { onCommitToDeck(c.id, target); if (stagedUpgradeName.toLowerCase() === target.toLowerCase()) setStagedUpgradeName(''); }} className="px-2 py-0.5 rounded bg-[#1E3A2F] hover:bg-[#274B3C] text-[#8EE4B5] border border-[#4CA67A]/50 text-[10px] font-semibold cursor-pointer">+ Deck</button>}
                            <button type="button" onClick={() => onSwapCard(c.id, '')} className="px-2 py-0.5 rounded bg-rose-950 text-rose-300 text-[10px] cursor-pointer">Clear</button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
            <div className="pt-3 border-t brass-divider space-y-3">
              <div className="font-codex text-xs font-bold text-[#F5C767] uppercase tracking-wider">Upgraded Deck Impact Metrics</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                <MetricPlaque label="Upgraded Value" mainValue={formatMoney(sim.upgradedValueGbp * rate, currency)} subText={`Cur: ${formatMoney(sim.currentValueGbp * rate, currency)}`} deltaText={valueDelta !== 0 ? `${valueDelta > 0 ? '+' : ''}${formatMoney(valueDelta, currency)}` : '0.00'} highlight={valueDelta !== 0} helpOpen={!!openHelp.uval} onToggleHelp={() => toggleHelp('uval')} helpText="Projected total deck value after applying all queued upgrades." />
                <MetricPlaque label="Upgraded Power" mainValue={`${sim.powerLevelUpgraded.toFixed(2)} / 10`} subText={`Cur: ${sim.powerLevelCurrent.toFixed(2)}`} deltaText={powerDelta !== 0 ? `${powerDelta > 0 ? '+' : ''}${powerDelta}` : '0.00'} highlight={powerDelta > 0} helpOpen={!!openHelp.upow} onToggleHelp={() => toggleHelp('upow')} helpText="Projected Power Scale after applying all queued upgrades." />
                <MetricPlaque label="Upgraded Bracket" mainValue={sim.bracketUpgraded.replace(/\s*\(.*\)/, '')} subText={`Cur: ${sim.bracketCurrent.replace(/\s*\(.*\)/, '')}`} deltaText={sim.bracketCurrent !== sim.bracketUpgraded ? 'SHIFT' : 'SAME'} highlight={sim.bracketCurrent !== sim.bracketUpgraded} helpOpen={!!openHelp.ubrk} onToggleHelp={() => toggleHelp('ubrk')} helpText="Projected Commander Bracket after applying all queued upgrades." />
                <MetricPlaque label="Upgraded Avg CMC" mainValue={sim.avgCmcNoLandsUpgraded.toFixed(2)} subText={`Cur: ${sim.avgCmcNoLandsCurrent.toFixed(2)}`} deltaText={cmcDelta !== 0 ? `${cmcDelta > 0 ? '+' : ''}${cmcDelta}` : '0.00'} highlight={cmcDelta < 0} helpOpen={!!openHelp.ucmc} onToggleHelp={() => toggleHelp('ucmc')} helpText="Projected non-land Average Mana Value after upgrades." />
                <MetricPlaque label="Upgraded Opening 7" mainValue={`${sim.probIdealOpening7}% Ideal`} subText={`Cur: ${sim.probIdealCurrent}% • Screw ${sim.probScrewOpening7}%`} deltaText={idealDelta !== 0 ? `${idealDelta > 0 ? '+' : ''}${idealDelta}%` : '0.0%'} highlight={idealDelta > 0} helpOpen={!!openHelp.uodds} onToggleHelp={() => toggleHelp('uodds')} helpText="Projected opening 7-card draw probabilities with your upgraded mana base." />
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                <div className="deck-mat-slate rounded-2xl p-4 space-y-2">
                  <h4 className="font-codex text-xs font-bold text-[#F5C767]">Upgraded Color Curve (Solid vs. Dotted Cur)</h4>
                  <svg viewBox="0 0 350 145" className="w-full h-36 bg-[#111317] rounded-xl p-1">
                    <text x="12" y="14" fill="#B5A692" fontSize="9">Spells ({maxCurve})</text>
                    <text x="180" y="141" textAnchor="middle" fill="#B5A692" fontSize="9">Mana Cost (CMC)</text>
                    {Array.from({ length: 7 }, (_, i) => (
                      <text key={i} x={30 + i * 48} y={126} textAnchor="middle" fill="#B5A692" fontSize="10">{i === 6 ? '6+' : i}</text>
                    ))}
                    {COLOR_SERIES.map((s) => {
                      const upgVals = sim.manaCurve.map((b) => b.colors[s.key]);
                      const curVals = sim.manaCurve.map((b) => b.currentColors[s.key]);
                      if (upgVals.every((v) => v === 0) && curVals.every((v) => v === 0)) return null;
                      const upgD = buildSmoothPath(upgVals.map((v, idx) => ({ x: 30 + idx * 48, y: 112 - Math.round((v / maxCurve) * 88) })));
                      const curD = buildSmoothPath(curVals.map((v, idx) => ({ x: 30 + idx * 48, y: 112 - Math.round((v / maxCurve) * 88) })));
                      return (
                        <g key={s.key}>
                          <path d={curD} fill="none" stroke={s.stroke} strokeWidth="1.4" strokeDasharray="3 3" opacity="0.65" />
                          <path d={upgD} fill="none" stroke={s.stroke} strokeWidth="2.2" strokeLinecap="round" />
                        </g>
                      );
                    })}
                  </svg>
                  <div className="flex flex-wrap gap-2 text-[10px] text-[#B5A692]">
                    <span>Solid = Upgraded • Dotted = Current</span>
                  </div>
                </div>
                <div className="deck-mat-slate rounded-2xl p-4 space-y-2">
                  <h4 className="font-codex text-xs font-bold text-[#F5C767]">Cumulative Curve: Current vs. Upgraded</h4>
                  <svg viewBox="0 0 350 145" className="w-full h-36 bg-[#111317] rounded-xl p-1">
                    <text x="12" y="14" fill="#B5A692" fontSize="9">Total Spells ({maxCurve})</text>
                    <text x="180" y="141" textAnchor="middle" fill="#B5A692" fontSize="9">Mana Cost (CMC)</text>
                    {Array.from({ length: 7 }, (_, i) => (
                      <text key={i} x={30 + i * 48} y={126} textAnchor="middle" fill="#B5A692" fontSize="10">{i === 6 ? '6+' : i}</text>
                    ))}
                    {(() => {
                      const curD = buildSmoothPath(sim.manaCurve.map((b, idx) => ({ x: 30 + idx * 48, y: 112 - Math.round((b.currentTotal / maxCurve) * 88) })));
                      const upgD = buildSmoothPath(sim.manaCurve.map((b, idx) => ({ x: 30 + idx * 48, y: 112 - Math.round((b.upgradedTotal / maxCurve) * 88) })));
                      return (
                        <g>
                          <path d={curD} fill="none" stroke="#F5C767" strokeWidth="2" strokeDasharray="4 3" />
                          <path d={`${upgD} L 318,112 L 30,112 Z`} fill="rgba(74, 222, 128, 0.20)" />
                          <path d={upgD} fill="none" stroke="#4ADE80" strokeWidth="2.4" strokeLinecap="round" />
                        </g>
                      );
                    })()}
                  </svg>
                  <div className="flex gap-3 text-[10px] text-[#B5A692]">
                    <span className="inline-flex items-center gap-1"><span className="w-3 border-t border-dashed border-[#F5C767]" />Current Total</span>
                    <span className="inline-flex items-center gap-1"><span className="w-3 border-t-2 border-[#4ADE80]" />Upgraded Total</span>
                  </div>
                </div>
                 <div className="deck-mat-slate rounded-2xl p-4 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h4 className="font-codex text-xs font-bold text-[#F5C767]">Mana Pips vs. Producers (Cur vs. Upg)</h4>
                  </div>
                  <div className="flex items-end justify-around h-40 bg-[#111317] rounded-xl px-2.5 pt-4 pb-2">
                    {sim.manaBalance.map((m) => {
                      const col = PIP_BAR_COLORS[m.code];
                      const hatched = `repeating-linear-gradient(-45deg, ${col}55, ${col}55 3px, #111317 3px, #111317 6px)`;
                      const h = (v: number) => `${Math.max(4, Math.round((v / maxPipBar) * 86))}px`;
                      return (
                        <div key={m.code} className="flex flex-col items-center h-full justify-end">
                          <div className="flex items-end gap-2 h-24">
                            <div className="flex flex-col items-center gap-0.5">
                              <span className="text-[8px] font-mono text-[#B5A692]">{m.curPips}→{m.pips}</span>
                              <div className="flex items-end gap-0.5">
                                <div title={`${m.name} Current Pips: ${m.curPips}`} style={{ height: h(m.curPips), background: hatched, borderColor: col }} className="w-2.5 rounded-t border border-dashed" />
                                <div title={`${m.name} Upgraded Pips: ${m.pips}`} style={{ height: h(m.pips), backgroundColor: col }} className="w-2.5 rounded-t shadow-sm" />
                              </div>
                              <span className="text-[8px] uppercase tracking-tighter text-[#B5A692]">Pips</span>
                            </div>
                            <div className="flex flex-col items-center gap-0.5">
                              <span className="text-[8px] font-mono text-[#B5A692]">{m.curProducers}→{m.producers}</span>
                              <div className="flex items-end gap-0.5">
                                <div title={`${m.name} Current Producers: ${m.curProducers}`} style={{ height: h(m.curProducers), background: hatched, borderColor: col }} className="w-2.5 rounded-t border border-dashed" />
                                <div title={`${m.name} Upgraded Producers: ${m.producers}`} style={{ height: h(m.producers), backgroundColor: col }} className="w-2.5 rounded-t shadow-sm" />
                              </div>
                              <span className="text-[8px] uppercase tracking-tighter text-[#B5A692]">Prod</span>
                            </div>
                          </div>
                          <span className="text-[10px] font-bold text-[#F3EAD8] mt-1 pt-0.5 border-t border-[#2A241E] w-full text-center">{m.name}</span>
                        </div>
                      );
                    })}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-[#B5A692]">
                    <span className="inline-flex items-center gap-1.5"><span className="w-3 h-2.5 rounded-xs border border-dashed border-[#B5A692] bg-[repeating-linear-gradient(-45deg,#B5A69255,#B5A69255_2px,transparent_2px,transparent_4px)]" />Current (Hatched)</span>
                    <span className="inline-flex items-center gap-1.5"><span className="w-3 h-2.5 rounded-xs bg-[#F5C767]" />Upgraded (Solid)</span>
                  </div>
                </div>
              </div>
            </div>
                    </div>
        )}
      </div>
      {spellArc && <LeylineSpellOverlay arc={spellArc} />}
    </div>
  );
};

function MetricPlaque({ label, mainValue, subText, deltaText, highlight, helpOpen, onToggleHelp, helpText }: {
  label: string; mainValue: string; subText: string; deltaText: string; highlight: boolean;
  helpOpen: boolean; onToggleHelp: () => void; helpText: string;
}) {
  return (
    <div className="engraved-plaque rounded-xl p-3 flex flex-col justify-between">
      <div>
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-codex uppercase tracking-wider text-[#B5A692]">{label}</span>
          <button type="button" onClick={onToggleHelp} className="text-[10px] text-[#F5C767] hover:underline flex items-center cursor-pointer">
            Info {helpOpen ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
          </button>
        </div>
        <div className="text-base font-bold text-[#F3EAD8] engraved-text codex-num mt-0.5">{mainValue}</div>
        <div className="flex items-center justify-between text-[10px] pt-0.5">
          <span className="text-[#B5A692] truncate">{subText}</span>
          <span className={`font-semibold codex-num ${highlight ? 'text-[#F5C767]' : 'text-[#B5945B]'}`}>{deltaText}</span>
        </div>
      </div>
      {helpOpen && <p className="mt-2 pt-1.5 border-t border-[#4A3828] text-[10px] text-[#D8CBB8] leading-snug">{helpText}</p>}
    </div>
  );
}