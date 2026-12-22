import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  CalendarClock,
  CheckSquare,
  Clock,
  FileText,
  Keyboard,
  RefreshCw,
  Sparkles,
  Users,
  Video,
  ArrowRight,
  AlertCircle,
} from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import { CreateMeetingModal } from '../../components/ui/CreateMeetingModal';
import { EmptyState } from '../../components/ui/EmptyState';
import { JoinMeetingModal } from '../../components/ui/JoinMeetingModal';
import { Skeleton } from '../../components/ui/Skeleton';
import { useAuth } from '../../context/AuthContext';
import { authService } from '../../services/authService';
import { formatDuration, formatRelativeDate, formatTimestamp } from '../../utils/formatters';

function getGreeting() {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export function DashboardPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [joinOpen, setJoinOpen] = useState(false);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await authService.getDashboardOverview();
      setData(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  useEffect(() => {
    if (searchParams.get('action') === 'new-meeting') {
      setCreateOpen(true);
      searchParams.delete('action');
      setSearchParams(searchParams, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const handleMeetingCreated = (meeting, mode) => {
    if (mode === 'instant') {
      navigate(`/room/${meeting.roomCode}`);
    } else {
      loadDashboard();
    }
  };

  const handleJoin = (roomCode, inviteToken) => {
    navigate(inviteToken ? `/room/${roomCode}?invite=${encodeURIComponent(inviteToken)}` : `/room/${roomCode}`);
  };

  const stats = data?.stats || {
    totalMeetings: 0,
    totalMinutes: 0,
    transcriptsCount: 0,
    pendingActionItems: 0,
  };

  const statCards = [
    {
      label: 'Total Meetings',
      value: stats.totalMeetings,
      icon: Video,
      accent: 'text-electric-400 bg-electric-500/10 border-electric-500/20',
    },
    {
      label: 'Minutes Recorded',
      value: stats.totalMinutes,
      icon: Clock,
      accent: 'text-violetx-400 bg-violetx-500/10 border-violetx-500/20',
    },
    {
      label: 'Saved Transcripts',
      value: stats.transcriptsCount,
      icon: FileText,
      accent: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20',
    },
    {
      label: 'Open Action Items',
      value: stats.pendingActionItems,
      icon: CheckSquare,
      accent: 'text-amber-400 bg-amber-500/10 border-amber-500/20',
    },
  ];

  const firstName = user?.name?.split(' ')[0] || 'there';

  return (
    <div className="space-y-6">
      {/* Welcome header */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-electric-400/90 mb-1">
            Workspace Overview
          </p>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-white">
            {getGreeting()}, {firstName}
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Every Conversation Matters. Every Detail Remembered.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button onClick={() => setJoinOpen(true)} className="btn-secondary">
            <Keyboard className="h-4 w-4" />
            Join Meeting
          </button>
          <button onClick={() => setCreateOpen(true)} className="btn-primary">
            <Video className="h-4 w-4" />
            Create Meeting
          </button>
        </div>
      </div>

      {/* Error banner */}
      {error && (
        <div className="glass-card border-rose-500/25 bg-rose-500/[0.06] px-4 py-3.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 text-sm text-rose-200">
            <AlertCircle className="h-4 w-4 text-rose-400 shrink-0" />
            <span>{error}</span>
          </div>
          <button onClick={loadDashboard} className="btn-secondary py-1.5 px-3 text-xs shrink-0">
            <RefreshCw className="h-3.5 w-3.5" />
            Retry
          </button>
        </div>
      )}

      {/* Statistics grid */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
        {statCards.map((card, i) => (
          <motion.div
            key={card.label}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.24, delay: i * 0.04 }}
            className="glass-card p-4 sm:p-5 flex flex-col justify-between gap-3"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-400">{card.label}</span>
              <div className={`h-8 w-8 rounded-lg border flex items-center justify-center ${card.accent}`}>
                <card.icon className="h-4 w-4" />
              </div>
            </div>
            {loading ? (
              <Skeleton className="h-8 w-16" />
            ) : (
              <p className="text-2xl sm:text-3xl font-semibold tracking-tight text-white tabular-nums">
                {card.value}
              </p>
            )}
          </motion.div>
        ))}
      </section>

      {/* Main 2-column content */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
        <div className="xl:col-span-2 space-y-5">
          {/* Upcoming & Active Meetings */}
          <section className="glass-card p-5 sm:p-6">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2.5">
                <CalendarClock className="h-4 w-4 text-electric-400" />
                <h2 className="text-base font-semibold text-white">Upcoming & Active Meetings</h2>
              </div>
              <button
                onClick={() => navigate('/meetings')}
                className="inline-flex items-center gap-1 text-xs font-medium text-electric-400 hover:text-electric-300 transition-colors"
              >
                All meetings
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            {loading ? (
              <div className="space-y-3">
                <Skeleton className="h-16 w-full" />
                <Skeleton className="h-16 w-full" />
              </div>
            ) : data?.upcomingMeetings?.length ? (
              <div className="divide-y divide-white/[0.06]">
                {data.upcomingMeetings.map((m) => (
                  <div
                    key={m.id}
                    className="py-3.5 first:pt-0 last:pb-0 flex items-center justify-between gap-4"
                  >
                    <button
                      type="button"
                      onClick={() => navigate(`/meetings/${m.roomCode}`)}
                      className="min-w-0 text-left group"
                    >
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-medium text-white truncate group-hover:text-electric-400 transition-colors">
                          {m.title}
                        </p>
                        {m.status === 'active' ? (
                          <Badge variant="emerald">Active</Badge>
                        ) : (
                          <Badge variant="blue">Scheduled</Badge>
                        )}
                      </div>
                      <p className="text-xs text-slate-400 mt-0.5 flex flex-wrap items-center gap-2">
                        <span>{formatRelativeDate(m.scheduledAt)}</span>
                        <span>·</span>
                        <span>Host: {m.hostName}</span>
                        <span>·</span>
                        <span className="font-mono text-slate-500">{m.roomCode}</span>
                      </p>
                    </button>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        onClick={() => navigate(`/room/${m.roomCode}`)}
                        className={m.status === 'active' ? 'btn-primary py-1.5 px-3 text-xs' : 'btn-secondary py-1.5 px-3 text-xs'}
                      >
                        Join
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState
                icon={CalendarClock}
                title="No upcoming meetings"
                description="Start an instant meeting or schedule one with your team."
                action={
                  <button onClick={() => setCreateOpen(true)} className="btn-primary py-2 text-xs">
                    <Video className="h-3.5 w-3.5" />
                    Create your first meeting
                  </button>
                }
              />
            )}
          </section>

          {/* Recent Meetings */}
          <section className="glass-card p-5 sm:p-6">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2.5">
                <Users className="h-4 w-4 text-violetx-400" />
                <h2 className="text-base font-semibold text-white">Recent Meetings</h2>
              </div>
              <button
                onClick={() => navigate('/meetings')}
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-400 hover:text-white transition-colors"
              >
                View all
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            {loading ? (
              <div className="space-y-3">
                <Skeleton className="h-14 w-full" />
                <Skeleton className="h-14 w-full" />
              </div>
            ) : data?.recentMeetings?.length ? (
              <div className="divide-y divide-white/[0.06]">
                {data.recentMeetings.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => navigate(`/meetings/${m.roomCode}`)}
                    className="w-full text-left py-3.5 first:pt-0 last:pb-0 flex items-center justify-between gap-4 group"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-white truncate group-hover:text-electric-400 transition-colors">
                        {m.title}
                      </p>
                      <p className="text-xs text-slate-400 mt-0.5">
                        {formatRelativeDate(m.endedAt || m.scheduledAt)} · {formatDuration(m.durationSeconds)} · {m.participantCount} participants · Host: {m.hostName}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <Badge variant="default">Completed</Badge>
                      {m.hasSummary && <Badge variant="violet">AI Summary</Badge>}
                    </div>
                  </button>
                ))}
              </div>
            ) : (
              <EmptyState
                icon={Video}
                title="No completed meetings yet"
                description="Once a meeting ends, its duration, participants, chat history, and AI summary will appear here."
              />
            )}
          </section>
        </div>

        {/* Right: AI Insights + Recent Transcripts */}
        <div className="space-y-5">
          <section className="glass-card p-5 sm:p-6">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2.5">
                <Sparkles className="h-4 w-4 text-electric-400" />
                <h2 className="text-base font-semibold text-white">AI Insights</h2>
              </div>
              <Badge variant="blue">Gemini</Badge>
            </div>

            {loading ? (
              <div className="space-y-2.5">
                <Skeleton className="h-20 w-full" />
                <Skeleton className="h-20 w-full" />
              </div>
            ) : data?.aiInsights?.length ? (
              <div className="space-y-3">
                {data.aiInsights.map((insight) => (
                  <div
                    key={insight.id}
                    className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3.5"
                  >
                    <p className="text-xs text-slate-300 leading-relaxed line-clamp-3">
                      {insight.shortSummary}
                    </p>
                    {insight.keyDecisions?.[0] && (
                      <p className="text-[11px] text-electric-400 mt-2 truncate">
                        Decision: {insight.keyDecisions[0]}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState
                icon={Sparkles}
                title="AI insights waiting"
                description="After your meetings are transcribed, key decisions, highlights, and action items appear automatically."
              />
            )}
          </section>

          <section className="glass-card p-5 sm:p-6">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2.5">
                <FileText className="h-4 w-4 text-emerald-400" />
                <h2 className="text-base font-semibold text-white">Recent Transcripts</h2>
              </div>
            </div>

            {loading ? (
              <div className="space-y-2.5">
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
              </div>
            ) : data?.recentTranscripts?.length ? (
              <div className="space-y-3">
                {data.recentTranscripts.map((t) => (
                  <div key={t.id} className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3">
                    <div className="flex items-center justify-between text-[11px] mb-1">
                      <span className="font-medium text-electric-400">{t.speakerName}</span>
                      <span className="font-mono text-slate-500">{formatTimestamp(t.timestamp)}</span>
                    </div>
                    <p className="text-xs text-slate-300 leading-relaxed line-clamp-2">{t.text}</p>
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState
                icon={FileText}
                title="No transcript lines yet"
                description="Live multilingual speech-to-text (English, Hindi, Hinglish) arrives in Phase 3."
              />
            )}
          </section>
        </div>
      </div>

      <CreateMeetingModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={handleMeetingCreated}
      />

      <JoinMeetingModal
        open={joinOpen}
        onClose={() => setJoinOpen(false)}
        onJoin={handleJoin}
      />
    </div>
  );
}
