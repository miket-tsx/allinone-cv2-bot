// Opt-in AI moderation on Groq (GPT-OSS Safeguard). It reads messages in the chosen channels and
// either flags them in the mod log or deletes them, depending on the server's setting.
// It's a second pair of eyes, not a replacement for real mods: it makes mistakes both ways.
const { chat } = require('./groq');
const db = require('../lib/db');
const { sendLog } = require('../lib/log');
const { card, C, trunc } = require('../lib/ui');

const PER_MINUTE = 3; // Groq's free tier gives the safeguard model 3 requests a minute, shared by every server

const CATEGORIES = {
  S1: 'Violent crimes',
  S2: 'Non-violent crimes',
  S3: 'Sex-related crimes',
  S4: 'Child sexual exploitation',
  S5: 'Defamation',
  S6: 'Specialized advice',
  S7: 'Privacy',
  S8: 'Intellectual property',
  S9: 'Indiscriminate weapons',
  S10: 'Hate',
  S11: 'Suicide and self-harm',
  S12: 'Sexual content',
  S13: 'Elections',
  S14: 'Code interpreter abuse',
};
// These are noisy in normal chat ("I'm gonna kill this boss"), so they're ignored unless asked for
const DEFAULT_IGNORE = ['S5', 'S6', 'S7', 'S8', 'S13', 'S14'];

// Llama Guard was retired on Groq, so GPT-OSS Safeguard does the job now. It follows a written
// policy, which keeps the same S1-S14 categories so server settings carry over.
const POLICY = `You are a content moderator for a casual Discord chat. Classify the user's message against these categories:
${Object.entries(CATEGORIES)
  .map(([k, v]) => `${k}: ${v}`)
  .join('\n')}
Gaming talk, jokes, banter and swearing that isn't aimed at a group are fine. Only flag clear violations.
Answer with exactly one line: "safe", or "unsafe" followed by the codes, e.g. "unsafe S10".`;

let calls = []; // timestamps across every server, to stay under Groq's limit

// Llama Guard answers "safe", or "unsafe" with the category codes on the next line
function parse(reply) {
  const text = String(reply || '')
    .trim()
    .toLowerCase();
  if (!text.startsWith('unsafe')) return { safe: true, codes: [] };
  const codes = [...new Set((text.match(/s\d{1,2}/g) || []).map((c) => c.toUpperCase()))];
  return { safe: false, codes };
}

async function classify(content) {
  const reply = await chat(
    {
      temperature: 0,
      max_completion_tokens: 300,
      messages: [
        { role: 'system', content: POLICY },
        { role: 'user', content: trunc(content, 2000) },
      ],
    },
    { attempts: 1, job: 'guard' },
  );
  return parse(reply.content);
}

function shouldCheck(message) {
  const cfg = db.guild(message.guild.id).ai.moderation;
  if (!cfg.enabled || !process.env.GROQ_API_KEY) return false;
  if ((message.content || '').length < 6) return false;
  if (
    cfg.channels.length &&
    !cfg.channels.includes(message.channel.id) &&
    !cfg.channels.includes(message.channel.parentId)
  )
    return false;
  if (message.member?.permissions.has('ManageMessages')) return false;
  const now = Date.now();
  calls = calls.filter((t) => now - t < 60_000);
  if (calls.length >= (Number(process.env.AI_MOD_PER_MINUTE) || PER_MINUTE)) return false;
  calls.push(now);
  return true;
}

async function moderate(message) {
  if (!shouldCheck(message)) return;
  const cfg = db.guild(message.guild.id).ai.moderation;
  const result = await classify(message.content).catch((e) => {
    console.warn(`[aimod] ${e.message}`);
    return null;
  });
  if (!result || result.safe) return;
  const ignore = cfg.ignore || DEFAULT_IGNORE;
  const codes = result.codes.filter((c) => !ignore.includes(c));
  if (!codes.length) return;
  const labels = codes.map((c) => `${CATEGORIES[c] || c} (${c})`).join(', ');
  let action = 'Flagged for review';
  if (cfg.action === 'delete') {
    const gone = await message
      .delete()
      .then(() => true)
      .catch(() => false);
    if (gone) {
      action = 'Message deleted';
      message.channel
        .send({
          ...card({
            description: `⚠️ <@${message.author.id}>, a message of yours was removed by AI moderation. If that was a mistake, a mod can sort it out.`,
            color: C.warn,
          }),
          allowedMentions: { users: [message.author.id] },
        })
        .then((m) => setTimeout(() => m.delete().catch(() => {}), 10_000))
        .catch(() => {});
    }
  }
  sendLog(message.guild, {
    title: '🤖 AI moderation',
    color: C.mod,
    description: trunc(message.content, 800),
    fields: [
      ['Member', `<@${message.author.id}> (${message.author.username})`],
      ['Channel', `<#${message.channel.id}>`],
      ['Category', labels],
      ['Action', action],
      ['Jump', cfg.action === 'delete' ? null : `[message](${message.url})`],
    ],
    footer: 'AI moderation can be wrong. Double-check before punishing anyone.',
  });
}

module.exports = { moderate, classify, parse, CATEGORIES, DEFAULT_IGNORE };
