import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  LiveKitRoom,
  RoomAudioRenderer,
  VideoTrack,
  useLocalParticipant,
  useParticipants,
  useRoomContext,
  useTracks,
} from '@livekit/components-react';
import { RoomEvent, Track } from 'livekit-client';
import {
  AlertCircle,
  ArrowLeft,
  CalendarClock,
  Columns2,
  Copy,
  FileText,
  Grid2x2,
  Hand,
  Home,
  LayoutGrid,
  Loader2,
  Maximize2,
  MessageSquare,
  MessageSquareText,
  Mic,
  MicOff,
  Minimize2,
  MonitorUp,
  MoreHorizontal,
  PhoneOff,
  Send,
  Settings,
  Shield,
  Smile,
  Square,
  UserPlus,
  Users,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { Avatar } from '../../components/ui/Avatar';
import { BrandLogo } from '../../components/ui/BrandLogo';
import { TranscriptPanel } from '../../components/ui/TranscriptPanel';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useLiveTranscription } from '../../hooks/useLiveTranscription';
import { meetingService } from '../../services/meetingService';
import { transcriptService } from '../../services/transcriptService';
import { formatTimestamp, getInitials } from '../../utils/formatters';

const QUICK_EMOJIS = ['👍', '😊', '🔥', '👏', '❤️'];

function parseMeta(participant) {
  try {
    return JSON.parse(participant?.metadata || '{}');
  } catch {
    return {};
  }
}

