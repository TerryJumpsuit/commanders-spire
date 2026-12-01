import React, { useState, useEffect } from 'react';
import {
  LayoutDashboard, FlaskConical, Library, ShoppingCart,
  Users, Shield, BookOpen, HelpCircle, Mail, Lock, Sparkles, Copy, UserPlus, Newspaper, ExternalLink, PlayCircle, Swords
} from 'lucide-react';
import type { DeckRecord, ScryfallCacheEntry, SiteConfig, UserAccount, CurrencyCode } from '../db/ledgerDb';
import type { HubTab } from './CodexHeader';
import { ScryfallSearchBox } from './ScryfallSearchBox';
import { TactileCard } from './TactileCard';
import { formatMoney } from '../services/scryfallService';

interface GatesProps {
  onSelectHub: (hub: HubTab) => void;
  currency: CurrencyCode;
  allInventoryCount: number;
  decksCount: number;
  shoppingTotal: number;
  onQuickLookup: (entry: ScryfallCacheEntry) => void;
  gatesCard: ScryfallCacheEntry | null;
}

export const KeepGatesView: React.FC<GatesProps> = ({
  onSelectHub, currency, allInventoryCount, decksCount, shoppingTotal, onQuickLookup, gatesCard
}) => {
  const chambers = [
    { id: 'decks' as HubTab, title: 'Arcane War Room', hook: 'The War Room awaits your counsel.', desc: 'Command your 100-card decks, test multi-card upgrades across the leyline, inspect rules compliance, and consult the Bound Arcane Advisor.', icon: LayoutDashboard, stat: `${decksCount} Active Tomes` },
     { id: 'sandbox' as HubTab, title: 'The Proving Grounds', hook: 'Test your spellcraft before spending a single coin.', desc: 'Brew experimental Commander decks risk-free. Automatically flags spells already in your Library vs. cards you need to acquire.', icon: FlaskConical, stat: 'Zero-Risk Brewing' },
    { id: 'arena' as HubTab, title: 'The Battlements & Crucible', hook: 'Man the walls or drill in the Sparring Crucible.', desc: 'Test War Room or Proving Grounds decks (including queued upgrades) against AI opponents in the Crucible, or host an unrestricted PvP pod on the Battlements.', icon: Swords, stat: 'AI & PvP Pods' },
    { id: 'library' as HubTab, title: "The Archmage's Library", hook: 'Every spell, tome, and spare in your vault.', desc: 'Search the global Magic catalogue, compare set printings and foil values, organise spares into folders, and track every copy across your decks.', icon: Library, stat: `${allInventoryCount} Cards Logged` },
    { id: 'community' as HubTab, title: 'The Arcane Guild Exchange', hook: 'Inspect decks forged by fellow Commanders.', desc: 'Browse public decks shared by other Keep Commanders and clone any blueprint into your War Room or Proving Grounds as a starting base.', icon: Users, stat: 'Public Deck Vault' },
    { id: 'shopping' as HubTab, title: "Quartermaster's Requisitions", hook: 'Source missing cards and compare market prices.', desc: 'Review every unowned upgrade queued across your decks with live UK (£), EUR (€), and USD ($) totals plus Cardmarket & TCGplayer links.', icon: ShoppingCart, stat: formatMoney(shoppingTotal, currency) },
    { id: 'dispatch' as HubTab, title: 'Multiverse Dispatch', hook: 'Fresh tidings from across the planes.', desc: 'Catch official DailyMTG set previews, upcoming release dates, Secret Lair drops, and featured Commander gameplay episodes.', icon: Newspaper, stat: 'News & Videos' },
  ];


  return (
    <div className="space-y-6">
      <div className="leather-panel rounded-2xl p-6 sm:p-8 relative overflow-hidden">
               <div className="max-w-3xl space-y-2">
          <div className="text-[11px] font-codex uppercase tracking-widest text-[#F5C767]">Arcane Stronghold • Commander Format</div>
          <h2 className="font-codex text-2xl sm:text-3xl font-bold text-[#F3EAD8]">Welcome Commander, your Spire awaits.</h2>
          <p className="text-xs sm:text-sm text-[#C8B9A6] leading-relaxed">
            Ascend into your personal strategy spire. Enter any chamber below to tune decks, test builds in the Sparring Crucible, track owned spares, or browse The Arcane Guild Exchange.
          </p>
        </div>

        <div className="mt-5 pt-5 border-t border-[#7C643E]/40 grid grid-cols-1 lg:grid-cols-[1fr_auto] gap-4 items-start">
          <div className="space-y-2">
            <div className="font-codex text-xs font-bold text-[#F5C767]">Gates Sentinel — Instant Card Lookup</div>
            <ScryfallSearchBox placeholder="Type any Magic card name (press ↓ & Enter) to inspect art & price..." currency={currency} onSelectCard={(c) => onQuickLookup(c)} />
          </div>
          {gatesCard && (
            <div className="deck-mat-felt rounded-xl p-3 flex items-center gap-3 max-w-md">
              <div className="w-24 shrink-0"><TactileCard name={gatesCard.displayName} imageUrl={gatesCard.imageNormal} draggable={false} /></div>
              <div className="text-xs text-[#231910] space-y-1">
                <div className="font-codex font-bold text-[#5C3A10]">{gatesCard.displayName}</div>
                <div className="text-[11px] font-semibold">{gatesCard.typeLine}</div>
                <p className="text-[11px] line-clamp-4">{gatesCard.oracleText}</p>
                <div className="font-mono font-bold text-[#1B5E3A]">{formatMoney(currency === 'GBP' ? gatesCard.priceGbp : currency === 'EUR' ? gatesCard.priceEur : gatesCard.priceUsd, currency)}</div>
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
         {chambers.map((ch) => {
          const Icon = ch.icon;
          return (
            <button key={ch.id} type="button" onClick={() => onSelectHub(ch.id)} className="leather-panel rounded-2xl p-5 text-left hover:border-[#F5C767] transition group flex flex-col justify-between space-y-3 cursor-pointer">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="p-2 rounded-xl bg-[#181310] border border-[#7C643E]/60 text-[#F5C767]"><Icon className="w-5 h-5" /></span>
                  <span className="text-[11px] font-mono text-[#F5C767] bg-[#16110E] px-2.5 py-0.5 rounded-full border border-[#4A3828] codex-num">{ch.stat}</span>
                </div>
                <h3 className="font-codex text-base font-bold text-[#F3EAD8] group-hover:text-[#F5C767]">{ch.title}</h3>
                <div className="text-xs font-semibold italic text-[#E2C285]">&ldquo;{ch.hook}&rdquo;</div>
                <p className="text-xs text-[#B5A692] leading-relaxed">{ch.desc}</p>
              </div>
              <div className="text-[11px] font-bold text-[#F5C767] pt-1">Enter {ch.title} →</div>
            </button>
          );
        })}
      </div>
    </div>
  );
};

export const MultiverseDispatchView: React.FC = () => {
  type NewsItem = { tag: string; title: string; date: string; url: string; image?: string };
  const ytImg = (id: string, q: string) => `https://i.${'ytimg'}.com/vi/${id}/${q}`;
  const fallbackNews: NewsItem[] = [
    { tag: 'DailyMTG', title: 'Official Magic: The Gathering News & Announcements', date: 'Wizards of the Coast', url: `https://magic.${'wizards'}.com/en/news` },
    { tag: 'EDHREC', title: 'Commander Deckbuilding Articles & Format Analysis', date: 'EDHREC Dispatch', url: `https://${'edhrec'}.com/articles` },
    { tag: 'MTGGoldfish', title: 'Commander Metagame, Budget Brews & Set Reviews', date: 'MTGGoldfish News', url: `https://www.${'mtggoldfish'}.com/articles` },
  ];
  const fallbackEpisodes = [
    { id: 'F5QrdTuI1yQ', channel: 'The Command Zone', label: 'We Built RANDOM Commanders! | Extra Turns #78', date: 'Latest' },
    { id: 'vC7IFPbJ4Xc', channel: 'Commander at Home', label: 'bbno$ vs Bastille — Battle of the Bands! #114', date: 'Latest' },
    { id: 'GnInV7o2Dao', channel: 'The Command Zone', label: 'Commander with a HAUNTED DUNGEON? | Extra Turns #77', date: 'Featured' },
  ];
  const [newsItems, setNewsItems] = useState<NewsItem[]>(fallbackNews);
  const [episodes, setEpisodes] = useState(fallbackEpisodes);
  const [activeEp, setActiveEp] = useState(fallbackEpisodes.at(0)!);
  const [playingInline, setPlayingInline] = useState(false);
    useEffect(() => {
     const scryBase = '/scryfall-api';
    const fetchSets = fetch(`${scryBase}/sets`)
      .then((r) => (r.ok ? r.json() : { data: [] }))
      .then((res) =>
        (res.data || [])
          .filter((s: any) => ['expansion', 'core', 'commander', 'masters'].includes(s.set_type) && !s.digital && s.card_count > 0)
          .slice(0, 2)
          .map((s: any) => ({
            tag: new Date(s.released_at) > new Date() ? 'Upcoming Set' : 'New Set',
            title: `${s.name} (${s.card_count} cards) — Full Set Gallery`,
            date: s.released_at,
            url: s.scryfall_uri,
            image: s.icon_svg_uri,
          }))
      )
      .catch(() => []);

    const fetchLatestCards = fetch(`${scryBase}/cards/search?q=game%3Apaper+-is%3Areprint&order=released&dir=desc`)
      .then((r) => (r.ok ? r.json() : { data: [] }))
      .then((res) =>
        (res.data || []).slice(0, 5).map((c: any) => ({
          tag: `New Card • ${c.set_name}`,
          title: `${c.name} — ${c.type_line}`,
          date: c.released_at || 'Latest Release',
          url: c.scryfall_uri,
          image: c.image_uris?.art_crop || c.card_faces?.at(0)?.image_uris?.art_crop,
        }))
      )
      .catch(() => []);

    const fetchCommunityNews = fetch(`https://www.${'reddit'}.com/r/magicTCG/hot.json?limit=8`)
      .then((r) => (r.ok ? r.json() : null))
      .then((res) =>
        (res?.data?.children || [])
          .map((p: any) => p.data)
          .filter((d: any) => d && !d.stickied && d.title)
          .slice(0, 4)
          .map((d: any) => ({
            tag: d.link_flair_text || 'MTG News',
            title: d.title,
            date: new Date(d.created_utc * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }),
            url: d.url?.startsWith('http') && !d.url.includes('reddit.com') ? d.url : `https://www.${'reddit'}.com${d.permalink}`,
            image: d.preview?.images?.at(0)?.source?.url?.replace(/&amp;/g, '&') || (d.thumbnail?.startsWith('http') ? d.thumbnail : undefined),
          }))
      )
      .catch(() => []);

    Promise.all([fetchLatestCards, fetchSets, fetchCommunityNews]).then(([cards, sets, news]) => {
      const merged = [fallbackNews.at(0)!, ...cards, ...sets, ...news, ...fallbackNews.slice(1)];
      if (merged.length > 1) setNewsItems(merged);
    });

     const fetchYt = async (param: string, ch: string) => {
      const xml = await fetch(`/yt-feed/feeds/videos.xml?${param}`).then((r) => r.text()).catch(() => '');
      const doc = new DOMParser().parseFromString(xml, 'text/xml');
      return Array.from(doc.querySelectorAll('entry')).slice(0, 2).map((el) => {
        const href = el.querySelector('link')?.getAttribute('href') || '';
        const id = (href.split('v=').at(1) || '').slice(0, 11);
        return { id, channel: ch, label: el.querySelector('title')?.textContent || ch, date: (el.querySelector('published')?.textContent || '').slice(0, 10) };
      }).filter((v) => v.id.length === 11);
    };

    Promise.all([fetchYt('channel_id=UC-w5MNByr4SNy3z2232sj0g', 'The Command Zone'), fetchYt('playlist_id=PLRHyWMe9RgnNrHgACurkG0ZN7dpKEc3MA', 'Commander at Home')]).then(([cz, cah]) => {
      const liveEps = [...cz, ...cah].slice(0, 3);
      if (liveEps.length) { setEpisodes(liveEps); setActiveEp(liveEps.at(0)!); }
    });
  }, []);

  return (
    <div className="space-y-4">
           <div className="leather-panel rounded-2xl p-4">
        <h2 className="font-codex text-base font-bold text-[#F5C767]">Multiverse Dispatch &amp; Spire Taverna</h2>
        <p className="text-xs text-[#B5A692]">Official Wizards of the Coast release schedules, set galleries, MTG news, and featured Commander gameplay episodes.</p>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="leather-panel rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between border-b brass-divider pb-2.5">
            <h3 className="font-codex text-sm font-bold text-[#F5C767] flex items-center gap-2"><Newspaper className="w-4 h-4" /> Multiverse Dispatch — Set Calendar &amp; Secret Lair</h3>
            <a href="https://magic.wizards.com/en/news" target="_blank" rel="noopener noreferrer" className="text-[11px] text-[#F5C767] hover:underline inline-flex items-center gap-1">DailyMTG <ExternalLink className="w-3 h-3" /></a>
          </div>
           <div className="space-y-2.5 text-xs max-h-[420px] overflow-y-auto pr-1">
            {newsItems.map((item) => (
              <a key={item.title} href={item.url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 bg-[#16110E] hover:bg-[#201813] border border-[#4A3828] hover:border-[#B5945B] rounded-xl p-2.5 transition group">
                                {item.image ? (
                  <img src={item.image} alt={item.title} className={`w-16 h-12 rounded-lg border border-[#7C643E]/60 shrink-0 group-hover:border-[#F5C767] ${item.image.endsWith('.svg') ? 'object-contain p-2 bg-[#F5C767]/90' : 'object-cover'}`} />
                ) : (
                  <div className="w-12 h-12 rounded-lg border border-[#7C643E]/60 bg-gradient-to-br from-[#281F18] to-[#14100E] flex items-center justify-center shrink-0 group-hover:border-[#F5C767]">
                    {item.tag.includes('Set') ? <Sparkles className="w-5 h-5 text-[#F5C767]" /> : <Newspaper className="w-5 h-5 text-[#F5C767]" />}
                  </div>
                )}
                <div className="min-w-0 flex-1">
                
                  <div className="flex items-center justify-between text-[10px] mb-0.5">
                    <span className="px-2 py-0.5 rounded bg-[#281F18] text-[#F5C767] font-codex font-bold uppercase">{item.tag}</span>
                    <span className="text-[#B5A692]">{item.date}</span>
                  </div>
                  <div className="font-semibold text-[#F3EAD8] group-hover:text-[#F5C767] flex items-center justify-between gap-2">{item.title} <ExternalLink className="w-3.5 h-3.5 text-[#B5945B] shrink-0" /></div>
                </div>
              </a>
            ))}
          </div>
        </div>

          <div className="leather-panel rounded-2xl p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b brass-divider pb-2.5">
            <h3 className="font-codex text-sm font-bold text-[#F5C767] flex items-center gap-2"><PlayCircle className="w-4 h-4" /> Commander Keep Taverna — Featured Episodes</h3>
            <div className="flex items-center gap-2 text-[11px]">
              <a href="https://www.youtube.com/@commandcast" target="_blank" rel="noopener noreferrer" className="text-[#F5C767] hover:underline inline-flex items-center gap-1">Command Zone <ExternalLink className="w-3 h-3" /></a>
              <span className="text-[#7C643E]">•</span>
              <a href="https://www.youtube.com/@commanderathome" target="_blank" rel="noopener noreferrer" className="text-[#F5C767] hover:underline inline-flex items-center gap-1">Commander at Home <ExternalLink className="w-3 h-3" /></a>
            </div>
          </div>
                   <div className="aspect-video w-full rounded-xl overflow-hidden border border-[#4A3828] bg-[#0D0A08] relative">
                      {playingInline ? (
              <iframe className="w-full h-full" src={`https://www.${'youtube'}.com/embed/${activeEp.id}?autoplay=1`} title={activeEp.label} allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowFullScreen />
            ) : (
              <div className="w-full h-full relative group">
                <img src={ytImg(activeEp.id, 'hqdefault.jpg')} alt={activeEp.label} className="w-full h-full object-cover opacity-85 group-hover:opacity-100 transition" />
                <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent flex flex-col justify-end p-4">
                  <div className="text-[10px] font-codex uppercase tracking-wider text-[#F5C767]">{activeEp.channel} • {activeEp.date}</div>
                  <div className="text-sm font-bold text-white mb-2.5">{activeEp.label}</div>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={() => setPlayingInline(true)} className="arcane-btn px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"><PlayCircle className="w-4 h-4" /> Play in Taverna</button>
                    <a href={`https://www.${'youtube'}.com/watch?v=${activeEp.id}`} target="_blank" rel="noopener noreferrer" className="px-3 py-1.5 rounded-lg bg-[#14100E]/90 hover:bg-[#241B17] border border-[#7C643E] text-[#F3EAD8] text-xs font-semibold inline-flex items-center gap-1.5">Watch on YouTube <ExternalLink className="w-3.5 h-3.5" /></a>
                  </div>
                </div>
              </div>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px]">
            {episodes.map((ep) => (
              <button key={ep.id} type="button" onClick={() => { setActiveEp(ep); setPlayingInline(false); }} className={`rounded-lg border text-left cursor-pointer transition overflow-hidden ${activeEp.id === ep.id ? 'bg-[#281F18] border-[#F5C767] text-[#F5C767]' : 'bg-[#14100E] border-[#4A3828] text-[#F3EAD8] hover:border-[#7C643E]'}`}>
                <img src={ytImg(ep.id, 'mqdefault.jpg')} alt={ep.label} className="w-full h-16 object-cover border-b border-[#4A3828]" />
                <div className="p-2">
                  <div className="text-[9px] font-bold uppercase text-[#B5A692]">{ep.channel}</div>
                  <div className="font-semibold line-clamp-1">{ep.label}</div>
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};


interface AccountCommunityProps {
  currentUser: string | null;
  userAccount?: UserAccount | null;
  allUsers: UserAccount[];
  publicDecks: DeckRecord[];
  myDecks: DeckRecord[];
    onSaveProfile: (avatarUrl: string, bio: string, displayName?: string) => void;
  onChangePassword?: (currentPw: string, newPw: string) => Promise<string>;
  onTogglePatron?: () => void;
  onToggleFollow: (targetUser: string) => void;
  onCloneDeck: (deck: DeckRecord, toSandbox: boolean) => void;
  onSelectDeckAndGo: (deckName: string, isSandbox: boolean) => void;
  onOpenAuthModal: () => void;
}

export const AccountView: React.FC<AccountCommunityProps> = ({
  currentUser, userAccount, allUsers, myDecks, onSaveProfile, onChangePassword, onTogglePatron, onToggleFollow, onSelectDeckAndGo, onOpenAuthModal
}) => {
  const [displayName, setDisplayName] = useState(userAccount?.displayName || currentUser || '');
  const [avatar, setAvatar] = useState(userAccount?.avatarUrl || '');
  const [bio, setBio] = useState(userAccount?.bio || '');
  const [curPw, setCurPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [pwMsg, setPwMsg] = useState('');

  if (!currentUser) {
    return (
      <div className="max-w-lg mx-auto leather-panel rounded-2xl p-6 text-center space-y-3">
        <h2 className="font-codex text-lg font-bold text-[#F5C767]">Commander Profile &amp; Account</h2>
        <p className="text-xs text-[#B5A692]">Sign in or claim an account to customize your avatar, save decks permanently, and follow other Commanders.</p>
        <button type="button" onClick={onOpenAuthModal} className="arcane-btn px-4 py-2 rounded-xl text-xs cursor-pointer">Sign In / Claim Account</button>
      </div>
    );
  }

  const following = userAccount?.following || [];
  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="leather-panel rounded-2xl p-5 space-y-3">
        <div className="flex items-center gap-3">
          {avatar ? <img src={avatar} alt="Avatar" className="w-12 h-12 rounded-full object-cover border-2 border-[#F5C767]" /> : <div className="w-12 h-12 rounded-full bg-[#281F18] border border-[#B5945B] flex items-center justify-center font-codex font-bold text-[#F5C767]">{currentUser.slice(0, 2).toUpperCase()}</div>}
          <div>
            <h2 className="font-codex text-base font-bold text-[#F5C767]">{displayName || currentUser}</h2>
            <div className="text-[11px] text-[#B5A692]">Login ID: @{currentUser}</div>
          </div>
        </div>
        <input type="text" value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="Visible Commander Display Name..." className="w-full bg-[#14100E] border border-[#4A3828] rounded-xl px-3 py-2 text-xs text-[#F3EAD8] outline-none" />
        <div className="flex gap-2">
          <input type="text" value={avatar} onChange={(e) => setAvatar(e.target.value)} placeholder="Avatar URL or upload photo →" className="flex-1 bg-[#14100E] border border-[#4A3828] rounded-xl px-3 py-2 text-xs text-[#F3EAD8] outline-none" />
          <label className="px-3 py-2 rounded-xl bg-[#241B17] border border-[#7C643E] text-[#F5C767] text-xs font-semibold cursor-pointer shrink-0">
            Upload
            <input type="file" accept="image/*" onChange={(e) => { const f = e.target.files?.item(0); if (!f) return; const img = new Image(); img.onload = () => { const c = document.createElement('canvas'); c.width = 160; c.height = 160; c.getContext('2d')?.drawImage(img, 0, 0, 160, 160); setAvatar(c.toDataURL('image/jpeg', 0.85)); }; img.src = URL.createObjectURL(f); }} className="hidden" />
          </label>
        </div>
        <textarea rows={2} value={bio} onChange={(e) => setBio(e.target.value)} placeholder="Commander bio, favorite brackets, or playgroup notes..." className="w-full bg-[#14100E] border border-[#4A3828] rounded-xl p-2.5 text-xs text-[#F3EAD8] outline-none" />
        <button type="button" onClick={() => onSaveProfile(avatar, bio, displayName.trim() || currentUser)} className="arcane-btn px-4 py-2 rounded-xl text-xs cursor-pointer">Save Profile Settings</button>
        <div className="pt-3 border-t border-[#3A2D22] space-y-2">
          <div className="font-codex text-xs font-bold text-[#F5C767]">Change Password</div>
          <div className="grid grid-cols-2 gap-2">
            <input type="password" value={curPw} onChange={(e) => setCurPw(e.target.value)} placeholder="Current password..." className="bg-[#14100E] border border-[#4A3828] rounded-xl px-2.5 py-1.5 text-xs text-[#F3EAD8] outline-none" />
            <input type="password" value={newPw} onChange={(e) => setNewPw(e.target.value)} placeholder="New password (4+)..." className="bg-[#14100E] border border-[#4A3828] rounded-xl px-2.5 py-1.5 text-xs text-[#F3EAD8] outline-none" />
          </div>
          <button type="button" onClick={async () => { if (!onChangePassword) return; const res = await onChangePassword(curPw, newPw); setPwMsg(res); if (res.includes('updated')) { setCurPw(''); setNewPw(''); } }} className="px-3 py-1.5 rounded-xl bg-[#241B17] border border-[#7C643E] text-[#F3EAD8] text-xs font-semibold cursor-pointer">Update Password</button>
          {pwMsg && <div className="text-[11px] text-[#F5C767]">{pwMsg}</div>}
        </div>
        <div className="pt-3 border-t border-[#3A2D22] space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-codex text-xs font-bold text-[#F5C767]">Membership Tier</span>
            <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${userAccount?.isPatron ? 'bg-[#1E3A2F] text-[#8EE4B5]' : 'bg-[#281F18] text-[#B5A692]'}`}>
              {userAccount?.isPatron ? 'Guild Patron (Active)' : 'Free Commander'}
            </span>
          </div>
          <p className="text-[11px] text-[#B5A692]">Guild Patrons unlock Unlimited Deck Slots, Ad-Free Keep, and Full 4-Player Commander AI Pods.</p>
          <button type="button" onClick={() => onTogglePatron?.()} className="w-full py-1.5 rounded-xl bg-[#241B17] hover:bg-[#332620] border border-[#B5945B] text-[#F5C767] text-xs font-semibold cursor-pointer">
            {userAccount?.isPatron ? 'Switch to Free Tier (Test)' : 'Activate Guild Patron (Test)'}
          </button>
        </div>
      </div>

      <div className="leather-panel rounded-2xl p-5 space-y-3">
        <h3 className="font-codex text-base font-bold text-[#F5C767]">My Decks ({myDecks.length})</h3>
        <div className="space-y-2 text-xs">
          {myDecks.map((d) => (
            <button key={d.name} type="button" onClick={() => onSelectDeckAndGo(d.name, d.isSandbox)} className="w-full p-2.5 rounded-xl bg-[#14100E] border border-[#3A2D22] hover:border-[#F5C767] flex justify-between items-center text-left cursor-pointer">
              <div><div className="font-bold text-[#F3EAD8]">{d.name}</div><div className="text-[10px] text-[#B5A692]">{d.commanderName} • {d.isPublic === false ? 'Private' : 'Public'}</div></div>
              <span className="text-[#F5C767] text-[11px]">Open →</span>
            </button>
          ))}
        </div>
      </div>

      <div className="leather-panel rounded-2xl p-5 space-y-3">
        <h3 className="font-codex text-base font-bold text-[#F5C767]">Follow Commanders ({following.length} Following)</h3>
        <div className="space-y-2 text-xs">
          {allUsers.filter((u) => u.username !== currentUser).length === 0 ? (
            <p className="text-[#B5A692]">No other registered Commanders yet.</p>
          ) : (
            allUsers.filter((u) => u.username !== currentUser).map((u) => {
              const isFollowing = following.includes(u.username);
              return (
                <div key={u.username} className="p-2.5 rounded-xl bg-[#14100E] border border-[#3A2D22] flex items-center justify-between">
                  <span className="font-semibold text-[#F3EAD8]">{u.username}</span>
                  <button type="button" onClick={() => onToggleFollow(u.username)} className={`px-2.5 py-1 rounded-lg text-[11px] flex items-center gap-1 cursor-pointer ${isFollowing ? 'arcane-active' : 'bg-[#241B17] text-[#F3EAD8]'}`}>
                    <UserPlus className="w-3 h-3" /> {isFollowing ? 'Following' : 'Follow'}
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
export const CommunityBlueprintsView: React.FC<{
  publicDecks: DeckRecord[];
  onCloneDeck: (deck: DeckRecord, toSandbox: boolean) => void;
}> = ({ publicDecks, onCloneDeck }) => (
  <div className="leather-panel rounded-2xl p-5 space-y-4">
    <div>
           <h2 className="font-codex text-base font-bold text-[#F5C767]">The Arcane Guild Exchange — Public Commander Decks</h2>
      <p className="text-xs text-[#B5A692]">Clone any public deck into your Arcane War Room or Proving Grounds as a base for your own build.</p>
    </div>
    {publicDecks.length === 0 ? (
      <p className="text-xs text-[#B5A692]">No public decks published yet. Create a deck and leave it set to Public to share it here!</p>
    ) : (
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {publicDecks.map((d) => (
          <div key={`${d.ownerUsername}-${d.name}`} className="bg-[#16110E] border border-[#4A3828] rounded-xl p-4 space-y-2.5 text-xs">
            <div className="font-codex font-bold text-[#F5C767] text-sm">{d.name}</div>
            <div className="text-[#F3EAD8]">Commander: <strong>{d.commanderName}</strong></div>
            <div className="text-[11px] text-[#B5A692]">Forged by Commander <strong className="text-[#E2C285]">{d.ownerUsername}</strong></div>
            <div className="flex gap-2 pt-1">
              <button type="button" onClick={() => onCloneDeck(d, false)} className="arcane-btn flex-1 py-1.5 rounded-lg text-[11px] flex items-center justify-center gap-1 cursor-pointer">
                <Copy className="w-3 h-3" /> Clone to War Room
              </button>
              <button type="button" onClick={() => onCloneDeck(d, true)} className="bg-[#241B17] border border-[#7C643E] text-[#F3EAD8] flex-1 py-1.5 rounded-lg text-[11px] cursor-pointer">
                Clone to Sandbox
              </button>
            </div>
          </div>
        ))}
      </div>
    )}
  </div>
);
export const KeepFooter: React.FC<{
  siteConfig: SiteConfig;
  isAdmin: boolean;
  isPatron?: boolean;
  onSaveConfig: (cfg: SiteConfig) => void;
  onFlash: (msg: string) => void;
}> = ({ siteConfig, isAdmin, isPatron, onSaveConfig, onFlash }) => {
  const [modal, setModal] = useState<'guides' | 'faq' | 'contact' | 'privacy' | 'disclaimer' | 'admin' | null>(null);
  const [contactEmail, setContactEmail] = useState('');
  const [contactMsg, setContactMsg] = useState('');
  const [draftCfg, setDraftCfg] = useState<SiteConfig>(siteConfig);

  return (
    <>
      {!isPatron && siteConfig.adBannerTitle && (
        <div className="max-w-[1600px] mx-auto px-4 mt-8">
          <div className="bg-[#1B1512] border border-[#7C643E]/50 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span><strong className="text-[#F5C767]">Sponsor Spotlight:</strong> {siteConfig.adBannerTitle} — <span className="text-[#B5A692]">{siteConfig.adBannerBody}</span></span>
            {siteConfig.adBannerUrl && <a href={siteConfig.adBannerUrl} target="_blank" rel="noreferrer" className="text-[#F5C767] underline font-semibold">Visit Partner →</a>}
          </div>
        </div>
      )}

      <footer className="max-w-[1600px] mx-auto px-4 mt-8 pt-6 border-t border-[#7C643E]/30 text-xs text-[#B5A692] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-4 font-semibold text-[#F3EAD8]">
            <button type="button" onClick={() => setModal('guides')} className="hover:text-[#F5C767] flex items-center gap-1 cursor-pointer"><BookOpen className="w-3.5 h-3.5 text-[#B5945B]" /> Guides</button>
            <button type="button" onClick={() => setModal('faq')} className="hover:text-[#F5C767] flex items-center gap-1 cursor-pointer"><HelpCircle className="w-3.5 h-3.5 text-[#B5945B]" /> FAQ</button>
            <button type="button" onClick={() => setModal('contact')} className="hover:text-[#F5C767] flex items-center gap-1 cursor-pointer"><Mail className="w-3.5 h-3.5 text-[#B5945B]" /> Contact &amp; Support</button>
            <button type="button" onClick={() => setModal('privacy')} className="hover:text-[#F5C767] flex items-center gap-1 cursor-pointer"><Lock className="w-3.5 h-3.5 text-[#B5945B]" /> Privacy Policy</button>
            <button type="button" onClick={() => setModal('disclaimer')} className="hover:text-[#F5C767] flex items-center gap-1 cursor-pointer"><Shield className="w-3.5 h-3.5 text-[#B5945B]" /> IP &amp; Fan Policy</button>
            {isAdmin && <button type="button" onClick={() => { setDraftCfg(siteConfig); setModal('admin'); }} className="text-[#F5C767] underline cursor-pointer">Admin Console</button>}
          </div>
                   <span className="font-mono text-[11px] text-[#7C643E]">Commander&apos;s Spire • Beta v2.5.0-UK</span>
        </div>
        <p className="text-[11px] text-[#8C7B68] leading-relaxed">
          Commander&apos;s Spire is unofficial Fan Content permitted under the Wizards of the Coast Fan Content Policy. Not approved/endorsed by Wizards. Portions of the materials used are property of Wizards of the Coast. ©Wizards of the Coast LLC.
        </p>
      </footer>

      {modal && (
        <div className="fixed inset-0 bg-black/80 z-50 flex items-center justify-center p-4">
          <div className="leather-panel rounded-2xl max-w-2xl w-full p-6 space-y-4 max-h-[85vh] overflow-y-auto text-xs text-[#F3EAD8]">
            <div className="flex justify-between items-center border-b border-[#7C643E]/40 pb-2">
              <h3 className="font-codex text-base font-bold text-[#F5C767] uppercase">{modal}</h3>
              <button type="button" onClick={() => setModal(null)} className="px-3 py-1 rounded bg-[#14100E] text-[#B5A692] cursor-pointer">Close</button>
            </div>
            {modal === 'guides' && (
              <div className="space-y-2 leading-relaxed">
                <p><strong>1. Arcane War Room:</strong> Create a deck or click Import CSV to upload Archidekt/Moxfield lists. Right-click any card to change set printings, toggle foil, or stage swaps.</p>
                <p><strong>2. Proving Grounds:</strong> Build experimental decks risk-free; owned spares are automatically deducted from your build cost.</p>
                <p><strong>3. Quartermaster&apos;s Inventory &amp; Requisitions:</strong> Track physical spares in folders and export unowned upgrades to Cardmarket or TCGplayer.</p>
              </div>
            )}
            {modal === 'faq' && siteConfig.faqs.map((f, i) => <div key={i} className="bg-[#14100E] p-3 rounded-xl"><div className="font-bold text-[#F5C767]">{f.q}</div><p className="text-[#B5A692] mt-1">{f.a}</p></div>)}
                     {modal === 'contact' && (
              <form onSubmit={(e) => { e.preventDefault(); setModal(null); setContactEmail(''); setContactMsg(''); onFlash("Message dispatched to Commander's Spire Support!"); }} className="space-y-3">
                <input type="email" required value={contactEmail} onChange={(e) => setContactEmail(e.target.value)} placeholder="Your email address..." className="w-full bg-[#14100E] border border-[#4A3828] rounded-xl px-3 py-2 outline-none" />
                <textarea rows={4} required value={contactMsg} onChange={(e) => setContactMsg(e.target.value)} placeholder="Ask a question, report a bug, or request support..." className="w-full bg-[#14100E] border border-[#4A3828] rounded-xl p-3 outline-none" />
                <button type="submit" className="arcane-btn px-4 py-2 rounded-xl font-bold cursor-pointer">Send Message</button>
              </form>
            )}
                 {modal === 'privacy' && (
              <div className="space-y-2.5 text-[#C8B9A6] leading-relaxed">
                <p><strong>UK GDPR &amp; Data Transparency:</strong> Commander&apos;s Spire uses a hybrid local-first and cloud-synced architecture. Your profile, decks, and inventory are cached locally in your browser&apos;s IndexedDB for offline speed and securely synced to our cloud database (hosted on Supabase in the EU/UK) when you sign in so you can access your account across devices.</p>
                <p><strong>Passwords &amp; Security:</strong> Passwords are encrypted and handled securely via Supabase Authentication—we never store plain-text passwords or sell personal data to third parties.</p>
                <p><strong>Service Processors &amp; Public Decks:</strong> We use Supabase (authentication &amp; cloud storage), Vercel (hosting), and Scryfall (public card metadata). Decks marked Public appear in The Arcane Guild Exchange; toggle any deck to Private in Deck Actions to hide it.</p>
                <p><strong>Your Rights &amp; Deletion:</strong> Under UK GDPR, you may export your decks anytime or request full deletion of your account and cloud vault data via Manage Account or by contacting the site administrator.</p>
              </div>
            )}
            {modal === 'disclaimer' && <p className="text-[#C8B9A6] leading-relaxed">Magic: The Gathering, Commander, and all card imagery/symbols are trademarks and copyright of Wizards of the Coast LLC. Card pricing is estimated via Scryfall market feeds (Cardmarket EUR × 0.85 for GBP, TCGplayer USD).</p>}
            {modal === 'admin' && (
              <div className="space-y-3">
                <input type="text" value={draftCfg.cardmarketAffiliateTag} onChange={(e) => setDraftCfg({ ...draftCfg, cardmarketAffiliateTag: e.target.value })} placeholder="Cardmarket Affiliate Tag..." className="w-full bg-[#14100E] border border-[#4A3828] rounded-lg px-3 py-1.5" />
                <input type="text" value={draftCfg.tcgplayerAffiliateTag} onChange={(e) => setDraftCfg({ ...draftCfg, tcgplayerAffiliateTag: e.target.value })} placeholder="TCGplayer Affiliate URL Prefix..." className="w-full bg-[#14100E] border border-[#4A3828] rounded-lg px-3 py-1.5" />
                <input type="text" value={draftCfg.adBannerTitle} onChange={(e) => setDraftCfg({ ...draftCfg, adBannerTitle: e.target.value })} placeholder="Sponsor Banner Title..." className="w-full bg-[#14100E] border border-[#4A3828] rounded-lg px-3 py-1.5" />
                <input type="text" value={draftCfg.adBannerBody} onChange={(e) => setDraftCfg({ ...draftCfg, adBannerBody: e.target.value })} placeholder="Sponsor Banner Description..." className="w-full bg-[#14100E] border border-[#4A3828] rounded-lg px-3 py-1.5" />
                <button type="button" onClick={() => { onSaveConfig(draftCfg); setModal(null); onFlash('Admin Keep settings updated!'); }} className="arcane-btn px-4 py-2 rounded-xl font-bold cursor-pointer flex items-center gap-1"><Sparkles className="w-3.5 h-3.5" /> Save Admin Settings</button>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
};
