// Finds yt-dlp and ffmpeg, or fetches them, so music and downloads work without fiddling with PATH.
//
// yt-dlp, in this order:
//   1. YTDLP_PATH in .env
//   2. on PATH (yt-dlp / yt-dlp.exe), plus the places pip, pipx, winget and scoop put it that
//      often aren't on PATH, which is the usual reason for "yt-dlp not found" when it is installed
//   3. `python -m yt_dlp` when it was installed with pip
//   4. download the official standalone build into data/bin (and refresh it once a week)
// ffmpeg: FFMPEG_PATH, then the ffmpeg-static npm package, then PATH.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');

const WIN = process.platform === 'win32';
const BIN_DIR = path.join(__dirname, '..', '..', 'data', 'bin');
const WEEK = 7 * 86400_000;

const run = (cmd, args, opts = {}) =>
  new Promise((resolve) => {
    execFile(cmd, args, { timeout: 20_000, windowsHide: true, ...opts }, (err, stdout, stderr) =>
      resolve({ ok: !err, stdout: String(stdout || '').trim(), stderr: String(stderr || '').trim(), err }),
    );
  });

function onPath(name) {
  const exts = WIN
    ? (process.env.PATHEXT || '.EXE;.CMD;.BAT')
        .split(';')
        .map((e) => e.toLowerCase())
        .concat([''])
    : [''];
  for (const dir of (process.env.PATH || '').split(path.delimiter)) {
    if (!dir) continue;
    for (const ext of exts) {
      const full = path.join(dir.replace(/^"|"$/g, ''), name + ext);
      if (fs.existsSync(full) && fs.statSync(full).isFile()) return full;
    }
  }
  return null;
}

// Places installers drop yt-dlp without always adding them to PATH
function commonSpots() {
  const home = os.homedir();
  const spots = [];
  if (WIN) {
    const local = process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
    const roaming = process.env.APPDATA || path.join(home, 'AppData', 'Roaming');
    spots.push(
      path.join(local, 'Microsoft', 'WinGet', 'Links', 'yt-dlp.exe'),
      path.join(home, 'scoop', 'shims', 'yt-dlp.exe'),
      path.join(home, '.local', 'bin', 'yt-dlp.exe'),
    );
    for (const base of [path.join(roaming, 'Python'), path.join(local, 'Programs', 'Python')])
      if (fs.existsSync(base))
        for (const v of fs.readdirSync(base)) spots.push(path.join(base, v, 'Scripts', 'yt-dlp.exe'));
    const pkgs = path.join(local, 'Packages');
    if (fs.existsSync(pkgs))
      for (const p of fs.readdirSync(pkgs).filter((x) => x.startsWith('PythonSoftwareFoundation'))) {
        const lc = path.join(pkgs, p, 'LocalCache', 'local-packages');
        if (fs.existsSync(lc))
          for (const v of fs.readdirSync(lc)) spots.push(path.join(lc, v, 'Scripts', 'yt-dlp.exe'));
      }
  } else {
    spots.push(
      path.join(home, '.local', 'bin', 'yt-dlp'),
      '/usr/local/bin/yt-dlp',
      '/usr/bin/yt-dlp',
      '/opt/homebrew/bin/yt-dlp',
      '/snap/bin/yt-dlp',
    );
  }
  return spots;
}

function releaseAsset() {
  if (WIN) return 'yt-dlp.exe';
  if (process.platform === 'darwin') return 'yt-dlp_macos';
  return process.arch === 'arm64' ? 'yt-dlp_linux_aarch64' : 'yt-dlp_linux';
}

async function downloadYtdlp() {
  fs.mkdirSync(BIN_DIR, { recursive: true });
  const target = path.join(BIN_DIR, WIN ? 'yt-dlp.exe' : 'yt-dlp');
  const url = `https://github.com/yt-dlp/yt-dlp/releases/latest/download/${releaseAsset()}`;
  console.log(`[yt-dlp] downloading ${url}`);
  const res = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(180_000) });
  if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
  const tmp = `${target}.part`;
  fs.writeFileSync(tmp, Buffer.from(await res.arrayBuffer()));
  fs.chmodSync(tmp, 0o755);
  fs.renameSync(tmp, target);
  console.log(`[yt-dlp] saved to ${target}`);
  return target;
}

