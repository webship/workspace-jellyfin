#!/usr/bin/env bash

# Jellyfin for the Webship Workspace: run the Jellyfin media server from its official image, with media of the
# project's own, every request to another site turned off, and wire the media server's step pack into the testing setup
# of such a project.
#
# Placed by `plugins.sh --install jellyfin` in core/scripts/plugins/jellyfin/functions/, where bootstrap sources it
# after the core's own functions. Everything runs in containers: the server is the official image of its line, pinned
# by digest, run as the project's own user, capped at 1 GB on DDEV (and by hand on the other runtimes until the core
# caps them, webship/workspace#1044), the server as the main process, so a stop reaches it.
#
# Jellyfin reaches out to other sites by default; the builder turns every such request off before the first scan, so
# not one goes out: no metadata downloader and only the image fetchers that read the media itself, for every library;
# no plugin repository, and no trigger for the tasks that would ask the internet; remote access off in the setup
# wizard; and the web client without the players that load a script from another site (Google Cast's sender, YouTube's
# player), unless the plugin's setting web_client_outside_plugins says true.
#
# The project's folder: server/ (the server's data: its database, its configuration in server/config/, its log in
# server/log/, its backups in server/data/backups/; never in the container, which a runtime makes again),
# cache/, web/ (the web client: the image's own, copied once per image, and the project's config.json), media/ (two test-pattern
# movies and an album of tones, made at the first start by the image's own ffmpeg), and .webship-jellyfin/ (0700):
# admin-password (0600), line, the start script and the media script, web-client-outside-plugins.
#
# Its database is the plugin's to back up and restore (the core's database hook, webship/workspace#937), through the
# server's own backups: jellyfin_export_db asks the server for one (its database, metadata and subtitles); and
# jellyfin_import_db checks the backup's version first (the line's major version, never newer than the server), then
# has the running server restore it (it restarts itself), waits for it, and checks that nothing asks the internet.
#
# A project of this builder is recognised by its mark (.ddev/config.jellyfin.yaml on DDEV, `platform: jellyfin` in
# compose.yaml elsewhere), and these names are the ones the core's tools look for:
#   set_jellyfin_users          none by default: the builder makes the admin
#   add_jellyfin_users          an account "webship-viewer", its password in .webship-jellyfin/ (cmd-tools-add-users.sh <project> jellyfin)
#   cancel_jellyfin_users       that account deleted
#   testing_configure_jellyfin  the step pack in the testing stack                (cmd-tools-testing.sh <project>)
#   jellyfin_is_project, jellyfin_export_db, jellyfin_import_db, jellyfin_db_extension
#                               the database hook                                 (the row's Backup and Restore)

readonly JELLYFIN_STEPS_PACKAGE='@webship-js/jellyfin-steps';
readonly JELLYFIN_STEPS_VERSION='^2.0.0';

# The lines the builder is proven with: the official image of each (docker.io/jellyfin/jellyfin:<line>), by digest.
readonly JELLYFIN_LINES='12.4 10.11.11';
readonly JELLYFIN_DEFAULT_LINE='12.4';
readonly JELLYFIN_IMAGE_12_4='docker.io/jellyfin/jellyfin@sha256:fea863d0cd9ec445985d9c75fc6ed64e38a1d2766cf0c250a33d553f4fc1b771';
readonly JELLYFIN_IMAGE_10_11_11='docker.io/jellyfin/jellyfin@sha256:aefb67e6a7ff1debdd154a78a7bbb780fd0c873d8639210a7f6a2016ad2b35db';

readonly JELLYFIN_PORT='8096';
readonly JELLYFIN_OWN='.webship-jellyfin';
readonly JELLYFIN_ADMIN='webship-admin';
readonly JELLYFIN_VIEWER='webship-viewer';
readonly JELLYFIN_DB_EXTENSION='.zip';
readonly JELLYFIN_RUNTIMES='ddev docker podman kubernetes';
# The server's backups, in the project and in its container.
readonly JELLYFIN_BACKUPS='server/data/backups';
readonly JELLYFIN_IN_CONTAINER='/var/www/html';

# The builder makes the admin; no default users.
function set_jellyfin_users() {
  users=();
}

