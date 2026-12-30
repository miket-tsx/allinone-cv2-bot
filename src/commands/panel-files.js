// Panel file manager commands. Everything goes through the hosting panel's client API.
const { PermissionFlagsBits: P } = require('discord.js');
const panel = require('../lib/panel');
const { card, ok, C } = require('../lib/ui');
const { assert } = require('../lib/util');

const admin = { guildOnly: true, perms: [P.ManageGuild] };

function need() {
  assert(
    panel.configured(),
    'Panel API is not set up. Add `PANEL_URL`, `PANEL_API_KEY` and `PANEL_SERVER_ID` to the bot `.env` (or the plugin config), then restart.',
  );
}

function size(bytes) {
  if (bytes == null) return '?';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

const join = (dir, name) => `${dir === '/' ? '' : dir.replace(/\/+$/, '')}/${name}`;

module.exports = [
  {
    name: 'mcfiles',
    description: 'List files in a panel directory',
    ...admin,
    defer: true,
    options: [
      { name: 'path', type: 'string', required: false, rest: true, description: 'Directory (default /)' },
    ],
    async run(ctx, a) {
      need();
      const dir = (a.path || '/').trim() || '/';
      const files = await panel.listFiles(dir);
      assert(files.length, `Nothing in \`${dir}\`.`);
      const lines = files
        .sort((x, y) => Number(y.is_file) - Number(x.is_file) || x.name.localeCompare(y.name))
        .slice(0, 40)
        .map((f) => `${f.is_file ? '📄' : '📁'} \`${f.name}\`${f.is_file ? ` · ${size(f.size)}` : ''}`);
      return card({
        title: `📁 ${dir}`,
        description: lines.join('\n'),
        color: C.info,
        footer: `${files.length} entries`,
      });
    },
  },
  {
    name: 'mcread',
    description: 'Read a file from the Minecraft server',
    ...admin,
    defer: true,
    options: [
      {
        name: 'file',
        type: 'string',
        required: true,
        rest: true,
        description: 'Path, like server.properties',
      },
    ],
    async run(ctx, a) {
      need();
      const file = a.file.trim().replace(/^\/+/, '');
      const content = await panel.readFile(file);
      assert(content.length, `\`${file}\` is empty.`);
      const shown = content.length > 1700 ? content.slice(0, 1700) + '\n…' : content;
      return card({
        title: `📄 ${file}`,
        description: `\`\`\`\n${shown.replace(/```/g, '``​`')}\n\`\`\``,
        color: C.info,
        footer: `${content.length} chars`,
      });
    },
  },
  {
    name: 'mcwrite',
    description: 'Overwrite a file on the Minecraft server (or attach a text file)',
    ...admin,
    defer: true,
    options: [
      { name: 'file', type: 'string', required: true, description: 'Path, like server.properties' },
      { name: 'content', type: 'string', required: false, rest: true, description: 'New contents' },
    ],
    async run(ctx, a) {
      need();
      const file = a.file.trim().replace(/^\/+/, '');
      let content = a.content ?? '';
      const attachment = ctx.message?.attachments?.first();
      if (attachment && attachment.size < 500_000) {
        const res = await fetch(attachment.url);
        content = await res.text();
      }
      assert(content.length > 0, 'Give me content in the message or attach a text file.');
      await panel.writeFile(file, content);
      return ok(`Wrote **${content.length}** chars to \`${file}\`.`);
    },
  },
  {
    name: 'mcupload',
    description: 'Upload an attachment to the Minecraft server',
    ...admin,
    defer: true,
    options: [
      {
        name: 'directory',
        type: 'string',
        required: false,
        rest: true,
        description: 'Target folder (default /)',
      },
    ],
    async run(ctx, a) {
      need();
      const attachment = ctx.message?.attachments?.first();
      assert(attachment, 'Attach the file you want to upload.');
      assert(attachment.size < 8_000_000, 'That file is over 8 MB.');
      const dir = (a.directory || '/').trim() || '/';
      const buffer = Buffer.from(await (await fetch(attachment.url)).arrayBuffer());
      await panel.uploadFile(dir, attachment.name, buffer);
      return ok(`Uploaded \`${attachment.name}\` (${size(buffer.length)}) to \`${dir}\`.`);
    },
  },
  {
    name: 'mcdownload',
    description: 'Get a download link for a file on the Minecraft server',
    ...admin,
    defer: true,
    options: [{ name: 'file', type: 'string', required: true, rest: true, description: 'Path' }],
    async run(ctx, a) {
      need();
      const file = a.file.trim().replace(/^\/+/, '');
      const url = await panel.downloadUrl(file);
      assert(url, 'The panel did not return a download URL.');
      return card({
        title: '⬇️ download',
        description: `[${file}](${url})\n\n-# link expires shortly`,
        color: C.info,
      });
    },
  },
  {
    name: 'mcmkdir',
    description: 'Create a folder on the Minecraft server',
    ...admin,
    defer: true,
    options: [
      { name: 'parent', type: 'string', required: true, description: 'Where to create it, like /' },
      { name: 'name', type: 'string', required: true, rest: true, description: 'Folder name' },
    ],
    async run(ctx, a) {
      need();
      await panel.makeDir(a.parent.trim() || '/', a.name.trim());
      return ok(`Created \`${join(a.parent.trim() || '/', a.name.trim())}\`.`);
    },
  },
  {
    name: 'mcrename',
    description: 'Rename or move a file on the Minecraft server',
    ...admin,
    defer: true,
    options: [
      { name: 'from', type: 'string', required: true, description: 'Current path' },
      { name: 'to', type: 'string', required: true, rest: true, description: 'New path' },
    ],
    async run(ctx, a) {
      need();
      const from = a.from.trim().replace(/^\/+/, '');
      const to = a.to.trim().replace(/^\/+/, '');
      const root = '/' + from.split('/').slice(0, -1).join('/');
      await panel.renameFile(root, from, to);
      return ok(`Renamed \`${from}\` → \`${to}\`.`);
    },
  },
  {
    name: 'mcdelete',
    description: 'Delete a file or folder on the Minecraft server (needs confirm)',
    ...admin,
    defer: true,
    options: [
      { name: 'path', type: 'string', required: true, description: 'Path to delete' },
      { name: 'confirm', type: 'boolean', required: true, description: 'Must be true' },
    ],
    async run(ctx, a) {
      need();
      assert(a.confirm === true, 'Set `confirm:true` to actually delete it.');
      const path = a.path.trim().replace(/^\/+/, '');
      const root = '/' + path.split('/').slice(0, -1).join('/');
      const name = path.split('/').pop();
      await panel.deleteFiles(root, [name]);
      return ok(`Deleted \`${path}\`.`);
    },
  },
];
