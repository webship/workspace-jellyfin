#!/bin/sh
# The media server's start in its container, from the project's folder (/var/www/html), as the project's own user:
# the project's media made once by the image's own ffmpeg (jellyfin-make-media.sh: test patterns and tones, no network),
# the web client served from web/ (the image's own, copied once per image, with a config.json of the project's: without
# the players that load a script from another site unless .webship-jellyfin/web-client-outside-plugins says yes), then
# the server itself as the main process, so a stop reaches it. Placed by the Jellyfin builder of the workspace.
set -e
cd /var/www/html
OWN=.webship-jellyfin
if [ ! -f media/.made ] ; then
  sh "${OWN}/jellyfin-make-media.sh" media
  : > media/.made
fi
mkdir -p server cache web
# The web client, copied from the image once per image (61 MB; its files' names change with each release): the server
# serves it from web/, where the project's config.json can be written, also while it runs.
image="$(ls /jellyfin/jellyfin-web | cksum)"
if [ "$(cat web/.image 2> /dev/null)" != "${image}" ] ; then
  rm -rf web.new && mkdir web.new && cp -R /jellyfin/jellyfin-web/. web.new/
  printf '%s\n' "${image}" > web.new/.image
  rm -rf web && mv web.new web
fi
cp /jellyfin/jellyfin-web/config.json web/config.image.json
if [ "$(cat "${OWN}/web-client-outside-plugins" 2> /dev/null)" = yes ] ; then
  cp web/config.image.json web/config.json
else
  grep -v -e '"chromecastPlayer/plugin"' -e '"youtubePlayer/plugin"' web/config.image.json > web/config.json
fi
# From its data folder: what the server writes where it runs stays there.
cd server
# Every folder of the server's in the project: the image's own settings (JELLYFIN_CONFIG_DIR=/config/config,
# JELLYFIN_LOG_DIR=/config/log) would keep its configuration (the setup wizard's, the repositories, the tasks'
# triggers) in the container, lost when it is made again.
exec /jellyfin/jellyfin --datadir /var/www/html/server --configdir /var/www/html/server/config \
  --logdir /var/www/html/server/log --cachedir /var/www/html/cache --webdir /var/www/html/web \
  --ffmpeg /usr/lib/jellyfin-ffmpeg/ffmpeg
