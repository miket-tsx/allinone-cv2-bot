// Minimal Groq client. Their API is OpenAI-compatible, so plain fetch is all we need.
//
// Groq retires models every few months, and an old name in .env used to make every AI call fail
// with a vague error. Now a retired or unknown model is swapped for the next one that's actually
// available on your key, the swap is logged once, and real errors are passed on word for word.
const { UserError } = require('../lib/util');

const sleep = (ms) => new Promise((res) => setTimeout(res, ms));

// Two OpenAI-compatible brains. Groq runs everything by default; if a NVIDIA key
// is in .env, main + router move to NVIDIA (GLM-5.3 and friends) and Groq keeps
// vision + guard, which NVIDIA doesn't cover the same way.
const PROVIDERS = {
  groq: {
    label: 'Groq',
    base: () => (process.env.GROQ_BASE_URL || 'https://api.groq.com/openai/v1').replace(/\/+$/, ''),
    key: () => process.env.GROQ_API_KEY?.trim(),
    keyEnv: 'GROQ_API_KEY',
  },
  nvidia: {
    label: 'NVIDIA',
    base: () => (process.env.NVIDIA_BASE_URL || 'https://integrate.api.nvidia.com/v1').replace(/\/+$/, ''),
    key: () => process.env.NVIDIA_API_KEY?.trim(),
    keyEnv: 'NVIDIA_API_KEY',
  },
  custom: {
    label: 'custom provider',
    base: () => (process.env.AI_BASE_URL || '').replace(/\/+$/, ''),
    key: () => process.env.AI_API_KEY?.trim(),
    keyEnv: 'AI_API_KEY',
  },
};
const providerFor = (job) => {
  if (job !== 'main' && job !== 'router') return 'groq';
  if (PROVIDERS.custom.key() && PROVIDERS.custom.base()) return 'custom';
  if (PROVIDERS.nvidia.key()) return 'nvidia';
  return 'groq';
};
const customPrefer = (job) => {
  const envName = job === 'router' ? 'AI_ROUTER_MODEL' : 'AI_MODEL';
  const list = (process.env.AI_MODELS || '')
    .split(',')
    .map((m) => m.trim())
    .filter(Boolean);
  return [process.env[envName], ...list].filter(Boolean);
};

// What each job prefers, best first. The first one your key can use wins.
const PREFER = {
  main: ['openai/gpt-oss-120b', 'qwen/qwen3.8-27b', 'openai/gpt-oss-20b'],
  router: ['openai/gpt-oss-20b', 'openai/gpt-oss-120b', 'qwen/qwen3.8-27b'],
  vision: ['qwen/qwen3.8-27b'],
  guard: ['openai/gpt-oss-safeguard-20b', 'openai/gpt-oss-20b'],
};
const NVIDIA_PREFER = {
  main: ['z-ai/glm-5.3', 'moonshotai/kimi-k3', 'z-ai/glm-5.3-flash', 'moonshotai/kimi-k2.6'],
  router: ['z-ai/glm-5.3-flash', 'moonshotai/kimi-k2.6', 'z-ai/glm-5.3'],
  vision: [],
  guard: [],
};
const ENV = {
  main: 'GROQ_MODEL',
  router: 'GROQ_ROUTER_MODEL',
  vision: 'GROQ_VISION_MODEL',
  guard: 'GROQ_GUARD_MODEL',
};
const NVIDIA_ENV = { main: 'NVIDIA_MODEL', router: 'NVIDIA_ROUTER_MODEL' };

const availableByProvider = new Map(); // provider -> Set of model ids this key can use, fetched once
const swapped = new Map(); // model the config asked for -> model we actually use // model the config asked for -> model we actually use

class GroqError extends UserError {
  constructor(message, status, detail) {
    super(message);
    this.status = status;
    this.detail = detail;
  }
}

async function listModels(provider = 'groq') {
  if (availableByProvider.has(provider)) return availableByProvider.get(provider);
  const { base, key } = PROVIDERS[provider];
  const res = await fetch(`${base()}/models`, {
    headers: { Authorization: `Bearer ${key()}` },
    signal: AbortSignal.timeout(15000),
  }).catch(() => null);
  if (!res?.ok) return null;
  const json = await res.json().catch(() => null);
  const set = new Set((json?.data || []).filter((m) => m.active !== false).map((m) => m.id));
  availableByProvider.set(provider, set);
  return set;
}

