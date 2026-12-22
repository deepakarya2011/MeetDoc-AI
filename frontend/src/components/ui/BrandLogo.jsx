import { cn } from '../../utils/formatters';

export function BrandLogo({ compact = false, className }) {
  return (
    <div className={cn('inline-flex items-center gap-3 select-none', className)}>
      <img
        src="/logo-mark.png"
        alt="MeetDoc AI"
        className={cn(
          'object-contain shrink-0 w-auto',
          compact ? 'h-11 max-w-[60px]' : 'h-14 max-w-[180px]'
        )}
        draggable={false}
      />
      {!compact && (
        <div className="leading-none">
          <span className="text-[18px] font-semibold tracking-tight text-white">
            MeetDoc <span className="text-[#4ADE80]">AI</span>
          </span>
        </div>
      )}
    </div>
  );
}
