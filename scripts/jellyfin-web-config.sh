#!/usr/bin/env bash
# Every Jellyfin project of the workspace, as the plugin's setting web_client_outside_plugins says now: its web client's
# config.json with or without the players that load a script from another site (Google Cast's sender, YouTube's
# player), written at once (the server serves it as it is), and its flag for the next start. The plugin runs this when
# its settings file changes; run it by hand after changing the setting while the dashboard is not running.
#   bash core/scripts/plugins/jellyfin/jellyfin-web-config.sh
WORKSPACE_SCRIPTS="${WORKSPACE_SCRIPTS:-$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)}" ;
source "${WORKSPACE_SCRIPTS}/bootstrap.sh" > /dev/null || exit 1 ;
jellyfin_web_config_all ;
