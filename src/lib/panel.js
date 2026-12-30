// Client for a Pterodactyl-style panel (Skilloracloud, Pelican, etc.).
// Uses a client API key: send console commands, power actions and read resources.
const BASE = () => (process.env.PANEL_URL || '').replace(/\/+$/, '');
const KEY = () => process.env.PANEL_API_KEY || '';
const SERVER = () => process.env.PANEL_SERVER_ID || '';

function configured() {
  return Boolean(BASE() && KEY() && SERVER());
}

async function request(path, options = {}) {
  if (!configured())
    throw new Error('Panel API is not configured (PANEL_URL / PANEL_API_KEY / PANEL_SERVER_ID).');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 12_000);
  try {
    const res = await fetch(`${BASE()}/api/client${path}`, {
      ...options,
      signal: ctrl.signal,
      headers: {
        Authorization: `Bearer ${KEY()}`,
        Accept: 'application/json',
        'Content-Type': 'application/json',
        ...(options.headers || {}),
      },
    });
    const text = await res.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      // panel returned plain text
    }
    if (!res.ok) {
      const detail = json?.errors?.[0]?.detail || json?.message || text.slice(0, 200) || res.statusText;
      throw new Error(`Panel ${res.status}: ${detail}`);
    }
    return json;
  } finally {
    clearTimeout(timer);
  }
}

const serverPath = (suffix = '') => `/servers/${encodeURIComponent(SERVER())}${suffix}`;

async function sendCommand(command) {
  await request(serverPath('/command'), { method: 'POST', body: JSON.stringify({ command }) });
  return true;
}

async function power(signal) {
  await request(serverPath('/power'), { method: 'POST', body: JSON.stringify({ signal }) });
  return true;
}

async function resources() {
  const data = await request(serverPath('/resources'));
  return data?.attributes || {};
}

async function serverInfo() {
  const data = await request(serverPath());
  return data?.attributes || {};
}

// ---------------------------------------------------------------- files

const q = (params) => new URLSearchParams(params).toString();

async function listFiles(directory = '/') {
  const data = await request(serverPath(`/files/list?directory=${encodeURIComponent(directory)}`));
  return (data?.data || []).map((x) => x.attributes);
}

async function readFile(file) {
  const res = await fetch(
    `${BASE()}/api/client${serverPath(`/files/contents?file=${encodeURIComponent(file)}`)}`,
    {
      headers: { Authorization: `Bearer ${KEY()}`, Accept: '*/*' },
    },
  );
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Panel ${res.status}: ${text.slice(0, 200)}`);
  }
  return res.text();
}

async function writeFile(file, content) {
  await request(serverPath(`/files/write?file=${encodeURIComponent(file)}`), {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain' },
    body: content,
  });
  return true;
}

async function deleteFiles(root, files) {
  await request(serverPath('/files/delete'), {
    method: 'POST',
    body: JSON.stringify({ root, files }),
  });
  return true;
}

async function renameFile(root, from, to) {
  await request(serverPath('/files/rename'), {
    method: 'POST',
    body: JSON.stringify({ root, files: [{ from, to }] }),
  });
  return true;
}

async function makeDir(root, name) {
  await request(serverPath('/files/create-folder'), {
    method: 'POST',
    body: JSON.stringify({ root, name }),
  });
  return true;
}

async function downloadUrl(file) {
  const data = await request(serverPath(`/files/download?file=${encodeURIComponent(file)}`));
  return data?.attributes?.url || null;
}

async function uploadFile(directory, name, buffer) {
  const data = await request(serverPath(`/files/upload?directory=${encodeURIComponent(directory)}`));
  const url = data?.attributes?.url;
  if (!url) throw new Error('Panel did not return an upload URL.');
  const form = new FormData();
  form.append('files', new Blob([buffer]), name);
  const res = await fetch(url, { method: 'POST', body: form });
  if (!res.ok) throw new Error(`Upload ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return true;
}

module.exports = {
  configured,
  sendCommand,
  power,
  resources,
  serverInfo,
  request,
  listFiles,
  readFile,
  writeFile,
  deleteFiles,
  renameFile,
  makeDir,
  downloadUrl,
  uploadFile,
};
