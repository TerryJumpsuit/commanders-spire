import React, { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import type { SimulationResult } from '../engine/deckSimulator';
import type { CurrencyCode } from '../db/ledgerDb';
import { formatMoney } from '../services/scryfallService';

const MTG_CURVE_COLORS: Record<string, { bg: string; label: string }> = {
  White:      { bg: '#F8E7B9', label: 'White' },
  Blue:       { bg: '#0E68AB', label: 'Blue' },
  Black:      { bg: '#2B2523', label: 'Black' },
  Red:        { bg: '#D3202A', label: 'Red' },
  Green:      { bg: '#00733E', label: 'Green' },
  Multicolor: { bg: '#D4AF37', label: 'Multicolor' },
  Colorless:  { bg: '#94A3B8', label: 'Colorless' }
};

interface Props {
  sim: SimulationResult;
  currency: CurrencyCode;
  cardCount: number;
}

export const DeckAnalyticsHeader: React.FC<Props> = ({ sim, currency, cardCount }) => {
  const [showCurve, setShowCurve] = useState(true);

  const rate = currency === 'GBP' ? 1 : currency === 'EUR' ? 1 / 0.85 : 1.27;
  const curVal = sim.currentValueGbp * rate;
  const upgVal = sim.upgradedValueGbp * rate;
  const buyVal = sim.shoppingListCostGbp * rate;

  const maxCurveCount = Math.max(
    ...sim.manaCurve.map((b) => Math.max(b.currentTotal, b.upgradedTotal)),
    1
  );

  return (
    <div className="bg-[#221A14] border border-[#3E2F23] rounded-2xl p-4 shadow-xl space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        <div className="bg-[#16110D] border border-[#3E2F23] rounded-xl p-2.5">
          <div className="text-[11px] text-[#B8A994]">Deck Size & Bracket</div>
          <div className="text-sm font-bold text-[#F3EAD8] mt-0.5">{cardCount} / 100 Cards</div>
          <div className="text-[11px] text-[#C89D54] truncate">{sim.bracketUpgraded}</div>
        </div>

        <div className="bg-[#16110D] border border-[#3E2F23] rounded-xl p-2.5">
          <div className="text-[11px] text-[#B8A994]">Est. Power (1–10)</div>
          <div className="text-base font-bold text-[#F3EAD8] mt-0.5">{sim.powerLevelUpgraded.toFixed(2)}</div>
          <div className="text-[11px] text-[#B8A994]">Current: {sim.powerLevelCurrent.toFixed(2)}</div>
        </div>

        <div className="bg-[#16110D] border border-[#3E2F23] rounded-xl p-2.5">
          <div className="text-[11px] text-[#B8A994]">Total Deck Value</div>
          <div className="text-base font-bold text-[#68B684] mt-0.5">{formatMoney(upgVal, currency)}</div>
          <div className="text-[11px] text-[#B8A994]">Current: {formatMoney(curVal, currency)}</div>
        </div>

        <div className="bg-[#16110D] border border-[#3E2F23] rounded-xl p-2.5">
          <div className="text-[11px] text-[#B8A994]">Avg Mana Value</div>
          <div className="text-base font-bold text-[#F3EAD8] mt-0.5">{sim.avgCmcNoLandsUpgraded.toFixed(2)}</div>
          <div className="text-[11px] text-[#B8A994]">Current: {sim.avgCmcNoLandsCurrent.toFixed(2)}</div>
        </div>

        <div className="bg-[#16110D] border border-[#3E2F23] rounded-xl p-2.5">
          <div className="text-[11px] text-[#B8A994]">Opening 7 Odds</div>
          <div className="text-xs font-semibold text-[#68B684] mt-0.5">3+ Lands: {sim.prob3LandsOpening7}%</div>
          <div className="text-xs font-semibold text-[#C89D54]">1+ Ramp: {sim.prob1RampOpening7}%</div>
        </div>

        <div className="bg-[#16110D] border border-[#3E2F23] rounded-xl p-2.5">
          <div className="text-[11px] text-[#B8A994]">Remaining To Buy</div>
          <div className="text-base font-bold text-rose-400 mt-0.5">{formatMoney(buyVal, currency)}</div>
          <div className="text-[11px] text-[#B8A994]">{sim.shoppingList.length} unowned swaps</div>
        </div>
      </div>

      <div className="border-t border-[#3E2F23] pt-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setShowCurve(!showCurve)}
            className="text-xs font-tome font-bold text-[#C89D54] flex items-center gap-1.5 cursor-pointer"
          >
            Color-Split Mana Curve (Upgraded vs. Current)
            {showCurve ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
          <div className="flex flex-wrap gap-2.5 text-[11px] text-[#B8A994]">
            {Object.entries(MTG_CURVE_COLORS).map(([k, v]) => (
              <span key={k} className="flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-sm inline-block border border-[#4A382A]" style={{ backgroundColor: v.bg }} />
                {v.label}
              </span>
            ))}
          </div>
        </div>

        {showCurve && (
          <div className="mt-3">
            <div className="grid grid-cols-7 gap-3 items-end h-32 pt-2 border-b border-[#3E2F23]">
              {sim.manaCurve.map((b) => (
                <div key={b.cmcLabel} className="flex flex-col items-center h-full justify-end">
                  <span className="text-[11px] font-mono text-[#F3EAD8] mb-1">
                    {b.upgradedTotal} <span className="text-[#B8A994]">({b.currentTotal})</span>
                  </span>
                  <div className="w-full max-w-[38px] flex flex-col-reverse rounded-t overflow-hidden border border-[#4A382A]">
                    {Object.entries(MTG_CURVE_COLORS).map(([ck, cfg]) => {
                      const cnt = b.colors[ck as keyof typeof b.colors];
                      return cnt ? (
                        <div
                          key={ck}
                          style={{ height: `${Math.max(5, Math.round((cnt / maxCurveCount) * 95))}px`, backgroundColor: cfg.bg }}
                          className="w-full"
                        />
                      ) : null;
                    })}
                  </div>
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-3 text-center text-[11px] text-[#B8A994] pt-1.5">
              {sim.manaCurve.map((b) => <div key={b.cmcLabel}>{b.cmcLabel} Mana</div>)}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
