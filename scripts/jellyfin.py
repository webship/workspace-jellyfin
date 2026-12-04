#!/usr/bin/env python3
"""The media server's API, one step at a time, for the Jellyfin plugin's functions (fun-jellyfin.sh).

    python3 jellyfin.py <step> <project folder> <address> [<argument>]

Every password is read here, from the project's own files (.webship-jellyfin/admin-password, viewer-password: 0600),
never from a command line, and never printed; nor is a session's token. Each step prints what it did, in words, and
exits 0, or says why not and exits 1.

Steps:
  health            the server answers /health ("Healthy")
  version           the server's version (from /System/Info/Public), e.g. 12.4.0
  setup <name>      the first start: the setup wizard (remote access off), the server's name, then keep-private
                    (below), both libraries (no scan), and one scan of both, waited for
  keep-private      every outside request off: the plugin repository emptied, the tasks that would ask the internet
                    without a trigger, every library with no metadata downloader and only the image fetchers that
                    read the media; prints what it had to turn off again ("re-applied: …") or "kept"
  check-private     the same, read only: exits 1 and names what asks the internet
  web-config <yes|no>
                    the web client's config.json (web/config.json) from the image's own (web/config.image.json):
                    without the players that load a script from another site (no), or with them (yes)
  backup            a backup of the server's own (database, metadata, subtitles): prints its path in the container
  restore <path>    the restore of a backup at a path in the container, waited for: the server restarts itself, and
                    answers again
  backup-version <zip>
                    the server version a backup was made by (its manifest.json)
  user-add <name>   an account with a new random password, kept in .webship-jellyfin/<name>-password (0600)
  user-del <name>   the account deleted, and its password file
"""
import json
import os
import secrets
import ssl
import sys
import time
import urllib.error
import urllib.request
import zipfile
import xml.etree.ElementTree as ElementTree

OWN = '.webship-jellyfin'
ADMIN = 'webship-admin'
CLIENT = 'MediaBrowser Client="webship-workspace", Device="workspace", DeviceId="webship-workspace-jellyfin", Version="1.0.0"'
# The image fetchers that read the media itself, on the server (every other one asks a site on the internet).
LOCAL_IMAGES = ['Embedded Image Extractor', 'Screen Grabber', 'Image Extractor']
# The scheduled tasks that would ask the internet: plugin updates, upcoming episodes from TheMovieDb.
OUTSIDE_TASKS = ['PluginUpdates', 'TmdbRefreshUpcomingEpisodes']
# The web client's players that load a script from another site: Google Cast's sender, YouTube's player.
OUTSIDE_PLAYERS = ['chromecastPlayer/plugin', 'youtubePlayer/plugin']
# The libraries of the project, over the media the plugin makes (media/ in the project, /var/www/html/media in it).
LIBRARIES = [
    ('Movies', 'movies', '/var/www/html/media/Movies'),
    ('Music', 'music', '/var/www/html/media/Music'),
]


class Refused(Exception):
    pass


def secret(project, name):
    path = os.path.join(project, OWN, name)
    with open(path) as f:
        return f.read().strip()


class Server:
    def __init__(self, project, url):
        self.project, self.url, self.token = project, url.rstrip('/'), None
        self.ctx = ssl._create_unverified_context()

    def call(self, method, path, body=None, auth=True, raw=False):
        headers = {'Content-Type': 'application/json', 'Authorization': CLIENT}
        if auth:
            headers['Authorization'] = f'{CLIENT}, Token="{self.sign_in()}"'
        req = urllib.request.Request(self.url + path, method=method, headers=headers,
                                     data=json.dumps(body).encode() if body is not None else None)
        try:
            with urllib.request.urlopen(req, context=self.ctx, timeout=120) as a:
                data = a.read()
        except urllib.error.HTTPError as e:
            raise Refused(f'the media server answered {method} {path.split("?")[0]} with {e.code}')
        except (urllib.error.URLError, OSError) as e:
            raise Refused(f'the media server did not answer {method} {path.split("?")[0]} ({getattr(e, "reason", e)})')
        if raw:
            return data
        return json.loads(data) if data[:1] in (b'{', b'[') else None

    def sign_in(self):
        if self.token is None:
            self.token = ''
            a = self.call('POST', '/Users/AuthenticateByName', {'Username': ADMIN, 'Pw': secret(self.project, 'admin-password')}, auth=False)
            self.token = a['AccessToken']
        return self.token

    def sign_out(self):
        if self.token:
            try:
                self.call('POST', '/Sessions/Logout')
            except Refused:
                pass
            self.token = None


def kinds(server, ctype):
    """Every kind of item a library of this type holds, with no metadata downloader and only local image fetchers."""
    options = server.call('GET', f'/Libraries/AvailableOptions?libraryContentType={ctype}&isNewLibrary=true')
    out = []
    for t in options.get('TypeOptions', []):
        local = [f['Name'] for f in t.get('ImageFetchers', []) if f['Name'] in LOCAL_IMAGES]
        out.append({'Type': t['Type'], 'MetadataFetchers': [], 'MetadataFetcherOrder': [], 'ImageFetchers': local, 'ImageFetcherOrder': local})
    return out


