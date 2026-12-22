import { Link } from 'react-router-dom';
import { ArrowLeft, Layers } from 'lucide-react';
import { Badge } from '../components/ui/Badge';

export function PhasePlaceholderPage({ phase, title, description, highlights = [] }) {
  return (
    <div className="max-w-2xl mx-auto py-8 sm:py-12">
      <div className="glass-card p-8 text-center space-y-5">
        <div className="mx-auto h-12 w-12 rounded-2xl bg-electric-500/12 border border-electric-500/25 flex items-center justify-center text-electric-400">
          <Layers className="h-6 w-6" />
        </div>
        <div className="space-y-2">
          <Badge variant="violet">Scheduled for {phase}</Badge>
          <h1 className="text-2xl font-semibold text-white tracking-tight">{title}</h1>
          <p className="text-sm text-slate-400 leading-relaxed max-w-md mx-auto">{description}</p>
        </div>
        {highlights.length > 0 && (
          <ul className="text-left max-w-md mx-auto grid gap-2 pt-2">
            {highlights.map((item) => (
              <li
                key={item}
                className="text-xs text-slate-300 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3.5 py-2.5"
              >
                {item}
              </li>
            ))}
          </ul>
        )}
        <div className="pt-2">
          <Link to="/dashboard" className="btn-secondary inline-flex">
            <ArrowLeft className="h-4 w-4" />
            Back to Dashboard
          </Link>
        </div>
      </div>
    </div>
  );
}
