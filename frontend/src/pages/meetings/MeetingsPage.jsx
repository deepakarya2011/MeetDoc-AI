import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  CalendarClock,
  Copy,
  Keyboard,
  Lock,
  Search,
  Users,
  Video,
  ArrowUpRight,
} from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import { CreateMeetingModal } from '../../components/ui/CreateMeetingModal';
import { EmptyState } from '../../components/ui/EmptyState';
import { JoinMeetingModal } from '../../components/ui/JoinMeetingModal';
import { Skeleton } from '../../components/ui/Skeleton';
import { useToast } from '../../context/ToastContext';
import { meetingService } from '../../services/meetingService';
import { formatDuration, formatRelativeDate } from '../../utils/formatters';

const STATUS_TABS = [
  { key: 'all', label: 'All' },
  { key: 'active', label: 'Active' },
  { key: 'scheduled', label: 'Scheduled' },
  { key: 'completed', label: 'Completed' },
];

export function MeetingsPage() {
  const navigate = useNavigate();
  const { toast } = useToast();

  const [meetings, setMeetings] = useState([]);
  const [status, setStatus] = useState('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [joinOpen, setJoinOpen] = useState(false);

  const loadMeetings = useCallback(async () => {
    setLoading(true);
    try {
      const params = {};
      if (status !== 'all') params.status = status;
      if (search.trim()) params.search = search.trim();
      const res = await meetingService.list(params);
      setMeetings(res.meetings || []);
    } catch (err) {
      toast({ title: 'Could not load meetings', description: err.message, variant: 'error' });
    } finally {
      setLoading(false);
    }
  }, [status, search, toast]);

  useEffect(() => {
    const timer = setTimeout(loadMeetings, 200);
    return () => clearTimeout(timer);
  }, [loadMeetings]);

  const copyInvite = async (url) => {
    try {
      await navigator.clipboard.writeText(url);
      toast({ title: 'Invitation link copied', variant: 'success' });
    } catch {
      toast({ title: 'Copy failed', description: url, variant: 'error' });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-white">Meetings</h1>
          <p className="text-sm text-slate-400 mt-1">
            Manage instant calls, scheduled sessions, invitations, and completed rooms.
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <button onClick={() => setJoinOpen(true)} className="btn-secondary">
            <Keyboard className="h-4 w-4" />
            Join with ID
          </button>
          <button onClick={() => setCreateOpen(true)} className="btn-primary">
            <Video className="h-4 w-4" />
            New Meeting
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3 sm:items-center sm:justify-between">
        <div className="inline-flex rounded-xl bg-obsidian-900/70 border border-white/[0.06] p-1 overflow-x-auto">
          {STATUS_TABS.map((tab) => (
            <button
              key={tab.key}
              onClick={() => setStatus(tab.key)}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                status === tab.key
                  ? 'bg-[#3EC875] text-[#0B1710] font-semibold'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="h-4 w-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search title or meeting ID..."
            className="input-field pl-10 py-2 text-xs"
          />
        </div>
      </div>

      {/* Meeting list */}
      {loading ? (
        <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
          <Skeleton className="h-44 rounded-2xl" />
          <Skeleton className="h-44 rounded-2xl" />
          <Skeleton className="h-44 rounded-2xl" />
        </div>
      ) : meetings.length ? (
        <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {meetings.map((m) => (
            <div key={m.id} className="glass-card p-5 flex flex-col justify-between gap-4 hover:border-white/[0.12] transition-colors">
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <h3 className="text-sm font-semibold text-white truncate">{m.title}</h3>
                    {m.isPrivate && <Lock className="h-3.5 w-3.5 text-slate-500 shrink-0" title="Private room" />}
                  </div>
                  {m.status === 'active' ? (
                    <Badge variant="emerald">Active</Badge>
                  ) : m.status === 'scheduled' ? (
                    <Badge variant="blue">Scheduled</Badge>
                  ) : (
                    <Badge variant="default">Completed</Badge>
                  )}
                </div>

                {m.description && (
                  <p className="text-xs text-slate-400 line-clamp-2 leading-relaxed">{m.description}</p>
                )}

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-400">
                  <span className="inline-flex items-center gap-1">
                    <CalendarClock className="h-3.5 w-3.5 text-slate-500" />
                    {formatRelativeDate(m.scheduledAt)}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Users className="h-3.5 w-3.5 text-slate-500" />
                    {m.participantCount}
                  </span>
                  {m.durationSeconds > 0 && <span>{formatDuration(m.durationSeconds)}</span>}
                </div>

                <div className="flex items-center justify-between rounded-lg bg-obsidian-950/60 border border-white/[0.05] px-2.5 py-1.5">
                  <span className="font-mono text-[11px] text-slate-300">{m.roomCode}</span>
                  <button
                    onClick={() => copyInvite(m.inviteUrl)}
                    className="text-slate-400 hover:text-electric-400 transition-colors"
                    title="Copy invite link"
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <button
                  onClick={() => navigate(`/meetings/${m.roomCode}`)}
                  className="btn-secondary flex-1 py-2 text-xs"
                >
                  Details
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </button>
                {m.status !== 'completed' && (
                  <button
                    onClick={() => navigate(`/room/${m.roomCode}`)}
                    className="btn-primary flex-1 py-2 text-xs"
                  >
                    Join Room
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="glass-card">
          <EmptyState
            icon={Video}
            title="No meetings found"
            description="Create an instant meeting, schedule a session, or adjust your filters."
            action={
              <button onClick={() => setCreateOpen(true)} className="btn-primary py-2 text-xs">
                <Video className="h-3.5 w-3.5" />
                Create Meeting
              </button>
            }
          />
        </div>
      )}

      <CreateMeetingModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={(meeting, mode) => {
          if (mode === 'instant') navigate(`/room/${meeting.roomCode}`);
          else loadMeetings();
        }}
      />

      <JoinMeetingModal
        open={joinOpen}
        onClose={() => setJoinOpen(false)}
        onJoin={(roomCode, inviteToken) =>
          navigate(inviteToken ? `/room/${roomCode}?invite=${encodeURIComponent(inviteToken)}` : `/room/${roomCode}`)
        }
      />
    </div>
  );
}
