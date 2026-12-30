#!/usr/bin/env node
/**
 * RuleRoute Daily Government Update Watcher
 *
 * Checks official Indian transport & GST portals:
 *   1. ewaybillgst.gov.in (Latest Updates / Advisories)
 *   2. cbic-gst.gov.in (strict keyword filter)
 *   3. morth.nic.in (strict keyword filter)
 *
 * Guardrails:
 *   - Deduplicates every detected item in D1 `feed_log` via SHA-256 `item_hash`.
 *   - Auto-publishes items from official portals with `status = 'approved'` and
 *     `verification_status = 'needs_verification'` (yellow dot on site until reviewed).
 *
 * Usage:
 *   node scripts/watch-updates.mjs
 *   node scripts/watch-updates.mjs --dry-run
 */

import crypto from 'node:crypto';
import https from 'node:https';
import { execFileSync } from 'node:child_process';

const DRY_RUN = process.argv.includes('--dry-run');

const CF_ACCOUNT_ID = process.env.CLOUDFLARE_ACCOUNT_ID || '';
const CF_API_TOKEN = process.env.CLOUDFLARE_API_TOKEN || '';
const CF_D1_DB_ID = process.env.CLOUDFLARE_D1_DATABASE_ID || '';

const LLM_BASE_URL = (process.env.LLM_BASE_URL || 'https://openrouter.ai/api/v1').replace(/\/+$/, '');
const LLM_MODEL = process.env.LLM_MODEL || 'meta-llama/llama-3.3-70b-instruct:free';
const LLM_FALLBACK_BASE_URL = (process.env.LLM_FALLBACK_BASE_URL || 'https://openrouter.ai/api/v1').replace(/\/+$/, '');
const LLM_FALLBACK_MODEL = process.env.LLM_FALLBACK_MODEL || 'meta-llama/llama-3.3-70b-instruct:free';

function splitKeys(raw) {
  if (!raw) return [];
  return raw.split(/[\s,]+/).map((k) => k.trim()).filter(Boolean);
}

const LLM_TARGETS = [
  ...[...splitKeys(process.env.LLM_API_KEYS), ...splitKeys(process.env.LLM_API_KEY)].map((apiKey) => ({
    baseUrl: LLM_BASE_URL,
    apiKey,
    model: LLM_MODEL,
  })),
  ...splitKeys(process.env.LLM_FALLBACK_API_KEY).map((apiKey) => ({
    baseUrl: LLM_FALLBACK_BASE_URL,
    apiKey,
    model: LLM_FALLBACK_MODEL,
  })),
];

const ALLOWED_CATEGORIES = new Set([
  'e-Way Bill',
  'Tax Invoice & LR',
  'Detention / Sec 129',
  'MoRTH / RTO',
]);

const SOURCES = [
  {
    name: 'ewaybillgst.gov.in',
    url: 'https://ewaybillgst.gov.in/',
    keywords: [], // All updates/advisories on the e-Way Bill portal are in scope
    defaultCategory: 'e-Way Bill',
  },
  {
    name: 'cbic-gst.gov.in',
    url: 'https://cbic-gst.gov.in/',
    keywords: ['138', 'e-way bill', '129', 'detention', 'transporter', 'gta', 'consignment'],
    defaultCategory: 'Tax Invoice & LR',
  },
  {
    name: 'morth.nic.in',
    url: 'https://morth.nic.in/',
    keywords: ['axle', 'permit', 'goods carriage', 'load', 'highway'],
    defaultCategory: 'MoRTH / RTO',
  },
];

function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function stripTags(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&quot;/gi, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

function slugify(text) {
  const base = text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 64);
  return base || 'update';
}

function resolveUrl(href, baseUrl) {
  try {
    return new URL(href.trim(), baseUrl).toString();
  } catch {
    return baseUrl;
  }
}

