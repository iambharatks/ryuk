import { useEffect, useMemo, useState } from "react";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import type { Data } from "../data";
import { vitals } from "../data";
import type { CoinData, CoinStore } from "../coin";
import { Section } from "./parts";
import { switchLook } from "../look";

const istDay = () => new Date(Date.now() + 19800e3).toISOString().slice(0, 10);
const fmt = (n: number) => n.toLocaleString("en-IN", { maximumFractionDigits: 0 });

export function Stats({ coin, data }: { coin: CoinStore; data: Data | null }) {
  const [cd, setCd] = useState<CoinData | null>(null);
  useEffect(() => { coin.load().then(setCd).catch(() => {}); }, [coin]);

  const v = useMemo(() => data ? vitals(data, 14) : null, [data]);
  const health = data?.health_log ?? [];
  const todayH = health.find((h) => h.date === istDay());

  // money summary
  const thisMonth = new Date(Date.now() + 19800e3).toISOString().slice(0, 7);
  const monthRows = (cd?.rows ?? []).filter((r) => r.date.startsWith(thisMonth));
  const spent = monthRows.filter((r) => r.type === "debit").reduce((s, r) => s + r.amount, 0);
  const earned = monthRows.filter((r) => r.type === "credit").reduce((s, r) => s + r.amount, 0);
  const txnCount = monthRows.length;

  // by category (top 5)
  const byCat = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of monthRows) if (r.type === "debit" && r.category) m.set(r.category, (m.get(r.category) ?? 0) + r.amount);
    return [...m].sort((a, b) => b[1] - a[1]).slice(0, 5);
  }, [cd, thisMonth]);

  return (
    <div className="space-y-6">
      {/* health vitals */}
      {v && (
        <Section title="Health today">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <StatCard label="Sleep" value={v.today.sleepH != null ? `${v.today.sleepH.toFixed(1)}h` : "—"} />
            <StatCard label="Deep work" value={`${v.today.deepH.toFixed(1)}h`} />
            <StatCard label="Move" value={`${v.today.moveMin} min`} />
            <StatCard label="Sets" value={`${v.today.sets}`} />
            {todayH?.steps != null && <StatCard label="Steps" value={todayH.steps.toLocaleString("en-IN")} />}
            {todayH?.active_cal != null && <StatCard label="Active cal" value={`${Math.round(todayH.active_cal)}`} />}
          </div>
        </Section>
      )}

      {/* money this month */}
      <Section title={`Money · ${new Date(Date.now() + 19800e3).toLocaleDateString("en-GB", { month: "long", year: "numeric" })}`}>
        <div className="card p-5">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <div className="text-[12.5px] font-semibold text-slate">Spent</div>
              <div className="mt-1 text-[22px] font-extrabold tabular-nums text-ink">₹{fmt(spent)}</div>
            </div>
            <div>
              <div className="text-[12.5px] font-semibold text-slate">Earned</div>
              <div className="mt-1 text-[22px] font-extrabold tabular-nums text-[#1FB866]">₹{fmt(earned)}</div>
            </div>
          </div>
          <div className="mt-3 text-[13px] text-slate">{txnCount} transactions this month</div>
        </div>

        {byCat.length > 0 && (
          <div className="mt-3 card divide-y divide-hairline overflow-hidden">
            {byCat.map(([cat, amt]) => (
              <div key={cat} className="flex items-center justify-between px-4 py-3">
                <span className="text-[14px] text-ink capitalize">{cat.replace(/_/g, " ")}</span>
                <span className="font-mono text-[14px] tabular-nums text-slate">₹{fmt(amt)}</span>
              </div>
            ))}
          </div>
        )}
      </Section>

      {/* recent transactions */}
      {cd && cd.rows.length > 0 && (
        <Section title="Recent transactions">
          <div className="card divide-y divide-hairline overflow-hidden">
            {cd.rows.slice(0, 10).map((r) => (
              <div key={r.id} className="flex items-center gap-3 px-4 py-3">
                <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${r.type === "debit" ? "bg-red-100 text-red-600" : "bg-green-100 text-green-600"}`}>
                  {r.type === "debit" ? <ArrowUpRight size={16} /> : <ArrowDownRight size={16} />}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[14px] text-ink">{r.merchant ?? r.channel ?? "—"}</div>
                  <div className="text-[12px] text-slate">{r.date}{r.category ? ` · ${r.category.replace(/_/g, " ")}` : ""}</div>
                </div>
                <span className={`shrink-0 font-mono text-[14px] font-semibold tabular-nums ${r.type === "debit" ? "text-ink" : "text-[#1FB866]"}`}>
                  {r.type === "debit" ? "−" : "+"}₹{fmt(r.amount)}
                </span>
              </div>
            ))}
          </div>
        </Section>
      )}

      {/* switch look */}
      <div className="pt-4 text-center">
        <button onClick={() => switchLook("classic")} className="text-[13px] font-medium text-slate hover:text-ink">Switch to classic notebook</button>
      </div>
    </div>
  );
}

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="card p-4">
      <div className="text-[12.5px] font-semibold text-slate">{label}</div>
      <div className="mt-1 text-[22px] font-extrabold tabular-nums text-ink">{value}</div>
    </div>
  );
}
