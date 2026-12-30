// Chat games. Each game posts a card and waits for answers in the channel (or button presses),
// so there's no state to clean up if the bot restarts mid-game.
const { ActionRowBuilder, ButtonBuilder, ButtonStyle, ComponentType } = require('discord.js');
const { card, C } = require('../lib/ui');
const { assert, pick, randInt, shuffle } = require('../lib/util');

const running = new Set(); // channel ids with a game in progress
const base = { category: 'games', cooldown: 5, guildOnly: true };

// Waits for chat answers in the channel; `check(msg)` returns true for a winning answer
async function collect(ctx, ms, check, onMiss) {
  const ch = ctx.channel;
  assert(!running.has(ch.id), 'A game is already running in this channel.');
  running.add(ch.id);
  try {
    const col = ch.createMessageCollector({ time: ms, filter: (m) => !m.author.bot });
    return await new Promise((resolve) => {
      col.on('collect', (m) => {
        let r;
        try {
          r = check(m);
        } catch (e) {
          console.warn('[games]', e.message);
          return;
        }
        if (r === 'stop') {
          col.stop('lost');
          return resolve(null);
        }
        if (r) {
          col.stop('won');
          resolve(m);
        } else if (onMiss) onMiss(m);
      });
      col.on('end', (_, why) => why !== 'won' && resolve(null));
    });
  } finally {
    running.delete(ch.id);
  }
}

const WORDS =
  'apple banana guitar planet rocket jungle castle dragon puzzle wizard pirate island coffee winter summer laptop camera garden bridge forest silver golden thunder rainbow monster shadow mirror candle bottle pencil window journey galaxy volcano penguin dolphin cactus pyramid compass blanket orange purple yellow hammer ticket museum library battery diamond lantern trumpet violin anchor harbor meadow canyon glacier'.split(
    ' ',
  );
const FIVE =
  'about above actor admit adopt adult after again agent agree ahead alarm album alert alive allow alone along alter angel anger angle angry apart apple apply arena argue arise armor array arrow aside asset audio avoid award aware bacon badge baker basic beach beard beast begin being below bench birth black blade blame blank blast blend bless blind block blood board boost bound brain brand brave bread break brick brief bring broad brown brush build bunch burst buyer cabin cable candy cargo carry catch cause chain chair chalk charm chart chase cheap check chess chest chief child chill chose civil claim class clean clear click climb clock close cloud coach coast color couch count court cover craft crane crash crazy cream crime crisp cross crowd crown cruel crush curve cycle daily dance dealt death delay depth diary dirty dizzy dough draft drama drawn dream dress drink drive eager eagle early earth eight elbow elder elite empty enemy enjoy enter entry equal error event exact exist extra faith false fancy feast fence fever field fifth fight final flame flash fleet flesh float floor flour fluid focus force forge forth found frame fresh front frost fruit funny ghost giant given glass globe glory grace grade grain grand grant grape grass grave great green greet grill group guard guess guest guide habit happy heart heavy hello horse hotel house human humor ideal image index inner input issue jelly jewel joint judge juice knife known label large laser later laugh layer learn lemon level light limit linen liver lunch magic major maker march match maybe mayor medal metal meter might minor mixed model money month moral motor mount mouse mouth movie music nerve never night noble noise north novel nurse ocean offer often olive onion opera orbit order other outer owner paint panel panic paper party pasta peace pearl phone photo piano piece pilot pitch pizza place plain plane plant plate point power press price pride prime print prize proof proud queen quick quiet radio raise range rapid reach ready realm relax reply ride rider ridge right river robot rough round route royal rural salad sauce scale scene scope score sense serve seven shade shake shape share shark sharp sheep shelf shell shift shine shirt shock shoot short shout sight skill sleep slice slide smart smile smoke snake solar solid sound south space spare speak speed spend spice spine spoon sport squad stack staff stage stair stake stand start state steam steel stick still stone store storm story stove style sugar sunny super sweet swing table taste teach tiger title toast today tooth topic total touch tower toxic trace track trade train treat trend trial tribe trick truck truly trust truth twist uncle under union unity upper urban usage usual valid value video virus visit vital vocal voice waste watch water whale wheat wheel white whole woman world worry write wrong youth zebra'.split(
    ' ',
  );
