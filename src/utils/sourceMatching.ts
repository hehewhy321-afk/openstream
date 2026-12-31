import type { ProviderInfo, SearchItem, StreamLink } from '../types/cloudstream';

export type SourceQualityBucket = 'all' | '4k' | '1080' | '720' | 'sd';

export function normalizeMatchTitle(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/\b(19|20)\d{2}\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function compactMatchTitle(raw: string): string {
  return normalizeMatchTitle(raw).replace(/\s+/g, '');
}

/**
 * Checks if a provider supports the requested Unified Home media type
 * so movie searches don't waste time on anime-only extensions.
 */
export function providerMatchesMediaType(
  provider: ProviderInfo,
  tvType?: string | null,
): boolean {
  if (!tvType || !provider.supportedTypes || provider.supportedTypes.length === 0) {
    return true;
  }
  const lower = tvType.toLowerCase();
  const wantSeries = lower.includes('series') || lower.includes('tv') || lower.includes('show');
  const wantAnime = lower.includes('anime');
  const types = provider.supportedTypes.map((t) => t.toLowerCase());
  if (wantAnime) {
    return types.some((t) => t.includes('anime') || t.includes('movie') || t.includes('series'));
  }
  if (wantSeries) {
    return types.some((t) => t.includes('tv') || t.includes('series') || t.includes('asian'));
  }
  return types.some((t) => t.includes('movie') || t.includes('film'));
}

/**
 * Strict title + year scoring for Unified Home -> provider resolution.
 * Exact normalized match = +12, matching year = +5, word-boundary containment = +6.
 */
export function scoreProviderMatch(
  targetTitle: string,
  targetYear: number | null | undefined,
  candidate: SearchItem,
  activeProviderName?: string | null,
): number {
  const targetNorm = compactMatchTitle(targetTitle);
  const candNorm = compactMatchTitle(candidate.name);
  if (!targetNorm || !candNorm) return -1;

  let score = 0;
  if (candNorm === targetNorm) {
    score += 12;
  } else {
    const shorter = Math.min(targetNorm.length, candNorm.length);
    const longer = Math.max(targetNorm.length, candNorm.length);
    const ratio = longer > 0 ? shorter / longer : 0;
    const targetWords = ` ${normalizeMatchTitle(targetTitle)} `;
    const candWords = ` ${normalizeMatchTitle(candidate.name)} `;
    if (
      shorter >= 4 &&
      ratio >= 0.55 &&
      (candWords.includes(targetWords) || targetWords.includes(candWords))
    ) {
      score += 6;
    } else {
      return -1;
    }
  }

  if (targetYear && candidate.year) {
    const diff = Math.abs(candidate.year - targetYear);
    if (diff === 0) score += 5;
    else if (diff === 1) score += 3;
    else if (diff >= 3) score -= 4;
  }

  if (activeProviderName && candidate.apiName === activeProviderName) {
    score += 2;
  }

  return score;
}

export function getLinkQualityBucket(link: StreamLink): Exclude<SourceQualityBucket, 'all'> {
  const q = link.quality || 0;
  const text = `${link.name || ''} ${link.source || ''}`.toLowerCase();
  if (q >= 2160 || /\b(4k|2160p?|uhd)\b/.test(text)) return '4k';
  if (q >= 1080 || /\b(1080p?|fhd)\b/.test(text)) return '1080';
  if (q >= 720 || /\b(720p?|hd)\b/.test(text)) return '720';
  return 'sd';
}

export function filterLinksByQualityBucket(
  links: StreamLink[],
  bucket: SourceQualityBucket,
): StreamLink[] {
  if (bucket === 'all') return links;
  return links.filter((l) => getLinkQualityBucket(l) === bucket);
}
