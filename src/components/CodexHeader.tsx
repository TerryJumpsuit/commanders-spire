import React, { useState } from 'react';
import {
  Search, Camera, Plus, Upload, LayoutDashboard, FlaskConical,
  Library, ShoppingCart, Trash2, User, LogOut, Home, Users, Settings, Folder, Newspaper, Swords
} from 'lucide-react';
import type { CurrencyCode, DeckRecord, UserAccount } from '../db/ledgerDb';
import { formatMoney } from '../services/scryfallService';

export type HubTab = 'home' | 'decks' | 'sandbox' | 'arena' | 'library' | 'shopping' | 'community' | 'dispatch' | 'account';

interface CodexHeaderProps {
  currentUser: string | null;
  userAccount?: UserAccount | null;
  onOpenAuthModal: () => void;
  onSignOut: () => void;
  activeHub: HubTab;
  onSelectHub: (hub: HubTab) => void;
  currency: CurrencyCode;
  onChangeCurrency: (c: CurrencyCode) => void;
  quickSearchQuery: string;
  onQuickSearchChange: (q: string) => void;
  onQuickSearchSubmit: () => void;
  onOpenCameraScanner: () => void;
  onOpenNewDeck: () => void;
  onOpenImport: () => void;
  decks: DeckRecord[];
  activeDeckName?: string;
  onSelectDeck: (name: string) => void;
  onDeleteDeck: (name: string) => void;
  spareCount: number;
  shoppingTotal: number;
}

