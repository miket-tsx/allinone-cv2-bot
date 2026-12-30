// Developer tools: encoders, generators, network maths, format converters and code helpers.
// All offline except the ones that say they look something up.
const crypto = require('crypto');
const { card, C } = require('../lib/ui');
const { assert, codeblock, fetchJson } = require('../lib/util');

const s = (name) => ({ name, type: 'string', required: true, description: name });
const so = (name) => ({ name, type: 'string', description: name });
const reply = (title, body, lang = '') => card({ title, description: codeblock(body, lang), color: C.info });

// --- small helpers ---
const ipToInt = (ip) => {
  const p = ip.split('.').map(Number);
  assert(
    p.length === 4 && p.every((x) => Number.isInteger(x) && x >= 0 && x <= 255),
    `"${ip}" isn't an IPv4 address.`,
  );
  return ((p[0] << 24) >>> 0) + (p[1] << 16) + (p[2] << 8) + p[3];
};
const intToIp = (n) => [24, 16, 8, 0].map((b) => (n >>> b) & 255).join('.');
function crc32(str) {
  let c,
    crc = 0xffffffff;
  for (const byte of Buffer.from(str)) {
    c = (crc ^ byte) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return ((crc ^ 0xffffffff) >>> 0).toString(16).padStart(8, '0');
}
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function base32(buf) {
  let bits = '',
    out = '';
  for (const b of buf) bits += b.toString(2).padStart(8, '0');
  for (let i = 0; i < bits.length; i += 5) out += B32[parseInt(bits.slice(i, i + 5).padEnd(5, '0'), 2)];
  return out.padEnd(Math.ceil(out.length / 8) * 8, '=');
}
function unbase32(str) {
  let bits = '';
  for (const ch of str.toUpperCase().replace(/=+$/, '')) {
    const v = B32.indexOf(ch);
    assert(v >= 0, `"${ch}" isn't valid base32.`);
    bits += v.toString(2).padStart(5, '0');
  }
  return Buffer.from(bits.match(/.{8}/g)?.map((b) => parseInt(b, 2)) || []);
}
const CROCK = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
function ulid() {
  let t = Date.now(),
    time = '';
  for (let i = 0; i < 10; i++) {
    time = CROCK[t % 32] + time;
    t = Math.floor(t / 32);
  }
  return time + Array.from(crypto.randomBytes(16), (b) => CROCK[b % 32]).join('');
}
function uuidv7() {
  const b = crypto.randomBytes(16);
  const t = BigInt(Date.now());
  for (let i = 0; i < 6; i++) b[i] = Number((t >> BigInt(8 * (5 - i))) & 255n);
  b[6] = (b[6] & 0x0f) | 0x70;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = b.toString('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
function toYaml(v, ind = '') {
  if (v === null) return 'null';
  if (Array.isArray(v))
    return v.length
      ? v.map((x) => `\n${ind}- ${toYaml(x, ind + '  ').replace(/^\n\s*/, '')}`).join('')
      : '[]';
  if (typeof v === 'object') {
    const keys = Object.keys(v);
    return keys.length
      ? keys
          .map(
            (k) =>
              `\n${ind}${k}:${typeof v[k] === 'object' && v[k] !== null ? toYaml(v[k], ind + '  ') : ` ${toYaml(v[k])}`}`,
          )
          .join('')
      : '{}';
  }
  return typeof v === 'string' && /[:#\-{}[\],&*?|<>=!%@`'"]|^\s|\s$|^$/.test(v)
    ? JSON.stringify(v)
    : String(v);
}
function parseCsv(text) {
  const rows = [];
  let row = [],
    cell = '',
    q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') ((cell += '"'), i++);
      else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') (row.push(cell), (cell = ''));
    else if (ch === '\n') (row.push(cell), rows.push(row), (row = []), (cell = ''));
    else if (ch !== '\r') cell += ch;
  }
  row.push(cell);
  rows.push(row);
  return rows.filter((r) => r.some((c) => c !== ''));
}
function table(rows) {
  const w = rows[0].map((_, i) => Math.max(...rows.map((r) => String(r[i] ?? '').length)));
  const line = (r) => r.map((c, i) => String(c ?? '').padEnd(w[i])).join(' | ');
  return [line(rows[0]), w.map((x) => '-'.repeat(x)).join('-|-'), ...rows.slice(1).map(line)].join('\n');
}
function semverCmp(a, b) {
  const p = (v) => v.replace(/^v/, '').split(/[-+]/)[0].split('.').map(Number);
  const [x, y] = [p(a), p(b)];
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0) ? 1 : -1;
  return 0;
}
const CRON_NAMES = ['minute', 'hour', 'day of month', 'month', 'day of week'];
const PORTS = {
  20: 'FTP data',
  21: 'FTP',
  22: 'SSH',
  23: 'Telnet',
  25: 'SMTP',
  53: 'DNS',
  67: 'DHCP server',
  68: 'DHCP client',
  69: 'TFTP',
  80: 'HTTP',
  110: 'POP3',
  123: 'NTP',
  143: 'IMAP',
  161: 'SNMP',
  194: 'IRC',
  389: 'LDAP',
  443: 'HTTPS',
  445: 'SMB',
  465: 'SMTPS',
  514: 'Syslog',
  587: 'SMTP submission',
  636: 'LDAPS',
  853: 'DNS over TLS',
  993: 'IMAPS',
  995: 'POP3S',
  1080: 'SOCKS',
  1194: 'OpenVPN',
  1433: 'MS SQL',
  1521: 'Oracle DB',
  1883: 'MQTT',
  2049: 'NFS',
  2375: 'Docker',
  3000: 'Dev servers (Node, Grafana)',
  3306: 'MySQL',
  3389: 'RDP',
  4000: 'Dev servers',
  5000: 'Flask / dev servers',
  5060: 'SIP',
  5173: 'Vite',
  5222: 'XMPP',
  5432: 'PostgreSQL',
  5672: 'RabbitMQ',
  5900: 'VNC',
  6379: 'Redis',
  6443: 'Kubernetes API',
  8000: 'HTTP alt / Django',
  8080: 'HTTP alt',
  8443: 'HTTPS alt',
  9000: 'PHP-FPM / SonarQube',
  9090: 'Prometheus',
  9200: 'Elasticsearch',
  11211: 'Memcached',
  19132: 'Minecraft Bedrock',
  25565: 'Minecraft Java',
  27015: 'Steam / Source games',
  27017: 'MongoDB',
  51820: 'WireGuard',
};
const MIME = {
  html: 'text/html',
  css: 'text/css',
  js: 'text/javascript',
  mjs: 'text/javascript',
  json: 'application/json',
  xml: 'application/xml',
  txt: 'text/plain',
  csv: 'text/csv',
  md: 'text/markdown',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  ico: 'image/x-icon',
  avif: 'image/avif',
  mp3: 'audio/mpeg',
  ogg: 'audio/ogg',
  wav: 'audio/wav',
  flac: 'audio/flac',
  mp4: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
  mkv: 'video/x-matroska',
  pdf: 'application/pdf',
  zip: 'application/zip',
  gz: 'application/gzip',
  tar: 'application/x-tar',
  '7z': 'application/x-7z-compressed',
  rar: 'application/vnd.rar',
  wasm: 'application/wasm',
  woff: 'font/woff',
  woff2: 'font/woff2',
  ttf: 'font/ttf',
  otf: 'font/otf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  exe: 'application/vnd.microsoft.portable-executable',
  apk: 'application/vnd.android.package-archive',
  yaml: 'application/yaml',
  toml: 'application/toml',
  sh: 'application/x-sh',
  py: 'text/x-python',
};
const HEADERS = {
  'cache-control': 'How long and where a response may be cached (max-age, no-store, private...)',
  'content-type': 'The media type of the body, e.g. application/json; charset=utf-8',
  'content-length': 'Body size in bytes',
  authorization: 'Credentials for the request, e.g. Bearer <token>',
  'user-agent': 'Identifies the client software',
  accept: 'Media types the client can handle',
  'accept-encoding': 'Compression the client understands (gzip, br, zstd)',
  'accept-language': 'Preferred languages',
  cookie: 'Cookies sent by the client',
  'set-cookie': 'Server asks the client to store a cookie',
  etag: 'Version tag of a resource, used for caching',
  'if-none-match': 'Only send the body if the ETag changed',
  'last-modified': 'When the resource last changed',
  location: 'Where to go for a redirect or a created resource',
  'retry-after': 'How long to wait before retrying (429/503)',
  'access-control-allow-origin': 'Which origins may read the response (CORS)',
  'content-security-policy': 'Which sources the page may load scripts, styles and more from',
  'strict-transport-security': 'Forces HTTPS for a period (HSTS)',
  'x-frame-options': 'Whether the page may be shown in a frame',
  'x-content-type-options': 'nosniff stops browsers guessing the content type',
  referer: 'The page that linked to this request',
  origin: 'Where a cross-origin request came from',
  host: 'The domain the request is for',
  'content-encoding': 'Compression applied to the body',
  'transfer-encoding': 'How the body is sent, e.g. chunked',
  vary: 'Which request headers change the response (for caches)',
  'x-forwarded-for': 'Original client IP behind proxies',
  'x-ratelimit-remaining': 'Requests left in the current rate limit window',
  connection: 'Keep the connection open or close it',
  upgrade: 'Switch protocols, e.g. to WebSocket',
};

const cmds = [
  {
    name: 'uuid7',
    description: 'Generate time-ordered UUID v7s',
    options: [{ name: 'count', type: 'integer', min: 1, max: 20, description: 'How many' }],
    run: (c, a) => reply('UUID v7', Array.from({ length: a.count || 1 }, uuidv7).join('\n')),
  },
  {
    name: 'ulid',
    description: 'Generate ULIDs (sortable unique IDs)',
    options: [{ name: 'count', type: 'integer', min: 1, max: 20, description: 'How many' }],
    run: (c, a) => reply('ULID', Array.from({ length: a.count || 1 }, ulid).join('\n')),
  },
  {
    name: 'nanoid',
    description: 'Generate a URL-safe random ID',
    options: [{ name: 'length', type: 'integer', min: 4, max: 64, description: 'Length (default 21)' }],
    run: (c, a) =>
      reply(
        'nanoid',
        crypto
          .randomBytes(a.length || 21)
          .toString('base64url')
          .slice(0, a.length || 21),
      ),
  },
  {
    name: 'randombytes',
    description: 'Random bytes as hex and base64',
    options: [{ name: 'bytes', type: 'integer', min: 1, max: 128, description: 'How many bytes' }],
    run: (c, a) => {
      const b = crypto.randomBytes(a.bytes || 32);
      return reply('Random bytes', `hex:    ${b.toString('hex')}\nbase64: ${b.toString('base64')}`);
    },
  },
  {
    name: 'secretkey',
    description: 'Generate a strong secret for JWTs, sessions or API keys',
    run: () => reply('Secret', crypto.randomBytes(48).toString('base64url')),
  },
  {
    name: 'sha3',
    description: 'SHA3-256 hash of some text',
    options: [s('text')],
    run: (c, a) => reply('SHA3-256', crypto.createHash('sha3-256').update(a.text).digest('hex')),
  },
  {
    name: 'sha224',
    description: 'SHA-224 hash of some text',
    options: [s('text')],
    run: (c, a) => reply('SHA-224', crypto.createHash('sha224').update(a.text).digest('hex')),
  },
  {
    name: 'ripemd',
    description: 'RIPEMD-160 hash of some text',
    options: [s('text')],
    run: (c, a) => {
      try {
        return reply('RIPEMD-160', crypto.createHash('ripemd160').update(a.text).digest('hex'));
      } catch {
        return 'RIPEMD-160 is not available in this Node build.';
      }
    },
  },
  {
    name: 'crc32',
    description: 'CRC32 checksum of some text',
    options: [s('text')],
    run: (c, a) => reply('CRC32', crc32(a.text)),
  },
  {
    name: 'allhashes',
    description: 'MD5, SHA-1, SHA-256 and SHA-512 of some text at once',
    options: [s('text')],
    run: (c, a) =>
      reply(
        'Hashes',
        ['md5', 'sha1', 'sha256', 'sha512']
          .map((h) => `${h.padEnd(7)} ${crypto.createHash(h).update(a.text).digest('hex')}`)
          .join('\n'),
      ),
  },
  {
    name: 'base32',
    description: 'Encode text as base32',
    options: [s('text')],
    run: (c, a) => reply('Base32', base32(Buffer.from(a.text))),
  },
  {
    name: 'unbase32',
    description: 'Decode base32 text',
    options: [s('text')],
    run: (c, a) => reply('Decoded', unbase32(a.text.trim()).toString('utf8')),
  },
  {
    name: 'base64url',
    description: 'Encode text as URL-safe base64',
    options: [s('text')],
    run: (c, a) => reply('Base64url', Buffer.from(a.text).toString('base64url')),
  },
  {
    name: 'unbase64url',
    description: 'Decode URL-safe base64',
    options: [s('text')],
    run: (c, a) => reply('Decoded', Buffer.from(a.text.trim(), 'base64url').toString('utf8')),
  },
  {
    name: 'hexdump',
    description: 'Hex dump of some text, like xxd',
    options: [s('text')],
    run: (c, a) => {
      const b = Buffer.from(a.text).subarray(0, 256);
      const lines = [];
      for (let i = 0; i < b.length; i += 16) {
        const row = b.subarray(i, i + 16);
        lines.push(
          `${i.toString(16).padStart(8, '0')}  ${[...row]
            .map((x) => x.toString(16).padStart(2, '0'))
            .join(' ')
            .padEnd(
              47,
            )}  ${[...row].map((x) => (x >= 32 && x < 127 ? String.fromCharCode(x) : '.')).join('')}`,
        );
      }
      return reply('Hex dump', lines.join('\n'));
    },
  },
  {
    name: 'unicodeescape',
    description: 'Escape text as \\uXXXX sequences',
    options: [s('text')],
    run: (c, a) =>
      reply(
        'Escaped',
        [...a.text]
          .map((ch) => {
            const cp = ch.codePointAt(0);
            return cp < 128
              ? ch
              : cp > 0xffff
                ? `\\u{${cp.toString(16)}}`
                : `\\u${cp.toString(16).padStart(4, '0')}`;
          })
          .join(''),
      ),
  },
  {
    name: 'unicodeunescape',
    description: 'Turn \\uXXXX escapes back into text',
    options: [s('text')],
    run: (c, a) =>
      reply(
        'Text',
        a.text.replace(/\\u\{([0-9a-f]+)\}|\\u([0-9a-f]{4})/gi, (_, x, y) =>
          String.fromCodePoint(parseInt(x || y, 16)),
        ),
      ),
  },
  {
    name: 'jsonescape',
    description: 'Escape text for use inside a JSON string',
    options: [s('text')],
    run: (c, a) => reply('JSON string', JSON.stringify(a.text)),
  },
  {
    name: 'regexescape',
    description: 'Escape text so it can be used literally in a regex',
    options: [s('text')],
    run: (c, a) => reply('Escaped', a.text.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')),
  },
  {
    name: 'sqlescape',
    description: 'Escape a value for a SQL string literal',
    options: [s('text')],
    run: (c, a) => reply('SQL', `'${a.text.replace(/'/g, "''")}'`, 'sql'),
  },
  {
    name: 'shellescape',
    description: 'Quote text safely for a POSIX shell',
    options: [s('text')],
    run: (c, a) => reply('Shell', `'${a.text.replace(/'/g, `'\\''`)}'`, 'bash'),
  },
  {
    name: 'json2yaml',
    description: 'Convert JSON to YAML',
    options: [s('json')],
    run: (c, a) => {
      let v;
      try {
        v = JSON.parse(a.json.replace(/^```\w*|```$/g, ''));
      } catch (e) {
        assert(false, `That JSON doesn't parse: ${e.message}`);
      }
      return reply('YAML', toYaml(v).replace(/^\n/, ''), 'yaml');
    },
  },
  {
    name: 'csv2table',
    description: 'Turn CSV into a neat text table',
    options: [s('csv')],
    run: (c, a) => reply('Table', table(parseCsv(a.csv.replace(/^```\w*\n?|```$/g, '')))),
  },
  {
    name: 'csv2json',
    description: 'Convert CSV (with a header row) to JSON',
    options: [s('csv')],
    run: (c, a) => {
      const [head, ...rows] = parseCsv(a.csv.replace(/^```\w*\n?|```$/g, ''));
      return reply(
        'JSON',
        JSON.stringify(
          rows.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? '']))),
          null,
          2,
        ),
        'json',
      );
    },
  },
  {
    name: 'json2csv',
    description: 'Convert a JSON array of objects to CSV',
    options: [s('json')],
    run: (c, a) => {
      let v;
      try {
        v = JSON.parse(a.json.replace(/^```\w*|```$/g, ''));
      } catch (e) {
        assert(false, `That JSON doesn't parse: ${e.message}`);
      }
      assert(Array.isArray(v) && v.length, 'I need an array of objects.');
      const keys = [...new Set(v.flatMap((o) => Object.keys(o)))];
      const q = (x) =>
        /[",\n]/.test(String(x ?? '')) ? `"${String(x).replace(/"/g, '""')}"` : String(x ?? '');
      return reply(
        'CSV',
        [
          keys.join(','),
          ...v.map((o) =>
            keys.map((k) => q(typeof o[k] === 'object' ? JSON.stringify(o[k]) : o[k])).join(','),
          ),
        ].join('\n'),
        'csv',
      );
    },
  },
  {
    name: 'jsonkeys',
    description: 'List every key path in a JSON document',
    options: [s('json')],
    run: (c, a) => {
      let v;
      try {
        v = JSON.parse(a.json.replace(/^```\w*|```$/g, ''));
      } catch (e) {
        assert(false, `That JSON doesn't parse: ${e.message}`);
      }
      const out = [];
      const walk = (x, p) => {
        if (x && typeof x === 'object')
          for (const [k, y] of Object.entries(x)) walk(y, Array.isArray(x) ? `${p}[${k}]` : `${p}.${k}`);
        else out.push(`${p || '.'} = ${JSON.stringify(x)}`);
      };
      walk(v, '');
      return reply('Paths', out.slice(0, 80).join('\n'));
    },
  },
  {
    name: 'jsonget',
    description: 'Pull a value out of JSON by path, like user.name or items[0].id',
    options: [{ ...s('path'), rest: false }, s('json')],
    run: (c, a) => {
      let v;
      try {
        v = JSON.parse(a.json.replace(/^```\w*|```$/g, ''));
      } catch (e) {
        assert(false, `That JSON doesn't parse: ${e.message}`);
      }
      for (const k of a.path
        .replace(/\[(\w+)\]/g, '.$1')
        .split('.')
        .filter(Boolean))
        v = v?.[k];
      return reply(a.path, JSON.stringify(v, null, 2) ?? 'undefined', 'json');
    },
  },
  {
    name: 'jsonvalidate',
    description: 'Check whether JSON is valid and where it breaks',
    options: [s('json')],
    run: (c, a) => {
      try {
        JSON.parse(a.json.replace(/^```\w*|```$/g, ''));
        return '✅ Valid JSON.';
      } catch (e) {
        return `❌ ${e.message}`;
      }
    },
  },
  {
    name: 'querystring',
    description: 'Break a URL query string into its parameters',
    options: [s('query')],
    run: (c, a) => {
      const q = new URLSearchParams(a.query.includes('?') ? a.query.split('?')[1] : a.query);
      return reply('Parameters', [...q].map(([k, v]) => `${k} = ${v}`).join('\n') || '(none)');
    },
  },
  {
    name: 'buildquery',
    description: 'Build a query string from key=value pairs separated by spaces',
    options: [s('pairs')],
    run: (c, a) =>
      reply(
        'Query string',
        `?${new URLSearchParams(
          a.pairs
            .split(/\s+/)
            .filter(Boolean)
            .map((p) => {
              const [k, ...v] = p.split('=');
              return [k, v.join('=')];
            }),
        ).toString()}`,
      ),
  },
  {
    name: 'cidr',
    description: 'Network, broadcast, mask and host range for a CIDR block',
    options: [s('cidr')],
    run: (c, a) => {
      const [ip, bits] = a.cidr.split('/');
      const b = Number(bits);
      assert(b >= 0 && b <= 32, 'The prefix has to be 0-32, like 192.168.1.0/24.');
      const mask = b ? (0xffffffff << (32 - b)) >>> 0 : 0;
      const net = (ipToInt(ip) & mask) >>> 0;
      const bc = (net | (~mask >>> 0)) >>> 0;
      return reply(
        a.cidr,
        `Network:   ${intToIp(net)}\nBroadcast: ${intToIp(bc)}\nMask:      ${intToIp(mask)}\nWildcard:  ${intToIp(~mask >>> 0)}\nHosts:     ${b >= 31 ? 2 ** (32 - b) : 2 ** (32 - b) - 2}\nRange:     ${b >= 31 ? intToIp(net) : intToIp(net + 1)} - ${b >= 31 ? intToIp(bc) : intToIp(bc - 1)}`,
      );
    },
  },
  {
    name: 'subnetmask',
    description: 'Convert between a prefix length and a subnet mask',
    options: [s('value')],
    run: (c, a) => {
      if (/^\/?\d{1,2}$/.test(a.value)) {
        const b = Number(a.value.replace('/', ''));
        return reply('Mask', intToIp(b ? (0xffffffff << (32 - b)) >>> 0 : 0));
      }
      const m = ipToInt(a.value);
      return reply('Prefix', `/${m.toString(2).replace(/0+$/, '').length}`);
    },
  },
  {
    name: 'ipinrange',
    description: 'Check whether an IP is inside a CIDR block',
    options: [{ ...s('ip'), rest: false }, s('cidr')],
    run: (c, a) => {
      const [net, bits] = a.cidr.split('/');
      const mask = Number(bits) ? (0xffffffff << (32 - Number(bits))) >>> 0 : 0;
      return (ipToInt(a.ip) & mask) >>> 0 === (ipToInt(net) & mask) >>> 0
        ? `✅ ${a.ip} is inside ${a.cidr}.`
        : `❌ ${a.ip} is outside ${a.cidr}.`;
    },
  },
  {
    name: 'ip2int',
    description: 'IPv4 address to a number and back',
    options: [s('value')],
    run: (c, a) =>
      reply(
        'IP',
        /^\d+$/.test(a.value)
          ? intToIp(Number(a.value) >>> 0)
          : `${ipToInt(a.value)}\nhex ${ipToInt(a.value).toString(16)}\nbinary ${ipToInt(a.value).toString(2).padStart(32, '0').match(/.{8}/g).join('.')}`,
      ),
  },
  {
    name: 'ipclass',
    description: 'Is an IP private, public, loopback or special?',
    options: [s('ip')],
    run: (c, a) => {
      const n = ipToInt(a.ip);
      const r = (cidr) => {
        const [x, b] = cidr.split('/');
        const m = (0xffffffff << (32 - b)) >>> 0;
        return (n & m) >>> 0 === (ipToInt(x) & m) >>> 0;
      };
      const kind =
        r('10.0.0.0/8') || r('172.16.0.0/12') || r('192.168.0.0/16')
          ? 'Private (RFC 1918)'
          : r('127.0.0.0/8')
            ? 'Loopback'
            : r('169.254.0.0/16')
              ? 'Link-local'
              : r('100.64.0.0/10')
                ? 'Carrier-grade NAT'
                : r('224.0.0.0/4')
                  ? 'Multicast'
                  : r('0.0.0.0/8')
                    ? '"This network"'
                    : r('240.0.0.0/4')
                      ? 'Reserved'
                      : 'Public';
      return `**${a.ip}** is ${kind}.`;
    },
  },
  {
    name: 'ipv6expand',
    description: 'Expand a shortened IPv6 address',
    options: [s('ip')],
    run: (c, a) => {
      const [l, r = ''] = a.ip.split('::');
      const L = l ? l.split(':') : [];
      const R = r ? r.split(':') : [];
      assert(a.ip.includes('::') || L.length === 8, "That doesn't look like IPv6.");
      const full = [...L, ...Array(8 - L.length - R.length).fill('0'), ...R].map((x) => x.padStart(4, '0'));
      return reply('Expanded', full.join(':'));
    },
  },
  {
    name: 'ipv6compress',
    description: 'Shorten an IPv6 address',
    options: [s('ip')],
    run: (c, a) => {
      const parts = a.ip.split(':').map((x) => x.replace(/^0+(?=.)/, ''));
      let best = [-1, 0],
        cur = [-1, 0];
      parts.forEach((p, i) => {
        if (p === '0') {
          if (cur[0] < 0) cur = [i, 0];
          cur[1]++;
          if (cur[1] > best[1]) best = [...cur];
        } else cur = [-1, 0];
      });
      if (best[1] < 2) return reply('Compressed', parts.join(':'));
      const out = [...parts.slice(0, best[0]), '', ...parts.slice(best[0] + best[1])].join(':');
      return reply('Compressed', out.replace(/^:(?!:)/, '::').replace(/(?<!:):$/, '::'));
    },
  },
  {
    name: 'macvendor',
    description: 'Look up the maker of a network card from its MAC address',
    defer: true,
    options: [s('mac')],
    run: async (c, a) => {
      const res = await fetch(`https://api.macvendors.com/${encodeURIComponent(a.mac)}`).catch(() => null);
      assert(res?.ok, 'No vendor found for that MAC.');
      return `**${a.mac}** belongs to **${await res.text()}**.`;
    },
  },
  {
    name: 'port',
    description: 'What a network port is usually used for',
    options: [
      { name: 'port', type: 'integer', required: true, min: 0, max: 65535, description: 'Port number' },
    ],
    run: (c, a) =>
      `**${a.port}**: ${PORTS[a.port] || (a.port < 1024 ? 'a well-known port, but not a common one' : a.port < 49152 ? 'a registered port with no famous user' : 'an ephemeral port, used for outgoing connections')}`,
  },
  {
    name: 'mime',
    description: 'MIME type for a file extension',
    options: [s('extension')],
    run: (c, a) => {
      const e = a.extension.replace(/^.*\./, '').toLowerCase();
      return MIME[e]
        ? `\`.${e}\` → \`${MIME[e]}\``
        : `I don't know \`.${e}\`. \`application/octet-stream\` is the safe default.`;
    },
  },
  {
    name: 'header',
    description: 'Explain an HTTP header',
    options: [s('header')],
    run: (c, a) => {
      const h = a.header.toLowerCase().replace(/:$/, '');
      return HEADERS[h]
        ? `**${h}**: ${HEADERS[h]}`
        : `I don't have notes on \`${h}\`. Headers I know: ${Object.keys(HEADERS).join(', ')}`;
    },
  },
  {
    name: 'useragent',
    description: 'Break down a user agent string',
    options: [s('ua')],
    run: (c, a) => {
      const u = a.ua;
      const browser = /Edg\//.test(u)
        ? 'Edge'
        : /OPR\//.test(u)
          ? 'Opera'
          : /Firefox\//.test(u)
            ? 'Firefox'
            : /Chrome\//.test(u)
              ? 'Chrome'
              : /Safari\//.test(u)
                ? 'Safari'
                : /curl\//.test(u)
                  ? 'curl'
                  : /bot|crawl|spider/i.test(u)
                    ? 'Bot / crawler'
                    : 'Unknown';
      const os = /Windows NT 10/.test(u)
        ? 'Windows 10/11'
        : /Windows/.test(u)
          ? 'Windows'
          : /Android ([\d.]+)/.test(u)
            ? `Android ${u.match(/Android ([\d.]+)/)[1]}`
            : /iPhone|iPad/.test(u)
              ? 'iOS'
              : /Mac OS X/.test(u)
                ? 'macOS'
                : /Linux/.test(u)
                  ? 'Linux'
                  : 'Unknown';
      const ver = u.match(/(?:Edg|OPR|Firefox|Chrome|Version)\/([\d.]+)/)?.[1];
      return `**Browser:** ${browser}${ver ? ` ${ver}` : ''}\n**OS:** ${os}\n**Mobile:** ${/Mobile|Android|iPhone/.test(u) ? 'yes' : 'no'}`;
    },
  },
  {
    name: 'semver',
    description: 'Compare two version numbers',
    options: [{ ...s('a'), rest: false }, s('b')],
    run: (c, a) => {
      const r = semverCmp(a.a, a.b);
      return r === 0
        ? `**${a.a}** and **${a.b}** are the same version.`
        : `**${r > 0 ? a.a : a.b}** is newer.`;
    },
  },
  {
    name: 'semverbump',
    description: 'Next major, minor and patch versions',
    options: [s('version')],
    run: (c, a) => {
      const [M, m, p] = a.version.replace(/^v/, '').split('.').map(Number);
      return reply(
        'Next versions',
        `patch ${M}.${m}.${(p || 0) + 1}\nminor ${M}.${(m || 0) + 1}.0\nmajor ${M + 1}.0.0`,
      );
    },
  },
  {
    name: 'cronexplain',
    description: 'Explain a cron schedule in plain English',
    options: [s('expression')],
    run: (c, a) => {
      const f = a.expression.trim().split(/\s+/);
      assert(f.length === 5, 'Cron needs 5 fields: minute hour day month weekday.');
      const say = (v, i) =>
        v === '*'
          ? `every ${CRON_NAMES[i]}`
          : v.startsWith('*/')
            ? `every ${v.slice(2)} ${CRON_NAMES[i]}s`
            : `${CRON_NAMES[i]} ${v}`;
      return f.map(say).join(', ');
    },
  },
  {
    name: 'chmod',
    description: 'Translate between chmod numbers and rwx letters',
    options: [s('mode')],
    run: (c, a) => {
      const m = a.mode.trim();
      if (/^[0-7]{3,4}$/.test(m)) {
        const d = m.slice(-3).split('').map(Number);
        return reply(
          m,
          d.map((x) => `${x & 4 ? 'r' : '-'}${x & 2 ? 'w' : '-'}${x & 1 ? 'x' : '-'}`).join('') +
            `\nowner ${d[0]}, group ${d[1]}, others ${d[2]}`,
        );
      }
      assert(/^[rwx-]{9}$/.test(m), 'Use a number like 755 or letters like rwxr-xr-x.');
      return reply(
        m,
        m
          .match(/.{3}/g)
          .map((t) => (t[0] === 'r') * 4 + (t[1] === 'w') * 2 + (t[2] === 'x'))
          .join(''),
      );
    },
  },
  {
    name: 'unixnow',
    description: 'Current Unix time in seconds, milliseconds and ISO',
    run: () =>
      reply(
        'Now',
        `seconds ${Math.floor(Date.now() / 1000)}\nms      ${Date.now()}\nISO     ${new Date().toISOString()}`,
      ),
  },
  {
    name: 'iso8601',
    description: 'Parse a date and show it in ISO, RFC and Unix forms',
    options: [s('date')],
    run: (c, a) => {
      const d = new Date(
        /^\d{10}$/.test(a.date) ? Number(a.date) * 1000 : /^\d{13}$/.test(a.date) ? Number(a.date) : a.date,
      );
      assert(!isNaN(d), "I can't read that date.");
      return reply(
        'Date',
        `ISO   ${d.toISOString()}\nRFC   ${d.toUTCString()}\nUnix  ${Math.floor(d / 1000)}\nLocal <t:${Math.floor(d / 1000)}:F>`,
      );
    },
  },
  {
    name: 'discordts',
    description: 'Every Discord timestamp style for a date',
    options: [s('date')],
    run: (c, a) => {
      const d = new Date(/^\d{10}$/.test(a.date) ? Number(a.date) * 1000 : a.date);
      assert(!isNaN(d), "I can't read that date.");
      const t = Math.floor(d / 1000);
      return ['t', 'T', 'd', 'D', 'f', 'F', 'R'].map((x) => `\`<t:${t}:${x}>\` → <t:${t}:${x}>`).join('\n');
    },
  },
  {
    name: 'colorcode',
    description: 'Show a hex color as RGB, HSL and a Discord int',
    options: [s('hex')],
    run: (c, a) => {
      const h = a.hex.replace('#', '');
      assert(/^[0-9a-f]{6}$/i.test(h), 'Use a 6-digit hex color like #5865F2.');
      const [r, g, b] = h.match(/../g).map((x) => parseInt(x, 16));
      return reply(`#${h}`, `rgb(${r}, ${g}, ${b})\nint ${parseInt(h, 16)}\n0x${h.toUpperCase()}`);
    },
  },
  {
    name: 'gitignore',
    description: 'A starter .gitignore for a language (node, python, java, go, rust, unity)',
    options: [s('language')],
    run: (c, a) => {
      const T = {
        node: 'node_modules/\n.env\ndist/\nbuild/\n*.log\n.DS_Store\ncoverage/',
        python: '__pycache__/\n*.py[cod]\n.venv/\nvenv/\n.env\ndist/\nbuild/\n*.egg-info/\n.pytest_cache/',
        java: 'target/\nbuild/\n*.class\n*.jar\n.idea/\n*.iml\n.gradle/',
        go: 'bin/\n*.exe\n*.test\n*.out\nvendor/\n.env',
        rust: 'target/\nCargo.lock (for libraries)\n**/*.rs.bk',
        unity: '[Ll]ibrary/\n[Tt]emp/\n[Oo]bj/\n[Bb]uild/\n[Ll]ogs/\n*.csproj\n*.sln\n.vs/',
      };
      const t = T[a.language.toLowerCase()];
      assert(t, `I have templates for: ${Object.keys(T).join(', ')}`);
      return reply('.gitignore', t);
    },
  },
  {
    name: 'license',
    description: 'Quick summary of a software license (mit, apache, gpl, agpl, bsd, mpl, unlicense)',
    options: [s('license')],
    run: (c, a) => {
      const L = {
        mit: 'Do anything, keep the copyright notice. No warranty.',
        apache: 'Like MIT plus an explicit patent grant. Keep NOTICE files and state changes.',
        gpl: 'Copyleft: if you distribute it, changed or bundled, you must share the source under GPL too.',
        agpl: 'GPL plus: running it as a network service counts as distributing, so you must share the source.',
        bsd: "Permissive like MIT. The 3-clause version also bans using the authors' names to promote your product.",
        mpl: 'File-level copyleft: changed MPL files stay open, the rest of your project can be closed.',
        unlicense: 'Public domain. No conditions at all.',
      };
      const t = L[a.license.toLowerCase().replace(/[^a-z]/g, '')];
      assert(t, `I know: ${Object.keys(L).join(', ')}`);
      return `**${a.license.toUpperCase()}**: ${t}`;
    },
  },
  {
    name: 'httpmethod',
    description: 'What an HTTP method is for',
    options: [s('method')],
    run: (c, a) => {
      const M = {
        get: 'Read a resource. Safe and idempotent, no body.',
        post: 'Create something or trigger an action. Not idempotent.',
        put: 'Replace a resource completely. Idempotent.',
        patch: 'Change part of a resource.',
        delete: 'Remove a resource. Idempotent.',
        head: 'Like GET but only headers.',
        options: 'Ask what methods are allowed; used for CORS preflight.',
        trace: 'Echo the request back, for debugging. Usually disabled.',
        connect: 'Open a tunnel, e.g. for HTTPS through a proxy.',
      };
      return M[a.method.toLowerCase()]
        ? `**${a.method.toUpperCase()}**: ${M[a.method.toLowerCase()]}`
        : `Methods: ${Object.keys(M).join(', ')}`;
    },
  },
  {
    name: 'linecount',
    description: 'Count lines, words and characters in a code block',
    options: [s('text')],
    run: (c, a) => {
      const t = a.text.replace(/^```\w*\n?|```$/g, '');
      const lines = t.split('\n');
      return `**Lines:** ${lines.length} (${lines.filter((l) => l.trim()).length} non-empty)\n**Words:** ${t.split(/\s+/).filter(Boolean).length}\n**Characters:** ${t.length}`;
    },
  },
  {
    name: 'diff',
    description: 'Line-by-line diff of two texts separated by a line with ---',
    options: [s('text')],
    run: (c, a) => {
      const [x, y = ''] = a.text.replace(/^```\w*\n?|```$/g, '').split(/\n-{3,}\n/);
      const A = x.split('\n'),
        B = y.split('\n');
      const out = [];
      const max = Math.max(A.length, B.length);
      for (let i = 0; i < max; i++) {
        if (A[i] === B[i]) out.push(`  ${A[i] ?? ''}`);
        else {
          if (A[i] !== undefined) out.push(`- ${A[i]}`);
          if (B[i] !== undefined) out.push(`+ ${B[i]}`);
        }
      }
      return reply('Diff', out.join('\n'), 'diff');
    },
  },
  {
    name: 'sortlines',
    description: 'Sort lines alphabetically (add "desc" at the start to reverse)',
    options: [s('text')],
    run: (c, a) => {
      const desc = /^desc\s/i.test(a.text);
      const lines = a.text
        .replace(/^desc\s/i, '')
        .split('\n')
        .sort((x, y) => x.localeCompare(y, undefined, { numeric: true }));
      return reply('Sorted', (desc ? lines.reverse() : lines).join('\n'));
    },
  },
  {
    name: 'uniqlines',
    description: 'Remove duplicate lines',
    options: [s('text')],
    run: (c, a) => reply('Unique lines', [...new Set(a.text.split('\n'))].join('\n')),
  },
  {
    name: 'dedent',
    description: 'Remove the common indentation from a code block',
    options: [s('code')],
    run: (c, a) => {
      const lines = a.code.replace(/^```\w*\n?|```$/g, '').split('\n');
      const ind = Math.min(...lines.filter((l) => l.trim()).map((l) => l.match(/^\s*/)[0].length));
      return reply('Dedented', lines.map((l) => l.slice(ind)).join('\n'));
    },
  },
  {
    name: 'tabs2spaces',
    description: 'Turn tabs into spaces (2 by default)',
    options: [{ name: 'width', type: 'integer', min: 1, max: 8, description: 'Spaces per tab' }, s('code')],
    run: (c, a) =>
      reply('Converted', a.code.replace(/^```\w*\n?|```$/g, '').replace(/\t/g, ' '.repeat(a.width || 2))),
  },
  {
    name: 'minifycss',
    description: 'Minify CSS',
    options: [s('css')],
    run: (c, a) =>
      reply(
        'Minified',
        a.css
          .replace(/^```\w*\n?|```$/g, '')
          .replace(/\/\*[\s\S]*?\*\//g, '')
          .replace(/\s+/g, ' ')
          .replace(/\s*([{}:;,>])\s*/g, '$1')
          .replace(/;}/g, '}')
          .trim(),
        'css',
      ),
  },
  {
    name: 'stripcomments',
    description: 'Remove // and /* */ comments from code',
    options: [s('code')],
    run: (c, a) =>
      reply(
        'Without comments',
        a.code
          .replace(/^```\w*\n?|```$/g, '')
          .replace(/\/\*[\s\S]*?\*\//g, '')
          .replace(/(^|[^:"'])\/\/.*$/gm, '$1')
          .replace(/\n{3,}/g, '\n\n'),
      ),
  },
  {
    name: 'envparse',
    description: 'Check a .env snippet and list its keys (values hidden)',
    options: [s('env')],
    run: (c, a) => {
      const lines = a.env
        .replace(/^```\w*\n?|```$/g, '')
        .split('\n')
        .filter((l) => l.trim() && !l.trim().startsWith('#'));
      const bad = lines.filter((l) => !/^\s*[A-Za-z_][A-Za-z0-9_]*\s*=/.test(l));
      return `**Keys:** ${
        lines
          .filter((l) => !bad.includes(l))
          .map((l) => `\`${l.split('=')[0].trim()}\``)
          .join(', ') || 'none'
      }${bad.length ? `\n**Lines that don't parse:** ${bad.length}` : ''}\n-# Never paste real secrets in chat.`;
    },
  },
  {
    name: 'statuscodes',
    description: 'Every common HTTP status code at a glance',
    run: () =>
      reply(
        'HTTP status codes',
        '200 OK  201 Created  204 No Content\n301 Moved  302 Found  304 Not Modified  307/308 Redirects\n400 Bad Request  401 Unauthorized  403 Forbidden  404 Not Found\n405 Method Not Allowed  409 Conflict  413 Too Large  415 Bad Media Type\n418 Teapot  422 Unprocessable  429 Too Many Requests\n500 Server Error  502 Bad Gateway  503 Unavailable  504 Timeout',
      ),
  },
  {
    name: 'asciicode',
    description: 'ASCII code of each character, or characters from codes',
    options: [s('text')],
    run: (c, a) =>
      reply(
        'ASCII',
        /^[\d\s,]+$/.test(a.text)
          ? a.text
              .split(/[\s,]+/)
              .filter(Boolean)
              .map((n) => String.fromCharCode(Number(n)))
              .join('')
          : [...a.text]
              .map((ch) => `${ch} ${ch.charCodeAt(0)} 0x${ch.charCodeAt(0).toString(16)}`)
              .join('\n'),
      ),
  },
  {
    name: 'bitwise',
    description: 'AND, OR, XOR and shifts of two integers',
    options: [
      { name: 'a', type: 'integer', required: true, description: 'First number' },
      { name: 'b', type: 'integer', required: true, description: 'Second number' },
    ],
    run: (c, a) =>
      reply(
        'Bitwise',
        `a & b  = ${a.a & a.b}\na | b  = ${a.a | a.b}\na ^ b  = ${a.a ^ a.b}\n~a     = ${~a.a}\na << b = ${a.a << a.b}\na >> b = ${a.a >> a.b}\nbinary a ${(a.a >>> 0).toString(2)}\nbinary b ${(a.b >>> 0).toString(2)}`,
      ),
  },
  {
    name: 'twoscomplement',
    description: "Two's complement of a number at a bit width",
    options: [
      { name: 'number', type: 'integer', required: true, description: 'The number' },
      { name: 'bits', type: 'integer', min: 4, max: 32, description: 'Bit width (8 default)' },
    ],
    run: (c, a) => {
      const b = a.bits || 8;
      const v = ((a.number % 2 ** b) + 2 ** b) % 2 ** b;
      return reply(
        `${a.number} in ${b} bits`,
        `binary ${v.toString(2).padStart(b, '0')}\nhex    ${v.toString(16).toUpperCase()}\nunsigned ${v}`,
      );
    },
  },
  {
    name: 'float',
    description: 'IEEE 754 bits of a number (32 and 64 bit)',
    options: [{ name: 'number', type: 'number', required: true, description: 'The number' }],
    run: (c, a) => {
      const b4 = Buffer.alloc(4);
      b4.writeFloatBE(a.number);
      const b8 = Buffer.alloc(8);
      b8.writeDoubleBE(a.number);
      const bits = (b) => [...b].map((x) => x.toString(2).padStart(8, '0')).join('');
      const f = bits(b4);
      return reply(
        String(a.number),
        `float32 ${f[0]} ${f.slice(1, 9)} ${f.slice(9)}\n        hex ${b4.toString('hex')}  stored as ${b4.readFloatBE()}\nfloat64 hex ${b8.toString('hex')}`,
      );
    },
  },
  {
    name: 'npmsize',
    description: 'Install and bundle size of an npm package',
    defer: true,
    options: [s('package')],
    run: async (c, a) => {
      const j = await fetchJson(`https://bundlephobia.com/api/size?package=${encodeURIComponent(a.package)}`);
      return `**${j.name}@${j.version}**\nminified ${(j.size / 1024).toFixed(1)} kB · gzipped ${(j.gzip / 1024).toFixed(1)} kB · ${j.dependencyCount} dependencies`;
    },
  },
  {
    name: 'pypi',
    description: 'Look up a Python package on PyPI',
    defer: true,
    options: [s('package')],
    run: async (c, a) => {
      const j = await fetchJson(`https://pypi.org/pypi/${encodeURIComponent(a.package)}/json`);
      const i = j.info;
      return card({
        title: `🐍 ${i.name} ${i.version}`,
        description: `${i.summary || ''}\n\n\`pip install ${i.name}\`\n${i.home_page || i.project_url}`,
        fields: [
          ['License', i.license?.slice(0, 40) || '?'],
          ['Python', i.requires_python || 'any'],
          ['Author', i.author || '?'],
        ],
        color: C.info,
      });
    },
  },
  {
    name: 'crate',
    description: 'Look up a Rust crate on crates.io',
    defer: true,
    options: [s('crate')],
    run: async (c, a) => {
      const j = await fetchJson(`https://crates.io/api/v1/crates/${encodeURIComponent(a.crate)}`);
      const k = j.crate;
      return card({
        title: `🦀 ${k.name} ${k.max_stable_version || k.max_version}`,
        description: `${k.description || ''}\n\n\`cargo add ${k.name}\``,
        fields: [
          ['Downloads', k.downloads.toLocaleString()],
          ['Repo', k.repository || '?'],
        ],
        color: C.info,
      });
    },
  },
  {
    name: 'gem',
    description: 'Look up a Ruby gem',
    defer: true,
    options: [s('gem')],
    run: async (c, a) => {
      const j = await fetchJson(`https://rubygems.org/api/v1/gems/${encodeURIComponent(a.gem)}.json`);
      return card({
        title: `💎 ${j.name} ${j.version}`,
        description: `${j.info || ''}\n\n\`gem install ${j.name}\``,
        fields: [['Downloads', j.downloads.toLocaleString()]],
        color: C.info,
      });
    },
  },
  {
    name: 'packagist',
    description: 'Look up a PHP package (vendor/name)',
    defer: true,
    options: [s('package')],
    run: async (c, a) => {
      const j = await fetchJson(`https://repo.packagist.org/p2/${a.package}.json`);
      const v = j.packages[a.package]?.[0];
      assert(v, 'Not found.');
      return card({
        title: `🐘 ${a.package} ${v.version}`,
        description: `${v.description || ''}\n\n\`composer require ${a.package}\``,
        color: C.info,
      });
    },
  },
  {
    name: 'nuget',
    description: 'Look up a .NET package on NuGet',
    defer: true,
    options: [s('package')],
    run: async (c, a) => {
      const j = await fetchJson(
        `https://azuresearch-usnc.nuget.org/query?q=packageid:${encodeURIComponent(a.package)}&take=1`,
      );
      const p = j.data[0];
      assert(p, 'Not found.');
      return card({
        title: `🟣 ${p.id} ${p.version}`,
        description: `${p.description?.slice(0, 300) || ''}\n\n\`dotnet add package ${p.id}\``,
        fields: [['Downloads', p.totalDownloads.toLocaleString()]],
        color: C.info,
      });
    },
  },
  {
    name: 'dockerhub',
    description: 'Look up an image on Docker Hub',
    defer: true,
    options: [s('image')],
    run: async (c, a) => {
      const name = a.image.includes('/') ? a.image : `library/${a.image}`;
      const j = await fetchJson(`https://hub.docker.com/v2/repositories/${name}/`);
      return card({
        title: `🐳 ${name.replace('library/', '')}`,
        description: `${j.description || ''}\n\n\`docker pull ${a.image}\``,
        fields: [
          ['Pulls', j.pull_count.toLocaleString()],
          ['Stars', String(j.star_count)],
          ['Updated', `<t:${Math.floor(new Date(j.last_updated) / 1000)}:R>`],
        ],
        color: C.info,
      });
    },
  },
  {
    name: 'githubrepo',
    description: 'Stats for a GitHub repository (owner/repo)',
    defer: true,
    options: [s('repo')],
    run: async (c, a) => {
      const j = await fetchJson(`https://api.github.com/repos/${a.repo}`);
      return card({
        title: `📦 ${j.full_name}`,
        description: `${j.description || ''}\n${j.html_url}`,
        fields: [
          ['Stars', j.stargazers_count.toLocaleString()],
          ['Forks', j.forks_count.toLocaleString()],
          ['Open issues', String(j.open_issues_count)],
          ['Language', j.language || '?'],
          ['License', j.license?.spdx_id || 'none'],
          ['Last push', `<t:${Math.floor(new Date(j.pushed_at) / 1000)}:R>`],
        ],
        color: C.info,
      });
    },
  },
  {
    name: 'githubrelease',
    description: 'Latest release of a GitHub repository',
    defer: true,
    options: [s('repo')],
    run: async (c, a) => {
      const j = await fetchJson(`https://api.github.com/repos/${a.repo}/releases/latest`);
      return card({
        title: `🏷️ ${a.repo} ${j.tag_name}`,
        description: `${(j.body || '').slice(0, 1200)}\n\n${j.html_url}`,
        footer: `Released ${new Date(j.published_at).toDateString()}`,
        color: C.info,
      });
    },
  },
  {
    name: 'githubissues',
    description: 'Newest open issues of a GitHub repository',
    defer: true,
    options: [s('repo')],
    run: async (c, a) => {
      const j = await fetchJson(`https://api.github.com/repos/${a.repo}/issues?per_page=10&state=open`);
      return card({
        title: `🐛 ${a.repo}`,
        description:
          j
            .map(
              (i) => `[#${i.number}](${i.html_url}) ${i.title.slice(0, 80)}${i.pull_request ? ' (PR)' : ''}`,
            )
            .join('\n') || 'No open issues.',
        color: C.info,
      });
    },
  },
  {
    name: 'githubcommits',
    description: 'Latest commits on a GitHub repository',
    defer: true,
    options: [s('repo')],
    run: async (c, a) => {
      const j = await fetchJson(`https://api.github.com/repos/${a.repo}/commits?per_page=8`);
      return card({
        title: `🧾 ${a.repo}`,
        description: j
          .map(
            (x) =>
              `[\`${x.sha.slice(0, 7)}\`](${x.html_url}) ${x.commit.message.split('\n')[0].slice(0, 70)} · ${x.commit.author.name}`,
          )
          .join('\n'),
        color: C.info,
      });
    },
  },
  {
    name: 'githubuser',
    description: 'A GitHub profile',
    defer: true,
    options: [s('user')],
    run: async (c, a) => {
      const j = await fetchJson(`https://api.github.com/users/${encodeURIComponent(a.user)}`);
      return card({
        title: `👤 ${j.login}${j.name ? ` (${j.name})` : ''}`,
        description: `${j.bio || ''}\n${j.html_url}`,
        thumbnail: j.avatar_url,
        fields: [
          ['Repos', String(j.public_repos)],
          ['Followers', String(j.followers)],
          ['Joined', `<t:${Math.floor(new Date(j.created_at) / 1000)}:D>`],
        ],
        color: C.info,
      });
    },
  },
  {
    name: 'ssl',
    description: "Check when a website's HTTPS certificate expires",
    defer: true,
    options: [s('domain')],
    run: async (c, a) => {
      const tls = require('tls');
      const host = a.domain.replace(/^https?:\/\//, '').split('/')[0];
      const cert = await new Promise((res, rej) => {
        const sock = tls.connect(443, host, { servername: host, timeout: 8000 }, () => {
          res(sock.getPeerCertificate());
          sock.end();
        });
        sock.on('error', rej);
        sock.on('timeout', () => rej(new Error('timeout')));
      }).catch(() => null);
      assert(cert?.valid_to, `I couldn't get a certificate from ${host}.`);
      const end = new Date(cert.valid_to);
      return card({
        title: `🔒 ${host}`,
        fields: [
          ['Issuer', cert.issuer?.O || cert.issuer?.CN || '?'],
          ['Valid until', `<t:${Math.floor(end / 1000)}:D> (<t:${Math.floor(end / 1000)}:R>)`],
          ['Names', (cert.subjectaltname || '').replace(/DNS:/g, '').slice(0, 300)],
        ],
        color: end - Date.now() < 14 * 86400000 ? C.warn : C.success,
      });
    },
  },
  {
    name: 'headers',
    description: 'Fetch a URL and show its response headers',
    defer: true,
    options: [s('url')],
    run: async (c, a) => {
      const url = /^https?:/.test(a.url) ? a.url : `https://${a.url}`;
      const res = await fetch(url, {
        method: 'HEAD',
        redirect: 'manual',
        signal: AbortSignal.timeout(10000),
      }).catch(() => null);
      assert(res, "Couldn't reach that URL.");
      return reply(
        `${res.status} ${url}`,
        [...res.headers]
          .map(([k, v]) => `${k}: ${v}`)
          .join('\n')
          .slice(0, 1800),
      );
    },
  },
  {
    name: 'redirects',
    description: 'Follow a link and show every redirect it goes through',
    defer: true,
    options: [s('url')],
    run: async (c, a) => {
      let url = /^https?:/.test(a.url) ? a.url : `https://${a.url}`;
      const hops = [];
      for (let i = 0; i < 10; i++) {
        const res = await fetch(url, {
          method: 'GET',
          redirect: 'manual',
          signal: AbortSignal.timeout(8000),
        }).catch(() => null);
        if (!res) break;
        hops.push(`${res.status} ${url}`);
        const loc = res.headers.get('location');
        if (!loc || res.status < 300 || res.status >= 400) break;
        url = new URL(loc, url).toString();
      }
      return reply('Redirect chain', hops.join('\n') || 'Could not reach it.');
    },
  },
  {
    name: 'isup',
    description: 'Is a website up right now?',
    defer: true,
    options: [s('url')],
    run: async (c, a) => {
      const url = /^https?:/.test(a.url) ? a.url : `https://${a.url}`;
      const t = Date.now();
      const res = await fetch(url, { signal: AbortSignal.timeout(10000) }).catch((e) => ({ error: e }));
      return res.error
        ? `🔴 **${url}** didn't answer (${res.error.name === 'TimeoutError' ? 'timed out' : res.error.cause?.code || 'unreachable'}).`
        : `${res.ok ? '🟢' : '🟡'} **${url}** answered **${res.status}** in ${Date.now() - t} ms.`;
    },
  },
  {
    name: 'rdap',
    description: 'Who registered a domain and when it expires',
    defer: true,
    options: [s('domain')],
    run: async (c, a) => {
      const d = a.domain.replace(/^https?:\/\//, '').split('/')[0];
      const j = await fetchJson(`https://rdap.org/domain/${d}`);
      const ev = Object.fromEntries((j.events || []).map((e) => [e.eventAction, e.eventDate]));
      const reg = j.entities?.find((e) => e.roles?.includes('registrar'));
      return card({
        title: `🌐 ${d}`,
        fields: [
          ['Registrar', reg?.vcardArray?.[1]?.find((x) => x[0] === 'fn')?.[3] || '?'],
          ['Registered', ev.registration ? `<t:${Math.floor(new Date(ev.registration) / 1000)}:D>` : '?'],
          ['Expires', ev.expiration ? `<t:${Math.floor(new Date(ev.expiration) / 1000)}:D>` : '?'],
          ['Status', (j.status || []).join(', ') || '?'],
          ['Nameservers', (j.nameservers || []).map((n) => n.ldhName).join(', ') || '?'],
        ],
        color: C.info,
      });
    },
  },
];

module.exports = cmds.map((x) => ({ category: 'devtools', ...x }));
