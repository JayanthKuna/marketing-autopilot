"use client";
import { useEffect, useRef, useState } from "react";
import { useEscape } from "@/lib/useEscape";

const SHAPES = [["Original", 0], ["Square", 1], ["Portrait 4:5", 4 / 5], ["Wide 16:9", 16 / 9]] as const;
const MAX_SIDE = 1600; // keeps uploads small

interface Props { source: string; saving: boolean; error: string; onClose: () => void; onSave: (dataUrl: string, caption: string) => void }

/** Crop, rotate, adjust and caption in the browser; the result is saved as a JPEG. */
export function ImageEditor({ source, saving, error, onClose, onSave }: Props) {
  useEscape(onClose);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [loadError, setLoadError] = useState("");
  const [shape, setShape] = useState(0);
  const [turns, setTurns] = useState(0);
  const [offset, setOffset] = useState(50);
  const [brightness, setBrightness] = useState(100);
  const [contrast, setContrast] = useState(100);
  const [caption, setCaption] = useState("");
  const [consent, setConsent] = useState(false);

  useEffect(() => {
    const i = new Image();
    i.crossOrigin = "anonymous"; // stored pictures come from another domain
    i.onload = () => setImg(i);
    i.onerror = () => setLoadError("Could not open this picture");
    i.src = source;
  }, [source]);

  useEffect(() => {
    const c = canvas.current;
    if (!c || !img) return;
    const sideways = turns % 2 === 1;
    const w = sideways ? img.height : img.width, h = sideways ? img.width : img.height;
    const ratio = shape || w / h;
    const cw = Math.min(w, h * ratio), ch = cw / ratio;
    const scale = Math.min(1, MAX_SIDE / Math.max(cw, ch));
    c.width = Math.round(cw * scale); c.height = Math.round(ch * scale);
    const g = c.getContext("2d")!;
    g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
    g.save();
    g.filter = `brightness(${brightness}%) contrast(${contrast}%)`;
    g.scale(scale, scale);
    g.translate(-(w - cw) * (offset / 100), -(h - ch) * (offset / 100));
    g.translate(w / 2, h / 2);
    g.rotate((turns * Math.PI) / 2);
    g.drawImage(img, -img.width / 2, -img.height / 2);
    g.restore();
    if (caption.trim()) {
      const size = Math.round(c.width / 18);
      g.font = `bold ${size}px sans-serif`; g.textAlign = "center"; g.textBaseline = "middle";
      g.fillStyle = "rgba(0,0,0,.55)"; g.fillRect(0, c.height - size * 2.2, c.width, size * 2.2);
      g.fillStyle = "#fff"; g.fillText(caption, c.width / 2, c.height - size * 1.1, c.width - size);
    }
  }, [img, shape, turns, offset, brightness, contrast, caption]);

  const slider = (label: string, value: number, set: (n: number) => void, min: number, max: number) => (
    <label className="flex items-center gap-2 text-xs"><span className="w-24">{label}</span>
      <input type="range" min={min} max={max} value={value} onChange={(e) => set(+e.target.value)} className="flex-1" /></label>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div role="dialog" aria-label="Edit picture" className="max-h-[92vh] w-full max-w-lg space-y-3 overflow-y-auto rounded-xl bg-white p-4 text-sm">
        <div className="flex items-center justify-between"><h3 className="font-semibold">Edit picture</h3><button aria-label="Close" onClick={onClose}>✕</button></div>
        <canvas ref={canvas} className="mx-auto max-h-[45vh] max-w-full rounded border" />
        <div className="flex flex-wrap gap-2">
          {SHAPES.map(([label, r]) => <button key={label} className={shape === r ? "chip !border-amber-700 !bg-amber-100" : "chip"} onClick={() => setShape(r)}>{label}</button>)}
          <button className="chip" onClick={() => setTurns((turns + 1) % 4)}>Rotate</button>
        </div>
        {shape !== 0 && slider("Crop position", offset, setOffset, 0, 100)}
        {slider("Brightness", brightness, setBrightness, 60, 140)}
        {slider("Contrast", contrast, setContrast, 60, 140)}
        <input value={caption} onChange={(e) => setCaption(e.target.value)} maxLength={60} placeholder="Text on the picture (optional)" className="w-full rounded border px-2 py-1.5" />
        <label className="flex items-start gap-2 text-xs"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
          I may use this picture, and it shows no customer without their written permission.</label>
        {(error || loadError) && <p className="text-xs text-red-700">{error || loadError}</p>}
        <div className="flex justify-end gap-2">
          <button className="btn-secondary" onClick={onClose}>Cancel</button>
          <button className="btn-primary" disabled={!img || !consent || saving} onClick={() => onSave(canvas.current!.toDataURL("image/jpeg", 0.85), caption)}>{saving ? "Saving…" : "Use this picture"}</button>
        </div>
      </div>
    </div>
  );
}
