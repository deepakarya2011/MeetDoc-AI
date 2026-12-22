import { LegalLayout } from '../../components/layout/LegalLayout';

const CONTACT_EMAIL = import.meta.env.VITE_CONTACT_EMAIL || 'support@meetdoc.example';
const LAST_UPDATED = 'December 22, 2026';

const SECTIONS = [
  { id: 'acceptance', label: '1. Acceptance of Terms' },
  { id: 'accounts', label: '2. Account Responsibilities' },
  { id: 'conduct', label: '3. User Conduct' },
  { id: 'meetings', label: '4. Meetings & Participation' },
  { id: 'recording-consent', label: '5. Recording Consent' },
  { id: 'ai-limitations', label: '6. AI Content Limitations' },
  { id: 'prohibited', label: '7. Prohibited Activities' },
  { id: 'ip', label: '8. Intellectual Property' },
  { id: 'third-party', label: '9. Third-Party Services' },
  { id: 'termination', label: '10. Suspension & Termination' },
  { id: 'availability', label: '11. Service Availability' },
  { id: 'liability', label: '12. Limitation of Liability' },
  { id: 'changes', label: '13. Changes to Terms' },
  { id: 'contact', label: '14. Contact Information' },
];

export function TermsOfServicePage() {
  return (
    <LegalLayout
      title="Terms of Service"
      subtitle="Please read these terms carefully before creating an account or using the MeetDoc AI platform."
      lastUpdated={LAST_UPDATED}
      sections={SECTIONS}
    >
      <div className="rounded-xl border border-amber-500/25 bg-amber-500/[0.08] px-4 py-3 text-xs text-amber-200 leading-relaxed">
        <strong className="font-semibold">Operator Notice:</strong> Items marked as{' '}
        <span className="font-mono text-amber-100">[To be confirmed by operator]</span> (such as
        official support email, governing law, and legal entity identity) should be reviewed and
        finalized before commercial release.
      </div>

      <section id="acceptance" className="scroll-mt-24 space-y-2.5">
        <h2 className="text-lg font-semibold text-white">1. Acceptance of Terms</h2>
        <p>
          By accessing or using MeetDoc AI, you agree to be bound by these Terms of Service and our{' '}
          <a href="/privacy" className="text-electric-400 hover:text-electric-300 underline underline-offset-2">
            Privacy Policy
          </a>
          . If you do not agree with these terms, please do not use the service.
        </p>
      </section>

      <section id="accounts" className="scroll-mt-24 space-y-2.5">
        <h2 className="text-lg font-semibold text-white">2. Account Registration & Responsibilities</h2>
        <p>
          You must provide accurate information when creating an account (whether via email and
          password or Google Sign-In). You are responsible for maintaining the confidentiality of
          your login credentials and for all activity that occurs under your account.
        </p>
        <p>
          If you suspect unauthorized access to your account, please change your password
          immediately and notify the platform operator.
        </p>
      </section>

      <section id="conduct" className="scroll-mt-24 space-y-2.5">
        <h2 className="text-lg font-semibold text-white">3. User Conduct</h2>
        <p>
          You agree to use MeetDoc AI respectfully and in compliance with applicable local, state,
          national, and international laws. You are solely responsible for the audio, video, chat
          messages, shared screens, and other content you contribute during meetings.
        </p>
      </section>

      <section id="meetings" className="scroll-mt-24 space-y-2.5">
        <h2 className="text-lg font-semibold text-white">4. Meeting Creation & Participation</h2>
        <p>
          Meeting hosts can create instant or scheduled meetings, manage invitations, and control
          room privacy settings. Private meeting links and room codes should only be shared with
          intended participants. Hosts may end a meeting for all participants at any time.
        </p>
      </section>

      <section id="recording-consent" className="scroll-mt-24 space-y-2.5">
        <h2 className="text-lg font-semibold text-white">5. Recording Consent & Participant Responsibilities</h2>
        <p>
          MeetDoc AI provides transcription and meeting intelligence features that process spoken
          audio. Many jurisdictions require the consent of some or all participants before recording
          or transcribing a conversation.
        </p>
        <p>
          <strong className="text-slate-100">You are responsible for obtaining any required consent</strong>{' '}
          from all meeting participants before enabling recording or transcription features, and for
          informing participants whenever their spoken content may be transcribed or analyzed by AI.
        </p>
      </section>

      <section id="ai-limitations" className="scroll-mt-24 space-y-2.5">
        <h2 className="text-lg font-semibold text-white">6. AI-Generated Content Limitations</h2>
        <p>
          Speech-to-text transcripts, summaries, decisions, action items, Q&amp;A responses, and
          follow-up email drafts generated by AI models (such as Faster-Whisper and Google Gemini)
          are provided for convenience and productivity only.
        </p>
        <p>
          AI outputs may occasionally be inaccurate, incomplete, or misattributed—particularly with
          overlapping speech, background noise, accents, or mixed-language conversations. Do not rely
          exclusively on AI-generated outputs for legal, medical, financial, or critical business
          decisions without human verification.
        </p>
      </section>

      <section id="prohibited" className="scroll-mt-24 space-y-2.5">
        <h2 className="text-lg font-semibold text-white">7. Prohibited Activities</h2>
        <p>You may not use MeetDoc AI to:</p>
        <ul className="list-disc pl-5 space-y-1.5 text-slate-300">
          <li>Record or transcribe individuals unlawfully or without required consent.</li>
          <li>Harass, threaten, impersonate, or abuse other participants.</li>
          <li>Upload malicious code, attempt unauthorized access, or disrupt platform services.</li>
          <li>Bypass meeting privacy controls, authentication checks, or rate limits.</li>
          <li>Use the service for spam, fraud, or any unlawful purpose.</li>
        </ul>
      </section>

      <section id="ip" className="scroll-mt-24 space-y-2.5">
        <h2 className="text-lg font-semibold text-white">8. Intellectual Property</h2>
        <p>
          You retain ownership of the content you create and share in your meetings, including your
          transcripts, chat messages, and notes. The MeetDoc AI software, interface design, logo,
          and branding remain the property of the MeetDoc AI project owner{' '}
          <span className="font-mono text-amber-200">[To be confirmed by operator]</span>.
        </p>
      </section>

      <section id="third-party" className="scroll-mt-24 space-y-2.5">
        <h2 className="text-lg font-semibold text-white">9. Third-Party Services</h2>
        <p>
          MeetDoc AI integrates with third-party infrastructure and APIs—including LiveKit Cloud,
          MongoDB Atlas, Google Sign-In, Google Gemini API, and optionally Cloudinary—whose own
          terms and privacy policies apply to their respective services.
        </p>
      </section>

      <section id="termination" className="scroll-mt-24 space-y-2.5">
        <h2 className="text-lg font-semibold text-white">10. Account Suspension & Termination</h2>
        <p>
          The platform operator reserves the right to suspend or terminate accounts that violate
          these Terms, abuse platform resources, or pose a security risk to other users. You may
          stop using the service at any time.
        </p>
      </section>

      <section id="availability" className="scroll-mt-24 space-y-2.5">
        <h2 className="text-lg font-semibold text-white">11. Service Availability</h2>
        <p>
          MeetDoc AI is provided on an &ldquo;as is&rdquo; and &ldquo;as available&rdquo; basis.
          We do not guarantee uninterrupted, error-free availability, and features may depend on the
          uptime of external cloud services and configured API credentials.
        </p>
      </section>

      <section id="liability" className="scroll-mt-24 space-y-2.5">
        <h2 className="text-lg font-semibold text-white">12. Limitation of Liability</h2>
        <p>
          To the maximum extent permitted by applicable law, MeetDoc AI and its operators are not
          liable for indirect, incidental, or consequential damages—including lost data, missed
          deadlines, or inaccurate AI-generated summaries—arising from use of the service.
        </p>
        <p className="text-slate-400">
          Governing law and jurisdiction:{' '}
          <span className="font-mono text-amber-200">[To be confirmed by operator]</span>.
        </p>
      </section>

      <section id="changes" className="scroll-mt-24 space-y-2.5">
        <h2 className="text-lg font-semibold text-white">13. Changes to Terms</h2>
        <p>
          We may update these Terms of Service from time to time. Updated versions will be posted on
          this page with a revised &ldquo;Last updated&rdquo; date. Continued use of MeetDoc AI
          after updates take effect constitutes acceptance of the revised Terms.
        </p>
      </section>

      <section id="contact" className="scroll-mt-24 space-y-2.5">
        <h2 className="text-lg font-semibold text-white">14. Contact Information</h2>
        <p>For questions about these Terms of Service, please contact:</p>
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
