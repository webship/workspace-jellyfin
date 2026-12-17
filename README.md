<p align="center"><img src="https://raw.githubusercontent.com/webship/workspace-jellyfin/1.0.x/assets/logo.svg" alt="Jellyfin icon" width="96"></p>

# @webship.co/workspace-jellyfin

<!-- links:start -->
**Links:** [npm](https://www.npmjs.com/package/@webship.co/workspace-jellyfin) · [GitHub](https://github.com/webship/workspace-jellyfin) · [Issues](https://github.com/webship/workspace-jellyfin/issues) · [Releases](https://github.com/webship/workspace-jellyfin/releases) · [Docs](https://webship.co/docs/webship-workspace/1.0.x/plugins/jellyfin) · [Webship Workspace](https://webship.co/docs/webship-workspace/1.0.x)
<!-- links:end -->

Jellyfin for the [Webship Workspace](https://github.com/webship/workspace) dashboard: a builder that runs the Jellyfin
media server from its official image, with media of its own and every request to another site turned off; the
[media server's step pack](https://github.com/webship/jellyfin-steps) wired into the testing setup of such a project;
and its AI items — two agents, a skill, a command and two prompts for building and testing media servers — each listed
in the workspace folder of its kind.

- **The official image of a line, by digest:**

  | Line | Image |
  | --- | --- |
  | 12.4 (the default) | `docker.io/jellyfin/jellyfin@sha256:fea863d0cd9ec445985d9c75fc6ed64e38a1d2766cf0c250a33d553f4fc1b771` |
  | 10.11.11 (`--line 10.11.11`) | `docker.io/jellyfin/jellyfin@sha256:aefb67e6a7ff1debdd154a78a7bbb780fd0c873d8639210a7f6a2016ad2b35db` |

  It runs as the project's own user, the server as its main process, so a stop reaches it.
- **Media of its own,** made at its first start by the image's own ffmpeg from its built-in generators (nothing is
  downloaded and nothing ships): the movies "Webship Colour Bars (2026)" and "Webship Test Circles (2026)" (10 s test
  patterns with a tone) and the album "Webship Tones" by "Webship" (three 8 s tagged tones), 1.3 MB in all.
- **Its admin,** `webship-admin`, made through the server's setup wizard with a password the builder makes into
  `.webship-jellyfin/admin-password` (0600), never on a command line or in the output.
- **Nothing asks another site,** turned off before the first scan: see [What it turns off](#what-it-turns-off).
- **Memory:** on DDEV the container is capped at 1 GB. **Off DDEV (Docker Compose, Podman, Kubernetes) the plugin does
  not cap the container itself yet**: the core's runtime layer has no way for a plugin to set it
  ([webship/workspace#1044](https://github.com/webship/workspace/issues/1044)). Measured: about 180 MiB idle, a peak of
  377 MiB through the step pack's suite on 12.4 (354 MiB on 10.11.11).
- **Its backups** are the plugin's to make and restore, with the server's own: see [Its backups](#its-backups).

The workspace is container-based (DDEV by default): a project is a row like any other, so the row menus the core draws
(start, stop, launch, backup, restore, clone, remove, tests) work on it. It needs Webship Workspace 1.0.42 or newer,
the core with the database hook (webship/workspace#937), and says so on an older one before it makes anything.

## Licence of the media server

Jellyfin is GPL-2.0, its web client too, and the image's ffmpeg (jellyfin-ffmpeg) is a GPL build. This plugin only
pulls the official image (it never redistributes it) and carries no code of Jellyfin.

## Install

```bash
cd ~/workspace
bash core/scripts/plugins.sh --require jellyfin --with-needs     # npm install into the dashboard
bash core/scripts/plugins.sh --activate jellyfin --with-needs    # plugins.jellyfin in settings.yml
bash core/scripts/plugins.sh --install jellyfin                  # the builder, functions, args, AI items, its settings file
bash core/scripts/plugins.sh --configure jellyfin                # its one setting: web_client_outside_plugins
```

Or the same steps with the core's command line, from the workspace: `webship-workspace plugin require jellyfin --with-needs`, then `plugin activate`, `plugin install` (and `plugin configure`) with the same name.

The same four steps are buttons on the dashboard's **Settings → Plugins** page.

| What | Lands in |
| --- | --- |
| `cmd-jellyfin-project.sh` | every active sites folder: `dev/`, `test/`, `sandboxes/`, `demos/` |
| The agents `jellyfin-builder`, `jellyfin-tester` | `ai-agents/` |
| The skill `jellyfin-scenarios` | `ai-skills/` |
| The command `/jellyfin-test` | `ai-commands/` |
| The prompts `jellyfin-build-and-test`, `jellyfin-scenarios-for-a-project` | `ai-prompts/` |
| `plugin.jellyfin.settings.yml` | `core/config/` |

## What it needs

A workspace starts empty, so the manifest says what else this plugin needs (`needs`):

- one sites folder, for the builder: `dev`, `test`, `sandboxes`, `demos` (`dev` is the one added when none is there).
- `ai-agents`, `ai-skills`, `ai-commands` and `ai-prompts`: the AI folders its items are placed in.

Everything the server does runs in its own container, through the container tool the workspace already needs. The
builder's own requests to the server (its setup, a backup, a restore) are sent from the machine with Python
(`jellyfin.py`), the passwords read from their files inside Python, never on a command line.

## What the package holds

| Path | What it is |
| --- | --- |
| `commands/cmd-jellyfin-project.sh` | The builder, in the Build list as **Jellyfin (media server)** |
| `scripts/functions/fun-jellyfin.sh` | The bash functions behind it; the names the core's tools look for (`set_jellyfin_users`, `add_jellyfin_users`, `cancel_jellyfin_users`, `testing_configure_jellyfin`) and the database hook (`jellyfin_is_project`, `jellyfin_export_db`, `jellyfin_import_db`, `jellyfin_db_extension`) |
| `scripts/args/arg-jellyfin.sh` | Its argparse; the Build form draws the builder's flags from it |
| `scripts/docker-compose.jellyfin.yaml` | On DDEV, the server's service (1 GB), copied into the project's `.ddev/` |
| `scripts/jellyfin-start.sh` | The server's start in its container: the media made once, the web client copied once per image with the project's `config.json`, then the server |
| `scripts/jellyfin-make-media.sh` | The media, from the image's ffmpeg |
| `scripts/jellyfin.py` | The media server's API, one step at a time: setup, keeping it private, backup, restore, accounts |
| `scripts/jellyfin-web-config.sh` | Every Jellyfin project's web client as the setting says |
| `config/plugin.jellyfin.settings.yml` | The settings file's template: `web_client_outside_plugins: false` |
| `testing/site.feature` | The first feature a project gets when testing is set up |
| `ai/` | The agents, the skill, the command and the prompts |
| `src/index.ts` | `register(api)`: what the assistant is told about Jellyfin here, and the setting followed |
| `features/jellyfin.feature`, `features/jellyfin-runtimes.feature` | Scenarios for the dashboard's own browser suite |

## Users and roles

None yet: the plugin makes no test account today.

More roles: planned (`admin`, `viewer`).

Roles as Jellyfin documents them: https://jellyfin.org/docs/general/server/users/adding-managing-users

## The commands

### Build and serve

```bash
cd ~/workspace/dev
bash cmd-jellyfin-project.sh media1 --install                       # 12.4
bash cmd-jellyfin-project.sh media1 --install --line 10.11.11
bash cmd-jellyfin-project.sh media1 --install --runtime docker --launch
```

| Flag | What it does |
| --- | --- |
| `--line 12.4` / `--line 10.11.11` | The line of Jellyfin: its official image, by digest |
| `--install` | Starts it, makes its media, runs its setup (the admin, both libraries, every outside request off), scans |
| `--runtime ddev` / `docker` / `podman` / `kubernetes` | The container runtime |
| `--launch` | Opens its address in a browser |

`--install` adds the two libraries (Movies, Music) **without a scan, then scans both once**, and waits for the scan:
a library added while another library's scan runs is not scanned, and stays empty until the next scan (the reason the
music stayed unlisted in the exploration).

The project's folder: `server/` (the server's data, its configuration in `server/config/` and its log in
`server/log/`, all kept with the project, never in the container; its backups in `server/data/backups/`), `cache/`, `web/` (the web
client, copied from the image once per image: 61 MB a project, as the server serves a link's path rather than the
file it points to; with the project's `config.json`), `media/`, and
`.webship-jellyfin/` (0700): `admin-password` (0600), `line`, the start and media scripts, and
`web-client-outside-plugins` (the setting, read at each start). Read the admin's password from its file when you need
it, and never paste it anywhere else.

### What it turns off

Jellyfin reaches out to other sites by default. Before the first scan the builder turns every such request off, so
not one goes out:

- **metadata and artwork:** every library has no metadata downloader (TheMovieDb, The Open Movie Database,
  MusicBrainz, TheAudioDB) and only the image fetchers that read the media itself (Embedded Image Extractor, Screen
  Grabber, Image Extractor);
- **the plugin repository:** emptied, and the "Update Plugins" task (and TheMovieDb's "Refresh upcoming and missing
  episodes") has no trigger;
- **remote access:** off in the setup wizard;
- **the web client's players that load a script from another site:** Google Cast's sender (`chromecastPlayer`, from
  www.gstatic.com, as an item's page opens) and YouTube's player (`youtubePlayer`, for trailers), unless the setting
  below turns them on.

The step pack's `Then the media server should have sent no request outside its address` checks this default.

**For real media with metadata,** turn the downloaders on per library: the dashboard's Libraries, the library's
"Manage library", then tick the metadata downloaders and image fetchers you want. The plugin repository comes back
under Plugins, Manage Repositories. A restore turns them off again (below).

#### The setting: Google Cast and YouTube

`core/config/plugin.jellyfin.settings.yml`:

```yaml
web_client_outside_plugins: false    # true: the web client loads Google Cast's sender and YouTube's player
```

Change it on the plugin's page in **Settings**, or in the file, or with `bash core/scripts/plugins.sh --configure jellyfin`.
Turned on, the web client loads Google Cast's sender from www.gstatic.com and YouTube's player from youtube.com, so a
person can cast to a TV and play trailers. Every Jellyfin project of the workspace follows a change at once while the
dashboard runs (the server serves its `config.json` as it is: no restart); when the dashboard is not running, run
`bash core/scripts/plugins/jellyfin/jellyfin-web-config.sh`, or start the project again.

### Its backups

The row's Backup asks the server for its own backup (`POST /Backup/Create`: its database, metadata and subtitles) and
moves the `.zip` out of `server/data/backups/` beside the archive. The row's Restore, in this order:

1. the server must answer (start it first);
2. the backup's version (its `manifest.json`): **a backup of another major version is refused, and so is one newer
   than the server**, each with its reason, before anything is changed; an older backup of the same major goes in;
3. the backup goes where the server keeps its own, and **the running server restores it** (`POST /Backup/Restore`; it
   restarts itself), waited for: the session that asked for it is refused once it took place;
4. the project is stopped and started, so the server loads all the backup holds. **The reason:** the server's own
   restart after a restore happens in its process, and keeps the library options it had loaded: the restored
   `options.xml` files are on disk, but the server still answers, and would scan, with the old ones until its next
   real start;
5. **nothing asks the internet,** in the server and in its files (each library's `options.xml` is read on disk too):
   what a backup brings back is turned off again, and said. A backup brings back the triggers of "Update Plugins" and
   TheMovieDb's task as the server keeps them, and any downloader or repository it held.

The server's own restore at its start (`--restore-archive`) is never used: on a server that has not run once, it fails
("no such table"). A restore brings the backup's accounts: when its admin's password is not this project's, the
restore says so.

### Test a project

```bash
bash cmd-tools-testing.sh media1          # webship-js, the step pack, the admin's password read at the run, a first feature
bash cmd-tools-testing.sh media1 --run
```

The testing setup adds `@webship-js/jellyfin-steps` ^2.0.0, its step definitions, the admin's name and password
(`JELLYFIN_ADMIN_PASSWORD`, or read at the run from the project's `admin-password`; never written into `cucumber.js`),
the project's address and a first feature. A scenario reads:

```gherkin
Feature: Watching
  Scenario: A movie plays, and nothing is asked of another site
    Given I am signed in to the media server as its admin
    When I open the item "Webship Colour Bars (2026)" on the media server
    And I press play on the media server
    Then the media server should be playing the video "Webship Colour Bars (2026)"
    When I stop playback on the media server
    Then the media server should have sent no request outside its address
```

### Runtimes

| Runtime | The address | Proven with this builder |
| --- | --- | --- |
| DDEV (the default) | `https://<name>.ddev.site` | Yes: built in 39 s; a stop and a start, nothing comes back; the step pack 8/8; a backup restored (an account back, a downloader the backup held turned off again); the server capped at 1 GB before and after |
| Docker Compose (`--runtime docker`) | `http://127.0.0.1:<port>` | Yes: the same; a stop in 0.6 s (the container capped by hand, 1 GB) |
| Podman (`--runtime podman`) | `http://127.0.0.1:<port>` | Yes: the same; a stop in 0.7 s (the container capped by hand, 1 GB) |
| Kubernetes (`--runtime kubernetes`) | `http://<node address>:<NodePort>` | Yes (kind): the same, the pod made again by its limit's rollout; a stop in 0.1 s (the pod limited by hand, 1 GiB) |

Each proof built 12.4 with `--install` (on core 1.0.58). Off DDEV the proofs capped the containers by hand
(`docker update` / `podman update --memory 1g`, `mem_limit` in the project's `compose.yaml`, a 1 GiB limit on the
Kubernetes deployment), as the plugin cannot yet ([webship/workspace#1044](https://github.com/webship/workspace/issues/1044)).

Off DDEV, the stack's image runs with no entrypoint: Jellyfin's image has the server itself as its ENTRYPOINT, which
would be handed the stack's own start command as its arguments. The plugin sets it aside (`ENTRYPOINT []` through
`rt_web_build`) until the stack sets its own ([webship/workspace#1051](https://github.com/webship/workspace/issues/1051)).

Lando and Docksal are runtimes of the workspace too, not proven with this builder yet: it says so and stops, before
anything is made.

### Accounts

`cmd-tools-add-users.sh <name> jellyfin` makes the account `webship-viewer` through the server's API, its password in
`.webship-jellyfin/webship-viewer-password` (0600), never shown; `cmd-tools-cancel-users.sh <name> jellyfin` deletes
it. The step pack makes the accounts a scenario needs, and deletes them.

## The AI items

| Item | Kind | What it is for |
| --- | --- | --- |
| `jellyfin-builder` | agent | Builds and fixes media servers: the server, its media, keeping it private, its backups |
| `jellyfin-tester` | agent | Writes and runs scenarios with the step pack |
| `jellyfin-scenarios` | skill | The step pack's phrases, the rules that keep a suite green, three example features |
| `/jellyfin-test <project>` | command | Sets the pack up when missing, matches every step, runs, reports |
| `jellyfin-build-and-test` | prompt | Builds a media server and proves it |
| `jellyfin-scenarios-for-a-project` | prompt | Writes and runs scenarios for what a person watches, listens to and keeps |

Every item says the workspace is container-based (DDEV by default), and the agents and the skill send the reader to
the book *Automated Functional Testing Recipes* first.

## Develop it

```bash
npm install
npm test        # builds, then the unit tests: the manifest, the scripts, the setting, the AI items, the needs
npm run lint    # the TypeScript compiler, no output
```

CI runs the same on Node.js 24 and 26, checks that every shell script parses, and runs the plugin's webship-js
features against a dashboard with the plugin installed (`featuresSite`:
`cmd-jellyfin-project.sh ci-jellyfin --install --runtime docker`).

## Sponsor

Webship-js, its step packs, Webship Workspace and its plugins are free and open source. If they help your team, please [sponsor Webship](https://webship.co/sponsor). Sponsorship keeps them working with every new release of the platforms they test.

## License

ISC (see `LICENSE`). The package carries no code of Jellyfin: the builder pulls the official image.

## Logo

The logo is Simple Icons' Jellyfin icon (`icons/jellyfin.svg` of simple-icons 16.39.0, CC0-1.0), in the colour the
set lists for it (`#00A4DC`); its path is unmodified. It names the media server the plugin runs. It is not covered by
this package's licence.

## Languages

The strings this plugin draws are in `i18n/en.json`, written from the sources by the core's extractor, and translated in `i18n/ar.json`, which the manifest's `translations` ships. On a dashboard drawn in Arabic the plugin's menus, pages and settings labels are in Arabic; an older dashboard shows the English text.

After changing a text a person reads, run `WORKSPACE_APP=<core>/core/workspace-app npm run i18n` and add its translation to each catalog: `npm test` fails on a string that is not in the catalogs.