function jellyfin_image() {
  case "${1:-${JELLYFIN_DEFAULT_LINE}}" in
    12.4) echo "${JELLYFIN_IMAGE_12_4}" ;;
    10.11.11) echo "${JELLYFIN_IMAGE_10_11_11}" ;;
    *) return 1 ;;
  esac
}

function jellyfin_runtime() {
  if declare -f runtime_of > /dev/null ; then runtime_of ; else echo 'ddev' ; fi
}

function jellyfin_url() {
  if declare -f rt_url > /dev/null ; then rt_url ; else echo "https://${PROJECT_NAME}.ddev.site" ; fi
}

function jellyfin_is_project() {
  local project_path="$1";
  [ -f "${project_path}/.ddev/config.jellyfin.yaml" ] && return 0 ;
  declare -f rt_is_platform > /dev/null && rt_is_platform "${project_path}" jellyfin ;
}

# The plugin's files (its Python helper, its start and media scripts, its compose service), where the installer put them.
function jellyfin_plugin_dir() {
  echo "${WORKSPACE_SCRIPTS}/plugins/jellyfin" ;
}

# The media server's API, one step at a time (jellyfin.py; every password read there, from the project's own files).
#   jellyfin_py <step> <project folder> [<argument>]
function jellyfin_py() {
  local step="$1" project_path="$2" arg="${3:-}" url ;
  if [ "${step}" = web-config ] || [ "${step}" = backup-version ] ; then
    python3 "$(jellyfin_plugin_dir)/jellyfin.py" "${step}" "${project_path}" "${arg}" ;
    return $? ;
  fi
  url="$(cd "${project_path}" && PROJECT_NAME="$(basename "${project_path}")" jellyfin_url)" ;
  python3 "$(jellyfin_plugin_dir)/jellyfin.py" "${step}" "${project_path}" "${url}" "${arg}" ;
}

# The plugin's setting web_client_outside_plugins (core/config/plugin.jellyfin.settings.yml): yes or no (the default).
function jellyfin_outside_plugins() {
  local file="${WORKSPACE_CONFIG:-${WORKSPACE_SCRIPTS}/../config}/plugin.jellyfin.settings.yml" value ;
  value="$(sed -n 's/^web_client_outside_plugins:[[:space:]]*\([A-Za-z]*\).*/\1/p' "${file}" 2> /dev/null | head -1)" ;
  case "${value}" in true|yes|on|True|TRUE) echo yes ;; *) echo no ;; esac
}

# The web client's players that load a script from another site, as the setting says, in a project: its flag (read at
# every start) and, once the server has run, its config.json now (the server serves it as it is: no restart).
function jellyfin_web_config() {
  local project_path="$1" outside ; outside="$(jellyfin_outside_plugins)" ;
  [ -d "${project_path}/${JELLYFIN_OWN}" ] || return 0 ;
  ( umask 077 ; printf '%s\n' "${outside}" > "${project_path}/${JELLYFIN_OWN}/web-client-outside-plugins" ) || return 1 ;
  if [ -f "${project_path}/web/config.image.json" ] ; then
    jellyfin_py web-config "${project_path}" "${outside}" ;
  fi
}

# Every Jellyfin project of the workspace, as the setting says now: what the plugin runs when its setting changes.
function jellyfin_web_config_all() {
  local own project_path count=0 ;
  for own in "${WORKSPACE_ROOT}"/*/*/"${JELLYFIN_OWN}" ; do
    [ -d "${own}" ] || continue ;
    project_path="$(dirname "${own}")" ;
    echo "$(basename "$(dirname "${project_path}")")/$(basename "${project_path}"):" ;
    jellyfin_web_config "${project_path}" | sed 's/^/  /' ;
    count=$((count + 1)) ;
  done
  [ "${count}" -gt 0 ] || echo "No Jellyfin project in this workspace." ;
}

# The command the server's container runs, from the project's root in it: the plugin's start script.
function jellyfin_serve_line() {
  echo "exec sh ./${JELLYFIN_OWN}/jellyfin-start.sh" ;
}

