import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Copy,
  Download,
  Globe2,
  Pause,
  Play,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { Avatar } from './Avatar';
import { Badge } from './Badge';
import { useToast } from '../../context/ToastContext';
import { transcriptService } from '../../services/transcriptService';
import { formatTimestamp } from '../../utils/formatters';

const LANG_OPTIONS = [
  { value: 'auto', label: 'Auto' },
  { value: 'en', label: 'English' },
  { value: 'hi', label: 'Hindi' },
  { value: 'hinglish', label: 'Hinglish' },
];

export function TranscriptPanel({
  roomCode,
  inviteToken,
  currentUserId,
  transcripts,
  language,
  onLanguageChange,
  enabled,
  onToggleEnabled,
  recordingState,
  workerStatus,
  lastError,
  onClose,
  embedded = false,
}) {
  const { toast } = useToast();
  const [search, setSearch] = useState('');
  const [autoScroll, setAutoScroll] = useState(true);
  const endRef = useRef(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return transcripts;
    return transcripts.filter(
      (t) =>
        t.text?.toLowerCase().includes(q) ||
        t.speakerName?.toLowerCase().includes(q) ||
        t.language?.toLowerCase().includes(q)
    );
  }, [transcripts, search]);

  useEffect(() => {
    if (autoScroll && !search) {
      endRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [filtered, autoScroll, search]);

  const handleCopy = async () => {
    const text = transcripts
      .map((t) => `[${formatTimestamp(t.startTime)}] ${t.speakerName}: ${t.text}`)
      .join('\n');
    if (!text) {
      toast({ title: 'No transcript text to copy', variant: 'info' });
      return;
    }
    await navigator.clipboard.writeText(text);
    toast({ title: 'Transcript copied to clipboard', variant: 'success' });
  };

  const handleDownload = async () => {
    try {
      await transcriptService.exportTxt(roomCode, inviteToken);
      toast({ title: 'Transcript downloaded', variant: 'success' });
    } catch (err) {
      toast({ title: 'Download failed', description: err.message, variant: 'error' });
    }
  };

  const statusBadge = () => {
    if (!enabled) return <Badge variant="default">Paused</Badge>;
    if (recordingState === 'listening') return <Badge variant="emerald">Live</Badge>;
    if (recordingState === 'muted') return <Badge variant="amber">Mic Muted</Badge>;
    if (recordingState === 'error' || (workerStatus.checked && !workerStatus.reachable)) {
      return <Badge variant="rose">Worker Offline</Badge>;
    }
    return <Badge variant="blue">Connecting</Badge>;
  };

  return (
    <aside
      className={
        embedded
          ? 'flex-1 flex flex-col min-h-0 overflow-hidden bg-transparent'
          : 'w-full sm:w-80 lg:w-[360px] border-l border-white/[0.08] bg-[#141823]/95 backdrop-blur-xl flex flex-col shrink-0 fixed sm:static inset-0 z-40'
      }
    >
      {/* Header */}
      {!embedded ? (
        <div className="h-14 px-4 border-b border-white/[0.08] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Sparkles className="h-4 w-4 text-violet-400 shrink-0" />
            <h2 className="text-sm font-semibold text-white truncate">Live Transcript</h2>
            {statusBadge()}
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.06]"
            aria-label="Close transcript"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : (
        <div className="px-3.5 pt-2.5 pb-1 flex items-center justify-between gap-2 shrink-0">
          <span className="text-[11px] font-medium text-slate-400">Live Captions</span>
          {statusBadge()}
        </div>
      )}

      {/* Controls toolbar */}
      <div className="px-3 py-2.5 border-b border-white/[0.06] space-y-2 shrink-0">
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="h-3.5 w-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search transcript..."
              className="input-field py-1.5 pl-8 text-xs"
            />
          </div>
          <button
            onClick={onToggleEnabled}
            className="btn-secondary py-1.5 px-2.5 text-xs shrink-0"
            title={enabled ? 'Pause transcription' : 'Resume transcription'}
          >
            {enabled ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
          </button>
        </div>

        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Globe2 className="h-3.5 w-3.5 text-slate-500" />
            <select
              value={language}
              onChange={(e) => onLanguageChange(e.target.value)}
              className="rounded-lg border border-white/[0.08] bg-obsidian-950/70 px-2 py-1 text-[11px] text-slate-200 focus:outline-none focus:border-electric-500/60"
              aria-label="Transcription language"
            >
              {LANG_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1">
            <button
              onClick={() => setAutoScroll((v) => !v)}
              className={`rounded-lg px-2 py-1 text-[11px] font-medium transition-colors ${
                autoScroll ? 'bg-electric-500/15 text-electric-400' : 'text-slate-400 hover:text-white'
              }`}
            >
              Auto-scroll
            </button>
            <button
              onClick={handleCopy}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.06]"
              title="Copy transcript"
            >
              <Copy className="h-3.5 w-3.5" />
            </button>
            <button
              onClick={handleDownload}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.06]"
              title="Download TXT"
            >
              <Download className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Offline worker info banner */}
      {workerStatus.checked && !workerStatus.reachable && (
        <div className="mx-3 mt-2.5 rounded-xl border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200 leading-relaxed">
          <span className="font-semibold">AI Worker offline.</span> Video and chat continue normally. Start{' '}
          <code className="font-mono text-amber-100">ai-worker</code> and set{' '}
          <code className="font-mono text-amber-100">AI_WORKER_URL</code> to enable live speech-to-text.
          {lastError && <div className="mt-1 text-amber-300/80">{lastError}</div>}
        </div>
      )}

      {/* Transcript stream */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
        {filtered.length === 0 ? (
          <div className="text-center py-10 px-3 space-y-2">
            <p className="text-xs font-medium text-slate-300">
              {search ? 'No matching transcript lines' : 'Waiting for speech...'}
            </p>
            <p className="text-[11px] text-slate-500 leading-relaxed">
              Each participant&apos;s microphone is transcribed independently in English, Hindi, or Hinglish and attributed accurately.
            </p>
          </div>
        ) : (
          filtered.map((item) => {
            const isSelf = item.speakerId === currentUserId;
            return (
              <div
                key={item.id}
                className={`flex items-start gap-2.5 ${isSelf ? 'flex-row-reverse' : ''}`}
              >
                <Avatar src={item.speakerAvatar} name={item.speakerName} size="xs" className="mt-1" />
                <div className={`max-w-[82%] flex flex-col ${isSelf ? 'items-end' : 'items-start'}`}>
                  <div className="flex items-center gap-1.5 px-1 mb-0.5 text-[10px] text-slate-500">
                    <span className="font-medium text-slate-300">
                      {isSelf ? 'You' : item.speakerName}
                    </span>
                    <span className="font-mono">{formatTimestamp(item.startTime)}</span>
                    <span className="uppercase px-1 py-px rounded bg-white/[0.05] text-[9px] text-slate-400">
                      {item.language || 'auto'}
                    </span>
                    {!item.isFinal && (
                      <span className="italic text-electric-400">partial</span>
                    )}
                  </div>
                  <div
                    className={`rounded-2xl px-3 py-2 text-xs leading-relaxed ${
                      !item.isFinal
                        ? 'border border-dashed border-electric-400/40 bg-electric-500/5 text-slate-300 italic'
                        : isSelf
                        ? 'bg-electric-600/20 border border-electric-500/25 text-slate-100 rounded-tr-sm'
                        : 'bg-white/[0.05] border border-white/[0.06] text-slate-200 rounded-tl-sm'
                    }`}
                  >
                    {item.text}
                  </div>
                </div>
              </div>
            );
          })
        )}
        <div ref={endRef} />
      </div>
    </aside>
  );
}
