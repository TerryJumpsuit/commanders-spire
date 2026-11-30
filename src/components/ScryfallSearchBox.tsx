import React, { useState, useEffect, useRef } from 'react';
import { Search, Loader2, Sparkles, Plus } from 'lucide-react';
import {
  autocompleteCards,
  fetchCardByName,
  fetchCardPrintings,
  searchScryfallLive,
  classifyRole,
  formatMoney,
  type CardPrintingOption,
} from '../services/scryfallService';
import type { ScryfallCacheEntry, CardRole, CurrencyCode } from '../db/ledgerDb';

interface Props {
  placeholder?: string;
  commandersOnly?: boolean;
  currency?: CurrencyCode;
  onSelectCard: (entry: ScryfallCacheEntry, autoRole: CardRole, foil: boolean) => void;
}

export const ScryfallSearchBox: React.FC<Props> = ({
  placeholder = 'Type card name, press ↓ to select & Enter to add...',
  commandersOnly = false,
  currency = 'GBP',
  onSelectCard,
}) => {
  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [open, setOpen] = useState(false);
  const [foil, setFoil] = useState(false);
  const [loading, setLoading] = useState(false);
  const [previewCard, setPreviewCard] = useState<ScryfallCacheEntry | null>(null);
  const [printings, setPrintings] = useState<CardPrintingOption[]>([]);
  const [selectedPrintId, setSelectedPrintId] = useState<string>('');
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const clean = query.trim();
    if (clean.length < 2) {
      setSuggestions([]);
      setOpen(false);
      setPreviewCard(null);
      return;
    }
    const timer = setTimeout(async () => {
      setLoading(true);
      const names = commandersOnly
        ? (await searchScryfallLive(clean, true)).map((c) => c.displayName).slice(0, 8)
        : await autocompleteCards(clean);
      setSuggestions(names);
      setActiveIndex(0);
      setOpen(names.length > 0);
      setLoading(false);
    }, 130);
    return () => clearTimeout(timer);
  }, [query, commandersOnly]);
  useEffect(() => {
    const targetName = activeIndex >= 0 ? suggestions[activeIndex] : undefined;
    if (!open || !targetName) return;
    let cancelled = false;
    (async () => {
      const card = await fetchCardByName(targetName);
      if (cancelled || !card) return;
      setPreviewCard(card);
      const prints = await fetchCardPrintings(card.displayName);
      if (!cancelled) {
        setPrintings(prints);
        setSelectedPrintId(prints.at(0)?.scryfallId || '');
      }
    })();
    return () => { cancelled = true; };
  }, [activeIndex, suggestions, open]);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, []);

  const commitSelection = async (overrideName?: string) => {
    const chosenName = overrideName || (activeIndex >= 0 ? suggestions[activeIndex] : query.trim());
    if (!chosenName) return;
    setLoading(true);
    const base = previewCard && previewCard.displayName.toLowerCase() === chosenName.toLowerCase()
      ? previewCard
      : await fetchCardByName(chosenName);
    setLoading(false);
    if (!base) return;

    const chosenPrint = printings.find((p) => p.scryfallId === selectedPrintId);
    const finalEntry: ScryfallCacheEntry = chosenPrint
      ? {
          ...base,
          setCode: chosenPrint.setCode,
          setName: chosenPrint.setName,
          collectorNumber: chosenPrint.collectorNumber,
          imageNormal: chosenPrint.imageNormal || base.imageNormal,
          priceGbp: chosenPrint.prices.gbp,
          priceFoilGbp: chosenPrint.foilPrices.gbp,
          priceEur: chosenPrint.prices.eur,
          priceFoilEur: chosenPrint.foilPrices.eur,
          priceUsd: chosenPrint.prices.usd,
          priceFoilUsd: chosenPrint.foilPrices.usd,
        }
      : base;

    onSelectCard(finalEntry, classifyRole(finalEntry.typeLine, finalEntry.oracleText), foil);
    setQuery('');
    setSuggestions([]);
    setPreviewCard(null);
    setPrintings([]);
    setOpen(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!open && suggestions.length > 0) setOpen(true);
      setActiveIndex((prev) => (suggestions.length ? (prev + 1) % suggestions.length : -1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (suggestions.length ? (prev - 1 + suggestions.length) % suggestions.length : -1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      commitSelection();
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  };

  const activePrint = printings.find((p) => p.scryfallId === selectedPrintId);
  const displayImg = activePrint?.imageNormal || previewCard?.imageNormal || '';
  const displayPrice = activePrint
    ? currency === 'GBP' ? (foil ? activePrint.foilPrices.gbp : activePrint.prices.gbp) : currency === 'EUR' ? (foil ? activePrint.foilPrices.eur : activePrint.prices.eur) : (foil ? activePrint.foilPrices.usd : activePrint.prices.usd)
    : previewCard
    ? currency === 'GBP' ? (foil ? previewCard.priceFoilGbp : previewCard.priceGbp) : currency === 'EUR' ? (foil ? previewCard.priceFoilEur : previewCard.priceEur) : (foil ? previewCard.priceFoilUsd : previewCard.priceUsd)
    : 0;

  return (
    <div ref={boxRef} className="relative w-full">
      <div className="flex items-center gap-2 bg-[#120E0A] border border-[#4A3828] focus-within:border-[#F5C767] rounded-xl px-3 py-1.5">
        <Search className="w-4 h-4 text-[#C89D54] shrink-0" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onFocus={() => suggestions.length > 0 && setOpen(true)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          className="w-full bg-transparent text-xs text-[#F3EAD8] placeholder-[#8C7B68] outline-none"
        />
        {loading && <Loader2 className="w-3.5 h-3.5 animate-spin text-[#F5C767] shrink-0" />}
      </div>

      {open && (
        <div className="absolute left-0 right-0 top-full mt-1.5 z-50 rounded-2xl border border-[#B5945B] bg-[#181310] shadow-[0_24px_48px_rgba(0,0,0,0.85)] overflow-hidden grid grid-cols-1 sm:grid-cols-[1fr_240px]">
          <ul className="max-h-72 overflow-y-auto divide-y divide-[#2C221A]">
            {suggestions.map((name, idx) => (
              <li key={name}>
                <button
                  type="button"
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => commitSelection(name)}
                  className={`w-full px-3.5 py-2 text-left text-xs flex items-center justify-between cursor-pointer transition ${
                    idx === activeIndex ? 'bg-[#33261D] text-[#F5C767] font-bold' : 'text-[#F3EAD8] hover:bg-[#241B15]'
                  }`}
                >
                  <span className="truncate">{name}</span>
                  {idx === activeIndex && <span className="text-[10px] text-[#F5C767] shrink-0 ml-2">↵ Add</span>}
                </button>
              </li>
            ))}
          </ul>

          {previewCard && (
            <div className="p-3 bg-[#120E0A] border-t sm:border-t-0 sm:border-l border-[#3A2D22] flex flex-col items-center space-y-2 text-xs">
              {displayImg && <img src={displayImg} alt={previewCard.displayName} className="w-36 rounded-lg shadow-lg" />}
              <div className="w-full space-y-1.5">
                {printings.length > 0 && (
                  <select
                    value={selectedPrintId}
                    onChange={(e) => setSelectedPrintId(e.target.value)}
                    className="w-full bg-[#1C1612] border border-[#4A3828] rounded-lg px-2 py-1 text-[11px] text-[#F3EAD8] outline-none"
                  >
                    {printings.slice(0, 20).map((p) => (
                      <option key={p.scryfallId} value={p.scryfallId}>
                        {p.setName} ({p.setCode} #{p.collectorNumber})
                      </option>
                    ))}
                  </select>
                )}
                <div className="flex items-center justify-between">
                  <label className="inline-flex items-center gap-1.5 text-[11px] text-[#F5C767] cursor-pointer font-semibold">
                    <input type="checkbox" checked={foil} onChange={(e) => setFoil(e.target.checked)} />
                    <Sparkles className="w-3 h-3" /> Foil
                  </label>
                  <span className="font-mono font-bold text-[#68B684] codex-num">{formatMoney(displayPrice, currency)}</span>
                </div>
                <button type="button" onClick={() => commitSelection()} className="arcane-btn w-full py-1.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1 cursor-pointer">
                  <Plus className="w-3.5 h-3.5" /> Add Card
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
