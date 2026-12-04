import test from 'node:test';
import assert from 'node:assert';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawnSync } from 'child_process';

// Compiled, these tests run from dist/tests, so the package root is one folder further up.
const PKG = fs.existsSync(path.join(__dirname, '..', 'package.json')) ? path.join(__dirname, '..') : path.join(__dirname, '..', '..');
const FUNCTIONS = path.join(PKG, 'scripts', 'functions', 'fun-jellyfin.sh');
const STAND_INS = path.join(PKG, 'tests', 'fixtures', 'stand-ins.sh');
const read = (f: string) => fs.readFileSync(path.join(PKG, f), 'utf8');
const tmp = (name: string) => fs.mkdtempSync(path.join(os.tmpdir(), `jellyfin-${name}-`));
const IMAGE = 'docker.io/jellyfin/jellyfin@sha256:fea863d0cd9ec445985d9c75fc6ed64e38a1d2766cf0c250a33d553f4fc1b771';
const IMAGE_10_11 = 'docker.io/jellyfin/jellyfin@sha256:aefb67e6a7ff1debdd154a78a7bbb780fd0c873d8639210a7f6a2016ad2b35db';

// The cucumber.js webship-js 2.0.19 scaffolds (bin/init-webship.js), as far as the testing hook reads it.
const SCAFFOLD = `module.exports = {
  default: {
    timeout: 30000,
    requireModule: ['tsx/cjs'],
    require: [
      'node_modules/webship-js/tests/step-definitions/**/*.js',          // Webship-js core step definitions.
      'tests/step-definitions/**/*.js',                                  // Your custom step definitions.
    ],
    paths: ['tests/features/**/*.feature'],
    worldParameters: {
      launchUrl: process.env.LAUNCH_URL || 'http://localhost:8080',
      selectors: {
        css: {},
      },
    },
  },
};
`;

/** Run bash with the stand-ins and the plugin's functions sourced; every call of a stand-in is written to LOG. */
function bash(script: string, env: Record<string, string> = {}) {
  const dir = tmp('run');
  const log = path.join(dir, 'calls.log');
  const r = spawnSync('bash', ['-c', `source ${STAND_INS}\nsource ${FUNCTIONS}\n${script}`], { encoding: 'utf8', cwd: env.CWD || dir, env: { ...process.env, LOG: log, ...env } });
  const calls = fs.existsSync(log) ? fs.readFileSync(log, 'utf8') : '';
  return { status: r.status, stdout: r.stdout, stderr: r.stderr, calls, dir };
}

/** A workspace with the tooling folder the installer would have filled, its config folder, and a project folder. */
function workspace(kind: 'jellyfin' | 'drupal', settings = 'web_client_outside_plugins: false\n') {
  const root = tmp('ws');
  const dir = path.join(root, 'dev', 'jf1');
  fs.mkdirSync(path.join(dir, '.ddev'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.ddev', 'config.yaml'), `name: jf1\ntype: ${kind === 'drupal' ? 'drupal11' : 'generic'}\n`);
  if (kind !== 'drupal') fs.writeFileSync(path.join(dir, '.ddev', 'config.jellyfin.yaml'), '# Jellyfin in this project.\n');
  fs.writeFileSync(path.join(dir, 'cucumber.js'), SCAFFOLD);
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'jf1', devDependencies: { 'webship-js': '^2.0.20' } }, null, 2));
  const scripts = path.join(root, 'core', 'scripts');
  const config = path.join(root, 'core', 'config');
  const plug = path.join(scripts, 'plugins', 'jellyfin');
  fs.mkdirSync(plug, { recursive: true });
  fs.mkdirSync(config, { recursive: true });
  fs.writeFileSync(path.join(config, 'plugin.jellyfin.settings.yml'), settings);
  for (const f of ['testing/site.feature', 'scripts/docker-compose.jellyfin.yaml', 'scripts/jellyfin-start.sh', 'scripts/jellyfin-make-media.sh', 'scripts/jellyfin.py']) {
    fs.copyFileSync(path.join(PKG, f), path.join(plug, path.basename(f)));
  }
  return { root, dir, scripts, config };
}

