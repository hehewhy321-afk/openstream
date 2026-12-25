import { useState } from 'react';
import {
  Check,
  Loader2,
  PlayCircle,
  Puzzle,
  Shield,
  Users,
} from 'lucide-react';
import { GUIDE_REPLAY_EVENT } from '../components/OnboardingGuideModal';
import { useApp } from '../context/AppContext';
import { GUIDE_SECTIONS } from '../data/guideSteps';
import type { DnsProvider } from '../types/cloudstream';
import { extractErrorMessage } from '../utils/format';

const DNS_CHOICES: Array<{ id: DnsProvider; label: string; note: string }> = [
  { id: 'system', label: 'System Default', note: 'Use your device DNS' },
  { id: 'cloudflare', label: 'Cloudflare 1.1.1.1', note: 'Fast encrypted DoH bypass' },
  { id: 'adguard', label: 'AdGuard DoH', note: 'Encrypted DNS + ad filter' },
  { id: 'google', label: 'Google 8.8.8.8', note: 'Global DoH resolver' },
];

const ANDROID_PLAYER_GESTURES = [
  { label: 'Right-edge swipe', detail: 'Slide up or down on the right side to adjust volume.' },
  { label: 'Left-edge swipe', detail: 'Slide up or down on the left side to adjust brightness.' },
  { label: 'Double-tap sides', detail: 'Double-tap left or right to seek backward or forward 10s.' },
  { label: 'Subtitles & Audio', detail: 'Both buttons sit side-by-side on the bottom player bar.' },
  { label: 'Series episode picker', detail: 'Tap the < arrow on series playback to switch episodes quickly.' },
  { label: 'Picture-in-Picture', detail: 'Minimize the player into a floating overlay while browsing.' },
];

const MOBILE_TOPICS = GUIDE_SECTIONS.map((s) => {
  if (s.id === 'shortcuts') {
    return {
      ...s,
      title: 'Player Gestures',
      summary: 'Touch gestures and controls tailored for mobile playback.',
      items: ANDROID_PLAYER_GESTURES,
    };
  }
  if (s.id === 'start') {
    return {
      ...s,
      summary: 'Everything needed to browse and stream comes bundled inside CloudStream.',
      items: s.items.map((item) =>
        item.label === 'Home & recommendations'
          ? {
              ...item,
              detail:
                'Switch active providers from the bottom-right filter button. Home remembers your last selected provider and surfaces picks from your watch history.',
            }
          : item,
      ),
    };
  }
  return s;
});