// The model for a job: .env first, unless Groq has told us that one is gone
function modelFor(job = 'main', providerOverride) {
  const provider = providerOverride || providerFor(job);
  const prefer =
    provider === 'nvidia'
      ? NVIDIA_PREFER
      : provider === 'custom'
        ? { main: customPrefer('main'), router: customPrefer('router'), vision: [], guard: [] }
        : PREFER;
  const envName =
    provider === 'nvidia'
      ? NVIDIA_ENV[job]
      : provider === 'custom'
        ? job === 'router'
          ? 'AI_ROUTER_MODEL'
          : 'AI_MODEL'
        : ENV[job];
  const configured = (envName && process.env[envName]) || prefer[job][0];
  return swapped.get(configured) || configured;
}

async function replacementFor(model, job, provider = 'groq') {
  const models = await listModels(provider);
  const prefer =
    provider === 'nvidia'
      ? NVIDIA_PREFER
      : provider === 'custom'
        ? { main: customPrefer('main'), router: customPrefer('router'), vision: [], guard: [] }
        : PREFER;
  const options = [...prefer[job], ...prefer.main];
  const pick = options.find((m) => m !== model && (!models || models.has(m)));
  if (pick) {
    swapped.set(model, pick);
    console.warn(
      `[${provider}] "${model}" isn't available any more, using "${pick}" instead. Update the model env var for ${job} in .env to silence this.`,
    );
  }
  return pick;
}

function errorText(status, detail) {
  try {
    const e = JSON.parse(detail).error;
    return { message: e?.message || detail, code: e?.code || e?.type || '' };
  } catch {
    return { message: String(detail || '').slice(0, 300), code: '' };
  }
}

// Reasoning models sometimes leave their thinking in the text; nobody in Discord needs that
function clean(message) {
  if (typeof message?.content === 'string')
    message.content = message.content.replace(/<think>[\s\S]*?<\/think>/g, '').trim();
  return message;
}