function loadConfig(file: string, env: Record<string, string> = {}) {
  const r = spawnSync(process.execPath, ['-e', 'process.stdout.write(JSON.stringify(require(process.argv[1])))', file], { encoding: 'utf8', env: { ...process.env, ...env } });
  assert.strictEqual(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
}

// A stand-in for the media server's API helper: each step written to LOG, its answer from the environment.
//   RUNNING   the server's version (12.4.0)     MADE      a backup's version (12.4.0.0)
//   FAIL      health | restore | keep-private   PRIVATE   what keep-private answers (kept)
const API = `jellyfin_py() { echo "py $1 \${3:-}" >> "$LOG" ; case "$1" in
  health) [ "\${FAIL:-}" = health ] && return 1 ; echo healthy ;;
  version) echo "\${RUNNING:-12.4.0}" ;;
  backup-version) echo "\${MADE-12.4.0.0}" ;;
  setup|web-config) echo "$1 done" ;;
  backup) mkdir -p server/data/backups && printf 'zip' > server/data/backups/jellyfin-backup-1.zip && echo /var/www/html/server/data/backups/jellyfin-backup-1.zip ;;
  restore) [ "\${FAIL:-}" = restore ] && { echo 'refused' >&2 ; return 1 ; } ; echo restored ;;
  keep-private) [ "\${FAIL:-}" = keep-private ] && { echo 'The media server: the answer was 401.' >&2 ; return 1 ; } ; echo "\${PRIVATE:-kept}" ;;
  user-add|user-del) echo "$1 $3" ;;
esac ; } ;`;

test('the builder makes the admin: no default users; the user tools make and delete the viewer account through the API', () => {
  const { root } = workspace('jellyfin');
  const r = bash(`${API} set_jellyfin_users ; echo "users=\${#users[@]}" ; add_jellyfin_users ; cancel_jellyfin_users`, { WORKSPACE_ROOT: root, doc_name: 'dev', PROJECT_NAME: 'jf1' });
  assert.strictEqual(r.status, 0, r.stderr);
  assert.match(r.stdout, /^users=0$/m);
  assert.match(r.calls, /^py user-add webship-viewer\npy user-del webship-viewer$/m);
});

test('the testing hook adds the step pack, the admin\'s password read at the run, the address and a first feature, once', () => {
  const { dir, scripts } = workspace('jellyfin');
  fs.mkdirSync(path.join(dir, '.webship-jellyfin'));
  fs.writeFileSync(path.join(dir, '.webship-jellyfin', 'admin-password'), 'password-of-the-test');
  const r = bash(`testing_configure_jellyfin ${dir}`, { WORKSPACE_SCRIPTS: scripts, PROJECT_NAME: 'jf1' });
  assert.strictEqual(r.status, 0, r.stderr + r.stdout);
  assert.strictEqual(JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')).devDependencies['@webship-js/jellyfin-steps'], '^2.0.0');
  assert.doesNotMatch(fs.readFileSync(path.join(dir, 'cucumber.js'), 'utf8'), /password-of-the-test/, 'the password is never written into cucumber.js');
  const config = loadConfig(path.join(dir, 'cucumber.js'), { JELLYFIN_ADMIN_PASSWORD: '' }).default;
  assert.ok(config.require.includes('node_modules/@webship-js/jellyfin-steps/tests/step-definitions/*.js'));
  assert.strictEqual(config.worldParameters.jellyfin.adminPassword, 'password-of-the-test', 'read from the project\'s file at the run');
  assert.strictEqual(config.worldParameters.jellyfin.adminUser, 'webship-admin');
  assert.strictEqual(config.worldParameters.launchUrl, 'https://jf1.ddev.site');
  assert.ok(fs.existsSync(path.join(dir, 'tests', 'features', 'site.feature')));
  const again = bash(`testing_configure_jellyfin ${dir}`, { WORKSPACE_SCRIPTS: scripts, PROJECT_NAME: 'jf1' });
  assert.doesNotMatch(again.stdout, /cucumber\.js:|package\.json:|site\.feature/, 'a second run adds nothing');
});

test('the testing hook leaves any other project alone', () => {
  const { dir, scripts } = workspace('drupal');
  const r = bash(`testing_configure_jellyfin ${dir}`, { WORKSPACE_SCRIPTS: scripts });
  assert.strictEqual(r.status, 0);
  assert.strictEqual(r.stdout, '');
});

test('a new project on DDEV: the line\'s image by digest, an admin password of its own (never shown), started, set up with every outside request off', () => {
  const { root, scripts, config } = workspace('drupal');
  const r = bash(`${API} jellyfin_build`, { WORKSPACE_SCRIPTS: scripts, WORKSPACE_CONFIG: config, WORKSPACE_ROOT: root, doc_name: 'dev', PROJECT_NAME: 'jf2', INSTALL: 'yes', LINE: '10.11.11' });
  assert.strictEqual(r.status, 0, r.stdout + r.stderr);
  const dir = path.join(root, 'dev', 'jf2');
  const own = path.join(dir, '.webship-jellyfin');
  assert.strictEqual(fs.statSync(own).mode & 0o777, 0o700);
  assert.strictEqual(fs.statSync(path.join(own, 'admin-password')).mode & 0o777, 0o600);
  const password = fs.readFileSync(path.join(own, 'admin-password'), 'utf8');
  assert.ok(password.length >= 20);
  assert.ok(!r.calls.includes(password) && !r.stdout.includes(password), 'the password is never on a command line or in the output');
  assert.strictEqual(fs.readFileSync(path.join(own, 'line'), 'utf8'), '10.11.11\n');
  assert.strictEqual(fs.readFileSync(path.join(own, 'web-client-outside-plugins'), 'utf8'), 'no\n', 'the setting, for the start script');
  for (const f of ['jellyfin-start.sh', 'jellyfin-make-media.sh']) assert.ok(fs.existsSync(path.join(own, f)), `${f} is in the project`);
  for (const d of ['server', 'cache', 'web', 'media']) assert.ok(fs.statSync(path.join(dir, d)).isDirectory(), `${d}/`);
  assert.strictEqual(fs.readFileSync(path.join(dir, '.ddev', '.env'), 'utf8'), `JELLYFIN_IMAGE=${IMAGE_10_11}\n`);
  assert.ok(fs.existsSync(path.join(dir, '.ddev', 'docker-compose.jellyfin.yaml')));
  // Started, then answered, then set up (its name). Its web client is written by its start script (the flag above): a
  // config.json from the image's own exists once the server ran.
  assert.match(r.calls, /ddev config --project-type=generic[\s\S]*ddev start -y\n[\s\S]*py health \n[\s\S]*py setup jf2$/m);
  assert.match(r.stdout, /nothing asks another site/);
});

test('an unproven line, a bad name or an unproven runtime stop the build before anything is made', () => {
  const { root, scripts, config } = workspace('drupal');
  for (const env of [{ LINE: '10.9.0' }, { PROJECT_NAME: 'Bad_Name' }] as Record<string, string>[]) {
    const r = bash('jellyfin_build', { WORKSPACE_SCRIPTS: scripts, WORKSPACE_CONFIG: config, WORKSPACE_ROOT: root, doc_name: 'dev', PROJECT_NAME: 'jf4', ...env });
    assert.strictEqual(r.status, 1, JSON.stringify(env));
    assert.doesNotMatch(r.calls, /drop_database|ddev config/);
  }
  const r = bash('runtime_of() { echo lando ; } ; jellyfin_build', { WORKSPACE_SCRIPTS: scripts, WORKSPACE_CONFIG: config, WORKSPACE_ROOT: root, doc_name: 'dev', PROJECT_NAME: 'jf4' });
  assert.match(r.stdout, /not proven for it yet/);
});

for (const rt of ['docker', 'podman']) {
  test(`on ${rt}: the official image as the stack, the server from the plugin's start script; never a ddev.site`, () => {
    const { root, scripts, config } = workspace('drupal');
    const stubs = `runtime_of() { echo ${rt} ; } ; rt_url() { echo http://127.0.0.1:8600 ; } ; rt_claim() { echo "rt_claim $*" >> "$LOG" ; } ; rt_stack() { echo "rt_stack $*" >> "$LOG" ; } ; rt_serve() { echo "rt_serve $*" >> "$LOG" ; } ; rt_web_build() { echo "rt_web_build $1: $(grep -v '^#' | tr '\\n' ' ')" >> "$LOG" ; } ;`;
    const r = bash(`${stubs} jellyfin_build`, { WORKSPACE_SCRIPTS: scripts, WORKSPACE_CONFIG: config, WORKSPACE_ROOT: root, doc_name: 'dev', PROJECT_NAME: 'jf5' });
    assert.strictEqual(r.status, 0, r.stdout + r.stderr);
    assert.match(r.calls, /^rt_claim jellyfin$/m);
    assert.match(r.calls, new RegExp(`^rt_stack image ${IMAGE.replace(/[.]/g, '\\.')}$`, 'm'));
    assert.match(r.calls, /^rt_web_build jellyfin: ENTRYPOINT \[\] $/m, 'the image\'s own entrypoint (the server) set aside for the stack\'s start');
    assert.match(r.calls, /^rt_serve 8096 exec sh \.\/\.webship-jellyfin\/jellyfin-start\.sh$/m);
    assert.match(r.stdout, /http:\/\/127\.0\.0\.1:8600/);
    assert.doesNotMatch(r.calls + r.stdout, /ddev\.site/);
  });
}

test('the setting: every Jellyfin project follows it, its flag at once and its config.json once the server has run', () => {
  const { root, scripts, config, dir } = workspace('jellyfin', 'web_client_outside_plugins: true\n');
  fs.mkdirSync(path.join(dir, '.webship-jellyfin'), { mode: 0o700 });
  fs.mkdirSync(path.join(dir, 'web'));
  fs.writeFileSync(path.join(dir, 'web', 'config.image.json'), JSON.stringify({ plugins: ['htmlAudioPlayer/plugin', 'chromecastPlayer/plugin', 'youtubePlayer/plugin', 'syncPlay/plugin'] }));
  // A second project that never ran: its flag only.
  const other = path.join(root, 'test', 'jf9');
  fs.mkdirSync(path.join(other, '.webship-jellyfin'), { recursive: true });
  const on = bash('jellyfin_web_config_all', { WORKSPACE_SCRIPTS: scripts, WORKSPACE_CONFIG: config, WORKSPACE_ROOT: root });
  assert.strictEqual(on.status, 0, on.stderr);
  assert.strictEqual(fs.readFileSync(path.join(dir, '.webship-jellyfin', 'web-client-outside-plugins'), 'utf8'), 'yes\n');
  assert.strictEqual(fs.readFileSync(path.join(other, '.webship-jellyfin', 'web-client-outside-plugins'), 'utf8'), 'yes\n');
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(dir, 'web', 'config.json'), 'utf8')).plugins.length, 4, 'turned on: the players are in');
  assert.match(on.stdout, /dev\/jf1:\n {2}The web client loads Google Cast/);
  fs.writeFileSync(path.join(config, 'plugin.jellyfin.settings.yml'), 'web_client_outside_plugins: false\n');
  bash('jellyfin_web_config_all', { WORKSPACE_SCRIPTS: scripts, WORKSPACE_CONFIG: config, WORKSPACE_ROOT: root });
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(dir, 'web', 'config.json'), 'utf8')).plugins, ['htmlAudioPlayer/plugin', 'syncPlay/plugin'], 'off: neither player');
  assert.strictEqual(fs.readFileSync(path.join(other, '.webship-jellyfin', 'web-client-outside-plugins'), 'utf8'), 'no\n');
  // No settings file at all: off.
  fs.rmSync(path.join(config, 'plugin.jellyfin.settings.yml'));
  assert.match(bash('jellyfin_outside_plugins', { WORKSPACE_SCRIPTS: scripts, WORKSPACE_CONFIG: config }).stdout, /^no$/m);
});

