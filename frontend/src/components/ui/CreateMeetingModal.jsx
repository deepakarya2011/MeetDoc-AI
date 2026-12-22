import { useState } from 'react';
import { CalendarClock, Loader2, Lock, Video } from 'lucide-react';
import { Modal } from './Modal';
import { meetingService } from '../../services/meetingService';
import { useToast } from '../../context/ToastContext';

export function CreateMeetingModal({ open, onClose, onCreated }) {
  const { toast } = useToast();
  const [mode, setMode] = useState('instant'); // instant | scheduled
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [scheduledAt, setScheduledAt] = useState(() => {
    const d = new Date(Date.now() + 60 * 60 * 1000);
    d.setMinutes(0, 0, 0);
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  });
  const [isPrivate, setIsPrivate] = useState(false);
  const [inviteText, setInviteText] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const reset = () => {
    setTitle('');
    setDescription('');
    setIsPrivate(false);
    setInviteText('');
    setMode('instant');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const inviteEmails = inviteText
        .split(/[\s,;]+/)
        .map((s) => s.trim())
        .filter((s) => s.includes('@'));

      const payload = {
        title: title.trim(),
        description: description.trim(),
        mode,
        isPrivate,
        inviteEmails,
        ...(mode === 'scheduled' ? { scheduledAt: new Date(scheduledAt).toISOString() } : {}),
      };

      const { meeting } = await meetingService.create(payload);
      toast({
        title: mode === 'instant' ? 'Meeting room ready' : 'Meeting scheduled',
        description: `${meeting.title} · ${meeting.roomCode}`,
        variant: 'success',
      });
      reset();
      onClose?.();
      onCreated?.(meeting, mode);
    } catch (err) {
      toast({ title: 'Could not create meeting', description: err.message, variant: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Create a meeting"
      subtitle="Start an instant HD video call or schedule one for later."
      maxWidth="max-w-lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Mode switcher */}
        <div className="grid grid-cols-2 gap-2 rounded-xl bg-obsidian-950/70 p-1 border border-white/[0.06]">
          <button
            type="button"
            onClick={() => setMode('instant')}
            className={`flex items-center justify-center gap-2 rounded-lg py-2 text-xs font-medium transition-all ${
              mode === 'instant'
                ? 'bg-electric-600 text-white shadow-sm'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Video className="h-3.5 w-3.5" />
            Instant Meeting
          </button>
          <button
            type="button"
            onClick={() => setMode('scheduled')}
            className={`flex items-center justify-center gap-2 rounded-lg py-2 text-xs font-medium transition-all ${
              mode === 'scheduled'
                ? 'bg-violetx-600 text-white shadow-sm'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <CalendarClock className="h-3.5 w-3.5" />
            Schedule Meeting
          </button>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-300 mb-1.5">Meeting title</label>
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Sprint Planning & API Sync"
            className="input-field"
            autoFocus
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-300 mb-1.5">
            Description <span className="text-slate-500">(optional)</span>
          </label>
          <textarea
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Agenda, topics, or goals for this conversation"
            className="input-field resize-none"
          />
        </div>

        {mode === 'scheduled' && (
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Date & time</label>
            <input
              type="datetime-local"
              required
              value={scheduledAt}
              onChange={(e) => setScheduledAt(e.target.value)}
              className="input-field"
            />
          </div>
        )}

        <div>
          <label className="block text-xs font-medium text-slate-300 mb-1.5">
            Invite participants <span className="text-slate-500">(comma-separated emails)</span>
          </label>
          <input
            type="text"
            value={inviteText}
            onChange={(e) => setInviteText(e.target.value)}
            placeholder="harsh@company.com, sneha@company.com"
            className="input-field"
          />
        </div>

        <label className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3.5 py-2.5 cursor-pointer">
          <div className="flex items-center gap-2.5">
            <Lock className="h-4 w-4 text-electric-400" />
            <div>
              <p className="text-xs font-medium text-slate-200">Private room</p>
              <p className="text-[11px] text-slate-400">Require an invitation link or email invite to join</p>
            </div>
          </div>
          <input
            type="checkbox"
            checked={isPrivate}
            onChange={(e) => setIsPrivate(e.target.checked)}
            className="h-4 w-4 rounded accent-electric-500"
          />
        </label>

        <div className="flex justify-end gap-2.5 pt-2">
          <button type="button" onClick={onClose} className="btn-secondary">
            Cancel
          </button>
          <button type="submit" disabled={submitting} className="btn-primary">
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            {mode === 'instant' ? 'Start Meeting' : 'Schedule Meeting'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