async function chatWithProvider(body, { attempts = 3, job = 'main', provider: forcedProvider } = {}) {
  const provider = forcedProvider || providerFor(job);
  const { label, keyEnv } = PROVIDERS[provider];
  const key = PROVIDERS[provider].key();
  if (!key)
    throw new UserError(`My AI brain isn't plugged in yet. The bot owner needs to add ${keyEnv} to .env.`);

  let model = body.model ? swapped.get(body.model) || body.model : modelFor(job, provider);
  let dropReasoning = false;
  let dropTools = false;
  for (let i = 1; i <= attempts + 1; i++) {
    const payload = { temperature: 0.3, max_completion_tokens: 1024, ...body, model };
    // gpt-oss thinks before answering; "low" keeps replies quick and the token bill small
    if (model.startsWith('openai/gpt-oss') && !payload.reasoning_effort) payload.reasoning_effort = 'low';
    if (dropReasoning) delete payload.reasoning_effort;
    if (dropTools) {
      delete payload.tools;
      delete payload.tool_choice;
    }
    if (provider !== 'groq') {
      // Other OpenAI-compatible endpoints speak plain max_tokens, unlike Groq
      payload.max_tokens = payload.max_completion_tokens;
      delete payload.max_completion_tokens;
      delete payload.reasoning_effort;
    }
    const res = await fetch(`${PROVIDERS[provider].base()}/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(60000),
    }).catch((e) => ({ ok: false, status: 0, text: async () => e.message, headers: new Map() }));

    if (res.ok) return clean((await res.json()).choices[0].message);

    const raw = await res.text();
    const { message, code } = errorText(res.status, raw);
    const last = i > attempts;
    // Retired or misspelled model: switch to one that works and go again straight away
    if ((code === 'model_decommissioned' || code === 'model_not_found' || res.status === 404) && !last) {
      const next = await replacementFor(model, job, provider);
      if (next) {
        model = next;
        continue;
      }
    }
    // Rate limits: free tier is 30 requests and 8K tokens a minute per model
    if (res.status === 429 && !last && i < attempts) {
      const wait = Number(res.headers.get?.('retry-after')) || 4 * i;
      if (wait <= 20) {
        await sleep(wait * 1000);
        continue;
      }
    }
    // Malformed tool calls / JSON-mode output happen with gpt-oss now and then; a retry usually lands.
    // "Tool choice is none" is deterministic though, so cycle the knobs Groq trips on:
    // first drop reasoning_effort, then drop tools entirely and take a plain-text answer.
    const toolCallFailed =
      res.status === 400 &&
      (code === 'tool_use_failed' ||
        code === 'json_validate_failed' ||
        message.includes('Failed to validate JSON') ||
        message.includes('Tool choice is none'));
    if (toolCallFailed && !last) {
      if (message.includes('Tool choice is none')) {
        if (!dropReasoning) dropReasoning = true;
        else dropTools = true;
      }
      continue;
    }
    if ((res.status >= 500 || res.status === 0) && i < attempts) {
      await sleep(1500 * i);
      continue;
    }

    console.error(`[${provider}] ${res.status} ${code} on ${model}: ${message}`);
    if (res.status === 401)
      throw new GroqError(
        `${label} rejected the API key. The bot owner should check ${keyEnv} in .env (no quotes or spaces).`,
        401,
        message,
      );
    if (res.status === 413 || code === 'request_too_large')
      throw new GroqError(
        `That request was too big for the ${label} free tier. Try asking for fewer things at once.`,
        413,
        message,
      );
    if (res.status === 429) throw new GroqError(`${label} is rate limiting me: ${message}`, 429, message);
    if (res.status === 0) throw new GroqError(`I couldn't reach ${label}: ${message}`, 0, message);
    throw new GroqError(`${label} said: ${message}`, res.status, message);
  }
  throw new GroqError('Groq kept failing, so I gave up. Check the console for details.', 0, '');
}

// Free-tier daily caps get exhausted (429/402) — fall back to Groq instead of dying for the day
async function chat(body, opts = {}) {
  try {
    return await chatWithProvider(body, opts);
  } catch (e) {
    const job = opts.job || 'main';
    const provider = providerFor(job);
    if (provider !== 'groq' && (e.status === 429 || e.status === 402) && PROVIDERS.groq.key()) {
      console.warn(`[${provider}] exhausted (${e.status}) on ${job}, falling back to groq`);
      return chatWithProvider(body, { ...opts, provider: 'groq' });
    }
    throw e;
  }
}

// Used by `aistatus` and on startup, so the owner can see what's wrong without guessing
async function check() {
  if (!PROVIDERS.groq.key() && !PROVIDERS.nvidia.key() && !PROVIDERS.custom.key())
    return {
      ok: false,
      message: 'No AI API key is set in .env (GROQ_API_KEY, NVIDIA_API_KEY, or AI_API_KEY).',
    };
  availableByProvider.clear();
  const picks = {};
  for (const job of Object.keys(PREFER)) {
    const provider = providerFor(job);
    const models = await listModels(provider);
    if (!models) {
      picks[job] = null;
      continue;
    }
    const prefer =
      provider === 'nvidia'
        ? NVIDIA_PREFER
        : provider === 'custom'
          ? { main: customPrefer('main'), router: customPrefer('router'), vision: [], guard: [] }
          : PREFER;
    const envName =
      provider === 'nvidia'
        ? NVIDIA_ENV[job]
        : provider === 'custom'
          ? job === 'router'
            ? 'AI_ROUTER_MODEL'
            : 'AI_MODEL'
          : ENV[job];
    const want = (envName && process.env[envName]) || prefer[job][0];
    picks[job] = models.has(want)
      ? want
      : prefer[job].find((m) => models.has(m)) || prefer.main.find((m) => models.has(m)) || null;
    if (picks[job] && picks[job] !== want) swapped.set(want, picks[job]);
  }
  try {
    const reply = await chat(
      { messages: [{ role: 'user', content: 'Reply with just: pong' }], max_completion_tokens: 200 },
      { attempts: 1 },
    );
    return { ok: true, message: `Working. Test reply: "${String(reply.content).slice(0, 40)}"`, picks };
  } catch (e) {
    return { ok: false, message: e.message, picks };
  }
}

module.exports = {
  chat,
  check,
  modelFor,
  GroqError,
  PREFER,
  NVIDIA_PREFER,
  providerFor,
  _reset: () => (availableByProvider.clear(), swapped.clear()),
};