# The builder's own files: the admin's password (made once, kept on later builds), the line, the start and media
# scripts, and the web client's flag.
function jellyfin_write_own() {
  local project_path="$1" line="$2" own from ;
  own="${project_path}/${JELLYFIN_OWN}" ; from="$(jellyfin_plugin_dir)" ;
  mkdir -p -m 700 "${own}" || return 1 ;
  chmod 700 "${own}" ;
  mkdir -p "${project_path}/server" "${project_path}/cache" "${project_path}/web" "${project_path}/media" || return 1 ;
  ( umask 077
    [ -s "${own}/admin-password" ] || python3 -c 'import secrets; print("Ws-" + secrets.token_urlsafe(18), end="")' > "${own}/admin-password" ;
    printf '%s\n' "${line}" > "${own}/line" ;
  ) || return 1 ;
  cp "${from}/jellyfin-start.sh" "${from}/jellyfin-make-media.sh" "${own}/" || return 1 ;
  jellyfin_web_config "${project_path}" > /dev/null ;
}

function jellyfin_write_ddev_config() {
  local project_path="$1" line="$2" from ; from="$(jellyfin_plugin_dir)" ;
  if [ ! -f "${from}/docker-compose.jellyfin.yaml" ] ; then
    echo "docker-compose.jellyfin.yaml is not in ${from}: install the plugin (plugins.sh --install jellyfin)." ;
    return 1 ;
  fi
  mkdir -p "${project_path}/.ddev" || return 1 ;
  cp "${from}/docker-compose.jellyfin.yaml" "${project_path}/.ddev/docker-compose.jellyfin.yaml" || return 1 ;
  printf 'JELLYFIN_IMAGE=%s\n' "$(jellyfin_image "${line}")" > "${project_path}/.ddev/.env" || return 1 ;
  printf '%s\n' "# Jellyfin ${line} in this project: its service (docker-compose.jellyfin.yaml), its image in .env, its data in" \
    "# ../server/ and ../cache/, its media in ../media/, its own files in ../${JELLYFIN_OWN}/. Written by the Jellyfin" \
    "# builder of the workspace; build again rather than editing by hand." > "${project_path}/.ddev/config.jellyfin.yaml" ;
}

function jellyfin_runtime_config() {
  local line="$1" ;
  rt_claim jellyfin || return 1 ;
  rt_stack image "$(jellyfin_image "${line}")" || return 1 ;
  # The image's entrypoint is the server itself: the stack's own command (its start, then the plugin's start script)
  # would be handed to the server as its arguments. The stack's image runs it with no entrypoint, until the stack sets
  # its own (webship/workspace#1051).
  printf '%s\n' '# The image runs its server as its entrypoint; the stack runs its own start command instead.' 'ENTRYPOINT []' \
    | rt_web_build jellyfin || return 1 ;
  rt_serve "${JELLYFIN_PORT}" "$(jellyfin_serve_line)" ;
}

# Wait until the server answers its health check, up to 3 minutes (its first start makes the media and its database).
function jellyfin_wait() {
  local project_path="$1" attempt ;
  for attempt in $(seq 1 90) ; do
    jellyfin_py health "${project_path}" > /dev/null 2>&1 && return 0 ;
    sleep 2 ;
  done
  echo "The media server does not answer its health check." ;
  return 1 ;
}

