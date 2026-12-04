import test from 'node:test';
import assert from 'node:assert';
import fs from 'fs';
import path from 'path';
import { spawnSync } from 'child_process';

import os from 'os';

import { register, assistantContext, followSetting, outsideSetting, webConfigScript, PLATFORM, COMMANDS, AGENTS, OUTSIDE_SETTING } from '../src/index';

// Compiled, these tests run from dist/tests, so the package root is one folder further up.
const PKG = fs.existsSync(path.join(__dirname, '..', 'package.json')) ? path.join(__dirname, '..') : path.join(__dirname, '..', '..');
const read = (f: string) => fs.readFileSync(path.join(PKG, f), 'utf8');
const manifest = JSON.parse(read('package.json')).workspacePlugin;

test('the manifest names the plugin, and every file it names ships', () => {
  assert.strictEqual(manifest.name, PLATFORM);
  const named = [...manifest.commands.files, ...manifest.scripts.functions, ...manifest.scripts.args, ...manifest.scripts.machine,
    ...manifest.ai.agents, ...manifest.ai.skills, ...manifest.ai.commands, ...manifest.ai.prompts, ...manifest.features];
  for (const f of named) assert.ok(fs.existsSync(path.join(PKG, f)), `${f} is in the package`);
  assert.deepStrictEqual(manifest.commands.files.map((f: string) => path.basename(f)), COMMANDS);
  assert.deepStrictEqual(manifest.ai.agents.map((f: string) => path.basename(f, '.md')), AGENTS);
  assert.deepStrictEqual(manifest.commands.types, ['sites'], 'the commands go to sites folders only');
  const files: string[] = JSON.parse(read('package.json')).files;
  for (const f of named) assert.ok(files.includes(f.split('/')[0]), `${f} is published with the package`);
  assert.match(manifest.featuresSite, /^cmd-jellyfin-project\.sh ci-jellyfin --install --runtime docker$/, 'CI builds the server on Docker Compose for the features');
});

