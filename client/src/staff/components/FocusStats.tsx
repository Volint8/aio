import { Link } from 'react-router-dom';
import type { Stat } from '../tracker';

/** OPEN / AWAITING VERIFICATION / VERIFIED / OVERDUE: each card opens that tab of the tracker. */
export default function FocusStats({ stats, compact = false }: { stats: Stat[]; compact?: boolean }) {
  return (
    <div className={`sa-stats${compact ? ' is-compact' : ''}`}>
      {stats.map((s) => (
        <Link
          key={s.key} to={`/tasks?tab=${s.tab}`}
          className={`sa-stat${s.alert ? ' is-alert' : s.tone ? ` is-${s.tone}` : ''}`}
          aria-label={`${s.label}: ${s.value}. ${s.hint}`}
        >
          <span className="sa-stat-label">{s.label}</span>
          <span className="sa-stat-value">{s.value}</span>
          <span className="sa-hint">{s.hint}</span>
        </Link>
      ))}
    </div>
  );
}