test('the start script makes the web client\'s config.json without the outside players by default, and stays valid JSON for both images\' lists', () => {
  // The two images' plugin lists as they ship (12.4 and 10.11.11 list the players before their last entry).
  const image = JSON.stringify({ plugins: ['playAccessValidation/plugin', 'youtubePlayer/plugin', 'chromecastPlayer/plugin', 'stillWatching/plugin', 'syncPlay/plugin'] }, null, 2);
  const dir = tmp('start');
  fs.writeFileSync(path.join(dir, 'config.image.json'), image);
  const r = spawnSync('sh', ['-c', `grep -v -e '"chromecastPlayer/plugin"' -e '"youtubePlayer/plugin"' config.image.json > config.json`], { cwd: dir, encoding: 'utf8' });
  assert.strictEqual(r.status, 0, r.stderr);
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(dir, 'config.json'), 'utf8')).plugins, ['playAccessValidation/plugin', 'stillWatching/plugin', 'syncPlay/plugin']);
});

test('Backup: the server\'s own backup, taken out of server/data/backups', () => {
  const dir = tmp('backup');
  fs.mkdirSync(path.join(dir, '.webship-jellyfin'));
  fs.writeFileSync(path.join(dir, '.webship-jellyfin', 'line'), '12.4\n');
  const r = bash(`${API} jellyfin_export_db backup.zip`, { CWD: dir });
  assert.strictEqual(r.status, 0, r.stderr + r.stdout);
  assert.match(r.calls, /^py backup $/m);
  assert.strictEqual(fs.readFileSync(path.join(dir, 'backup.zip'), 'utf8'), 'zip');
  assert.deepStrictEqual(fs.readdirSync(path.join(dir, 'server', 'data', 'backups')), [], 'nothing left in the server\'s backups');
});

