import { useEffect, useRef } from 'react';
import { Avatar } from './Avatar';
import { formatTimestamp } from '../../utils/formatters';

export function ConversationBubbleList({
  transcripts = [],
  currentUserId,
  highlightId = null,
  autoScroll = false,
  onTimestampClick,
}) {
  const endRef = useRef(null);
  const highlightRef = useRef(null);

  useEffect(() => {
    if (highlightId && highlightRef.current) {
      highlightRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } else if (autoScroll) {
      endRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [transcripts, highlightId, autoScroll]);

  if (!transcripts.length) {
    return (
      <div className="py-12 text-center space-y-1.5">
        <p className="text-sm font-medium text-slate-300">No transcript messages found</p>
        <p className="text-xs text-[#8B93A1]">
          Spoken conversations attributed to speakers appear here chronologically.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {transcripts.map((msg) => {
        const isSelf = msg.speakerId === currentUserId;
        const isHighlighted = highlightId && msg.id === highlightId;

        return (
          <div
            key={msg.id}
            ref={isHighlighted ? highlightRef : null}
            className={`flex items-start gap-2.5 transition-all ${isSelf ? 'flex-row-reverse' : ''}`}
          >
            {!isSelf && (
              <Avatar src={msg.speakerAvatar} name={msg.speakerName} size="sm" className="mt-1" />
            )}
            <div className={`max-w-[82%] sm:max-w-[74%] flex flex-col ${isSelf ? 'items-end' : 'items-start'}`}>
              <div className="flex items-center gap-2 px-1 mb-1 text-[11px]">
                <span className={`font-medium ${isSelf ? 'text-[#4ADE80]' : 'text-slate-300'}`}>
                  {isSelf ? `${msg.speakerName} (You)` : msg.speakerName}
                </span>
                <button
                  type="button"
                  onClick={() => onTimestampClick?.(msg.startTime || 0)}
                  className="font-mono text-[10px] text-[#7D8593] hover:text-[#4ADE80] transition-colors"
                >
                  {formatTimestamp(msg.startTime || 0)}
                </button>
                <span className="uppercase rounded-md bg-white/[0.06] px-1.5 py-px text-[9px] text-[#94A3B8]">
                  {msg.language || 'auto'}
                </span>
              </div>

              <div
                className={`rounded-2xl px-4 py-2.5 text-[13px] leading-relaxed border transition-all ${
                  isHighlighted
                    ? 'border-amber-400/60 bg-amber-500/20 text-white ring-2 ring-amber-400/30'
                    : isSelf
                    ? 'bg-[#45C875] border-[#45C875]/60 text-white font-medium rounded-tr-sm shadow-[0_6px_18px_rgba(69,200,117,0.2)]'
                    : 'bg-[#262B35] border-white/[0.05] text-[#E2E8F0] rounded-tl-sm'
                }`}
              >
                {msg.text}
              </div>
            </div>
          </div>
        );
      })}
      <div ref={endRef} />
    </div>
  );
}
