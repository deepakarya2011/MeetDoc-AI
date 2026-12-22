import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { BrandLogo } from '../ui/BrandLogo';

export function LegalLayout({ title, subtitle, lastUpdated, sections = [], children }) {
  return (
    <div className="min-h-screen w-full bg-[#0B0E15] flex flex-col">
      <div className="flex-1 w-full flex flex-col">
      {/* Public Top Bar */}
      <header className="sticky top-0 z-30 border-b border-white/[0.06] bg-[#10141D]/95 backdrop-blur-xl">
        <div className="max-w-5xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-4">
          <Link to="/login" className="hover:opacity-90 transition-opacity">
            <BrandLogo />
          </Link>
          <Link to="/" className="btn-secondary py-1.5 px-3 text-xs">
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Home
          </Link>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-5xl w-full mx-auto px-5 sm:px-8 py-10 sm:py-14">
        <div className="mb-10 space-y-3 border-b border-white/[0.07] pb-8">
          <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-white">{title}</h1>
          {subtitle && <p className="text-sm sm:text-base text-slate-400 max-w-2xl leading-relaxed">{subtitle}</p>}
          <p className="text-xs text-slate-500">
            Last updated: <span className="text-slate-300">{lastUpdated}</span>
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-[220px_1fr] gap-8 lg:gap-12 items-start">
          {/* Desktop Table of Contents */}
          {sections.length > 0 && (
            <nav className="hidden lg:block sticky top-24 space-y-1">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-2.5 px-2">
                Contents
              </p>
              {sections.map((s) => (
                <a
                  key={s.id}
                  href={`#${s.id}`}
                  className="block rounded-lg px-2 py-1.5 text-xs text-slate-400 hover:text-white hover:bg-white/[0.04] transition-colors leading-snug"
                >
                  {s.label}
                </a>
              ))}
            </nav>
          )}

          {/* Prose Content */}
          <article className="space-y-9 text-sm text-slate-300 leading-relaxed min-w-0">
            {children}
          </article>
        </div>
      </main>

      {/* Public Footer */}
      <footer className="border-t border-white/[0.06] bg-obsidian-950/80 py-7">
        <div className="max-w-5xl mx-auto px-5 sm:px-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <p>© {new Date().getFullYear()} MeetDoc AI. Every Conversation Matters. Every Detail Remembered.</p>
          <div className="flex items-center gap-5">
            <Link to="/privacy" className="hover:text-slate-200 transition-colors">
              Privacy Policy
            </Link>
            <Link to="/terms" className="hover:text-slate-200 transition-colors">
              Terms of Service
            </Link>
            <Link to="/login" className="hover:text-slate-200 transition-colors">
              Sign In
            </Link>
          </div>
        </div>
      </footer>
      </div>
    </div>
  );
}
