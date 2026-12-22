import { cn, getInitials } from '../../utils/formatters';

const sizes = {
  xs: 'h-6 w-6 text-[10px]',
  sm: 'h-8 w-8 text-xs',
  md: 'h-10 w-10 text-sm',
  lg: 'h-14 w-14 text-lg',
  xl: 'h-20 w-20 text-2xl',
};

export function Avatar({ src, name = '', size = 'md', className }) {
  if (src) {
    return (
      <img
        src={src}
        alt={name || 'User avatar'}
        className={cn(
          'rounded-full object-cover ring-1 ring-white/10 shrink-0',
          sizes[size],
          className
        )}
      />
    );
  }

  return (
    <div
      className={cn(
        'rounded-full bg-gradient-to-br from-electric-600/80 to-violetx-600/80 text-white font-semibold flex items-center justify-center ring-1 ring-white/10 shrink-0',
        sizes[size],
        className
      )}
      aria-label={name || 'User avatar'}
    >
      {getInitials(name)}
    </div>
  );
}