def asks_outside(server, lib):
    """What a library would ask the internet for: [] when nothing."""
    ctype = lib.get('CollectionType') or ''
    options = server.call('GET', f'/Libraries/AvailableOptions?libraryContentType={ctype}&isNewLibrary=false')
    own = (lib.get('LibraryOptions') or {}).get('TypeOptions') or []
    asks = []
    for t in options.get('TypeOptions', []):
        mine = next((o for o in own if o.get('Type') == t['Type']), None)
        if mine is None:
            asks.append(f"{t['Type']}: the server's defaults")
            continue
        asks += [f"{t['Type']}: {f}" for f in mine.get('MetadataFetchers') or []]
        asks += [f"{t['Type']}: {f}" for f in mine.get('ImageFetchers') or [] if f not in LOCAL_IMAGES]
    return asks


def on_disk(project, name):
    """What a library's options file on disk (server/root/default/<name>/options.xml) would ask the internet for: the
    server reads it at its start, so a restore that wrote it is seen here before the server loads it."""
    path = os.path.join(project, 'server', 'root', 'default', name, 'options.xml')
    try:
        root = ElementTree.parse(path).getroot()
    except (OSError, ElementTree.ParseError):
        return []
    asks = []
    for t in root.findall('./TypeOptions/TypeOptions'):
        kind = t.findtext('Type') or '?'
        asks += [f'{kind}: {e.text} (on disk)' for e in t.findall('./MetadataFetchers/string')]
        asks += [f'{kind}: {e.text} (on disk)' for e in t.findall('./ImageFetchers/string') if e.text not in LOCAL_IMAGES]
    return asks


def private_state(server):
    """What asks the internet now, or will at the server's next start: repositories, task triggers, libraries."""
    found = []
    repos = server.call('GET', '/Repositories') or []
    if repos:
        found.append('plugin repositories: ' + ', '.join(r.get('Name', '?') for r in repos))
    for t in server.call('GET', '/ScheduledTasks?isHidden=false') or []:
        if t.get('Key') in OUTSIDE_TASKS and t.get('Triggers'):
            found.append(f"the task {t.get('Name')}")
    for lib in server.call('GET', '/Library/VirtualFolders') or []:
        asks = asks_outside(server, lib) + on_disk(server.project, lib['Name'])
        if asks:
            found.append(f"the library {lib['Name']} ({'; '.join(asks)})")
    return found


def keep_private(server):
    found = private_state(server)
    server.call('POST', '/Repositories', [])
    for t in server.call('GET', '/ScheduledTasks?isHidden=false') or []:
        if t.get('Key') in OUTSIDE_TASKS and t.get('Triggers'):
            server.call('POST', f"/ScheduledTasks/{t['Id']}/Triggers", [])
    for lib in server.call('GET', '/Library/VirtualFolders') or []:
        if asks_outside(server, lib) or on_disk(server.project, lib['Name']):
            # Written through the server: its options in memory and its file on disk alike.
            options = dict(lib.get('LibraryOptions') or {})
            options['TypeOptions'] = kinds(server, lib.get('CollectionType') or '')
            server.call('POST', '/Library/VirtualFolders/LibraryOptions', {'Id': lib['ItemId'], 'LibraryOptions': options})
    left = private_state(server)
    if left:
        raise Refused('these still ask the internet: ' + '; '.join(left))
    return found


def scan(server):
    """One scan of every library, waited for (up to 10 minutes)."""
    server.call('POST', '/Library/Refresh')
    end, seen = time.time() + 600, False
    while time.time() < end:
        time.sleep(2)
        task = next((t for t in server.call('GET', '/ScheduledTasks?isHidden=false') or [] if t.get('Key') == 'RefreshLibrary'), None)
        running = bool(task) and task.get('State') != 'Idle'
        seen = seen or running
        if not running and (seen or time.time() > end - 590):
            return
    raise Refused('the scan of the libraries did not end within 10 minutes')


def setup(server, name):
    info = server.call('GET', '/System/Info/Public', auth=False)
    if not info.get('StartupWizardCompleted'):
        server.call('POST', '/Startup/Configuration', {'UICulture': 'en-US', 'MetadataCountryCode': 'US', 'PreferredMetadataLanguage': 'en'}, auth=False)
        server.call('GET', '/Startup/User', auth=False)
        server.call('POST', '/Startup/User', {'Name': ADMIN, 'Password': secret(server.project, 'admin-password')}, auth=False)
        server.call('POST', '/Startup/RemoteAccess', {'EnableRemoteAccess': False, 'EnableAutomaticPortMapping': False}, auth=False)
        server.call('POST', '/Startup/Complete', auth=False)
        print(f'The setup wizard is done: the admin {ADMIN}, remote access off.')
    conf = server.call('GET', '/System/Configuration')
    if conf.get('ServerName') != name:
        conf['ServerName'] = name
        server.call('POST', '/System/Configuration', conf)
    keep_private(server)
    have = [f['Name'] for f in server.call('GET', '/Library/VirtualFolders') or []]
    for lib, ctype, path in LIBRARIES:
        if lib in have:
            continue
        options = {'EnableRealtimeMonitor': False, 'EnableLUFSScan': False, 'MetadataSavers': [], 'TypeOptions': kinds(server, ctype), 'PathInfos': [{'Path': path}]}
        # Added without a scan: a library added while another one's scan runs is not scanned. One scan, below.
        server.call('POST', f'/Library/VirtualFolders?name={lib}&collectionType={ctype}&refreshLibrary=false', {'LibraryOptions': options})
    scan(server)
    left = private_state(server)
    if left:
        raise Refused('these ask the internet: ' + '; '.join(left))
    items = server.call('GET', '/Items?Recursive=true&IncludeItemTypes=Movie,Audio') or {}
    print(f"The libraries Movies and Music are scanned: {items.get('TotalRecordCount', 0)} items; nothing asks the internet.")