function jellyfin_build() {
  trim_project_name ;
  local base_url runtime line="${LINE:-${JELLYFIN_DEFAULT_LINE}}" ;
  runtime="$(jellyfin_runtime)" ;
  if ! jellyfin_image "${line}" > /dev/null ; then
    echo "Jellyfin ${line} is not a line this builder is proven with: ${JELLYFIN_LINES}. Nothing was changed." ;
    exit 1 ;
  fi
  if [ "${RUNTIME:-_none_}" != '_none_' ] && [ "${RUNTIME}" != "${runtime}" ] ; then
    echo "--runtime ${RUNTIME} needs a Webship Workspace with the container runtimes (webship/workspace#694): update the workspace, or build on DDEV." ;
    exit 1 ;
  fi
  case " ${JELLYFIN_RUNTIMES} " in
    *" ${runtime} "*) ;;
    *) echo "Jellyfin builds on DDEV, Docker Compose, Podman and Kubernetes for now (--runtime ddev, docker, podman or kubernetes), not on ${runtime}: that runtime is not proven for it yet. Nothing was changed." ; exit 1 ;;
  esac
  if ! declare -F export_project_db > /dev/null ; then
    echo "The media server's backups are made and restored through the core's database hook: it needs Webship Workspace 1.0.42 or newer (webship/workspace#937). Update the workspace. Nothing was changed." ;
    exit 1 ;
  fi
  if [ ${#PROJECT_NAME} -gt 40 ] || ! [[ "${PROJECT_NAME}" =~ ^[a-z0-9][a-z0-9-]*$ ]] ; then
    echo "The project name ${PROJECT_NAME} must be small letters, digits and dashes (its address and its containers take it). Nothing was changed." ;
    exit 1 ;
  fi
  local project_path="${WORKSPACE_ROOT}/${doc_name}/${PROJECT_NAME}" ;

  cd ${WORKSPACE_ROOT}/${doc_name} || exit 1 ;
  drop_database ;
  rm -rf "${PROJECT_NAME:?}" ;
  mkdir -p "${PROJECT_NAME}" ;
  cd "${project_path}" || exit 1 ;

  ddev config --project-type=generic --webserver-type=generic --docroot="" --project-name=${PROJECT_NAME} \
    --omit-containers=db --auto < /dev/null || exit 1 ;
  jellyfin_write_own "${project_path}" "${line}" || { echo "The media server's own files could not be written." ; exit 1 ; } ;
  if [ "${runtime}" == 'ddev' ] ; then
    jellyfin_write_ddev_config "${project_path}" "${line}" || exit 1 ;
  else
    jellyfin_runtime_config "${line}" || { echo "The media server's stack could not be written through the runtime layer." ; exit 1 ; } ;
  fi
  base_url="$(jellyfin_url)" ;

  if [ "${INSTALL}" == 'yes' ] ; then
    echo "Starting the project: Jellyfin ${line}${runtime:+ on ${runtime}} (its first start makes its media)." ;
    ddev_up start -y < /dev/null || exit 1 ;
    jellyfin_wait "${project_path}" || exit 1 ;
    jellyfin_py setup "${project_path}" "${PROJECT_NAME}" || exit 1 ;
    jellyfin_web_config "${project_path}" || exit 1 ;
    echo "${doc_name} ${PROJECT_NAME} is served: Jellyfin ${line}, with its own media; nothing asks another site." ;
    echo "Go to ${base_url}   (the admin ${JELLYFIN_ADMIN}; its password in ${PROJECT_NAME}/${JELLYFIN_OWN}/admin-password)" ;
  else
    echo "${doc_name} ${PROJECT_NAME} is ready: Jellyfin ${line}, at ${base_url} once started and set up (build with --install)." ;
    if [ "${runtime}" = 'ddev' ] ; then echo "Serve it with: cd ${PROJECT_NAME} && ddev start   (then build with --install to run its setup)" ;
    else echo "Serve it with Start in its row of the dashboard (then build with --install to run its setup)" ; fi
  fi
  [ "${LAUNCH}" == 'yes' ] && ddev launch ;
  cd ${WORKSPACE_ROOT}/${doc_name};
}

function add_jellyfin_users() {
  local project_path="${WORKSPACE_ROOT}/${doc_name}/${PROJECT_NAME}" ;
  jellyfin_py user-add "${project_path}" "${JELLYFIN_VIEWER}" | sed 's/^/  /' ;
  return "${PIPESTATUS[0]}" ;
}

function cancel_jellyfin_users() {
  local project_path="${WORKSPACE_ROOT}/${doc_name}/${PROJECT_NAME}" ;
  jellyfin_py user-del "${project_path}" "${JELLYFIN_VIEWER}" | sed 's/^/  /' ;
  return "${PIPESTATUS[0]}" ;
}

# ---------------------------------------------------------------------------------------------------------------------
# The database hook (webship/workspace#937): the row's Backup and Restore ask these first, on every runtime.
# ---------------------------------------------------------------------------------------------------------------------

function jellyfin_db_extension() {
  echo "${JELLYFIN_DB_EXTENSION}" ;
}

# Write the media server's backup to <file>: the server's own (its database, metadata and subtitles), taken out of
# server/data/backups/.
function jellyfin_export_db() {
  local file="$1" project_path project made ; project_path="$(pwd)" ; project="$(basename "${project_path}")" ;
  made="$(jellyfin_py backup "${project_path}")" || { echo "The media server of ${project} did not make its backup." >&2 ; return 1 ; } ;
  made="${made##*/}" ;
  if [ -z "${made}" ] || [ ! -s "${JELLYFIN_BACKUPS}/${made}" ] ; then
    echo "The backup of ${project} did not end in ${JELLYFIN_BACKUPS}/." >&2 ;
    return 1 ;
  fi
  mv "${JELLYFIN_BACKUPS}/${made}" "${file}" || return 1 ;
  echo "The media server of ${project} (Jellyfin $(cat "${JELLYFIN_OWN}/line" 2> /dev/null), its own backup) is in ${file}." ;
}

# Put <file> back as the media server's data, in this order: the server answers; the backup is of its major version and
# never newer than it; the backup goes where the server keeps its own; the running server restores it (it restarts
# itself), waited for; the project is stopped and started, so the server loads all the backup holds; it answers again;
# and nothing asks the internet, in the server and in its files (what does is turned off again, and said). The
# server's restore at its start is never used: on a server that has not run once it fails.
function jellyfin_import_db() {
  local file="$1" project_path project made running name answer ; project_path="$(pwd)" ; project="$(basename "${project_path}")" ;
  if ! jellyfin_py health "${project_path}" > /dev/null 2>&1 ; then
    echo "The media server of ${project} does not answer: start it first, then restore. Nothing was changed." >&2 ;
    return 1 ;
  fi
  made="$(jellyfin_py backup-version "${project_path}" "${file}")" ; made="${made%.0}" ;
  if [ -z "${made}" ] ; then
    echo "${file##*/} is not a backup of the media server. Nothing was changed." >&2 ;
    return 1 ;
  fi
  running="$(jellyfin_py version "${project_path}")" ;
  if [ "${made%%.*}" != "${running%%.*}" ] ; then
    echo "${file##*/} is a backup of Jellyfin ${made}, another major version than this project's ${running}: it is not restored. Nothing was changed." >&2 ;
    return 1 ;
  fi
  if [ "$(printf '%s\n%s\n' "${made}" "${running}" | sort -V | tail -1)" != "${running}" ] ; then
    echo "${file##*/} is a backup of Jellyfin ${made}, newer than this project's ${running}: a backup only goes to the same or a newer server. Nothing was changed." >&2 ;
    return 1 ;
  fi
  name="restore-$(date +%Y%m%d%H%M%S).zip" ;
  mkdir -p "${JELLYFIN_BACKUPS}" && cp "${file}" "${JELLYFIN_BACKUPS}/${name}" || return 1 ;
  # The restore, waited for: the server refuses the session that asked for it once it took place, then answers again.
  if ! answer="$(jellyfin_py restore "${project_path}" "${JELLYFIN_IN_CONTAINER}/${JELLYFIN_BACKUPS}/${name}" 2>&1)" ; then
    rm -f "${JELLYFIN_BACKUPS}/${name}" ;
    echo "The restore of ${file##*/} into the media server of ${project} did not end: ${answer} See its log." >&2 ;
    return 1 ;
  fi
  rm -f "${JELLYFIN_BACKUPS}/${name}" ;
  # Its restart after a restore keeps some of what it had loaded (a library's options): a start of its own loads all
  # the backup holds.
  ddev stop < /dev/null > /dev/null 2>&1 ;
  if ! ddev start -y < /dev/null > /dev/null 2>&1 || ! jellyfin_wait "${project_path}" > /dev/null ; then
    echo "The media server of ${project} does not start again after the restore of ${file##*/}: see its log." >&2 ;
    return 1 ;
  fi
  if ! answer="$(jellyfin_py keep-private "${project_path}" 2>&1)" ; then
    echo "The media server of ${project} is now ${file##*/} (a backup of Jellyfin ${made}), but its admin here does not sign in to check what it asks the internet: the accounts are the backup's. ${answer}" >&2 ;
    return 1 ;
  fi
  case "${answer}" in
    re-applied*) echo "The media server of ${project} is now ${file##*/} (a backup of Jellyfin ${made}). The backup asked the internet; turned off again: ${answer#re-applied: }." ;;
    *) echo "The media server of ${project} is now ${file##*/} (a backup of Jellyfin ${made}); nothing asks the internet." ;;
  esac
}

