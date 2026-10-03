// POST /api/briefing: a short plain-language briefing for a non-technical reader (CLP managers, judges),
// written by Claude from the simulation facts. On request only (a button), never continuous.
//
// Raw HTTP rather than the Anthropic SDK: this server deliberately has zero dependencies, and the VPS
// deploy ships only dist/, server/ and one shared module, with no node_modules.
//
// Safety net: every number in the briefing must appear in the facts, or the rule-based text is returned.
// The key is read only here, from ANTHROPIC_API_KEY in the server environment.

const MAX_BODY_BYTES = 16 * 1024;
const TIMEOUT_MS = 20_000;
const MODEL = process.env.BRIEFING_MODEL || 'claude-opus-5-5';
const RATE_WINDOW_MS = 3_000;
const lastCall = new Map();

const SYSTEM = `You brief a senior manager at CLP Power Hong Kong, or a hackathon judge, on whether a proposed data center can be connected to the grid.
Write 3 or 4 short sentences of plain English: no jargon, no bullet points, no headings, no markdown.
Say whether it fits today, what the main problem is and when, what fixing it takes (cost and time), and the recommended next step.
Use only numbers that appear in the facts, written exactly as given. Do not invent or compute new numbers.
These are estimates from a planning model; say so briefly once.`;

function clientIp(req) {
  if (process.env.TRUST_PROXY === '1') {
    const hops = String(req.headers['x-forwarded-for'] ?? '').split(',').map((s) => s.trim()).filter(Boolean);
    if (hops.length) return hops[hops.length - 1];
  }
  return req.socket.remoteAddress ?? 'unknown';
}

function reply(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
}

async function readJson(req) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw Object.assign(new Error('too large'), { status: 413 });
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

/** Numbers as written in text (12, 1,234, 3.5), normalised to plain digits. */
const numbersIn = (text) => (String(text).match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map((n) => n.replace(/,/g, ''));

/** True when every number in the briefing also appears somewhere in the facts. */
export function numbersTraceable(briefing, facts) {
  const allowed = new Set(numbersIn(JSON.stringify(facts)));
  // Small counting words ("2 overloads") are often written as digits; allow 1 to 4 as well.
  ['1', '2', '3', '4'].forEach((n) => allowed.add(n));
  return numbersIn(briefing).every((n) => allowed.has(n));
}

async function askClaude(key, facts, rules) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(`${process.env.ANTHROPIC_BASE_URL || 'https://api.anthropic.com'}/v1/messages`, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'x-api-key': key,
        'anthropic-version': '2023-06-01',
        // Server-side refusal fallback: a policy decline is re-run on a recommended model in the same call.
        'anthropic-beta': 'server-side-fallback-2026-07-01',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 2000,
        fallbacks: 'default',
        output_config: { effort: 'low' },
        system: SYSTEM,
        messages: [
          {
            role: 'user',
            content: `Facts from the simulation (JSON):\n${JSON.stringify(facts)}\n\nA rule-based summary for reference:\n${rules}\n\nWrite the briefing.`,
          },
        ],
      }),
    });
    if (!response.ok) return null;
    const message = await response.json();
    if (message.stop_reason === 'refusal') return null;
    const text = (message.content ?? [])
      .filter((b) => b.type === 'text')
      .map((b) => b.text)
      .join(' ')
      .trim();
    return text && text.length < 1500 ? text : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export default async function briefing(req, res) {
  if (req.method !== 'POST') return reply(res, 405, { error: 'method not allowed' });
  const ip = clientIp(req);
  const now = Date.now();
  if (now - (lastCall.get(ip) ?? 0) < RATE_WINDOW_MS) {
    req.resume();
    return reply(res, 429, { error: 'try again shortly' });
  }
  lastCall.set(ip, now);
  if (lastCall.size > 5_000) for (const [k, t] of lastCall) if (now - t > RATE_WINDOW_MS) lastCall.delete(k);

  let body;
  try {
    body = await readJson(req);
  } catch (err) {
    return reply(res, err.status ?? 400, { error: 'invalid request' });
  }
  const { facts, rules } = body ?? {};
  if (!facts || typeof facts !== 'object' || typeof rules !== 'string' || rules.length > 2000) {
    return reply(res, 400, { error: 'invalid request' });
  }

  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return reply(res, 200, { text: rules, source: 'rules' });
  const text = await askClaude(key, facts, rules);
  if (text && numbersTraceable(text, facts)) return reply(res, 200, { text, source: 'llm', model: MODEL });
  return reply(res, 200, { text: rules, source: 'rules' });
}
