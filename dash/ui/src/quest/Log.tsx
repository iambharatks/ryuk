import { useEffect, useMemo, useRef, useState } from "react";
import { Clock, PenLine, Send, Trash2 } from "lucide-react";
import type { Data } from "../data";
import { allEvents, dayKey, hhmm, todayKey } from "../data";
import type { Entry, Store } from "../store";
import { Section, KindDot, celebrate } from "./parts";
import { confirmDialog } from "../components/select";

export function Log({ store, data, prefill, onLogged, flash }: {
  store: Store; data: Data | null; prefill: string; onLogged: () => void; flash: (m: string) => void;
}) {
  const today = todayKey();
  const [text, setText] = useState(prefill);
  const [sending, setSending] = useState(false);
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { if (prefill) { setText(prefill); ref.current?.focus(); } }, [prefill]);

  const send = async () => {
    const t = text.trim(); if (!t || sending) return;
    setSending(true);
    try {
      await store.writeLines([{ text: t, at: new Date().toISOString() }]);
      setText("");
      celebrate("+4 XP");
      flash("Written");
      onLogged();
    } catch (e) { flash("Not saved: " + (e as Error).message); }
    setSending(false);
  };

  const [entries, setEntries] = useState<Entry[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    setLoading(true);
    store.page(today).then((p) => { setEntries(p.entries); setLoading(false); }).catch(() => setLoading(false));
  }, [store, today, data]);

  const todayEvents = useMemo(() => data ? allEvents(data).filter((e) => dayKey(e.at) === today) : [], [data, today]);

  const erase = async (id: number) => {
    if (!(await confirmDialog({ title: "Erase this entry?", confirm: "Erase" }))) return;
    try { await store.eraseEntry(id); onLogged(); flash("Erased"); } catch (e) { flash("Not erased: " + (e as Error).message); }
  };

  return (
    <div className="space-y-5">
      {/* write box */}
      <section className="q-rise">
        <div className="card overflow-hidden">
          <div className="flex items-center gap-2.5 border-b border-hairline px-4 py-3">
            <PenLine size={16} className="text-apple" />
            <span className="text-[15px] font-bold text-ink">Write it down</span>
          </div>
          <textarea ref={ref} value={text} onChange={(e) => setText(e.target.value)}
            placeholder="ran 5 km, ate dal chawal, read 30 pages…"
            rows={3} className="w-full resize-none bg-transparent px-4 py-3 text-[15px] text-ink outline-none placeholder:text-slate-dim" />
          <div className="flex items-center justify-between border-t border-hairline px-4 py-2.5">
            <span className="text-[12px] text-slate-dim">{text.length > 0 ? `${text.trim().split(/\n+/).length} line${text.trim().split(/\n+/).length > 1 ? "s" : ""}` : "plain text, one per line"}</span>
            <button onClick={send} disabled={!text.trim() || sending}
              className="flex items-center gap-1.5 rounded-xl bg-apple px-4 py-2 text-[13px] font-bold text-white disabled:opacity-40">
              <Send size={14} /> {sending ? "Saving…" : "Log"}
            </button>
          </div>
        </div>
      </section>

      {/* today's timeline */}
      <Section title="Today so far" right={<span className="text-[13px] text-slate">{todayEvents.length} entries</span>}>
        <div className="card divide-y divide-hairline overflow-hidden">
          {loading && <div className="p-4 text-[14px] text-slate">Loading…</div>}
          {!loading && !todayEvents.length && <div className="p-6 text-center text-[14px] text-slate">Nothing logged yet — write the first thing above</div>}
          {todayEvents.map((e) => (
            <div key={e.table + e.id} className="flex items-center gap-3 px-4 py-3">
              <KindDot table={e.table === "time_log" && e.tag === "read" ? "read" : e.table} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[14.5px] text-ink">{e.title}</div>
                {e.detail && <div className="truncate text-[12px] text-slate">{e.detail}</div>}
              </div>
              <span className="shrink-0 text-[12.5px] tabular-nums text-slate">{hhmm(e.at)}</span>
            </div>
          ))}
        </div>
      </Section>

      {/* raw entries this page (editable) */}
      {entries.length > 0 && (
        <Section title="Raw entries" right={<span className="text-[13px] text-slate">tap to erase</span>}>
          <div className="card divide-y divide-hairline overflow-hidden">
            {entries.map((e) => (
              <div key={e.id} className="group flex items-start gap-3 px-4 py-3">
                <Clock size={14} className="mt-1 shrink-0 text-slate-dim" />
                <div className="min-w-0 flex-1 text-[14px] text-ink">{e.text}</div>
                <button onClick={() => erase(e.id)} className="mt-0.5 shrink-0 text-slate opacity-0 transition group-hover:opacity-100" aria-label="Erase"><Trash2 size={14} /></button>
              </div>
            ))}
          </div>
        </Section>
      )}
    </div>
  );
}