function extractLinks(html, baseUrl) {
  const items = [];
  const anchorRegex = /<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let match;
  while ((match = anchorRegex.exec(html)) !== null) {
    const rawHref = match[1];
    if (!rawHref || rawHref.startsWith('#') || rawHref.startsWith('javascript:')) continue;

    const title = stripTags(match[2]);
    if (title.length < 15 || title.length > 260) continue;

    const url = resolveUrl(rawHref, baseUrl);
    items.push({ title, url });
  }
  return items;
}

function matchKeyword(title, url, keywords) {
  if (keywords.length === 0) return 'portal-advisory';
  const haystack = `${title} ${url}`.toLowerCase();
  for (const kw of keywords) {
    if (haystack.includes(kw.toLowerCase())) {
      return kw;
    }
  }
  return null;
}

async function d1Query(sql, params = []) {
  if (!CF_ACCOUNT_ID || !CF_API_TOKEN || !CF_D1_DB_ID) {
    throw new Error('Missing Cloudflare D1 credentials (CLOUDFLARE_ACCOUNT_ID / API_TOKEN / D1_DATABASE_ID).');
  }
  const endpoint = `https://api.cloudflare.com/client/v4/accounts/${CF_ACCOUNT_ID}/d1/database/${CF_D1_DB_ID}/query`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${CF_API_TOKEN}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ sql, params }),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`D1 API error ${res.status}: ${text.slice(0, 300)}`);
  }

  const data = await res.json();
  if (!data.success) {
    throw new Error(`D1 query failed: ${JSON.stringify(data.errors)}`);
  }
  return data.result?.[0]?.results ?? [];
}

async function summarizeWithLLM(item, source) {
  const today = new Date().toISOString().slice(0, 10);

  if (LLM_TARGETS.length === 0) {
    return {
      category: source.defaultCategory,
      title: item.title.slice(0, 180),
      rule_ref: `Pending verification (${source.name})`,
      effective_date: today,
      summary_plain: `Detected on ${source.name}: ${item.title}. Review the official PDF/link before approving.`,
      summary_hindi: null,
      old_rule_note: null,
    };
  }

  const systemPrompt = [
    'You summarize Indian transportation/GST compliance circulars for human reviewers.',
    'Respond with STRICT JSON only (no markdown fences) with keys:',
    'category ("e-Way Bill" | "Tax Invoice & LR" | "Detention / Sec 129" | "MoRTH / RTO"),',
    'title (string, concise),',
    'rule_ref (string, notification/circular number if present in title else "Pending verification"),',
    `effective_date (YYYY-MM-DD if stated else "${today}"),`,
    'summary_plain (2 short sentences based ONLY on the detected title/metadata — do not invent legal rules),',
    'summary_hindi (short Hindi translation of summary_plain),',
    'old_rule_note (null unless clearly indicated in the title).',
  ].join(' ');

  let raw = '';
  for (let i = 0; i < LLM_TARGETS.length; i += 1) {
    const target = LLM_TARGETS[i];
    try {
      const res = await fetch(`${target.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${target.apiKey}`,
          'Content-Type': 'application/json',
          'HTTP-Referer': 'https://ruleroute.pages.dev',
          'X-Title': 'RuleRoute Watcher',
        },
        body: JSON.stringify({
          model: target.model,
          temperature: 0.1,
          max_tokens: 400,
          messages: [
            { role: 'system', content: systemPrompt },
            {
              role: 'user',
              content: `Source: ${source.name}\nMatched keyword: ${item.matched_keyword}\nTitle: ${item.title}\nURL: ${item.url}`,
            },
          ],
        }),
      });
      if (!res.ok) {
        console.warn(`LLM target #${i + 1} (${target.baseUrl}) failed (${res.status}) for "${item.title}".`);
        continue;
      }
      const data = await res.json();
      const content = data.choices?.[0]?.message?.content?.trim() || '';
      if (content) {
        raw = content;
        break;
      }
    } catch (err) {
      console.warn(`LLM target #${i + 1} (${target.baseUrl}) error: ${err.message}`);
    }
  }

  if (!raw) {
    console.warn(`All LLM targets failed for "${item.title}". Using fallback draft.`);
    return {
      category: source.defaultCategory,
      title: item.title.slice(0, 180),
      rule_ref: `Pending verification (${source.name})`,
      effective_date: today,
      summary_plain: `Detected on ${source.name}: ${item.title}. Review the official PDF/link before approving.`,
      summary_hindi: null,
      old_rule_note: null,
    };
  }

  const jsonText = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();

  try {
    const parsed = JSON.parse(jsonText);
    return {
      category: ALLOWED_CATEGORIES.has(parsed.category) ? parsed.category : source.defaultCategory,
      title: typeof parsed.title === 'string' && parsed.title.trim() ? parsed.title.trim() : item.title.slice(0, 180),
      rule_ref: typeof parsed.rule_ref === 'string' && parsed.rule_ref.trim() ? parsed.rule_ref.trim() : `Pending verification (${source.name})`,
      effective_date: typeof parsed.effective_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(parsed.effective_date)
        ? parsed.effective_date
        : today,
      summary_plain: typeof parsed.summary_plain === 'string' && parsed.summary_plain.trim()
        ? parsed.summary_plain.trim()
        : `Detected on ${source.name}: ${item.title}. Review the official PDF/link before approving.`,
      summary_hindi: typeof parsed.summary_hindi === 'string' && parsed.summary_hindi.trim()
        ? parsed.summary_hindi.trim()
        : null,
      old_rule_note: typeof parsed.old_rule_note === 'string' && parsed.old_rule_note.trim()
        ? parsed.old_rule_note.trim()
        : null,
    };
  } catch {
    console.warn(`Could not parse LLM JSON for "${item.title}". Using fallback draft.`);
    return {
      category: source.defaultCategory,
      title: item.title.slice(0, 180),
      rule_ref: `Pending verification (${source.name})`,
      effective_date: today,
      summary_plain: `Detected on ${source.name}: ${item.title}. Review the official PDF/link before approving.`,
      summary_hindi: null,
      old_rule_note: null,
    };
  }
}

