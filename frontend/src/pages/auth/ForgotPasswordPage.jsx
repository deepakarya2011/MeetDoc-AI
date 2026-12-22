import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, KeyRound, Loader2, Lock, Mail } from 'lucide-react';
import { AuthLayout } from '../../components/layout/AuthLayout';
import { authService } from '../../services/authService';
import { useToast } from '../../context/ToastContext';

export function ForgotPasswordPage() {
  const [step, setStep] = useState('request'); // request | reset | done
  const [email, setEmail] = useState('');
  const [token, setToken] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [devToken, setDevToken] = useState('');
  const { toast } = useToast();

  const handleRequest = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data = await authService.forgotPassword(email);
      if (data.devResetToken) {
        setDevToken(data.devResetToken);
        setToken(data.devResetToken);
      }
      setStep('reset');
      toast({ title: 'Reset instructions sent', variant: 'info' });
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleReset = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await authService.resetPassword({ token, password });
      setStep('done');
      toast({ title: 'Password updated successfully', variant: 'success' });
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout
      title={step === 'done' ? 'Password reset' : 'Reset your password'}
      subtitle={
        step === 'request'
          ? 'Enter your account email and we will generate a reset token.'
          : step === 'reset'
          ? 'Enter the reset token and choose a new password.'
          : 'You can now sign in with your updated password.'
      }
      footer={
        <Link to="/login" className="inline-flex items-center gap-1.5 text-slate-400 hover:text-white transition-colors">
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to sign in
        </Link>
      }
    >
      {error && (
        <div className="mb-4 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-300">
          {error}
        </div>
      )}

      {step === 'request' && (
        <form onSubmit={handleRequest} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Email address</label>
            <div className="relative">
              <Mail className="h-4 w-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.com"
                className="input-field pl-10"
              />
            </div>
          </div>
          <button type="submit" disabled={loading} className="btn-primary w-full py-2.5">
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            Send reset link
          </button>
        </form>
      )}

      {step === 'reset' && (
        <form onSubmit={handleReset} className="space-y-4">
          {devToken && (
            <div className="rounded-xl border border-electric-500/25 bg-electric-500/10 p-3 text-xs text-electric-200 leading-relaxed">
              <span className="font-semibold">Dev mode:</span> Email delivery is disabled locally. The reset token has been pre-filled below.
            </div>
          )}
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Reset token</label>
            <div className="relative">
              <KeyRound className="h-4 w-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                required
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder="Paste reset token"
                className="input-field pl-10 font-mono text-xs"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">New password</label>
            <div className="relative">
              <Lock className="h-4 w-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 8 characters"
                className="input-field pl-10"
              />
            </div>
          </div>
          <button type="submit" disabled={loading} className="btn-primary w-full py-2.5">
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            Update password
          </button>
        </form>
      )}

      {step === 'done' && (
        <div className="text-center space-y-5 py-2">
          <div className="mx-auto h-12 w-12 rounded-2xl bg-emerald-500/12 border border-emerald-500/25 flex items-center justify-center text-emerald-400">
            <CheckCircle2 className="h-6 w-6" />
          </div>
          <p className="text-sm text-slate-300">
            Your password has been updated. Use it next time you log in to MeetDoc AI.
          </p>
          <Link to="/login" className="btn-primary w-full justify-center">
            Go to sign in
          </Link>
        </div>
      )}
    </AuthLayout>
  );
}
