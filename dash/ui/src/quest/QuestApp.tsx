import { useCallback, useEffect, useMemo, useState } from "react";
import { BookOpen, Dumbbell, Home as HomeIcon, LayoutGrid, PenLine, Settings, Sparkles, StickyNote, TrendingUp, type LucideIcon } from "lucide-react";
import { Data, apiCapture, demoData, fetchData, todayKey } from "../data";
import { apiStore, demoStore, type Goal, type Store } from "../store";
import { apiCoin, demoCoin, type CoinStore } from "../coin";
import { apiGym, demoGym, type GymStore } from "../gym";
import { useVault, vault } from "../vault";
import { watchSession } from "../auth";
import { DEMO, switchLook } from "../look";
import { ConfirmHost } from "../components/select";
import { BurstHost, celebrate } from "./parts";
import { Home } from "./Home";
import { Workout } from "./Workout";
import { Log } from "./Log";
import { Board } from "./Board";
import { Stats } from "./Stats";
import { gameOf, type Game } from "./game";

if (!DEMO) watchSession();

type Tab = "today" | "gym" | "log" | "board" | "stats";
const TABS: { key: Tab; label: string; icon: LucideIcon }[] = [
  { key: "today", label: "Today", icon: HomeIcon },
  { key: "gym", label: "Gym", icon: Dumbbell },
  { key: "log", label: "Log", icon: PenLine },
  { key: "board", label: "Board", icon: StickyNote },
  { key: "stats", label: "Stats", icon: TrendingUp },
];

export default function QuestApp() {
  const [tab, setTab] = useState<Tab>(() => {
    const h = location.hash.replace("#", "");
    return (TABS.find((t) => t.key === h)?.key ?? "today");
  });
  const [data, setData] = useState<Data | null>(null);
  const [state, setState] = useState<"loading" | "synced" | "error">("loading");
  const [toast, setToast] = useState("");
  const flash = (m: string) => { setToast(m); setTimeout(() => setToast(""), 2200); };

  const [demoS] = useState<Store | null>(() => (DEMO ? demoStore() : null));
  const uploads = !!(data as any)?.uploads;
  const store = useMemo(() => demoS ?? apiStore(uploads), [demoS, uploads]);
  const coin = useMemo<CoinStore>(() => (DEMO ? demoCoin() : apiCoin()), []);
  const gym = useMemo<GymStore>(() => (DEMO ? demoGym() : apiGym()), []);
  const vs = useVault();

  const load = useCallback(async () => {
    setState("loading");
    if (DEMO) { setData(demoData()); setState("synced"); return; }
    try {
      let d = await fetchData(90);
      await vault.ready();
      if (vault.unlocked) d = { ...d, finance_log: await Promise.all((d.finance_log ?? []).map((r) => vault.openFinance(r))), health_log: await Promise.all((d.health_log ?? []).map((r) => vault.openHealth(r))) };
      setData(d); setState("synced");
    } catch { setState("error"); }
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (!DEMO && (vs.status === "unlocked" || vs.status === "locked")) load(); }, [vs.status]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { try { history.replaceState(null, "", "#" + tab + location.search); } catch { /* */ } }, [tab]);

  const game: Game | null = useMemo(() => data ? gameOf(data) : null, [data]);
  const [notes, setNotes] = useState<Goal[] | null>(null);
  useEffect(() => { store.goals().then(setNotes).catch(() => setNotes([])); }, [store, data]);

  const go = (t: string) => setTab(t as Tab);
  const [prefill, setPrefill] = useState("");
  const add = (pre?: string) => { setPrefill(pre ?? ""); setTab("log"); };
  const quickLog = async (text: string) => {
    try {
      if (DEMO) { await store.writeLines([{ text, at: new Date().toISOString() }]); }
      else { await apiCapture(text); }
      celebrate("+20 XP");
      flash("Logged");
      load();
    } catch (e) { flash("Not saved: " + (e as Error).message); }
  };

  const pageTitle = tab === "today" ? "Ryuk" : TABS.find((t) => t.key === tab)?.label ?? "";

  return (
    <div className="relative min-h-screen min-h-dvh pb-[calc(5rem+env(safe-area-inset-bottom))]">
      {/* sticky header — clears iOS status bar */}
      <header className="sticky top-0 z-40 border-b border-hairline bg-canvas/90 backdrop-blur-md"
        style={{ paddingTop: "env(safe-area-inset-top)" }}>
        <div className="mx-auto flex max-w-2xl items-center justify-between px-4 py-3 sm:px-6">
          <span className="text-[19px] font-extrabold tracking-tight text-ink">{pageTitle}</span>
          <div className="flex items-center gap-2">
            {state === "loading" && <span className="text-[12px] font-medium text-slate">Syncing…</span>}
            <button onClick={() => switchLook("classic")}
              className="rounded-full bg-raised px-3 py-1.5 text-[12px] font-semibold text-slate hover:text-ink transition-colors">
              Classic
            </button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-2xl px-4 pt-4 sm:px-6">
        {!data && state === "loading" && <div className="mt-20 text-center text-slate">Loading…</div>}
        {state === "error" && !data && (
          <div className="card mt-20 p-8 text-center">
            <p className="text-[17px] font-bold text-ink">Could not reach the server</p>
            <button onClick={load} className="btn mt-4">Try again</button>
          </div>
        )}
        {data && game && tab === "today" && <Home data={data} game={game} store={store} go={go} add={add} quickLog={quickLog} notes={notes} />}
        {tab === "gym" && <Workout gym={gym} data={data} flash={flash} />}
        {tab === "log" && <Log store={store} data={data} prefill={prefill} onLogged={() => { load(); setPrefill(""); }} flash={flash} />}
        {tab === "board" && <Board store={store} data={data} flash={flash} onChanged={load} />}
        {tab === "stats" && <Stats coin={coin} data={data} />}
      </main>

      {/* bottom tab bar */}
      <nav className="q-tabbar fixed inset-x-0 bottom-0 z-50 bg-surface/95 backdrop-blur-md" style={{ paddingBottom: "env(safe-area-inset-bottom)" }}>
        <div className="mx-auto flex max-w-2xl items-stretch justify-around">
          {TABS.map((t) => {
            const active = tab === t.key;
            const I = t.icon;
            return (
              <button key={t.key} onClick={() => setTab(t.key)}
                className={`flex min-h-[52px] flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition ${active ? "text-apple" : "text-slate"}`}>
                <I size={22} strokeWidth={active ? 2.4 : 1.8} />
                {t.label}
              </button>
            );
          })}
        </div>
      </nav>

      <BurstHost />
      <ConfirmHost />
      <div role="status" style={{ bottom: "calc(5.5rem + env(safe-area-inset-bottom))" }} className={`fixed left-1/2 z-[60] -translate-x-1/2 rounded-full bg-[#16192B] px-4 py-2.5 text-[13px] font-semibold text-white shadow-xl transition-opacity ${toast ? "opacity-100" : "pointer-events-none opacity-0"}`}>{toast}</div>
    </div>
  );
}