let ytdlp = null; // { cmd, pre, version, source }
let finding = null;

async function probe(cmd, pre = []) {
  const r = await run(cmd, [...pre, '--version']);
  return r.ok && /^\d{4}\.\d{2}\.\d{2}/.test(r.stdout) ? r.stdout.split('\n')[0] : null;
}

async function find() {
  const tried = [];
  const attempt = async (cmd, pre, source) => {
    tried.push(pre.length ? `${cmd} ${pre.join(' ')}` : cmd);
    const version = await probe(cmd, pre);
    return version ? { cmd, pre, version, source } : null;
  };
  if (process.env.YTDLP_PATH) {
    const hit = await attempt(process.env.YTDLP_PATH, [], '.env YTDLP_PATH');
    if (hit) return hit;
    console.warn(`[yt-dlp] YTDLP_PATH=${process.env.YTDLP_PATH} doesn't run, looking elsewhere`);
  }
  const local = path.join(BIN_DIR, WIN ? 'yt-dlp.exe' : 'yt-dlp');
  const candidates = [onPath('yt-dlp'), ...commonSpots()].filter(
    (p, i, a) => p && a.indexOf(p) === i && fs.existsSync(p),
  );
  for (const c of candidates) {
    const hit = await attempt(c, [], 'installed');
    if (hit) return hit;
  }
  for (const py of WIN ? ['py', 'python', 'python3'] : ['python3', 'python']) {
    const hit = await attempt(py, ['-m', 'yt_dlp'], 'python module');
    if (hit) return hit;
  }
  if (fs.existsSync(local)) {
    const hit = await attempt(local, [], 'bot download');
    if (hit) return hit;
  }
  try {
    const file = await downloadYtdlp();
    const hit = await attempt(file, [], 'bot download');
    if (hit) return hit;
  } catch (e) {
    tried.push(`download failed: ${e.message}`);
  }
  const err = new Error(`yt-dlp could not be found or downloaded. Tried: ${tried.join(', ')}`);
  err.tried = tried;
  throw err;
}

// Resolves once and caches. A copy the bot downloaded itself is refreshed weekly, because
// YouTube changes often and old yt-dlp versions stop working.
async function getYtdlp() {
  if (ytdlp) return ytdlp;
  finding ??= find()
    .then((r) => {
      ytdlp = r;
      console.log(
        `[yt-dlp] using ${r.cmd}${r.pre.length ? ` ${r.pre.join(' ')}` : ''} (${r.version}, ${r.source})`,
      );
      if (r.source === 'bot download' && Date.now() - fs.statSync(r.cmd).mtimeMs > WEEK)
        run(r.cmd, ['-U'], { timeout: 120_000 }).then(
          (u) => u.ok && fs.utimesSync(r.cmd, new Date(), new Date()),
        );
      return r;
    })
    .finally(() => (finding = null));
  return finding;
}

let ffmpegPath;
function getFfmpeg() {
  if (ffmpegPath !== undefined) return ffmpegPath;
  const candidates = [process.env.FFMPEG_PATH];
  try {
    candidates.push(require('ffmpeg-static'));
  } catch {
    /* not installed, fine */
  }
  candidates.push(onPath('ffmpeg'));
  ffmpegPath = candidates.find((p) => p && fs.existsSync(p)) || null;
  // @discordjs/voice (through prism-media) looks here too
  if (ffmpegPath) process.env.FFMPEG_PATH = ffmpegPath;
  return ffmpegPath;
}

// Arguments every yt-dlp call needs: where ffmpeg is, and a JavaScript runtime for YouTube.
// yt-dlp needs one since late 2025, and Node is already here, so we hand it over.
function baseArgs(info) {
  const args = [];
  const ff = getFfmpeg();
  if (ff) args.push('--ffmpeg-location', ff);
  if (info.version >= '2025.11')
    args.push('--js-runtimes', `node:${process.execPath}`, '--remote-components', 'ejs:github');
  return args;
}

async function ytdlpArgs(args) {
  const info = await getYtdlp();
  return { cmd: info.cmd, args: [...info.pre, ...baseArgs(info), ...args] };
}

module.exports = {
  getYtdlp,
  getFfmpeg,
  ytdlpArgs,
  run,
  onPath,
  BIN_DIR,
  _reset: () => ((ytdlp = null), (ffmpegPath = undefined)),
};
