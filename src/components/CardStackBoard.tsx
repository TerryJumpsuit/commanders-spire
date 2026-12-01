import React, { useState, useMemo, useEffect } from 'react';
import { Layers, Sparkles, ArrowLeftRight, Trash2, Printer, Plus, Minus, ChevronDown, ChevronRight } from 'lucide-react';
import type { InventoryCard, ScryfallCacheEntry, CurrencyCode } from '../db/ledgerDb';
import { formatMoney, fetchCardPrintings, autocompleteCards, type CardPrintingOption } from '../services/scryfallService';
import { TactileCard, type CardOwnershipBadge } from './TactileCard';

export type GroupByMode = 'role' | 'type' | 'cmc' | 'color' | 'set' | 'full';

const BASIC_LANDS = new Set([
  'plains', 'island', 'swamp', 'mountain', 'forest', 'wastes',
  'snow-covered plains', 'snow-covered island', 'snow-covered swamp', 'snow-covered mountain', 'snow-covered forest'
]);

interface Props {
  cards: InventoryCard[];
  allInventory: InventoryCard[];
  cacheMap: Map<string, ScryfallCacheEntry>;
  currency: CurrencyCode;
  onSwapCard: (cardId: number | undefined, targetName: string) => void;
  onChangePrinting: (cardId: number | undefined, opt: CardPrintingOption, foil: boolean) => void;
  onRemoveCard: (cardId: number | undefined) => void;
  onUpdateQty?: (cardId: number | undefined, delta: number) => void;
  onToggleFoil?: (cardId: number | undefined) => void;
}
export function getCardPrice(card: InventoryCard, meta: ScryfallCacheEntry | undefined, currency: CurrencyCode): number {
  if (card.customPrices) {
    return currency === 'GBP' ? card.customPrices.gbp : currency === 'EUR' ? card.customPrices.eur : card.customPrices.usd;
  }
  if (!meta) return 0;
  if (currency === 'GBP') return card.foil ? meta.priceFoilGbp : meta.priceGbp;
  if (currency === 'EUR') return card.foil ? meta.priceFoilEur : meta.priceEur;
  return card.foil ? meta.priceFoilUsd : meta.priceUsd;
}