function restoreDir() {
  const dir = tmp('restore');
  fs.mkdirSync(path.join(dir, '.webship-jellyfin'));
  fs.writeFileSync(path.join(dir, '.webship-jellyfin', 'line'), '12.4\n');
  fs.writeFileSync(path.join(dir, 'b.zip'), 'zip');
  return dir;
}
const steps = (calls: string) => calls.split('\n').filter(Boolean).map((l) => l.replace(/ \S*restore-\d+\.zip$/, ' <copy>').replace(/^py (\S+).*$/, '$1').replace(/^ddev (\S+).*$/, 'ddev $1'));

test('Restore, in order: the server answers, the backup\'s version, the copy, the restore, a stop and a start, the server answers, nothing asks the internet', () => {
  const dir = restoreDir();
  const r = bash(`${API} jellyfin_import_db b.zip`, { CWD: dir });
  assert.strictEqual(r.status, 0, r.stderr + r.stdout);
  assert.deepStrictEqual(steps(r.calls), ['health', 'backup-version', 'version', 'restore', 'ddev stop', 'ddev start', 'health', 'keep-private']);
  assert.match(r.calls, /^py restore \/var\/www\/html\/server\/data\/backups\/restore-\d+\.zip$/m, 'the copy, by its path in the container');
  assert.deepStrictEqual(fs.readdirSync(path.join(dir, 'server', 'data', 'backups')), [], 'the copy is gone once restored');
  assert.match(r.stdout, /is now b\.zip \(a backup of Jellyfin 12\.4\.0\); nothing asks the internet/);
  assert.doesNotMatch(r.calls, /--restore-archive/, 'the server\'s restore at its start is never used');
});