function MeetingRoomContent({ meeting, inviteToken, isHost, onLeave, onEndMeeting }) {
  const room = useRoomContext();
  const { user, isGuest } = useAuth();
  const { toast } = useToast();
  const { localParticipant, isMicrophoneEnabled, isCameraEnabled, isScreenShareEnabled } =
    useLocalParticipant();
  const participants = useParticipants();

  // Desktop shows right conversation panel by default, matching the reference layout
  const [panel, setPanel] = useState(() =>
    typeof window !== 'undefined' && window.innerWidth >= 1024 ? 'chat' : null
  );
  const [layoutMode, setLayoutMode] = useState('grid'); // 'single' | 'split' | 'grid'
  const [outputVolume, setOutputVolume] = useState(1);
  const [handRaised, setHandRaised] = useState(false);
  const [raisedHands, setRaisedHands] = useState({});
  const [messages, setMessages] = useState([]);
  const [transcripts, setTranscripts] = useState([]);
  const [transcriptLang, setTranscriptLang] = useState(user?.preferredLanguage || 'auto');
  const [transcriptEnabled, setTranscriptEnabled] = useState(user?.settings?.autoTranscribe ?? true);
  const [chatInput, setChatInput] = useState('');
  const [sendingMsg, setSendingMsg] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [ending, setEnding] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [audioBlocked, setAudioBlocked] = useState(false);
  const chatEndRef = useRef(null);

  const tracks = useTracks(
    [
      { source: Track.Source.Camera, withPlaceholder: true },
      { source: Track.Source.ScreenShare, withPlaceholder: false },
    ],
    { onlySubscribed: false }
  );

  // Elapsed meeting duration ticker
  useEffect(() => {
    const startMs = meeting?.startedAt ? new Date(meeting.startedAt).getTime() : Date.now();
    const tick = () => setElapsed(Math.max(0, Math.floor((Date.now() - startMs) / 1000)));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [meeting?.startedAt]);

  // Load persisted messages and transcripts from MongoDB
  useEffect(() => {
    meetingService
      .getMessages(meeting.roomCode, inviteToken)
      .then((res) => setMessages(res.messages || []))
      .catch(() => {});
    transcriptService
      .list(meeting.roomCode, { limit: 200, ...(inviteToken ? { invite: inviteToken } : {}) })
      .then((res) => setTranscripts(res.transcripts || []))
      .catch(() => {});
  }, [meeting.roomCode, inviteToken]);

  const appendTranscript = useCallback((entry) => {
    if (!entry?.id) return;
    setTranscripts((prev) => {
      const idx = prev.findIndex(
        (t) => t.id === entry.id || (entry.clientSegmentId && t.clientSegmentId === entry.clientSegmentId)
      );
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = entry;
        return next;
      }
      return [...prev, entry];
    });
  }, []);

  useEffect(() => {
    if (panel === 'chat') {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, panel]);

  // LiveKit Data Channel listener (chat, transcript, hand raise, meeting end)
  useEffect(() => {
    if (!room) return;
    const decoder = new TextDecoder();

    const handleData = (payload, participant) => {
      try {
        const msg = JSON.parse(decoder.decode(payload));
        if (msg.type === 'chat' && msg.message) {
          setMessages((prev) => {
            if (prev.some((m) => m.id === msg.message.id)) return prev;
            return [...prev, msg.message];
          });
        } else if (msg.type === 'transcript' && msg.transcript) {
          appendTranscript(msg.transcript);
        } else if (msg.type === 'hand') {
          const identity = participant?.identity || msg.identity;
          if (!identity) return;
          setRaisedHands((prev) => ({ ...prev, [identity]: Boolean(msg.raised) }));
          if (msg.raised && participant?.name) {
            toast({ title: `${participant.name} raised their hand`, variant: 'info', duration: 2500 });
          }
        } else if (msg.type === 'meeting-ended') {
          toast({ title: 'Host ended the meeting', variant: 'info' });
          onLeave?.();
        }
      } catch {
        // Ignore malformed data packets
      }
    };

    room.on(RoomEvent.DataReceived, handleData);
    return () => {
      room.off(RoomEvent.DataReceived, handleData);
    };
  }, [room, toast, onLeave, appendTranscript]);

  // LiveKit bidirectional audio & autoplay recovery monitor
  useEffect(() => {
    if (!room) return;
    const isDev = import.meta.env.DEV;
    setAudioBlocked(!room.canPlaybackAudio);

    const onLocalTrackPublished = (pub) => {
      if (isDev) console.log('[LiveKit Audio] Local track published:', pub.source, pub.kind, pub.trackSid);
    };
    const onTrackSubscribed = (track, pub, participant) => {
      if (track.kind === Track.Kind.Audio) {
        if (isDev) console.log('[LiveKit Audio] Remote audio subscribed:', participant.identity, participant.name);
        room.startAudio().catch(() => setAudioBlocked(true));
      }
    };
    const onAudioPlaybackChanged = () => {
      setAudioBlocked(!room.canPlaybackAudio);
      if (isDev) console.log('[LiveKit Audio] Playback allowed:', room.canPlaybackAudio);
    };
    const onMediaDevicesError = (err) => {
      if (isDev) console.warn('[LiveKit Audio] Media device error:', err);
      toast({
        title: 'Microphone / camera error',
        description: err?.message || 'Check browser permissions and selected audio device.',
        variant: 'error',
      });
    };

    room.on(RoomEvent.LocalTrackPublished, onLocalTrackPublished);
    room.on(RoomEvent.TrackSubscribed, onTrackSubscribed);
    room.on(RoomEvent.AudioPlaybackStatusChanged, onAudioPlaybackChanged);
    room.on(RoomEvent.MediaDevicesError, onMediaDevicesError);

    return () => {
      room.off(RoomEvent.LocalTrackPublished, onLocalTrackPublished);
      room.off(RoomEvent.TrackSubscribed, onTrackSubscribed);
      room.off(RoomEvent.AudioPlaybackStatusChanged, onAudioPlaybackChanged);
      room.off(RoomEvent.MediaDevicesError, onMediaDevicesError);
    };
  }, [room, toast]);

  const publishData = useCallback(
    async (dataObj) => {
      if (!room?.localParticipant) return;
      const encoded = new TextEncoder().encode(JSON.stringify(dataObj));
      await room.localParticipant.publishData(encoded, { reliable: true });
    },
    [room]
  );

  const handleLocalTranscript = useCallback(
    async (entry) => {
      appendTranscript(entry);
      try {
        await publishData({ type: 'transcript', transcript: entry });
      } catch {
        // Non-fatal
      }
    },
    [appendTranscript, publishData]
  );

  const { workerStatus, recordingState, lastError, flushPending } = useLiveTranscription({
    roomCode: meeting.roomCode,
    inviteToken,
    localParticipant,
    isMicrophoneEnabled,
    meetingStartedAt: meeting.startedAt,
    language: transcriptLang,
    enabled: transcriptEnabled,
    speakerId: user?.id || localParticipant?.identity || '',
    speakerName: user?.name || localParticipant?.name || 'Participant',
    speakerAvatar: user?.avatarUrl || '',
    onTranscript: handleLocalTranscript,
  });

  const handleEnableAudio = async () => {
    try {
      await room.startAudio();
      setAudioBlocked(false);
      toast({ title: 'Audio playback enabled', variant: 'success', duration: 2000 });
    } catch (err) {
      toast({ title: 'Could not enable audio', description: err.message, variant: 'error' });
    }
  };

  const toggleMic = async () => {
    try {
      await localParticipant.setMicrophoneEnabled(!isMicrophoneEnabled);
      if (!room.canPlaybackAudio) room.startAudio().catch(() => {});
    } catch (err) {
      toast({
        title: 'Microphone toggle failed',
        description: err.message || 'Allow microphone access in your browser settings.',
        variant: 'error',
      });
    }
  };

  const toggleCamera = async () => {
    try {
      await localParticipant.setCameraEnabled(!isCameraEnabled);
    } catch (err) {
      toast({ title: 'Camera toggle failed', description: err.message, variant: 'error' });
    }
  };

  const toggleScreenShare = async () => {
    try {
      await localParticipant.setScreenShareEnabled(!isScreenShareEnabled);
    } catch (err) {
      toast({ title: 'Screen share cancelled', description: err.message, variant: 'info' });
    }
  };

  const toggleHand = async () => {
    const next = !handRaised;
    setHandRaised(next);
    setRaisedHands((prev) => ({ ...prev, [localParticipant.identity]: next }));
    await publishData({ type: 'hand', identity: localParticipant.identity, raised: next });
  };

  const handleSendChat = async (e) => {
    e?.preventDefault();
    const text = chatInput.trim();
    if (!text || sendingMsg) return;
    setSendingMsg(true);
    try {
      const { message } = await meetingService.sendMessage(meeting.roomCode, text, inviteToken);
      setMessages((prev) => [...prev, message]);
      setChatInput('');
      await publishData({ type: 'chat', message });
    } catch (err) {
      toast({ title: 'Message failed', description: err.message, variant: 'error' });
    } finally {
      setSendingMsg(false);
    }
  };

  const copyInviteLink = async () => {
    await navigator.clipboard.writeText(meeting.inviteUrl);
    toast({ title: 'Invitation link copied', variant: 'success' });
  };

  const toggleFullscreen = async () => {
    if (!document.fullscreenElement) {
      await document.documentElement.requestFullscreen?.();
      setIsFullscreen(true);
    } else {
      await document.exitFullscreen?.();
      setIsFullscreen(false);
    }
  };

  const handleLeaveClick = async () => {
    await flushPending();
    await onLeave?.();
  };

  const handleEndAll = async () => {
    setEnding(true);
    setMoreOpen(false);
    try {
      // Flush pending local transcript segments & wait for DB writes before ending meeting
      await flushPending();
      await publishData({ type: 'meeting-ended' });
      await onEndMeeting?.();
    } finally {
      setEnding(false);
    }
  };

  const screenTracks = useMemo(
    () => tracks.filter((t) => t.source === Track.Source.ScreenShare && t.publication?.track),
    [tracks]
  );
  const cameraTracks = useMemo(
    () => tracks.filter((t) => t.source === Track.Source.Camera),
    [tracks]
  );

  const gridCols =
    layoutMode === 'single' || cameraTracks.length <= 1
      ? 'grid-cols-1 max-w-4xl mx-auto'
      : layoutMode === 'split' || cameraTracks.length === 2
      ? 'grid-cols-1 md:grid-cols-2'
      : cameraTracks.length <= 4
      ? 'grid-cols-1 sm:grid-cols-2'
      : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3';

  const avatarPreview = participants.slice(0, 3);
  const overflowCount = Math.max(0, participants.length - avatarPreview.length);

  return (
    <div className="h-screen w-screen overflow-hidden flex bg-[#0B0E15] relative select-none">
      <RoomAudioRenderer volume={outputVolume} muted={outputVolume === 0} />

      {/* Full-Viewport Application Shell */}
      <div className="w-full h-full flex overflow-hidden bg-[#0B0E15] relative">
        {/* Soft inner ambient glow */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          <div className="absolute -top-24 left-12 h-80 w-80 rounded-full bg-[#8B5CF6]/[0.14] blur-[100px]" />
          <div className="absolute bottom-0 left-1/4 h-72 w-72 rounded-full bg-[#EC4899]/[0.10] blur-[110px]" />
          <div className="absolute top-1/2 left-1/2 h-64 w-64 rounded-full bg-cyan-500/[0.06] blur-[110px]" />
        </div>

        {/* Left Slim Vertical Navigation Rail */}
        <aside className="hidden md:flex w-[70px] shrink-0 flex-col items-center justify-between py-6 border-r border-white/[0.05] relative z-10">
          <div className="flex flex-col items-center gap-10">
            <Link to={isGuest ? '/guest' : '/dashboard'} title="MeetDoc AI" className="hover:scale-105 transition-transform">
              <BrandLogo compact />
            </Link>

            <nav className="flex flex-col items-center gap-3">
              {!isGuest && (
                <>
                  <Link
                    to="/dashboard"
                    title="Dashboard"
                    className="h-10 w-10 rounded-xl flex items-center justify-center text-[#8B93A1] hover:text-white hover:bg-white/[0.06] transition-colors"
                  >
                    <Home className="h-[18px] w-[18px]" />
                  </Link>
                  <Link
                    to="/meetings"
                    title="Meetings"
                    className="h-10 w-10 rounded-xl flex items-center justify-center text-[#8B93A1] hover:text-white hover:bg-white/[0.06] transition-colors"
                  >
                    <CalendarClock className="h-[18px] w-[18px]" />
                  </Link>
                </>
              )}

              {/* Active Green Video Icon */}
              <button
                type="button"
                title="Live Meeting"
                className="relative h-10 w-10 rounded-xl flex items-center justify-center bg-[#3EC875]/15 text-[#4ADE80]"
              >
                <Video className="h-[18px] w-[18px]" />
                <span className="absolute top-1.5 right-1.5 h-1.5 w-1.5 rounded-full bg-[#4ADE80]" />
              </button>

              {!isGuest && (
                <>
                  <Link
                    to="/history"
                    title="Transcript History"
                    className="h-10 w-10 rounded-xl flex items-center justify-center text-[#8B93A1] hover:text-white hover:bg-white/[0.06] transition-colors"
                  >
                    <MessageSquareText className="h-[18px] w-[18px]" />
                  </Link>
                  <Link
                    to="/settings"
                    title="Settings"
                    className="h-10 w-10 rounded-xl flex items-center justify-center text-[#8B93A1] hover:text-white hover:bg-white/[0.06] transition-colors"
                  >
                    <Settings className="h-[18px] w-[18px]" />
                  </Link>
                </>
              )}
            </nav>
          </div>

          {/* Bottom Vertical Speaker Volume Slider (Functional!) */}
          <div className="flex flex-col items-center gap-3">
            <div className="h-24 w-7 rounded-full bg-white/[0.04] border border-white/[0.06] flex flex-col items-center justify-end p-1 relative overflow-hidden">
              <div
                className="w-1.5 rounded-full bg-[#4ADE80] transition-all"
                style={{ height: `${Math.round(outputVolume * 100)}%` }}
              />
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={outputVolume}
                onChange={(e) => setOutputVolume(Number(e.target.value))}
                className="absolute inset-0 opacity-0 cursor-pointer [writing-mode:vertical-lr] rotate-180"
                title={`Speaker volume: ${Math.round(outputVolume * 100)}%`}
                aria-label="Speaker volume"
              />
            </div>
            <button
              type="button"
              onClick={() => setOutputVolume((v) => (v > 0 ? 0 : 1))}
              className="text-[#8B93A1] hover:text-white transition-colors"
              title={outputVolume === 0 ? 'Unmute speakers' : 'Mute speakers'}
            >
              {outputVolume === 0 ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </button>
          </div>
        </aside>

        {/* Center Main Meeting Area */}
        <div className="flex-1 flex flex-col min-w-0 relative z-10">
          {/* Autoplay unlock banner */}
          {audioBlocked && (
            <div className="px-4 py-2 bg-[#3EC875] text-[#090B12] flex items-center justify-center gap-3 text-xs font-medium shrink-0 z-50">
              <span>Your browser blocked meeting audio autoplay. Click to hear other participants.</span>
              <button
                type="button"
                onClick={handleEnableAudio}
                className="rounded-lg bg-[#090B12] text-white font-semibold px-3 py-1 text-xs hover:bg-black transition-colors"
              >
                Enable Audio
              </button>
            </div>
          )}

          {/* Top Header */}
          <header className="h-[68px] px-5 sm:px-7 flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="md:hidden">
                <BrandLogo compact />
              </div>
              <h1 className="text-[15px] sm:text-[17px] font-semibold text-[#F8FAFC] truncate tracking-tight">
                {meeting.title}
              </h1>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#3EC875] px-2.5 py-0.5 text-[11px] font-semibold text-[#0B1710] shrink-0">
                <Users className="h-3 w-3" />
                {participants.length} Live
              </span>
            </div>

            {/* Layout Switcher Icons (matching top-right reference) */}
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setLayoutMode('single')}
                className={`h-8 w-8 rounded-lg flex items-center justify-center transition-colors ${
                  layoutMode === 'single' ? 'text-[#4ADE80] bg-[#3EC875]/15' : 'text-[#6E7685] hover:text-white'
                }`}
                title="Single focus layout"
              >
                <Square className="h-3.5 w-3.5 fill-current" />
              </button>
              <button
                type="button"
                onClick={() => setLayoutMode('split')}
                className={`h-8 w-8 rounded-lg flex items-center justify-center transition-colors ${
                  layoutMode === 'split' ? 'text-[#4ADE80] bg-[#3EC875]/15' : 'text-[#6E7685] hover:text-white'
                }`}
                title="Split layout"
              >
                <Columns2 className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setLayoutMode('grid')}
                className={`h-8 w-8 rounded-lg flex items-center justify-center transition-colors ${
                  layoutMode === 'grid' ? 'text-[#4ADE80] bg-[#3EC875]/15' : 'text-[#6E7685] hover:text-white'
                }`}
                title="Grid layout"
              >
                <Grid2x2 className="h-4 w-4" />
              </button>
            </div>
          </header>

          {/* Sub-header row: Live Duration + Add User / Invite */}
          <div className="px-5 sm:px-7 pb-3 flex items-center justify-between text-xs shrink-0">
            <div className="inline-flex items-center gap-2 text-[#CBD5E1]">
              <span className="h-2 w-2 rounded-full bg-rose-500 animate-pulse" />
              <span className="text-[#94A3B8]">Live</span>
              <span className="font-mono text-[#F8FAFC]">{formatTimestamp(elapsed)}</span>
            </div>

            <button
              type="button"
              onClick={copyInviteLink}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#CBD5E1] hover:text-white transition-colors"
            >
              <UserPlus className="h-3.5 w-3.5 text-[#94A3B8]" />
              Add User
            </button>
          </div>

          {/* Video Tile Grid */}
          <main className="flex-1 min-h-0 px-5 sm:px-7 pb-2 overflow-y-auto flex flex-col gap-3.5">
            {screenTracks.map((trackRef) => (
              <div
                key={`${trackRef.participant.identity}-screen`}
                className="relative rounded-[22px] overflow-hidden border border-[#4ADE80]/40 bg-black aspect-video max-h-[55vh] mx-auto w-full shadow-2xl"
              >
                <VideoTrack trackRef={trackRef} className="w-full h-full object-contain" />
                <div className="absolute bottom-3 left-3 rounded-xl bg-black/65 backdrop-blur-md px-3 py-1.5 text-xs text-white flex items-center gap-1.5">
                  <MonitorUp className="h-3.5 w-3.5 text-[#4ADE80]" />
                  {trackRef.participant.name || 'Participant'} is sharing screen
                </div>
              </div>
            ))}

            <div className={`grid ${gridCols} gap-4 w-full flex-1 auto-rows-fr`}>
              {cameraTracks.map((trackRef) => {
                const p = trackRef.participant;
                const meta = parseMeta(p);
                const isSpeaking = p.isSpeaking;
                const hasVideo = Boolean(trackRef.publication?.track && !trackRef.publication?.isMuted);
                const isMuted = !p.isMicrophoneEnabled;
                const isHandUp = Boolean(raisedHands[p.identity]);

                return (
                  <motion.div
                    key={p.identity}
                    layout
                    initial={{ opacity: 0, scale: 0.96 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ duration: 0.22 }}
                    className={`group relative rounded-[22px] overflow-hidden min-h-[195px] flex items-center justify-center transition-all duration-200 border ${
                      isSpeaking
                        ? 'border-[#4ADE80] shadow-[0_0_0_1px_rgba(74,222,128,0.55),0_0_26px_rgba(74,222,128,0.22)]'
                        : 'border-white/[0.08]'
                    }`}
                    style={
                      hasVideo
                        ? { background: '#0F131A' }
                        : {
                            background:
                              'linear-gradient(145deg, rgba(110, 92, 128, 0.44), rgba(38, 43, 56, 0.72))',
                            backdropFilter: 'blur(20px)',
                          }
                    }
                  >
                    {hasVideo ? (
                      <VideoTrack trackRef={trackRef} className="w-full h-full object-cover" />
                    ) : (
                      /* Signature frosted circular ring avatar from reference */
                      <div className="relative h-28 w-28 sm:h-32 sm:w-32 rounded-full flex items-center justify-center">
                        <div className="absolute inset-0 rounded-full border border-white/[0.15]" />
                        <div
                          className="absolute inset-0 rounded-full"
                          style={{
                            border: '2px solid transparent',
                            borderTopColor: 'rgba(167, 139, 250, 0.85)',
                            borderLeftColor: 'rgba(196, 181, 253, 0.35)',
                            transform: 'rotate(-135deg)',
                          }}
                        />
                        <div className="h-24 w-24 sm:h-28 sm:w-28 rounded-full bg-white/[0.08] backdrop-blur-xl border border-white/[0.1] flex items-center justify-center shadow-inner overflow-hidden">
                          {meta.avatarUrl ? (
                            <img src={meta.avatarUrl} alt={p.name} className="h-full w-full object-cover" />
                          ) : (
                            <span className="text-2xl sm:text-3xl font-semibold tracking-wide text-white/95">
                              {getInitials(p.name || 'P')}
                            </span>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Top-left Mic Status Badge (matches reference) */}
                    <div
                      className={`absolute top-3.5 left-3.5 h-7 w-7 rounded-lg backdrop-blur-md flex items-center justify-center ${
                        isMuted ? 'bg-black/40 text-white' : 'bg-[#3EC875]/25 text-[#4ADE80]'
                      }`}
                    >
                      {isMuted ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
                    </div>

                    {isHandUp && (
                      <div className="absolute top-3.5 right-3.5 rounded-full bg-amber-500/25 border border-amber-400/40 backdrop-blur-md px-2.5 py-0.5 text-[10px] font-medium text-amber-200 flex items-center gap-1">
                        <Hand className="h-3 w-3" /> Raised
                      </div>
                    )}

                    {/* Subtle Bottom Name Pill */}
                    <div className="absolute bottom-3 left-3.5 inline-flex items-center gap-1.5 rounded-xl bg-black/45 backdrop-blur-md border border-white/[0.08] px-2.5 py-1 text-[11px] font-medium text-white/95 max-w-[82%]">
                      <span className="truncate">{p.name || 'Participant'}</span>
                      {p.identity === user?.id && <span className="text-white/55">(You)</span>}
                      {meta.role === 'host' && <Shield className="h-3 w-3 text-[#4ADE80] shrink-0" />}
                      {meta.role === 'guest' && (
                        <span className="text-[9px] px-1.5 py-px rounded bg-amber-500/25 text-amber-200 shrink-0">
                          Guest
                        </span>
                      )}
                    </div>
                  </motion.div>
                );
              })}
            </div>
          </main>

          {/* Bottom Centered Control Bar (Reference style: dark squares + coral red hangup center!) */}
          <footer className="h-[74px] px-4 flex items-center justify-center gap-2.5 shrink-0">
            <motion.button
              whileTap={{ scale: 0.93 }}
              onClick={toggleCamera}
              className={`h-11 w-11 rounded-xl flex items-center justify-center border transition-all ${
                isCameraEnabled
                  ? 'bg-[#21262F]/90 hover:bg-[#2A313D] border-white/[0.07] text-white'
                  : 'bg-[#2A2026]/90 border-rose-500/30 text-rose-300'
              }`}
              title={isCameraEnabled ? 'Turn off camera' : 'Turn on camera'}
            >
              {isCameraEnabled ? <Video className="h-4.5 w-4.5" /> : <VideoOff className="h-4.5 w-4.5" />}
            </motion.button>

            <motion.button
              whileTap={{ scale: 0.93 }}
              onClick={toggleMic}
              className={`h-11 w-11 rounded-xl flex items-center justify-center border transition-all ${
                isMicrophoneEnabled
                  ? 'bg-[#21262F]/90 hover:bg-[#2A313D] border-white/[0.07] text-white'
                  : 'bg-[#2A2026]/90 border-rose-500/30 text-rose-300'
              }`}
              title={isMicrophoneEnabled ? 'Mute microphone' : 'Unmute microphone'}
            >
              {isMicrophoneEnabled ? <Mic className="h-4.5 w-4.5" /> : <MicOff className="h-4.5 w-4.5" />}
            </motion.button>

            {/* Center Coral-Red Leave Button */}
            <motion.button
              whileTap={{ scale: 0.93 }}
              onClick={handleLeaveClick}
              className="h-11 px-5 rounded-xl bg-[#F43F5E] hover:bg-[#fb5673] text-white flex items-center justify-center shadow-[0_8px_24px_rgba(244,63,94,0.38)] transition-colors"
              title="Leave meeting"
            >
              <PhoneOff className="h-4.5 w-4.5" />
            </motion.button>

            <motion.button
              whileTap={{ scale: 0.93 }}
              onClick={toggleScreenShare}
              className={`h-11 w-11 rounded-xl flex items-center justify-center border transition-all ${
                isScreenShareEnabled
                  ? 'bg-[#3EC875]/20 border-[#4ADE80]/40 text-[#4ADE80]'
                  : 'bg-[#21262F]/90 hover:bg-[#2A313D] border-white/[0.07] text-white'
              }`}
              title={isScreenShareEnabled ? 'Stop sharing' : 'Share screen'}
            >
              <MonitorUp className="h-4.5 w-4.5" />
            </motion.button>

            <motion.button
              whileTap={{ scale: 0.93 }}
              onClick={() => setPanel((p) => (p === 'transcript' ? 'chat' : 'transcript'))}
              className={`h-11 w-11 rounded-xl flex items-center justify-center border transition-all ${
                panel === 'transcript'
                  ? 'bg-[#3EC875]/20 border-[#4ADE80]/40 text-[#4ADE80]'
                  : 'bg-[#21262F]/90 hover:bg-[#2A313D] border-white/[0.07] text-white'
              }`}
              title="Live Transcript"
            >
              <FileText className="h-4.5 w-4.5" />
            </motion.button>

            <div className="relative">
              <motion.button
                whileTap={{ scale: 0.93 }}
                onClick={() => setMoreOpen((v) => !v)}
                className="h-11 w-11 rounded-xl bg-[#21262F]/90 hover:bg-[#2A313D] border border-white/[0.07] text-white flex items-center justify-center transition-colors"
                title="More options"
              >
                <MoreHorizontal className="h-4.5 w-4.5" />
              </motion.button>
              <AnimatePresence>
                {moreOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 8, scale: 0.95 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 6, scale: 0.95 }}
                    transition={{ duration: 0.14 }}
                    className="absolute bottom-14 right-0 w-48 rounded-2xl bg-[#1D222B]/95 backdrop-blur-xl border border-white/[0.09] shadow-2xl p-1.5 z-50"
                  >
                    <button
                      onClick={() => {
                        setMoreOpen(false);
                        toggleHand();
                      }}
                      className="w-full flex items-center gap-2 rounded-xl px-3 py-2 text-xs text-slate-200 hover:bg-white/[0.06]"
                    >
                      <Hand className="h-3.5 w-3.5 text-amber-400" />
                      {handRaised ? 'Lower hand' : 'Raise hand'}
                    </button>
                    <button
                      onClick={() => {
                        setMoreOpen(false);
                        setPanel((p) => (p === 'chat' ? null : 'chat'));
                      }}
                      className="w-full flex items-center gap-2 rounded-xl px-3 py-2 text-xs text-slate-200 hover:bg-white/[0.06]"
                    >
                      <MessageSquare className="h-3.5 w-3.5 text-[#4ADE80]" />
                      {panel ? 'Hide sidebar' : 'Show chat'}
                    </button>
                    <button
                      onClick={() => {
                        setMoreOpen(false);
                        toggleFullscreen();
                      }}
                      className="w-full flex items-center gap-2 rounded-xl px-3 py-2 text-xs text-slate-200 hover:bg-white/[0.06]"
                    >
                      {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
                      {isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
                    </button>
                    {isHost && (
                      <button
                        onClick={handleEndAll}
                        disabled={ending}
                        className="w-full flex items-center gap-2 rounded-xl px-3 py-2 text-xs text-rose-300 hover:bg-rose-500/15 mt-0.5"
                      >
                        <PhoneOff className="h-3.5 w-3.5" />
                        {ending ? 'Ending...' : 'End meeting for all'}
                      </button>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </footer>
        </div>

        {/* Dedicated Right Glass Conversation Sidebar (Matches reference!) */}
        <AnimatePresence>
          {panel && (
            <motion.aside
              initial={{ x: 24, opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              exit={{ x: 24, opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="w-full sm:w-[335px] lg:w-[348px] bg-[#1D222B]/88 backdrop-blur-2xl border-l border-white/[0.06] flex flex-col shrink-0 fixed lg:static inset-0 z-40"
            >
              {/* Top Utility Row: Tabs + User Avatar */}
              <div className="px-5 pt-5 pb-3 flex items-center justify-between gap-2 shrink-0">
                <div className="inline-flex items-center gap-1 rounded-xl bg-black/25 p-1 border border-white/[0.05]">
                  {[
                    { id: 'chat', label: 'Chat' },
                    { id: 'transcript', label: 'Transcript' },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      onClick={() => setPanel(tab.id)}
                      className={`rounded-lg px-3 py-1 text-xs font-medium transition-all ${
                        panel === tab.id
                          ? 'bg-[#3EC875]/20 text-[#4ADE80]'
                          : 'text-[#8B93A1] hover:text-white'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-2">
                  <div className="relative">
                    <Avatar src={user?.avatarUrl} name={user?.name} size="sm" />
                    <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-[#4ADE80] ring-2 ring-[#1D222B]" />
                  </div>
                  <button
                    onClick={() => setPanel(null)}
                    className="lg:hidden p-1.5 rounded-lg text-[#8B93A1] hover:text-white"
                    aria-label="Close panel"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Participant Avatar Stack Row (matching reference) */}
              <div className="px-5 pb-4 flex items-center justify-between border-b border-white/[0.05] shrink-0">
                <button
                  onClick={() => setPanel((p) => (p === 'participants' ? 'chat' : 'participants'))}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#3EC875]/15 border border-[#3EC875]/25 px-2.5 py-1 text-[11px] font-medium text-[#4ADE80] hover:bg-[#3EC875]/25 transition-colors"
                >
                  <Users className="h-3.5 w-3.5" />
                  {participants.length}
                </button>

                <div className="flex items-center gap-1.5">
                  <div className="flex -space-x-2">
                    {avatarPreview.map((p) => {
                      const meta = parseMeta(p);
                      return (
                        <Avatar
                          key={p.identity}
                          src={meta.avatarUrl}
                          name={p.name}
                          size="xs"
                          className="ring-2 ring-[#1D222B]"
                        />
                      );
                    })}
                  </div>
                  {overflowCount > 0 && (
                    <span className="h-6 min-w-[24px] px-1.5 rounded-full bg-white/[0.08] text-[10px] font-semibold text-white flex items-center justify-center">
                      +{overflowCount}
                    </span>
                  )}
                </div>
              </div>

              {/* Panel Body */}
              {panel === 'chat' && (
                <>
                  <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
                    {messages.length === 0 ? (
                      <div className="py-14 text-center space-y-2">
                        <MessageSquare className="h-7 w-7 text-slate-600 mx-auto" />
                        <p className="text-xs font-medium text-slate-300">No messages yet</p>
                        <p className="text-[11px] text-[#8B93A1]">
                          Say hello to everyone in the meeting.
                        </p>
                      </div>
                    ) : (
                      messages.map((msg) => {
                        const isSelf = msg.senderId === user?.id;
                        return (
                          <div
                            key={msg.id}
                            className={`flex items-start gap-2.5 ${isSelf ? 'flex-row-reverse' : ''}`}
                          >
                            {!isSelf && (
                              <Avatar src={msg.senderAvatar} name={msg.senderName} size="xs" className="mt-1" />
                            )}
                            <div className={`max-w-[82%] flex flex-col ${isSelf ? 'items-end' : 'items-start'}`}>
                              <span className="text-[10px] text-[#7D8593] mb-1 px-1">
                                {isSelf ? 'You' : msg.senderName}{' '}
                                {new Date(msg.createdAt).toLocaleTimeString([], {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                              </span>
                              <div
                                className={`rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                                  isSelf
                                    ? 'bg-[#45C875] text-white font-medium rounded-tr-sm shadow-[0_6px_18px_rgba(69,200,117,0.22)]'
                                    : 'bg-[#262B35] border border-white/[0.04] text-[#E2E8F0] rounded-tl-sm'
                                }`}
                              >
                                {msg.text}
                              </div>
                            </div>
                          </div>
                        );
                      })
                    )}
                    <div ref={chatEndRef} />
                  </div>

                  {/* Bottom Chat Composer with Quick Emoji + Green Send Icon */}
                  <div className="p-4 pt-2 shrink-0">
                    <form
                      onSubmit={handleSendChat}
                      className="rounded-2xl bg-[#252A34]/95 border border-white/[0.07] p-3 space-y-2.5"
                    >
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={chatInput}
                          onChange={(e) => setChatInput(e.target.value)}
                          placeholder="Message..."
                          className="flex-1 bg-transparent text-xs text-white placeholder:text-[#7D8593] focus:outline-none"
                        />
                        <button
                          type="submit"
                          disabled={sendingMsg || !chatInput.trim()}
                          className="text-[#4ADE80] hover:text-[#6EE7B7] disabled:opacity-35 transition-colors"
                          aria-label="Send message"
                        >
                          <Send className="h-4 w-4" />
                        </button>
                      </div>
                      <div className="flex items-center gap-1.5 pt-1 border-t border-white/[0.05]">
                        <Smile className="h-3.5 w-3.5 text-[#6E7685] mr-1" />
                        {QUICK_EMOJIS.map((em) => (
                          <button
                            key={em}
                            type="button"
                            onClick={() => setChatInput((prev) => `${prev}${em}`)}
                            className="text-xs hover:scale-125 transition-transform px-0.5"
                          >
                            {em}
                          </button>
                        ))}
                      </div>
                    </form>
                  </div>
                </>
              )}

              {panel === 'transcript' && (
                <TranscriptPanel
                  embedded
                  roomCode={meeting.roomCode}
                  inviteToken={inviteToken}
                  currentUserId={user?.id}
                  transcripts={transcripts}
                  language={transcriptLang}
                  onLanguageChange={setTranscriptLang}
                  enabled={transcriptEnabled}
                  onToggleEnabled={() => setTranscriptEnabled((v) => !v)}
                  recordingState={recordingState}
                  workerStatus={workerStatus}
                  lastError={lastError}
                  onClose={() => setPanel(null)}
                />
              )}

              {panel === 'participants' && (
                <div className="flex-1 overflow-y-auto p-4 space-y-2">
                  {participants.map((p) => {
                    const meta = parseMeta(p);
                    return (
                      <div
                        key={p.identity}
                        className="flex items-center justify-between gap-2.5 rounded-2xl bg-[#252A34]/85 border border-white/[0.05] px-3 py-2.5"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Avatar src={meta.avatarUrl} name={p.name} size="sm" />
                          <div className="min-w-0">
                            <p className="text-xs font-medium text-white truncate">
                              {p.name || 'Participant'}
                              {p.identity === user?.id ? ' (You)' : ''}
                            </p>
                            <p className="text-[10px] text-[#8B93A1] capitalize">
                              {meta.role || 'participant'}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          {raisedHands[p.identity] && <Hand className="h-3.5 w-3.5 text-amber-400" />}
                          {p.isMicrophoneEnabled ? (
                            <Mic className="h-3.5 w-3.5 text-[#4ADE80]" />
                          ) : (
                            <MicOff className="h-3.5 w-3.5 text-rose-400" />
                          )}
                          {p.isCameraEnabled ? (
                            <Video className="h-3.5 w-3.5 text-slate-300" />
                          ) : (
                            <VideoOff className="h-3.5 w-3.5 text-slate-600" />
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </motion.aside>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

export function MeetingRoomPage() {
  const { roomCode } = useParams();
  const [searchParams] = useSearchParams();
  const inviteToken = searchParams.get('invite') || '';
  const navigate = useNavigate();
  const { user, isGuest } = useAuth();
  const { toast } = useToast();

  const [state, setState] = useState({
    loading: true,
    error: '',
    token: null,
    url: null,
    meeting: null,
    isHost: false,
  });

  useEffect(() => {
    let active = true;
    async function connect() {
      setState((s) => ({ ...s, loading: true, error: '' }));
      try {
        const res = await meetingService.getLiveKitToken(roomCode, inviteToken);
        if (!active) return;
        setState({
          loading: false,
          error: '',
          token: res.token,
          url: res.url,
          meeting: res.meeting,
          isHost: res.isHost,
        });
      } catch (err) {
        if (!active) return;
        setState((s) => ({ ...s, loading: false, error: err.message }));
      }
    }
    connect();
    return () => {
      active = false;
    };
  }, [roomCode, inviteToken]);

  const handleLeave = useCallback(async () => {
    try {
      await meetingService.leave(roomCode);
    } catch {
      // Ignore cleanup error
    }
    navigate(isGuest ? '/guest' : `/meetings/${roomCode}`);
  }, [roomCode, navigate, isGuest]);

  const handleEndMeeting = useCallback(async () => {
    try {
      await meetingService.end(roomCode);
      toast({ title: 'Meeting ended for everyone', variant: 'info' });
      navigate(`/meetings/${roomCode}`);
    } catch (err) {
      toast({ title: 'Could not end meeting', description: err.message, variant: 'error' });
    }
  }, [roomCode, navigate, toast]);

  if (state.loading) {
    return (
      <div className="min-h-screen bg-[#11131C] flex flex-col items-center justify-center gap-4 p-6">
        <BrandLogo />
        <div className="flex items-center gap-2.5 text-sm text-[#94A3B8]">
          <Loader2 className="h-4 w-4 animate-spin text-[#4ADE80]" />
          Preparing your meeting room...
        </div>
      </div>
    );
  }

  if (state.error || !state.token || !state.url) {
    return (
      <div className="min-h-screen bg-[#11131C] flex items-center justify-center p-6">
        <div className="rounded-2xl bg-[#1D222B]/90 border border-white/[0.08] p-8 max-w-md w-full text-center space-y-4">
          <div className="mx-auto h-12 w-12 rounded-2xl bg-rose-500/12 border border-rose-500/25 flex items-center justify-center text-rose-400">
            <AlertCircle className="h-6 w-6" />
          </div>
          <h1 className="text-lg font-semibold text-white">Unable to join room</h1>
          <p className="text-xs text-[#94A3B8] leading-relaxed">{state.error}</p>
          <div className="flex justify-center gap-2.5 pt-2">
            <Link to={isGuest ? '/guest' : `/meetings/${roomCode}`} className="btn-secondary text-xs">
              <ArrowLeft className="h-3.5 w-3.5" />
              Back
            </Link>
            {!isGuest && (
              <Link to="/meetings" className="btn-primary text-xs">
                All Meetings
              </Link>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <LiveKitRoom
      token={state.token}
      serverUrl={state.url}
      connect={true}
      audio={user?.settings?.defaultMicOn ?? true}
      video={user?.settings?.defaultCameraOn ?? true}
      onDisconnected={() => navigate(isGuest ? '/guest' : `/meetings/${roomCode}`)}
      onError={(err) =>
        toast({ title: 'Connection issue', description: err.message, variant: 'error' })
      }
    >
      <MeetingRoomContent
        meeting={state.meeting}
        inviteToken={inviteToken}
        isHost={state.isHost}
        onLeave={handleLeave}
        onEndMeeting={handleEndMeeting}
      />
    </LiveKitRoom>
  );
}