const EMOJI_QUIZ = [
  ['🦁👑', 'the lion king'],
  ['🕷️🧑', 'spiderman'],
  ['❄️👸', 'frozen'],
  ['🧙‍♂️💍', 'lord of the rings'],
  ['🦈🌊', 'jaws'],
  ['🚢🧊', 'titanic'],
  ['👻🔫', 'ghostbusters'],
  ['🦖🏝️', 'jurassic park'],
  ['🐼🥋', 'kung fu panda'],
  ['🏴‍☠️💀⚓', 'pirates of the caribbean'],
  ['🧸🍯', 'winnie the pooh'],
  ['🐠🔍', 'finding nemo'],
  ['🦇🧑', 'batman'],
  ['⭐⚔️', 'star wars'],
  ['🍫🏭', 'charlie and the chocolate factory'],
  ['👽📞🏠', 'et'],
  ['🤖❤️🌱', 'wall-e'],
  ['🐀👨‍🍳', 'ratatouille'],
  ['🏠🎈', 'up'],
  ['🧪⚗️💎', 'breaking bad'],
  ['🐉🔥👑', 'game of thrones'],
  ['🧟🚶', 'the walking dead'],
  ['🔍🎻🧔', 'sherlock'],
  ['⚡👓🧙', 'harry potter'],
  ['🦍🏙️', 'king kong'],
];
const RIDDLES = [
  ["What has keys but can't open locks?", 'piano'],
  ['What gets wetter the more it dries?', 'towel'],
  ['What has a neck but no head?', 'bottle'],
  ['What can you catch but not throw?', 'cold'],
  ["What has hands but can't clap?", 'clock'],
  ['What goes up but never comes down?', 'age'],
  ["What has many teeth but can't bite?", 'comb'],
  ['What runs but never walks?', 'water'],
  ['What is full of holes but still holds water?', 'sponge'],
  ["What has one eye but can't see?", 'needle'],
  ['The more you take, the more you leave behind. What are they?', 'footsteps'],
  ['What belongs to you but others use it more?', 'name'],
  ['What can travel around the world while staying in a corner?', 'stamp'],
  ['What has a head and a tail but no body?', 'coin'],
  ['What building has the most stories?', 'library'],
];

