/**
 * Jellyfin for Webship Workspace: a plugin for the Jellyfin media server.
 *
 * What the package carries is placed by the installer from the manifest: the builder in the sites folders, its
 * functions, argparse and machine files (the project's compose service on DDEV, the server's start script and the
 * media script it runs with the image's own ffmpeg, the API helper, the web client's config script, a first feature)
 * under core/scripts/plugins/jellyfin/, its AI items (ai/) in the AI folders, and its settings file
 * (core/config/plugin.jellyfin.settings.yml). The builder runs the official image of a line by digest, with every
 * request to another site turned off before its first scan; its backups are the plugin's to make and restore (the
 * core's database hook). The step pack (@webship-js/jellyfin-steps) goes into the testing setup of such a project with
 * the core's `cmd-tools-testing.sh <project>`.
 *
 * register() tells the assistant about it, and follows the plugin's setting web_client_outside_plugins: when its
 * settings file changes, every Jellyfin project's web client is written again at once (jellyfin-web-config.sh).
 *
 * Everything the dashboard is asked for goes through `api`; this package requires nothing from the dashboard's own
 * files, so it can be installed from npm and removed without a trace.
 */

import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import type { PluginApi } from '@webship.co/workspace-plugin-api';

/** The plugin's name, which its functions are named after. */
export const PLATFORM = 'jellyfin';

/** The commands the installer places in every sites folder. */
export const COMMANDS = ['cmd-jellyfin-project.sh'];

/** The agents the installer places in the AI Agents folder. */
export const AGENTS = ['jellyfin-builder', 'jellyfin-tester'];

/** The skill the installer places in the AI Skills folder (a folder each, with its SKILL.md). */
export const SKILLS = ['jellyfin-scenarios'];

/** The slash command the installer places in the AI Commands folder. */
export const AI_COMMANDS = ['jellyfin-test'];

/** The prompts the installer places in the AI Prompts folder: whole launch commands for a new session. */
export const PROMPTS = ['jellyfin-build-and-test', 'jellyfin-scenarios-for-a-project'];

/** The setting that lets the web client load Google Cast's sender and YouTube's player from their sites. */
export const OUTSIDE_SETTING = 'web_client_outside_plugins';

/** What the assistant is told about Jellyfin in this workspace. */
export function assistantContext(): string {
  return [
    'Jellyfin (a plugin, @webship.co/workspace-jellyfin): its builder runs the Jellyfin media server from its official image by digest,',
    'with `bash cmd-jellyfin-project.sh <name> --install` from a sites folder (dev, test, sandboxes, demos), at https://<name>.ddev.site: 12.4 by',
    'default, or `--line 10.11.11`; its admin webship-admin, its password in <project>/.webship-jellyfin/admin-password. Its first start makes',
    'media of its own with the image\'s ffmpeg (two test-pattern movies, an album of tones). Every request to another site is off before its',
    'first scan: no metadata or artwork downloader, no plugin repository, remote access off, and the web client without Google Cast\'s and',
    `YouTube's players unless the plugin's setting ${OUTSIDE_SETTING} is true (Settings, on the plugin's page). The row's Backup and Restore`,
    'use the server\'s own backups (the core\'s database hook): a restore is refused for a newer or another major version, and checked to ask the',
    'internet for nothing. `--runtime docker`, `podman` or `kubernetes` builds it on Docker Compose, Podman or a Kubernetes cluster instead.',
    '`bash cmd-tools-testing.sh <name>` sets up webship-js with the step pack @webship-js/jellyfin-steps on such a project: its steps sign in,',
    'browse, play a movie or a track and check it plays, search, keep favorites, make API keys, check that nothing is asked of another site,',
    'and undo what a scenario made.',
    `For building or fixing a Jellyfin project, hand over to the agent \`${AGENTS[0]}\`; for testing one, to \`${AGENTS[1]}\`.`,
    `The plugin also places the skill ${SKILLS.map((a) => `\`${a}\``).join(', ')} (the step pack's phrases) in ai-skills/,`,
    `the command ${AI_COMMANDS.map((a) => `\`/${a} <project>\``).join(', ')} in ai-commands/ and the prompts ${PROMPTS.map((a) => `\`${a}\``).join(' and ')} in ai-prompts/.`,
    'Never print or paste a password, a session token or an API key.',
  ].join(' ');
}

/** The value of the setting in a settings file's text: true only when it says so. */
export function outsideSetting(text: string): boolean {
  const m = /^web_client_outside_plugins:[ \t]*([A-Za-z]+)/m.exec(text || '');
  return !!m && /^(true|yes|on)$/i.test(m[1]);
}

/** The script that writes every Jellyfin project's web client as the setting says, from the settings file's place. */
export function webConfigScript(settingsFile: string): string {
  // core/config/plugin.jellyfin.settings.yml -> core/scripts/plugins/jellyfin/jellyfin-web-config.sh
  return path.join(path.dirname(settingsFile), '..', 'scripts', 'plugins', PLATFORM, 'jellyfin-web-config.sh');
}

/**
 * Follow the settings file: when the setting changes, run the script (stdin closed; one run at a time, the last change
 * wins). Returns a function that stops following.
 */
export function followSetting(settingsFile: string, run: (script: string) => Promise<number> = runScript, wait = 500): () => void {
  const read = () => { try { return outsideSetting(fs.readFileSync(settingsFile, 'utf8')); } catch { return false; } };
  let last = read();
  let timer: NodeJS.Timeout | null = null;
  let running = false;
  let again = false;
  const apply = async () => {
    if (running) { again = true; return; }
    const now = read();
    if (now === last) return;
    running = true;
    last = now;
    try { await run(webConfigScript(settingsFile)); } finally {
      running = false;
      if (again) { again = false; void apply(); }
    }
  };
  // The folder is watched, not the file: an editor or a settings save replaces the file, which ends a watch on it.
  let watcher: fs.FSWatcher | null = null;
  try {
    watcher = fs.watch(path.dirname(settingsFile), (_event, name) => {
      if (name && String(name) !== path.basename(settingsFile)) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => { void apply(); }, wait);
    });
    // The dashboard's server keeps its process alive; the watch never does on its own.
    watcher.unref();
  } catch { /* no folder yet: the setting is read at the next start of each project */ }
  return () => { if (timer) clearTimeout(timer); if (watcher) watcher.close(); };
}

/** Run a script with bash, its input closed, its output to the dashboard's log. */
function runScript(script: string): Promise<number> {
  return new Promise((resolve) => {
    if (!fs.existsSync(script)) { resolve(127); return; }
    const child = spawn('bash', [script], { stdio: ['ignore', 'pipe', 'pipe'] });
    child.stdout.on('data', (d) => process.stdout.write(`[jellyfin] ${d}`));
    child.stderr.on('data', (d) => process.stderr.write(`[jellyfin] ${d}`));
    child.on('close', (code) => resolve(code ?? 1));
    child.on('error', () => resolve(1));
  });
}

export function register(api: PluginApi): void {
  api.addAssistantContext(assistantContext);
  // api.settings.file is the file's name under the workspace's config folder.
  followSetting(path.join(api.lib.CONFIG_DIR, api.settings.file));
}
