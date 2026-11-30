import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Activity, Brain, BookOpen, Droplets, Dumbbell, Moon, Scale, Smile, StickyNote, Utensils, X, type LucideIcon } from "lucide-react";

/* ---------- a bottom sheet on phones, a centred card on wider screens ---------- */
export function Sheet({ title, onClose, children, wide, footer }: { title: ReactNode; onClose: () => void; children: ReactNode; wide?: boolean; footer?: ReactNode }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape" && !document.querySelector('[role="alertdialog"]')) onClose(); };
    window.addEventListener("keydown", k);
    const prev = document.body.style.overflow; document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", k); document.body.style.overflow = prev; };
  }, [onClose]);
  return createPortal(
    <div className="fixed inset-0 z-[75] flex items-end justify-center bg-[rgba(20,22,40,.42)] backdrop-blur-[3px] sm:items-center sm:p-6" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-label={typeof title === "string" ? title : undefined}
        className={`q-sheet flex max-h-[92dvh] w-full flex-col rounded-t-[28px] bg-surface shadow-2xl sm:rounded-[28px] ${wide ? "sm:max-w-2xl" : "sm:max-w-md"}`}>
        <div className="mx-auto mt-2.5 h-1.5 w-10 rounded-full bg-hairline sm:hidden" />
        <div className="flex items-center justify-between gap-3 px-5 pb-2 pt-3">
          <h2 className="text-[19px] font-bold text-ink">{title}</h2>
          <button onClick={onClose} aria-label="Close" className="flex h-10 w-10 items-center justify-center rounded-full bg-raised text-slate hover:text-ink"><X size={18} /></button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-4">{children}</div>
        {footer && <div className="border-t border-hairline px-5 py-3" style={{ paddingBottom: "max(.75rem, env(safe-area-inset-bottom))" }}>{footer}</div>}
        {!footer && <div style={{ height: "env(safe-area-inset-bottom)" }} />}
      </div>
    </div>,
    document.body,
  );
}

/* ---------- progress ---------- */
export function Ring({ pct, size = 56, stroke = 6, color = "var(--q-violet)", track = "rgb(var(--c-raised))", children }: { pct: number; size?: number; stroke?: number; color?: string; track?: string; children?: ReactNode }) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r;
  return (
    <span className="relative inline-flex shrink-0 items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={track} strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - Math.max(0, Math.min(1, pct)))} style={{ transition: "stroke-dashoffset .8s cubic-bezier(.2,.8,.2,1)" }} />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center">{children}</span>
    </span>
  );
}
export function Bar({ pct, color = "var(--q-violet)", className = "h-2" }: { pct: number; color?: string; className?: string }) {
  return <div className={`overflow-hidden rounded-full bg-raised ${className}`}><div className="h-full rounded-full transition-[width] duration-700" style={{ width: `${Math.max(0, Math.min(1, pct)) * 100}%`, background: color }} /></div>;
}

export function Section({ title, right, children, className = "" }: { title: string; right?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`q-rise ${className}`}>
      <div className="mb-2.5 flex items-end justify-between gap-3 px-1"><h2 className="text-[17px] font-bold text-ink">{title}</h2>{right}</div>
      {children}
    </section>
  );
}

/* ---------- what kind of entry it is ---------- */
export const KIND: Record<string, { icon: LucideIcon; color: string; label: string }> = {
  strength: { icon: Dumbbell, color: "#6C5CF6", label: "Lift" },
  cardio: { icon: Activity, color: "#FF6B2C", label: "Cardio" },
  meals: { icon: Utensils, color: "#1FB866", label: "Meal" },
  water: { icon: Droplets, color: "#0EA5E9", label: "Water" },
  sleep: { icon: Moon, color: "#4F46E5", label: "Sleep" },
  time_log: { icon: Brain, color: "#F5A524", label: "Time" },
  checkins: { icon: Smile, color: "#EC4899", label: "Check-in" },
  body: { icon: Scale, color: "#14B8A6", label: "Body" },
  notes: { icon: StickyNote, color: "#8B93A8", label: "Note" },
  read: { icon: BookOpen, color: "#14B8A6", label: "Reading" },
};
export function KindDot({ table, size = 34 }: { table: string; size?: number }) {
  const k = KIND[table] ?? KIND.notes; const I = k.icon;
  return <span className="flex shrink-0 items-center justify-center rounded-xl" style={{ width: size, height: size, background: k.color + "1A", color: k.color }}><I size={size * 0.5} strokeWidth={2.2} /></span>;
}

/* ---------- "+20 XP" with a burst, from anywhere ---------- */
type Burst = { id: number; text: string };
let fire: ((t: string) => void) | null = null;
export const celebrate = (text: string) => fire?.(text);
export function BurstHost() {
  const [b, setB] = useState<Burst[]>([]);
  useEffect(() => { fire = (text) => { const id = Date.now() + Math.random(); setB((x) => [...x, { id, text }]); setTimeout(() => setB((x) => x.filter((y) => y.id !== id)), 1600); }; return () => { fire = null; }; }, []);
  const colors = ["#6C5CF6", "#F5A524", "#1FB866", "#0EA5E9", "#EC4899", "#FF6B2C"];
  return createPortal(
    <div className="pointer-events-none fixed inset-x-0 top-[38%] z-[95]">
      {b.map((x) => (
        <div key={x.id} className="relative">
          {Array.from({ length: 14 }, (_, i) => {
            const a = (i / 14) * Math.PI * 2, d = 70 + (i % 3) * 22;
            return <span key={i} className="q-spark" style={{ background: colors[i % colors.length], ["--dx" as any]: `${Math.cos(a) * d}px`, ["--dy" as any]: `${Math.sin(a) * d}px` }} />;
          })}
          <div className="q-xp absolute left-1/2 whitespace-nowrap rounded-full bg-[#16192B] px-4 py-2 text-[15px] font-bold text-white shadow-xl"><span className="text-[#F5A524]">★</span> {x.text}</div>
        </div>
      ))}
    </div>,
    document.body,
  );
}

export const greeting = () => {
  const h = Number(new Date().toLocaleString("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", hour12: false }).slice(0, 2));
  return h < 5 ? "Still up" : h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
};
export const nowHHMM = () => new Date(Date.now() + 19800e3).toISOString().slice(11, 16);
/** "HH:MM" on an IST day → ISO */
export const atIST = (day: string, hm: string) => new Date(Date.parse(`${day}T${hm}:00+05:30`)).toISOString();
