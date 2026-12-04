#!/usr/bin/env bash

# workspace-name: Jellyfin (media server)

# Installed by the Jellyfin plugin (plugins.sh --install jellyfin); __WORKSPACE__ is the workspace it was installed
# into.
#
# Run the Jellyfin media server from its official image (12.4, the latest, or 10.11.11 with --line), with media of its
# own made at its first start by the image's ffmpeg, and every request to another site off before its first scan: no
# metadata or artwork downloader, no plugin repository, remote access off, and the web client without Google Cast's and
# YouTube's players (the plugin's setting web_client_outside_plugins turns them on). Its admin, webship-admin, gets a
# password made here (.webship-jellyfin/admin-password, 0600). The workspace is container-based (DDEV by default, at
# https://<name>.ddev.site); --runtime docker, podman or kubernetes builds it on Docker Compose, Podman or a Kubernetes
# cluster instead.

# Bootstrap.
# Find the workspace tooling from this script, so a fresh clone needs no setup.
WORKSPACE_SCRIPTS="${WORKSPACE_SCRIPTS:-$(cd "$(dirname "${BASH_SOURCE[0]}")/../core/scripts" && pwd)}";
source ${WORKSPACE_SCRIPTS}/bootstrap.sh || exit 1 ;

# Load workspace settings.
eval $(parse_yaml ${WORKSPACE_CONFIG}/workspace.__WORKSPACE__.settings.yml);

# Distribution.
distribution_name="jellyfin";
distribution_title="Jellyfin";
distribution_webroot="";

ARGPARSE_DESCRIPTION="Build a ${distribution_title} project in __WORKSPACE__"
# The args file comes with the plugin: core/scripts/plugins/jellyfin/ is where plugins.sh --install puts it.
source ${WORKSPACE_SCRIPTS}/plugins/jellyfin/args/arg-jellyfin.sh || exit 1 ;

shift $#;

jellyfin_build ;
