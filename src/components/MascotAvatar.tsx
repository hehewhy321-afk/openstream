import { Check } from 'lucide-react';

export type MascotShape = 'heart' | 'bear' | 'star' | 'cloud' | 'clover' | 'cat';
export type MascotColorId = 'rose' | 'mint' | 'sky' | 'gold' | 'lavender' | 'peach';

export interface MascotTheme {
  id: MascotColorId;
  label: string;
  body: string;
  earInner: string;
  cheek: string;
  ink: string;
  surfaceDark: string;
  surfaceContainer: string;
  pastel: string;
  onPastel: string;
}

export const MASCOT_THEMES: MascotTheme[] = [
  {
    id: 'rose',
    label: 'Rose',
    body: '#ffa6c9',
    earInner: '#ff6ba3',
    cheek: '#ff5d96',
    ink: '#3f1127',
    surfaceDark: '#260b18',
    surfaceContainer: '#9e194f',
    pastel: '#ffd8e8',
    onPastel: '#3f1127',
  },
  {
    id: 'mint',
    label: 'Mint',
    body: '#9ee6b8',
    earInner: '#56c982',
    cheek: '#ff8da1',
    ink: '#0d311e',
    surfaceDark: '#0b1e13',
    surfaceContainer: '#1b5e38',
    pastel: '#cbf7da',
    onPastel: '#0d311e',
  },
  {
    id: 'sky',
    label: 'Sky',
    body: '#9fc5ff',
    earInner: '#5e96f2',
    cheek: '#ff96b2',
    ink: '#0f254a',
    surfaceDark: '#0d1526',
    surfaceContainer: '#1f448a',
    pastel: '#d3e4ff',
    onPastel: '#0f254a',
  },
  {
    id: 'gold',
    label: 'Gold',
    body: '#ffd773',
    earInner: '#f2b129',
    cheek: '#ff8a8a',
    ink: '#3d2800',
    surfaceDark: '#1f1706',
    surfaceContainer: '#7a5200',
    pastel: '#ffeab0',
    onPastel: '#3d2800',
  },
  {
    id: 'lavender',
    label: 'Lavender',
    body: '#d1b3ff',
    earInner: '#9e70e8',
    cheek: '#ff8fb8',
    ink: '#2d1452',
    surfaceDark: '#190f2b',
    surfaceContainer: '#522c91',
    pastel: '#e9dcff',
    onPastel: '#2d1452',
  },
  {
    id: 'peach',
    label: 'Peach',
    body: '#ffbe98',
    earInner: '#f28c5c',
    cheek: '#ff7d8e',
    ink: '#421a09',
    surfaceDark: '#241008',
    surfaceContainer: '#8a3919',
    pastel: '#ffdfcc',
    onPastel: '#421a09',
  },
];

export const MASCOT_SHAPES: Array<{ id: MascotShape; label: string }> = [
  { id: 'heart', label: 'Heart' },
  { id: 'bear', label: 'Bear' },
  { id: 'cat', label: 'Cat' },
  { id: 'star', label: 'Star' },
  { id: 'clover', label: 'Clover' },
  { id: 'cloud', label: 'Cloud' },
];

export interface ParsedProfileFace {
  shape: MascotShape;
  colorId: MascotColorId;
}

const VALID_SHAPES = new Set<MascotShape>(['heart', 'bear', 'star', 'cloud', 'clover', 'cat']);
const VALID_COLORS = new Set<MascotColorId>(['rose', 'mint', 'sky', 'gold', 'lavender', 'peach']);

export function encodeProfileFace(shape: MascotShape, colorId: MascotColorId): string {
  return `face:${shape}:${colorId}`;
}

export function parseProfileFace(avatarEmoji?: string | null, fallbackSeed?: string): ParsedProfileFace {
  if (avatarEmoji && avatarEmoji.startsWith('face:')) {
    const [, rawShape, rawColor] = avatarEmoji.split(':');
    if (
      VALID_SHAPES.has(rawShape as MascotShape) &&
      VALID_COLORS.has(rawColor as MascotColorId)
    ) {
      return { shape: rawShape as MascotShape, colorId: rawColor as MascotColorId };
    }
  }
  const seed = `${avatarEmoji || ''}${fallbackSeed || 'default'}`;
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  const shapes: MascotShape[] = ['heart', 'bear', 'cat', 'star', 'clover', 'cloud'];
  const colors: MascotColorId[] = ['rose', 'sky', 'mint', 'gold', 'lavender', 'peach'];
  if (!avatarEmoji || avatarEmoji === '🎬' || avatarEmoji === '🍿') {
    return { shape: 'heart', colorId: 'rose' };
  }
  return {
    shape: shapes[Math.abs(hash) % shapes.length],
    colorId: colors[Math.abs(hash >> 3) % colors.length],
  };
}

export function getMascotTheme(colorId: MascotColorId): MascotTheme {
  return MASCOT_THEMES.find((t) => t.id === colorId) ?? MASCOT_THEMES[0];
}

