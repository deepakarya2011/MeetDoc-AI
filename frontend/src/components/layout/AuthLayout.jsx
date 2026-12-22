import { motion } from 'framer-motion';
import { Link } from 'react-router-dom';
import { FileText, Mic, ShieldCheck, Sparkles } from 'lucide-react';
import { BrandLogo } from '../ui/BrandLogo';

const highlights = [
  {
    icon: Mic,
    title: 'Real-Time Streaming Captions',
    desc: 'Instant English, Hindi, and Hinglish captions attributed accurately to every speaker.',
  },
  {
    icon: FileText,
    title: 'Conversation-Style Archive',
    desc: 'Browse past meetings like a messaging thread. Search, filter, and export to PDF.',
  },
  {
    icon: Sparkles,
    title: 'AI Summaries & Grounded Q&A',
    desc: 'Extract decisions, action items, and answers backed directly by your transcripts.',
  },
  {
    icon: ShieldCheck,
    title: 'Private Text-Only History',
    desc: 'Real-time video calls with no saved recordings — only secure text transcripts.',
  },
];

export function AuthLayout({ title, subtitle, children, footer }) {
  return (
    <div className="min-h-screen w-full bg-[#0B0E15] flex">
      <div className="w-full min-h-screen flex flex-col lg:flex-row relative">
        {/* Left brand panel (desktop) */}
        <aside className="hidden lg:flex lg:w-[48%] flex-col justify-between p-10 xl:p-14 border-r border-white/[0.06] bg-[#10141D] relative z-10">
          <BrandLogo />

          <div className="space-y-7 my-10">
            <div className="space-y-3.5">
              <h1 className="text-3xl xl:text-[34px] font-semibold tracking-tight text-white leading-[1.18]">
                Every Conversation Matters.{' '}
                <span className="text-[#4ADE80]">Every Detail Remembered.</span>
              </h1>
              <p className="text-sm text-[#94A3B8] leading-relaxed">
                Premium frosted dark workspace uniting HD video calls, streaming speaker-attributed transcripts, and AI meeting intelligence.
              </p>
            </div>

            <div className="grid gap-3">
              {highlights.map((item) => (
                <div
                  key={item.title}
                  className="flex items-start gap-3.5 rounded-2xl border border-white/[0.06] bg-[#1D222B]/65 p-3.5"
                >
                  <div className="h-9 w-9 rounded-xl bg-[#3EC875]/15 border border-[#3EC875]/25 flex items-center justify-center text-[#4ADE80] shrink-0">
                    <item.icon className="h-4 w-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-medium text-white">{item.title}</h3>
                    <p className="text-xs text-[#94A3B8] mt-0.5 leading-relaxed">{item.desc}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between gap-4 text-xs text-[#7D8593]">
            <span>© {new Date().getFullYear()} MeetDoc AI</span>
            <div className="flex items-center gap-4">
              <Link to="/privacy" className="hover:text-white transition-colors">
                Privacy Policy
              </Link>
              <Link to="/terms" className="hover:text-white transition-colors">
                Terms
              </Link>
            </div>
          </div>
        </aside>

        {/* Right form panel */}
        <main className="flex-1 flex flex-col justify-center items-center p-6 sm:p-10 relative z-10">
          <div className="w-full max-w-[410px]">
            <div className="lg:hidden mb-7 flex justify-center">
              <BrandLogo />
            </div>

            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25 }}
              className="rounded-[24px] bg-[#1D222B]/80 backdrop-blur-xl border border-white/[0.08] p-7 sm:p-8 shadow-2xl"
            >
              <div className="mb-6">
                <h2 className="text-2xl font-semibold tracking-tight text-white">{title}</h2>
                {subtitle && <p className="text-sm text-[#94A3B8] mt-1.5">{subtitle}</p>}
              </div>

              {children}
            </motion.div>

            {footer && <div className="mt-5 text-center text-sm text-[#94A3B8]">{footer}</div>}

            <div className="lg:hidden mt-6 flex items-center justify-center gap-4 text-xs text-[#7D8593]">
              <Link to="/privacy" className="hover:text-white transition-colors">
                Privacy Policy
              </Link>
              <span>·</span>
              <Link to="/terms" className="hover:text-white transition-colors">
                Terms
              </Link>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
