/**
 * One way to pick and delete things everywhere:
 *   - confirmDialog(): an in-app "are you sure?" (not the browser's pop-up) that resolves true/false.
 *     <ConfirmHost/> is mounted once in App. Enter confirms, Esc or a tap outside cancels.
 *   - useSelection(): a "Select" mode with a set of picked keys; Esc leaves it.
 *   - useLongPress(): hold a row on a phone to start selecting (the click that follows is swallowed).
 *   - <SelectBar/>: the bar at the bottom: how many, All/None, Delete.
 */
import { useCallback, useEffect, useRef, useState, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, Check, ListChecks, Trash2, X } from "lucide-react";

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/* ---------- confirmDialog ---------- */
type AskOpts = { title: string; body?: ReactNode; confirm?: string; danger?: boolean };
type Ask = AskOpts & { resolve: (ok: boolean) => void };
let show: ((a: Ask) => void) | null = null;

export function confirmDialog(o: AskOpts | string): Promise<boolean> {
  const opts: AskOpts = typeof o === "string" ? { title: o } : o;
  if (!show) return Promise.resolve(window.confirm(opts.title));
  return new Promise((resolve) => show!({ danger: true, confirm: "Delete", ...opts, resolve }));
}

export function ConfirmHost() {
  const [ask, setAsk] = useState<Ask | null>(null);
  const cur = useRef<Ask | null>(null);
  const ok = useRef<HTMLButtonElement>(null);
  const done = useCallback((yes: boolean) => { cur.current?.resolve(yes); cur.current = null; setAsk(null); }, []);
  useEffect(() => {
    show = (a) => { cur.current?.resolve(false); cur.current = a; setAsk(a); };
    return () => { show = null; };
  }, []);
  useEffect(() => {
    if (!ask) return;
    ok.current?.focus();
    // capture, so Esc closes only this dialog and not the sheet underneath it
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); e.preventDefault(); done(false); } };
    window.addEventListener("keydown", k, true);
    return () => window.removeEventListener("keydown", k, true);
  }, [ask, done]);
  if (!ask) return null;
  return createPortal(
    <div role="presentation" onMouseDown={(e) => e.target === e.currentTarget && done(false)}
      className="fixed inset-0 z-[90] flex items-end justify-center bg-black/60 p-4 backdrop-blur-[2px] sm:items-center"
      style={{ paddingBottom: "calc(1rem + env(safe-area-inset-bottom))" }}>
      <div role="alertdialog" aria-modal="true" aria-labelledby="ryuk-ask-title" className="ink-in w-full max-w-sm rounded-2xl border border-hairline bg-surface p-5 shadow-[0_30px_80px_-20px_rgba(0,0,0,.8)]">
        <div className="flex items-start gap-3">
          {ask.danger && <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-apple/15 text-apple"><AlertTriangle size={16} /></span>}
          <div className="min-w-0 pt-1">
            <h2 id="ryuk-ask-title" className="text-[15px] font-medium leading-snug text-ink">{ask.title}</h2>
            {ask.body && <div className="mt-1.5 text-[13px] leading-relaxed text-slate">{ask.body}</div>}
          </div>
        </div>
        <div className="mt-5 grid grid-cols-2 gap-2">
          <button className="btn min-h-[44px] justify-center" onClick={() => done(false)}>Cancel</button>
          <button ref={ok} onClick={() => done(true)}
            className={`btn min-h-[44px] justify-center ${ask.danger ? "!border-apple/70 !bg-apple !text-white hover:!bg-apple/90" : "!border-apple/60"}`}>
            {ask.danger && <Trash2 size={14} />}{ask.confirm}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/* ---------- selection ---------- */
export function useSelection<K = number>() {
  const [on, setOn] = useState(false);
  const [ids, setIds] = useState<Set<K>>(new Set());
  const toggle = useCallback((id: K) => setIds((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; }), []);
  const start = useCallback((id?: K) => { setOn(true); setIds(id === undefined ? new Set() : new Set([id])); }, []);
  const stop = useCallback(() => { setOn(false); setIds(new Set()); }, []);
  /** select every key shown; if they're all selected already, select none */
  const all = useCallback((keys: K[]) => setIds((s) => (keys.length && keys.every((k) => s.has(k)) ? new Set() : new Set(keys))), []);
  useEffect(() => {
    if (!on) return;
    const k = (e: KeyboardEvent) => { if (e.key === "Escape" && !document.querySelector('[role="alertdialog"]')) stop(); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [on, stop]);
  /** the selected keys among those shown now (a filter may hide some that were picked) */
  const picked = useCallback((shown: K[]) => shown.filter((k) => ids.has(k)), [ids]);
  return { on, ids, has: (k: K) => ids.has(k), toggle, start, stop, all, picked };
}

/** Hold ~0.45 s (touch or mouse) to run `onLong`; the click that ends the hold is swallowed. */
export function useLongPress() {
  const timer = useRef<number>();
  const fired = useRef(false);
  const from = useRef<{ x: number; y: number } | null>(null);
  return useCallback((onLong: () => void) => ({
    onPointerDown: (e: PointerEvent) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      fired.current = false; from.current = { x: e.clientX, y: e.clientY };
      clearTimeout(timer.current);
      timer.current = window.setTimeout(() => { fired.current = true; navigator.vibrate?.(10); onLong(); }, 450);
    },
    onPointerMove: (e: PointerEvent) => { if (from.current && Math.hypot(e.clientX - from.current.x, e.clientY - from.current.y) > 8) clearTimeout(timer.current); },
    onPointerUp: () => clearTimeout(timer.current),
    onPointerLeave: () => clearTimeout(timer.current),
    onPointerCancel: () => clearTimeout(timer.current),
    onContextMenu: (e: MouseEvent) => { if (fired.current) e.preventDefault(); },
    onClickCapture: (e: MouseEvent) => { if (fired.current) { fired.current = false; e.preventDefault(); e.stopPropagation(); } },
  }), []);
}

/* ---------- small pieces ---------- */
export function Tick({ on, className = "" }: { on: boolean; className?: string }) {
  return (
    <span aria-hidden className={`flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-[5px] border transition-colors ${on ? "border-apple bg-apple text-white" : "border-slate-dim/70 bg-transparent"} ${className}`}>
      {on && <Check size={12} strokeWidth={3} />}
    </span>
  );
}

export function SelectButton({ on, onClick, className = "" }: { on: boolean; onClick: () => void; className?: string }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={on} className={`chip inline-flex items-center gap-1.5 !px-3 !py-1.5 ${on ? "!border-apple/60 !text-ink" : ""} ${className}`}>
      {on ? <X size={12} /> : <ListChecks size={12} />}{on ? "Done" : "Select"}
    </button>
  );
}

export function SelectBar({ count, total, onAll, onDelete, onCancel, busy, extra }: {
  count: number; total: number; onAll: () => void; onDelete: () => void; onCancel: () => void; busy?: boolean; extra?: ReactNode;
}) {
  const allOn = total > 0 && count === total;
  return createPortal(
    <div className="pointer-events-none fixed inset-x-0 z-[70] flex justify-center px-3" style={{ bottom: "calc(.9rem + env(safe-area-inset-bottom))" }}>
      <div role="toolbar" aria-label="Selection" className="ink-in pointer-events-auto flex w-full max-w-md items-center gap-2 rounded-2xl border border-hairline bg-raised/95 p-2 shadow-[0_20px_60px_-15px_rgba(0,0,0,.9)] backdrop-blur">
        <button type="button" aria-label="Stop selecting" onClick={onCancel} className="flex h-10 w-10 items-center justify-center rounded-xl text-slate hover:bg-surface hover:text-ink"><X size={17} /></button>
        <span className="font-mono text-[12px] tabular-nums text-ink">{count}<span className="text-slate"> of {total}</span></span>
        <div className="ml-auto flex items-center gap-1.5">
          {extra}
          <button type="button" onClick={onAll} disabled={!total} className="btn min-h-[40px] !px-3 !py-1.5 text-[13px] disabled:opacity-40">{allOn ? "None" : "All"}</button>
          <button type="button" onClick={onDelete} disabled={!count || busy}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-apple px-3.5 py-1.5 text-[13px] font-medium text-white transition disabled:opacity-40">
            <Trash2 size={14} />{busy ? "Deleting…" : "Delete"}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