function fetchWithLenientHttps(url, timeoutMs = 15000) {
  return new Promise((resolve, reject) => {
    const req = https.get(
      url,
      {
        timeout: timeoutMs,
        insecureHTTPParser: true,
        headers: {
          'User-Agent': 'RuleRouteBot/1.0 (+https://ruleroute.pages.dev; compliance tracker)',
          Accept: 'text/html,application/xhtml+xml',
        },
      },
      (res) => {
        if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume();
          const nextUrl = resolveUrl(res.headers.location, url);
          fetchWithLenientHttps(nextUrl, timeoutMs).then(resolve, reject);
          return;
        }
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => {
          resolve({
            ok: (res.statusCode || 0) >= 200 && (res.statusCode || 0) < 300,
            status: res.statusCode || 0,
            text: () => Promise.resolve(Buffer.concat(chunks).toString('utf8')),
          });
        });
      }
    );
    req.on('timeout', () => {
      req.destroy(new Error(`Request timed out after ${timeoutMs}ms`));
    });
    req.on('error', reject);
  });
}

function fetchWithCurl(url, timeoutSec = 15) {
  const html = execFileSync(
    'curl',
    ['-fsSL', '--max-time', String(timeoutSec), '-A', 'RuleRouteBot/1.0 (+https://ruleroute.pages.dev)', url],
    { encoding: 'utf8', maxBuffer: 5 * 1024 * 1024 }
  );
  return { ok: true, status: 200, text: () => Promise.resolve(html) };
}

