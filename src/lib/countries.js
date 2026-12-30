// Country data. restcountries.com shut its free API down in 2026, so this loads the open
// mledoze/countries dataset once (about 1.4 MB) and answers everything from memory.
const { UserError } = require('./util');

const URL = 'https://raw.githubusercontent.com/mledoze/countries/master/countries.json';
let data = null;
let loading = null;

async function all() {
  if (data) return data;
  loading ??= fetch(URL, { signal: AbortSignal.timeout(30000) })
    .then((r) => {
      if (!r.ok) throw new Error(String(r.status));
      return r.json();
    })
    .then((j) => (data = j))
    .catch((e) => {
      loading = null;
      throw new UserError(`Couldn't load country data right now (${e.message}).`);
    });
  return loading;
}

async function find(query) {
  const q = String(query).trim().toLowerCase();
  const list = await all();
  const c =
    list.find((x) => x.cca2.toLowerCase() === q || x.cca3.toLowerCase() === q) ||
    list.find((x) => x.name.common.toLowerCase() === q || x.name.official.toLowerCase() === q) ||
    list.find((x) => x.altSpellings.some((s) => s.toLowerCase() === q)) ||
    list.find((x) => x.name.common.toLowerCase().startsWith(q)) ||
    list.find((x) => x.name.common.toLowerCase().includes(q));
  if (!c) throw new UserError("Couldn't find that country. Spelling check?");
  return c;
}

const flagUrl = (c) => `https://flagcdn.com/w320/${c.cca2.toLowerCase()}.png`;
const callingCode = (c) =>
  c.idd?.root ? c.idd.root + (c.idd.suffixes?.length === 1 ? c.idd.suffixes[0] : '') : 'none';

module.exports = { all, find, flagUrl, callingCode };
