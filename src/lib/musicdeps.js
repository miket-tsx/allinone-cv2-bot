// Music voice packages, fetched on demand. The panel has no shell and no npm install, so
// @discordjs/voice and friends are pulled from the npm registry as tarballs and unpacked
// by hand (gunzip is built into node; the tar wrangling below is the short way round).
// They land in the bot's node_modules; if the plugin re-extracts its bundled modules over
// the top, this simply runs again on the next play.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const WIN = process.platform === 'win32';
// ---------------------------------------------------------------- music deps on demand
// The panel has no shell and no npm install, so the voice packages are fetched straight
// from the npm registry as tarballs and unpacked by hand (gunzip is built into node, the
// tar wrangling below is the short way round). They land in the bot's node_modules; if the
// plugin ever re-extracts its bundled modules over the top, this simply runs again.
const BOT_ROOT = path.join(__dirname, '..', '..');
// Lavalink does the audio now (see src/lib/lavalink.js); @discordjs/voice / yt-dlp are gone.
const MUSIC_PKGS = [['lavalink-client', 'lavalink-client-2.11.2']];

function extractTarGz(buf, destDir) {
  const data = zlib.gunzipSync(buf);
  fs.mkdirSync(destDir, { recursive: true });
  let off = 0;
  let longName = null;
  let paxPath = null;
  while (off + 512 <= data.length) {
    const header = data.subarray(off, off + 512);
    if (header.every((b) => b === 0)) break;
    const read = (a, b) => header.subarray(a, b).toString('utf8').replace(/\0.*$/, '');
    let name = read(0, 100);
    const prefix = read(345, 500);
    if (prefix) name = `${prefix}/${name}`;
    const size = parseInt(read(124, 136).trim() || '0', 8) || 0;
    const type = String.fromCharCode(header[156] || 48);
    const body = data.subarray(off + 512, off + 512 + size);
    off += 512 + Math.ceil(size / 512) * 512;
    if (type === 'L') {
      longName = body.toString('utf8').replace(/\0.*$/, '');
      continue;
    }
    if (type === 'x' || type === 'g') {
      const text = body.toString('utf8');
      let i = 0;
      while (i < text.length) {
        const sp = text.indexOf(' ', i);
        const len = sp >= 0 ? parseInt(text.slice(i, sp), 10) : 0;
        if (!len) break;
        const rec = text.slice(sp + 1, i + len - 1);
        if (rec.startsWith('path=')) paxPath = rec.slice(5);
        i += len;
      }
      continue;
    }
    if (type !== '0' && type !== '\0' && type !== '') continue; // regular files only
    const rel = (paxPath || longName || name).replace(/^package\//, '');
    paxPath = longName = null;
    if (!rel || rel.endsWith('/')) continue;
    const out = path.join(destDir, rel);
    if (!(out === destDir || out.startsWith(destDir + path.sep))) continue; // traversal guard
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, body);
  }
}

async function downloadTgz(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(240_000) });
  if (!res.ok) throw new Error(`the npm registry answered ${res.status} for ${url}`);
  return Buffer.from(await res.arrayBuffer());
}

let musicDeps = null;
function ensureMusicDeps(root = BOT_ROOT) {
  musicDeps ??= (async () => {
    for (const [pkg, file] of MUSIC_PKGS) {
      const dest = path.join(root, 'node_modules', ...pkg.split('/'));
      if (fs.existsSync(path.join(dest, 'package.json'))) continue;
      const url = `https://registry.npmjs.org/${pkg}/-/${file}.tgz`;
      console.log(`[music-deps] downloading ${pkg} from npm`);
      extractTarGz(await downloadTgz(url), dest);
      if (!fs.existsSync(path.join(dest, 'package.json'))) throw new Error(`unpacking ${pkg} went wrong`);
    }
    console.log('[music-deps] packages ready');
  })().catch((e) => {
    musicDeps = null;
    throw e;
  });
  return musicDeps;
}

module.exports = { ensureMusicDeps };