export function MobileGuidePage() {
  const { settings, updateSettings, setActiveTab, notify } = useApp();
  const [selectedId, setSelectedId] = useState<string>(MOBILE_TOPICS[0].id);
  const [savingDns, setSavingDns] = useState<DnsProvider | null>(null);

  const activeSection =
    MOBILE_TOPICS.find((s) => s.id === selectedId) ?? MOBILE_TOPICS[0];

  const handleApplyDns = async (dns: DnsProvider, label: string) => {
    if (savingDns || settings.dnsProvider === dns) return;
    setSavingDns(dns);
    try {
      await updateSettings({ ...settings, dnsProvider: dns });
      notify(`DNS switched to ${label}`, 'success');
    } catch (err) {
      notify(extractErrorMessage(err), 'error');
    } finally {
      setSavingDns(null);
    }
  };

  return (
    <div className="h-full space-y-4 overflow-y-auto bg-[var(--bg-stage)] px-4 py-4 pb-10 text-[var(--text-primary)]">
      {/* Compact Welcome & Replay Card */}
      <div className="flex items-center justify-between gap-3 rounded-2xl bg-[var(--bg-card)] p-4 ring-1 ring-[var(--border-hairline)]">
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] font-bold">Quick Setup &amp; Tips</h2>
          <p className="mt-0.5 text-[11.5px] leading-snug text-[var(--text-secondary)]">
            Need a walkthrough? Replay the first-run setup anytime.
          </p>
        </div>
        <button
          type="button"
          onClick={() => window.dispatchEvent(new Event(GUIDE_REPLAY_EVENT))}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[var(--accent-brand)] px-4 py-2 text-xs font-bold text-[#14171C] active:scale-95"
        >
          <PlayCircle className="h-3.5 w-3.5" />
          Replay
        </button>
      </div>

      {/* Horizontal Topic Pills */}
      <div className="no-scrollbar flex gap-2 overflow-x-auto pb-0.5">
        {MOBILE_TOPICS.map((sec) => {
          const active = sec.id === activeSection.id;
          return (
            <button
              key={sec.id}
              type="button"
              onClick={() => setSelectedId(sec.id)}
              className={`shrink-0 rounded-full px-4 py-2 text-xs font-semibold transition-colors ${
                active
                  ? 'bg-[var(--accent-brand)] text-[#14171C]'
                  : 'bg-[var(--bg-card)] text-[var(--text-secondary)] ring-1 ring-[var(--border-hairline)]'
              }`}
            >
              {sec.title}
            </button>
          );
        })}
      </div>

      {/* Section Summary + Items Card */}
      <div className="overflow-hidden rounded-2xl bg-[var(--bg-card)] ring-1 ring-[var(--border-hairline)]">
        <div className="border-b border-[var(--border-hairline)] px-4 py-3.5">
          <h3 className="text-sm font-bold">{activeSection.title}</h3>
          <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
            {activeSection.summary}
          </p>
        </div>
        <div className="divide-y divide-[var(--border-hairline)]">
          {activeSection.items.map((item) => (
            <div key={item.label} className="px-4 py-3.5">
              <p className="text-xs font-bold text-[var(--text-primary)]">
                {item.label}
              </p>
              <p className="mt-1 text-[11.5px] leading-relaxed text-[var(--text-secondary)]">
                {item.detail}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Inline DNS-over-HTTPS Quick Switcher on ISP Bypass topic */}
      {activeSection.id === 'isp-bypass' && (
        <section className="space-y-2">
          <div className="flex items-center justify-between px-1">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--accent-brand)]">
              <Shield className="h-3.5 w-3.5" />
              Encrypted DNS Resolver
            </span>
            <span className="text-[11px] font-medium capitalize text-[var(--text-secondary)]">
              {settings.dnsProvider}
            </span>
          </div>
          <div className="divide-y divide-[var(--border-hairline)] overflow-hidden rounded-2xl bg-[var(--bg-card)] ring-1 ring-[var(--border-hairline)]">
            {DNS_CHOICES.map((opt) => {
              const active = settings.dnsProvider === opt.id;
              const busy = savingDns === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={savingDns !== null}
                  onClick={() => void handleApplyDns(opt.id, opt.label)}
                  className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left active:bg-[var(--bg-control)] disabled:opacity-60"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-[var(--text-primary)]">
                      {opt.label}
                    </p>
                    <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                      {opt.note}
                    </p>
                  </div>
                  {busy ? (
                    <Loader2 className="h-4 w-4 animate-spin text-[var(--accent-brand)]" />
                  ) : active ? (
                    <Check className="h-4 w-4 shrink-0 text-[var(--accent-brand)]" />
                  ) : null}
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Contextual Quick Actions */}
      <div className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={() => setActiveTab('extensions')}
          className="flex items-center justify-center gap-2 rounded-2xl bg-[var(--bg-card)] py-3 text-xs font-semibold text-[var(--text-primary)] ring-1 ring-[var(--border-hairline)] active:bg-[var(--bg-control)]"
        >
          <Puzzle className="h-4 w-4 text-[var(--accent-brand)]" />
          Open Extensions
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('watch_together')}
          className="flex items-center justify-center gap-2 rounded-2xl bg-[var(--bg-card)] py-3 text-xs font-semibold text-[var(--text-primary)] ring-1 ring-[var(--border-hairline)] active:bg-[var(--bg-control)]"
        >
          <Users className="h-4 w-4 text-[var(--accent-brand)]" />
          Watch Together
        </button>
      </div>
    </div>
  );
}
