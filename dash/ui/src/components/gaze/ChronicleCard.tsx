import { Activity, BedDouble, BookOpen, Brain, Flame, Sparkles, Zap } from "lucide-react";
import { Ev, hhmm } from "../../data";

export const TAG_ICON: Record<string, JSX.Element> = {
  lift: <Flame size={12} />, move: <Activity size={12} />, sleep: <BedDouble size={12} />, focus: <Brain size={12} />,
  read: <BookOpen size={12} />, energy: <Zap size={12} />, idea: <Sparkles size={12} />,
};

// a steady, per-entry hand wobble between -0.5° and 0.5°
const wobble = (key: string) => ((([...key].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % 100) / 100) - 0.5).toFixed(2);

export function EventRow({ e, i = 0 }: { e: Ev; i?: number }) {
  const hasDetail = !!(e.detail && e.detail !== e.title);
  const delay = { animationDelay: `${Math.min(i, 14) * 70}ms` };
  return (
    <li className="group relative rounded-sm py-2.5 transition-colors hover:bg-raised/60">
      <div className={`grid grid-cols-[56px_1fr] items-baseline gap-2 pr-2`}>
        <span className="text-right font-mono text-[11px] tabular-nums text-slate">{hhmm(e.at)}</span>
        <p className="truncate text-[14px] leading-snug text-ink"
          style={{ ...delay }}>
          <span className="mr-1.5 inline-flex translate-y-[1px] text-slate" title={e.tag}>{TAG_ICON[e.tag]}</span>
          {e.title}
        </p>
      </div>
      {hasDetail && (
        <div className="grid grid-cols-[56px_1fr] items-baseline gap-2 pr-2 pt-0.5">
          <span />
          <p className="truncate text-[12px] leading-snug text-slate" style={delay}>{e.detail}</p>
        </div>
      )}
    </li>
  );
}
