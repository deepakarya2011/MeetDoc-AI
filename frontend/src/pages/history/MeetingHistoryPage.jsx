import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowDownUp,
  Calendar,
  Download,
  ExternalLink,
  FileJson,
  FileText,
  Filter,
  Loader2,
  MessageSquareText,
  Search,
  Sparkles,
  Users,
  Video,
} from 'lucide-react';
import { Avatar } from '../../components/ui/Avatar';
import { Badge } from '../../components/ui/Badge';
import { ConversationBubbleList } from '../../components/ui/ConversationBubbleList';
import { EmptyState } from '../../components/ui/EmptyState';
import { Skeleton } from '../../components/ui/Skeleton';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { historyService } from '../../services/historyService';
import { transcriptService } from '../../services/transcriptService';
import { formatDuration, formatRelativeDate, formatTimestamp } from '../../utils/formatters';

export function MeetingHistoryPage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  // Archive list state
  const [mode, setMode] = useState('meetings'); // meetings | search
  const [meetings, setMeetings] = useState([]);
  const [loadingMeetings, setLoadingMeetings] = useState(true);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);

  // Filters
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [participant, setParticipant] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [sort, setSort] = useState('newest');
  const [showFilters, setShowFilters] = useState(false);

  // Global transcript search state
  const [globalQuery, setGlobalQuery] = useState('');
  const [globalSpeaker, setGlobalSpeaker] = useState('');
  const [globalLang, setGlobalLang] = useState('all');
  const [searchResults, setSearchResults] = useState([]);
  const [searchingGlobal, setSearchingGlobal] = useState(false);

  // Selected conversation state
  const selectedCode = searchParams.get('meeting') || '';
  const highlightId = searchParams.get('msg') || null;
  const [selectedMeeting, setSelectedMeeting] = useState(null);
  const [transcripts, setTranscripts] = useState([]);
  const [loadingTranscript, setLoadingTranscript] = useState(false);
  const [convoSearch, setConvoSearch] = useState('');
  const [autoScroll, setAutoScroll] = useState(false);
  const [exporting, setExporting] = useState('');

  const loadMeetings = useCallback(
    async (nextPage = 1, append = false) => {
      setLoadingMeetings(true);
      try {
        const res = await historyService.listMeetings({
          page: nextPage,
          limit: 15,
          sort,
          ...(status !== 'all' ? { status } : {}),
          ...(search.trim() ? { search: search.trim() } : {}),
          ...(participant.trim() ? { participant: participant.trim() } : {}),
          ...(dateFrom ? { dateFrom } : {}),
        });
        const list = res.meetings || [];
        setMeetings((prev) => (append ? [...prev, ...list] : list));
        setHasMore(Boolean(res.pagination?.hasMore));
        setPage(nextPage);

        if (!selectedCode && list.length > 0 && !append) {
          setSelectedMeeting(list[0]);
        } else if (selectedCode) {
          const found = list.find((m) => m.roomCode === selectedCode);
          if (found) setSelectedMeeting(found);
        }
      } catch (err) {
        toast({ title: 'Failed to load history', description: err.message, variant: 'error' });
      } finally {
        setLoadingMeetings(false);
      }
    },
    [sort, status, search, participant, dateFrom, selectedCode, toast]
  );

  useEffect(() => {
    const t = setTimeout(() => loadMeetings(1, false), 220);
    return () => clearTimeout(t);
  }, [loadMeetings]);

  // Load selected meeting transcript
  useEffect(() => {
    const code = selectedCode || selectedMeeting?.roomCode;
    if (!code) return;
    let alive = true;
    setLoadingTranscript(true);
    transcriptService
      .list(code, {
        limit: 200,
        ...(convoSearch.trim() ? { search: convoSearch.trim() } : {}),
      })
      .then((res) => {
        if (!alive) return;
        setTranscripts(res.transcripts || []);
      })
      .catch(() => {
        if (!alive) return;
        setTranscripts([]);
      })
      .finally(() => {
        if (alive) setLoadingTranscript(false);
      });
    return () => {
      alive = false;
    };
  }, [selectedCode, selectedMeeting?.roomCode, convoSearch]);

  const handleGlobalSearch = async (e) => {
    e?.preventDefault();
    setSearchingGlobal(true);
    try {
      const res = await historyService.searchTranscripts({
        q: globalQuery.trim(),
        speaker: globalSpeaker.trim(),
        language: globalLang,
        ...(dateFrom ? { dateFrom } : {}),
      });
      setSearchResults(res.results || []);
    } catch (err) {
      toast({ title: 'Search failed', description: err.message, variant: 'error' });
    } finally {
      setSearchingGlobal(false);
    }
  };

  const selectMeeting = (m, msgId = null) => {
    setSelectedMeeting(m);
    const params = new URLSearchParams(searchParams);
    params.set('meeting', m.roomCode);
    if (msgId) params.set('msg', msgId);
    else params.delete('msg');
    setSearchParams(params, { replace: true });
  };

  const handleExport = async (format) => {
    if (!selectedMeeting) return;
    setExporting(format);
    try {
      await historyService.exportTranscript(selectedMeeting.roomCode, format);
      toast({ title: `Exported ${format.toUpperCase()} transcript`, variant: 'success' });
    } catch (err) {
      toast({ title: 'Export failed', description: err.message, variant: 'error' });
    } finally {
      setExporting('');
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-white">
            Meeting History
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            WhatsApp-style conversation archive, transcript search, and PDF/TXT/JSON exports.
          </p>
        </div>

        <div className="inline-flex rounded-xl bg-obsidian-900/70 border border-white/[0.06] p-1 self-start">
          <button
            onClick={() => setMode('meetings')}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors ${
              mode === 'meetings' ? 'bg-[#3EC875] text-[#0B1710] font-semibold' : 'text-slate-400 hover:text-white'
            }`}
          >
            Conversations
          </button>
          <button
            onClick={() => setMode('search')}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors ${
              mode === 'search' ? 'bg-[#3EC875] text-[#0B1710] font-semibold' : 'text-slate-400 hover:text-white'
            }`}
          >
            Global Search
          </button>
        </div>
      </div>

      {mode === 'search' ? (
        /* Advanced Global Transcript Search */
        <div className="glass-card p-5 sm:p-6 space-y-5">
          <form onSubmit={handleGlobalSearch} className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="relative lg:col-span-2">
              <Search className="h-4 w-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={globalQuery}
                onChange={(e) => setGlobalQuery(e.target.value)}
                placeholder='Search words or "exact phrase"...'
                className="input-field pl-9 py-2 text-xs"
              />
            </div>
            <input
              type="text"
              value={globalSpeaker}
              onChange={(e) => setGlobalSpeaker(e.target.value)}
              placeholder="Filter by speaker name..."
              className="input-field py-2 text-xs"
            />
            <div className="flex gap-2">
              <select
                value={globalLang}
                onChange={(e) => setGlobalLang(e.target.value)}
                className="input-field py-2 text-xs flex-1"
              >
                <option value="all">All languages</option>
                <option value="english">English</option>
                <option value="hindi">Hindi</option>
                <option value="hinglish">Hinglish</option>
                <option value="auto">Auto</option>
              </select>
              <button type="submit" disabled={searchingGlobal} className="btn-primary py-2 px-4 text-xs shrink-0">
                {searchingGlobal ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Search'}
              </button>
            </div>
          </form>

          {searchingGlobal ? (
            <div className="space-y-2.5">
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-16 w-full" />
            </div>
          ) : searchResults.length ? (
            <div className="divide-y divide-white/[0.06]">
              {searchResults.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => {
                    setMode('meetings');
                    selectMeeting({ roomCode: r.roomCode, title: r.meetingTitle }, r.id);
                  }}
                  className="w-full text-left py-3.5 first:pt-0 last:pb-0 hover:bg-white/[0.02] px-2 -mx-2 rounded-xl transition-colors"
                >
                  <div className="flex items-center justify-between gap-3 mb-1">
                    <div className="flex items-center gap-2 min-w-0">
                      <Avatar src={r.speakerAvatar} name={r.speakerName} size="xs" />
                      <span className="text-xs font-medium text-electric-400">{r.speakerName}</span>
                      <span className="text-[11px] text-slate-500">in</span>
                      <span className="text-xs font-medium text-white truncate">{r.meetingTitle}</span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 text-[10px] text-slate-400">
                      <span className="uppercase">{r.language}</span>
                      <span className="font-mono">{formatTimestamp(r.startTime)}</span>
                    </div>
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed pl-8">{r.text}</p>
                </button>
              ))}
            </div>
          ) : (
            <EmptyState
              icon={Search}
              title="Search across all transcripts"
              description='Try searching a keyword, speaker name, or an exact phrase wrapped in quotes.'
            />
          )}
        </div>
      ) : (
        /* Split WhatsApp-style Archive Layout */
        <div className="grid grid-cols-1 lg:grid-cols-[340px_1fr] gap-4 items-start">
          {/* Left sidebar: Meeting list */}
          <aside className="glass-card overflow-hidden flex flex-col max-h-[calc(100vh-12rem)]">
            <div className="p-3 border-b border-white/[0.06] space-y-2.5">
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Search className="h-3.5 w-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search meetings..."
                    className="input-field py-1.5 pl-8 text-xs"
                  />
                </div>
                <button
                  onClick={() => setShowFilters((v) => !v)}
                  className={`btn-secondary py-1.5 px-2.5 text-xs ${showFilters ? 'border-electric-500/40 text-electric-400' : ''}`}
                  title="Toggle filters"
                >
                  <Filter className="h-3.5 w-3.5" />
                </button>
                <button
                  onClick={() => setSort((s) => (s === 'newest' ? 'oldest' : 'newest'))}
                  className="btn-secondary py-1.5 px-2.5 text-xs"
                  title={`Sort: ${sort}`}
                >
                  <ArrowDownUp className="h-3.5 w-3.5" />
                </button>
              </div>

              {showFilters && (
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value)}
                    className="input-field py-1.5 text-[11px]"
                  >
                    <option value="all">All status</option>
                    <option value="completed">Completed</option>
                    <option value="active">Active</option>
                    <option value="scheduled">Scheduled</option>
                  </select>
                  <input
                    type="date"
                    value={dateFrom}
                    onChange={(e) => setDateFrom(e.target.value)}
                    className="input-field py-1.5 text-[11px]"
                  />
                  <input
                    type="text"
                    value={participant}
                    onChange={(e) => setParticipant(e.target.value)}
                    placeholder="Filter by participant..."
                    className="input-field py-1.5 text-[11px] col-span-2"
                  />
                </div>
              )}
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-white/[0.05]">
              {loadingMeetings && meetings.length === 0 ? (
                <div className="p-3 space-y-2.5">
                  <Skeleton className="h-16 w-full" />
                  <Skeleton className="h-16 w-full" />
                  <Skeleton className="h-16 w-full" />
                </div>
              ) : meetings.length === 0 ? (
                <EmptyState
                  icon={MessageSquareText}
                  title="No meetings yet"
                  description="Your completed and scheduled meetings will appear here."
                />
              ) : (
                <>
                  {meetings.map((m) => {
                    const active = (selectedCode || selectedMeeting?.roomCode) === m.roomCode;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => selectMeeting(m)}
                        className={`w-full text-left p-3.5 transition-colors ${
                          active ? 'bg-electric-500/12 border-l-2 border-electric-400' : 'hover:bg-white/[0.03] border-l-2 border-transparent'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <Avatar src={m.hostAvatar} name={m.hostName} size="sm" />
                            <div className="min-w-0">
                              <p className="text-sm font-medium text-white truncate">{m.title}</p>
                              <p className="text-[11px] text-slate-400 truncate">
                                Host: {m.hostName}
                              </p>
                            </div>
                          </div>
                          <span className="text-[10px] text-slate-500 shrink-0">
                            {formatRelativeDate(m.scheduledAt).split(',')[0]}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 mt-2.5">
                          <Badge variant={m.status === 'active' ? 'emerald' : m.status === 'scheduled' ? 'blue' : 'default'}>
                            {m.status}
                          </Badge>
                          {m.hasTranscript && (
                            <Badge variant="blue">{m.transcriptCount} lines</Badge>
                          )}
                          {m.hasSummary && (
                            <Badge variant="violet">
                              <Sparkles className="h-2.5 w-2.5" /> AI
                            </Badge>
                          )}
                          <span className="ml-auto inline-flex items-center gap-1 text-[10px] text-slate-500">
                            <Users className="h-3 w-3" /> {m.participantCount}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                  {hasMore && (
                    <div className="p-3">
                      <button
                        onClick={() => loadMeetings(page + 1, true)}
                        className="btn-secondary w-full py-1.5 text-xs"
                      >
                        Load more
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          </aside>

          {/* Right pane: WhatsApp-style conversation archive */}
          <section className="glass-card flex flex-col min-h-[520px] max-h-[calc(100vh-12rem)] overflow-hidden">
            {!selectedMeeting ? (
              <div className="flex-1 flex items-center justify-center">
                <EmptyState
                  icon={MessageSquareText}
                  title="Select a meeting"
                  description="Choose any meeting from the list to view its speaker-attributed conversation archive."
                />
              </div>
            ) : (
              <>
                <div className="px-5 py-4 border-b border-white/[0.06] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h2 className="text-base font-semibold text-white truncate">
                        {selectedMeeting.title}
                      </h2>
                      <Link
                        to={`/meetings/${selectedMeeting.roomCode}`}
                        className="text-slate-400 hover:text-electric-400 transition-colors"
                        title="Open full meeting details"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                      </Link>
                    </div>
                    <p className="text-[11px] text-slate-400 mt-0.5 flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="h-3 w-3" />
                        {formatRelativeDate(selectedMeeting.scheduledAt)}
                      </span>
                      {selectedMeeting.durationSeconds > 0 && (
                        <span>· {formatDuration(selectedMeeting.durationSeconds)}</span>
                      )}
                      <span className="font-mono text-slate-500">· {selectedMeeting.roomCode}</span>
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      onClick={() => handleExport('pdf')}
                      disabled={Boolean(exporting)}
                      className="btn-secondary py-1.5 px-2.5 text-xs"
                      title="Export PDF"
                    >
                      {exporting === 'pdf' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
                      PDF
                    </button>
                    <button
                      onClick={() => handleExport('txt')}
                      disabled={Boolean(exporting)}
                      className="btn-secondary py-1.5 px-2.5 text-xs"
                      title="Export TXT"
                    >
                      <FileText className="h-3.5 w-3.5" />
                      TXT
                    </button>
                    <button
                      onClick={() => handleExport('json')}
                      disabled={Boolean(exporting)}
                      className="btn-secondary py-1.5 px-2.5 text-xs"
                      title="Export JSON"
                    >
                      <FileJson className="h-3.5 w-3.5" />
                      JSON
                    </button>
                  </div>
                </div>

                {/* Conversation toolbar */}
                <div className="px-4 py-2.5 border-b border-white/[0.06] flex items-center gap-2">
                  <div className="relative flex-1">
                    <Search className="h-3.5 w-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={convoSearch}
                      onChange={(e) => setConvoSearch(e.target.value)}
                      placeholder="Search inside this conversation..."
                      className="input-field py-1.5 pl-8 text-xs"
                    />
                  </div>
                  <button
                    onClick={() => setAutoScroll((v) => !v)}
                    className={`rounded-lg px-2.5 py-1.5 text-[11px] font-medium border transition-colors shrink-0 ${
                      autoScroll
                        ? 'border-electric-500/40 bg-electric-500/15 text-electric-400'
                        : 'border-white/[0.07] text-slate-400 hover:text-white'
                    }`}
                  >
                    Auto-scroll
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto p-5">
                  {loadingTranscript ? (
                    <div className="space-y-3">
                      <Skeleton className="h-14 w-3/4" />
                      <Skeleton className="h-14 w-2/3 ml-auto" />
                      <Skeleton className="h-14 w-3/4" />
                    </div>
                  ) : (
                    <ConversationBubbleList
                      transcripts={transcripts}
                      currentUserId={user?.id}
                      highlightId={highlightId}
                      autoScroll={autoScroll}
                    />
                  )}
                </div>
              </>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
