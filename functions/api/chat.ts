import type { ChatCitation, ChatMode, ChatRequest, ChatResponse, Env } from '../types';
import { buildFtsQuery, jsonResponse } from '../lib/fts';

const NO_RULE_FALLBACK = "I don't have a verified rule for that on this site yet.";

interface MatchedRuleRow {
  id: number;
  slug: string;
  category: string;
  title: string;
  rule_ref: string;
  effective_date: string;
  summary_plain: string;
  summary_hindi: string | null;
  old_rule_note: string | null;
  source_url: string;
  last_verified_at: string;
  rank: number;
}

function buildSystemPrompt(mode: ChatMode, language: 'en' | 'hi'): string {
  const baseRules = [
    'You are RuleRoute, a strictly grounded Indian transportation compliance assistant.',
    'ONLY use facts explicitly stated in the VERIFIED SITE CONTEXT provided below.',
    'DO NOT use outside knowledge, assumptions, general tax advice, GSTR-1/3B/ITC info, or unverified thresholds.',
    `If the context does not contain enough verified information to answer the question, reply EXACTLY with: "${NO_RULE_FALLBACK}" and nothing else.`,
  ];

  if (mode === 'driver') {
    const langInstruction =
      language === 'hi'
        ? 'Reply in simple, everyday Hindi (Devanagari script) that a truck driver can read quickly at a checkpoint.'
        : 'Reply in ultra-simple English (Hindi-friendly phrasing where helpful) that a truck driver can read quickly at a checkpoint.';
    return [
      ...baseRules,
      'FORMAT (DRIVER MODE):',
      '- Output 2 to 4 ultra-short bullet points.',
      '- Focus only on what papers to show, key limits/numbers, and what to do at a roadside check.',
      `- ${langInstruction}`,
      '- Do not add long legal paragraphs.',
    ].join('\n');
  }

  return [
    ...baseRules,
    'FORMAT (DISPATCHER MODE):',
    '- Give a crisp, operational answer for a fleet dispatcher or transport supervisor.',
    '- Always cite the exact Rule/Circular reference, effective date, and official source URL from the context.',
    '- If the context mentions an Old Rule vs. New Rule difference, include it briefly when relevant.',
  ].join('\n');
}

function buildContextBlock(rows: MatchedRuleRow[], includeHindi: boolean): string {
  return rows
    .map((r, idx) => {
      const parts = [
        `[${idx + 1}] Title: ${r.title}`,
        `Category: ${r.category}`,
        `Rule/Circular Ref: ${r.rule_ref}`,
        `Effective Date: ${r.effective_date}`,
        `Last Verified: ${r.last_verified_at}`,
        `Site Path: /rules/${r.slug}`,
        `Official Source URL: ${r.source_url}`,
        `Summary: ${r.summary_plain}`,
      ];
      if (includeHindi && r.summary_hindi) {
        parts.push(`Hindi Summary: ${r.summary_hindi}`);
      }
      if (r.old_rule_note) {
        parts.push(`Old vs New Note: ${r.old_rule_note}`);
      }
      return parts.join('\n');
    })
    .join('\n\n---\n\n');
}

export const onRequestOptions: PagesFunction = async () => {
  return new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    },
  });
};

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  let body: ChatRequest;
  try {
    body = (await request.json()) as ChatRequest;
  } catch {
    return jsonResponse({ error: 'Invalid JSON request body.' }, 400);
  }

  const query = typeof body.query === 'string' ? body.query.trim() : '';
  if (query.length < 2 || query.length > 500) {
    return jsonResponse(
      { error: 'Please enter a compliance question between 2 and 500 characters.' },
      400
    );
  }

  const mode: ChatMode = body.mode === 'driver' ? 'driver' : 'dispatcher';
  const language: 'en' | 'hi' = body.language === 'hi' ? 'hi' : 'en';

  const ftsQuery = buildFtsQuery(query);
  if (!ftsQuery) {
    const emptyResponse: ChatResponse = {
      answer: NO_RULE_FALLBACK,
      mode,
      citations: [],
      grounded: false,
    };
    return jsonResponse(emptyResponse, 200);
  }

  // Strictly query ONLY approved rules via rules_fts
  const { results } = await env.DB.prepare(
    `SELECT
       r.id,
       r.slug,
       r.category,
       r.title,
       r.rule_ref,
       r.effective_date,
       r.summary_plain,
       r.summary_hindi,
       r.old_rule_note,
       r.source_url,
       r.last_verified_at,
       bm25(rules_fts) AS rank
     FROM rules_fts
     JOIN rules r ON r.id = rules_fts.rowid
     WHERE rules_fts MATCH ?
       AND r.status = 'approved'
     ORDER BY rank
     LIMIT 5`
  )
    .bind(ftsQuery)
    .all<MatchedRuleRow>();

  if (!results || results.length === 0) {
    const emptyResponse: ChatResponse = {
      answer: NO_RULE_FALLBACK,
      mode,
      citations: [],
      grounded: false,
    };
    return jsonResponse(emptyResponse, 200);
  }

  if (!env.LLM_API_KEY) {
    return jsonResponse(
      { error: 'LLM_API_KEY is not configured on this deployment.' },
      503
    );
  }

  const baseUrl = (env.LLM_BASE_URL || 'https://openrouter.ai/api/v1').replace(/\/+$/, '');
  const model = env.LLM_MODEL || 'meta-llama/llama-3.3-70b-instruct:free';
  const systemPrompt = buildSystemPrompt(mode, language);
  const contextBlock = buildContextBlock(results, mode === 'driver' || language === 'hi');

  const llmRes = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.LLM_API_KEY}`,
      'Content-Type': 'application/json',
      'HTTP-Referer': 'https://ruleroute.pages.dev',
      'X-Title': 'RuleRoute',
    },
    body: JSON.stringify({
      model,
      temperature: 0.1,
      max_tokens: mode === 'driver' ? 260 : 480,
      messages: [
        { role: 'system', content: systemPrompt },
        {
          role: 'user',
          content: `VERIFIED SITE CONTEXT:\n${contextBlock}\n\nUSER QUESTION: ${query}`,
        },
      ],
    }),
  });

  if (!llmRes.ok) {
    const errText = await llmRes.text().catch(() => '');
    console.error('LLM API error:', llmRes.status, errText.slice(0, 300));
    return jsonResponse(
      { error: 'The compliance assistant is temporarily unavailable. Please try again.' },
      502
    );
  }

  const llmData = (await llmRes.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };

  const rawAnswer = llmData.choices?.[0]?.message?.content?.trim() || NO_RULE_FALLBACK;
  const isUnanswered = rawAnswer.includes(NO_RULE_FALLBACK);

  const citations: ChatCitation[] = isUnanswered
    ? []
    : results.map((r) => ({
        slug: r.slug,
        title: r.title,
        rule_ref: r.rule_ref,
        category: r.category,
        effective_date: r.effective_date,
        source_url: r.source_url,
      }));

  const payload: ChatResponse = {
    answer: isUnanswered ? NO_RULE_FALLBACK : rawAnswer,
    mode,
    citations,
    grounded: !isUnanswered,
  };

  return jsonResponse(payload, 200);
};