const KeepCrestPlaceholder: React.FC = () => (
  <svg width="38" height="38" viewBox="0 0 44 44" fill="none" className="shrink-0 drop-shadow-[0_2px_8px_rgba(245,199,103,0.3)]">
    <circle cx="22" cy="22" r="19" stroke="#B5945B" strokeWidth="1.5" />
    <path d="M13 13H31V23C31 28.5 22 33 22 33C22 33 13 28.5 13 23V13Z" fill="#241B17" stroke="#F5C767" strokeWidth="1.4" />
    <path d="M17 17H27M22 17V28" stroke="#B5945B" strokeWidth="1.3" strokeLinecap="round" />
  </svg>
);
export const CodexHeader: React.FC<CodexHeaderProps> = ({
  currentUser,
  userAccount,
  onOpenAuthModal,
  onSignOut,
  activeHub,
  onSelectHub,
  currency,
  onChangeCurrency,
  quickSearchQuery,
  onQuickSearchChange,
  onQuickSearchSubmit,
  onOpenCameraScanner,
  onOpenNewDeck,
  onOpenImport,
  decks,
  activeDeckName,
  onSelectDeck,
  onDeleteDeck,
  spareCount,
  shoppingTotal
}) => {
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [folderFilter, setFolderFilter] = useState<string>('ALL');

  const modeDecks = decks.filter((d) => (activeHub === 'sandbox' ? d.isSandbox : !d.isSandbox));
  const folders = Array.from(new Set(modeDecks.map((d) => d.folder).filter(Boolean))) as string[];
  const visibleDecks = folderFilter === 'ALL' ? modeDecks : modeDecks.filter((d) => d.folder === folderFilter);

    const navItems: Array<{ id: HubTab; label: string; icon: React.ElementType }> = [
    { id: 'home', label: 'Spire Gates', icon: Home },
     { id: 'decks', label: 'Arcane War Room', icon: LayoutDashboard },
    { id: 'sandbox', label: 'Proving Grounds', icon: FlaskConical },
    { id: 'arena', label: 'The Battlements', icon: Swords },
    { id: 'library', label: "The Archmage's Library", icon: Library },
    { id: 'community', label: 'The Arcane Guild Exchange', icon: Users },
    { id: 'shopping', label: `Quartermaster's Requisitions (${formatMoney(shoppingTotal, currency)})`, icon: ShoppingCart },
    { id: 'dispatch', label: 'Multiverse Dispatch', icon: Newspaper },
  ];

  return (
    <header className="mahogany-ledger-bar sticky top-0 z-40">
      <div className="max-w-[1600px] mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <button
          type="button"
          onClick={() => onSelectHub('home')}
          title="Return to Commander's Spire Gates"
          className="flex items-center gap-3 text-left group cursor-pointer"
        >
          <KeepCrestPlaceholder />
          <div>
            <h1 className="font-codex text-lg sm:text-xl font-bold text-[#F3EAD8] group-hover:text-[#F5C767] transition tracking-wider leading-tight">
              Commander&apos;s Spire
            </h1>
            <p className="text-[11px] text-[#B5A692] codex-num">
              {decks.filter((d) => !d.isSandbox).length} Decks • {spareCount} Spares • Return to Spire Gates
            </p>
          </div>
        </button>


        <form
          onSubmit={(e) => { e.preventDefault(); onQuickSearchSubmit(); }}
          className="brass-plate-input flex items-center rounded-xl px-3 py-1.5 w-full md:w-80 order-3 md:order-2"
        >
          <Search className="w-4 h-4 text-[#B5945B] mr-2 shrink-0" />
          <input
            type="text"
            value={quickSearchQuery}
            onChange={(e) => onQuickSearchChange(e.target.value)}
                      placeholder="Quick lookup in Archmage's Library..."
            className="bg-transparent text-xs text-[#F3EAD8] placeholder-[#7C643E] w-full outline-none"
          />
          <button
            type="button"
            onClick={onOpenCameraScanner}
            title="Scan Physical Card"
            className="ml-2 p-1 rounded-lg bg-[#241B17] hover:bg-[#332620] border border-[#7C643E]/60 text-[#F5C767] cursor-pointer shrink-0"
          >
            <Camera className="w-3.5 h-3.5" />
          </button>
        </form>
        <div className="flex items-center gap-2.5 order-2 md:order-3">
          <div className="bg-[#14100E] border border-[#7C643E]/70 rounded-lg p-0.5 flex text-[11px] codex-num">
            {(['GBP', 'EUR', 'USD'] as CurrencyCode[]).map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => onChangeCurrency(c)}
                className={`px-2 py-1 rounded-md font-bold transition cursor-pointer ${
                  currency === c ? 'arcane-active' : 'text-[#B5A692] hover:text-[#F3EAD8]'
                }`}
              >
                {c === 'GBP' ? '£' : c === 'EUR' ? '€' : '$'}
              </button>
            ))}
          </div>

          <button type="button" onClick={onOpenNewDeck} className="arcane-btn text-xs px-3 py-1.5 rounded-lg flex items-center gap-1.5 cursor-pointer">
            <Plus className="w-3.5 h-3.5" /> New Deck
          </button>

          <button
            type="button"
            onClick={onOpenImport}
            className="bg-[#241B17] hover:bg-[#332620] border border-[#7C643E] text-[#F3EAD8] text-xs font-semibold px-3 py-1.5 rounded-lg flex items-center gap-1.5 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5 text-[#B5945B]" /> Import CSV
          </button>

                    <div
            className="relative pb-1 -mb-1"
            onMouseEnter={() => setProfileMenuOpen(true)}
            onMouseLeave={() => setProfileMenuOpen(false)}
          >
            <button
              type="button"
              onClick={() => setProfileMenuOpen((open) => !open)}
              className="flex items-center gap-2 bg-[#281F18] hover:bg-[#352920] border border-[#B5945B]/70 rounded-full pl-1.5 pr-3 py-1 text-xs font-semibold text-[#F3EAD8] cursor-pointer"
            >
              {userAccount?.avatarUrl ? (
                <img src={userAccount.avatarUrl} alt={currentUser || 'Guest'} className="w-6 h-6 rounded-full object-cover border border-[#F5C767]" />
              ) : (
                <span className="w-6 h-6 rounded-full bg-[#3A2C21] border border-[#F5C767]/60 flex items-center justify-center text-[#F5C767]">
                  <User className="w-3.5 h-3.5" />
                </span>
              )}
               <span className="max-w-[110px] truncate">{userAccount?.displayName || currentUser || 'Guest Commander'}</span>
            </button>

            {profileMenuOpen && (
              <div className="absolute right-0 top-full w-60 rounded-2xl border border-[#B5945B] bg-[#1B1512] shadow-2xl py-2 z-50 text-xs">
                <div className="px-3.5 py-2 border-b border-[#3A2D22]">
                  <div className="font-codex font-bold text-[#F5C767] flex items-center justify-between">
                    <span>{userAccount?.displayName || currentUser || 'Guest Visitor'}</span>
                    {userAccount?.isPatron && <span className="px-1.5 py-0.5 rounded bg-[#F5C767]/20 text-[#F5C767] text-[9px] uppercase">Guild Patron</span>}
                  </div>
                  <div className="text-[10px] text-[#B5A692]">{currentUser ? (userAccount?.isPatron ? 'Ad-Free • Unlimited Slots • 4-Pod AI' : 'Free Commander • 3 War Room Slots') : 'Unsaved session — Sign in to save'}</div>
                </div>
                {navItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => { onSelectHub(item.id); setProfileMenuOpen(false); }}
                      className="w-full px-3.5 py-2 text-left flex items-center gap-2 text-[#F3EAD8] hover:bg-[#2A2019] hover:text-[#F5C767] cursor-pointer"
                    >
                      <Icon className="w-3.5 h-3.5 text-[#B5945B]" /> {item.label}
                    </button>
                  );
                })}
                <div className="border-t border-[#3A2D22] mt-1 pt-1">
                  {currentUser ? (
                    <>
                      <button type="button" onClick={() => { onSelectHub('account'); setProfileMenuOpen(false); }} className="w-full px-3.5 py-2 text-left flex items-center gap-2 text-[#F5C767] hover:bg-[#2A2019] cursor-pointer">
                        <Settings className="w-3.5 h-3.5" /> Manage Account &amp; Following
                      </button>
                      <button type="button" onClick={() => { onSignOut(); setProfileMenuOpen(false); }} className="w-full px-3.5 py-2 text-left flex items-center gap-2 text-rose-300 hover:bg-[#2A2019] cursor-pointer">
                        <LogOut className="w-3.5 h-3.5" /> Sign Out
                      </button>
                    </>
                  ) : (
                    <button type="button" onClick={() => { onOpenAuthModal(); setProfileMenuOpen(false); }} className="w-full px-3.5 py-2 text-left flex items-center gap-2 text-[#F5C767] font-bold hover:bg-[#2A2019] cursor-pointer">
                      <User className="w-3.5 h-3.5" /> Sign In / Claim Account
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {activeHub !== 'home' && (
        <div className="max-w-[1600px] mx-auto px-4 pb-2 flex gap-1.5 overflow-x-auto border-b border-[#B5945B]/20">
          {navItems.map((tab) => {
            const Icon = tab.icon;
            const isSelected = activeHub === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onSelectHub(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition cursor-pointer codex-num ${
                  isSelected ? 'arcane-active' : 'text-[#B5A692] hover:text-[#F3EAD8] hover:bg-[#241B17]/60'
                }`}
              >
                <Icon className="w-3.5 h-3.5" /> {tab.label}
              </button>
            );
          })}
        </div>
      )}

      {(activeHub === 'decks' || activeHub === 'sandbox') && modeDecks.length > 0 && (
        <div className="max-w-[1600px] mx-auto px-4 pt-2.5 flex items-center gap-2 overflow-x-auto">
          {folders.length > 0 && (
            <div className="flex items-center gap-1 pr-2 border-r border-[#7C643E]/40 text-[11px]">
              <Folder className="w-3.5 h-3.5 text-[#B5945B]" />
              <select value={folderFilter} onChange={(e) => setFolderFilter(e.target.value)} className="bg-[#14100E] border border-[#4A3828] rounded px-2 py-1 text-[#F3EAD8] outline-none">
                <option value="ALL">All Folders ({modeDecks.length})</option>
                {folders.map((f) => <option key={f} value={f}>{f}</option>)}
              </select>
            </div>
          )}
          {visibleDecks.map((deck) => {
            const isCurrent = deck.name === activeDeckName;
            return (
              <div key={deck.name} className={`flex items-center px-3.5 py-1.5 text-xs font-codex font-bold cursor-pointer ${isCurrent ? 'leather-bookmark leather-bookmark-active' : 'leather-bookmark'}`}>
                <button type="button" onClick={() => onSelectDeck(deck.name)} className="truncate max-w-[170px] cursor-pointer">
                  {deck.name}
                </button>
                <button type="button" onClick={(e) => { e.stopPropagation(); onDeleteDeck(deck.name); }} title={`Remove ${deck.name}`} className="ml-2 text-[#7C643E] hover:text-rose-400 transition cursor-pointer">
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </header>
  );
};
