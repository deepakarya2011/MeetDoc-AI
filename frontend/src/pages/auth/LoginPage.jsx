import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Loader2, Lock, Mail, User } from 'lucide-react';
import { AuthLayout } from '../../components/layout/AuthLayout';
import { GoogleAuthButton } from '../../components/ui/GoogleAuthButton';
import { Modal } from '../../components/ui/Modal';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';

export function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [guestOpen, setGuestOpen] = useState(false);
  const [guestName, setGuestName] = useState('');
  const [guestSubmitting, setGuestSubmitting] = useState(false);

  const { login, guestLogin } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const rawFrom = location.state?.from?.pathname || '/dashboard';
  // Prevent open redirects by allowing only internal single-slash paths
  const from = rawFrom.startsWith('/') && !rawFrom.startsWith('//') ? rawFrom : '/dashboard';
  const rawSearch = location.state?.from?.search || '';

  const handleGuestSubmit = async (e) => {
    e.preventDefault();
    const cleaned = guestName.trim();
    if (cleaned.length < 2) return;
    setGuestSubmitting(true);
    try {
      await guestLogin(cleaned);
      setGuestOpen(false);
      toast({ title: `Joined as guest: ${cleaned}`, variant: 'success' });
      // If visitor was trying to open a specific meeting room invite link, take them right there
      if (from.startsWith('/room/')) {
        navigate(`${from}${rawSearch}`, { replace: true });
      } else {
        navigate('/guest', { replace: true });
      }
    } catch (err) {
      toast({ title: 'Guest login failed', description: err.message, variant: 'error' });
    } finally {
      setGuestSubmitting(false);
    }
  };

  const handleSuccess = (user) => {
    navigate(user.profileCompleted ? from : '/setup-profile', { replace: true });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const user = await login({ email, password });
      toast({ title: `Welcome back, ${user.name}`, variant: 'success' });
      handleSuccess(user);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout
      title="Welcome back"
      subtitle="Sign in to your MeetDoc AI workspace"
      footer={
        <>
          Don&apos;t have an account?{' '}
          <Link to="/signup" className="text-electric-400 hover:text-electric-300 font-medium">
            Create one
          </Link>
        </>
      }
    >
      <div className="space-y-5">
        <GoogleAuthButton onSuccess={handleSuccess} disabled={submitting} />

        <div className="relative">
          <div className="absolute inset-0 flex items-center">
            <div className="w-full border-t border-white/[0.08]" />
          </div>
          <div className="relative flex justify-center text-xs">
            <span className="bg-obsidian-900 px-3 text-slate-500">or continue with email</span>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-300">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Email address</label>
            <div className="relative">
              <Mail className="h-4 w-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.com"
                className="input-field pl-10"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-medium text-slate-300">Password</label>
              <Link
                to="/forgot-password"
                className="text-xs text-electric-400 hover:text-electric-300 transition-colors"
              >
                Forgot password?
              </Link>
            </div>
            <div className="relative">
              <Lock className="h-4 w-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="input-field pl-10 pr-10"
              />
              <button
                type="button"
                onClick={() => setShowPassword((s) => !s)}
                className="text-slate-500 hover:text-slate-300 absolute right-3 top-1/2 -translate-y-1/2"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <button type="submit" disabled={submitting} className="btn-primary w-full py-2.5">
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            Sign in
          </button>
        </form>

        <div className="pt-1 border-t border-white/[0.06]">
          <button
            type="button"
            onClick={() => setGuestOpen(true)}
            className="btn-secondary w-full py-2.5 mt-3"
          >
            <User className="h-4 w-4 text-electric-400" />
            Continue as Guest
          </button>
        </div>
      </div>

      <Modal
        open={guestOpen}
        onClose={() => setGuestOpen(false)}
        title="Continue as Guest"
        subtitle="Enter the display name participants will see in the meeting."
      >
        <form onSubmit={handleGuestSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Display name</label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={40}
              value={guestName}
              onChange={(e) => setGuestName(e.target.value)}
              placeholder="e.g. Rohan Verma"
              className="input-field"
              autoFocus
            />
          </div>
          <p className="text-[11px] text-slate-400 leading-relaxed">
            Guest sessions last 2 hours and allow joining invited meetings with video, chat, and live transcription.
          </p>
          <div className="flex justify-end gap-2 pt-1">
            <button type="button" onClick={() => setGuestOpen(false)} className="btn-secondary text-xs">
              Cancel
            </button>
            <button type="submit" disabled={guestSubmitting} className="btn-primary text-xs">
              {guestSubmitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Continue
            </button>
          </div>
        </form>
      </Modal>
    </AuthLayout>
  );
}
