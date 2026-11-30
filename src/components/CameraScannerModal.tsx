import React, { useState, useRef, useEffect } from 'react';
import { Camera, X, Check, Upload, RefreshCw, Loader2, Search, Zap, Flashlight, Undo2 } from 'lucide-react';
import { createWorker } from 'tesseract.js';
import type { CurrencyCode, DeckRecord, ScryfallCacheEntry } from '../db/ledgerDb';
import { db } from '../db/ledgerDb';
import { fetchCardPrintings, formatMoney, hydrateCardsFromScryfall, type CardPrintingOption } from '../services/scryfallService';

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
  const [rearIdx, setRearIdx] = useState(0);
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
    const timer = setInterval(() => {
      const v = videoRef.current;
      if (!v || !v.videoWidth) return;
      const c = document.createElement('canvas'); c.width = 120; c.height = 168;
      const ctx = c.getContext('2d'); if (!ctx) return;
      ctx.drawImage(v, 0, 0, 120, 168);
      const d = ctx.getImageData(10, 8, 95, 24).data;
      let diff = 0;
      for (let i = 4; i < d.length; i += 4) diff += Math.abs(d[i] - d[i - 4]);
      setFocusScore(Math.round(diff / (d.length / 4)));
    }, 400);
    return () => clearInterval(timer);
  }, [cameraActive]);

  useEffect(() => {
    if (!isOpen) { stopCamera(); setSnapshotUrl(''); setMatchedCard(null); setScanningStatus(''); setCameraError(''); setSessionLog([]); }
  }, [isOpen]);

   const triggerAutoFocus = async () => {
    const track = streamRef.current?.getVideoTracks().at(0);
    if (!track || !('applyConstraints' in track)) return;
    try {
      const caps = (track.getCapabilities?.() || {}) as { focusMode?: string[]; zoom?: { min: number; max: number } };
      const adv: Record<string, unknown>[] = [];
      if (caps.focusMode?.includes('single-shot')) adv.push({ focusMode: 'single-shot' });
      if (caps.focusMode?.includes('continuous')) adv.push({ focusMode: 'continuous' });
      if (caps.zoom && caps.zoom.max >= 1.8) adv.push({ zoom: Math.min(2, caps.zoom.max) });
      if (adv.length) await track.applyConstraints({ advanced: adv as MediaTrackConstraintSet[] });
    } catch {}
  };

  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks().at(0);
    if (!track || !('applyConstraints' in track)) return;
    try {
      const next = !torchOn;
      await track.applyConstraints({ advanced: [{ torch: next } as MediaTrackConstraintSet] });
      setTorchOn(next);
    } catch { setCameraError('Torch not supported on this camera lens.'); }
  };

  const resolveAndMaybeAutoLog = async (titleQuery: string, setHint?: string, numHint?: string) => {
    const clean = titleQuery.trim();
    if (!clean && !(setHint && numHint)) return false;
    setScanningStatus(`Matching "${clean || `${setHint} #${numHint}`}"...`);
    let sfRes = setHint && numHint
      ? await fetch(`https://api.${'scryfall'}.com/cards/${setHint.toLowerCase()}/${numHint}`).then((r) => r.json()).catch(() => null)
      : null;
    if (!sfRes || sfRes.object === 'error') {
      sfRes = await fetch(`https://api.${'scryfall'}.com/cards/named?fuzzy=${encodeURIComponent(clean)}`).then((r) => r.json()).catch(() => null);
    }
    if (!sfRes || sfRes.object === 'error' || !sfRes.name) return false;
    await hydrateCardsFromScryfall([sfRes.name]);
    const cached = await db.scryfallCache.get((sfRes.name.split('//').at(0) || sfRes.name).trim().toLowerCase());
    if (!cached) return false;
    const opts = await fetchCardPrintings(cached.displayName);
    const exactPrint = opts.find((p) => p.setCode.toLowerCase() === (sfRes.set || '').toLowerCase() && p.collectorNumber === String(sfRes.collector_number || '')) || opts.at(0) || null;
    if (slingerMode) {
      await onSaveScannedCard(cached, exactPrint, foil, 1, targetDeck || null);
      setSessionLog((log) => [{ name: cached.displayName, set: (exactPrint?.setCode || cached.setCode).toUpperCase(), foil }, ...log]);
      setScanningStatus(`Logged ${cached.displayName} (${(exactPrint?.setCode || cached.setCode).toUpperCase()}) — ready for next card!`);
    } else {
      setMatchedCard(cached); setPrintings(opts); setSelectedPrinting(exactPrint); setScanningStatus('');
    }
    return true;
  };
  const recognizeFromImage = async (imgSrc: string) => {
    setScanningStatus('Reading card text & set code...'); setCameraError(''); if (!slingerMode) setMatchedCard(null);
    try {
      const img = new Image();
      await new Promise<void>((res, rej) => { img.onload = () => res(); img.onerror = () => rej(); img.src = imgSrc; });
      const scale = Math.min(1.5, 1100 / Math.max(1, img.width));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
      const ctx = c.getContext('2d');
      if (ctx) { ctx.filter = 'grayscale(1) contrast(1.65)'; ctx.drawImage(img, 0, 0, c.width, c.height); }
      const w = await createWorker('eng');
      const { data } = await w.recognize(c);
      await w.terminate();
      const lines = data.text.split('\n').map((l) => l.replace(/[^a-zA-Z0-9,'\-/ ]/g, '').trim()).filter((l) => l.length >= 3);
      const bottomBlock = lines.slice(-4).join(' ').toUpperCase();
      const setMatch = bottomBlock.match(/\b([A-Z0-9]{3,4})\b[\s\S]{0,14}?\b0*(\d{1,4})\b/);
      for (const cand of lines.slice(0, 4)) {
        const cleanTitle = cand.replace(/\s+[0-9WUBRGX]{1,4}$/, '').trim();
        if (cleanTitle.length < 3) continue;
        setManualQuery(cleanTitle);
        if (await resolveAndMaybeAutoLog(cleanTitle, setMatch?.at(1), setMatch?.at(2))) return;
      }
      setScanningStatus(''); setCameraError(`Detected "${lines.at(0) || 'unclear text'}" — edit below & tap Find Card.`);
    } catch { setScanningStatus(''); setCameraError('Scan failed — enter title manually below.'); }
  };

  const startCamera = async (overrideIdx?: number) => {
    setCameraError(''); setMatchedCard(null); stopCamera();
    try {
      let temp = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
      const all = await navigator.mediaDevices.enumerateDevices();
      const inputs = all.filter((d) => d.kind === 'videoinput' && !/front|selfie|user/i.test(d.label));
      const pool = inputs.length ? inputs : all.filter((d) => d.kind === 'videoinput');
      setRearDevices(pool);
      const chosenIdx = overrideIdx ?? rearIdx;
      setRearIdx(chosenIdx);
      const chosen = pool.at(chosenIdx);
      if (overrideIdx !== undefined && chosen?.deviceId) {
        temp.getTracks().forEach((t) => t.stop());
        temp = await navigator.mediaDevices.getUserMedia({ video: { deviceId: { exact: chosen.deviceId } }, audio: false });
      }
      streamRef.current = temp; setCameraActive(true); setTimeout(triggerAutoFocus, 300);
    } catch { setCameraError('Could not switch to that lens — tap Open Live Camera or Native Camera (HD) below.'); }
  };


  const stopCamera = () => { streamRef.current?.getTracks().forEach((t) => t.stop()); streamRef.current = null; setTorchOn(false); setCameraActive(false); };

  const captureFrame = async () => {
    const track = streamRef.current?.getVideoTracks().at(0);
    let sourceImg: HTMLImageElement | HTMLVideoElement | null = videoRef.current;
    let sw = videoRef.current?.videoWidth || 1280;
    let sh = videoRef.current?.videoHeight || 720;
    try {
      if (track && 'ImageCapture' in window) {
        const ic = new (window as unknown as { ImageCapture: new (t: MediaStreamTrack) => { takePhoto: () => Promise<Blob> } }).ImageCapture(track);
        const blob = await ic.takePhoto();
        const img = new Image();
        await new Promise<void>((res, rej) => { img.onload = () => res(); img.onerror = () => rej(); img.src = URL.createObjectURL(blob); });
        sourceImg = img; sw = img.naturalWidth; sh = img.naturalHeight;
      }
    } catch { /* fallback to video frame */ }
    if (!sourceImg) return;
    const targetW = Math.min(sw, Math.round(sh * (5 / 7))); const sx = Math.round((sw - targetW) / 2);
    const c = document.createElement('canvas'); c.width = targetW; c.height = sh;
    c.getContext('2d')?.drawImage(sourceImg, sx, 0, targetW, sh, 0, 0, targetW, sh);
    const url = c.toDataURL('image/jpeg', 0.95);
    if (!slingerMode) { setSnapshotUrl(url); stopCamera(); }
    recognizeFromImage(url);
  };

  if (!isOpen) return null;
  const activeImg = selectedPrinting?.imageNormal || matchedCard?.imageNormal || '';
  const unitPrice = selectedPrinting ? (foil ? selectedPrinting.foilPrices[currency.toLowerCase() as 'gbp' | 'eur' | 'usd'] : selectedPrinting.prices[currency.toLowerCase() as 'gbp' | 'eur' | 'usd']) : 0;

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
                           <div onClick={triggerAutoFocus} className={`relative mx-auto w-64 aspect-[5/7] rounded-2xl overflow-hidden border-2 bg-black cursor-pointer transition ${focusScore >= 18 ? 'border-emerald-400 shadow-[0_0_16px_rgba(52,211,153,0.45)]' : 'border-[#B5945B]'}`}>
                <video ref={videoRef} autoPlay className="w-full h-full object-cover" playsInline muted />
                <div className={`absolute left-[7%] right-[22%] top-[4%] h-[11%] border-2 border-dashed rounded pointer-events-none flex items-center justify-center text-[9px] font-bold bg-black/40 ${focusScore >= 18 ? 'border-emerald-400 text-emerald-300' : 'border-[#F5C767] text-[#F5C767]'}`}>Title Bar</div>
                <div className={`absolute left-[5%] bottom-[4%] w-[46%] h-[10%] border-2 border-dashed rounded pointer-events-none flex items-center justify-center text-[8px] font-bold bg-black/40 ${focusScore >= 18 ? 'border-emerald-400 text-emerald-300' : 'border-[#8EE4B5] text-[#8EE4B5]'}`}>Set / #</div>
                <div className={`absolute bottom-14 inset-x-3 py-0.5 rounded text-[10px] font-bold pointer-events-none ${focusScore >= 18 ? 'bg-emerald-950/85 text-emerald-300' : 'bg-black/65 text-[#F5C767]'}`}>
                  {focusScore >= 18 ? '● Sharp & Aligned — Ready!' : '○ Align Card & Tap to Focus'}
                </div>
              </div>
                           <div className="flex flex-wrap justify-center gap-2">
                <button type="button" onClick={captureFrame} className="arcane-btn px-4 py-2 rounded-xl font-bold cursor-pointer">{slingerMode ? 'Snap & Auto-Log Next' : 'Capture & Identify'}</button>
                <button type="button" onClick={toggleTorch} className={`px-3 py-2 rounded-xl border inline-flex items-center gap-1 cursor-pointer ${torchOn ? 'bg-[#F5C767] text-black font-bold' : 'bg-[#241B17] border-[#7C643E] text-[#F3EAD8]'}`}><Flashlight className="w-3.5 h-3.5" /> Light</button>
                               {rearDevices.length > 1 && (
                  <button type="button" onClick={() => startCamera((rearIdx + 1) % rearDevices.length)} className="px-3 py-2 rounded-xl bg-[#241B17] border border-[#7C643E] text-[#F3EAD8] cursor-pointer">
                    Lens {(rearIdx % rearDevices.length) + 1}/{rearDevices.length}
                  </button>
                )}

              </div>
            </div>
                  ) : snapshotUrl ? (
            <div className="space-y-2">
              <img src={snapshotUrl} alt="Captured" className="max-h-32 mx-auto rounded-lg border border-[#B5945B]" />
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
            <div className="text-[10px] font-codex uppercase text-[#F5C767] flex items-center justify-between">
              <span>Card-Slinger Log ({sessionLog.length})</span>
              <Undo2 className="w-3 h-3" />
            </div>
            {sessionLog.map((s, i) => (
              <div key={i} className="text-[11px] text-[#8EE4B5]">{s.name} ({s.set}) {s.foil ? '★ Foil' : ''}</div>
            ))}
          </div>
        )}

        <form onSubmit={(e) => { e.preventDefault(); resolveAndMaybeAutoLog(manualQuery); }} className="flex gap-2 pt-1 border-t border-[#3A2D22]">
          <input type="text" value={manualQuery} onChange={(e) => setManualQuery(e.target.value)} placeholder="Detected title or manual search..." className="flex-1 bg-[#14100E] border border-[#4A3828] rounded-xl px-3 py-2 text-[#F3EAD8] outline-none" />
          <button type="submit" className="px-3.5 py-2 rounded-xl bg-[#241B17] border border-[#B5945B] text-[#F5C767] font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"><Search className="w-3.5 h-3.5" /> Find Card</button>
        </form>
      </div>
    </div>
  );
};
