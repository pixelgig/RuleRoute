const STOP_WORDS = new Set([
  'a', 'an', 'the', 'is', 'are', 'was', 'were', 'be', 'been', 'being',
  'for', 'of', 'to', 'in', 'on', 'at', 'by', 'with', 'from', 'as',
  'what', 'which', 'who', 'whom', 'whose', 'when', 'where', 'why', 'how',
  'can', 'could', 'should', 'would', 'will', 'shall', 'may', 'might',
  'do', 'does', 'did', 'has', 'have', 'had', 'if', 'or', 'and', 'but',
  'not', 'no', 'yes', 'my', 'our', 'your', 'their', 'this', 'that',
  'these', 'those', 'about', 'into', 'over', 'after', 'before', 'under',
  'per', 'any', 'all', 'need', 'needed', 'required', 'require', 'rule',
  'rules', 'tell', 'me', 'give', 'explain', 'please', 'india', 'indian',
]);

/**
 * Converts a free-text user question into a safe SQLite FTS5 MATCH expression.
 * Returns null if no usable search tokens remain.
 */
export function buildFtsQuery(input: string, maxTerms = 8): string | null {
  const cleaned = input
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s/-]/gu, ' ')
    .replace(/[/]+/g, ' ');

  const rawTokens = cleaned
    .split(/\s+/)
    .map((token) => token.replace(/^-+|-+$/g, ''))
    .filter((token) => token.length >= 2);

  const seen = new Set<string>();
  const terms: string[] = [];

  for (const token of rawTokens) {
    if (STOP_WORDS.has(token) || seen.has(token)) continue;
    seen.add(token);

    // Strip hyphens for safe quoting in FTS5 phrase/prefix tokens
    const safe = token.replace(/-/g, ' ').trim();
    if (!safe) continue;

    if (safe.includes(' ')) {
      terms.push(`"${safe}"`);
    } else if (/^[a-z0-9]+$/.test(safe) && safe.length >= 3) {
      terms.push(`"${safe}"*`);
    } else {
      terms.push(`"${safe}"`);
    }

    if (terms.length >= maxTerms) break;
  }

  if (terms.length === 0) {
    return null;
  }

  return terms.join(' OR ');
}

/**
 * Standard JSON response helper with safe headers.
 */
export function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': status === 200 ? 'no-store' : 'no-cache',
    },
  });
}
