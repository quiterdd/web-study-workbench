/**
 * URL normalization utilities for deterministic per-page indexing.
 * Follows docs/SPEC.md Section 4.2.
 */

export const TRACKING_PARAM_PREFIXES: readonly string[] = ['utm_'] as const;

export const TRACKING_PARAM_NAMES: ReadonlySet<string> = new Set([
  'fbclid',
  'gclid',
  'dclid',
  'gbraid',
  'wbraid',
  'msclkid',
  'mc_cid',
  'mc_eid',
  'spm',
  'spm_id_from',
  'from',
  'vd_source',
  'ref',
  'ref_src',
  'ref_url',
  'igshid',
  'si',
  'yclid',
  '_hsenc',
  '_hsmi',
  'mkt_tok',
  'share_source',
  'share_medium',
  'share_plat',
  'share_session_id',
  'share_tag',
  'share_times',
]);

/**
 * Checks whether a query parameter key is a marketing/tracking parameter
 * that should be stripped during URL normalization.
 */
export function isTrackingParam(key: string): boolean {
  const lower = key.toLowerCase();
  if (TRACKING_PARAM_NAMES.has(lower)) {
    return true;
  }
  return TRACKING_PARAM_PREFIXES.some((prefix) => lower.startsWith(prefix));
}

/**
 * Returns true if the URL uses an HTTP(S) protocol supported for web study notes.
 */
export function isSupportedPageUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Normalizes a page URL deterministically:
 * 1. Strips `#hash` fragments.
 * 2. Lowercases protocol & hostname, removes default ports (`:80` / `:443`).
 * 3. Strips `utm_*`, `spm`, `fbclid`, `gclid`, and other common tracking parameters.
 * 4. Preserves meaningful query parameters in deterministic sorted order.
 * 5. Removes redundant trailing slashes on non-root paths.
 */
export function normalizeUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return '';
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    // Graceful fallback for non-standard/relative strings: strip hash only
    const hashIndex = trimmed.indexOf('#');
    return hashIndex >= 0 ? trimmed.slice(0, hashIndex) : trimmed;
  }

  // Strip fragment
  parsed.hash = '';

  // Remove default ports explicitly (URL normally handles http/https, keep defensive)
  if (
    (parsed.protocol === 'http:' && parsed.port === '80') ||
    (parsed.protocol === 'https:' && parsed.port === '443')
  ) {
    parsed.port = '';
  }

  // Filter out tracking params and sort remaining entries deterministically
  const keptParams: Array<[string, string]> = [];
  for (const [key, value] of parsed.searchParams.entries()) {
    if (!isTrackingParam(key)) {
      keptParams.push([key, value]);
    }
  }

  keptParams.sort(([kA, vA], [kB, vB]) => {
    if (kA < kB) return -1;
    if (kA > kB) return 1;
    if (vA < vB) return -1;
    if (vA > vB) return 1;
    return 0;
  });

  const sortedSearch = new URLSearchParams();
  for (const [key, value] of keptParams) {
    sortedSearch.append(key, value);
  }
  const serializedSearch = sortedSearch.toString();
  parsed.search = serializedSearch ? `?${serializedSearch}` : '';

  // Normalize non-root trailing slashes
  if (parsed.pathname.length > 1 && parsed.pathname.endsWith('/')) {
    parsed.pathname = parsed.pathname.replace(/\/+$/, '') || '/';
  }

  return parsed.toString();
}
