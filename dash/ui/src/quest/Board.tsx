import { useEffect, useState } from "react";
import { Check, Plus, StickyNote, Trash2, X } from "lucide-react";
import type { Data, Pin } from "../data";
import { apiAddPin, apiDeletePin, apiOrderPins, type NewPin } from "../data";
import type { Goal, Store } from "../store";
import { DEMO } from "../look";
import { Sheet, celebrate } from "./parts";
import { confirmDialog } from "../components/select";

const istDay = () => new Date(Date.now() + 19800e3).toISOString().slice(0, 10);

export function Board({ store, data, flash, onChanged }: { store: Store; data: Data | null; flash: (m: string) => void; onChanged: () => void }) {
  const [notes, setNotes] = useState<Goal[] | null>(null);
  const [adding, setAdding] = useState(false);
  const [newText, setNewText] = useState("");
  const today = istDay();

  const loadNotes = () => store.goals().then(setNotes).catch(() => setNotes([]));
  useEffect(() => { loadNotes(); }, [store, data]);

  const open = (notes ?? []).filter((n) => !n.done);
  const kept = (notes ?? []).filter((n) => n.done);

  const toggle = async (g: Goal) => {
    const done = !g.done;
    setNotes((ns) => ns && ns.map((n) => (n.id === g.id ? { ...n, done: done ? 1 : 0, done_at: done ? new Date().toISOString() : null } : n)));
    try {
      await store.editGoal(g.id, { done });
      if (done) celebrate("Note kept · +5 XP");
    } catch { setNotes((ns) => ns && ns.map((n) => (n.id === g.id ? g : n))); }
  };

  const addNote = async () => {
    const t = newText.trim(); if (!t) return;
    try {
      const g = await store.addGoal(t);
      setNotes((ns) => [...(ns ?? []), g]);
      setNewText(""); setAdding(false);
      flash("Note added");
    } catch (e) { flash((e as Error).message); }
  };

  const removeNote = async (g: Goal) => {
    if (!(await confirmDialog({ title: "Tear off this note?", confirm: "Remove" }))) return;
    try { await store.deleteGoal(g.id); setNotes((ns) => ns && ns.filter((n) => n.id !== g.id)); flash("Torn off"); } catch (e) { flash((e as Error).message); }
  };

  // pins
  const pins = data?.pins ?? [];
  const [pinning, setPinning] = useState(false);
  const [pinTitle, setPinTitle] = useState("");
  const [pinQuote, setPinQuote] = useState("");

  const addPin = async () => {
    const t = pinTitle.trim(); if (!t) return;
    try {
      const p: NewPin = { title: t, quote: pinQuote.trim() || undefined };
      if (!DEMO) await apiAddPin(p);
      setPinTitle(""); setPinQuote(""); setPinning(false);
      flash("Pinned");
      onChanged();
    } catch (e) { flash((e as Error).message); }
  };
  const removePin = async (id: number) => {
    if (!(await confirmDialog({ title: "Unpin this?", confirm: "Unpin" }))) return;
    try { if (!DEMO) await apiDeletePin(id); flash("Unpinned"); onChanged(); } catch (e) { flash((e as Error).message); }
  };

  const isEmpty = notes != null && !open.length && !kept.length && !pins.length;

  return (
    <div className="space-y-5">
      {/* header row */}
      <div className="flex items-center justify-between">
        <h2 className="text-[17px] font-bold text-ink">Board</h2>
        <div className="flex items-center gap-2">
          <button onClick={() => setAdding(true)}
            className="flex items-center gap-1.5 rounded-full bg-raised px-3.5 py-1.5 text-[13px] font-semibold text-ink hover:bg-hover transition-colors">
            <StickyNote size={13} className="text-[#F5A524]" /> Note
          </button>
          <button onClick={() => setPinning(true)}
            className="flex items-center gap-1.5 rounded-full bg-raised px-3.5 py-1.5 text-[13px] font-semibold text-ink hover:bg-hover transition-colors">
            <Plus size={13} className="text-apple" /> Pin
          </button>
        </div>
      </div>

      {/* loading */}
      {notes == null && <div className="card p-5 text-[14px] text-slate text-center">Loading…</div>}

      {/* empty state */}
      {isEmpty && (
        <div className="card flex flex-col items-center gap-3 p-10 text-center">
          <StickyNote size={28} className="text-[#F5A524]/60" />
          <p className="text-[15px] font-semibold text-ink">Your board is empty</p>
          <p className="text-[13px] text-slate">Jot a note or pin something that matters</p>
        </div>
      )}

      {/* unified masonry grid */}
      {(notes != null && (open.length > 0 || kept.length > 0 || pins.length > 0)) && (
        <div className="q-masonry" style={{ columns: "2 160px" }}>
          {/* note cards */}
          {[...open, ...kept].map((g) => (
            <div key={"n-" + g.id} className="card relative p-4"
              style={{ background: g.done ? "rgba(31,184,102,.09)" : "rgba(245,165,36,.09)" }}>
              <p className={`text-[14px] leading-snug ${g.done ? "text-slate line-through" : "text-ink"}`}>{g.text}</p>
              <div className="mt-3 flex items-center justify-between">
                <button onClick={() => toggle(g)}
                  className={`flex h-6 w-6 items-center justify-center rounded-full border-2 transition-colors ${g.done ? "border-[#1FB866] bg-[#1FB866] text-white" : "border-hover bg-transparent"}`}
                  aria-label={g.done ? "Unkeep" : "Keep"}>
                  {g.done && <Check size={11} strokeWidth={3} />}
                </button>
                <button onClick={() => removeNote(g)} className="text-slate hover:text-ink transition-colors" aria-label="Remove">
                  <Trash2 size={13} />
                </button>
              </div>
            </div>
          ))}
          {/* pin cards */}
          {pins.map((p) => (
            <div key={"p-" + p.id} className="card relative overflow-hidden">
              {p.image_url && <img src={p.image_url} alt="" className="w-full object-cover" style={{ maxHeight: 180 }} loading="lazy" />}
              <div className="p-3.5">
                <p className="text-[14px] font-bold leading-tight text-ink">{p.title}</p>
                {p.note && <p className="mt-1 text-[13px] italic text-slate leading-snug">{p.note}</p>}
              </div>
              <button onClick={() => removePin(p.id)}
                className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-canvas/80 text-slate hover:text-ink transition-colors"
                aria-label="Unpin"><X size={12} /></button>
            </div>
          ))}
        </div>
      )}

      {adding && (
        <Sheet title="New note" onClose={() => setAdding(false)} footer={
          <button onClick={addNote} disabled={!newText.trim()} className="btn w-full !rounded-2xl bg-apple py-3.5 text-[15px] font-bold text-white disabled:opacity-40">Add note</button>
        }>
          <textarea value={newText} onChange={(e) => setNewText(e.target.value)} placeholder="What's on your mind?" autoFocus
            rows={3} className="w-full resize-none rounded-2xl border border-hairline bg-raised px-4 py-3 text-[15px] text-ink outline-none placeholder:text-slate-dim focus:border-apple" />
        </Sheet>
      )}

      {pinning && (
        <Sheet title="New pin" onClose={() => setPinning(false)} footer={
          <button onClick={addPin} disabled={!pinTitle.trim()} className="btn w-full !rounded-2xl bg-apple py-3.5 text-[15px] font-bold text-white disabled:opacity-40">Pin it</button>
        }>
          <div className="space-y-3">
            <input value={pinTitle} onChange={(e) => setPinTitle(e.target.value)} placeholder="Title" autoFocus
              className="field w-full border border-hairline px-4 py-3 text-[15px] text-ink outline-none placeholder:text-slate-dim focus:border-apple" />
            <textarea value={pinQuote} onChange={(e) => setPinQuote(e.target.value)} placeholder="Quote or note (optional)"
              rows={2} className="w-full resize-none rounded-2xl border border-hairline bg-raised px-4 py-3 text-[15px] text-ink outline-none placeholder:text-slate-dim focus:border-apple" />
          </div>
        </Sheet>
      )}
    </div>
  );
}
