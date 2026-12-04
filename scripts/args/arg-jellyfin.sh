#!/usr/bin/env bash

argparse "$@" <<ARGEOF || exit 1
parser.add_argument('PROJECT_NAME',
                    help='The name of the project: its folder, and its project on the container runtime.')
parser.add_argument('--runtime',
                    dest='RUNTIME',
                    default="_none_",
                    choices=['ddev', 'docker', 'podman', 'kubernetes'],
                    help='The container runtime to build on: ddev (the default, or container.runtime of settings.yml), docker (Docker Compose), podman or kubernetes.')
parser.add_argument('--line',
                    dest='LINE',
                    default="12.4",
                    choices=['12.4', '10.11.11'],
                    help='The line of Jellyfin: 12.4, the latest, or 10.11.11, the last of the line before. [default %(default)s]')
parser.add_argument('-i', '--install',
                    action='store_true',
                    default=False,
                    help="Start the media server, make its media, run its setup (its admin, both libraries, every request to another site off) and scan its libraries.")
parser.add_argument('-l', '--launch',
                    action='store_true',
                    default=False,
                    help='Open its address in a browser when it is ready.')
ARGEOF