test('the builder finds the workspace by itself, names its folder, and sources its args from where the installer puts them', () => {
  for (const f of manifest.commands.files) {
    const src = read(f);
    assert.match(src, /^#!\/usr\/bin\/env bash/, `${f} is a bash script`);
    assert.match(src, /WORKSPACE_SCRIPTS="\$\{WORKSPACE_SCRIPTS:-\$\(cd "\$\(dirname "\$\{BASH_SOURCE\[0\]\}"\)\/\.\.\/core\/scripts" && pwd\)\}"/, `${f} locates the tooling from its own path`);
    assert.match(src, /workspace\.__WORKSPACE__\.settings\.yml/, `${f} loads the settings of the folder it is installed into`);
    assert.match(src, /source \$\{WORKSPACE_SCRIPTS\}\/plugins\/jellyfin\/args\/arg-[a-z-]+\.sh \|\| exit 1 ;/, `${f} reads its arguments from the plugin's args`);
    const last = src.trim().split('\n').pop() as string;
    assert.match(read('scripts/functions/fun-jellyfin.sh'), new RegExp(`^function ${last.replace(/ ;$/, '')}\\(\\)`, 'm'), `${f} ends by calling a function the plugin defines`);
  }
  assert.match(read('commands/cmd-jellyfin-project.sh'), /^# workspace-name: Jellyfin \(media server\)$/m, 'the builder carries the name the Build list shows');
});

test('every shell script parses', () => {
  for (const f of [...manifest.commands.files, ...manifest.scripts.functions, ...manifest.scripts.args]) {
    const r = spawnSync('bash', ['-n', path.join(PKG, f)], { encoding: 'utf8' });
    assert.strictEqual(r.status, 0, `${f}: ${r.stderr}`);
  }
});

test('the functions carry the names the core\'s tools look for, and run the official image of each line by digest', () => {
  const src = read('scripts/functions/fun-jellyfin.sh');
  for (const fn of ['set_jellyfin_users', 'add_jellyfin_users', 'cancel_jellyfin_users', 'testing_configure_jellyfin', 'jellyfin_build',
    'jellyfin_is_project', 'jellyfin_export_db', 'jellyfin_import_db', 'jellyfin_db_extension']) {
    assert.match(src, new RegExp(`^function ${fn}\\(\\) \\{`, 'm'), `${fn} is defined`);
  }
  assert.doesNotMatch(src, /^function build_jellyfin\(\)/m, 'the core\'s own example function is not redefined');
  assert.match(src, /--project-type=generic --webserver-type=generic --docroot=""/, 'the app\'s own server serves the app');
  assert.match(src, /--omit-containers=db/, 'DDEV\'s db is omitted: the media server keeps its own data');
  assert.match(src, /^readonly JELLYFIN_IMAGE_12_4='docker\.io\/jellyfin\/jellyfin@sha256:fea863d0cd9ec445985d9c75fc6ed64e38a1d2766cf0c250a33d553f4fc1b771';$/m, '12.4 pinned by digest');
  assert.match(src, /^readonly JELLYFIN_IMAGE_10_11_11='docker\.io\/jellyfin\/jellyfin@sha256:aefb67e6a7ff1debdd154a78a7bbb780fd0c873d8639210a7f6a2016ad2b35db';$/m, '10.11.11 pinned by digest');
  const compose = read('scripts/docker-compose.jellyfin.yaml');
  assert.match(compose, /^ {4}image: "\$\{JELLYFIN_IMAGE\}"$/m, 'the line\'s image, by the digest in .env');
  assert.match(compose, /^ {4}mem_limit: 1g$/m, 'capped at 1 GB');
  assert.match(compose, /^ {4}memswap_limit: 1g$/m, 'and no swap beyond it');
  assert.match(compose, /^ {4}user: "\$\{DDEV_UID\}:\$\{DDEV_GID\}"$/m, 'as the project\'s own user');
  assert.match(compose, /^ {4}command: \["\.\/\.webship-jellyfin\/jellyfin-start\.sh"\]$/m, 'the plugin\'s start script');
  const start = read('scripts/jellyfin-start.sh');
  assert.match(start, /^exec \/jellyfin\/jellyfin --datadir \/var\/www\/html\/server --configdir \/var\/www\/html\/server\/config \\$/m, 'the server as the main process, so that a stop reaches it, its data and its configuration in the project');
  assert.match(start, /^ {2}--logdir \/var\/www\/html\/server\/log --cachedir \/var\/www\/html\/cache --webdir \/var\/www\/html\/web \\$/m, 'its log and cache in the project too, its web client from web/');
  assert.match(start, /grep -v -e '"chromecastPlayer\/plugin"' -e '"youtubePlayer\/plugin"'/, 'the web client without the players that load a script from another site, by default');
  assert.match(start, /web-client-outside-plugins/, 'unless the setting says otherwise');
  const media = read('scripts/jellyfin-make-media.sh');
  assert.match(media, /-f lavfi -i "\$2=size=640x360/, 'the movies come from ffmpeg\'s own generators');
  assert.doesNotMatch(media, /https?:\/\//, 'and nothing is downloaded');
  assert.doesNotMatch(src + compose, /:latest\b|@latest\b/, 'nothing is taken at latest');
  assert.match(src, /^readonly JELLYFIN_STEPS_VERSION='\^2\.0\.\d+';$/m, 'the testing setup takes the pack\'s release line');
  assert.doesNotMatch(src, /ddev stop -y/, 'ddev stop takes no -y');
  // Every tool of the app runs in its container: never python, pip, uv, npm or bun at the start of a line of the host's shell.
  for (const line of src.split('\n')) {
    if (/^\s*(python3? -m pip|pip|uv|npm|npx|bun|jellyfin|alembic) /.test(line)) assert.fail(`a tool of the app runs on the host: ${line.trim()}`);
  }
});

test('register() adds the assistant context, and follows the setting in the workspace\'s config folder', () => {
  const calls: string[] = [];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jellyfin-register-'));
  const api: any = { name: 'jellyfin', lib: { CONFIG_DIR: dir }, settings: { file: 'plugin.jellyfin.settings.yml' }, addAssistantContext: (fn: () => string) => calls.push(fn()) };
  register(api);
  assert.strictEqual(calls.length, 1);
  assert.strictEqual(calls[0], assistantContext());
  for (const c of COMMANDS) assert.ok(calls[0].includes(c), `the assistant is told about ${c}`);
  for (const a of AGENTS) assert.ok(calls[0].includes(a), `the assistant is told about ${a}`);
  assert.ok(calls[0].includes('cmd-tools-testing.sh <name>'), 'and how an app gets the step pack');
  assert.ok(calls[0].includes(OUTSIDE_SETTING), 'and the setting');
});

test('the setting: true only when it says so; the default template says false', () => {
  assert.strictEqual(outsideSetting(read('config/plugin.jellyfin.settings.yml')), false, 'off by default');
  assert.match(read('config/plugin.jellyfin.settings.yml'), /^web_client_outside_plugins: false$/m);
  for (const v of ['true', 'yes', 'on', 'True']) assert.strictEqual(outsideSetting(`web_client_outside_plugins: ${v}\n`), true, v);
  for (const v of ['false', 'no', '', '"true"']) assert.strictEqual(outsideSetting(`web_client_outside_plugins: ${v}\n`), false, v);
  assert.strictEqual(outsideSetting('# web_client_outside_plugins: true\n'), false, 'a comment is not the setting');
  assert.strictEqual(webConfigScript('/w/core/config/plugin.jellyfin.settings.yml'), path.join('/w/core/scripts/plugins/jellyfin/jellyfin-web-config.sh'));
  assert.ok(manifest.scripts.machine.includes('scripts/jellyfin-web-config.sh'), 'the script ships where the installer puts machine files');
  assert.strictEqual(manifest.settingsFile, 'plugin.jellyfin.settings.yml');
  assert.strictEqual(manifest.settingsTemplate, 'config/plugin.jellyfin.settings.yml');
});

test('a change of the setting runs the web client\'s script once, the last change winning; a save that changes nothing runs nothing', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jellyfin-follow-'));
  const file = path.join(dir, 'plugin.jellyfin.settings.yml');
  fs.writeFileSync(file, 'web_client_outside_plugins: false\n');
  const runs: string[] = [];
  const stop = followSetting(file, async (script) => { runs.push(script); return 0; }, 50);
  const settle = () => new Promise((r) => setTimeout(r, 400));
  try {
    fs.writeFileSync(file, '# a comment added\nweb_client_outside_plugins: false\n');
    await settle();
    assert.strictEqual(runs.length, 0, 'the same value: nothing to write');
    // An editor's save: a new file in its place.
    fs.writeFileSync(`${file}.tmp`, 'web_client_outside_plugins: true\n');
    fs.renameSync(`${file}.tmp`, file);
    await settle();
    assert.deepStrictEqual(runs, [webConfigScript(file)], 'turned on: the script runs once');
    fs.writeFileSync(file, 'web_client_outside_plugins: true\n');
    fs.writeFileSync(file, 'web_client_outside_plugins: false\n');
    await settle();
    assert.strictEqual(runs.length, 2, 'turned off again: once more');
  } finally { stop(); }
});

test('the docs say container-based, name only what ships, and carry no personal value', () => {
  const docs = ['README.md', ...manifest.ai.agents, 'scripts/functions/fun-jellyfin.sh'];
  for (const f of docs) {
    const src = read(f);
    assert.doesNotMatch(src, /DDEV-only/i, `${f}: the workspace is container-based, DDEV by default`);
    assert.doesNotMatch(src, /\/home\/(?!YOUR_USER)[a-z]/, `${f} carries no personal path`);
    const mails = src.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+\.[a-z]{2,}/g) || [];
    for (const m of mails) assert.match(m, /@example\.(com|org)$/, `${f}: ${m} is not an example address`);
  }
  for (const c of COMMANDS) assert.ok(read('README.md').includes(c), `the README lists ${c}`);
});