async function fetchSourceCandidates(source) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);

  try {
    let res;
    try {
      res = await fetch(source.url, {
        signal: controller.signal,
        headers: {
          'User-Agent': 'RuleRouteBot/1.0 (+https://ruleroute.pages.dev; compliance tracker)',
          Accept: 'text/html,application/xhtml+xml',
        },
      });
    } catch (fetchErr) {
      // Some legacy .gov.in servers (e.g. ewaybillgst.gov.in) return non-standard HTTP header tokens rejected by undici/llhttp
      if (String(fetchErr.cause?.message || fetchErr.message).includes('Invalid header token')) {
        try {
          res = await fetchWithLenientHttps(source.url, 15000);
        } catch {
          res = fetchWithCurl(source.url, 15);
        }
      } else {
        throw fetchErr;
      }
    }

    if (!res.ok) {
      console.warn(`[${source.name}] HTTP ${res.status} — skipping.`);
      return [];
    }

    const html = await res.text();
    const links = extractLinks(html, source.url);
    const seen = new Set();
    const matched = [];

    for (const link of links) {
      const matched_keyword = matchKeyword(link.title, link.url, source.keywords);
      if (!matched_keyword) continue;

      const item_hash = sha256(`${source.name}|${link.url}|${link.title}`.toLowerCase());
      if (seen.has(item_hash)) continue;
      seen.add(item_hash);

      matched.push({
        source: source.name,
        item_hash,
        title: link.title,
        url: link.url,
        matched_keyword,
      });
    }

    return matched.slice(0, 20);
  } catch (err) {
    console.warn(`[${source.name}] Fetch error: ${err.message}`);
    return [];
  } finally {
    clearTimeout(timeout);
  }
}

async function main() {
  console.log(`RuleRoute watcher starting (dry-run: ${DRY_RUN})...`);

  let totalMatched = 0;
  let totalInserted = 0;

  for (const source of SOURCES) {
    const candidates = await fetchSourceCandidates(source);
    totalMatched += candidates.length;
    console.log(`[${source.name}] ${candidates.length} keyword-matched link(s).`);

    for (const item of candidates) {
      if (DRY_RUN) {
        console.log(`  [DRY RUN] (${item.matched_keyword}) ${item.title} -> ${item.url}`);
        continue;
      }

      // 1. Check deduplication hash in feed_log
      const existing = await d1Query(
        'SELECT id FROM feed_log WHERE item_hash = ? LIMIT 1',
        [item.item_hash]
      );
      if (existing.length > 0) continue;

      // 2. Log item in feed_log
      await d1Query(
        `INSERT OR IGNORE INTO feed_log (source, item_hash, title, url, matched_keyword)
         VALUES (?, ?, ?, ?, ?)`,
        [item.source, item.item_hash, item.title, item.url, item.matched_keyword]
      );

      // 3. Summarize via LLM (strictly non-hallucinating draft)
      const draft = await summarizeWithLLM(item, source);
      const uniqueSlug = `${slugify(draft.title)}-${item.item_hash.slice(0, 8)}`;

      // 4. Auto-publish immediately with yellow "needs_verification" badge
      await d1Query(
        `INSERT OR IGNORE INTO rules (
           slug, category, title, rule_ref, effective_date,
           summary_plain, summary_hindi, old_rule_note, source_url, status, verification_status
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'approved', 'needs_verification')`,
        [
          uniqueSlug,
          draft.category,
          draft.title,
          draft.rule_ref,
          draft.effective_date,
          draft.summary_plain,
          draft.summary_hindi,
          draft.old_rule_note,
          item.url,
        ]
      );

      totalInserted += 1;
      console.log(`  [AUTO-PUBLISHED / NEEDS VERIFICATION] ${uniqueSlug} (${item.matched_keyword})`);
    }
  }

  console.log(`Done. Matched: ${totalMatched}, Newly auto-published (needs_verification): ${totalInserted}.`);
}

main().catch((err) => {
  console.error('Watcher fatal error:', err);
  process.exit(1);
});
