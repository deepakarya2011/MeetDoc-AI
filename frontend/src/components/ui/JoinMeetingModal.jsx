import { useState } from 'react';
import { Keyboard, Loader2 } from 'lucide-react';
import { Modal } from './Modal';
import { extractInviteToken, extractRoomCode } from '../../services/meetingService';

export function JoinMeetingModal({ open, onClose, onJoin }) {
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const raw = input.trim();
    if (!raw) return;

    const roomCode = extractRoomCode(raw);
    const inviteToken = extractInviteToken(raw);
    if (!roomCode) return;

    setLoading(true);
    try {
      await onJoin?.(roomCode, inviteToken);
      setInput('');
      onClose?.();
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Join a meeting"
      subtitle="Enter a meeting ID (e.g. abc-defg-hij) or paste a full invitation link."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-xs font-medium text-slate-300 mb-1.5">
            Meeting ID or invitation link
          </label>
          <div className="relative">
            <Keyboard className="h-4 w-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              required
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="abc-defg-hij or https://.../room/..."
              className="input-field pl-10 font-mono text-xs"
              autoFocus
            />
          </div>
        </div>
        <div className="flex justify-end gap-2.5 pt-2">
          <button type="button" onClick={onClose} className="btn-secondary">
            Cancel
          </button>
          <button type="submit" disabled={loading} className="btn-primary">
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            Join Room
          </button>
        </div>
      </form>
    </Modal>
  );
}
