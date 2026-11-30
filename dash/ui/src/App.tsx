import { useCallback, useEffect, useMemo, useState } from "react";
import { type LucideIcon, KeyRound, RefreshCw, LayoutDashboard, PenLine, Dumbbell, IndianRupee, MoreHorizontal } from "lucide-react";
import { ShinigamiEyes } from "./components/ShinigamiEyes";
import { Data, NewPin, Pin, apiAddPin, apiDeletePin, apiOrderPins, apiRow, demoData, fetchData } from "./data";
import { ConfirmHost } from "./components/select";
import { DeathPage } from "./components/DeathPage";
import { Shelf } from "./components/Shelf";
import { apiStore, demoStore, type Store } from "./store";
import { Emblem, LiveDot } from "./components/ui";
import { Overview } from "./components/Overview";
import { ChronicleView, TelemetryView, VaultView } from "./components/Views";
import { OWNER } from "./config";
import { AppleDrop, Ash, NotebookIntro, RuleOfTheNote, ShinigamiEye, Watcher } from "./components/Lore";
import { lastDays } from "./data";
import { Coin } from "./components/Coin";
import { apiCoin, demoCoin } from "./coin";
import { Keys } from "./components/Keys";
import { watchSession } from "./auth";
import { Health } from "./components/Health";
import { apiGym, demoGym } from "./gym";
import { useVault, vault } from "./vault";
import { DEMO } from "./look";

const VIEWS = ["Gaze", "Page", "Health", "Shelf", "History", "Money", "Ledger", "Stats"] as const;
const VIEW_LABEL: Record<string, string> = { Gaze: "Overview", Page: "Today", Health: "Health", Shelf: "Shelf", History: "History", Money: "Money", Ledger: "Ledger", Stats: "Stats" };
type View = (typeof VIEWS)[number];

// Mobile bottom bar: 4 primary tabs + "More" for the rest
const BOTTOM_TABS: { key: View; icon: LucideIcon; label: string }[] = [
  { key: "Gaze",   icon: LayoutDashboard, label: "Overview" },
  { key: "Page",   icon: PenLine,         label: "Today"    },
  { key: "Health", icon: Dumbbell,        label: "Health"   },
  { key: "Money",  icon: IndianRupee,     label: "Money"    },
];
const MORE_VIEWS: View[] = ["Shelf", "History", "Ledger", "Stats"];
if (!DEMO) watchSession();     // a 401 anywhere means the session ended: back to the login page

