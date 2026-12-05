# Commander's Ledger — Project Handover (`HANDOVER.md`)

**Last Updated:** December 5, 2026  
**Repository / Workspace:** `C:\Users\Thomas\commanders-ledger`  
**Stack:** React + TypeScript + Vite + Tailwind CSS + Lucide Icons + Dexie/IndexedDB (`ledgerDb`)

---

## 1. Current Project Status & Recent Milestones

### ✅ Completed in Latest Session
- **Full Implementation of `src/components/TabletopBattlements.tsx` (`BattlementsArenaView`):**
  - Replaced placeholder/partial simulator code with a full **3-Player & 4-Player Commander Tabletop Simulator** (`Training (AI)` and `War-Table (PVP)` modes).
  - Integrated custom deck loading from `allInventory` + `cacheMap` (`ScryfallCacheEntry`), with automatic fallback to official precon decks (`OFFICIAL_PRECONS`) if a selected deck is empty.
  - Wired up **`OpeningHandOverlay.tsx`** with London Mulligan support (`takeLondonMulligan`, `bottomCardFromHand`, `mulliganBottomsLeft`) and dice-roll turn order determination.
  - Connected **`src/sim/mtgRulesEngine.ts`** for full rules enforcement:
    - Turn phase progression (`Untap` → `Upkeep` → `Draw` → `Main 1` → `Combat` → `Main 2` → `End`) and priority passing.
    - LIFO Spell Stack resolution (`resolveTopOfStack`), instant-speed responses during AI priority windows, and ETB effect detection (`draw`, `gainLife`, `tokenName` / `tokenPT`).
    - Colored mana pip validation (`canPayManaCost`), automatic land tapping, Commander tax tracking (`+2` per cast), and summoning sickness (`ZZZ`) enforcement.
    - Combat phase attacker/blocker assignment, keyword math (`haste`, `vigilance`, etc.), anthem bonuses, combat animations (`lunge` / `recoil`), floating damage popups, and Commander damage tracking (`X/21`).
    - Automated AI opponent turn loop (`useEffect`) and player `Auto-Pass when tapped out` toggle.
  - Built full tabletop UI (`keep-oak-table`, `leather-panel`, `brass-riveted-frame`, `cobalt-velvet-well`, `foil-auto-sweep` CSS classes):
    - Stacked identical lands, +1/+1 counter controls, Graveyard/Exile zone viewers, Scry 2 modal, Action & Table menus (Draw, Create 1/1 Token, Scry 2, Mill 1, Untap All, Shuffle, Leave Table), and live Chronicle log.
  - **Build Status:** Zero TypeScript compilation errors (`npm run build` / IDE typecheck clean).

---

## 2. Key Architecture & File Map

- `src/db/ledgerDb.ts` — Dexie/IndexedDB types and storage (`DeckRecord`, `InventoryCard`, `ScryfallCacheEntry`).
- `src/sim/preconDecks.ts` — `OFFICIAL_PRECONS` list and `fetchPreconCards()` Scryfall fetcher for AI/fallback decks.
- `src/sim/mtgRulesEngine.ts` — Core MTG rules engine (`TurnPhase`, `TableCard`, `StackItem`, `canPlayCard`, `canPayManaCost`, `getCardManaOutput`, `entersTapped`, `getAnthemBonus`, `detectEtbEffects`, `pickFairestAttackTarget`, `canCreatureAttack`, `canCreatureTapAbility`, `canBlockAttacker`, `getKeywords`, `resolveCombatMath`, `hasAnyLegalPlay`).
- `src/components/OpeningHandOverlay.tsx` — Pre-game pod overview, opening 7-card hand preview, and London Mulligan UI.
- `src/components/TabletopBattlements.tsx` — Main Commander tabletop arena (`BattlementsArenaView`).

---

## 3. Environment & Workflow Notes

- **Code Delivery Preference:** When providing large file updates or multi-part code edits, split them into **manageable chunks (~35 lines per block)** so they can be pasted cleanly without truncation or syntax corruption.
- **Note on Array Literals in Markdown:** Avoid bare `[1, 1]` or `[0, 0]` tokens in prose/code blocks if the chat renderer parses bracketed numbers as citation links; type-cast or space them clearly when needed (e.g., `[1, 1] as [number, number]`).
- **Local Dev Server (`vite:command-lock`):** If `npm run dev` throws `vite:command-lock`, another Vite/Node process is already running on port `5173`. Clear it in PowerShell with:
  ```powershell
  npx kill-port 5173
  npm run dev
  ```
- **Git on Windows PowerShell:** `git` is installed on the machine but not permanently in the default User `PATH`. To use Git in a fresh PowerShell session, run:
  ```powershell
  \(gitExe = Get-ChildItem "C:\Program Files", "C:\Program Files (x86)", "\)env:LOCALAPPDATA" -Filter "git.exe" -Recurse -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty DirectoryName
  env:Path += ";gitExe"
  ```

---

## 4. Recommended Next Steps for Next Session

1. **Live Playtesting & Edge-Case Polish in `TabletopBattlements.tsx`:**
   - Test multi-turn games in both 3-player and 4-player pods (`AI` and `PVP` modes).
   - Verify actual card `power`/`toughness` parsing from `cacheMap` for user deck creatures (currently defaults to `2/2` if `cacheMap` lacks explicit P/T fields—check `ScryfallCacheEntry` schema in `ledgerDb.ts`).
   - Expand `mtgRulesEngine.ts` / `TabletopBattlements.tsx` for additional Commander interactions (e.g., commander death/exile replacement prompt back to Command Zone, targeted removal/board wipes, or mana rock tapping).
2. **Multiplayer / Online Sync or Patron Features:**
   - Wire `isPatron` and `onOpenAccount` props in `BattlementsArenaView` (currently accepted in `BattlementsProps` and ready for Patron-gated cosmetics, playmats, or online room codes).
3. **Commit & Push Handover:**
   - Ensure `HANDOVER.md` and the latest `TabletopBattlements.tsx` changes are committed and pushed to `main`.
