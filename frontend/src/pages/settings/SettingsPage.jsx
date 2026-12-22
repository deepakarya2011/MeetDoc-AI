import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Camera, Loader2, Save, Trash2 } from 'lucide-react';
import { Avatar } from '../../components/ui/Avatar';
import { Modal } from '../../components/ui/Modal';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { authService } from '../../services/authService';

export function SettingsPage() {
  const { user, updateUser, logout } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const fileRef = useRef(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmEmail, setConfirmEmail] = useState('');

  const handleDeleteAccount = async () => {
    setDeleting(true);
    try {
      await authService.deleteAccount();
      await logout().catch(() => {});
      toast({ title: 'Account deleted', description: 'Your account and hosted data were removed.', variant: 'info' });
      navigate('/login', { replace: true });
    } catch (err) {
      toast({ title: 'Deletion failed', description: err.message, variant: 'error' });
    } finally {
      setDeleting(false);
      setDeleteOpen(false);
    }
  };

  const [name, setName] = useState(user?.name || '');
  const [jobTitle, setJobTitle] = useState(user?.jobTitle || '');
  const [organization, setOrganization] = useState(user?.organization || '');
  const [bio, setBio] = useState(user?.bio || '');
  const [preferredLanguage, setPreferredLanguage] = useState(user?.preferredLanguage || 'auto');
  const [settings, setSettings] = useState({
    defaultMicOn: user?.settings?.defaultMicOn ?? true,
    defaultCameraOn: user?.settings?.defaultCameraOn ?? true,
    autoTranscribe: user?.settings?.autoTranscribe ?? true,
    emailSummaries: user?.settings?.emailSummaries ?? true,
  });
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);

  const handleAvatarChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const data = await authService.uploadAvatar(file);
      updateUser(data.user);
      toast({ title: 'Profile picture updated', variant: 'success' });
    } catch (err) {
      toast({ title: 'Upload failed', description: err.message, variant: 'error' });
    } finally {
      setUploading(false);
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const data = await authService.updateProfile({
        name,
        jobTitle,
        organization,
        bio,
        preferredLanguage,
        settings,
      });
      updateUser(data.user);
      toast({ title: 'Settings saved', variant: 'success' });
    } catch (err) {
      toast({ title: 'Save failed', description: err.message, variant: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const toggleSetting = (key) => {
    setSettings((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const toggles = [
    { key: 'defaultMicOn', label: 'Start meetings with microphone on' },
    { key: 'defaultCameraOn', label: 'Start meetings with camera on' },
    { key: 'autoTranscribe', label: 'Automatically start live transcription' },
    { key: 'emailSummaries', label: 'Send AI summary emails after meetings' },
  ];

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-white">Profile & Settings</h1>
        <p className="text-sm text-slate-400 mt-1">
          Manage your identity, transcription language, and meeting preferences.
        </p>
      </div>

      <form onSubmit={handleSave} className="space-y-5">
        <section className="glass-card p-6 space-y-5">
          <div className="flex items-center gap-4">
            <div className="relative">
              <Avatar src={user?.avatarUrl} name={name} size="xl" />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                disabled={uploading}
                className="absolute -bottom-1 -right-1 h-8 w-8 rounded-full bg-electric-600 hover:bg-electric-500 text-white border-2 border-obsidian-900 flex items-center justify-center"
                aria-label="Change avatar"
              >
                {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Camera className="h-3.5 w-3.5" />}
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleAvatarChange}
                className="hidden"
              />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-white">{user?.name}</h2>
              <p className="text-xs text-slate-400">{user?.email}</p>
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Full name</label>
              <input className="input-field" value={name} onChange={(e) => setName(e.target.value)} required />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Role / Title</label>
              <input className="input-field" value={jobTitle} onChange={(e) => setJobTitle(e.target.value)} />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Organization</label>
              <input className="input-field" value={organization} onChange={(e) => setOrganization(e.target.value)} />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Transcription language</label>
              <select
                className="input-field"
                value={preferredLanguage}
                onChange={(e) => setPreferredLanguage(e.target.value)}
              >
                <option value="auto">Auto-detect</option>
                <option value="en">English</option>
                <option value="hi">Hindi (हिन्दी)</option>
                <option value="hinglish">Hinglish</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Short bio</label>
            <textarea
              rows={3}
              className="input-field resize-none"
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="A brief note about your role on the team"
            />
          </div>
        </section>

        <section className="glass-card p-6 space-y-4">
          <h2 className="text-base font-semibold text-white">Meeting Preferences</h2>
          <div className="divide-y divide-white/[0.06]">
            {toggles.map((item) => (
              <div key={item.key} className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-4">
                <span className="text-sm text-slate-300">{item.label}</span>
                <button
                  type="button"
                  onClick={() => toggleSetting(item.key)}
                  className={`relative h-6 w-11 rounded-full transition-colors ${
                    settings[item.key] ? 'bg-electric-600' : 'bg-white/[0.12]'
                  }`}
                  aria-pressed={settings[item.key]}
                >
                  <span
                    className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-transform ${
                      settings[item.key] ? 'left-[22px]' : 'left-0.5'
                    }`}
                  />
                </button>
              </div>
            ))}
          </div>
        </section>

        <div className="flex justify-end">
          <button type="submit" disabled={saving} className="btn-primary">
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Save changes
          </button>
        </div>
      </form>

      {/* Danger Zone: Account Deletion */}
      <section className="glass-card border-rose-500/20 p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-rose-300">Delete Account</h2>
          <p className="text-xs text-slate-400 mt-1 max-w-md leading-relaxed">
            Permanently delete your account and all meetings, transcripts, summaries, and action items you host.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setDeleteOpen(true)}
          className="inline-flex items-center justify-center gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 hover:bg-rose-500/20 px-4 py-2 text-xs font-medium text-rose-300 transition-colors shrink-0"
        >
          <Trash2 className="h-3.5 w-3.5" />
          Delete Account
        </button>
      </section>

      <Modal
        open={deleteOpen}
        onClose={() => {
          setDeleteOpen(false);
          setConfirmEmail('');
        }}
        title="Permanently delete account?"
        subtitle="Type your account email to confirm. This action cannot be undone."
      >
        <div className="space-y-4">
          <input
            type="email"
            value={confirmEmail}
            onChange={(e) => setConfirmEmail(e.target.value)}
            placeholder={user?.email}
            className="input-field text-xs"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setDeleteOpen(false);
                setConfirmEmail('');
              }}
              className="btn-secondary text-xs"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={deleting || confirmEmail.trim().toLowerCase() !== (user?.email || '').toLowerCase()}
              onClick={handleDeleteAccount}
              className="inline-flex items-center gap-2 rounded-xl bg-rose-600 hover:bg-rose-500 px-4 py-2 text-xs font-medium text-white disabled:opacity-50"
            >
              {deleting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Confirm Delete
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
