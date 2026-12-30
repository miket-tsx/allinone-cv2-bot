// Lookups backed by free public APIs that don't need a key: words, books, films, anime, games,
// space, food, places, holidays, news and more. Each one is a short, read-only request.
const { card, C, trunc } = require('../lib/ui');
const { assert, fetchJson } = require('../lib/util');
const countries = require('../lib/countries');

const s = (name, description = name) => ({ name, type: 'string', required: true, description });
const so = (name, description = name) => ({ name, type: 'string', description });
const e = encodeURIComponent;
const t = (d) => `<t:${Math.floor(new Date(d).getTime() / 1000)}:D>`;
const strip = (x) =>
  String(x || '')
    .replace(/<[^>]+>/g, '')
    .replace(/&[a-z#0-9]+;/gi, ' ')
    .trim();
const list = (title, rows, color = C.info) =>
  card({ title, description: rows.length ? rows.join('\n') : 'Nothing found.', color });
const L = (name, description, options, run) => ({
  name,
  description,
  options,
  run,
  defer: true,
  cooldown: 4,
  category: 'lookup',
});

// Datamuse: one API, many word tools
const MUSE = {
  rhymes: ['rel_rhy', 'Words that rhyme with a word'],
  nearrhymes: ['rel_nry', 'Near rhymes for a word'],
  soundslike: ['sl', 'Words that sound like a word'],
  meanslike: ['ml', 'Words with a similar meaning to a word or phrase'],
  synonyms: ['rel_syn', 'Synonyms of a word'],
  antonyms: ['rel_ant', 'Opposites of a word'],
  adjectivesfor: ['rel_jjb', 'Adjectives often used with a noun'],
  nounsfor: ['rel_jja', 'Nouns often described by an adjective'],
  followers: ['lc', 'Words that often come right after a word'],
  triggers: ['rel_trg', 'Words strongly associated with a word'],
  homophones: ['rel_hom', 'Words that sound the same but are spelled differently'],
  kindof: ['rel_spc', 'What a word is a kind of (hypernyms)'],
  typesof: ['rel_gen', 'Kinds of a thing (hyponyms)'],
  partsof: ['rel_com', 'Parts that make up a thing'],
  spelledlike: ['sp', 'Words matching a pattern like b??k or *ing'],
};
const muse = Object.entries(MUSE).map(([name, [param, description]]) =>
  L(name, description, [s('word')], async (c, a) => {
    const j = await fetchJson(`https://api.datamuse.com/words?${param}=${e(a.word)}&max=40`);
    return card({
      title: `🔤 ${name}: ${a.word}`,
      description: j.map((w) => w.word).join(', ') || 'Nothing found.',
      color: C.info,
    });
  }),
);

const TRIVIA_CATS = {
  general: 9,
  books: 10,
  film: 11,
  music: 12,
  tv: 14,
  videogames: 15,
  boardgames: 16,
  science: 17,
  computers: 18,
  maths: 19,
  mythology: 20,
  sports: 21,
  geography: 22,
  history: 23,
  politics: 24,
  art: 25,
  celebrities: 26,
  animals: 27,
  vehicles: 28,
  comics: 29,
  gadgets: 30,
  anime: 31,
  cartoons: 32,
};
const dec = (x) =>
  strip(
    String(x)
      .replace(/&quot;/g, '"')
      .replace(/&#039;/g, "'")
      .replace(/&amp;/g, '&'),
  );
const trivia = Object.entries(TRIVIA_CATS).map(([cat, id]) =>
  L(`trivia${cat}`, `A ${cat} trivia question (answer hidden in a spoiler)`, [], async () => {
    const j = await fetchJson(`https://opentdb.com/api.php?amount=1&category=${id}`);
    const q = j.results?.[0];
    assert(q, 'The trivia service is out of questions right now.');
    const opts = [q.correct_answer, ...q.incorrect_answers].map(dec).sort(() => Math.random() - 0.5);
    return card({
      title: `❓ ${cat} · ${q.difficulty}`,
      description: `${dec(q.question)}\n\n${opts.map((o, i) => `${'ABCD'[i]}. ${o}`).join('\n')}\n\nAnswer: ||${dec(q.correct_answer)}||`,
      color: C.fun,
    });
  }),
);

const JOKE_CATS = ['programming', 'misc', 'pun', 'spooky', 'christmas'];
const jokes = JOKE_CATS.map((cat) =>
  L(`joke${cat}`, `A ${cat} joke (safe mode)`, [], async () => {
    const j = await fetchJson(`https://v2.jokeapi.dev/joke/${cat}?safe-mode`);
    return card({
      description: j.type === 'single' ? j.joke : `${j.setup}\n\n||${j.delivery}||`,
      color: C.fun,
    });
  }),
);

const DNS_TYPES = ['A', 'AAAA', 'MX', 'TXT', 'NS', 'CNAME', 'SOA', 'CAA', 'SRV', 'PTR'];
const dns = DNS_TYPES.map((type) =>
  L(`dns${type.toLowerCase()}`, `Look up ${type} records for a domain`, [s('domain')], async (c, a) => {
    const name =
      type === 'PTR' && /^\d+\.\d+\.\d+\.\d+$/.test(a.domain)
        ? `${a.domain.split('.').reverse().join('.')}.in-addr.arpa`
        : a.domain.replace(/^https?:\/\//, '').split('/')[0];
    const j = await fetchJson(`https://cloudflare-dns.com/dns-query?name=${e(name)}&type=${type}`, {
      headers: { Accept: 'application/dns-json' },
    });
    return list(
      `🌐 ${type} ${name}`,
      (j.Answer || []).map((r) => `\`${r.data}\` (TTL ${r.TTL})`),
    );
  }),
);

const misc = [
  L('synonym', 'Quick synonyms and a definition for a word', [s('word')], async (c, a) => {
    const j = await fetchJson(`https://api.datamuse.com/words?ml=${e(a.word)}&md=d&max=12`);
    return card({
      title: `📚 ${a.word}`,
      description:
        j
          .map((w) => `**${w.word}**${w.defs ? `: ${w.defs[0].split('\t')[1]}` : ''}`)
          .join('\n')
          .slice(0, 1800) || 'Nothing found.',
      color: C.info,
    });
  }),
  L('etymology', 'Where a word comes from (Wiktionary)', [s('word')], async (c, a) => {
    const j = await fetchJson(`https://en.wiktionary.org/api/rest_v1/page/definition/${e(a.word)}`);
    const en = j.en || Object.values(j)[0];
    return card({
      title: `📖 ${a.word}`,
      description:
        (en || [])
          .slice(0, 4)
          .map((d) => `*${d.partOfSpeech}*: ${strip(d.definitions[0]?.definition)}`)
          .join('\n') || 'Nothing found.',
      color: C.info,
    });
  }),
  L('urban', 'Urban Dictionary definition (may be crude)', [s('term')], async (c, a) => {
    const j = await fetchJson(`https://api.urbandictionary.com/v0/define?term=${e(a.term)}`);
    const d = j.list?.[0];
    assert(d, 'No definition found.');
    assert(
      c.channel?.nsfw || !/\b(sex|fuck|dick|pussy|cock|porn)/i.test(d.definition),
      'That definition is NSFW. Try it in an age-restricted channel.',
    );
    return card({
      title: `🏙️ ${d.word}`,
      description: `${trunc(d.definition.replace(/[[\]]/g, ''), 900)}\n\n*${trunc(d.example.replace(/[[\]]/g, ''), 300)}*`,
      footer: `👍 ${d.thumbs_up} 👎 ${d.thumbs_down}`,
      color: C.info,
    });
  }),
  L('book', 'Look up a book on Open Library', [s('title')], async (c, a) => {
    const j = await fetchJson(`https://openlibrary.org/search.json?q=${e(a.title)}&limit=1`);
    const b = j.docs?.[0];
    assert(b, 'No book found.');
    return card({
      title: `📕 ${b.title}`,
      description: `by ${(b.author_name || ['?']).join(', ')}`,
      thumbnail: b.cover_i ? `https://covers.openlibrary.org/b/id/${b.cover_i}-M.jpg` : undefined,
      fields: [
        ['First published', b.first_publish_year],
        ['Pages', b.number_of_pages_median],
        ['Editions', b.edition_count],
        ['Subjects', (b.subject || []).slice(0, 6).join(', ')],
      ],
      color: C.info,
    });
  }),
  L('author', 'Look up an author on Open Library', [s('name')], async (c, a) => {
    const j = await fetchJson(`https://openlibrary.org/search/authors.json?q=${e(a.name)}&limit=1`);
    const x = j.docs?.[0];
    assert(x, 'No author found.');
    return card({
      title: `✍️ ${x.name}`,
      fields: [
        ['Born', x.birth_date],
        ['Died', x.death_date],
        ['Works', x.work_count],
        ['Best known for', x.top_work],
      ],
      color: C.info,
    });
  }),
  L('isbn', 'Find a book by ISBN', [s('isbn')], async (c, a) => {
    const j = await fetchJson(`https://openlibrary.org/isbn/${e(a.isbn.replace(/-/g, ''))}.json`);
    return card({
      title: `📗 ${j.title}`,
      fields: [
        ['Published', j.publish_date],
        ['Publisher', (j.publishers || []).join(', ')],
        ['Pages', j.number_of_pages],
      ],
      color: C.info,
    });
  }),
  L('song', 'Look up a song (iTunes)', [s('query')], async (c, a) => {
    const j = await fetchJson(`https://itunes.apple.com/search?term=${e(a.query)}&entity=song&limit=1`);
    const x = j.results?.[0];
    assert(x, 'No song found.');
    return card({
      title: `🎵 ${x.trackName}`,
      description: `${x.artistName} · ${x.collectionName}`,
      thumbnail: x.artworkUrl100,
      fields: [
        ['Released', t(x.releaseDate)],
        ['Genre', x.primaryGenreName],
        [
          'Length',
          `${Math.floor(x.trackTimeMillis / 60000)}:${String(Math.round((x.trackTimeMillis % 60000) / 1000)).padStart(2, '0')}`,
        ],
        ['Listen', `[Apple Music](${x.trackViewUrl})`],
      ],
      color: C.info,
    });
  }),
  L('album', 'Look up an album (iTunes)', [s('query')], async (c, a) => {
    const j = await fetchJson(`https://itunes.apple.com/search?term=${e(a.query)}&entity=album&limit=1`);
    const x = j.results?.[0];
    assert(x, 'No album found.');
    return card({
      title: `💿 ${x.collectionName}`,
      description: x.artistName,
      thumbnail: x.artworkUrl100,
      fields: [
        ['Released', t(x.releaseDate)],
        ['Tracks', x.trackCount],
        ['Genre', x.primaryGenreName],
      ],
      color: C.info,
    });
  }),
  L('artist', 'Top songs by an artist (iTunes)', [s('artist')], async (c, a) => {
    const j = await fetchJson(
      `https://itunes.apple.com/search?term=${e(a.artist)}&entity=song&attribute=artistTerm&limit=10`,
    );
    return list(
      `🎤 ${a.artist}`,
      (j.results || []).map((x, i) => `${i + 1}. ${x.trackName} (${x.collectionName})`),
    );
  }),
  L('podcast', 'Find a podcast', [s('query')], async (c, a) => {
    const j = await fetchJson(`https://itunes.apple.com/search?term=${e(a.query)}&entity=podcast&limit=5`);
    return list(
      `🎙️ ${a.query}`,
      (j.results || []).map((x) => `**${x.collectionName}** by ${x.artistName} · ${x.trackCount} episodes`),
    );
  }),
  L('app', 'Look up an iPhone app', [s('query')], async (c, a) => {
    const j = await fetchJson(`https://itunes.apple.com/search?term=${e(a.query)}&entity=software&limit=1`);
    const x = j.results?.[0];
    assert(x, 'No app found.');
    return card({
      title: `📱 ${x.trackName}`,
      description: trunc(x.description, 400),
      thumbnail: x.artworkUrl100,
      fields: [
        ['Price', x.formattedPrice],
        ['Rating', `${x.averageUserRating?.toFixed(1)} (${x.userRatingCount?.toLocaleString()})`],
        ['Developer', x.sellerName],
      ],
      color: C.info,
    });
  }),
  L('movie', 'Look up a film (iTunes)', [s('title')], async (c, a) => {
    const j = await fetchJson(`https://itunes.apple.com/search?term=${e(a.title)}&entity=movie&limit=1`);
    const x = j.results?.[0];
    assert(x, 'No film found.');
    return card({
      title: `🎬 ${x.trackName}`,
      description: trunc(x.longDescription, 500),
      thumbnail: x.artworkUrl100,
      fields: [
        ['Released', t(x.releaseDate)],
        ['Genre', x.primaryGenreName],
        ['Rated', x.contentAdvisoryRating],
        ['Director', x.artistName],
      ],
      color: C.info,
    });
  }),
  L('tvshow', 'Look up a TV show (TVmaze)', [s('show')], async (c, a) => {
    const x = await fetchJson(`https://api.tvmaze.com/singlesearch/shows?q=${e(a.show)}`);
    return card({
      title: `📺 ${x.name}`,
      description: trunc(strip(x.summary), 600),
      thumbnail: x.image?.medium,
      fields: [
        ['Status', x.status],
        ['Premiered', x.premiered],
        ['Rating', x.rating?.average],
        ['Network', x.network?.name || x.webChannel?.name],
        ['Genres', x.genres.join(', ')],
      ],
      color: C.info,
    });
  }),
  L('nextepisode', 'When the next episode of a show airs', [s('show')], async (c, a) => {
    const x = await fetchJson(`https://api.tvmaze.com/singlesearch/shows?q=${e(a.show)}&embed=nextepisode`);
    const n = x._embedded?.nextepisode;
    return n
      ? `📺 **${x.name}** S${n.season}E${n.number} "${n.name}" airs <t:${Math.floor(new Date(n.airstamp) / 1000)}:F> (<t:${Math.floor(new Date(n.airstamp) / 1000)}:R>).`
      : `📺 **${x.name}** has no next episode scheduled (${x.status}).`;
  }),
  L(
    'episodes',
    'Episode list for a season of a show',
    [
      { ...s('show'), rest: false },
      { name: 'season', type: 'integer', required: true, description: 'Season number' },
    ],
    async (c, a) => {
      const x = await fetchJson(`https://api.tvmaze.com/singlesearch/shows?q=${e(a.show)}&embed=episodes`);
      return list(
        `📺 ${x.name} season ${a.season}`,
        x._embedded.episodes
          .filter((ep) => ep.season === a.season)
          .map((ep) => `E${ep.number} ${ep.name} (${ep.airdate})`),
      );
    },
  ),
  L('tvschedule', "Tonight's TV schedule for a country code (US, GB...)", [so('country')], async (c, a) => {
    const j = await fetchJson(
      `https://api.tvmaze.com/schedule?country=${e((a.country || 'US').toUpperCase())}`,
    );
    return list(
      '📺 Tonight',
      j
        .filter((x) => x.airtime >= '19:00')
        .slice(0, 15)
        .map((x) => `${x.airtime} **${x.show.name}** · ${x.name}`),
    );
  }),
  L('anime', 'Look up an anime (MyAnimeList via Jikan)', [s('title')], async (c, a) => {
    const x = (await fetchJson(`https://api.jikan.moe/v4/anime?q=${e(a.title)}&limit=1&sfw`)).data?.[0];
    assert(x, 'No anime found.');
    return card({
      title: `🎌 ${x.title}`,
      description: trunc(x.synopsis || '', 600),
      thumbnail: x.images?.jpg?.image_url,
      fields: [
        ['Score', x.score],
        ['Episodes', x.episodes],
        ['Status', x.status],
        ['Aired', x.aired?.string],
        ['Studio', x.studios?.map((s2) => s2.name).join(', ')],
      ],
      color: C.info,
    });
  }),
  L('manga', 'Look up a manga (Jikan)', [s('title')], async (c, a) => {
    const x = (await fetchJson(`https://api.jikan.moe/v4/manga?q=${e(a.title)}&limit=1&sfw`)).data?.[0];
    assert(x, 'No manga found.');
    return card({
      title: `📚 ${x.title}`,
      description: trunc(x.synopsis || '', 600),
      thumbnail: x.images?.jpg?.image_url,
      fields: [
        ['Score', x.score],
        ['Chapters', x.chapters],
        ['Status', x.status],
        ['Authors', x.authors?.map((s2) => s2.name).join(', ')],
      ],
      color: C.info,
    });
  }),
  L('animecharacter', 'Look up an anime character', [s('name')], async (c, a) => {
    const x = (await fetchJson(`https://api.jikan.moe/v4/characters?q=${e(a.name)}&limit=1`)).data?.[0];
    assert(x, 'No character found.');
    return card({
      title: `👤 ${x.name}`,
      description: trunc(x.about || '', 700),
      thumbnail: x.images?.jpg?.image_url,
      fields: [['Favourites', x.favorites?.toLocaleString()]],
      color: C.info,
    });
  }),
  L('topanime', 'Top-rated anime right now', [], async () =>
    list(
      '🏆 Top anime',
      (await fetchJson('https://api.jikan.moe/v4/top/anime?limit=10')).data.map(
        (x, i) => `${i + 1}. **${x.title}** (${x.score})`,
      ),
    ),
  ),
  L('seasonanime', 'Anime airing this season', [], async () =>
    list(
      '🌸 This season',
      (await fetchJson('https://api.jikan.moe/v4/seasons/now?limit=15&sfw')).data.map(
        (x) => `**${x.title}** · ${x.score ?? 'no score yet'}`,
      ),
    ),
  ),
  L('upcominganime', 'Anime coming next season', [], async () =>
    list(
      '🔜 Upcoming anime',
      (await fetchJson('https://api.jikan.moe/v4/seasons/upcoming?limit=15&sfw')).data.map(
        (x) => `**${x.title}**${x.aired?.from ? ` · ${t(x.aired.from)}` : ''}`,
      ),
    ),
  ),
  L('pokemove', 'Pokémon move details', [s('move')], async (c, a) => {
    const x = await fetchJson(`https://pokeapi.co/api/v2/move/${e(a.move.toLowerCase().replace(/ /g, '-'))}`);
    return card({
      title: `⚔️ ${x.name}`,
      description: x.effect_entries
        .find((y) => y.language.name === 'en')
        ?.short_effect?.replace('$effect_chance', x.effect_chance),
      fields: [
        ['Type', x.type.name],
        ['Class', x.damage_class.name],
        ['Power', x.power ?? '-'],
        ['Accuracy', x.accuracy ?? '-'],
        ['PP', x.pp],
      ],
      color: C.info,
    });
  }),
  L('pokeability', 'Pokémon ability details', [s('ability')], async (c, a) => {
    const x = await fetchJson(
      `https://pokeapi.co/api/v2/ability/${e(a.ability.toLowerCase().replace(/ /g, '-'))}`,
    );
    return card({
      title: `✨ ${x.name}`,
      description: x.effect_entries.find((y) => y.language.name === 'en')?.effect,
      fields: [
        [
          'Pokémon',
          x.pokemon
            .slice(0, 12)
            .map((p) => p.pokemon.name)
            .join(', '),
        ],
      ],
      color: C.info,
    });
  }),
  L('pokeitem', 'Pokémon item details', [s('item')], async (c, a) => {
    const x = await fetchJson(`https://pokeapi.co/api/v2/item/${e(a.item.toLowerCase().replace(/ /g, '-'))}`);
    return card({
      title: `🎒 ${x.name}`,
      description: x.effect_entries.find((y) => y.language.name === 'en')?.short_effect,
      thumbnail: x.sprites?.default,
      fields: [['Cost', x.cost]],
      color: C.info,
    });
  }),
  L('poketype', 'Type matchups for a Pokémon type', [s('type')], async (c, a) => {
    const d = (await fetchJson(`https://pokeapi.co/api/v2/type/${e(a.type.toLowerCase())}`)).damage_relations;
    const n = (k) => d[k].map((x) => x.name).join(', ') || 'none';
    return card({
      title: `🔥 ${a.type}`,
      fields: [
        ['Super effective against', n('double_damage_to')],
        ['Not very effective against', n('half_damage_to')],
        ['No effect on', n('no_damage_to')],
        ['Weak to', n('double_damage_from')],
        ['Resists', n('half_damage_from')],
        ['Immune to', n('no_damage_from')],
      ],
      color: C.info,
    });
  }),
  L('pokenature', 'What a Pokémon nature raises and lowers', [s('nature')], async (c, a) => {
    const x = await fetchJson(`https://pokeapi.co/api/v2/nature/${e(a.nature.toLowerCase())}`);
    return `**${x.name}**: +${x.increased_stat?.name || 'nothing'} / -${x.decreased_stat?.name || 'nothing'}`;
  }),
  L('pokeberry', 'Pokémon berry details', [s('berry')], async (c, a) => {
    const x = await fetchJson(`https://pokeapi.co/api/v2/berry/${e(a.berry.toLowerCase())}`);
    return card({
      title: `🍒 ${x.name} berry`,
      fields: [
        ['Firmness', x.firmness.name],
        ['Growth time', `${x.growth_time} h`],
        ['Natural gift', `${x.natural_gift_type.name} ${x.natural_gift_power}`],
        [
          'Flavours',
          x.flavors
            .filter((f) => f.potency)
            .map((f) => f.flavor.name)
            .join(', '),
        ],
      ],
      color: C.info,
    });
  }),
  L('pokeevolution', 'Evolution chain of a Pokémon', [s('pokemon')], async (c, a) => {
    const sp = await fetchJson(`https://pokeapi.co/api/v2/pokemon-species/${e(a.pokemon.toLowerCase())}`);
    const ch = (await fetchJson(sp.evolution_chain.url)).chain;
    const out = [];
    const walk = (n, d) => {
      out.push(
        `${'  '.repeat(d)}${d ? '└ ' : ''}**${n.species.name}**${n.evolution_details[0]?.min_level ? ` (lv ${n.evolution_details[0].min_level})` : n.evolution_details[0]?.item ? ` (${n.evolution_details[0].item.name})` : ''}`,
      );
      n.evolves_to.forEach((x) => walk(x, d + 1));
    };
    walk(ch, 0);
    return list(`🧬 ${sp.name}`, out);
  }),
  L('mcuser', 'Minecraft player UUID and skin', [s('username')], async (c, a) => {
    const x = await fetchJson(`https://api.mojang.com/users/profiles/minecraft/${e(a.username)}`);
    return card({
      title: `⛏️ ${x.name}`,
      description: `UUID \`${x.id}\``,
      image: `https://mc-heads.net/body/${x.id}/200`,
      color: C.info,
    });
  }),
  L('steamgame', 'Look up a game on Steam', [s('game')], async (c, a) => {
    const sr = await fetchJson(
      `https://store.steampowered.com/api/storesearch/?term=${e(a.game)}&cc=us&l=en`,
    );
    const it = sr.items?.[0];
    assert(it, 'No game found.');
    const d = (await fetchJson(`https://store.steampowered.com/api/appdetails?appids=${it.id}&cc=us`))[it.id]
      ?.data;
    return card({
      title: `🎮 ${d?.name || it.name}`,
      description: trunc(strip(d?.short_description), 500),
      image: d?.header_image,
      fields: [
        ['Price', d?.is_free ? 'Free' : d?.price_overview?.final_formatted],
        ['Released', d?.release_date?.date],
        ['Metacritic', d?.metacritic?.score],
        ['Developer', d?.developers?.join(', ')],
        ['Store', `https://store.steampowered.com/app/${it.id}`],
      ],
      color: C.info,
    });
  }),
  L('freegames', 'Games that are free on the Epic store right now', [], async () => {
    const j = await fetchJson(
      'https://store-site-backend-static.ak.epicgames.com/freeGamesPromotions?locale=en-US&country=US',
    );
    const now = j.data.Catalog.searchStore.elements.filter(
      (g) =>
        g.promotions?.promotionalOffers?.[0]?.promotionalOffers?.length &&
        g.price.totalPrice.discountPrice === 0,
    );
    return list(
      '🆓 Free on Epic',
      now.map(
        (g) => `**${g.title}** until ${t(g.promotions.promotionalOffers[0].promotionalOffers[0].endDate)}`,
      ),
    );
  }),
  L('gamedeals', 'Best current PC game deals (CheapShark)', [so('game')], async (c, a) => {
    const j = await fetchJson(
      a.game
        ? `https://www.cheapshark.com/api/1.0/deals?title=${e(a.game)}&pageSize=8`
        : 'https://www.cheapshark.com/api/1.0/deals?pageSize=8&sortBy=Deal%20Rating',
    );
    return list(
      '💸 Game deals',
      j.map((d) => `**${d.title}** $${d.salePrice} (was $${d.normalPrice}, -${Math.round(d.savings)}%)`),
    );
  }),
  L('chesscom', 'Chess.com ratings for a player', [s('username')], async (c, a) => {
    const x = await fetchJson(`https://api.chess.com/pub/player/${e(a.username.toLowerCase())}/stats`);
    const r = (k) => (x[k] ? `${x[k].last.rating} (best ${x[k].best?.rating ?? '-'})` : '-');
    return card({
      title: `♟️ ${a.username}`,
      fields: [
        ['Rapid', r('chess_rapid')],
        ['Blitz', r('chess_blitz')],
        ['Bullet', r('chess_bullet')],
        ['Daily', r('chess_daily')],
        ['Puzzles', x.tactics?.highest?.rating],
      ],
      color: C.info,
    });
  }),
  L('lichess', 'Lichess ratings for a player', [s('username')], async (c, a) => {
    const x = await fetchJson(`https://lichess.org/api/user/${e(a.username)}`);
    return card({
      title: `♞ ${x.username}`,
      fields: Object.entries(x.perfs || {})
        .filter(([, v]) => v.games)
        .slice(0, 8)
        .map(([k, v]) => [k, `${v.rating} (${v.games} games)`]),
      color: C.info,
    });
  }),
  L('chesspuzzle', 'Lichess puzzle of the day', [], async () => {
    const x = await fetchJson('https://lichess.org/api/puzzle/daily');
    return card({
      title: '♟️ Puzzle of the day',
      description: `Rating ${x.puzzle.rating} · themes: ${x.puzzle.themes.join(', ')}\nhttps://lichess.org/training/${x.puzzle.id}`,
      color: C.fun,
    });
  }),
  L('iss', 'Where the International Space Station is right now', [], async () => {
    const x = await fetchJson('https://api.wheretheiss.at/v1/satellites/25544');
    return card({
      title: '🛰️ ISS',
      description: `Over **${x.latitude.toFixed(2)}, ${x.longitude.toFixed(2)}** at ${Math.round(x.altitude)} km, doing ${Math.round(x.velocity).toLocaleString()} km/h (${x.visibility}).`,
      color: C.info,
    });
  }),
  L('astronauts', 'Who is in space right now', [], async () => {
    const x = await fetchJson('http://api.open-notify.org/astros.json');
    return list(
      `🧑‍🚀 ${x.number} people in space`,
      x.people.map((p) => `**${p.name}** on ${p.craft}`),
    );
  }),
  L('launches', 'Upcoming rocket launches', [], async () => {
    const x = await fetchJson('https://ll.thespacedevs.com/2.2.0/launch/upcoming/?limit=6&mode=list');
    return list(
      '🚀 Upcoming launches',
      x.results.map(
        (l) =>
          `**${l.name}** · ${l.pad?.location?.name || l.location || ''} · <t:${Math.floor(new Date(l.net) / 1000)}:R>`,
      ),
    );
  }),
  L('earthquakes', 'Significant earthquakes in the last week', [], async () => {
    const x = await fetchJson('https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_week.geojson');
    return list(
      '🌋 M4.5+ this week',
      x.features
        .slice(0, 12)
        .map(
          (f) =>
            `**M${f.properties.mag}** ${f.properties.place} · <t:${Math.floor(f.properties.time / 1000)}:R>`,
        ),
    );
  }),
  L('mars', 'Weather and facts about Mars today', [], async () =>
    card({
      title: '🔴 Mars',
      description: `Average temperature around **-63 °C**, a day lasts **24 h 39 min**, and a year is **687 Earth days**. Light takes ${Math.round((225e6 / 299792 / 60) * 10) / 10} minutes on average to get there.`,
      color: C.info,
    }),
  ),
  L('sun', 'Sunrise and sunset for a place', [s('place')], async (c, a) => {
    const g = (await fetchJson(`https://geocoding-api.open-meteo.com/v1/search?name=${e(a.place)}&count=1`))
      .results?.[0];
    assert(g, "I couldn't find that place.");
    const x = await fetchJson(
      `https://api.open-meteo.com/v1/forecast?latitude=${g.latitude}&longitude=${g.longitude}&daily=sunrise,sunset,daylight_duration,uv_index_max&timezone=auto&forecast_days=1`,
    );
    return card({
      title: `🌅 ${g.name}, ${g.country}`,
      fields: [
        ['Sunrise', x.daily.sunrise[0].slice(11)],
        ['Sunset', x.daily.sunset[0].slice(11)],
        ['Daylight', `${(x.daily.daylight_duration[0] / 3600).toFixed(1)} h`],
        ['Max UV', x.daily.uv_index_max[0]],
      ],
      footer: `Local time (${x.timezone})`,
      color: C.info,
    });
  }),
  L('weekforecast', '7-day weather forecast for a place', [s('place')], async (c, a) => {
    const g = (await fetchJson(`https://geocoding-api.open-meteo.com/v1/search?name=${e(a.place)}&count=1`))
      .results?.[0];
    assert(g, "I couldn't find that place.");
    const x = await fetchJson(
      `https://api.open-meteo.com/v1/forecast?latitude=${g.latitude}&longitude=${g.longitude}&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto`,
    );
    return list(
      `📅 ${g.name}, ${g.country}`,
      x.daily.time.map(
        (d, i) =>
          `**${new Date(d).toLocaleDateString('en-US', { weekday: 'short', day: 'numeric' })}** ${Math.round(x.daily.temperature_2m_min[i])}° / ${Math.round(x.daily.temperature_2m_max[i])}°C · 🌧️ ${x.daily.precipitation_probability_max[i] ?? 0}%`,
      ),
    );
  }),
  L('hourly', 'Next 12 hours of weather for a place', [s('place')], async (c, a) => {
    const g = (await fetchJson(`https://geocoding-api.open-meteo.com/v1/search?name=${e(a.place)}&count=1`))
      .results?.[0];
    assert(g, "I couldn't find that place.");
    const x = await fetchJson(
      `https://api.open-meteo.com/v1/forecast?latitude=${g.latitude}&longitude=${g.longitude}&hourly=temperature_2m,precipitation_probability,wind_speed_10m&timezone=auto&forecast_hours=12`,
    );
    return list(
      `🕐 ${g.name}`,
      x.hourly.time.map(
        (h, i) =>
          `${h.slice(11)} ${Math.round(x.hourly.temperature_2m[i])}°C · 🌧️ ${x.hourly.precipitation_probability[i]}% · 💨 ${Math.round(x.hourly.wind_speed_10m[i])} km/h`,
      ),
    );
  }),
  L('airquality', 'Air quality for a place', [s('place')], async (c, a) => {
    const g = (await fetchJson(`https://geocoding-api.open-meteo.com/v1/search?name=${e(a.place)}&count=1`))
      .results?.[0];
    assert(g, "I couldn't find that place.");
    const x = (
      await fetchJson(
        `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${g.latitude}&longitude=${g.longitude}&current=european_aqi,us_aqi,pm2_5,pm10,ozone`,
      )
    ).current;
    const lvl =
      x.us_aqi <= 50
        ? '🟢 Good'
        : x.us_aqi <= 100
          ? '🟡 Moderate'
          : x.us_aqi <= 150
            ? '🟠 Unhealthy for sensitive groups'
            : '🔴 Unhealthy';
    return card({
      title: `🌫️ ${g.name}`,
      fields: [
        ['US AQI', `${x.us_aqi} ${lvl}`],
        ['EU AQI', x.european_aqi],
        ['PM2.5', `${x.pm2_5} µg/m³`],
        ['PM10', `${x.pm10} µg/m³`],
        ['Ozone', `${x.ozone} µg/m³`],
      ],
      color: C.info,
    });
  }),
  L('uvindex', 'UV index today for a place', [s('place')], async (c, a) => {
    const g = (await fetchJson(`https://geocoding-api.open-meteo.com/v1/search?name=${e(a.place)}&count=1`))
      .results?.[0];
    assert(g, "I couldn't find that place.");
    const uv = (
      await fetchJson(
        `https://api.open-meteo.com/v1/forecast?latitude=${g.latitude}&longitude=${g.longitude}&daily=uv_index_max&timezone=auto&forecast_days=1`,
      )
    ).daily.uv_index_max[0];
    return `☀️ Max UV in **${g.name}** today: **${uv}** (${uv < 3 ? 'low' : uv < 6 ? 'moderate, wear sunscreen' : uv < 8 ? 'high, cover up' : 'very high, avoid midday sun'}).`;
  }),
  L('marine', 'Wave height and sea temperature near a coastal place', [s('place')], async (c, a) => {
    const g = (await fetchJson(`https://geocoding-api.open-meteo.com/v1/search?name=${e(a.place)}&count=1`))
      .results?.[0];
    assert(g, "I couldn't find that place.");
    const x = (
      await fetchJson(
        `https://marine-api.open-meteo.com/v1/marine?latitude=${g.latitude}&longitude=${g.longitude}&current=wave_height,wave_period,sea_surface_temperature`,
      )
    ).current;
    return card({
      title: `🌊 ${g.name}`,
      fields: [
        ['Waves', `${x.wave_height} m every ${x.wave_period} s`],
        ['Sea temperature', `${x.sea_surface_temperature} °C`],
      ],
      color: C.info,
    });
  }),
  L('elevation', 'Height above sea level of a place', [s('place')], async (c, a) => {
    const g = (await fetchJson(`https://geocoding-api.open-meteo.com/v1/search?name=${e(a.place)}&count=1`))
      .results?.[0];
    assert(g, "I couldn't find that place.");
    return `⛰️ **${g.name}, ${g.country}** sits at about **${g.elevation} m** (${Math.round(g.elevation * 3.281)} ft).`;
  }),
  L('localtime', 'Local time in a city', [s('place')], async (c, a) => {
    const g = (await fetchJson(`https://geocoding-api.open-meteo.com/v1/search?name=${e(a.place)}&count=1`))
      .results?.[0];
    assert(g, "I couldn't find that place.");
    return `🕰️ It's **${new Date().toLocaleString('en-US', { timeZone: g.timezone, weekday: 'long', hour: '2-digit', minute: '2-digit' })}** in ${g.name} (${g.timezone}).`;
  }),
  L(
    'holidays',
    'Public holidays this year for a country code (US, GB, IN...)',
    [s('country')],
    async (c, a) => {
      const x = await fetchJson(
        `https://date.nager.at/api/v3/PublicHolidays/${new Date().getFullYear()}/${e(a.country.toUpperCase())}`,
      );
      return list(
        `🎉 ${a.country.toUpperCase()} holidays`,
        x
          .slice(0, 25)
          .map((h) => `${h.date} **${h.localName}**${h.localName !== h.name ? ` (${h.name})` : ''}`),
      );
    },
  ),
  L('nextholiday', 'The next public holiday in a country', [s('country')], async (c, a) => {
    const x = await fetchJson(
      `https://date.nager.at/api/v3/NextPublicHolidays/${e(a.country.toUpperCase())}`,
    );
    const h = x[0];
    assert(h, 'No upcoming holidays found.');
    return `🎉 Next in **${a.country.toUpperCase()}**: **${h.localName}** on ${t(h.date)} (<t:${Math.floor(new Date(h.date) / 1000)}:R>).`;
  }),
  L('longweekends', 'Long weekends this year for a country', [s('country')], async (c, a) => {
    const x = await fetchJson(
      `https://date.nager.at/api/v3/LongWeekend/${new Date().getFullYear()}/${e(a.country.toUpperCase())}`,
    );
    return list(
      `🏖️ Long weekends`,
      x.map(
        (w) =>
          `${w.startDate} → ${w.endDate} (${w.dayCount} days${w.needBridgeDay ? ', needs a bridge day' : ''})`,
      ),
    );
  }),
  L(
    'postcode',
    'Where a postal code is (country code + code, e.g. us 90210)',
    [{ ...s('country'), rest: false }, s('code')],
    async (c, a) => {
      const x = await fetchJson(`https://api.zippopotam.us/${e(a.country.toLowerCase())}/${e(a.code)}`);
      return list(
        `📮 ${a.code}`,
        x.places.map((p) => `**${p['place name']}**, ${p.state} (${p.latitude}, ${p.longitude})`),
      );
    },
  ),
  L('university', 'Find universities by name', [s('name')], async (c, a) => {
    const x = await fetchJson(`http://universities.hipolabs.com/search?name=${e(a.name)}`);
    return list(
      `🎓 ${a.name}`,
      x.slice(0, 10).map((u) => `**${u.name}** (${u.country}) ${u.web_pages?.[0] || ''}`),
    );
  }),
  L('ipinfo', 'Rough location and network of a public IP', [s('ip')], async (c, a) => {
    const x = await fetchJson(`https://ipwho.is/${e(a.ip)}`);
    assert(x.success !== false, x.message || 'Lookup failed.');
    return card({
      title: `📍 ${x.ip}`,
      fields: [
        ['Location', `${x.city}, ${x.region}, ${x.country}`],
        ['Network', x.connection?.isp || x.connection?.org],
        ['ASN', x.connection?.asn],
        ['Timezone', x.timezone?.id],
      ],
      color: C.info,
    });
  }),
  L('cocktail', 'A cocktail recipe', [s('drink')], async (c, a) => {
    const d = (await fetchJson(`https://www.thecocktaildb.com/api/json/v1/1/search.php?s=${e(a.drink)}`))
      .drinks?.[0];
    assert(d, 'No cocktail found.');
    const ing = Array.from(
      { length: 15 },
      (_, i) =>
        d[`strIngredient${i + 1}`] && `${d[`strMeasure${i + 1}`] || ''} ${d[`strIngredient${i + 1}`]}`.trim(),
    ).filter(Boolean);
    return card({
      title: `🍸 ${d.strDrink}`,
      description: `${ing.map((x) => `• ${x}`).join('\n')}\n\n${d.strInstructions}`,
      thumbnail: d.strDrinkThumb,
      color: C.fun,
    });
  }),
  L('randomcocktail', 'A random cocktail recipe', [], async () => {
    const d = (await fetchJson('https://www.thecocktaildb.com/api/json/v1/1/random.php')).drinks[0];
    return card({
      title: `🍹 ${d.strDrink}`,
      description: `${d.strAlcoholic} · ${d.strGlass}\n\n${d.strInstructions}`,
      thumbnail: d.strDrinkThumb,
      color: C.fun,
    });
  }),
  L('meal', 'A recipe for a dish', [s('dish')], async (c, a) => {
    const m = (await fetchJson(`https://www.themealdb.com/api/json/v1/1/search.php?s=${e(a.dish)}`))
      .meals?.[0];
    assert(m, 'No recipe found.');
    const ing = Array.from(
      { length: 20 },
      (_, i) =>
        m[`strIngredient${i + 1}`] && `${m[`strMeasure${i + 1}`] || ''} ${m[`strIngredient${i + 1}`]}`.trim(),
    ).filter(Boolean);
    return card({
      title: `🍲 ${m.strMeal}`,
      description: `${m.strArea} · ${m.strCategory}\n\n${ing.map((x) => `• ${x}`).join('\n')}\n\n${trunc(m.strInstructions, 1200)}`,
      thumbnail: m.strMealThumb,
      color: C.fun,
    });
  }),
  L('randommeal', 'Random dinner idea with a recipe', [], async () => {
    const m = (await fetchJson('https://www.themealdb.com/api/json/v1/1/random.php')).meals[0];
    return card({
      title: `🍽️ ${m.strMeal}`,
      description: `${m.strArea} · ${m.strCategory}\n\n${trunc(m.strInstructions, 900)}`,
      thumbnail: m.strMealThumb,
      color: C.fun,
    });
  }),
  L('mealsby', 'Dishes you can make with an ingredient', [s('ingredient')], async (c, a) =>
    list(
      `🥕 ${a.ingredient}`,
      (
        (await fetchJson(`https://www.themealdb.com/api/json/v1/1/filter.php?i=${e(a.ingredient)}`)).meals ||
        []
      )
        .slice(0, 15)
        .map((m) => m.strMeal),
    ),
  ),
  L('cuisine', 'Dishes from a cuisine (Italian, Indian, Mexican...)', [s('cuisine')], async (c, a) =>
    list(
      `🌍 ${a.cuisine}`,
      ((await fetchJson(`https://www.themealdb.com/api/json/v1/1/filter.php?a=${e(a.cuisine)}`)).meals || [])
        .slice(0, 20)
        .map((m) => m.strMeal),
    ),
  ),
  L('barcode', 'Nutrition facts for a food barcode (Open Food Facts)', [s('barcode')], async (c, a) => {
    const p = (await fetchJson(`https://world.openfoodfacts.org/api/v2/product/${e(a.barcode)}.json`))
      .product;
    assert(p, 'Product not found.');
    const n = p.nutriments || {};
    return card({
      title: `🛒 ${p.product_name || a.barcode}`,
      description: p.brands,
      thumbnail: p.image_front_small_url,
      fields: [
        [
          'Per 100 g',
          `${n['energy-kcal_100g'] ?? '?'} kcal · fat ${n.fat_100g ?? '?'} g · sugar ${n.sugars_100g ?? '?'} g · protein ${n.proteins_100g ?? '?'} g`,
        ],
        ['Nutri-Score', p.nutriscore_grade?.toUpperCase()],
        ['Allergens', p.allergens_tags?.map((x) => x.replace('en:', '')).join(', ') || 'none listed'],
      ],
      color: C.info,
    });
  }),
  L('fruit', 'Nutrition of a fruit', [s('fruit')], async (c, a) => {
    const x = await fetchJson(`https://www.fruityvice.com/api/fruit/${e(a.fruit.toLowerCase())}`);
    return card({
      title: `🍎 ${x.name}`,
      fields: Object.entries(x.nutritions).map(([k, v]) => [k, v]),
      footer: 'per 100 g',
      color: C.info,
    });
  }),
  L('hackernews', 'Top stories on Hacker News', [], async () => {
    const ids = (await fetchJson('https://hacker-news.firebaseio.com/v0/topstories.json')).slice(0, 10);
    const items = await Promise.all(
      ids.map((i) => fetchJson(`https://hacker-news.firebaseio.com/v0/item/${i}.json`)),
    );
    return list(
      '📰 Hacker News',
      items.map(
        (x) =>
          `[${trunc(x.title, 90)}](${x.url || `https://news.ycombinator.com/item?id=${x.id}`}) · ${x.score} points`,
      ),
    );
  }),
  L('askhn', 'Latest Ask HN posts', [], async () => {
    const ids = (await fetchJson('https://hacker-news.firebaseio.com/v0/askstories.json')).slice(0, 8);
    const items = await Promise.all(
      ids.map((i) => fetchJson(`https://hacker-news.firebaseio.com/v0/item/${i}.json`)),
    );
    return list(
      '❔ Ask HN',
      items.map(
        (x) =>
          `[${trunc(x.title, 90)}](https://news.ycombinator.com/item?id=${x.id}) · ${x.descendants || 0} comments`,
      ),
    );
  }),
  L('subreddit', 'Hot posts in a subreddit', [s('subreddit')], async (c, a) => {
    const x = await fetchJson(
      `https://www.reddit.com/r/${e(a.subreddit.replace(/^r\//, ''))}/hot.json?limit=10`,
    );
    const posts = x.data.children
      .map((p) => p.data)
      .filter((p) => !p.stickied && (c.channel?.nsfw || !p.over_18));
    return list(
      `👽 r/${a.subreddit.replace(/^r\//, '')}`,
      posts
        .slice(0, 8)
        .map((p) => `[${trunc(p.title, 90)}](https://reddit.com${p.permalink}) · ⬆️ ${p.score}`),
    );
  }),
  L('wikirandom', 'A random Wikipedia article', [], async () => {
    const x = await fetchJson('https://en.wikipedia.org/api/rest_v1/page/random/summary');
    return card({
      title: `📚 ${x.title}`,
      description: `${trunc(x.extract, 900)}\n${x.content_urls?.desktop?.page}`,
      thumbnail: x.thumbnail?.source,
      color: C.info,
    });
  }),
  L('onthisday', 'What happened on this day in history', [], async () => {
    const d = new Date();
    const x = await fetchJson(
      `https://en.wikipedia.org/api/rest_v1/feed/onthisday/events/${d.getMonth() + 1}/${d.getDate()}`,
    );
    return list(
      `📅 On this day`,
      x.events
        .sort(() => Math.random() - 0.5)
        .slice(0, 8)
        .sort((p, q) => p.year - q.year)
        .map((ev) => `**${ev.year}** ${trunc(ev.text, 160)}`),
    );
  }),
  L('birthstoday', 'Famous people born today', [], async () => {
    const d = new Date();
    const x = await fetchJson(
      `https://en.wikipedia.org/api/rest_v1/feed/onthisday/births/${d.getMonth() + 1}/${d.getDate()}`,
    );
    return list(
      '🎂 Born today',
      x.births.slice(0, 12).map((b) => `**${b.year}** ${trunc(b.text, 120)}`),
    );
  }),
  L('featuredarticle', "Wikipedia's featured article today", [], async () => {
    const d = new Date();
    const x = (
      await fetchJson(
        `https://en.wikipedia.org/api/rest_v1/feed/featured/${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}`,
      )
    ).tfa;
    assert(x, 'No featured article today.');
    return card({
      title: `⭐ ${x.titles.normalized}`,
      description: `${trunc(x.extract, 1000)}\n${x.content_urls.desktop.page}`,
      thumbnail: x.thumbnail?.source,
      color: C.info,
    });
  }),
  L('arxiv', 'Search research papers on arXiv', [s('query')], async (c, a) => {
    const res = await fetch(
      `http://export.arxiv.org/api/query?search_query=all:${e(a.query)}&max_results=6&sortBy=relevance`,
      { signal: AbortSignal.timeout(12000) },
    );
    const xml = await res.text();
    const items = [...xml.matchAll(/<entry>[\s\S]*?<id>(.*?)<\/id>[\s\S]*?<title>([\s\S]*?)<\/title>/g)].map(
      (m) => `[${trunc(m[2].replace(/\s+/g, ' '), 100)}](${m[1]})`,
    );
    return list(`📄 arXiv: ${a.query}`, items);
  }),
  L('doi', 'Look up a paper by DOI', [s('doi')], async (c, a) => {
    const x = (
      await fetchJson(`https://api.crossref.org/works/${e(a.doi.replace(/^https?:\/\/doi.org\//, ''))}`)
    ).message;
    return card({
      title: `📄 ${x.title?.[0]}`,
      description: (x.author || [])
        .slice(0, 6)
        .map((p) => `${p.given} ${p.family}`)
        .join(', '),
      fields: [
        ['Journal', x['container-title']?.[0]],
        ['Published', x.issued?.['date-parts']?.[0]?.join('-')],
        ['Citations', x['is-referenced-by-count']],
        ['Link', x.URL],
      ],
      color: C.info,
    });
  }),
  L('activity', 'Bored? Get a random thing to do', [], async () => {
    const x = await fetchJson('https://bored-api.appbrewery.com/random');
    return `🎯 **${x.activity}** (${x.type}, ${x.participants} ${x.participants === 1 ? 'person' : 'people'})`;
  }),
  L('quoteoftheday', 'Quote of the day', [], async () => {
    const x = (await fetchJson('https://zenquotes.io/api/today'))[0];
    return `💬 *"${x.q}"*\n— ${x.a}`;
  }),
  L(
    'affirmation',
    'A positive affirmation',
    [],
    async () => `🌱 ${(await fetchJson('https://www.affirmations.dev/')).affirmation}`,
  ),
  L(
    'dadjoke2',
    'A dad joke from icanhazdadjoke',
    [],
    async () => `🧔 ${(await fetchJson('https://icanhazdadjoke.com/')).joke}`,
  ),
  L(
    'uselessfact',
    'A random useless fact',
    [],
    async () =>
      `🤓 ${(await fetchJson('https://uselessfacts.jsph.pl/api/v2/facts/random?language=en')).text}`,
  ),
  L('techy', 'A random techy-sounding phrase', [], async () => {
    const res = await fetch('https://techy-api.vercel.app/api/text', {
      signal: AbortSignal.timeout(8000),
    }).catch(() => null);
    return `💻 ${res?.ok ? await res.text() : 'Reticulating splines.'}`;
  }),
  L('agify', 'Guess the age of a first name', [s('name')], async (c, a) => {
    const x = await fetchJson(`https://api.agify.io/?name=${e(a.name)}`);
    return `🎂 People named **${x.name}** are on average **${x.age ?? '?'}** years old (${x.count?.toLocaleString()} samples).`;
  }),
  L('genderize', 'How a first name is usually used (by gender)', [s('name')], async (c, a) => {
    const x = await fetchJson(`https://api.genderize.io/?name=${e(a.name)}`);
    return `👤 **${x.name}** is used for ${x.gender || 'any gender'} ${x.probability ? `(${Math.round(x.probability * 100)}%)` : ''}.`;
  }),
  L('nationalize', 'Where a surname is most common', [s('name')], async (c, a) => {
    const x = await fetchJson(`https://api.nationalize.io/?name=${e(a.name)}`);
    return list(
      `🌍 ${x.name}`,
      (x.country || []).map(
        (k) => `:flag_${k.country_id.toLowerCase()}: ${k.country_id} ${Math.round(k.probability * 100)}%`,
      ),
    );
  }),
  L('coininfo', 'Detailed info on a cryptocurrency', [s('coin')], async (c, a) => {
    const x = await fetchJson(
      `https://api.coingecko.com/api/v3/coins/${e(a.coin.toLowerCase())}?localization=false&tickers=false&community_data=false&developer_data=false`,
    );
    const m = x.market_data;
    return card({
      title: `🪙 ${x.name} (${x.symbol.toUpperCase()})`,
      thumbnail: x.image?.small,
      fields: [
        ['Price', `$${m.current_price.usd.toLocaleString()}`],
        ['24h', `${m.price_change_percentage_24h?.toFixed(2)}%`],
        ['7d', `${m.price_change_percentage_7d?.toFixed(2)}%`],
        ['Market cap', `$${m.market_cap.usd.toLocaleString()}`],
        ['Rank', `#${x.market_cap_rank}`],
        ['All-time high', `$${m.ath.usd.toLocaleString()}`],
      ],
      color: C.info,
    });
  }),
  L('cryptotop', 'Top 10 cryptocurrencies by market cap', [], async () =>
    list(
      '📈 Top crypto',
      (await fetchJson('https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&per_page=10')).map(
        (x, i) =>
          `${i + 1}. **${x.name}** $${x.current_price.toLocaleString()} (${x.price_change_percentage_24h?.toFixed(1)}%)`,
      ),
    ),
  ),
  L('cryptotrending', 'Trending coins on CoinGecko', [], async () =>
    list(
      '🔥 Trending',
      (await fetchJson('https://api.coingecko.com/api/v3/search/trending')).coins.map(
        (x) => `**${x.item.name}** (${x.item.symbol}) · rank ${x.item.market_cap_rank ?? '?'}`,
      ),
    ),
  ),
  L('fearandgreed', 'Crypto fear and greed index', [], async () => {
    const x = (await fetchJson('https://api.alternative.me/fng/')).data[0];
    return `😨 Crypto fear & greed: **${x.value}** (${x.value_classification}).`;
  }),
  L('exchangerates', 'Exchange rates for a currency against the majors', [so('currency')], async (c, a) => {
    const base = (a.currency || 'USD').toUpperCase();
    const x = await fetchJson(`https://api.frankfurter.app/latest?from=${e(base)}`);
    return list(
      `💱 1 ${base}`,
      ['USD', 'EUR', 'GBP', 'JPY', 'INR', 'CAD', 'AUD', 'CHF', 'CNY', 'BRL', 'MXN', 'SEK']
        .filter((k) => x.rates[k])
        .map((k) => `**${k}** ${x.rates[k]}`),
    );
  }),
  L(
    'currencyhistory',
    'How a currency pair moved over the last 30 days',
    [{ ...s('from'), rest: false }, s('to')],
    async (c, a) => {
      const from = a.from.toUpperCase(),
        to = a.to.toUpperCase();
      const start = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
      const x = await fetchJson(`https://api.frankfurter.app/${start}..?from=${e(from)}&to=${e(to)}`);
      const v = Object.values(x.rates).map((r) => r[to]);
      return `💱 **${from}→${to}** 30 days: ${v[0]} → ${v.at(-1)} (${(((v.at(-1) - v[0]) / v[0]) * 100).toFixed(2)}%), low ${Math.min(...v)}, high ${Math.max(...v)}`;
    },
  ),
  L(
    'countries',
    'Countries in a region (africa, americas, asia, europe, oceania)',
    [s('region')],
    async (c, a) =>
      list(
        `🌍 ${a.region}`,
        [
          (await countries.all())
            .filter(
              (x) =>
                x.region.toLowerCase() === a.region.toLowerCase() ||
                x.subregion?.toLowerCase() === a.region.toLowerCase(),
            )
            .map((x) => x.name.common)
            .sort()
            .join(', '),
        ].filter(Boolean),
      ),
  ),
  L('capital', 'Capital city of a country', [s('country')], async (c, a) => {
    const x = await countries.find(a.country);
    return `${x.flag} The capital of **${x.name.common}** is **${(x.capital || ['none']).join(', ')}**.`;
  }),
  L('borders', 'Countries that border a country', [s('country')], async (c, a) => {
    const x = await countries.find(a.country);
    if (!x.borders?.length) return `${x.flag} **${x.name.common}** has no land borders.`;
    const names = (await countries.all())
      .filter((y) => x.borders.includes(y.cca3))
      .map((y) => `${y.flag} ${y.name.common}`);
    return `${x.flag} **${x.name.common}** borders: ${names.join(', ')}`;
  }),
  L('languagecountries', 'Countries that speak a language', [s('language')], async (c, a) =>
    list(
      `🗣️ ${a.language}`,
      [
        (await countries.all())
          .filter((x) =>
            Object.values(x.languages || {}).some((l) => l.toLowerCase() === a.language.toLowerCase()),
          )
          .map((x) => x.name.common)
          .sort()
          .join(', '),
      ].filter(Boolean),
    ),
  ),
  L('flag', 'Show the flag of a country', [s('country')], async (c, a) => {
    const x = await countries.find(a.country);
    return card({ title: `${x.flag} ${x.name.common}`, image: countries.flagUrl(x), color: C.info });
  }),
  L('callingcode', 'Phone calling code of a country', [s('country')], async (c, a) => {
    const x = await countries.find(a.country);
    return `${x.flag} **${x.name.common}**: ${countries.callingCode(x)}`;
  }),
  L('countrycode', 'ISO codes, domain and demonym of a country', [s('country')], async (c, a) => {
    const x = await countries.find(a.country);
    return card({
      title: `${x.flag} ${x.name.common}`,
      fields: [
        ['ISO 2', x.cca2],
        ['ISO 3', x.cca3],
        ['Numeric', x.ccn3],
        ['Web domain', (x.tld || []).join(', ')],
        ['People are called', x.demonyms?.eng?.m],
        ['Landlocked', x.landlocked ? 'yes' : 'no'],
      ],
      color: C.info,
    });
  }),
  L('wikidata', 'Quick facts about anything from Wikidata', [s('query')], async (c, a) => {
    const x = await fetchJson(
      `https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${e(a.query)}&language=en&format=json&limit=5`,
    );
    return list(
      `🧾 ${a.query}`,
      x.search.map(
        (r) => `**${r.label}**: ${r.description || ''} ([${r.id}](https://www.wikidata.org/wiki/${r.id}))`,
      ),
    );
  }),
  L('stackoverflow', 'Search Stack Overflow', [s('query')], async (c, a) => {
    const x = await fetchJson(
      `https://api.stackexchange.com/2.3/search/advanced?order=desc&sort=relevance&q=${e(a.query)}&site=stackoverflow&pagesize=6`,
    );
    return list(
      `💡 ${a.query}`,
      x.items.map(
        (q) => `${q.is_answered ? '✅' : '❔'} [${trunc(strip(q.title), 90)}](${q.link}) · ${q.score} votes`,
      ),
    );
  }),
  L('mdn', 'Search MDN web docs', [s('query')], async (c, a) => {
    const x = await fetchJson(
      `https://developer.mozilla.org/api/v1/search?q=${e(a.query)}&locale=en-US&size=5`,
    );
    return list(
      `📘 MDN: ${a.query}`,
      x.documents.map(
        (d) => `[${d.title}](https://developer.mozilla.org${d.mdn_url}): ${trunc(d.summary, 120)}`,
      ),
    );
  }),
  L('caniuse', 'Browser support for a web feature (via MDN data)', [s('feature')], async (c, a) => {
    const x = await fetchJson(
      `https://developer.mozilla.org/api/v1/search?q=${e(a.feature)}&locale=en-US&size=1`,
    );
    const d = x.documents[0];
    assert(d, 'No feature found.');
    return `🌐 **${d.title}**: see the compatibility table at https://developer.mozilla.org${d.mdn_url}#browser_compatibility\nAlso: https://caniuse.com/?search=${e(a.feature)}`;
  }),
  L('speedrun', 'World record for a game on speedrun.com', [s('game')], async (c, a) => {
    const g = (await fetchJson(`https://www.speedrun.com/api/v1/games?name=${e(a.game)}&max=1`)).data?.[0];
    assert(g, 'No game found.');
    const r = (
      await fetchJson(
        `https://www.speedrun.com/api/v1/games/${g.id}/records?top=1&max=3&embed=players,category`,
      )
    ).data;
    return list(
      `⏱️ ${g.names.international}`,
      r
        .filter((x) => x.runs[0])
        .map(
          (x) =>
            `**${x.category.data.name}**: ${x.runs[0].run.times.primary.replace('PT', '').toLowerCase()} by ${x.players.data[0]?.names?.international || x.players.data[0]?.name || '?'}`,
        ),
    );
  }),
  L('f1', 'Latest Formula 1 race results', [], async () => {
    const x = (await fetchJson('https://api.jolpi.ca/ergast/f1/current/last/results.json')).MRData.RaceTable
      .Races[0];
    return list(
      `🏎️ ${x.raceName} ${x.season}`,
      x.Results.slice(0, 10).map(
        (r) =>
          `${r.position}. **${r.Driver.familyName}** (${r.Constructor.name}) ${r.Time?.time || r.status}`,
      ),
    );
  }),
  L('f1standings', 'Formula 1 drivers standings', [], async () => {
    const x = (await fetchJson('https://api.jolpi.ca/ergast/f1/current/driverStandings.json')).MRData
      .StandingsTable.StandingsLists[0];
    return list(
      `🏆 F1 ${x.season}`,
      x.DriverStandings.slice(0, 10).map((d) => `${d.position}. **${d.Driver.familyName}** ${d.points} pts`),
    );
  }),
  L('nextf1', 'The next Formula 1 race', [], async () => {
    const x = (await fetchJson('https://api.jolpi.ca/ergast/f1/current/next.json')).MRData.RaceTable.Races[0];
    assert(x, 'No race scheduled.');
    const when = new Date(`${x.date}T${x.time || '12:00:00Z'}`);
    return `🏁 **${x.raceName}** at ${x.Circuit.circuitName}, <t:${Math.floor(when / 1000)}:F> (<t:${Math.floor(when / 1000)}:R>)`;
  }),
];

module.exports = [...muse, ...trivia, ...jokes, ...dns, ...misc];
module.exports.forEach((x) => (x.generated = true));