export const CardStackBoard: React.FC<Props> = ({
  cards, allInventory, cacheMap, currency, onSwapCard, onChangePrinting, onRemoveCard, onUpdateQty, onToggleFoil
}) => {
  const [groupBy, setGroupBy] = useState<GroupByMode>('role');
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [liftedCardId, setLiftedCardId] = useState<number | undefined>(undefined);
  const [swapSuggestions, setSwapSuggestions] = useState<string[]>([]);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; card: InventoryCard } | null>(null);
  const [printingModalCard, setPrintingModalCard] = useState<InventoryCard | null>(null);
  const [printings, setPrintings] = useState<CardPrintingOption[]>([]);
  const [loadingPrints, setLoadingPrints] = useState(false);

  useEffect(() => {
    const closeMenu = () => setContextMenu(null);
    window.addEventListener('click', closeMenu);
    return () => window.removeEventListener('click', closeMenu);
  }, []);
  const openPrintingPicker = async (card: InventoryCard) => {
    setPrintingModalCard(card);
    setLoadingPrints(true);
    setPrintings(await fetchCardPrintings(card.name));
    setLoadingPrints(false);
  };

  const stacks = useMemo(() => {
    const groups = new Map<string, InventoryCard[]>();
    const basicBuckets = new Map<string, InventoryCard>();

    for (const rawCard of cards) {
      const cleanName = (rawCard.name.split('//').at(0) || rawCard.name).trim().toLowerCase();
      const meta = cacheMap.get(cleanName);
      let key = 'Other / Synergy';
          if (groupBy === 'full') key = 'Full Deck';
      else if (rawCard.role === 'Commander') key = 'Commander';
      else if (groupBy === 'role') key = rawCard.role || 'Other / Synergy';
      else if (groupBy === 'color') key = meta ? meta.color : 'Colorless';
      else if (groupBy === 'set') key = (rawCard.setCode || (meta && meta.setCode) || 'Unknown').toUpperCase();
      else if (groupBy === 'cmc') {
        const isLand = (meta && meta.typeLine.toLowerCase().includes('land')) || rawCard.role === 'Lands';
        key = isLand ? 'Lands (0)' : meta && meta.cmc >= 6 ? '6+ Mana' : `${Math.floor(meta ? meta.cmc : 0)} Mana`;
      } else if (groupBy === 'type') {
        const tl = (meta ? meta.typeLine : '').toLowerCase();
        if (tl.includes('creature')) key = 'Creatures';
        else if (tl.includes('artifact')) key = 'Artifacts';
        else if (tl.includes('enchantment')) key = 'Enchantments';
        else if (tl.includes('instant') || tl.includes('sorcery')) key = 'Instants & Sorceries';
        else if (tl.includes('planeswalker')) key = 'Legendary Walkers';
        else if (tl.includes('land') || rawCard.role === 'Lands') key = 'Lands';
        else key = 'Other';
      }

      const arr = groups.get(key) || [];
      if (BASIC_LANDS.has(cleanName) && !rawCard.plannedUpgrade?.targetName) {
        const bKey = `${key}|${cleanName}|${(rawCard.setCode || '').toLowerCase()}|${rawCard.foil ? 'F' : 'N'}`;
        const existing = basicBuckets.get(bKey);
        if (existing) {
          existing.qty = (existing.qty || 1) + Math.max(1, rawCard.qty || 1);
          continue;
        }
        const clone = { ...rawCard, qty: Math.max(1, rawCard.qty || 1) };
        basicBuckets.set(bKey, clone);
        arr.push(clone);
      } else {
        arr.push(rawCard);
      }
      groups.set(key, arr);
    }

     return Array.from(groups.entries())
      .sort(([a], [b]) => (a === 'Commander' ? -1 : b === 'Commander' ? 1 : 0))
      .map(([title, items]) => {
        const count = items.reduce((sum, c) => sum + Math.max(1, c.qty || 1), 0);
        const totalCost = items.reduce((sum, c) => {
          const meta = cacheMap.get((c.name.split('//').at(0) || c.name).trim().toLowerCase());
          return sum + getCardPrice(c, meta, currency) * Math.max(1, c.qty || 1);
        }, 0);
        return { title, items, count, totalCost };
      });
  }, [cards, cacheMap, groupBy, currency]);
  const toggleAllStacks = (collapse: boolean) => {
    const next: Record<string, boolean> = {};
    stacks.forEach((s) => { next[s.title] = collapse; });
    setCollapsed(next);
  };

  return (
    <div className="space-y-3">
      <div className="leather-panel rounded-xl px-3 py-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-xs text-[#B5A692]">
          <Layers className="w-4 h-4 text-[#F5C767]" />
          <span className="font-codex font-bold text-[#F3EAD8]">Arrange Stacks:</span>
          <select value={groupBy} onChange={(e) => setGroupBy(e.target.value as GroupByMode)} className="bg-[#14100E] border border-[#B5945B]/60 rounded-lg px-2.5 py-1 text-xs text-[#F5C767] font-semibold outline-none cursor-pointer">
            <option value="role">Role / Category</option>
            <option value="type">Card Type</option>
            <option value="cmc">Mana Value (CMC)</option>
            <option value="color">Color</option>
            <option value="set">Edition / Set</option>
            <option value="full">Full Deck</option>
          </select>
          <button type="button" onClick={() => toggleAllStacks(true)} className="px-2.5 py-1 rounded-lg bg-[#14100E] border border-[#4A3828] text-[11px] text-[#F5C767] cursor-pointer">Collapse All</button>
          <button type="button" onClick={() => toggleAllStacks(false)} className="px-2.5 py-1 rounded-lg bg-[#14100E] border border-[#4A3828] text-[11px] text-[#B5A692] cursor-pointer">Expand All</button>
        </div>
        <span className="text-[11px] text-[#9E8E7E]">Hover any card header to inspect • Right-click for options</span>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7 2xl:grid-cols-8 gap-2.5 items-start">
               {stacks.map((stack) => {
          const isCollapsed = Boolean(collapsed[stack.title]);
          return (
            <div key={stack.title} data-stack-title={stack.title.toLowerCase()} className="deck-mat-felt rounded-xl p-2">
              <button type="button" onClick={() => setCollapsed((p) => ({ ...p, [stack.title]: !p[stack.title] }))} className="w-full flex items-center justify-between border-b border-[#9E7B44]/50 pb-1 mb-1.5 cursor-pointer text-left gap-1">
                <h3 className="font-codex text-[10px] font-bold text-[#231910] truncate flex items-center gap-0.5">
                  {isCollapsed ? <ChevronRight className="w-3 h-3 shrink-0" /> : <ChevronDown className="w-3 h-3 shrink-0" />}
                  {stack.title} <span className="font-sans text-[#6E5638] codex-num">({stack.count})</span>
                </h3>
                <span className="text-[9px] font-mono font-bold text-[#7CE0A3] bg-[#1C1511] px-1 py-0.5 rounded border border-[#9E7B44] codex-num shrink-0">
                  {formatMoney(stack.totalCost, currency)}
                </span>
              </button>
              {!isCollapsed && (
                <div className="flex flex-col pt-0.5">
                  {stack.items.map((card, index) => {
                    const cleanName = (card.name.split('//').at(0) || card.name).trim().toLowerCase();
                    const meta = cacheMap.get(cleanName);
                    const imgUrl = card.customImageUrl || (meta ? meta.imageNormal : '');
                    const qty = Math.max(1, card.qty || 1);
                    const price = getCardPrice(card, meta, currency) * qty;
                    const isLifted = liftedCardId === card.id;
                    const isBasic = BASIC_LANDS.has(cleanName);
                    const setLabel = (card.setCode || (meta ? meta.setCode : '')).toUpperCase();
                    const displayHeader = `#${card.slot || index + 1} ${qty > 1 ? `${qty}× ` : ''}${card.name}`;

                    let badgeType: CardOwnershipBadge = null;
                    let badgeText: string | undefined;
                    if (card.plannedUpgrade?.targetName) { badgeType = 'planned-upgrade'; badgeText = `→ ${card.plannedUpgrade.targetName}`; }
                                       else if (allInventory.some((i) => i.assignedDeck === null && i.name.toLowerCase() === card.name.toLowerCase())) { badgeType = 'in-spares'; badgeText = 'Spare Owned'; }

                    return (
                                           <div data-card-id={card.id}
                        key={card.uid}
                        onClick={(e) => { if (window.innerWidth < 640) { e.stopPropagation(); setLiftedCardId((id) => (id === card.id ? undefined : card.id)); setSwapSuggestions([]); } }}
                        onMouseEnter={() => { if (window.innerWidth >= 640) { setLiftedCardId(card.id); setSwapSuggestions([]); } }}
                        onMouseLeave={() => { if (window.innerWidth >= 640) setLiftedCardId(undefined); }}
                        onContextMenu={(e) => { e.preventDefault(); setContextMenu({ x: e.clientX, y: e.clientY, card }); }}
                        style={{ marginTop: index === 0 ? 0 : '-118%', zIndex: isLifted ? 45 : index + 1 }}
                        className="relative transition-transform duration-150"
                      >
                        <TactileCard name={displayHeader} imageUrl={imgUrl} priceLabel={formatMoney(price, currency)} setBadge={setLabel} isFoil={card.foil} badgeType={badgeType} badgeText={badgeText}>
                          {(isLifted || isBasic) && (
                            <div className="p-1 bg-[#14100E]/95 border-t border-[#7C643E]/60 space-y-1">
                              <div className="flex items-center justify-between gap-1">
                                <button type="button" onClick={() => openPrintingPicker(card)} className="text-[9px] px-1 py-0.5 rounded bg-[#241B17] text-[#F5C767] border border-[#7C643E] flex items-center gap-0.5 cursor-pointer"><Printer className="w-2.5 h-2.5" /> {setLabel || 'Set'}</button>
                                {isBasic && onUpdateQty && (
                                  <div className="flex items-center gap-1 bg-[#1D1612] border border-[#7C643E] rounded px-1 text-[10px] font-mono text-[#F3EAD8]">
                                    <button type="button" onClick={() => onUpdateQty(card.id, -1)} className="hover:text-[#F5C767] cursor-pointer"><Minus className="w-2.5 h-2.5" /></button>
                                    <span className="px-0.5 font-bold">{qty}</span>
                                    <button type="button" onClick={() => onUpdateQty(card.id, 1)} className="hover:text-[#F5C767] cursor-pointer"><Plus className="w-2.5 h-2.5" /></button>
                                  </div>
                                )}
                                <button type="button" onClick={() => onRemoveCard(card.id)} className="text-[9px] px-1 py-0.5 rounded bg-rose-950/80 text-rose-300 flex items-center gap-0.5 cursor-pointer"><Trash2 className="w-2.5 h-2.5" /> Cut</button>
                              </div>
                              {isLifted && (
                                <div className="relative flex items-center gap-1">
                                  <ArrowLeftRight className="w-2.5 h-2.5 text-[#F5C767] shrink-0" />
                                  <input type="text" defaultValue={card.plannedUpgrade ? card.plannedUpgrade.targetName : ''} placeholder="Stage swap..." onClick={(e) => e.stopPropagation()} onChange={async (e) => { const v = e.target.value; setSwapSuggestions(v.trim().length >= 2 ? (await autocompleteCards(v)).slice(0, 5) : []); }} onBlur={(e) => setTimeout(() => { onSwapCard(card.id, e.target.value); setSwapSuggestions([]); }, 150)} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} className="w-full bg-[#1C1613] border border-[#4A3828] rounded px-1.5 py-0.5 text-[10px] text-[#F3EAD8] outline-none" />
                                  {swapSuggestions.length > 0 && (
                                    <div className="absolute left-0 right-0 bottom-full mb-1 bg-[#1A1410] border border-[#B5945B] rounded-lg shadow-2xl z-50 overflow-hidden">
                                      {swapSuggestions.map((s) => <button key={s} type="button" onMouseDown={() => { onSwapCard(card.id, s); setSwapSuggestions([]); }} className="w-full text-left px-2 py-1 text-[10px] text-[#F3EAD8] hover:bg-[#281F18] hover:text-[#F5C767] cursor-pointer">{s}</button>)}
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          )}
                        </TactileCard>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
           {contextMenu && (
        <>
          <div onClick={() => setContextMenu(null)} className="fixed inset-0 bg-black/60 z-40 sm:hidden" />
          <div style={typeof window !== 'undefined' && window.innerWidth >= 640 ? { top: Math.min(contextMenu.y, window.innerHeight - 190), left: Math.min(contextMenu.x, window.innerWidth - 220) } : undefined} className="fixed inset-x-3 bottom-3 sm:inset-auto z-50 sm:w-52 rounded-2xl sm:rounded-xl border border-[#B5945B] bg-[#1A1410] shadow-2xl py-2 sm:py-1.5 text-sm sm:text-xs">
            <div className="px-3.5 sm:px-3 py-1.5 sm:py-1 text-xs sm:text-[10px] font-codex font-bold text-[#F5C767] border-b border-[#3A2D22] truncate">{contextMenu.card.name}</div>
            <button type="button" onClick={() => openPrintingPicker(contextMenu.card)} className="w-full px-3.5 sm:px-3 py-2 sm:py-1.5 text-left text-[#F3EAD8] hover:bg-[#281F18] flex items-center gap-2 cursor-pointer"><Printer className="w-3.5 h-3.5 text-[#F5C767]" /> Change Set / Printing</button>
            {onToggleFoil && <button type="button" onClick={() => onToggleFoil(contextMenu.card.id)} className="w-full px-3.5 sm:px-3 py-2 sm:py-1.5 text-left text-[#F3EAD8] hover:bg-[#281F18] flex items-center gap-2 cursor-pointer"><Sparkles className="w-3.5 h-3.5 text-[#F5C767]" /> Toggle Foil</button>}
            <button type="button" onClick={() => setLiftedCardId(contextMenu.card.id)} className="w-full px-3.5 sm:px-3 py-2 sm:py-1.5 text-left text-[#F3EAD8] hover:bg-[#281F18] flex items-center gap-2 cursor-pointer"><ArrowLeftRight className="w-3.5 h-3.5 text-[#F5C767]" /> Stage Upgrade Swap</button>
            <button type="button" onClick={() => onRemoveCard(contextMenu.card.id)} className="w-full px-3.5 sm:px-3 py-2 sm:py-1.5 text-left text-rose-300 hover:bg-rose-950/60 flex items-center gap-2 cursor-pointer border-t border-[#3A2D22] mt-1"><Trash2 className="w-3.5 h-3.5" /> Cut Card from Deck</button>
          </div>
        </>
      )}

      {printingModalCard && (
        <div className="fixed inset-0 bg-black/80 z-50 flex items-center justify-center p-4">
          <div className="leather-panel rounded-2xl max-w-2xl w-full p-5 space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex justify-between items-center border-b border-[#7C643E]/40 pb-2">
              <h3 className="font-codex text-base font-bold text-[#F5C767]">Select Edition / Printing — {printingModalCard.name}</h3>
              <button type="button" onClick={() => setPrintingModalCard(null)} className="text-xs px-3 py-1 rounded bg-[#14100E] text-[#B5A692] cursor-pointer">Close</button>
            </div>
            {loadingPrints ? (
              <div className="text-xs text-[#F5C767] flex items-center gap-2 py-8 justify-center"><Sparkles className="w-4 h-4 animate-spin" /> Loading alternate printings...</div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {printings.map((p) => {
                  const stdCost = currency === 'GBP' ? p.prices.gbp : currency === 'EUR' ? p.prices.eur : p.prices.usd;
                  const foilCost = currency === 'GBP' ? p.foilPrices.gbp : currency === 'EUR' ? p.foilPrices.eur : p.foilPrices.usd;
                  return (
                    <div key={p.scryfallId} className="bg-[#14100E] border border-[#4A3828] rounded-xl p-2 space-y-2 text-xs">
                      {p.imageNormal && <img src={p.imageNormal} alt={p.setName} className="w-full rounded-lg" />}
                      <div className="font-semibold text-[#F3EAD8] truncate">{p.setName} ({p.setCode} #{p.collectorNumber})</div>
                      <div className="flex gap-1.5 codex-num">
                        <button type="button" onClick={() => { onChangePrinting(printingModalCard.id, p, false); setPrintingModalCard(null); }} className="flex-1 py-1 rounded bg-[#241B17] text-[#68B684] font-mono cursor-pointer">{formatMoney(stdCost, currency)}</button>
                        <button type="button" onClick={() => { onChangePrinting(printingModalCard.id, p, true); setPrintingModalCard(null); }} className="flex-1 py-1 rounded bg-[#241B17] text-[#F5C767] font-mono cursor-pointer">★ {formatMoney(foilCost, currency)}</button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
