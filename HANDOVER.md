# Commander's Keep — Project Handover (`HANDOVER.md`)

## 1. Live Deployment & Stack
- **Live URL:** `https://vercel.app` (auto-deploys on `git push` to `main`)
- **Frontend:** React + TypeScript + Vite + Tailwind CSS + Lucide Icons
- **Local DB:** Dexie (`src/db/ledgerDb.ts`) with `ScryfallCacheEntry` (`manaCost`, `cmc`, `typeLine`, `colorIdentity`, `producedMana`, `imageNormal`, `imageSmall`, `oracleText`)
- **Backend / Auth:** Supabase
- **Git in VS Code PowerShell:** Always prepend `$env:Path += ";C:\Program Files\Git\cmd"` before `git add .`, `git commit -m "..."`, `git push`.

## 2. What Was Completed Recently
1. **Multiverse Dispatch (Live News & Video Feed):** Fixed CORS/proxy issues by calling `https://scryfall.com` and `https://scryfall.com` directly; live sets, card previews, and YouTube feed are working in production. *(Cleanup note: unused `api/scryfall-proxy.ts` can be deleted).*
2. **New Visual Tabletop Simulator (`src/components/TabletopBattlements.tsx`):** Replaced the old text-based `BattlementsArenaView` import in `src/App.tsx`.
3. **Rules & Keyword Engine (`src/sim/mtgRulesEngine.ts`):**
   - Strict timing & mana validation (`canPlayCard`: lands Main Phase only 1/turn on empty stack; sorcery-speed vs. instant/flash; open mana check).
   - 14 core MTG keywords (`Haste`, `Flying`, `Reach`, `Vigilance`, `Lifelink`, `Deathtouch`, `Trample`, `First Strike`, `Double Strike`, `Menace`, `Defender`, `Hexproof`, `Indestructible`, `Flash`) + Summoning Sickness enforcement (`canCreatureAttack`, `canCreatureTapAbility`).
   - Combat resolution (`canBlockAttacker`, `resolveCombatMath`), Anthem buffs (`getAnthemBonus`), ETB trigger/token detection (`detectEtbEffects`), Fair multiplayer threat targeting (`pickFairestAttackTarget`), Opening hand evaluator (`evaluateOpeningHand`), and Keyword reminder definitions (`KEYWORD_DEFINITIONS`).
4. **Official Commander Precons (`src/sim/preconDecks.ts`):** Live Scryfall fetcher (`fetchPreconCards`) for 6 official Commander precons (`Veloci-Ramp-Tor`, `Explorers of the Deep`, `Eldrazi Unbound`, `Squirreled Away`, `Necron Dynasties`, `Blood Rites`) with error fallback.
5. **Commander Intro Splash & Opening Hand Mulligan Overlay (`src/components/OpeningHandOverlay.tsx`):**
   - 2.1s Commander intro splash across each seat's quadrant.
   - Randomized turn order (`"[Seat] GOES FIRST"`), arced opening hand, hand quality analyzer, Commander free first mulligan + London mulligan tucking, hover zoom with side keyword callout boxes, and `KEEP HAND`.
6. **Keep Brass, Leather & Carved Oak War-Table (`src/components/TabletopBattlements.tsx`):**
   - Left `STACK` column, 3-player or 4-player pod grid, active-turn glowing brass border, stacked identical lands (individually clickable to tap/untap), fanned hand at bottom, right `Chronicle Log` + 4-slot `Keep Vault` (`LIB`, `GY`, `CMD`, `EXL`) + dynamic gold `PASS` button + opt-in `>>` Auto-Pass toggle (OFF by default) + `ACTIONS (N)` and `MORE` menus.

## 3. Immediate Next Tasks & Known Polish Items
1. **Verify Latest `TabletopBattlements.tsx` Fixes & Push Live:**
   - Ensure the recent fixes in `TabletopBattlements.tsx` are saved and pushed (`git push`):
     - Land-only auto-tapping (never tapping artifacts/mana rocks automatically).
     - Auto-resolving AI stack spells onto AI playmats (`if (stack.length > 0) { resolveTopOfStack(); return; }`).
     - Opponent zone badges (`🃏 Hand`, `📚 Lib`, `🪦 GY`, `HP`).
2. **Interactive Blocker Assignment & Combat Trades:** Let the human player click their untapped legal blockers (`Flying`/`Reach`/`Menace` enforced) when attacked by AI before `resolveCombatMath` runs.
3. **21 Commander Damage Tracking:** Track per-commander combat damage dealt to each seat and display a badge on player HUDs.
4. **Opt-In Community Decks (Supabase):** Add a share toggle in `DeckActionsMenu.tsx` so public user decks can be selected alongside official precons in the lobby.

## 4. Coding Workflow Preferences
- Keep all code copy boxes strictly **under 25–30 lines** so nothing spills or truncates in the chat UI.
- Provide exact **Find this → Replace with this** edits rather than asking for full multi-part file dumps.
