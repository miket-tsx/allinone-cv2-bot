// Writing helpers: stats, readability, cleanup, formatting and list tools for text people paste in.
const { card, C, trunc } = require('../lib/ui');
const { assert, codeblock, shuffle } = require('../lib/util');

const s = (name = 'text', description = 'Your text') => ({
  name,
  type: 'string',
  required: true,
  description,
});
const words = (t) => t.match(/[\p{L}\p{N}'’-]+/gu) || [];
const sentences = (t) => t.split(/(?<=[.!?])\s+/).filter((x) => x.trim());
const syllables = (w) => {
  w = w.toLowerCase().replace(/[^a-z]/g, '');
  if (w.length <= 3) return 1;
  return (
    (
      w
        .replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '')
        .replace(/^y/, '')
        .match(/[aeiouy]{1,2}/g) || []
    ).length || 1
  );
};
const out = (title, body) => card({ title, description: codeblock(body), color: C.info });
const lines = (t) => t.split('\n');
const STOP = new Set(
  'the a an and or but of to in on at for with is are was were be been it this that as by from i you he she we they my your his her our their not no so if then than there here have has had do does did will would can could should just very really'.split(
    ' ',
  ),
);

const cmds = [
  [
    'wordcount',
    'Words, characters, sentences and paragraphs in your text',
    (t) =>
      card({
        title: '📝 Text stats',
        fields: [
          ['Words', words(t).length],
          ['Characters', t.length],
          ['Without spaces', t.replace(/\s/g, '').length],
          ['Sentences', sentences(t).length],
          ['Paragraphs', t.split(/\n\s*\n/).filter((x) => x.trim()).length],
          ['Reading time', `${Math.max(1, Math.round(words(t).length / 238))} min`],
        ],
        color: C.info,
      }),
  ],
  [
    'readability',
    'How easy your text is to read (Flesch score and grade level)',
    (t) => {
      const w = words(t),
        sn = Math.max(1, sentences(t).length),
        sy = w.reduce((n, x) => n + syllables(x), 0);
      assert(w.length >= 10, 'Give me at least a couple of sentences.');
      const ease = 206.835 - 1.015 * (w.length / sn) - 84.6 * (sy / w.length);
      const grade = 0.39 * (w.length / sn) + 11.8 * (sy / w.length) - 15.59;
      return card({
        title: '📖 Readability',
        fields: [
          [
            'Reading ease',
            `${ease.toFixed(0)} (${ease > 80 ? 'very easy' : ease > 60 ? 'plain English' : ease > 40 ? 'fairly hard' : 'hard'})`,
          ],
          ['Grade level', grade.toFixed(1)],
          ['Avg sentence', `${(w.length / sn).toFixed(1)} words`],
          ['Avg word', `${(sy / w.length).toFixed(2)} syllables`],
        ],
        color: C.info,
      });
    },
  ],
  [
    'wordfreq',
    'Most used words in your text (ignoring filler words)',
    (t) => {
      const f = {};
      words(t.toLowerCase())
        .filter((w) => !STOP.has(w) && w.length > 2)
        .forEach((w) => (f[w] = (f[w] || 0) + 1));
      return out(
        'Top words',
        Object.entries(f)
          .sort((a, b) => b[1] - a[1])
          .slice(0, 20)
          .map(([w, n]) => `${String(n).padStart(3)} ${w}`)
          .join('\n') || 'nothing',
      );
    },
  ],
  [
    'charfreq',
    'How often each letter appears',
    (t) => {
      const f = {};
      for (const ch of t.toLowerCase().replace(/[^a-z]/g, '')) f[ch] = (f[ch] || 0) + 1;
      const max = Math.max(1, ...Object.values(f));
      return out(
        'Letters',
        Object.entries(f)
          .sort((a, b) => b[1] - a[1])
          .map(([c, n]) => `${c} ${'█'.repeat(Math.round((n / max) * 20))} ${n}`)
          .join('\n') || 'no letters',
      );
    },
  ],
  [
    'longestword',
    'The longest words in your text',
    (t) =>
      `📏 ${[...new Set(words(t))]
        .sort((a, b) => b.length - a.length)
        .slice(0, 5)
        .map((w) => `**${w}** (${w.length})`)
        .join(', ')}`,
  ],
  [
    'syllables',
    'Syllable count of each word',
    (t) =>
      out(
        'Syllables',
        words(t)
          .slice(0, 60)
          .map((w) => `${w} ${syllables(w)}`)
          .join('\n'),
      ),
  ],
  [
    'haikucheck',
    'Check whether three lines follow 5-7-5 syllables',
    (t) => {
      const ls = t
        .split(/\n|\//)
        .map((x) => x.trim())
        .filter(Boolean);
      assert(ls.length === 3, 'Write three lines, separated by new lines or /.');
      const n = ls.map((l) => words(l).reduce((s2, w) => s2 + syllables(w), 0));
      return `${n.join('-') === '5-7-5' ? '✅ That is a haiku!' : '❌ Not quite.'} Syllables: **${n.join('-')}** (roughly counted)`;
    },
  ],
  [
    'passivevoice',
    'Spot passive voice in your writing',
    (t) => {
      const hits = t.match(/\b(am|is|are|was|were|be|been|being)\s+(\w+ed|\w+en)\b/gi) || [];
      return hits.length
        ? `🔍 Possible passive voice (${hits.length}): ${[...new Set(hits)]
            .slice(0, 15)
            .map((h) => `"${h}"`)
            .join(', ')}`
        : '✅ No passive voice spotted.';
    },
  ],
  [
    'fillerwords',
    'Find filler and weak words (very, really, just...)',
    (t) => {
      const F = [
        'very',
        'really',
        'just',
        'actually',
        'basically',
        'literally',
        'totally',
        'quite',
        'somewhat',
        'kind of',
        'sort of',
        'in order to',
        'honestly',
        'stuff',
        'things',
      ];
      const found = F.map((f) => [
        f,
        (t.toLowerCase().match(new RegExp(`\\b${f}\\b`, 'g')) || []).length,
      ]).filter(([, n]) => n);
      return found.length
        ? `✂️ ${found.map(([f, n]) => `**${f}** ×${n}`).join(', ')}`
        : '✅ No filler words found.';
    },
  ],
  [
    'repeated',
    'Words repeated right after each other ("the the")',
    (t) => {
      const hits = t.match(/\b(\w+)\s+\1\b/gi) || [];
      return hits.length
        ? `🔁 ${hits
            .slice(0, 15)
            .map((h) => `"${h}"`)
            .join(', ')}`
        : '✅ No doubled words.';
    },
  ],
  [
    'trimspaces',
    'Clean up extra spaces and blank lines',
    (t) =>
      out(
        'Cleaned',
        t
          .replace(/[ \t]+/g, ' ')
          .replace(/ *\n */g, '\n')
          .replace(/\n{3,}/g, '\n\n')
          .trim(),
      ),
  ],
  [
    'removeemoji',
    'Strip emoji from text',
    (t) => out('No emoji', t.replace(/\p{Extended_Pictographic}|<a?:\w+:\d+>/gu, '').replace(/\s{2,}/g, ' ')),
  ],
  [
    'removepunctuation',
    'Strip punctuation from text',
    (t) => out('No punctuation', t.replace(/[^\p{L}\p{N}\s]/gu, '')),
  ],
  ['removenumbers', 'Strip digits from text', (t) => out('No numbers', t.replace(/\d/g, ''))],
  [
    'removeaccents',
    'Turn é, ñ, ü and friends into plain letters',
    (t) => out('Plain', t.normalize('NFD').replace(/[\u0300-\u036f]/g, '')),
  ],
  [
    'extractemails',
    'Pull email addresses out of text',
    (t) => out('Emails', [...new Set(t.match(/[\w.+-]+@[\w-]+\.[\w.]+/g) || [])].join('\n') || 'none'),
  ],
  [
    'extractlinks',
    'Pull links out of text',
    (t) => out('Links', [...new Set(t.match(/https?:\/\/\S+/g) || [])].join('\n') || 'none'),
  ],
  [
    'extractnumbers',
    'Pull every number out of text',
    (t) => out('Numbers', (t.match(/-?\d+(?:[.,]\d+)?/g) || []).join(', ') || 'none'),
  ],
  [
    'extracthashtags',
    'Pull #hashtags and @mentions out of text',
    (t) =>
      out(
        'Tags',
        `${(t.match(/#\w+/g) || []).join(' ')}\n${(t.match(/@\w+/g) || []).join(' ')}`.trim() || 'none',
      ),
  ],
  [
    'numberlines',
    'Number every line',
    (t) =>
      out(
        'Numbered',
        lines(t)
          .map((l, i) => `${String(i + 1).padStart(3)}. ${l}`)
          .join('\n'),
      ),
  ],
  [
    'bulletlist',
    'Turn lines or comma-separated items into a bullet list',
    (t) =>
      (t.includes('\n') ? lines(t) : t.split(','))
        .map((x) => x.trim())
        .filter(Boolean)
        .map((x) => `• ${x}`)
        .join('\n'),
  ],
  [
    'checklist',
    'Turn lines into a checklist',
    (t) =>
      (t.includes('\n') ? lines(t) : t.split(','))
        .map((x) => x.trim())
        .filter(Boolean)
        .map((x) => `☐ ${x}`)
        .join('\n'),
  ],
  [
    'commalist',
    'Turn lines into one comma-separated list',
    (t) =>
      out(
        'List',
        lines(t)
          .map((x) => x.trim())
          .filter(Boolean)
          .join(', '),
      ),
  ],
  [
    'shufflelines',
    'Shuffle lines or comma-separated items into a random order',
    (t) =>
      out(
        'Shuffled',
        shuffle((t.includes('\n') ? lines(t) : t.split(',')).map((x) => x.trim()).filter(Boolean)).join('\n'),
      ),
  ],
  ['reverselines', 'Reverse the order of lines', (t) => out('Reversed', lines(t).reverse().join('\n'))],
  [
    'wrap',
    'Wrap text at 60 characters per line',
    (t) =>
      out(
        'Wrapped',
        t
          .split('\n')
          .map((p) => p.replace(/(.{1,60})(\s+|$)/g, '$1\n').trim())
          .join('\n'),
      ),
  ],
  [
    'justify',
    'Centre each line of text',
    (t) => {
      const ls = lines(t);
      const w = Math.max(...ls.map((l) => l.length));
      return out('Centred', ls.map((l) => ' '.repeat(Math.floor((w - l.length) / 2)) + l).join('\n'));
    },
  ],
  [
    'boxtext',
    'Draw a box around text',
    (t) => {
      const ls = lines(t);
      const w = Math.max(...ls.map((l) => l.length));
      return out(
        'Box',
        [`┌${'─'.repeat(w + 2)}┐`, ...ls.map((l) => `│ ${l.padEnd(w)} │`), `└${'─'.repeat(w + 2)}┘`].join(
          '\n',
        ),
      );
    },
  ],
  [
    'markdowntable',
    'Turn "a | b" lines into a Discord-friendly table',
    (t) => {
      const rows = lines(t).map((l) => l.split('|').map((x) => x.trim()));
      const w = rows[0].map((_, i) => Math.max(...rows.map((r) => (r[i] || '').length)));
      return out(
        'Table',
        rows
          .map(
            (r, j) =>
              r.map((c, i) => (c || '').padEnd(w[i])).join(' │ ') +
              (j === 0 ? `\n${w.map((x) => '─'.repeat(x)).join('─┼─')}` : ''),
          )
          .join('\n'),
      );
    },
  ],
  [
    'initials',
    'Initials of a name or phrase',
    (t) =>
      `🔠 **${words(t)
        .map((w) => w[0].toUpperCase())
        .join('')}**`,
  ],
  [
    'abbreviate',
    'Shorten long words in text (internationalization → i18n)',
    (t) =>
      out(
        'Abbreviated',
        t.replace(/\b(\w)(\w{4,})(\w)\b/g, (m, a, b, c) => `${a}${b.length}${c}`),
      ),
  ],
  [
    'firstletters',
    'First letter of every word, handy for memorising',
    (t) =>
      out(
        'First letters',
        t
          .split('\n')
          .map((l) =>
            words(l)
              .map((w) => w[0])
              .join(' '),
          )
          .join('\n'),
      ),
  ],
  [
    'alternatingcaps',
    'tExT lIkE tHiS, word by word',
    (t) =>
      t
        .split(' ')
        .map((w, i) => (i % 2 ? w.toUpperCase() : w.toLowerCase()))
        .join(' '),
  ],
  [
    'wordsorter',
    'Sort words by length',
    (t) =>
      out(
        'By length',
        [...new Set(words(t))].sort((a, b) => a.length - b.length || a.localeCompare(b)).join(' '),
      ),
  ],
  [
    'isogram',
    'Check whether a word has no repeating letters',
    (t) => {
      const w = t.toLowerCase().replace(/[^a-z]/g, '');
      return new Set(w).size === w.length ? `✅ **${t}** is an isogram.` : `❌ **${t}** repeats letters.`;
    },
  ],
  [
    'pangram',
    'Check whether text uses every letter of the alphabet',
    (t) => {
      const miss = 'abcdefghijklmnopqrstuvwxyz'.split('').filter((c) => !t.toLowerCase().includes(c));
      return miss.length ? `❌ Missing: ${miss.join(' ')}` : '✅ That is a pangram!';
    },
  ],
  [
    'scrabblescore',
    'Scrabble score of a word',
    (t) => {
      const V = {
        a: 1,
        b: 3,
        c: 3,
        d: 2,
        e: 1,
        f: 4,
        g: 2,
        h: 4,
        i: 1,
        j: 8,
        k: 5,
        l: 1,
        m: 3,
        n: 1,
        o: 1,
        p: 3,
        q: 10,
        r: 1,
        s: 1,
        t: 1,
        u: 1,
        v: 4,
        w: 4,
        x: 8,
        y: 4,
        z: 10,
      };
      return `🔤 **${t}** scores **${[...t.toLowerCase()].reduce((n, c) => n + (V[c] || 0), 0)}** in Scrabble.`;
    },
  ],
  [
    'wordvalue',
    'Add up letters as numbers (a=1, b=2...)',
    (t) =>
      `🔢 **${t}** = **${[...t.toLowerCase()].reduce((n, c) => n + (c >= 'a' && c <= 'z' ? c.charCodeAt(0) - 96 : 0), 0)}**`,
  ],
  [
    'soundex',
    'Soundex code of a name (sounds-alike matching)',
    (t) => {
      const w = t.toUpperCase().replace(/[^A-Z]/g, '');
      assert(w, 'Give me a name.');
      const M = {
        B: 1,
        F: 1,
        P: 1,
        V: 1,
        C: 2,
        G: 2,
        J: 2,
        K: 2,
        Q: 2,
        S: 2,
        X: 2,
        Z: 2,
        D: 3,
        T: 3,
        L: 4,
        M: 5,
        N: 5,
        R: 6,
      };
      let code = w[0],
        last = M[w[0]];
      for (const ch of w.slice(1)) {
        const d = M[ch];
        if (d && d !== last) code += d;
        if (ch !== 'H' && ch !== 'W') last = d;
      }
      return `🔊 Soundex of **${t}**: \`${code.padEnd(4, '0').slice(0, 4)}\``;
    },
  ],
  [
    'levenshtein',
    'How many edits turn one word into another (separate with |)',
    (t) => {
      const [a, b] = t.split('|').map((x) => x.trim());
      assert(a !== undefined && b !== undefined, 'Separate the two words with |');
      const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
      for (let j = 1; j <= b.length; j++) d[0][j] = j;
      for (let i = 1; i <= a.length; i++)
        for (let j = 1; j <= b.length; j++)
          d[i][j] = Math.min(
            d[i - 1][j] + 1,
            d[i][j - 1] + 1,
            d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
          );
      return `✏️ **${a}** → **${b}**: ${d[a.length][b.length]} edits`;
    },
  ],
  [
    'similarity',
    'How similar two texts are, in % (separate with |)',
    (t) => {
      const [a, b] = t.split('|').map((x) => new Set(words(x.toLowerCase())));
      assert(b, 'Separate the two texts with |');
      const inter = [...a].filter((x) => b.has(x)).length;
      return `🔗 ${((inter / (new Set([...a, ...b]).size || 1)) * 100).toFixed(1)}% word overlap`;
    },
  ],
  [
    'textdiff',
    'Words added and removed between two texts (separate with |)',
    (t) => {
      const [a, b] = t.split('|').map((x) => words(x));
      assert(b, 'Separate the two texts with |');
      return `➖ ${a.filter((w) => !b.includes(w)).join(' ') || 'nothing'}\n➕ ${b.filter((w) => !a.includes(w)).join(' ') || 'nothing'}`;
    },
  ],
  [
    'spongebob',
    'mOcKiNg SpOnGeBoB text, randomised',
    (t) => [...t].map((c) => (Math.random() > 0.5 ? c.toUpperCase() : c.toLowerCase())).join(''),
  ],
  [
    'uwu',
    'Translate text into uwu speak',
    (t) =>
      t
        .replace(/[rl]/g, 'w')
        .replace(/[RL]/g, 'W')
        .replace(/n([aeiou])/g, 'ny$1')
        .replace(/ove/g, 'uv') + ' uwu',
  ],
  [
    'shakespeare',
    'Make text sound a bit Shakespearean',
    (t) => {
      const D = {
        you: 'thou',
        your: 'thy',
        yours: 'thine',
        are: 'art',
        is: 'be',
        hello: 'good morrow',
        hi: 'hail',
        yes: 'aye',
        no: 'nay',
        my: 'mine',
        friend: 'good fellow',
        before: 'ere',
        often: 'oft',
        why: 'wherefore',
        over: "o'er",
        never: "ne'er",
      };
      return `🎭 ${t.replace(/\b\w+\b/g, (w) => D[w.toLowerCase()] ?? w)}`;
    },
  ],
  [
    'australian',
    'Flip text upside down and reverse it',
    (t) => {
      const F = 'abcdefghijklmnopqrstuvwxyz';
      const T = 'ɐqɔpǝɟƃɥᴉɾʞlɯuodbɹsʇnʌʍxʎz';
      return [...t.toLowerCase()]
        .reverse()
        .map((c) => T[F.indexOf(c)] || c)
        .join('');
    },
  ],
  [
    'textstats',
    'Upper/lower case, digits, spaces and symbols in your text',
    (t) =>
      card({
        title: '🔍 Character types',
        fields: [
          ['Uppercase', (t.match(/[A-Z]/g) || []).length],
          ['Lowercase', (t.match(/[a-z]/g) || []).length],
          ['Digits', (t.match(/\d/g) || []).length],
          ['Spaces', (t.match(/ /g) || []).length],
          ['Emoji', (t.match(/\p{Extended_Pictographic}/gu) || []).length],
          ['Other', (t.match(/[^\w\s]/g) || []).length],
        ],
        color: C.info,
      }),
  ],
  [
    'tweetlength',
    'Does it fit on X/Twitter, Bluesky, Threads and an SMS?',
    (t) => {
      const n = [...t].length;
      const f = (max) => (n <= max ? `✅ ${max - n} left` : `❌ ${n - max} over`);
      return card({
        title: `✏️ ${n} characters`,
        fields: [
          ['X / Twitter (280)', f(280)],
          ['Bluesky (300)', f(300)],
          ['Threads (500)', f(500)],
          ['SMS (160)', f(160)],
          ['Discord (2000)', f(2000)],
        ],
        color: C.info,
      });
    },
  ],
  [
    'nicknamecheck',
    'Can this be a Discord nickname? (1-32 chars, no @#:```)',
    (t) =>
      t.length < 1 || t.length > 32
        ? `❌ ${t.length} characters, nicknames take 1-32.`
        : /[@#:`]|discord/i.test(t)
          ? '❌ Contains characters or words Discord blocks in names.'
          : `✅ **${t}** works as a nickname.`,
  ],
  [
    'capitalizesentences',
    'Capitalise the first letter of every sentence',
    (t) =>
      out(
        'Fixed',
        t.replace(/(^\s*|[.!?]\s+)([a-z])/g, (m, a, b) => a + b.toUpperCase()).replace(/\bi\b/g, 'I'),
      ),
  ],
  [
    'countvowels',
    'Vowels and consonants in your text',
    (t) =>
      `🔤 Vowels **${(t.match(/[aeiou]/gi) || []).length}** · consonants **${(t.match(/[b-df-hj-np-tv-z]/gi) || []).length}**`,
  ],
  [
    'randomline',
    'Pick a random line or comma-separated item (great for raffles)',
    (t) => {
      const items = (t.includes('\n') ? lines(t) : t.split(',')).map((x) => x.trim()).filter(Boolean);
      assert(items.length, 'Give me some lines to pick from.');
      return `🎯 **${items[Math.floor(Math.random() * items.length)]}** (out of ${items.length})`;
    },
  ],
  [
    'dedupewords',
    'Remove repeated words, keeping the first of each',
    (t) => {
      const seen = new Set();
      return out(
        'Deduped',
        t
          .split(/\s+/)
          .filter((w) => {
            const k = w.toLowerCase();
            if (seen.has(k)) return false;
            seen.add(k);
            return true;
          })
          .join(' '),
      );
    },
  ],
  [
    'splittext',
    'Split long text into Discord-sized 2000-character chunks',
    (t) => {
      const parts = t.match(/[\s\S]{1,1900}(?:\s|$)/g) || [t];
      return card({
        title: `✂️ ${parts.length} part${parts.length === 1 ? '' : 's'}`,
        description: parts
          .map((p, i) => `**Part ${i + 1}:** ${p.length} chars, starts "${p.slice(0, 40).trim()}…"`)
          .join('\n'),
        color: C.info,
      });
    },
  ],
];

module.exports = cmds.map(([name, description, fn]) => ({
  name,
  description,
  category: 'writing',
  generated: true,
  options: [s()],
  run: (ctx, a) => fn(String(a.text).replace(/^```\w*\n?|```$/g, '')),
}));
module.exports.find((c) => c.name === 'australian').name = 'upsidedownrev';
module.exports.find((c) => c.name === 'upsidedownrev').description =
  'Write text upside down, the Australian way';
