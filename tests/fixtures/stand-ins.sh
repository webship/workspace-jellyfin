# Stand-ins for the commands the Jellyfin plugin's functions run, for its tests: ddev and the core's helpers, each
# call written to $LOG. Nothing here reaches a container or the network (the tests stand in for jellyfin_request).
#   FAIL   start: the server does not start again after a restore

trim_project_name() { :; }
drop_database() { echo "drop_database" >> "${LOG}" ; }
ddev_up() { ddev "$@" ; }
export_project_db() { echo "export_project_db $*" >> "${LOG}" ; }

ddev() {
  echo "ddev $*" >> "${LOG}" ;
  [ "$1" = start ] && [ "${FAIL:-}" = start ] && return 1 ;
  return 0 ;
}