test('Restore of a backup that asked the internet: turned off again, and said', () => {
  const dir = restoreDir();
  const r = bash(`${API} jellyfin_import_db b.zip`, { CWD: dir, PRIVATE: 're-applied: the library Movies (Movie: TheMovieDb)' });
  assert.strictEqual(r.status, 0, r.stderr);
  assert.match(r.stdout, /The backup asked the internet; turned off again: the library Movies \(Movie: TheMovieDb\)\./);
});

test('Restore refuses, before anything is copied: a server that does not answer, a file that is no backup, another major version, a newer version', () => {
  for (const [env, said] of [
    [{ FAIL: 'health' }, /does not answer: start it first/],
    [{ MADE: '' }, /is not a backup of the media server/],
    [{ MADE: '10.11.11.0' }, /a backup of Jellyfin 10\.11\.11, another major version than this project's 12\.4\.0/],
    [{ MADE: '12.5.0.0' }, /a backup of Jellyfin 12\.5\.0, newer than this project's 12\.4\.0/],
  ] as [Record<string, string>, RegExp][]) {
    const dir = restoreDir();
    const r = bash(`${API} jellyfin_import_db b.zip`, { CWD: dir, ...env });
    assert.strictEqual(r.status, 1, JSON.stringify(env));
    assert.match(r.stderr, said);
    assert.match(r.stderr, /Nothing was changed/);
    assert.doesNotMatch(r.calls, /py restore|ddev stop/, `${JSON.stringify(env)}: nothing restored, nothing stopped`);
    assert.ok(!fs.existsSync(path.join(dir, 'server', 'data', 'backups')) || fs.readdirSync(path.join(dir, 'server', 'data', 'backups')).length === 0, 'nothing copied');
  }
  // An older backup of the same major goes in.
  assert.strictEqual(bash(`${API} jellyfin_import_db b.zip`, { CWD: restoreDir(), MADE: '12.3.1.0' }).status, 0);
});

test('Restore the server refuses: its copy removed, nothing stopped', () => {
  const dir = restoreDir();
  const r = bash(`${API} jellyfin_import_db b.zip`, { CWD: dir, FAIL: 'restore' });
  assert.strictEqual(r.status, 1);
  assert.doesNotMatch(r.calls, /ddev stop/);
  assert.deepStrictEqual(fs.readdirSync(path.join(dir, 'server', 'data', 'backups')), []);
});

test('Restore of a backup whose admin is not this project\'s: said, not hidden', () => {
  const r = bash(`${API} jellyfin_import_db b.zip`, { CWD: restoreDir(), FAIL: 'keep-private' });
  assert.strictEqual(r.status, 1);
  assert.match(r.stderr, /the accounts are the backup's/);
});

test('the first feature names no platform in the words of a step', () => {
  const lines = read('testing/site.feature').split('\n').filter((l) => /^\s*(Given|When|Then|And|But) /.test(l));
  assert.ok(lines.length >= 10);
  for (const s of lines) assert.doesNotMatch(s, /jellyfin/i, s);
});