# ---------------------------------------------------------------------------------------------------------------------
# The step pack in the testing stack
# ---------------------------------------------------------------------------------------------------------------------

# The step pack in the testing stack of a project of this builder: the pack in package.json, its step definitions in
# cucumber.js after webship-js's own, the project's address where the scaffold has its placeholder, the admin's name and
# password (from JELLYFIN_ADMIN_PASSWORD, or read at the run from the project's own .webship-jellyfin/admin-password,
# never written into cucumber.js), and a first feature. Every part is skipped when it is already done.
function testing_configure_jellyfin() {
  local project_path="$1" address ;
  jellyfin_is_project "${project_path}" || return 0 ;
  if [ ! -f "${project_path}/cucumber.js" ] || [ ! -f "${project_path}/package.json" ] ; then
    echo "  Jellyfin: cucumber.js is not here yet — run the testing setup again once webship-js is scaffolded." ;
    return 1 ;
  fi
  address="$(cd "${project_path}" && PROJECT_NAME="${PROJECT_NAME:-$(basename "${project_path}")}" jellyfin_url)" ;
  echo "Adding the media server's step pack (${JELLYFIN_STEPS_PACKAGE} ${JELLYFIN_STEPS_VERSION}).";
  python3 - "${project_path}" "${JELLYFIN_STEPS_PACKAGE}" "${JELLYFIN_STEPS_VERSION}" "${address}" "${JELLYFIN_OWN}" "${JELLYFIN_ADMIN}" <<'PYEOF' || return 1
import json, re, sys

project, pack, version, address, own, admin = sys.argv[1:7]

pkg_file = project + '/package.json'
pkg = json.load(open(pkg_file))
if pack not in pkg.get('dependencies', {}) and pack not in pkg.get('devDependencies', {}):
    pkg.setdefault('devDependencies', {})[pack] = version
    open(pkg_file, 'w').write(json.dumps(pkg, indent=2) + '\n')
    print('  package.json: %s %s' % (pack, version))

cucumber_file = project + '/cucumber.js'
src = open(cucumber_file).read()
before = src

if ('node_modules/%s/' % pack) not in src:
    entry = "'node_modules/%s/tests/step-definitions/*.js'," % pack
    core = re.search(r"^([ \t]*)'node_modules/webship-js/tests/step-definitions/[^']*',.*$", src, re.M)
    opening = re.search(r"^([ \t]*)require:[ \t]*\[[ \t]*$", src, re.M)
    if core:
        src = src[:core.end()] + '\n' + core.group(1) + entry + src[core.end():]
    elif opening:
        src = src[:opening.end()] + '\n' + opening.group(1) + '  ' + entry + src[opening.end():]
    else:
        sys.exit("  cucumber.js has no require list this can add to. Add this line to it:\n    " + entry)
    print('  cucumber.js: the step definitions of %s' % pack)

wp = re.search(r"^([ \t]*)worldParameters:[ \t]*\{[ \t]*$", src, re.M)
if wp and not re.search(r"^\s*jellyfin:\s*\{", src, re.M):
    indent = wp.group(1) + '  '
    lines = ["// The media server's admin: its password from the environment, or the project's own file, read at the run (never written here).",
             "jellyfin: {",
             "  adminUser: process.env.JELLYFIN_ADMIN_USER || '%s'," % admin,
             "  adminPassword: process.env.JELLYFIN_ADMIN_PASSWORD || (() => { try { return require('fs').readFileSync(require('path').join(__dirname, '%s/admin-password'), 'utf8').trim(); } catch (e) { return ''; } })()," % own,
             "},"]
    src = src[:wp.end()] + '\n' + '\n'.join(indent + l for l in lines) + src[wp.end():]
    print("  cucumber.js: the admin's password, read at the run from %s/admin-password" % own)

placeholder = "process.env.LAUNCH_URL || 'http://localhost:8080'"
if address and placeholder in src:
    src = src.replace(placeholder, "process.env.LAUNCH_URL || '%s'" % address)
    print('  cucumber.js: the address of the media server (%s)' % address)

if src != before:
    open(cucumber_file, 'w').write(src)
PYEOF
  local feature="$(jellyfin_plugin_dir)/site.feature" ;
  if [ -f "${feature}" ] && [ ! -f "${project_path}/tests/features/site.feature" ] ; then
    mkdir -p "${project_path}/tests/features" && cp "${feature}" "${project_path}/tests/features/site.feature" && echo "  tests/features/site.feature: a first feature" ;
  fi
}
