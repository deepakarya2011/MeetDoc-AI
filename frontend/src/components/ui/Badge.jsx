import { cn } from '../../utils/formatters';

const variants = {
  default: 'bg-white/[0.06] text-slate-300 border-white/[0.08]',
  blue: 'bg-[#3EC875]/15 text-[#4ADE80] border-[#3EC875]/30',
  violet: 'bg-[#8B5CF6]/15 text-[#C4B5FD] border-[#8B5CF6]/30',
  emerald: 'bg-[#3EC875]/20 text-[#4ADE80] border-[#3EC875]/35',
  amber: 'bg-amber-500/15 text-amber-300 border-amber-400/30',
  rose: 'bg-[#F43F5E]/15 text-rose-300 border-[#F43F5E]/35',
};

export function Badge({ children, variant = 'default', className }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium whitespace-nowrap',
        variants[variant] || variants.default,
        className
      )}
    >
      {children}
    </span>
  );
}
