import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  CalendarClock,
  CheckSquare,
  Clock,
  Copy,
  Download,
  FileJson,
  FileText,
  Loader2,
  Lock,
  Mail,
  MessageSquare,
  Send,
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
import { aiService } from '../../services/aiService';
import { historyService } from '../../services/historyService';
import { meetingService } from '../../services/meetingService';
import { transcriptService } from '../../services/transcriptService';
import { formatDuration, formatRelativeDate } from '../../utils/formatters';

const TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'participants', label: 'Participants' },
  { id: 'conversation', label: 'Conversation' },
  { id: 'summary', label: 'AI Summary' },
  { id: 'actions', label: 'Action Items' },
];

export function MeetingDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { toast } = useToast();

  const [activeTab, setActiveTab] = useState('overview');
  const [detail, setDetail] = useState(null);
  const [archive, setArchive] = useState(null);
  const [messages, setMessages] = useState([]);
  const [transcripts, setTranscripts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviting, setInviting] = useState(false);
  const [exporting, setExporting] = useState('');
  const [generatingSummary, setGeneratingSummary] = useState(false);

  const handleGenerateSummary = async (force = false) => {
    setGeneratingSummary(true);
    try {
      await aiService.generateSummary(id, force);
      toast({ title: 'AI summary generated', variant: 'success' });
      load();
    } catch (err) {
      toast({ title: 'Summary failed', description: err.message, variant: 'error' });
    } finally {
      setGeneratingSummary(false);
    }
  };

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [detailRes, archiveRes, msgRes, transRes] = await Promise.all([
        meetingService.getDetail(id),
        historyService.getArchive(id),
        meetingService.getMessages(id),
        transcriptService.list(id, { limit: 200 }),
      ]);
      setDetail(detailRes);
      setArchive(archiveRes);
      setMessages(msgRes.messages || []);
      setTranscripts(transRes.transcripts || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const copyInvite = async () => {
    if (!detail?.meeting?.inviteUrl) return;
    await navigator.clipboard.writeText(detail.meeting.inviteUrl);
    toast({ title: 'Invitation link copied', variant: 'success' });
  };

  const handleInvite = async (e) => {
    e.preventDefault();
    if (!inviteEmail.trim()) return;
    setInviting(true);
    try {
      await meetingService.invite(id, inviteEmail.trim());
      setInviteEmail('');
      toast({ title: 'Invitation saved', description: 'Share the invite link so they can join.', variant: 'success' });
      load();
    } catch (err) {
      toast({ title: 'Could not invite', description: err.message, variant: 'error' });
    } finally {
      setInviting(false);
    }
  };

  const handleExport = async (format) => {
    setExporting(format);
    try {
      await historyService.exportTranscript(id, format);
      toast({ title: `Exported ${format.toUpperCase()} transcript`, variant: 'success' });
    } catch (err) {
      toast({ title: 'Export failed', description: err.message, variant: 'error' });
    } finally {
      setExporting('');
    }
  };

  if (loading) {
    return (
      <div className="space-y-4 max-w-5xl">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-44 w-full rounded-2xl" />
        <Skeleton className="h-64 w-full rounded-2xl" />
      </div>
    );
  }

  if (error || !detail?.meeting) {
    return (
      <div className="glass-card p-8 text-center max-w-lg mx-auto space-y-4">
        <p className="text-sm text-rose-300">{error || 'Meeting not found.'}</p>
        <Link to="/meetings" className="btn-secondary inline-flex">
          <ArrowLeft className="h-4 w-4" />
          Back to Meetings
        </Link>
      </div>
    );
  }

  const { meeting, participants = [], invitations = [] } = detail;
  const aiSummary = archive?.aiSummary || null;
  const actionItems = archive?.actionItems || [];

  return (
    <div className="max-w-5xl space-y-6">
      {/* Top action bar */}
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <Link
          to="/history"
          className="inline-flex items-center gap-1.5 text-sm text-slate-400 hover:text-white transition-colors"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to History
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <button onClick={() => handleExport('pdf')} disabled={Boolean(exporting)} className="btn-secondary py-2 px-3 text-xs">
            {exporting === 'pdf' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
            PDF
          </button>
          <button onClick={() => handleExport('txt')} disabled={Boolean(exporting)} className="btn-secondary py-2 px-3 text-xs">
            <FileText className="h-3.5 w-3.5" />
            TXT
          </button>
          <button onClick={() => handleExport('json')} disabled={Boolean(exporting)} className="btn-secondary py-2 px-3 text-xs">
            <FileJson className="h-3.5 w-3.5" />
            JSON
          </button>
          <button onClick={copyInvite} className="btn-secondary py-2 px-3 text-xs">
            <Copy className="h-3.5 w-3.5" />
            Invite Link
          </button>
          {meeting.status !== 'completed' && (
            <button onClick={() => navigate(`/room/${meeting.roomCode}`)} className="btn-primary py-2 text-xs">
              <Video className="h-3.5 w-3.5" />
              Join Meeting
            </button>
          )}
        </div>
      </div>

      {/* Header card */}
      <section className="glass-card p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-2xl font-semibold text-white tracking-tight">{meeting.title}</h1>
              <Badge variant={meeting.status === 'active' ? 'emerald' : meeting.status === 'scheduled' ? 'blue' : 'default'}>
                {meeting.status}
              </Badge>
              {meeting.isPrivate && (
                <Badge variant="violet">
                  <Lock className="h-3 w-3" /> Private
                </Badge>
              )}
            </div>
            {meeting.description && (
              <p className="text-sm text-slate-400 mt-2 max-w-2xl leading-relaxed">{meeting.description}</p>
            )}
          </div>
          <div className="rounded-xl bg-obsidian-950/70 border border-white/[0.06] px-3.5 py-2 text-right">
            <p className="text-[10px] uppercase tracking-wider text-slate-500">Meeting ID</p>
            <p className="font-mono text-sm text-white">{meeting.roomCode}</p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-white/[0.06]">
          <div className="flex items-center gap-2.5 text-xs text-slate-300">
            <CalendarClock className="h-4 w-4 text-electric-400 shrink-0" />
            <div>
              <p className="text-[10px] text-slate-500">Date</p>
              <p>{formatRelativeDate(meeting.scheduledAt)}</p>
            </div>
          </div>
          <div className="flex items-center gap-2.5 text-xs text-slate-300">
            <Clock className="h-4 w-4 text-violetx-400 shrink-0" />
            <div>
              <p className="text-[10px] text-slate-500">Duration</p>
              <p>{meeting.durationSeconds ? formatDuration(meeting.durationSeconds) : 'Not ended'}</p>
            </div>
          </div>
          <div className="flex items-center gap-2.5 text-xs text-slate-300">
            <Users className="h-4 w-4 text-emerald-400 shrink-0" />
            <div>
              <p className="text-[10px] text-slate-500">Participants</p>
              <p>{participants.length}</p>
            </div>
          </div>
          <div className="flex items-center gap-2.5 text-xs text-slate-300">
            <MessageSquare className="h-4 w-4 text-amber-400 shrink-0" />
            <div>
              <p className="text-[10px] text-slate-500">Transcript Lines</p>
              <p>{transcripts.length}</p>
            </div>
          </div>
        </div>
      </section>

      {/* Tabs */}
      <div className="inline-flex flex-wrap gap-1 rounded-xl bg-obsidian-900/70 border border-white/[0.06] p-1">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors ${
              activeTab === tab.id
                ? 'bg-[#3EC875] text-[#0B1710] font-semibold'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      {activeTab === 'overview' && (
        <div className="grid lg:grid-cols-2 gap-5">
          <section className="glass-card p-5 space-y-3">
            <h2 className="text-base font-semibold text-white">Quick Summary</h2>
            {aiSummary ? (
              <p className="text-sm text-slate-300 leading-relaxed">{aiSummary.shortSummary}</p>
            ) : (
              <EmptyState
                icon={Sparkles}
                title="AI summary not generated yet"
                description="AI meeting summaries and grounded Q&A will be generated in Phase 5."
              />
            )}
          </section>

          <section className="glass-card p-5 space-y-4">
            <h2 className="text-base font-semibold text-white">In-Room Chat ({messages.length})</h2>
            {messages.length ? (
              <div className="space-y-3 max-h-72 overflow-y-auto pr-1">
                {messages.map((msg) => (
                  <div key={msg.id} className="flex items-start gap-2.5">
                    <Avatar src={msg.senderAvatar} name={msg.senderName} size="xs" className="mt-0.5" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline gap-2">
                        <span className="text-xs font-medium text-white">{msg.senderName}</span>
                        <span className="text-[10px] text-slate-500">
                          {new Date(msg.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </div>
                      <p className="text-xs text-slate-300 mt-0.5 leading-relaxed">{msg.text}</p>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-500 py-6 text-center">No chat messages recorded.</p>
            )}
          </section>
        </div>
      )}

      {activeTab === 'participants' && (
        <section className="glass-card p-5 space-y-4">
          <h2 className="text-base font-semibold text-white">Participants ({participants.length})</h2>
          <div className="divide-y divide-white/[0.06]">
            {participants.map((p) => (
              <div key={p.id} className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar src={p.avatarUrl} name={p.name} size="sm" />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-white truncate">{p.name}</p>
                    <p className="text-[11px] text-slate-400 truncate">{p.email}</p>
                  </div>
                </div>
                <Badge variant={p.role === 'host' ? 'blue' : 'default'}>{p.role}</Badge>
              </div>
            ))}
          </div>

          {meeting.isHost && (
            <div className="pt-4 border-t border-white/[0.06] space-y-3">
              <p className="text-xs font-medium text-slate-300">Invite by email</p>
              <form onSubmit={handleInvite} className="flex gap-2 max-w-md">
                <div className="relative flex-1">
                  <Mail className="h-3.5 w-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    required
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                    placeholder="teammate@company.com"
                    className="input-field pl-9 py-2 text-xs"
                  />
                </div>
                <button type="submit" disabled={inviting} className="btn-primary py-2 px-3 text-xs">
                  {inviting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                  Invite
                </button>
              </form>
              {invitations.length > 0 && (
                <div className="space-y-1.5 max-w-md">
                  {invitations.map((inv) => (
                    <div key={inv.id} className="flex items-center justify-between text-[11px] text-slate-400">
                      <span className="truncate">{inv.email}</span>
                      <Badge variant={inv.status === 'accepted' ? 'emerald' : 'default'}>{inv.status}</Badge>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {activeTab === 'conversation' && (
        <section className="glass-card p-5 sm:p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold text-white">Speaker-Attributed Transcript</h2>
            <span className="text-xs text-slate-400">{transcripts.length} lines</span>
          </div>
          <ConversationBubbleList
            transcripts={transcripts}
            currentUserId={user?.id}
          />
        </section>
      )}

      {activeTab === 'summary' && (
        <section className="glass-card p-6">
          {aiSummary ? (
            <div className="space-y-5">
              <div>
                <h3 className="text-sm font-semibold text-white mb-1.5">Short Summary</h3>
                <p className="text-sm text-slate-300 leading-relaxed">{aiSummary.shortSummary}</p>
              </div>
              {aiSummary.detailedSummary && (
                <div>
                  <h3 className="text-sm font-semibold text-white mb-1.5">Detailed Summary</h3>
                  <p className="text-sm text-slate-300 leading-relaxed whitespace-pre-line">{aiSummary.detailedSummary}</p>
                </div>
              )}
              {aiSummary.keyDecisions?.length > 0 && (
                <div>
                  <h3 className="text-sm font-semibold text-white mb-2">Key Decisions</h3>
                  <ul className="space-y-1.5">
                    {aiSummary.keyDecisions.map((d, i) => (
                      <li key={i} className="text-xs text-slate-300 rounded-lg bg-white/[0.03] border border-white/[0.05] px-3 py-2">
                        {d}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          ) : (
            <EmptyState
              icon={Sparkles}
              title="No AI summary yet"
              description="Analyze this meeting transcript with Gemini to extract summaries, decisions, highlights, and action items."
              action={
                <button
                  onClick={() => handleGenerateSummary(false)}
                  disabled={generatingSummary}
                  className="btn-primary py-2 text-xs"
                >
                  {generatingSummary ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                  Generate AI Summary
                </button>
              }
            />
          )}
        </section>
      )}

      {activeTab === 'actions' && (
        <section className="glass-card p-6">
          {actionItems.length ? (
            <div className="divide-y divide-white/[0.06]">
              {actionItems.map((item) => (
                <div key={item.id} className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm text-white">{item.title}</p>
                    <p className="text-[11px] text-slate-400">
                      {item.assigneeName ? `Owner: ${item.assigneeName}` : 'Unassigned'}
                      {item.dueDate ? ` · Due ${new Date(item.dueDate).toLocaleDateString()}` : ''}
                    </p>
                  </div>
                  <Badge variant={item.status === 'done' ? 'emerald' : 'amber'}>{item.status}</Badge>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState
              icon={CheckSquare}
              title="No action items extracted yet"
              description="AI-extracted tasks, owners, and deadlines will appear here after Phase 5 summary generation."
            />
          )}
        </section>
      )}
    </div>
  );
}