const cmds = [
  {
    name: 'rps',
    description: 'Rock, paper, scissors against me',
    options: [
      {
        name: 'choice',
        type: 'string',
        required: true,
        lower: true,
        choices: ['rock', 'paper', 'scissors'],
        description: 'Your pick',
      },
    ],
    run(ctx, a) {
      const me = pick(['rock', 'paper', 'scissors']);
      const E = { rock: '🪨', paper: '📄', scissors: '✂️' };
      const win = { rock: 'scissors', paper: 'rock', scissors: 'paper' };
      const r = a.choice === me ? "It's a tie!" : win[a.choice] === me ? 'You win! 🎉' : 'I win! 😎';
      return `${E[a.choice]} vs ${E[me]} · ${r}`;
    },
  },
  {
    name: 'guessnumber',
    description: 'Guess the number between 1 and 100 in the chat',
    async run(ctx) {
      const n = randInt(1, 100);
      let tries = 0;
      await ctx.reply(
        card({
          title: '🔢 Guess the number',
          description: "I'm thinking of a number from 1 to 100. Type your guesses! You have 60 seconds.",
          color: C.fun,
        }),
      );
      const w = await collect(ctx, 60000, (m) => {
        const g = Number(m.content);
        if (!Number.isInteger(g)) return false;
        tries++;
        if (g === n) return true;
        m.react(g < n ? '⬆️' : '⬇️').catch(() => {});
        return false;
      });
      return w ? `🎉 ${w.author} got it: **${n}** after ${tries} guesses!` : `⏰ Time's up! It was **${n}**.`;
    },
  },
  {
    name: 'scramble',
    description: 'Unscramble the word first to win',
    async run(ctx) {
      const w = pick(WORDS);
      let s;
      do s = shuffle([...w]).join('');
      while (s === w);
      await ctx.reply(
        card({
          title: '🔀 Unscramble',
          description: `**${s.toUpperCase()}**\nFirst to type the word wins. 30 seconds.`,
          color: C.fun,
        }),
      );
      const m = await collect(ctx, 30000, (x) => x.content.trim().toLowerCase() === w);
      return m ? `🎉 ${m.author} unscrambled **${w}**!` : `⏰ Nobody got it. It was **${w}**.`;
    },
  },
  {
    name: 'typerace',
    description: 'Type the sentence fastest to win',
    async run(ctx) {
      const sentence = shuffle([...WORDS])
        .slice(0, 7)
        .join(' ');
      const shown = sentence.split('').join('\u200b'); // stops copy-paste
      await ctx.reply(
        card({ title: '⌨️ Type race', description: `Type this exactly:\n**${shown}**`, color: C.fun }),
      );
      const start = Date.now();
      const m = await collect(ctx, 45000, (x) => x.content.trim().toLowerCase() === sentence);
      if (!m) return "⏰ Nobody finished. Copy-paste doesn't work, by the way.";
      const secs = (Date.now() - start) / 1000;
      return `🏁 ${m.author} wins in **${secs.toFixed(1)}s** (${Math.round(sentence.length / 5 / (secs / 60))} WPM)!`;
    },
  },
  {
    name: 'mathrace',
    description: 'Solve the sum first to win',
    async run(ctx) {
      const op = pick(['+', '-', '×']);
      const a = randInt(12, 99),
        b = randInt(2, op === '×' ? 15 : 99);
      const ans = op === '+' ? a + b : op === '-' ? a - b : a * b;
      await ctx.reply(
        card({ title: '🧮 Quick maths', description: `**${a} ${op} ${b} = ?**`, color: C.fun }),
      );
      const m = await collect(ctx, 20000, (x) => Number(x.content.trim()) === ans);
      return m ? `🎉 ${m.author} got **${ans}**!` : `⏰ It was **${ans}**.`;
    },
  },
  {
    name: 'emojiquiz',
    description: 'Guess the film or show from emoji',
    async run(ctx) {
      const [e, ans] = pick(EMOJI_QUIZ);
      await ctx.reply(
        card({
          title: '🎬 Emoji quiz',
          description: `# ${e}\nWhat film or show is this? 40 seconds.`,
          color: C.fun,
        }),
      );
      const norm = (s) =>
        s
          .toLowerCase()
          .replace(/[^a-z0-9]/g, '')
          .replace(/^the/, '');
      const m = await collect(ctx, 40000, (x) => norm(x.content) === norm(ans));
      return m ? `🎉 ${m.author} got it: **${ans}**!` : `⏰ It was **${ans}**.`;
    },
  },
  {
    name: 'riddleme',
    description: 'A riddle to solve in the chat',
    async run(ctx) {
      const [q, ans] = pick(RIDDLES);
      await ctx.reply(card({ title: '🧩 Riddle', description: `${q}\n60 seconds.`, color: C.fun }));
      const m = await collect(ctx, 60000, (x) => x.content.toLowerCase().includes(ans));
      return m ? `🎉 ${m.author} solved it: **${ans}**!` : `⏰ The answer was **${ans}**.`;
    },
  },
  {
    name: 'flagquiz',
    description: 'Guess the country from its flag',
    defer: true,
    async run(ctx) {
      const all = (await require('../lib/countries').all()).filter((c) => c.independent);
      const c = pick(all);
      await ctx.reply(
        card({
          title: '🏳️ Which country?',
          image: require('../lib/countries').flagUrl(c),
          description: '45 seconds.',
          color: C.fun,
        }),
      );
      const ok = [c.name.common, c.name.official, ...c.altSpellings].map((x) => x.toLowerCase());
      const m = await collect(ctx, 45000, (x) => ok.includes(x.content.trim().toLowerCase()));
      return m
        ? `🎉 ${m.author} got it: ${c.flag} **${c.name.common}**!`
        : `⏰ It was ${c.flag} **${c.name.common}**.`;
    },
  },
  {
    name: 'capitalquiz',
    description: 'Guess the capital city of a country',
    defer: true,
    async run(ctx) {
      const c = pick(
        (await require('../lib/countries').all()).filter((x) => x.independent && x.capital?.length),
      );
      await ctx.reply(
        card({
          title: '🏛️ Capital quiz',
          description: `What is the capital of ${c.flag} **${c.name.common}**? 30 seconds.`,
          color: C.fun,
        }),
      );
      const m = await collect(ctx, 30000, (x) =>
        c.capital.some((cap) => cap.toLowerCase() === x.content.trim().toLowerCase()),
      );
      return m ? `🎉 ${m.author}: **${c.capital[0]}** is right!` : `⏰ It was **${c.capital[0]}**.`;
    },
  },
  {
    name: 'hangman',
    description: 'Guess the word letter by letter in the chat',
    async run(ctx) {
      const w = pick(WORDS);
      const got = new Set();
      let lives = 6;
      const show = () => [...w].map((ch) => (got.has(ch) ? ch : '_')).join(' ');
      const msg = await ctx.reply(
        card({
          title: '🪢 Hangman',
          description: `\`${show()}\`\nType single letters, or guess the whole word. ❤️ ${lives}`,
          color: C.fun,
        }),
      );
      const m = await collect(ctx, 120000, (x) => {
        const g = x.content.trim().toLowerCase();
        if (g === w) return true;
        if (!/^[a-z]$/.test(g) || got.has(g)) return false;
        got.add(g);
        if (!w.includes(g)) lives--;
        x.react(w.includes(g) ? '✅' : '❌').catch(() => {});
        msg
          ?.edit?.(
            card({
              title: '🪢 Hangman',
              description: `\`${show()}\`\nTried: ${[...got].join(' ')}  ❤️ ${lives}`,
              color: C.fun,
            }),
          )
          .catch(() => {});
        if ([...w].every((ch) => got.has(ch))) return true;
        if (lives <= 0) return 'stop';
        return false;
      });
      return m ? `🎉 ${m.author} finished it: **${w}**!` : `💀 Out of time or lives. The word was **${w}**.`;
    },
  },
  {
    name: 'wordle',
    description: 'Daily-style 5-letter word game, 6 guesses, just for you',
    async run(ctx) {
      const w = pick(FIVE);
      const rows = [];
      await ctx.reply(
        card({
          title: '🟩 Wordle',
          description: 'Guess the 5-letter word. Type guesses in chat. 6 tries, 3 minutes.',
          color: C.fun,
        }),
      );
      const m = await collect(ctx, 180000, (x) => {
        if (x.author.id !== ctx.user.id) return false;
        const g = x.content.trim().toLowerCase();
        if (!/^[a-z]{5}$/.test(g)) return false;
        const res = Array(5).fill('⬛');
        const left = [...w];
        [...g].forEach((ch, i) => {
          if (w[i] === ch) {
            res[i] = '🟩';
            left[i] = null;
          }
        });
        [...g].forEach((ch, i) => {
          if (res[i] !== '🟩' && left.includes(ch)) {
            res[i] = '🟨';
            left[left.indexOf(ch)] = null;
          }
        });
        rows.push(`${res.join('')} \`${g.toUpperCase()}\``);
        x.reply(card({ description: rows.join('\n'), color: C.fun })).catch(() => {});
        return g === w || rows.length >= 6;
      });
      return m && rows.at(-1).startsWith('🟩🟩🟩🟩🟩')
        ? `🎉 Got it in ${rows.length}/6!`
        : `The word was **${w.toUpperCase()}**.`;
    },
  },
  {
    name: 'higherlower',
    description: 'Will the next card be higher or lower?',
    async run(ctx) {
      let cur = randInt(1, 13),
        streak = 0;
      const names = [null, 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
      const row = () =>
        new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId('hl:h').setLabel('Higher').setStyle(ButtonStyle.Success),
          new ButtonBuilder().setCustomId('hl:l').setLabel('Lower').setStyle(ButtonStyle.Danger),
        );
      const msg = await ctx.reply(
        card({
          title: '🃏 Higher or lower',
          description: `Card: **${names[cur]}**`,
          rows: [row()],
          color: C.fun,
        }),
      );
      for (;;) {
        const i = await msg
          .awaitMessageComponent({
            componentType: ComponentType.Button,
            time: 30000,
            filter: (b) => b.user.id === ctx.user.id,
          })
          .catch(() => null);
        if (!i)
          return void msg
            .edit(
              card({
                title: '🃏 Higher or lower',
                description: `Timed out. Streak: **${streak}**`,
                color: C.fun,
              }),
            )
            .catch(() => {});
        let next;
        do next = randInt(1, 13);
        while (next === cur);
        const right = i.customId === 'hl:h' ? next > cur : next < cur;
        cur = next;
        if (!right)
          return void i.update(
            card({
              title: '🃏 Higher or lower',
              description: `It was **${names[next]}**. Game over! Streak: **${streak}**`,
              color: C.error,
            }),
          );
        streak++;
        await i.update(
          card({
            title: '🃏 Higher or lower',
            description: `✅ **${names[next]}**! Streak ${streak}. Next?`,
            rows: [row()],
            color: C.fun,
          }),
        );
      }
    },
  },
  {
    name: 'tictactoe',
    description: 'Play tic-tac-toe against someone',
    options: [{ name: 'opponent', type: 'user', required: true, description: 'Who to play' }],
    async run(ctx, a) {
      assert(!a.opponent.bot && a.opponent.id !== ctx.user.id, 'Pick a human who is not you.');
      const b = Array(9).fill(null);
      const players = [ctx.user.id, a.opponent.id];
      let turn = 0;
      const lines = [
        [0, 1, 2],
        [3, 4, 5],
        [6, 7, 8],
        [0, 3, 6],
        [1, 4, 7],
        [2, 5, 8],
        [0, 4, 8],
        [2, 4, 6],
      ];
      const winner = () => lines.find(([x, y, z]) => b[x] && b[x] === b[y] && b[x] === b[z]);
      const rows = (done) =>
        [0, 1, 2].map((r) =>
          new ActionRowBuilder().addComponents(
            [0, 1, 2].map((c2) => {
              const i = r * 3 + c2;
              return new ButtonBuilder()
                .setCustomId(`ttt:${i}`)
                .setLabel(b[i] === 0 ? 'X' : b[i] === 1 ? 'O' : '·')
                .setStyle(
                  b[i] === 0 ? ButtonStyle.Primary : b[i] === 1 ? ButtonStyle.Danger : ButtonStyle.Secondary,
                )
                .setDisabled(done || b[i] !== null);
            }),
          ),
        );
      const view = (txt, done = false) =>
        card({ title: '⭕ Tic-tac-toe', description: txt, rows: rows(done), color: C.fun });
      const msg = await ctx.reply(
        view(`<@${players[0]}> (X) vs <@${players[1]}> (O)\n<@${players[turn]}>'s turn`),
      );
      for (;;) {
        const i = await msg
          .awaitMessageComponent({
            componentType: ComponentType.Button,
            time: 60000,
            filter: (x) => x.user.id === players[turn],
          })
          .catch(() => null);
        if (!i) return void msg.edit(view(`⏰ <@${players[turn]}> took too long.`, true)).catch(() => {});
        b[Number(i.customId.split(':')[1])] = turn;
        if (winner()) return void i.update(view(`🏆 <@${players[turn]}> wins!`, true));
        if (b.every((x) => x !== null)) return void i.update(view("🤝 It's a draw.", true));
        turn = 1 - turn;
        await i.update(view(`<@${players[turn]}>'s turn`));
      }
    },
  },
  {
    name: 'minesweeper',
    description: 'A minesweeper board made of spoilers',
    options: [
      { name: 'mines', type: 'integer', min: 3, max: 20, description: 'How many mines (default 10)' },
    ],
    run(ctx, a) {
      const W = 9,
        H = 9,
        n = a.mines || 10;
      const g = Array(W * H).fill(0);
      shuffle([...Array(W * H).keys()])
        .slice(0, n)
        .forEach((i) => (g[i] = -1));
      const E = ['0️⃣', '1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣', '6️⃣', '7️⃣', '8️⃣'];
      const cell = (x, y) => {
        const i = y * W + x;
        if (g[i] === -1) return '||💣||';
        let c2 = 0;
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const X = x + dx,
              Y = y + dy;
            if (X >= 0 && Y >= 0 && X < W && Y < H && g[Y * W + X] === -1) c2++;
          }
        return `||${E[c2]}||`;
      };
      return `💣 **Minesweeper** (${n} mines)\n${Array.from({ length: H }, (_, y) => Array.from({ length: W }, (_, x) => cell(x, y)).join('')).join('\n')}`;
    },
  },
  {
    name: 'diceduel',
    description: 'Roll dice against someone, highest total wins',
    options: [{ name: 'opponent', type: 'user', required: true, description: 'Who to challenge' }],
    run(ctx, a) {
      const r = () => [randInt(1, 6), randInt(1, 6)];
      const x = r(),
        y = r();
      const sx = x[0] + x[1],
        sy = y[0] + y[1];
      return `🎲 ${ctx.user}: ${x.join(' + ')} = **${sx}**\n🎲 ${a.opponent}: ${y.join(' + ')} = **${sy}**\n${sx === sy ? "🤝 It's a tie!" : `🏆 ${sx > sy ? ctx.user : a.opponent} wins!`}`;
    },
  },
  {
    name: 'reactiontime',
    description: 'Press the button as soon as it turns green',
    async run(ctx) {
      const btn = (style, label, dis = false) =>
        new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId('rt:go').setLabel(label).setStyle(style).setDisabled(dis),
        );
      const msg = await ctx.reply(
        card({
          title: '⏱️ Reaction time',
          description: 'Wait for green...',
          rows: [btn(ButtonStyle.Danger, 'Wait...', true)],
          color: C.fun,
        }),
      );
      await new Promise((r) => setTimeout(r, randInt(2000, 6000)));
      await msg.edit(
        card({
          title: '⏱️ Reaction time',
          description: '**NOW!**',
          rows: [btn(ButtonStyle.Success, 'CLICK!')],
          color: C.success,
        }),
      );
      const t = Date.now();
      const i = await msg.awaitMessageComponent({ time: 10000 }).catch(() => null);
      if (!i)
        return void msg
          .edit(card({ description: 'Too slow, nobody clicked.', color: C.fun }))
          .catch(() => {});
      return void i.update(
        card({
          title: '⏱️ Reaction time',
          description: `${i.user} clicked in **${Date.now() - t} ms**.`,
          color: C.fun,
        }),
      );
    },
  },
  {
    name: 'numbersgame',
    description: 'Countdown numbers game: reach the target with six numbers',
    run() {
      const big = shuffle([25, 50, 75, 100]).slice(0, 2);
      const small = Array.from({ length: 4 }, () => randInt(1, 10));
      return card({
        title: '🔢 Countdown',
        description: `Numbers: **${[...big, ...small].join('  ')}**\nTarget: **${randInt(101, 999)}**\nUse +, -, ×, ÷ and each number once. Check your answer with \`calc\`.`,
        color: C.fun,
      });
    },
  },
  {
    name: 'wouldyou',
    description: 'Two-button "would you rather" poll for the channel',
    run() {
      const Q = [
        ['be able to fly', 'be invisible'],
        ['never use social media again', 'never watch another film'],
        ['always be 10 minutes late', 'always be 20 minutes early'],
        ['have unlimited pizza', 'unlimited tacos'],
        ['live without music', 'live without games'],
        ['speak every language', 'play every instrument'],
        ['explore space', 'explore the deep ocean'],
        ['have a rewind button', 'have a pause button for life'],
      ];
      const [x, y] = pick(Q);
      return card({
        title: '🤔 Would you rather...',
        description: `🅰️ ${x}\n🅱️ ${y}\nReact with 🅰️ or 🅱️!`,
        color: C.fun,
      });
    },
  },
];

module.exports = cmds.map((x) => ({ ...base, ...x }));
