import { useState } from 'react';
import {
  Check,
  Copy,
  Crown,
  Film,
  Globe,
  Loader2,
  LogOut,
  MessageSquare,
  Play,
  Radio,
  Send,
  ShieldCheck,
  Users,
  Wifi,
} from 'lucide-react';
import { ProxiedImage } from '../components/ProxiedImage';
import { useApp } from '../context/AppContext';
import {
  useWatchTogether,
  type WatchTogetherMode,
} from '../context/WatchTogetherContext';
import { formatDuration } from '../utils/format';

const QUICK_EMOJIS = ['🔥', '😂', '😱', '❤️', '👏'];

export function MobileWatchTogetherPage() {
  const { setActiveTab, openMediaDetails, notify } = useApp();
  const wt = useWatchTogether();

  const [entryMode, setEntryMode] = useState<'create' | 'join'>('create');
  const [hostMode, setHostMode] = useState<WatchTogetherMode>('p2p');
  const [nameInput, setNameInput] = useState(wt.displayName || 'Viewer');
  const [guestControlDraft, setGuestControlDraft] = useState(true);
  const [joinInput, setJoinInput] = useState('');
  const [chatInput, setChatInput] = useState('');
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [launchingMedia, setLaunchingMedia] = useState(false);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (hostMode === 'p2p') {
      await wt.createP2PRoom(nameInput, guestControlDraft);
    } else {
      await wt.createLanRoom(nameInput, guestControlDraft);
    }
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!joinInput.trim()) return;
    await wt.joinRoom(joinInput, nameInput);
  };

  const handleCopyInvite = async () => {
    if (!wt.inviteString) return;
    try {
      await navigator.clipboard.writeText(wt.inviteString);
      setCopiedInvite(true);
      notify('Invite copied to clipboard', 'success');
      window.setTimeout(() => setCopiedInvite(false), 1800);
    } catch {
      notify('Failed to copy invite', 'error');
    }
  };

  const handleSendChat = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim()) return;
    wt.sendChat(chatInput);
    setChatInput('');
  };

  const handlePlaySynced = async () => {
    if (!wt.roomMedia) return;
    setLaunchingMedia(true);
    try {
      await wt.loadRoomMediaNow(wt.roomMedia);
    } finally {
      setLaunchingMedia(false);
    }
  };

  if (!wt.connected) {
    return (
      <div className="h-full space-y-4 overflow-y-auto bg-[var(--bg-stage)] px-4 py-4 pb-10 text-[var(--text-primary)]">
        {/* Compact Hero Card */}
        <div className="rounded-2xl bg-[var(--bg-card)] p-4 ring-1 ring-[var(--border-hairline)]">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-brand-soft)] text-[var(--accent-brand)]">
              <Users className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="text-[15px] font-bold">Watch Together</h2>
              <p className="mt-0.5 text-[11.5px] leading-relaxed text-[var(--text-secondary)]">
                Sync movies, series &amp; anime in real time over Internet P2P or local Wi-Fi.
              </p>
            </div>
          </div>
        </div>

        {/* Display Name */}
        <div className="rounded-2xl bg-[var(--bg-card)] p-4 ring-1 ring-[var(--border-hairline)]">
          <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-[var(--accent-brand)]">
            Display Name
          </label>
          <input
            type="text"
            maxLength={32}
            value={nameInput}
            onChange={(e) => setNameInput(e.target.value)}
            placeholder="e.g. Alex"
            className="h-11 w-full rounded-xl bg-[var(--bg-control)] px-3.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-1 focus:ring-[var(--accent-brand)]"
          />
        </div>

        {/* Segmented Create / Join Toggle */}
        <div className="grid grid-cols-2 gap-1 rounded-2xl bg-[var(--bg-card)] p-1 ring-1 ring-[var(--border-hairline)]">
          <button
            type="button"
            onClick={() => setEntryMode('create')}
            className={`rounded-xl py-2.5 text-xs font-bold transition-colors ${
              entryMode === 'create'
                ? 'bg-[var(--accent-brand)] text-[#14171C] shadow'
                : 'text-[var(--text-secondary)]'
            }`}
          >
            Create Room
          </button>
          <button
            type="button"
            onClick={() => setEntryMode('join')}
            className={`rounded-xl py-2.5 text-xs font-bold transition-colors ${
              entryMode === 'join'
                ? 'bg-[var(--accent-brand)] text-[#14171C] shadow'
                : 'text-[var(--text-secondary)]'
            }`}
          >
            Join Room
          </button>
        </div>

        {entryMode === 'create' ? (
          <form
            onSubmit={handleCreate}
            className="space-y-4 rounded-2xl bg-[var(--bg-card)] p-4 ring-1 ring-[var(--border-hairline)]"
          >
            <div>
              <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                Connection Mode
              </p>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setHostMode('p2p')}
                  className={`flex flex-col items-start gap-1.5 rounded-xl border p-3 text-left transition-all ${
                    hostMode === 'p2p'
                      ? 'border-[var(--accent-brand)] bg-[var(--accent-brand-soft)]'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-control)]'
                  }`}
                >
                  <Globe className="h-4 w-4 text-[var(--accent-brand)]" />
                  <div>
                    <p className="text-xs font-bold">Internet P2P</p>
                    <p className="text-[10.5px] text-[var(--text-secondary)]">
                      Short code (CS-XXXXXX)
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setHostMode('lan')}
                  className={`flex flex-col items-start gap-1.5 rounded-xl border p-3 text-left transition-all ${
                    hostMode === 'lan'
                      ? 'border-[var(--accent-brand)] bg-[var(--accent-brand-soft)]'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-control)]'
                  }`}
                >
                  <Wifi className="h-4 w-4 text-[var(--accent-brand)]" />
                  <div>
                    <p className="text-xs font-bold">Same Wi-Fi</p>
                    <p className="text-[10.5px] text-[var(--text-secondary)]">
                      Direct LAN socket
                    </p>
                  </div>
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setGuestControlDraft((v) => !v)}
              className="flex w-full items-center justify-between gap-3 rounded-xl bg-[var(--bg-control)] px-3.5 py-3 text-left"
            >
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold">Allow guests to control playback</p>
                <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                  Anyone can play, pause, seek, or switch episodes.
                </p>
              </div>
              <span
                className={`inline-flex h-6 w-11 shrink-0 items-center overflow-hidden rounded-full p-0.5 transition-colors ${
                  guestControlDraft ? 'bg-[var(--accent-brand)]' : 'bg-[var(--bg-control-hover)]'
                }`}
              >
                <span
                  className={`h-5 w-5 rounded-full shadow transition-transform ${
                    guestControlDraft
                      ? 'translate-x-5 bg-[#14171C]'
                      : 'translate-x-0 bg-white'
                  }`}
                />
              </span>
            </button>

            <button
              type="submit"
              disabled={wt.connecting}
              className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-[var(--accent-brand)] text-sm font-bold text-[#14171C] shadow active:scale-[0.98] disabled:opacity-50"
            >
              {wt.connecting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Radio className="h-4 w-4" />
              )}
              Start Watch Party
            </button>
          </form>
        ) : (
          <form
            onSubmit={handleJoin}
            className="space-y-4 rounded-2xl bg-[var(--bg-card)] p-4 ring-1 ring-[var(--border-hairline)]"
          >
            <div>
              <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                Room Code or LAN Link
              </label>
              <input
                type="text"
                value={joinInput}
                onChange={(e) => setJoinInput(e.target.value)}
                placeholder="CS-482910 or ws://192.168..."
                className="h-12 w-full rounded-xl bg-[var(--bg-control)] px-3.5 font-mono text-sm text-[var(--text-primary)] placeholder:font-sans placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-1 focus:ring-[var(--accent-brand)]"
              />
              <p className="mt-2 text-[11px] text-[var(--text-secondary)]">
                Paste the P2P code or LAN WebSocket invite shared by the room host.
              </p>
            </div>

            <button
              type="submit"
              disabled={wt.connecting || !joinInput.trim()}
              className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-[var(--accent-brand)] text-sm font-bold text-[#14171C] shadow active:scale-[0.98] disabled:opacity-50"
            >
              {wt.connecting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Users className="h-4 w-4" />
              )}
              Join Watch Party
            </button>
          </form>
        )}
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col bg-[var(--bg-stage)] text-[var(--text-primary)]">
      {/* Scrollable Room Overview + Chat */}
      <div className="flex-1 space-y-3 overflow-y-auto px-4 py-3 pb-4">
        {/* Live Status & Invite Card */}
        <div className="rounded-2xl bg-[var(--bg-card)] p-4 ring-1 ring-[var(--border-hairline)]">
          <div className="flex items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[10.5px] font-bold text-emerald-400">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                Live
              </span>
              <span className="rounded-full bg-[var(--accent-brand-soft)] px-2.5 py-0.5 text-[10.5px] font-bold text-[var(--accent-brand)]">
                {wt.isHost ? 'Host' : 'Guest'} • {wt.mode === 'lan' ? 'LAN' : 'P2P'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => void wt.leaveRoom()}
              className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 px-3 py-1 text-[11px] font-semibold text-rose-400"
            >
              <LogOut className="h-3 w-3" />
              Leave
            </button>
          </div>

          <button
            type="button"
            onClick={() => void handleCopyInvite()}
            className="mt-3 flex w-full items-center justify-between gap-3 rounded-xl bg-[var(--bg-control)] px-3.5 py-3 text-left active:scale-[0.99]"
          >
            <div className="min-w-0 flex-1">
              <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                {wt.mode === 'lan' ? 'LAN Invite Link (Tap to Copy)' : 'Room Code (Tap to Copy)'}
              </p>
              <p className="mt-0.5 truncate font-mono text-base font-bold text-[var(--accent-brand)]">
                {wt.inviteString || wt.roomCode}
              </p>
            </div>
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--accent-brand)] text-[#14171C]">
              {copiedInvite ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            </div>
          </button>

          {wt.isHost && (
            <button
              type="button"
              onClick={() => wt.setGuestControl(!wt.allowGuestControl)}
              className="mt-3 flex w-full items-center justify-between gap-2 rounded-xl bg-[var(--bg-control)] px-3.5 py-2.5 text-left"
            >
              <span className="flex items-center gap-2 text-xs font-medium">
                <ShieldCheck className="h-4 w-4 text-[var(--accent-brand)]" />
                Guest playback control
              </span>
              <span
                className={`inline-flex h-5 w-9 shrink-0 items-center overflow-hidden rounded-full p-0.5 transition-colors ${
                  wt.allowGuestControl ? 'bg-[var(--accent-brand)]' : 'bg-[var(--bg-control-hover)]'
                }`}
              >
                <span
                  className={`h-4 w-4 rounded-full shadow transition-transform ${
                    wt.allowGuestControl ? 'translate-x-4 bg-[#14171C]' : 'translate-x-0 bg-white'
                  }`}
                />
              </span>
            </button>
          )}
        </div>

        {/* Participants Horizontal Pills */}
        <div className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-0.5">
          <span className="shrink-0 text-[10.5px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
            {wt.participants.length} online
          </span>
          {wt.participants.map((p) => (
            <span
              key={p.id}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[var(--bg-card)] px-3 py-1 text-xs font-medium ring-1 ring-[var(--border-hairline)]"
            >
              {p.isHost && <Crown className="h-3 w-3 text-[var(--accent-brand)]" />}
              {p.name}
            </span>
          ))}
        </div>

        {/* Synced Now Playing Card */}
        <div className="rounded-2xl bg-[var(--bg-card)] p-4 ring-1 ring-[var(--border-hairline)]">
          <p className="mb-2.5 text-[11px] font-bold uppercase tracking-wider text-[var(--accent-brand)]">
            Now Syncing
          </p>
          {wt.roomMedia ? (
            <div className="space-y-3">
              <div className="flex items-center gap-3">
                <div className="h-20 w-14 shrink-0 overflow-hidden rounded-xl bg-[var(--bg-control)]">
                  {wt.roomMedia.posterUrl ? (
                    <ProxiedImage
                      src={wt.roomMedia.posterUrl}
                      alt={wt.roomMedia.title}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-[var(--text-muted)]">
                      <Film className="h-5 w-5" />
                    </div>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold">{wt.roomMedia.title}</p>
                  <p className="mt-0.5 truncate text-xs text-[var(--text-secondary)]">
                    {wt.roomMedia.episodeName || wt.roomMedia.apiName}
                  </p>
                  <p className="mt-1 font-mono text-[11px] text-[var(--accent-brand)]">
                    {wt.roomPlaying ? 'Playing' : 'Paused'} •{' '}
                    {formatDuration(wt.roomPositionSecs)}
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={launchingMedia}
                  onClick={() => void handlePlaySynced()}
                  className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full bg-[var(--accent-brand)] text-xs font-bold text-[#14171C] disabled:opacity-50"
                >
                  {launchingMedia ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Play className="h-3.5 w-3.5 fill-[#14171C]" />
                  )}
                  Play Synced
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (wt.roomMedia) {
                      openMediaDetails(wt.roomMedia.apiName, wt.roomMedia.mediaUrl);
                    }
                  }}
                  className="inline-flex h-10 items-center justify-center rounded-full bg-[var(--bg-control)] text-xs font-semibold text-[var(--text-primary)]"
                >
                  Open Details
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center py-3 text-center">
              <p className="text-xs text-[var(--text-secondary)]">
                Pick any movie or episode to start syncing for everyone.
              </p>
              <button
                type="button"
                onClick={() => setActiveTab('home')}
                className="mt-3 rounded-full bg-[var(--accent-brand)] px-5 py-2 text-xs font-bold text-[#14171C]"
              >
                Browse Home
              </button>
            </div>
          )}
        </div>

        {/* Reactions Strip */}
        <div className="flex items-center justify-between gap-2 rounded-2xl bg-[var(--bg-card)] px-3 py-2.5 ring-1 ring-[var(--border-hairline)]">
          <span className="text-[11px] font-semibold text-[var(--text-secondary)]">
            React
          </span>
          <div className="flex items-center gap-1.5">
            {QUICK_EMOJIS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                onClick={() => wt.sendReaction(emoji)}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--bg-control)] text-base active:scale-90 transition-transform"
              >
                {emoji}
              </button>
            ))}
          </div>
        </div>

        {/* Chat Messages */}
        <div className="rounded-2xl bg-[var(--bg-card)] p-3.5 ring-1 ring-[var(--border-hairline)]">
          <div className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
            <MessageSquare className="h-3.5 w-3.5 text-[var(--accent-brand)]" />
            Room Chat
          </div>
          <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
            {wt.chatMessages.length === 0 ? (
              <p className="py-6 text-center text-xs text-[var(--text-muted)]">
                No messages yet. Say hello!
              </p>
            ) : (
              wt.chatMessages.map((m) => (
                <div
                  key={m.id}
                  className={
                    m.system
                      ? 'text-center text-[11px] italic text-[var(--text-muted)]'
                      : 'rounded-xl bg-[var(--bg-control)] px-3 py-2 text-xs'
                  }
                >
                  {m.system ? (
                    m.text
                  ) : (
                    <>
                      <span className="mr-1.5 font-bold text-[var(--accent-brand)]">
                        {m.senderName}
                      </span>
                      <span className="text-[var(--text-primary)]">{m.text}</span>
                    </>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Pinned Chat Input */}
      <form
        onSubmit={handleSendChat}
        style={{ paddingBottom: 'calc(var(--cs-inset-bottom, 18px) + 8px)' }}
        className="flex shrink-0 items-center gap-2 border-t border-[var(--border-hairline)] bg-[var(--bg-sidebar)] px-3.5 pt-2.5"
      >
        <input
          type="text"
          value={chatInput}
          onChange={(e) => setChatInput(e.target.value)}
          placeholder="Message room..."
          className="h-10 min-w-0 flex-1 rounded-full bg-[var(--bg-control)] px-4 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-1 focus:ring-[var(--accent-brand)]"
        />
        <button
          type="submit"
          disabled={!chatInput.trim()}
          aria-label="Send message"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--accent-brand)] text-[#14171C] disabled:opacity-40"
        >
          <Send className="h-4 w-4" />
        </button>
      </form>
    </div>
  );
}
