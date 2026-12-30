import { useMemo, useState } from 'react';
import { ArrowLeft, CheckCircle2, Clock, Flame, Share2, SunMoon } from 'lucide-react';
import { ProxiedImage } from './ProxiedImage';
import { useApp } from '../context/AppContext';
import { computeWatchStats, formatHoursMins } from '../utils/watchStats';

const CARD_THEMES = [
  { bg: '#a8c7fa', fg: '#0c234d', blob: '#2c4a86' },
  { bg: '#ffd2e4', fg: '#4a0d27', blob: '#8e2d57' },
  { bg: '#c7f0b8', fg: '#16380d', blob: '#356b26' },
  { bg: '#ffe3a3', fg: '#462b00', blob: '#916310' },
];

export function WatchStatsModal() {
  const { statsOpen, setStatsOpen, watchHistory, library, openMediaDetails, notify } = useApp();
  const [cardIdx, setCardIdx] = useState(0);

  const stats = useMemo(
    () => computeWatchStats(watchHistory, library),
    [library, watchHistory],
  );

  if (!statsOpen) return null;

  const topItem = stats.mostWatched[0] ?? null;

  const cards = [
    {
      id: 'time',
      kicker: "You've watched",
      big: formatHoursMins(stats.totalSeconds),
      sub:
        stats.moviesEquivalent > 0
          ? `That's about ${stats.moviesEquivalent} movie${stats.moviesEquivalent === 1 ? '' : 's'} back to back`
          : 'Start watching to build your stats',
      posterUrl: null as string | null,
    },
    ...(topItem
      ? [
          {
            id: 'top',
            kicker: '#1 Most watched',
            big: topItem.title,
            sub: `${formatHoursMins(topItem.totalSeconds)}${
              topItem.isSeries && topItem.episodesCount > 0
                ? ` · ${topItem.episodesCount} ep${topItem.episodesCount === 1 ? '' : 's'}`
                : ''
            }`,
            posterUrl: topItem.posterUrl ?? null,
          },
        ]
      : []),
    {
      id: 'week',
      kicker: 'This week',
      big: formatHoursMins(stats.weeklySeconds),
      sub:
        stats.streakDays > 0
          ? `${stats.streakDays}-day watch streak going strong`
          : 'Watch something today to start a streak',
      posterUrl: null as string | null,
    },
    {
      id: 'counts',
      kicker: 'So far',
      big: `${stats.episodesWatched} eps · ${stats.moviesWatched} films`,
      sub: `${stats.savedCount} saved · ${stats.completedCount} completed`,
      posterUrl: null as string | null,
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
      ctx.font = '900 104px sans-serif';
      ctx.fillText(active.big.slice(0, 20), 96, 760);
      ctx.font = '600 42px sans-serif';
      ctx.fillText(active.sub.slice(0, 44), 96, 855);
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
        paddingBottom: 'calc(var(--cs-inset-bottom, 18px) + 18px)',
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

      <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-10">
        <h1 className="font-display text-[34px] font-black leading-none tracking-tight text-[var(--text-primary)]">
          Your stats
        </h1>
        <p className="mt-1.5 text-[13px] font-medium text-[var(--text-secondary)]">
          All-time activity stored locally on this device
        </p>

        {/* Swipeable Glossy 3D Tilt Recap Cards */}
        <div className="no-scrollbar mt-4 flex snap-x snap-mandatory gap-3 overflow-x-auto pb-2">
          {cards.map((card, i) => {
            const theme = CARD_THEMES[i % CARD_THEMES.length];
            const hasPoster = Boolean(card.posterUrl);
            return (
              <div
                key={card.id}
                onClick={() => setCardIdx(i)}
                style={{
                  backgroundColor: theme.bg,
                  color: hasPoster ? '#ffffff' : theme.fg,
                }}
                className="cs-tilt-glossy relative flex h-[320px] w-[86%] shrink-0 snap-center flex-col justify-end overflow-hidden rounded-[36px] p-7 shadow-xl"
              >
                {hasPoster && card.posterUrl ? (
                  <>
                    <ProxiedImage
                      src={card.posterUrl}
                      alt={card.big}
                      className="absolute inset-0 h-full w-full object-cover object-top"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/45 to-black/15" />
                  </>
                ) : (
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
                )}
                <p className="relative z-10 text-sm font-bold opacity-90">{card.kicker}</p>
                <p className="font-display relative z-10 mt-1 line-clamp-2 text-[34px] font-black leading-[1.06] tracking-tight">
                  {card.big}
                </p>
                <p className="relative z-10 mt-2.5 text-[13px] font-semibold opacity-85">
                  {card.sub}
                </p>
                <p className="font-display relative z-10 mt-4 text-right text-sm font-black opacity-80">
                  OpenStream
                </p>
              </div>
            );
          })}
        </div>

        <div className="mt-3 flex justify-center">
          <button
            type="button"
            onClick={() => void handleShareCard()}
            className="inline-flex items-center gap-2 rounded-full bg-[var(--bg-control)] px-5 py-2.5 text-xs font-bold text-[var(--text-primary)] active:scale-95"
          >
            <Share2 className="h-4 w-4" />
            Share this card
          </button>
        </div>

        {/* Most Watched Leaderboard */}
        <section className="mt-8">
          <h2 className="font-display text-[21px] font-black tracking-tight text-[var(--text-primary)]">
            Most watched
          </h2>
          {stats.mostWatched.length === 0 ? (
            <p className="mt-2.5 text-xs text-[var(--text-muted)]">
              Watch a movie or series to see your top titles here.
            </p>
          ) : (
            <div className="mt-3 space-y-2.5">
              {stats.mostWatched.map((item, idx) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => {
                    setStatsOpen(false);
                    openMediaDetails(item.apiName, item.mediaUrl);
                  }}
                  className="flex w-full items-center gap-3 rounded-[24px] bg-[var(--bg-card)] p-2.5 text-left ring-1 ring-[var(--border-hairline)] transition-transform active:scale-[0.98]"
                >
                  <span className="font-numerals w-6 shrink-0 text-center text-[22px] font-black text-[var(--accent-brand)]">
                    {idx + 1}
                  </span>
                  <div className="h-14 w-10 shrink-0 overflow-hidden rounded-xl bg-black/40">
                    <ProxiedImage
                      src={item.posterUrl}
                      alt={item.title}
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <div className="min-w-0 flex-1 pr-1">
                    <p className="truncate text-[14px] font-extrabold text-[var(--text-primary)]">
                      {item.title}
                    </p>
                    <p className="mt-0.5 text-[11.5px] font-medium text-[var(--text-secondary)]">
                      {formatHoursMins(item.totalSeconds)}
                      {item.isSeries && item.episodesCount > 0
                        ? ` · ${item.episodesCount} ep${item.episodesCount === 1 ? '' : 's'}`
                        : ' · Movie'}
                    </p>
                    <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                      <div
                        style={{ width: `${Math.max(8, item.pct)}%` }}
                        className="h-full rounded-full bg-[#a8c7fa]"
                      />
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>

        {/* Last 7 Days Activity Chart */}
        <section className="mt-8">
          <div className="flex items-baseline justify-between">
            <h2 className="font-display text-[21px] font-black tracking-tight text-[var(--text-primary)]">
              Last 7 days
            </h2>
            <span className="text-xs font-bold text-[#a8c7fa]">
              {formatHoursMins(stats.weeklySeconds)}
            </span>
          </div>
          <div className="mt-3 flex h-[142px] items-end justify-between gap-2 rounded-[28px] bg-[var(--bg-card)] px-4 pt-5 pb-4 ring-1 ring-[var(--border-hairline)]">
            {stats.weeklyBars.map((bar) => (
              <div
                key={bar.dateKey}
                className="flex h-full flex-1 flex-col items-center justify-end gap-1.5"
              >
                <span className="text-[9.5px] font-bold text-[var(--text-muted)]">
                  {bar.minutes > 0 ? `${bar.minutes}m` : ''}
                </span>
                <div className="flex w-full flex-1 items-end">
                  <div
                    style={{ height: bar.minutes > 0 ? `${Math.max(10, bar.pct)}%` : '6%' }}
                    className={`w-full rounded-full transition-all duration-300 ${
                      bar.minutes > 0 ? 'bg-[#a8c7fa]' : 'bg-white/10'
                    }`}
                  />
                </div>
                <span className="text-[10.5px] font-bold text-[var(--text-secondary)]">
                  {bar.dayLabel}
                </span>
              </div>
            ))}
          </div>
        </section>

        {/* Watch Habits 2x2 Bento Grid */}
        <section className="mt-8">
          <h2 className="font-display text-[21px] font-black tracking-tight text-[var(--text-primary)]">
            Watch habits
          </h2>
          <div className="mt-3 grid grid-cols-2 gap-2.5">
            <div className="rounded-[24px] bg-[var(--bg-card)] p-4 ring-1 ring-[var(--border-hairline)]">
              <Flame className="h-5 w-5 text-amber-400" />
              <p className="font-display mt-2.5 text-[24px] font-black leading-none">
                {stats.streakDays}d
              </p>
              <p className="mt-1 text-[11.5px] font-medium text-[var(--text-secondary)]">
                Streak · Best {stats.longestStreakDays}d
              </p>
            </div>
            <div className="rounded-[24px] bg-[var(--bg-card)] p-4 ring-1 ring-[var(--border-hairline)]">
              <Clock className="h-5 w-5 text-sky-400" />
              <p className="font-display mt-2.5 text-[24px] font-black leading-none">
                {stats.avgDailyMinutes}m
              </p>
              <p className="mt-1 text-[11.5px] font-medium text-[var(--text-secondary)]">
                Avg / active day ({stats.activeDays})
              </p>
            </div>
            <div className="rounded-[24px] bg-[var(--bg-card)] p-4 ring-1 ring-[var(--border-hairline)]">
              <CheckCircle2 className="h-5 w-5 text-emerald-400" />
              <p className="font-display mt-2.5 text-[24px] font-black leading-none">
                {stats.completionRatePct}%
              </p>
              <p className="mt-1 text-[11.5px] font-medium text-[var(--text-secondary)]">
                Finished rate
              </p>
            </div>
            <div className="rounded-[24px] bg-[var(--bg-card)] p-4 ring-1 ring-[var(--border-hairline)]">
              <SunMoon className="h-5 w-5 text-pink-400" />
              <p className="font-display mt-2.5 text-[20px] font-black leading-none">
                {stats.peakTimeOfDay}
              </p>
              <p className="mt-1 text-[11.5px] font-medium text-[var(--text-secondary)]">
                Peak watch time
              </p>
            </div>
          </div>
        </section>

        {/* Breakdown Bars */}
        <section className="mt-8">
          <h2 className="font-display text-[21px] font-black tracking-tight text-[var(--text-primary)]">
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
                    <span className="font-bold text-[var(--text-primary)]">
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
        </section>
      </div>
    </div>
  );
}