export default function App() {
  const [view, setView] = useState<View>(() => (VIEWS.find((v) => location.hash === "#" + v.toLowerCase()) ?? (location.hash === "#notepad" || location.hash === "#page" ? "Page" : location.hash === "#notebook" ? "History" : location.hash === "#eyes" ? "Stats" : "Gaze")));
  const [days, setDays] = useState(90);
  const [data, setData] = useState<Data | null>(null);
  const [state, setState] = useState<"loading" | "synced" | "error">("loading");
  const [err, setErr] = useState("");
  const [write, setWrite] = useState(0);      // bumped to open today's page with the pen on the next line
  const startWriting = () => { setView("Page"); setWrite((n) => n + 1); };
  const [toast, setToast] = useState("");
  const [apple, setApple] = useState(0);
  const [eyesOpen, setEyesOpen] = useState(false);
  const [keysOpen, setKeysOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const inMore = MORE_VIEWS.includes(view);
  const [opening, setOpening] = useState(false);
  const openNotebook = () => {
    setOpening(true);
    setTimeout(() => { startWriting(); setOpening(false); }, 1100);    // lands on today's page, pen on the next line
  };

  const [demoS] = useState<Store | null>(() => (DEMO ? demoStore() : null));
  const uploads = !!(data as any)?.uploads;
  const store = useMemo(() => demoS ?? apiStore(uploads), [demoS, uploads]);
  const coin = useMemo(() => (DEMO ? demoCoin() : apiCoin()), []);
  const gym = useMemo(() => (DEMO ? demoGym() : apiGym()), []);
  const vs = useVault();
  const flash = (m: string) => { setToast(m); setTimeout(() => setToast(""), 2200); };

  const load = useCallback(async () => {
    setState("loading");
    if (DEMO) { setData(demoData()); setState("synced"); return; }
    try {
      let d = await fetchData(days);
      // money and health rows may be sealed: open them here when the vault is unlocked (never on the server)
      await vault.ready();
      if (vault.unlocked) d = { ...d, finance_log: await Promise.all((d.finance_log ?? []).map((r) => vault.openFinance(r))), health_log: await Promise.all((d.health_log ?? []).map((r) => vault.openHealth(r))) };
      setData(d); setState("synced");
    }
    catch (e) { setErr((e as Error).message); setState("error"); }
  }, [days]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (!DEMO && (vs.status === "unlocked" || vs.status === "locked")) load(); }, [vs.status]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { try { history.replaceState(null, "", "#" + view.toLowerCase() + location.search); } catch { /* sandboxed previews */ } }, [view]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); startWriting(); }
      const typing = /INPUT|TEXTAREA/.test((e.target as HTMLElement).tagName) || (e.target as HTMLElement).isContentEditable;
      if (!typing && !e.metaKey && !e.ctrlKey && e.key.toLowerCase() === "e") setEyesOpen((o) => !o);
    };
    window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k);
  }, []);

  // iOS keyboard scroll-into-view: when the visual viewport shrinks (keyboard appears),
  // scroll the focused input so it stays visible above the keyboard.
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const handler = () => {
      const el = document.activeElement as HTMLElement | null;
      if (el && /INPUT|TEXTAREA/.test(el.tagName)) {
        requestAnimationFrame(() => el.scrollIntoView({ block: "nearest", behavior: "smooth" }));
      }
    };
    vv.addEventListener("resize", handler);
    return () => vv.removeEventListener("resize", handler);
  }, []);

  const onAddPin = async (p: NewPin) => {
    const pin: Pin = DEMO
      ? { id: Date.now(), created_at: new Date().toISOString(), kind: p.image_url ? "media" : "inspiration", title: p.title, note: p.quote ?? null, image_url: p.image_url ?? null, link: p.link ?? null, position: null }
      : await apiAddPin(p);
    setData((d) => d && { ...d, pins: [pin, ...d.pins] });
    flash("Pinned to the wall");
  };
  const onDeletePin = async (id: number) => {
    if (!DEMO) { try { await apiDeletePin(id); } catch (e) { return flash("Not unpinned: " + (e as Error).message); } }
    setData((d) => d && { ...d, pins: d.pins.filter((p) => p.id !== id) });
  };
  const onOrderPins = async (ids: number[]) => {
    const prev = data?.pins ?? [];
    setData((d) => d && { ...d, pins: [...ids.map((i) => d.pins.find((p) => p.id === i)!).filter(Boolean), ...d.pins.filter((p) => !ids.includes(p.id))] });
    if (!DEMO) { try { await apiOrderPins(ids); } catch (e) { setData((d) => d && { ...d, pins: prev }); flash("Not moved: " + (e as Error).message); } }
  };
  const onEdit = async (table: string, id: number, field: string, value: string) => {
    if (!DEMO) { try { await apiRow("PATCH", { table, id, field, value }); } catch (e) { flash("Not saved: " + (e as Error).message); throw e; } }
    setData((d) => d && { ...d, [table]: (d as any)[table].map((r: any) => (r.id === id ? { ...r, [field]: value === "" ? null : isNaN(+value) ? value : +value } : r)) });
    flash("Amended");
  };
  const onDelete = async (table: string, ids: number[]) => {
    if (!DEMO) { try { await apiRow("DELETE", { table, ids }); } catch (e) { return flash("Not deleted: " + (e as Error).message); } }
    flash(ids.length === 1 ? "Erased from the notebook" : `Erased ${ids.length} from the notebook`);
    if (table === "messages" && !DEMO) return load();
    const gone = new Set(ids);
    setData((d) => d && { ...d, [table]: (d as any)[table].filter((r: any) => !gone.has(r.id)) });
  };

  const hourNow = Number(new Date().toLocaleString("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", hour12: false }).slice(0, 2));
  const greet = hourNow < 5 ? "Still awake" : hourNow < 12 ? "Good morning" : hourNow < 17 ? "Good afternoon" : "Good evening";
  const notebookStats = useMemo(() => {
    if (!data) return { pages: 0, apples: 0 };
    const month = new Set(lastDays(30));
    return {
      pages: data.daily_counts.reduce((a, c) => a + c.n, 0),
      apples: data.daily_counts.filter((c) => month.has(c.d) && c.n >= 8).length,
    };
  }, [data]);
  const status = useMemo(() => (DEMO ? "DEMO" : state === "synced" ? "Live" : state === "loading" ? "Loading" : "Offline"), [state]);

  return (
    <div className="relative min-h-screen min-h-dvh main-pb">
      <NotebookIntro />
      <Ash />
      <AppleDrop run={apple} />
      {/* ---------- top bar ---------- */}
      <header className="sticky top-0 z-40 border-b border-hairline bg-surface/80 backdrop-blur-md" style={{ paddingTop: "env(safe-area-inset-top)" }}>
        <div className="mx-auto grid max-w-[1400px] grid-cols-[auto_1fr_auto] items-center gap-4 py-3 page-x">
          <a href="#gaze" onClick={() => setView("Gaze")} className="flex min-h-[44px] items-center gap-2.5">
            <span className="emblem-pulse"><Emblem /></span>
            <span className="font-frak text-[30px] leading-none tracking-[0.04em] text-ink">{OWNER.name}</span>
          </a>
          <nav className="hidden justify-center lg:flex" aria-label="Views">
            <div className="flex gap-1 rounded-full border border-hairline bg-canvas/60 p-1">
              {VIEWS.map((v) => (
                <button key={v} onClick={() => setView(v)} aria-current={view === v ? "page" : undefined}
                  className={`rounded-full px-3 py-1.5 text-[13px] transition-colors lg:px-4 ${view === v ? "bg-raised text-ink shadow-[inset_0_0_0_1px_#24242C]" : "text-slate hover:text-ink"}`}>{VIEW_LABEL[v]}</button>
              ))}
            </div>
          </nav>
          <div className="flex items-center justify-end gap-2">
            <button onClick={() => setKeysOpen(true)} aria-label="Keys: passkeys and sign out" title="Keys"
              className="flex h-9 w-9 items-center justify-center rounded-full border border-hairline text-slate transition hover:border-hover hover:text-ink">
              <KeyRound size={14} />
            </button>
            <button onClick={() => setEyesOpen(true)} aria-label="Open Shinigami Eyes overlay (E)" title="Shinigami Eyes (E)"
              className="group flex h-9 items-center justify-center rounded-full border border-apple/40 px-2.5 transition hover:border-apple hover:bg-apple/10">
              <ShinigamiEye size={15} />
            </button>
            <button onClick={() => { setState("loading"); location.reload(); }} aria-label="Refresh" title="Refresh"
              className="flex h-9 w-9 items-center justify-center rounded-full border border-hairline text-slate transition hover:border-hover hover:text-ink">
              <RefreshCw size={14} className={state === "loading" ? "animate-spin" : ""} />
            </button>
            <span className={`flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1.5 text-[11px] font-medium ${state === "error" ? "border-apple/40 text-apple" : "border-hairline text-slate"}`}>
              {state === "error" ? <span className="h-1.5 w-1.5 rounded-full bg-apple" /> : <LiveDot />}
              <span>{status}</span>
            </span>
          </div>
        </div>
      </header>

      {/* ---------- page ---------- */}
      <main className="page-x relative z-10 mx-auto max-w-[1400px] pt-6 md:pt-8">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="eyebrow">{greet}, {OWNER.name} · {new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" })}</p>
            <h1 key={view} className="ink-write mt-1.5 font-serif text-[32px] leading-[1.02] text-ink md:text-[48px]">
              {view === "Gaze" ? <>Everything is <em className="written-glow text-apple/90">written.</em></> : view === "History" ? <>The notebook, <em className="text-slate">page by page</em></> : view === "Ledger" ? <>The ledger</> : view === "Money" ? <>The ledger <em className="text-slate">of coin</em></> : view === "Health" ? <>The body, <em className="text-slate">kept</em></> : view === "Page" ? <>Write it <em className="text-slate">as it happens</em></> : view === "Shelf" ? <>The <em className="text-slate">shelf</em></> : view === "Stats" ? <>Trends, <em className="text-slate">the long view</em></> : null}
            </h1>
          </div>
          {view === "Gaze" && <div className="hidden xl:block"><RuleOfTheNote /></div>}
        </div>
        <div className="ink-stroke" aria-hidden="true" />
        {state === "error" && !data && view !== "Page" && view !== "Shelf" && view !== "Money" && view !== "Health" && view !== "Stats" && (
          <div className="card p-10 text-center">
            <Watcher size={80} className="mx-auto mb-4" /><p className="font-serif text-2xl text-ink">The notebook could not be reached.</p>
            <p className="mt-2 font-mono text-xs text-slate">{err}</p>
            <button className="btn mt-6" onClick={load}><RefreshCw size={14} />Try again</button>
          </div>
        )}
        {!data && state === "loading" && view !== "Page" && view !== "Shelf" && view !== "Money" && view !== "Health" && <div className="grid gap-5 md:grid-cols-3">{[0, 1, 2].map((i) => <div key={i} className="card h-[420px] animate-pulse" />)}</div>}
        <div key={view} className="view-fade">
        {data && view === "Gaze" && <Overview data={data} store={store} onAddPin={onAddPin} onDeletePin={onDeletePin} onOrderPins={onOrderPins} opening={opening} onOpenNotebook={openNotebook} notebookStats={notebookStats} demo={DEMO} />}
        {view === "Page" && <DeathPage store={store} gym={gym} write={write} onChanged={() => { if (!DEMO) load(); }} onApple={() => setApple((n) => n + 1)} />}
        {view === "Shelf" && <Shelf store={store} onChanged={() => { if (!DEMO) load(); }} />}
        {view === "Money" && <Coin store={coin} />}
        {view === "Health" && <Health data={data} gym={gym} />}
        {data && view === "History" && <ChronicleView data={data} />}
        {data && view === "Ledger" && <VaultView data={data} onEdit={onEdit} onDelete={onDelete} />}
        {data && view === "Stats" && <TelemetryView data={data} days={days} setDays={setDays} onOpenEyes={() => setEyesOpen(true)} />}
        </div>
      </main>

      {keysOpen && <Keys demo={DEMO} onClose={() => setKeysOpen(false)} />}
      <ConfirmHost />
      {data && <ShinigamiEyes open={eyesOpen} onClose={() => setEyesOpen(false)} data={data} />}

      {/* ---- mobile bottom tab bar (hidden on lg+) ---- */}
      <nav className="lg:hidden fixed inset-x-0 bottom-0 z-40 border-t border-hairline bg-surface/95 backdrop-blur-md"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}>
        <div className="flex">
          {BOTTOM_TABS.map(({ key, icon: Icon, label }) => {
            const active = view === key && !moreOpen;
            return (
              <button key={key} onClick={() => { setMoreOpen(false); setView(key); }}
                className={`flex flex-1 flex-col items-center justify-center gap-0.5 min-h-[52px] py-2 text-[10.5px] font-medium transition-colors ${active ? "text-apple" : "text-slate"}`}>
                <Icon size={21} strokeWidth={active ? 2.5 : 1.8} />
                {label}
              </button>
            );
          })}
          <button onClick={() => setMoreOpen((o) => !o)}
            className={`flex flex-1 flex-col items-center justify-center gap-0.5 min-h-[52px] py-2 text-[10.5px] font-medium transition-colors ${inMore || moreOpen ? "text-apple" : "text-slate"}`}>
            <MoreHorizontal size={21} strokeWidth={inMore || moreOpen ? 2.5 : 1.8} />
            More
          </button>
        </div>
      </nav>

      {/* ---- More sheet (mobile) ---- */}
      {moreOpen && (
        <div className="lg:hidden fixed inset-0 z-[45] bg-black/40 backdrop-blur-sm" onClick={() => setMoreOpen(false)}>
          <div className="absolute inset-x-0 bottom-0 rounded-t-2xl border-t border-hairline bg-surface"
            style={{ paddingBottom: "calc(52px + env(safe-area-inset-bottom))" }}
            onClick={(e) => e.stopPropagation()}>
            <div className="mx-auto mt-3 h-1 w-10 rounded-full bg-hairline" />
            <div className="mt-3 grid grid-cols-2 gap-2 p-4">
              {MORE_VIEWS.map((v) => (
                <button key={v} onClick={() => { setView(v); setMoreOpen(false); }}
                  className={`rounded-2xl border p-4 text-left transition-colors ${view === v ? "border-apple/50 bg-apple/5" : "border-hairline hover:border-hover"}`}>
                  <div className={`text-[15px] font-semibold ${view === v ? "text-apple" : "text-ink"}`}>{VIEW_LABEL[v]}</div>
                  <div className="mt-0.5 text-[12px] text-slate">{v === "Shelf" ? "Books & files" : v === "History" ? "Full timeline" : v === "Ledger" ? "Raw data tables" : "Charts & trends"}</div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      <div role="status" style={{ bottom: "calc(68px + env(safe-area-inset-bottom))" }}
        className={`fixed left-1/2 z-50 -translate-x-1/2 rounded-full border border-hairline bg-raised px-4 py-2 text-[12px] text-ink transition-opacity ${toast ? "opacity-100" : "pointer-events-none opacity-0"}`}>{toast}</div>
    </div>
  );
}
