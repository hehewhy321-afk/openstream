import { useMemo, useState } from 'react';
import { ArrowLeft, Share2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { computeWatchStats, formatHoursMins } from '../utils/watchStats';

const CARD_THEMES = [
  { bg: '#a8c7fa', fg: '#0c234d', blob: '#2c4a86' },
  { bg: '#c7f0b8', fg: '#16380d', blob: '#356b26' },
  { bg: '#ffd2e4', fg: '#4a0d27', blob: '#8e2d57' },
];

export function WatchStatsModal() {
  const { statsOpen, setStatsOpen, watchHistory, library, notify } = useApp();
  const [cardIdx, setCardIdx] = useState(0);

  const stats = useMemo(
    () => computeWatchStats(watchHistory, library),
    [library, watchHistory],
  );

  if (!statsOpen) return null;

  const cards = [
    {
      kicker: "You've watched",
      big: formatHoursMins(stats.totalSeconds),
      sub:
        stats.moviesEquivalent > 0
          ? `That's about ${stats.moviesEquivalent} movie${stats.moviesEquivalent === 1 ? '' : 's'} back to back`
          : 'Start watching to build your stats',
    },
    {
      kicker: 'This week',
      big: formatHoursMins(stats.weeklySeconds),
      sub:
        stats.streakDays > 0
          ? `${stats.streakDays}-day watch streak going strong`
          : 'Watch something today to start a streak',
    },
    {
      kicker: 'Your collection',
      big: `${stats.savedCount} saved`,
      sub: `${stats.completedCount} completed · ${stats.topTitle ? `Top: ${stats.topTitle}` : 'Keep exploring'}`,
    },
  ];

  const handleShareCard = async () => {
    const active = cards[cardIdx % cards.length];
    const theme = CARD_THEMES[cardIdx % CARD_THEMES.length];
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 1080;
      canvas.height = 1350;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.fillStyle = theme.bg;
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      ctx.fillStyle = theme.blob;
      ctx.beginPath();
      ctx.arc(920, 180, 290, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = theme.fg;
      ctx.font = '700 54px sans-serif';
      ctx.fillText(active.kicker, 96, 620);
      ctx.font = '900 132px sans-serif';
      ctx.fillText(active.big, 96, 780);
      ctx.font = '600 44px sans-serif';
      ctx.fillText(active.sub, 96, 870);
      ctx.font = '800 48px sans-serif';
      ctx.fillText('OpenStream', 720, 1220);

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/png'),
      );
      if (blob && navigator.share) {
        const file = new File([blob], 'openstream-stats.png', { type: 'image/png' });
        if (navigator.canShare?.({ files: [file] })) {
          await navigator.share({ files: [file], title: 'My OpenStream Stats' });
          return;
        }
      }
      if (blob) {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'openstream-stats.png';
        a.click();
        URL.revokeObjectURL(url);
        notify('Saved stats card image', 'success');
      }
    } catch {
      notify('Could not share stats card', 'info');
    }
  };

  return (
    <div
      style={{
        paddingTop: 'calc(var(--cs-inset-top, 38px) + 10px)',
        paddingBottom: 'calc(var(--cs-inset-bottom, 18px) + 20px)',
      }}
      className="cs-page-push-in fixed inset-0 z-[75] flex flex-col overflow-hidden bg-[var(--bg-stage)] text-[var(--text-primary)]"
    >
      <div className="flex items-center gap-3 px-4 pb-2">
        <button
          type="button"
          onClick={() => setStatsOpen(false)}
          aria-label="Back"
          className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--bg-control)] text-[var(--text-primary)] active:scale-92"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-8">
        <h1 className="text-[32px] font-black tracking-tight text-[var(--text-primary)]">
          Your stats
        </h1>

        {/* Swipeable Wrapped-style Cards */}
        <div className="no-scrollbar mt-4 flex snap-x snap-mandatory gap-3 overflow-x-auto pb-2">
          {cards.map((card, i) => {
            const theme = CARD_THEMES[i % CARD_THEMES.length];
            return (
              <div
                key={card.kicker}
                onClick={() => setCardIdx(i)}
                style={{ backgroundColor: theme.bg, color: theme.fg }}
                className="relative flex h-[310px] w-[86%] shrink-0 snap-center flex-col justify-end overflow-hidden rounded-[36px] p-7 shadow-xl"
              >
                <svg
                  viewBox="0 0 200 200"
                  aria-hidden="true"
                  className="pointer-events-none absolute -top-12 -right-12 h-56 w-56 opacity-90"
                >
                  <path
                    d="M100 10 C125 10 135 35 158 45 C180 55 190 85 180 112 C170 138 145 155 120 175 C95 195 62 180 42 156 C22 132 10 96 28 65 C46 34 75 10 100 10 Z"
                    fill={theme.blob}
                  />
                </svg>
                <p className="relative z-10 text-base font-bold opacity-90">{card.kicker}</p>
                <p className="relative z-10 mt-1 text-[44px] font-black leading-[1.02] tracking-tight">
                  {card.big}
                </p>
                <p className="relative z-10 mt-3 text-sm font-semibold opacity-85">
                  {card.sub}
                </p>
                <p className="relative z-10 mt-5 text-right text-sm font-extrabold opacity-80">
                  OpenStream
                </p>
              </div>
            );
          })}
        </div>

        <div className="mt-4 flex justify-center">
          <button
            type="button"
            onClick={() => void handleShareCard()}
            className="inline-flex items-center gap-2 rounded-full bg-[var(--bg-control)] px-5 py-3 text-xs font-bold text-[var(--text-primary)] active:scale-95"
          >
            <Share2 className="h-4 w-4" />
            Share this card
          </button>
        </div>

        {/* Breakdown Bars */}
        <div className="mt-8">
          <h2 className="text-[20px] font-extrabold text-[var(--text-primary)]">
            What you&apos;re into
          </h2>
          {stats.typeBreakdown.length === 0 ? (
            <p className="mt-3 text-xs text-[var(--text-muted)]">
              Watch a movie or episode to see your breakdown.
            </p>
          ) : (
            <div className="mt-4 space-y-4">
              {stats.typeBreakdown.map((row) => (
                <div key={row.label} className="space-y-1.5">
                  <div className="flex items-baseline justify-between text-sm">
                    <span className="font-semibold text-[var(--text-primary)]">
                      {row.label}
                    </span>
                    <span className="text-xs font-medium text-[var(--text-secondary)]">
                      {formatHoursMins(row.seconds)}
                    </span>
                  </div>
                  <div className="h-3 w-full overflow-hidden rounded-full bg-white/10">
                    <div
                      style={{ width: `${Math.max(6, row.pct)}%` }}
                      className="h-full rounded-full bg-[#a8c7fa]"
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
