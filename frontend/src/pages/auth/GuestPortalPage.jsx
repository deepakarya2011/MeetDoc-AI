import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, Keyboard, LogOut, UserPlus, Video } from 'lucide-react';
import { Avatar } from '../../components/ui/Avatar';
import { Badge } from '../../components/ui/Badge';
import { BrandLogo } from '../../components/ui/BrandLogo';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { extractInviteToken, extractRoomCode } from '../../services/meetingService';

export function GuestPortalPage() {
  const { user, logout } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [meetingInput, setMeetingInput] = useState('');

  useEffect(() => {
    if (location.state?.blockedFrom) {
      toast({
        title: 'Account required',
        description: 'Dashboard, Meeting History, AI Assistant, and Settings require a registered account.',
        variant: 'info',
      });
    }
  }, [location.state, toast]);

  const handleJoin = (e) => {
    e.preventDefault();
    const raw = meetingInput.trim();
    if (!raw) return;
    const roomCode = extractRoomCode(raw);
    const inviteToken = extractInviteToken(raw);
    if (!roomCode) return;
    navigate(
      inviteToken
        ? `/room/${roomCode}?invite=${encodeURIComponent(inviteToken)}`
        : `/room/${roomCode}`
    );
  };

  const handleExit = async () => {
    await logout();
    toast({ title: 'Guest session ended', variant: 'info' });
    navigate('/login', { replace: true });
  };

  return (
    <div className="min-h-screen w-full bg-[#0B0E15] flex flex-col">
      <div className="w-full min-h-screen flex flex-col">
      <header className="h-16 px-5 sm:px-8 border-b border-white/[0.06] bg-[#10141D] flex items-center justify-between gap-4">
        <BrandLogo />
        <div className="flex items-center gap-3">
          <div className="hidden sm:flex items-center gap-2.5 rounded-xl bg-white/[0.03] border border-white/[0.06] px-3 py-1.5">
            <Avatar name={user?.name} size="xs" />
            <span className="text-xs font-medium text-white">{user?.name}</span>
            <Badge variant="amber">Guest</Badge>
          </div>
          <button onClick={handleExit} className="btn-secondary py-1.5 px-3 text-xs">
            <LogOut className="h-3.5 w-3.5" />
            Exit Guest Session
          </button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-6">
        <div className="w-full max-w-md space-y-5">
          <div className="glass-surface rounded-2xl p-7 space-y-5">
            <div className="space-y-2 text-center">
              <div className="inline-flex items-center gap-2">
                <Badge variant="amber">Guest Session · 2h</Badge>
              </div>
              <h1 className="text-2xl font-semibold text-white tracking-tight">
                Welcome, {user?.name}
              </h1>
              <p className="text-xs text-slate-400 leading-relaxed">
                Enter a meeting ID or paste your invitation link to join a live video call with chat and transcription.
              </p>
            </div>

            <form onSubmit={handleJoin} className="space-y-3.5">
              <div className="relative">
                <Keyboard className="h-4 w-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  required
                  value={meetingInput}
                  onChange={(e) => setMeetingInput(e.target.value)}
                  placeholder="abc-defg-hij or full invite link"
                  className="input-field pl-10 font-mono text-xs"
                  autoFocus
                />
              </div>
              <button type="submit" className="btn-primary w-full py-2.5 text-sm">
                <Video className="h-4 w-4" />
                Join Meeting
              </button>
            </form>

            <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3.5 flex items-start gap-2.5 text-[11px] text-slate-400 leading-relaxed">
              <AlertCircle className="h-4 w-4 text-electric-400 shrink-0 mt-0.5" />
              <span>
                Guest sessions expire automatically after 2 hours and cannot access dashboards, meeting archives, or AI summaries.
              </span>
            </div>
          </div>

          <div className="text-center text-xs text-slate-400">
            Want to host meetings and save transcripts?{' '}
            <Link
              to="/signup"
              onClick={() => logout()}
              className="inline-flex items-center gap-1 text-electric-400 hover:text-electric-300 font-medium"
            >
              <UserPlus className="h-3.5 w-3.5" />
              Create an account
            </Link>
          </div>
        </div>
      </main>
      </div>
    </div>
  );
}
