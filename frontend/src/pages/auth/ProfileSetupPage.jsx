import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Camera, Loader2, Sparkles } from 'lucide-react';
import { AuthLayout } from '../../components/layout/AuthLayout';
import { Avatar } from '../../components/ui/Avatar';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { authService } from '../../services/authService';

export function ProfileSetupPage() {
  const { user, updateUser } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const fileRef = useRef(null);

  const [name, setName] = useState(user?.name || '');
  const [jobTitle, setJobTitle] = useState(user?.jobTitle || '');
  const [organization, setOrganization] = useState(user?.organization || '');
  const [preferredLanguage, setPreferredLanguage] = useState(user?.preferredLanguage || 'auto');
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);

  const handleAvatarChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 3 * 1024 * 1024) {
      toast({ title: 'Image too large', description: 'Please choose an image under 3 MB.', variant: 'error' });
      return;
    }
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

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const data = await authService.updateProfile({
        name,
        jobTitle,
        organization,
        preferredLanguage,
        profileCompleted: true,
      });
      updateUser(data.user);
      toast({ title: 'Profile ready', description: 'Welcome to MeetDoc AI.', variant: 'success' });
      navigate('/dashboard', { replace: true });
    } catch (err) {
      toast({ title: 'Could not save profile', description: err.message, variant: 'error' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <AuthLayout
      title="Set up your profile"
      subtitle="Help teammates recognize you in meetings and transcripts."
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        <div className="flex items-center gap-4">
          <div className="relative">
            <Avatar src={user?.avatarUrl} name={name || user?.name} size="xl" />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={uploading}
              className="absolute -bottom-1 -right-1 h-8 w-8 rounded-full bg-electric-600 hover:bg-electric-500 text-white border-2 border-obsidian-900 flex items-center justify-center transition-colors"
              aria-label="Upload profile picture"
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
            <p className="text-sm font-medium text-white">Profile picture</p>
            <p className="text-xs text-slate-400 mt-0.5">JPG, PNG, or WebP · Max 3 MB</p>
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={uploading}
              className="text-xs text-electric-400 hover:text-electric-300 mt-1.5 font-medium"
            >
              {uploading ? 'Uploading...' : 'Choose image'}
            </button>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-300 mb-1.5">Display name</label>
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Your full name"
            className="input-field"
          />
        </div>

        <div className="grid sm:grid-cols-2 gap-3.5">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Role / Title</label>
            <input
              type="text"
              value={jobTitle}
              onChange={(e) => setJobTitle(e.target.value)}
              placeholder="Product Lead"
              className="input-field"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Organization</label>
            <input
              type="text"
              value={organization}
              onChange={(e) => setOrganization(e.target.value)}
              placeholder="Acme Labs"
              className="input-field"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-300 mb-1.5">
            Default transcription language
          </label>
          <select
            value={preferredLanguage}
            onChange={(e) => setPreferredLanguage(e.target.value)}
            className="input-field"
          >
            <option value="auto">Auto-detect (Recommended)</option>
            <option value="en">English</option>
            <option value="hi">Hindi (हिन्दी)</option>
            <option value="hinglish">Hinglish</option>
          </select>
        </div>

        <button type="submit" disabled={saving} className="btn-primary w-full py-2.5">
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
          Continue to Dashboard
        </button>
      </form>
    </AuthLayout>
  );
}
