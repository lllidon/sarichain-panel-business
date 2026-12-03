import { ArrowDownLeft, ArrowUpLeft, Minus } from 'lucide-react';

export default function StatCard({ label, value, note, icon: Icon, tone = 'green', trend }) {
  const TrendIcon = trend === 'down' ? ArrowDownLeft : trend === 'up' ? ArrowUpLeft : Minus;
  return (
    <div className="stat-card">
      <div className={`stat-icon stat-${tone}`}><Icon size={20} strokeWidth={1.8} /></div>
      <div className="stat-content"><span>{label}</span><strong>{value}</strong><small>{note}</small></div>
      {trend && <div className={`stat-trend trend-${trend}`}><TrendIcon size={14} /></div>}
    </div>
  );
}