def web_config(project, outside):
    web = os.path.join(project, 'web')
    with open(os.path.join(web, 'config.image.json')) as f:
        config = json.load(f)
    if outside != 'yes':
        config['plugins'] = [p for p in config.get('plugins', []) if p not in OUTSIDE_PLAYERS]
    tmp = os.path.join(web, '.config.json.new')
    with open(tmp, 'w') as f:
        json.dump(config, f, indent=2)
        f.write('\n')
    os.replace(tmp, os.path.join(web, 'config.json'))
    print('The web client loads Google Cast\'s sender and YouTube\'s player from their sites.' if outside == 'yes'
          else 'The web client loads nothing from another site (no Google Cast, no YouTube).')


def restored(server, down_within=180, up_within=300):
    """Wait for a restore to take place, then for the server to answer again. The session that asked for it was made
    after the backup, so the restored server refuses it: until then (an answer to it), the old server still runs."""
    end = time.time() + down_within
    while True:
        try:
            server.call('GET', '/System/Info')
        except Refused:
            break
        if time.time() > end:
            raise Refused(f'the restore did not take place within {down_within} s')
        time.sleep(1)
    end = time.time() + up_within
    while time.time() < end:
        try:
            if server.call('GET', '/health', auth=False, raw=True).decode().strip() == 'Healthy':
                return
        except Refused:
            pass
        time.sleep(2)
    raise Refused(f'the server did not answer within {up_within} s of the restore')


def backup_version(path):
    try:
        with zipfile.ZipFile(path) as z:
            return json.loads(z.read('manifest.json')).get('ServerVersion', '')
    except (zipfile.BadZipFile, KeyError, OSError, ValueError):
        return ''


def main(argv):
    step, project = argv[1], argv[2]
    url = argv[3] if len(argv) > 3 else ''
    arg = argv[4] if len(argv) > 4 else ''
    if step == 'web-config':
        web_config(project, url)
        return
    if step == 'backup-version':
        print(backup_version(url))
        return
    server = Server(project, url)
    try:
        if step == 'health':
            status = server.call('GET', '/health', auth=False, raw=True).decode().strip()
            if status != 'Healthy':
                raise Refused(f'the media server says "{status}"')
            print('healthy')
        elif step == 'version':
            print(server.call('GET', '/System/Info/Public', auth=False).get('Version', ''))
        elif step == 'setup':
            setup(server, arg or 'Webship Workspace')
        elif step == 'keep-private':
            found = keep_private(server)
            print(('re-applied: ' + '; '.join(found)) if found else 'kept')
        elif step == 'check-private':
            found = private_state(server)
            if found:
                raise Refused('these ask the internet: ' + '; '.join(found))
            print('nothing asks the internet')
        elif step == 'backup':
            made = server.call('POST', '/Backup/Create', {'Metadata': True, 'Trickplay': False, 'Subtitles': True, 'Database': True})
            print(made['Path'])
        elif step == 'restore':
            server.call('POST', '/Backup/Restore', {'ArchiveFileName': arg})
            restored(server)
            server.token = None  # the session is gone with the restore
            print('restored')
        elif step == 'user-add':
            password = 'Ws-' + secrets.token_urlsafe(15)
            made = server.call('POST', '/Users/New', {'Name': arg, 'Password': password})
            path = os.path.join(project, OWN, f'{arg}-password')
            fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
            with os.fdopen(fd, 'w') as f:
                f.write(password)
            print(f"The account {arg} is made; its password is in {OWN}/{arg}-password.")
        elif step == 'user-del':
            user = next((u for u in server.call('GET', '/Users') or [] if u.get('Name') == arg), None)
            if user:
                server.call('DELETE', f"/Users/{user['Id']}")
            try:
                os.remove(os.path.join(project, OWN, f'{arg}-password'))
            except FileNotFoundError:
                pass
            print(f'The account {arg} is deleted.' if user else f'The media server has no account {arg}.')
        else:
            raise Refused(f'no step {step}')
    except Refused as e:
        print(f'The media server: {e}.', file=sys.stderr)
        sys.exit(1)
    finally:
        if step != 'restore':
            server.sign_out()


if __name__ == '__main__':
    main(sys.argv)
