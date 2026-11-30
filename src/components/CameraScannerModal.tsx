import React, { useState, useRef, useEffect } from 'react';
import { Camera, X, Check, Upload, RefreshCw, Loader2, Search, Zap, Flashlight } from 'lucide-react';
import { createWorker } from 'tesseract.js';
import type { CurrencyCode, DeckRecord, ScryfallCacheEntry } from '../db/ledgerDb';
import { db } from '../db/ledgerDb';
import { fetchCardPrintings, formatMoney, type CardPrintingOption } from '../services/scryfallService';

interface CameraScannerProps {
  isOpen: boolean;
  onClose: () => void;
  currency: CurrencyCode;
  decks: DeckRecord[];
  activeDeckName?: string;
  onSaveScannedCard: (entry: ScryfallCacheEntry, printing: CardPrintingOption | null, foil: boolean, qty: number, targetDeck: string | null) => Promise<void>;
}

export const CameraScannerModal: React.FC<CameraScannerProps> = ({
  isOpen, onClose, currency, decks, activeDeckName, onSaveScannedCard,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [rearDevices, setRearDevices] = useState<MediaDeviceInfo[]>([]);
  const [rearIdx, setRearIdx] = useState(1);
  const [slingerMode, setSlingerMode] = useState(false);
  const [scanningStatus, setScanningStatus] = useState('');
  const [cameraError, setCameraError] = useState('');
  const [snapshotUrl, setSnapshotUrl] = useState('');
  const [manualQuery, setManualQuery] = useState('');
  const [matchedCard, setMatchedCard] = useState<ScryfallCacheEntry | null>(null);
  const [printings, setPrintings] = useState<CardPrintingOption[]>([]);
  const [selectedPrinting, setSelectedPrinting] = useState<CardPrintingOption | null>(null);
  const [foil, setFoil] = useState(false);
  const [qty, setQty] = useState(1);
  const [targetDeck, setTargetDeck] = useState<string>(activeDeckName || '');
  const [sessionLog, setSessionLog] = useState<Array<{ name: string; set: string; foil: boolean }>>([]);
   const [focusScore, setFocusScore] = useState(0);
  useEffect(() => {
    if (!cameraActive || !videoRef.current || !streamRef.current) { setFocusScore(0); return; }
    videoRef.current.srcObject = streamRef.current;
    videoRef.current.play().catch(() => {});
    const t = setInterval(() => {
      const v = videoRef.current; if (!v || !v.videoWidth) return;
      const c = document.createElement('canvas'); c.width = 120; c.height = 168;
      const ctx = c.getContext('2d'); if (!ctx) return;
      ctx.drawImage(v, 0, 0, 120, 168);
      const d = ctx.getImageData(10, 8, 95, 24).data;
      let diff = 0; for (let i = 4; i < d.length; i += 4) diff += Math.abs(d[i] - d[i - 4]);
      setFocusScore(Math.round(diff / (d.length / 4)));
    }, 350);
    return () => clearInterval(t);
  }, [cameraActive]);

  useEffect(() => {
    if (!isOpen) { stopCamera(); setSnapshotUrl(''); setMatchedCard(null); setScanningStatus(''); setCameraError(''); setSessionLog([]); }
  }, [isOpen]);

  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks().at(0);
    if (!track || !('applyConstraints' in track)) return;
    try {
      const next = !torchOn;
      await track.applyConstraints({ advanced: [{ torch: next } as MediaTrackConstraintSet] });
      setTorchOn(next);
    } catch { setCameraError('Flashlight not exposed by this browser on this lens.'); }
  };

   const fetchScryfallJson = async (path: string) => {
    const apiHost = ['https:/', 'api.scryfall.com'].join('/');
    return (await fetch(`/scryfall-api${path}`).then((r) => (r.ok ? r.json() : null)).catch(() => null))
      || (await fetch(`${apiHost}${path}`).then((r) => (r.ok ? r.json() : null)).catch(() => null));
  };

  const resolveScryfallMatch = async (titleQuery: string, setHint?: string, numHint?: string) => {
    const clean = titleQuery.replace(/[^a-zA-Z0-9,'\-/ ]/g, '').trim();
    if (clean.length < 3 && !(setHint && numHint)) return false;
    setScanningStatus(`Matching "${clean}" on Scryfall...`);
    let sf = setHint && numHint && setHint.length === 3
      ? await fetchScryfallJson(`/cards/${setHint.toLowerCase()}/${numHint}`)
      : null;
    if (!sf || sf.object === 'error' || (clean.length >= 4 && !sf.name?.toLowerCase().includes(clean.slice(0, 5).toLowerCase()))) {
      sf = await fetchScryfallJson(`/cards/named?fuzzy=${encodeURIComponent(clean)}`);
    }
    if (!sf || sf.object === 'error' || !sf.name) return false;
    const face = sf.card_faces?.at(0);
    const eur = parseFloat(sf.prices?.eur || '0') || 0;
    const eurFoil = parseFloat(sf.prices?.eur_foil || '0') || eur;
    const entry: ScryfallCacheEntry = {
      name: (sf.name.split('//').at(0) || sf.name).trim().toLowerCase(),
      displayName: sf.name, manaCost: sf.mana_cost || face?.mana_cost || '', cmc: sf.cmc || 0,
      typeLine: sf.type_line || '', color: 'Colorless', colorIdentity: sf.color_identity || [], producedMana: sf.produced_mana || [],
      setCode: (sf.set || '').toUpperCase(), setName: sf.set_name || '', collectorNumber: String(sf.collector_number || ''),
      priceGbp: +(eur * 0.85).toFixed(2), priceFoilGbp: +(eurFoil * 0.85).toFixed(2),
      priceEur: eur, priceFoilEur: eurFoil, priceUsd: parseFloat(sf.prices?.usd || '0') || 0, priceFoilUsd: parseFloat(sf.prices?.usd_foil || '0') || 0,
      imageNormal: sf.image_uris?.normal || face?.image_uris?.normal || '', imageSmall: sf.image_uris?.small || face?.image_uris?.small || '',
      oracleText: sf.oracle_text || face?.oracle_text || '', isGameChanger: false, updatedAt: Date.now(),
    };
    await db.scryfallCache.put(entry);
    const opts = await fetchCardPrintings(entry.displayName).catch(() => []);
    const exactPrint = opts.find((p) => p.setCode.toLowerCase() === (sf.set || '').toLowerCase() && p.collectorNumber === String(sf.collector_number || '')) || opts.at(0) || null;
    if (slingerMode) {
      await onSaveScannedCard(entry, exactPrint, foil, 1, targetDeck || null);
      setSessionLog((log) => [{ name: entry.displayName, set: (exactPrint?.setCode || entry.setCode).toUpperCase(), foil }, ...log]);
      setScanningStatus(`Logged ${entry.displayName} (${(exactPrint?.setCode || entry.setCode).toUpperCase()}) — ready for next card!`);
    } else {
      setMatchedCard(entry); setPrintings(opts); setSelectedPrinting(exactPrint); setScanningStatus('');
    }
    return true;
  };
   const recognizeFromImage = async (imgSrc: string) => {
    setScanningStatus('Reading title bar & set code...'); setCameraError(''); if (!slingerMode) setMatchedCard(null);
    try {
      const img = new Image();
      await new Promise<void>((res, rej) => { img.onload = () => res(); img.onerror = () => rej(); img.src = imgSrc; });
           const baseW = Math.min(img.width, Math.round(img.height * (5 / 7)));
      const baseH = Math.min(img.height, Math.round(baseW * (7 / 5)));
      const baseX = Math.round((img.width - baseW) / 2);
      const baseY = Math.round((img.height - baseH) / 2);
      const cropRead = async (xPct: number, yPct: number, wPct: number, hPct: number, invert: boolean) => {
        const c = document.createElement('canvas');
        c.width = Math.max(520, Math.round(baseW * wPct * 3));
        c.height = Math.max(120, Math.round(baseH * hPct * 3));
        const ctx = c.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, baseX + baseW * xPct, baseY + baseH * yPct, baseW * wPct, baseH * hPct, 0, 0, c.width, c.height);
          const id = ctx.getImageData(0, 0, c.width, c.height);
          for (let i = 0; i < id.data.length; i += 4) {
            let g = 0.299 * id.data[i] + 0.587 * id.data[i + 1] + 0.114 * id.data[i + 2];
            if (invert) g = 255 - g;
            g = Math.max(0, Math.min(255, (g - 128) * 1.6 + 135));
            id.data[i] = id.data[i + 1] = id.data[i + 2] = g;
          }
          ctx.putImageData(id, 0, 0);
        }
            return c;
      };
      const worker = await createWorker('eng');
      const readBox = async (x: number, y: number, w: number, h: number, inv: boolean) =>
        (await worker.recognize(await cropRead(x, y, w, h, inv))).data.text;
          const titleNorm = await readBox(0.07, 0.035, 0.68, 0.085, false);
      const titleInv = await readBox(0.07, 0.035, 0.68, 0.085, true);
      const bottomInv = await readBox(0.04, 0.88, 0.24, 0.09, true);
      const bottomNorm = await readBox(0.04, 0.88, 0.24, 0.09, false);
      await worker.terminate();
      const typeWords = /^(sorcery|instant|creature|artifact|enchantment|land|planeswalker|legendary|tribal)\b/i;
      const scrub = (s: string) => s.replace(/[^a-zA-Z,'\-/ ]/g, ' ').split(/\s+/)
        .filter((w) => w.length >= 3 || /^(of|to|in|on|at|by|or|an|as|is|it|my|no|up|we|a|i)$/i.test(w)).join(' ')
        .replace(/s's\b/gi, "'s").trim();
      const cleanTitle = [titleNorm, titleInv].flatMap((raw) => raw.split('\n').map(scrub))
        .find((l) => l.length >= 3 && l.length <= 36 && !typeWords.test(l)) || '';
      setManualQuery(cleanTitle);
      const bUp = `${bottomInv}\n${bottomNorm}`.toUpperCase().replace(/[^A-Z0-9/\s]/g, ' ');
      const langAnchor = bUp.match(/\b([A-Z0-9]{3})\s+(?:EN|JP|DE|FR|ES|IT|PT|RU|KO|CS|CT)\b/);
      const numMatch = bUp.match(/\b0*(\d{1,4})\s*\/\s*\d{2,4}\b/) || bUp.match(/\b0*(\d{1,4})\b/);
      const setCode = langAnchor?.at(1) || bUp.match(/\b(?!EN\b|JP\b|DE\b|FR\b)([A-Z0-9]{3})\b/)?.at(1);
      const colNum = numMatch?.at(1);
      if ((cleanTitle || (setCode && colNum)) && await resolveScryfallMatch(cleanTitle, setCode, colNum)) return;
      setScanningStatus('');
      setCameraError(`Read title "${cleanTitle || '?'}" | code "${setCode || '?'} #${colNum || '?'}" — edit & tap Find Card.`);
    } catch { setScanningStatus(''); setCameraError('OCR failed — enter title manually below.'); }
  };

  const startCamera = async (overrideIdx?: number) => {
    setCameraError(''); setMatchedCard(null); stopCamera();
    try {
      let temp = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
      const all = await navigator.mediaDevices.enumerateDevices();
      const inputs = all.filter((d) => d.kind === 'videoinput' && !/front|selfie|user/i.test(d.label));
      const pool = inputs.length ? inputs : all.filter((d) => d.kind === 'videoinput');
      setRearDevices(pool);
      const chosenIdx = overrideIdx !== undefined ? overrideIdx : (pool.length > 1 ? 1 : 0);
      setRearIdx(chosenIdx);
      const chosen = pool.at(chosenIdx);
      if (chosen?.deviceId) {
        temp.getTracks().forEach((t) => t.stop());
        temp = await navigator.mediaDevices.getUserMedia({ video: { deviceId: { exact: chosen.deviceId }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
      }
      streamRef.current = temp; setCameraActive(true);
    } catch { setCameraError('Camera unavailable — use Native Camera (HD) below.'); }
  };

  const stopCamera = () => { streamRef.current?.getTracks().forEach((t) => t.stop()); streamRef.current = null; setTorchOn(false); setCameraActive(false); };

  const captureFrame = () => {
    if (!videoRef.current) return;
    const vw = videoRef.current.videoWidth || 1280; const vh = videoRef.current.videoHeight || 720;
    const targetW = Math.min(vw, Math.round(vh * (5 / 7))); const sx = Math.round((vw - targetW) / 2);
    const c = document.createElement('canvas'); c.width = targetW; c.height = vh;
    c.getContext('2d')?.drawImage(videoRef.current, sx, 0, targetW, vh, 0, 0, targetW, vh);
    const url = c.toDataURL('image/jpeg', 0.94);
    if (!slingerMode) { setSnapshotUrl(url); stopCamera(); }
    recognizeFromImage(url);
  };

  if (!isOpen) return null;
  const activeImg = selectedPrinting?.imageNormal || matchedCard?.imageNormal || '';
  const unitPrice = selectedPrinting ? (foil ? selectedPrinting.foilPrices[currency.toLowerCase() as 'gbp' | 'eur' | 'usd'] : selectedPrinting.prices[currency.toLowerCase() as 'gbp' | 'eur' | 'usd']) : (currency === 'GBP' ? (foil ? matchedCard?.priceFoilGbp : matchedCard?.priceGbp) : currency === 'EUR' ? (foil ? matchedCard?.priceFoilEur : matchedCard?.priceEur) : (foil ? matchedCard?.priceFoilUsd : matchedCard?.priceUsd)) || 0;

  return (
    <div className="fixed inset-0 bg-black/85 z-50 flex items-center justify-center p-4">
      <div className="leather-panel rounded-2xl max-w-xl w-full p-5 space-y-3 text-xs max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between border-b brass-divider pb-2">
          <h2 className="font-codex text-base font-bold text-[#F5C767] flex items-center gap-2"><Camera className="w-4 h-4" /> Spire Card Scanner</h2>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => setSlingerMode((s) => !s)} className={`px-2.5 py-1 rounded-lg font-bold inline-flex items-center gap-1 cursor-pointer ${slingerMode ? 'arcane-active' : 'bg-[#14100E] border border-[#4A3828] text-[#B5A692]'}`}><Zap className="w-3 h-3" /> {slingerMode ? 'Card-Slinger: ON' : 'Card-Slinger: OFF'}</button>
            <button type="button" onClick={onClose} className="text-[#B5A692] hover:text-white cursor-pointer"><X className="w-4 h-4" /></button>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <select value={targetDeck} onChange={(e) => setTargetDeck(e.target.value)} className="bg-[#120E0B] border border-[#4A3828] rounded-lg px-2.5 py-1.5 text-[#F3EAD8] outline-none">
            <option value="">Target: Archmage&apos;s Library</option>
            {decks.map((d) => <option key={d.name} value={d.name}>Deck: {d.name}</option>)}
          </select>
          <label className="flex items-center justify-center gap-1.5 bg-[#120E0B] border border-[#4A3828] rounded-lg px-2.5 py-1.5 cursor-pointer"><input type="checkbox" checked={foil} onChange={(e) => setFoil(e.target.checked)} /> Default Foil</label>
        </div>
        <div className="bg-[#120E0B] border border-[#4A3828] rounded-xl p-3 space-y-2.5 text-center">
          {cameraActive ? (
            <div className="space-y-2">
                           <div className={`relative mx-auto w-64 aspect-[5/7] rounded-2xl overflow-hidden border-2 bg-black transition ${focusScore >= 16 ? 'border-emerald-400 shadow-[0_0_16px_rgba(52,211,153,0.45)]' : 'border-[#B5945B]'}`}>
                <video ref={videoRef} autoPlay className="w-full h-full object-cover" playsInline muted />
                             <div className={`absolute left-[7%] w-[68%] top-[3.5%] h-[8.5%] border-2 border-dashed rounded pointer-events-none flex items-center justify-center text-[9px] font-bold bg-black/40 ${focusScore >= 16 ? 'border-emerald-400 text-emerald-300' : 'border-[#F5C767] text-[#F5C767]'}`}>Title Bar</div>
                <div className={`absolute left-[4%] bottom-[3%] w-[24%] h-[9%] border-2 border-dashed rounded pointer-events-none flex items-center justify-center text-[8px] font-bold bg-black/40 ${focusScore >= 16 ? 'border-emerald-400 text-emerald-300' : 'border-[#8EE4B5] text-[#8EE4B5]'}`}>Set/#</div>
                <div className={`absolute bottom-14 inset-x-3 py-0.5 rounded text-[10px] font-bold pointer-events-none ${focusScore >= 16 ? 'bg-emerald-950/85 text-emerald-300' : 'bg-black/65 text-[#F5C767]'}`}>
                  {focusScore >= 16 ? '● Card Aligned & Sharp — Snap Now!' : '○ Align Card Title & Bottom Set Box'}
                </div>
              </div>
                           <div className="flex flex-wrap justify-center gap-2">
                <button type="button" onClick={captureFrame} className="arcane-btn px-4 py-2 rounded-xl font-bold cursor-pointer">{slingerMode ? 'Snap & Auto-Log Next' : 'Capture & Identify'}</button>
                <button type="button" onClick={toggleTorch} className={`px-3 py-2 rounded-xl border inline-flex items-center gap-1 cursor-pointer ${torchOn ? 'bg-[#F5C767] text-black font-bold' : 'bg-[#241B17] border-[#7C643E] text-[#F3EAD8]'}`}><Flashlight className="w-3.5 h-3.5" /> Light</button>
                {rearDevices.length > 1 && (
                  <button type="button" onClick={() => startCamera((rearIdx + 1) % rearDevices.length)} className="px-3 py-2 rounded-xl bg-[#241B17] border border-[#7C643E] text-[#F3EAD8] inline-flex items-center gap-1 cursor-pointer">Lens {rearIdx + 1}/{rearDevices.length}</button>
                )}
              </div>
            </div>
                  ) : snapshotUrl ? (
            <div className="space-y-2">
              <div className="relative mx-auto w-44 aspect-[5/7] rounded-xl overflow-hidden border border-[#B5945B]">
                <img src={snapshotUrl} alt="Captured" className="w-full h-full object-cover" />
                <div className="absolute left-[7%] right-[22%] top-[4%] h-[11%] border border-dashed border-[#F5C767] pointer-events-none" />
                <div className="absolute left-[5%] bottom-[4%] w-[46%] h-[10%] border border-dashed border-[#8EE4B5] pointer-events-none" />
              </div>
              <div className="flex justify-center gap-2">
                <button type="button" onClick={() => { setSnapshotUrl(''); startCamera(); }} className="px-3 py-1.5 rounded-lg bg-[#241B17] border border-[#7C643E] text-[#F5C767] inline-flex items-center gap-1 cursor-pointer"><RefreshCw className="w-3 h-3" /> Live Camera</button>
                <label className="px-3 py-1.5 rounded-lg bg-[#241B17] border border-[#7C643E] text-[#F3EAD8] inline-flex items-center gap-1 cursor-pointer"><Upload className="w-3 h-3 text-[#F5C767]" /> Native Camera (HD)<input type="file" accept="image/*" capture="environment" onChange={(e) => { const f = e.target.files?.item(0); if (f) { const u = URL.createObjectURL(f); setSnapshotUrl(u); recognizeFromImage(u); } }} className="hidden" /></label>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap justify-center gap-2 py-2">
              <button type="button" onClick={() => startCamera()} className="arcane-btn px-4 py-2 rounded-xl font-bold inline-flex items-center gap-1.5 cursor-pointer"><Camera className="w-4 h-4" /> Open Live Camera</button>
              <label className="px-4 py-2 rounded-xl bg-[#241B17] border border-[#7C643E] text-[#F3EAD8] font-semibold inline-flex items-center gap-1.5 cursor-pointer"><Upload className="w-4 h-4 text-[#F5C767]" /> Native Camera (HD)<input type="file" accept="image/*" capture="environment" onChange={(e) => { const f = e.target.files?.item(0); if (f) { const u = URL.createObjectURL(f); setSnapshotUrl(u); recognizeFromImage(u); } }} className="hidden" /></label>
            </div>
          )}
          {scanningStatus && <div className="text-[#F5C767] font-semibold inline-flex items-center gap-1.5"><Loader2 className="w-3.5 h-3.5 animate-spin" /> {scanningStatus}</div>}
          {cameraError && <p className="text-rose-400 text-[11px]">{cameraError}</p>}
        </div>
        {matchedCard && !slingerMode && (
          <div className="bg-[#16110E] border border-[#B5945B]/60 rounded-xl p-3 flex gap-3 items-start">
            {activeImg && <img src={activeImg} alt={matchedCard.displayName} className="w-24 rounded-lg border border-[#4A3828] shrink-0" />}
            <div className="flex-1 space-y-2">
              <div className="font-codex font-bold text-sm text-[#F5C767]">{matchedCard.displayName}</div>
              <select value={selectedPrinting?.scryfallId || ''} onChange={(e) => setSelectedPrinting(printings.find((p) => p.scryfallId === e.target.value) || null)} className="w-full bg-[#120E0B] border border-[#4A3828] rounded-lg px-2 py-1.5 text-[#F3EAD8]">
                {printings.map((p) => <option key={p.scryfallId} value={p.scryfallId}>{p.setName} ({p.setCode.toUpperCase()}) #{p.collectorNumber}</option>)}
              </select>
              <div className="flex items-center gap-2">
                <input type="number" min={1} max={99} value={qty} onChange={(e) => setQty(Math.max(1, Number(e.target.value) || 1))} className="w-16 bg-[#120E0B] border border-[#4A3828] rounded-lg px-2 py-1 text-center" />
                <span className="font-mono font-bold text-[#8EE4B5]">{formatMoney(unitPrice * qty, currency)}</span>
              </div>
              <button type="button" onClick={async () => { await onSaveScannedCard(matchedCard, selectedPrinting, foil, qty, targetDeck || null); onClose(); }} className="w-full arcane-btn py-2 rounded-xl font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"><Check className="w-4 h-4" /> Confirm &amp; Register Card</button>
            </div>
          </div>
        )}
        {sessionLog.length > 0 && (
          <div className="bg-[#120E0B] border border-[#3A2D22] rounded-xl p-2.5 space-y-1 max-h-24 overflow-y-auto">
            <div className="text-[10px] font-codex uppercase text-[#F5C767]">Card-Slinger Log ({sessionLog.length})</div>
            {sessionLog.map((s, i) => <div key={i} className="text-[11px] text-[#8EE4B5]">{s.name} ({s.set}) {s.foil ? '★ Foil' : ''}</div>)}
          </div>
        )}
               <form onSubmit={async (e) => { e.preventDefault(); setCameraError(''); if (!(await resolveScryfallMatch(manualQuery))) { setScanningStatus(''); setCameraError(`No Scryfall match for "${manualQuery}".`); } }} className="flex gap-2 pt-1 border-t border-[#3A2D22]">
          <input type="text" value={manualQuery} onChange={(e) => setManualQuery(e.target.value)} placeholder="Detected title or manual search..." className="flex-1 bg-[#14100E] border border-[#4A3828] rounded-xl px-3 py-2 text-[#F3EAD8] outline-none" />
          <button type="submit" className="px-3.5 py-2 rounded-xl bg-[#241B17] border border-[#B5945B] text-[#F5C767] font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"><Search className="w-3.5 h-3.5" /> Find Card</button>
        </form>
      </div>
    </div>
  );
};