export function MascotAvatar({
  shape,
  colorId,
  avatarEmoji,
  seed,
  size = 48,
  className = '',
}: {
  shape?: MascotShape;
  colorId?: MascotColorId;
  avatarEmoji?: string | null;
  seed?: string;
  size?: number;
  className?: string;
}) {
  const parsed =
    shape && colorId ? { shape, colorId } : parseProfileFace(avatarEmoji, seed);
  const theme = getMascotTheme(parsed.colorId);

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 120 120"
      aria-hidden="true"
      className={`shrink-0 overflow-visible ${className}`}
    >
      {/* Shape Silhouette + Ears */}
      {parsed.shape === 'heart' && (
        <g>
          <circle cx="34" cy="27" r="14" fill={theme.body} />
          <circle cx="86" cy="27" r="14" fill={theme.body} />
          <circle cx="34" cy="28" r="8" fill={theme.earInner} />
          <circle cx="86" cy="28" r="8" fill={theme.earInner} />
          <path
            d="M60 108 L18 62 C5 48 11 22 33 21 C45 20 55 28 60 36 C65 28 75 20 87 21 C109 22 115 48 102 62 Z"
            fill={theme.body}
          />
        </g>
      )}
      {parsed.shape === 'bear' && (
        <g>
          <circle cx="30" cy="30" r="18" fill={theme.body} />
          <circle cx="90" cy="30" r="18" fill={theme.body} />
          <circle cx="30" cy="30" r="10" fill={theme.earInner} />
          <circle cx="90" cy="30" r="10" fill={theme.earInner} />
          <circle cx="60" cy="64" r="44" fill={theme.body} />
        </g>
      )}
      {parsed.shape === 'cat' && (
        <g>
          <path d="M22 60 L20 18 L52 40 Z" fill={theme.body} />
          <path d="M98 60 L100 18 L68 40 Z" fill={theme.body} />
          <path d="M26 52 L25 27 L45 41 Z" fill={theme.earInner} />
          <path d="M94 52 L95 27 L75 41 Z" fill={theme.earInner} />
          <ellipse cx="60" cy="68" rx="44" ry="39" fill={theme.body} />
        </g>
      )}
      {parsed.shape === 'star' && (
        <path
          d="M60 8 C66 8 71 29 77 33 C84 37 106 34 109 41 C112 48 94 61 93 69 C91 77 101 97 95 102 C89 107 69 94 60 94 C51 94 31 107 25 102 C19 97 29 77 27 69 C26 61 8 48 11 41 C14 34 36 37 43 33 C49 29 54 8 60 8 Z"
          fill={theme.body}
        />
      )}
      {parsed.shape === 'clover' && (
        <g fill={theme.body}>
          <circle cx="44" cy="44" r="28" />
          <circle cx="76" cy="44" r="28" />
          <circle cx="44" cy="76" r="28" />
          <circle cx="76" cy="76" r="28" />
        </g>
      )}
      {parsed.shape === 'cloud' && (
        <g fill={theme.body}>
          <circle cx="38" cy="68" r="26" />
          <circle cx="60" cy="52" r="30" />
          <circle cx="82" cy="68" r="26" />
          <rect x="34" y="64" width="52" height="30" rx="15" />
        </g>
      )}

      {/* Rosy cheeks */}
      <ellipse cx="34" cy="68" rx="9" ry="5.5" fill={theme.cheek} opacity="0.52" />
      <ellipse cx="86" cy="68" rx="9" ry="5.5" fill={theme.cheek} opacity="0.52" />

      {/* Big expressive glossy eyes */}
      <circle cx="44" cy="56" r="8.5" fill={theme.ink} />
      <circle cx="41.2" cy="53" r="3.1" fill="#ffffff" />
      <circle cx="46.8" cy="58.6" r="1.4" fill="#ffffff" />

      <circle cx="76" cy="56" r="8.5" fill={theme.ink} />
      <circle cx="73.2" cy="53" r="3.1" fill="#ffffff" />
      <circle cx="78.8" cy="58.6" r="1.4" fill="#ffffff" />

      {/* Cute ω smile */}
      <path
        d="M50 67 C52 74 58 74 60 67 C62 74 68 74 70 67"
        fill="none"
        stroke={theme.ink}
        strokeWidth="4.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function FaceMakerPicker({
  shape,
  colorId,
  onChange,
}: {
  shape: MascotShape;
  colorId: MascotColorId;
  onChange: (next: ParsedProfileFace) => void;
}) {
  return (
    <div className="space-y-4">
      <div>
        <p className="mb-2 text-xs font-bold uppercase tracking-wider text-white/65">
          Shape
        </p>
        <div className="grid grid-cols-6 gap-2">
          {MASCOT_SHAPES.map((s) => {
            const active = s.id === shape;
            return (
              <button
                key={s.id}
                type="button"
                aria-label={s.label}
                onClick={() => onChange({ shape: s.id, colorId })}
                className={`flex aspect-square items-center justify-center rounded-2xl transition-transform active:scale-92 ${
                  active
                    ? 'bg-white/22 ring-2 ring-white'
                    : 'bg-white/8'
                }`}
              >
                <MascotAvatar shape={s.id} colorId={colorId} size={34} />
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <p className="mb-2 text-xs font-bold uppercase tracking-wider text-white/65">
          Colour
        </p>
        <div className="grid grid-cols-6 gap-2.5">
          {MASCOT_THEMES.map((t) => {
            const active = t.id === colorId;
            return (
              <button
                key={t.id}
                type="button"
                aria-label={t.label}
                onClick={() => onChange({ shape, colorId: t.id })}
                style={{ backgroundColor: t.body }}
                className={`flex aspect-square items-center justify-center rounded-full transition-transform active:scale-92 ${
                  active ? 'ring-3 ring-white ring-offset-2 ring-offset-black/40' : ''
                }`}
              >
                {active && <Check className="h-4.5 w-4.5 stroke-[3]" style={{ color: t.ink }} />}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
