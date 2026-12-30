import type { Env } from '../types';

export interface LlmTarget {
  baseUrl: string;
  apiKey: string;
  model: string;
}

export interface LlmMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

function splitKeys(raw?: string): string[] {
  if (!raw) return [];
  return raw
    .split(/[\s,]+/)
    .map((k) => k.trim())
    .filter(Boolean);
}

/**
 * Builds an ordered list of LLM targets from primary keys (supports single
 * LLM_API_KEY or comma-separated LLM_API_KEYS) plus optional fallback provider.
 */
export function buildLlmTargets(env: Env): LlmTarget[] {
  const targets: LlmTarget[] = [];

  const primaryBase = (env.LLM_BASE_URL || 'https://openrouter.ai/api/v1').replace(/\/+$/, '');
  const primaryModel = env.LLM_MODEL || 'meta-llama/llama-3.3-70b-instruct:free';
  const primaryKeys = [...splitKeys(env.LLM_API_KEYS), ...splitKeys(env.LLM_API_KEY)];

  for (const apiKey of primaryKeys) {
    targets.push({ baseUrl: primaryBase, apiKey, model: primaryModel });
  }

  const fallbackKeys = splitKeys(env.LLM_FALLBACK_API_KEY);
  if (fallbackKeys.length > 0) {
    const fallbackBase = (env.LLM_FALLBACK_BASE_URL || 'https://openrouter.ai/api/v1').replace(/\/+$/, '');
    const fallbackModel = env.LLM_FALLBACK_MODEL || 'meta-llama/llama-3.3-70b-instruct:free';
    for (const apiKey of fallbackKeys) {
      targets.push({ baseUrl: fallbackBase, apiKey, model: fallbackModel });
    }
  }

  return targets;
}

/**
 * Calls OpenAI-compatible /chat/completions across targets with automatic failover
 * on rate limits (429), auth errors (401/403), server errors (5xx), or network failure.
 */
export async function callLlmWithFailover(
  targets: LlmTarget[],
  messages: LlmMessage[],
  options: { temperature?: number; maxTokens?: number; title?: string } = {}
): Promise<{ content: string; model: string }> {
  const temperature = options.temperature ?? 0.1;
  const max_tokens = options.maxTokens ?? 480;
  const title = options.title ?? 'RuleRoute';

  let lastStatus = 0;
  let lastError = 'No LLM targets succeeded.';

  for (let i = 0; i < targets.length; i += 1) {
    const target = targets[i];
    try {
      const res = await fetch(`${target.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${target.apiKey}`,
          'Content-Type': 'application/json',
          'HTTP-Referer': 'https://ruleroute.pages.dev',
          'X-Title': title,
        },
        body: JSON.stringify({
          model: target.model,
          temperature,
          max_tokens,
          messages,
        }),
      });

      if (!res.ok) {
        lastStatus = res.status;
        const body = await res.text().catch(() => '');
        lastError = `HTTP ${res.status}: ${body.slice(0, 200)}`;
        console.warn(`LLM target #${i + 1} (${target.baseUrl}) failed: ${lastError}`);
        continue;
      }

      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const content = data.choices?.[0]?.message?.content?.trim();
      if (content) {
        return { content, model: target.model };
      }
      lastError = `Target #${i + 1} returned empty content.`;
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
      console.warn(`LLM target #${i + 1} (${target.baseUrl}) network error: ${lastError}`);
    }
  }

  throw new Error(`All ${targets.length} LLM target(s) failed (last status ${lastStatus}): ${lastError}`);
}
