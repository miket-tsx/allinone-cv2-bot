// Direct panel CLI: lets the nest drive the Minecraft server without Discord.
// Usage:
//   node panel-cli.mjs status
//   node panel-cli.mjs power start|stop|restart|kill
//   node panel-cli.mjs cmd "say hi"
//   node panel-cli.mjs ls [dir]
//   node panel-cli.mjs read <file>
//   node panel-cli.mjs write <file> [content | - for stdin]
//   node panel-cli.mjs rm <path>
//   node panel-cli.mjs mv <from> <to>
//   node panel-cli.mjs mkdir <parent> <name>
//   node panel-cli.mjs dl <file>
//   node panel-cli.mjs up <dir> <localFile>
import { readFileSync, existsSync } from 'node:fs';
import { basename } from 'node:path';

const envPath = '/root/allinone/.env';
if (existsSync(envPath)) {
  for (const line of readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
  }
}

const BASE = (process.env.PANEL_URL || '').replace(/\/+$/, '');
const KEY = process.env.PANEL_API_KEY || '';
const SERVER = process.env.PANEL_SERVER_ID || '';

if (!BASE || !KEY || !SERVER) {
  console.error('Missing PANEL_URL, PANEL_API_KEY or PANEL_SERVER_ID in .env');
  process.exit(1);
}

const url = (path) => `${BASE}/api/client/servers/${encodeURIComponent(SERVER)}${path}`;
const headers = {
  Authorization: `Bearer ${KEY}`,
  Accept: 'application/json',
  'Content-Type': 'application/json',
};

async function api(path, options = {}) {
  const res = await fetch(url(path), { ...options, headers: { ...headers, ...(options.headers || {}) } });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {}
  if (!res.ok) {
    const detail = json?.errors?.[0]?.detail || json?.message || text.slice(0, 300);
    throw new Error(`${res.status}: ${detail}`);
  }
  return json;
}

const [action, ...args] = process.argv.slice(2);

switch (action) {
  case 'status': {
    const [r, info] = await Promise.all([api('/resources'), api('')]);
    const a = r.attributes;
    console.log(`${info.attributes.name}: ${a.current_state}`);
    console.log(
      `cpu ${a.resources.cpu_absolute?.toFixed(1)}% | mem ${(a.resources.memory_bytes / 1048576).toFixed(0)} MB | disk ${(a.resources.disk_bytes / 1048576).toFixed(0)} MB | up ${Math.floor(a.resources.uptime / 60000)}m`,
    );
    break;
  }
  case 'power':
    await api('/power', { method: 'POST', body: JSON.stringify({ signal: args[0] }) });
    console.log('signal sent:', args[0]);
    break;
  case 'cmd':
    await api('/command', { method: 'POST', body: JSON.stringify({ command: args.join(' ') }) });
    console.log('sent:', args.join(' '));
    break;
  case 'ls': {
    const dir = args[0] || '/';
    const d = await api(`/files/list?directory=${encodeURIComponent(dir)}`);
    for (const x of d.data.map((x) => x.attributes))
      console.log(`${x.is_file ? 'f' : 'd'} ${x.name}${x.is_file ? ` (${x.size})` : ''}`);
    break;
  }
  case 'read': {
    const res = await fetch(url(`/files/contents?file=${encodeURIComponent(args[0])}`), {
      headers: { Authorization: `Bearer ${KEY}`, Accept: '*/*' },
    });
    if (!res.ok) throw new Error(`${res.status}: ${(await res.text()).slice(0, 200)}`);
    process.stdout.write(await res.text());
    break;
  }
  case 'write': {
    const file = args[0];
    const content = args[1] === '-' ? readFileSync(0, 'utf8') : args.slice(1).join(' ');
    await fetch(url(`/files/write?file=${encodeURIComponent(file)}`), {
      method: 'POST',
      headers: { Authorization: `Bearer ${KEY}`, 'Content-Type': 'text/plain' },
      body: content,
    }).then((r) => {
      if (!r.ok) throw new Error(`write ${r.status}`);
    });
    console.log('wrote', file, content.length, 'chars');
    break;
  }
  case 'rm': {
    const path = args[0].replace(/^\/+/, '');
    const root = '/' + path.split('/').slice(0, -1).join('/');
    await api('/files/delete', {
      method: 'POST',
      body: JSON.stringify({ root, files: [path.split('/').pop()] }),
    });
    console.log('deleted', path);
    break;
  }
  case 'mv': {
    const from = args[0].replace(/^\/+/, '');
    const to = args[1].replace(/^\/+/, '');
    const root = '/' + from.split('/').slice(0, -1).join('/');
    await api('/files/rename', { method: 'POST', body: JSON.stringify({ root, files: [{ from, to }] }) });
    console.log('renamed', from, '->', to);
    break;
  }
  case 'mkdir':
    await api('/files/create-folder', {
      method: 'POST',
      body: JSON.stringify({ root: args[0] || '/', name: args[1] }),
    });
    console.log('created', args[1]);
    break;
  case 'dl': {
    const d = await api(`/files/download?file=${encodeURIComponent(args[0])}`);
    console.log(d.attributes.url);
    break;
  }
  case 'up': {
    const dir = args[0] || '/';
    const file = args[1];
    const d = await api(`/files/upload?directory=${encodeURIComponent(dir)}`);
    const form = new FormData();
    form.append('files', new Blob([readFileSync(file)]), basename(file));
    const res = await fetch(d.attributes.url, { method: 'POST', body: form });
    if (!res.ok) throw new Error(`upload ${res.status}: ${(await res.text()).slice(0, 200)}`);
    console.log('uploaded', file);
    break;
  }
  default:
    console.log('usage: node panel-cli.mjs status|power|cmd|ls|read|write|rm|mv|mkdir|dl|up ...');
}
