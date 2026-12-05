import React, { useEffect, useState } from 'react';
import { Shuffle, Sparkles } from 'lucide-react';
import { type TableCard, evaluateOpeningHand, getCardKeywordReminders } from '../sim/mtgRulesEngine';

const CARD_BACK = 'https://cards.scryfall.io/normal/back/0/0/0aeebaf5-8c7d-4636-9e82-8c27447861f7.jpg';
const fallbackCardImage = (event: React.SyntheticEvent<HTMLImageElement>) => {
  event.currentTarget.onerror = null;
  event.currentTarget.src = CARD_BACK;
};

interface OpeningHandOverlayProps {
  seats: Array<{ id: string; name: string; commanderName: string; commanderImage: string }>;
  isReady?: boolean; firstSeatName: string; hand: TableCard[]; mulliganCount: number; bottomsLeft: number;
  onMulligan: () => void; onBottomCard: (card: TableCard) => void; onKeep: () => void;
}

export const OpeningHandOverlay: React.FC<OpeningHandOverlayProps> = ({
  seats, isReady = true, firstSeatName, hand, mulliganCount, bottomsLeft, onMulligan, onBottomCard, onKeep,
}) => {
  const [minDelayDone, setMinDelayDone] = useState(false);
  const [hovered, setHovered] = useState<TableCard | null>(null);
  useEffect(() => { const t = setTimeout(() => setMinDelayDone(true), 2800); return () => clearTimeout(t); }, []);

  if (!isReady || !minDelayDone) {
    return (
      <div className="fixed inset-0 z-50 keep-oak-table flex flex-col items-center justify-center p-4">
        <div className="text-xs uppercase tracking-[0.25em] text-amber-300 font-bold mb-2">Commanders Enter The Keep • Shuffling Libraries</div>
        <div className="w-72 h-1.5 rounded-full bg-stone-900 border border-amber-600/50 overflow-hidden mb-5"><div className="h-full bg-gradient-to-r from-amber-600 via-amber-300 to-amber-500 animate-pulse w-full" /></div>
        <div className="grid grid-cols-2 gap-3.5 max-w-5xl w-full">
          {seats.slice(1).map((s, idx) => (<div key={s.id} style={{ animationDelay: `${idx * 220}ms` }} className="animate-commander-slam relative h-44 rounded-2xl overflow-hidden brass-riveted-frame"><img src={s.commanderImage || CARD_BACK} alt={s.commanderName} onError={fallbackCardImage} className="w-full h-full object-cover object-top" /><div className="absolute inset-0 bg-gradient-to-t from-stone-950 via-stone-950/30 to-transparent flex flex-col justify-end p-3"><span className="text-[10px] uppercase text-amber-300 font-bold">{s.name}</span><span className="text-sm font-serif font-bold text-white">{s.commanderName}</span></div></div>))}
          {seats[0] && (<div style={{ animationDelay: `${seats.slice(1).length * 220}ms` }} className={`animate-commander-slam ${seats.length === 3 ? 'col-span-2' : ''} relative h-48 rounded-2xl overflow-hidden border-2 border-emerald-400/80 shadow-2xl`}><img src={seats[0].commanderImage || CARD_BACK} alt={seats[0].commanderName} onError={fallbackCardImage} className="w-full h-full object-cover object-top" /><div className="absolute inset-0 bg-gradient-to-t from-stone-950 via-stone-950/30 to-transparent flex flex-col justify-end p-4"><span className="text-[10px] uppercase text-emerald-300 font-bold">Your Commander • {seats[0].name}</span><span className="text-lg font-serif font-bold text-white">{seats[0].commanderName}</span></div></div>)}
        </div>
      </div>
    );
  }

  const evalInfo = evaluateOpeningHand(hand);
  const reminders = hovered ? getCardKeywordReminders(hovered) : [];

  return (
    <div className="fixed inset-0 z-50 bg-[#120b07]/90 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="max-w-6xl w-full rounded-2xl leather-panel brass-riveted-frame p-6 space-y-5 relative">
        <div className="text-center space-y-1">
          <h2 className="text-2xl font-serif font-bold tracking-wider text-amber-200 uppercase">Opening Hand</h2>
          <div className="inline-flex items-center gap-2 px-3 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/40 text-xs text-amber-300 font-bold"><span>{hand.length} cards</span> • <Sparkles className="w-3.5 h-3.5" /> <span>{firstSeatName.toUpperCase()} GOES FIRST</span></div>
        </div>
        <div className="flex items-center justify-center gap-1.5 py-4 min-h-[18rem]">
          {hand.map((c, idx) => {
            const mid = (hand.length - 1) / 2;
            return (<div key={c.uid} onMouseEnter={() => setHovered(c)} onMouseLeave={() => setHovered(null)} onClick={() => bottomsLeft > 0 && onBottomCard(c)} style={{ transform: `rotate(${(idx - mid) * 2.5}deg) translateY(${Math.abs(idx - mid) * 4}px)` }} className={`relative w-40 h-56 rounded-xl overflow-hidden border-2 bg-stone-950 shadow-xl transition-all duration-150 hover:scale-125 hover:!rotate-0 hover:!-translate-y-6 hover:z-30 cursor-pointer ${bottomsLeft > 0 ? 'border-amber-400 ring-2 ring-amber-400/60' : 'border-amber-700/60 hover:border-amber-300'}`}><img src={c.imageNormal || CARD_BACK} alt={c.name} onError={fallbackCardImage} className="w-full h-full object-contain" />{(c as TableCard & { isFoil?: boolean }).isFoil && <div className="absolute inset-0 foil-auto-sweep pointer-events-none" />}</div>);
          })}
        </div>
        <div className="text-center text-xs text-stone-300 space-y-1">
          {bottomsLeft > 0 ? <div className="text-amber-300 font-bold text-sm">Click {bottomsLeft} card(s) to tuck onto the bottom of your library</div> : (<><div><strong className={evalInfo.verdict === 'KEEP' ? 'text-emerald-400' : 'text-amber-400'}>{evalInfo.verdict}</strong> — {evalInfo.summary}</div><div className="text-amber-200/70">{evalInfo.lands} Lands • {evalInfo.ramp} Ramp • {evalInfo.earlyPlays} Plays by T3 • {evalInfo.avgCmc} Avg Cost</div></>)}
        </div>
        <div className="flex items-center justify-between pt-2 border-t border-amber-800/40">
          <button onClick={onMulligan} disabled={bottomsLeft > 0} className="px-4 py-2.5 rounded-xl bg-stone-900 hover:bg-stone-800 disabled:opacity-40 border border-amber-700/50 text-left"><div className="text-xs font-bold text-amber-200 flex items-center gap-1.5"><Shuffle className="w-3.5 h-3.5" /> Mulligan</div><div className="text-[11px] text-stone-400">{mulliganCount === 0 ? 'Draw 7, free (Commander)' : `Draw 7, bottom ${mulliganCount}`}</div></button>
          <button onClick={onKeep} disabled={bottomsLeft > 0} className="px-8 py-3 rounded-xl bg-gradient-to-b from-amber-300 via-amber-500 to-amber-700 text-stone-950 font-serif font-black text-sm tracking-wider border border-amber-200 shadow-lg hover:brightness-110 disabled:opacity-40">KEEP HAND</button>
        </div>
        {hovered && (<div className="hidden lg:flex items-start gap-2.5 fixed top-1/2 right-4 -translate-y-1/2 z-50 pointer-events-none"><div className="relative w-56"><img src={hovered.imageNormal || CARD_BACK} alt={hovered.name} onError={fallbackCardImage} className="w-56 rounded-2xl border-2 border-amber-400 shadow-2xl bg-stone-950" />{(hovered as TableCard & { isFoil?: boolean }).isFoil && <div className="absolute inset-0 rounded-2xl foil-auto-sweep pointer-events-none" />}</div>{reminders.length > 0 && (<div className="space-y-2 max-w-[13rem]">{reminders.map((r) => (<div key={r.keyword} className="p-2.5 rounded-xl bg-[#18100b]/95 border border-amber-500/60 shadow-xl"><div className="text-xs font-bold text-amber-300">{r.keyword}</div><div className="text-[11px] text-stone-300 leading-snug mt-0.5">{r.text}</div></div>))}</div>)}</div>)}
      </div>
    </div>
  );
};
