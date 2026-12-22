import { LegalLayout } from '../../components/layout/LegalLayout';

const CONTACT_EMAIL = import.meta.env.VITE_CONTACT_EMAIL || 'privacy@meetdoc.example';
const LAST_UPDATED = 'December 22, 2026';

const SECTIONS = [
  { id: 'overview', label: '1. Overview' },
  { id: 'info-collected', label: '2. Information We Collect' },
  { id: 'google-auth', label: '3. Google Sign-In Data' },
  { id: 'permissions', label: '4. Camera, Mic & Recording' },
  { id: 'transcription-ai', label: '5. Transcription & Gemini AI' },
  { id: 'storage', label: '6. Data Storage & Media' },
  { id: 'cookies', label: '7. Cookies & Sessions' },
  { id: 'security', label: '8. Data Security' },
  { id: 'retention', label: '9. Retention & Deletion' },
  { id: 'rights', label: '10. Your Privacy Rights' },
  { id: 'third-parties', label: '11. Third-Party Providers' },
  { id: 'contact', label: '12. Contact Information' },
];

export function PrivacyPolicyPage() {
  return (
    <LegalLayout
      title="Privacy Policy"
      subtitle="How MeetDoc AI collects, uses, stores, and handles your information when you use our video conferencing and meeting intelligence platform."
      lastUpdated={LAST_UPDATED}
      sections={SECTIONS}
    >
      <div className="rounded-xl border border-amber-500/25 bg-amber-500/[0.08] px-4 py-3 text-xs text-amber-200 leading-relaxed">
        <strong className="font-semibold">Operator Notice:</strong> Fields marked as{' '}
        <span className="font-mono text-amber-100">[To be confirmed by operator]</span> (such as the
        official support email, retention schedule, and legal entity details) should be finalized by
        the MeetDoc AI project owner before public commercial launch.
      </div>

      <section id="overview" className="scroll-mt-24 space-y-2.5">
        <h2 className="text-lg font-semibold text-white">1. Overview</h2>
        <p>
          MeetDoc AI is an AI-powered video conferencing and meeting intelligence platform designed
          to help participants host video meetings, exchange in-room messages, generate
          speaker-attributed transcripts, and create meeting summaries and action items.
        </p>
        <p>
          This Privacy Policy explains what information the application processes, why it is
          processed, and which third-party services may handle data depending on how the deployment
          is configured.
        </p>
      </section>

      <section id="info-collected" className="scroll-mt-24 space-y-2.5">
        <h2 className="text-lg font-semibold text-white">2. Information We Collect</h2>
        <p>When you register for and use MeetDoc AI, we collect:</p>
        <ul className="list-disc pl-5 space-y-1.5 text-slate-300">
          <li>
            <strong className="text-slate-100">Account registration details:</strong> Your full name,
            email address, and a securely hashed password (for email/password accounts). Plaintext
            passwords are never stored.
          </li>
          <li>
            <strong className="text-slate-100">Optional profile information:</strong> Job title,
            organization, short bio, preferred transcription language, and profile picture if you
            choose to upload one.
          </li>
          <li>
            <strong className="text-slate-100">Meeting metadata:</strong> Meeting titles,
            descriptions, room codes, invitation tokens, invited email addresses, host identity,
            scheduled/start/end timestamps, duration, and participant records.
          </li>
          <li>
            <strong className="text-slate-100">In-meeting content:</strong> Chat messages sent inside
            meeting rooms, speaker-attributed transcript segments, AI-generated summaries, and
            action items created during or after meetings.
          </li>
        </ul>
      </section>

      <section id="google-auth" className="scroll-mt-24 space-y-2.5">
        <h2 className="text-lg font-semibold text-white">3. Google Sign-In & Google Account Information</h2>
        <p>
          If Google Authentication is enabled and you choose to sign in with Google, MeetDoc AI
          verifies your Google ID token on the backend and receives basic profile fields provided by
          Google: your <strong className="text-slate-100">name</strong>,{' '}
          <strong className="text-slate-100">email address</strong>,{' '}
          <strong className="text-slate-100">Google account ID</strong>, and{' '}
          <strong className="text-slate-100">profile picture URL</strong>.
        </p>
        <p>
          We use this information solely to create or authenticate your MeetDoc AI account and
          display your identity to other meeting participants. MeetDoc AI does not access your Gmail,
          Google Drive, Calendar, or other Google Workspace data unless explicitly added in a future
          feature with separate consent.
        </p>
      </section>

      <section id="permissions" className="scroll-mt-24 space-y-2.5">
        <h2 className="text-lg font-semibold text-white">4. Microphone, Camera & Recording Permissions</h2>
        <p>
          MeetDoc AI requests browser access to your <strong className="text-slate-100">microphone</strong>,{' '}
          <strong className="text-slate-100">camera</strong>, and{' '}
          <strong className="text-slate-100">screen sharing</strong> solely when you join or interact
          with a video meeting room. You can mute your microphone, turn off your camera, or stop
          sharing your screen at any time.
        </p>
        <p>
          If live transcription is enabled in a meeting room, your local microphone audio track is
          processed in incremental chunks while unmuted so that your spoken words can be accurately
          attributed to your account. If recording features are enabled in a deployment, recording is
          intended to be used only with participant awareness and consent.
        </p>
      </section>

      <section id="transcription-ai" className="scroll-mt-24 space-y-2.5">
        <h2 className="text-lg font-semibold text-white">5. Speech-to-Text Transcription & Gemini AI Processing</h2>
        <ul className="list-disc pl-5 space-y-1.5 text-slate-300">
          <li>
            <strong className="text-slate-100">Speech-to-text worker:</strong> When the Python AI
            transcription worker is configured and active, incremental audio chunks from your
            microphone are forwarded temporarily to that worker for transcription (e.g., via
            Faster-Whisper) and deleted from temporary worker disk after processing.
          </li>
          <li>
            <strong className="text-slate-100">Google Gemini API:</strong> When AI summaries,
            follow-up email drafts, or AI Assistant Q&amp;A are used and{' '}
            <code className="font-mono text-xs text-electric-300">GEMINI_API_KEY</code> is
            configured, relevant meeting transcript text (along with meeting title and participant
            names) is sent to Google&apos;s Gemini API to generate the requested output.
          </li>
          <li>
            <strong className="text-slate-100">Grounding &amp; limitations:</strong> AI outputs are
            generated from saved transcripts and may occasionally contain errors or omissions.
            Users should review AI-generated summaries, decisions, and action items before relying
            on them.
          </li>
        </ul>
      </section>

      <section id="storage" className="scroll-mt-24 space-y-2.5">
        <h2 className="text-lg font-semibold text-white">6. Database & Media Storage</h2>
        <p>
          Account profiles, meeting metadata, participant records, chat messages, transcripts,
          invitations, AI summaries, and action items are stored in{' '}
          <strong className="text-slate-100">MongoDB</strong> (typically MongoDB Atlas in hosted
          deployments).
        </p>
        <p>
          If <strong className="text-slate-100">Cloudinary</strong> (or another configured media
          storage service) is enabled, uploaded profile pictures and any future saved recordings are
          stored there. In local development setups without external media storage configured,
          uploaded profile pictures may be stored directly as base64 data URLs inside the database
          record.
        </p>
      </section>

      <section id="cookies" className="scroll-mt-24 space-y-2.5">
        <h2 className="text-lg font-semibold text-white">7. Cookies & Authentication Sessions</h2>
        <p>
          MeetDoc AI uses a signed JSON Web Token (JWT) stored in an{' '}
          <code className="font-mono text-xs text-electric-300">HttpOnly</code> cookie and/or
          browser <code className="font-mono text-xs text-electric-300">localStorage</code> solely to
          keep you authenticated and authorize API requests. We do not use third-party advertising
          or cross-site tracking cookies.
        </p>
      </section>

      <section id="security" className="scroll-mt-24 space-y-2.5">
        <h2 className="text-lg font-semibold text-white">8. Data Security</h2>
        <p>
          We apply practical application-level security measures including password hashing with{' '}
          <code className="font-mono text-xs text-electric-300">bcryptjs</code>, protected API
          routes requiring authentication, HTTP security headers, API rate limiting on
          authentication endpoints, private-room access checks, and server-side generation of
          LiveKit access tokens so API secrets are never exposed to the browser.
        </p>
        <p>
          No online service can guarantee absolute security. MeetDoc AI does not currently claim
          SOC 2, ISO 27001, HIPAA, or similar formal compliance certifications.
        </p>
      </section>

      <section id="retention" className="scroll-mt-24 space-y-2.5">
        <h2 className="text-lg font-semibold text-white">9. Data Retention & Deletion</h2>
        <p>
          Account records, meetings, transcripts, chat messages, AI summaries, and action items
          remain stored in the database until deleted by an authorized user or the platform
          operator. Password reset records automatically expire after their validity window.
        </p>
        <p className="text-slate-400">
          Specific automated retention timelines and self-service account deletion workflows are{' '}
          <span className="font-mono text-amber-200">[To be confirmed by operator]</span>. To request
          removal of your account or meeting data, contact the operator using the details below.
        </p>
      </section>

      <section id="rights" className="scroll-mt-24 space-y-2.5">
        <h2 className="text-lg font-semibold text-white">10. Your Privacy Rights</h2>
        <p>
          Depending on your location, you may have the right to access, update, export, or request
          deletion of your personal data. Within MeetDoc AI, you can already update your profile
          settings and avatar, and export meeting transcripts in TXT, JSON, or PDF formats.
        </p>
      </section>

      <section id="third-parties" className="scroll-mt-24 space-y-2.5">
        <h2 className="text-lg font-semibold text-white">11. Third-Party Service Providers</h2>
        <p>
          Depending on how a MeetDoc AI deployment is configured, the following third-party services
          may process data on behalf of the service:
        </p>
        <ul className="list-disc pl-5 space-y-1.5 text-slate-300">
          <li>
            <strong className="text-slate-100">LiveKit Cloud:</strong> Real-time WebRTC video,
            audio, screen sharing, and in-room data channels.
          </li>
          <li>
            <strong className="text-slate-100">MongoDB Atlas:</strong> Primary database storage.
          </li>
          <li>
            <strong className="text-slate-100">Google (OAuth &amp; Gemini API):</strong> Sign-In
            authentication and AI transcript analysis when enabled.
          </li>
          <li>
            <strong className="text-slate-100">Cloudinary:</strong> Profile image and media storage
            when configured.
          </li>
          <li>
            <strong className="text-slate-100">Hosting providers:</strong> Such as Vercel (frontend)
            and Render/Railway (backend API and AI worker).
          </li>
        </ul>
      </section>

      <section id="contact" className="scroll-mt-24 space-y-2.5">
        <h2 className="text-lg font-semibold text-white">12. Contact Information</h2>
        <p>
          If you have questions about this Privacy Policy or would like to request data access or
          deletion, please contact:
        </p>
        <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-4 space-y-1 text-xs">
          <p>
            <strong className="text-white">Email:</strong>{' '}
            <a
              href={`mailto:${CONTACT_EMAIL}`}
              className="text-electric-400 hover:text-electric-300 transition-colors"
            >
              {CONTACT_EMAIL}
            </a>{' '}
            <span className="text-slate-500">(configurable via VITE_CONTACT_EMAIL)</span>
          </p>
          <p className="text-slate-400">
            Legal entity / mailing address:{' '}
            <span className="font-mono text-amber-200">[To be confirmed by operator]</span>
          </p>
        </div>
      </section>
    </LegalLayout>
  );
}
