#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-2.0-or-later
#
# Runs a separate headless GNOME Shell with its own settings and session bus,
# opens every surface in it and saves pictures. The running desktop is not touched.
#
#   tools/shots.sh OUT_DIR [scene ...]
#
# The scenes are in tools/driver/pictures.js and tools/driver/checks.js. Without
# any, all pictures are taken that need no application.
#
#   LIMPID_WINDOW=1      put a bright window behind the surfaces; LIMPID_WINDOW=dark a dark one
#   LIMPID_ANIMATE=1     keep a small part of that window moving (for the smooth scene)
#   LIMPID_APP=COMMAND   start this application (for the scenes that need one)
#   LIMPID_SIZE          monitor size, such as 3440x1440@240; several, separated by
#                        spaces, make several monitors
#   LIMPID_SCALE         monitor scale, such as 1.25
#   LIMPID_SCHEME        prefer-dark, prefer-light or default: a dark shell with light
#                        applications
#   LIMPID_WALLPAPER     picture to use as the wallpaper
#   LIMPID_EXTENSION=0   take the same pictures of the stock shell
#   LIMPID_SETTINGS      settings of the extension, such as "roundness=0 glass-panel=false"
#   LIMPID_SETTLE        milliseconds to wait before the first scene
#   LIMPID_TIMEOUT       seconds after which the shell is stopped
set -euo pipefail

if (($# == 0)); then
    echo "usage: $0 OUT_DIR [scene ...]" >&2
    exit 2
fi

root=$(cd "$(dirname "$0")/.." && pwd)
out=$(mkdir -p "$1" && cd "$1" && pwd)
shift
home=$(mktemp -d "${TMPDIR:-/tmp}/limpid.XXXXXX")
trap 'rm -rf "$home"' EXIT

glass=limpid@vladdezhniuk.github.io
driver=limpid-driver@vladdezhniuk.github.io
extensions=$home/data/gnome-shell/extensions
mkdir -p "$home"/{config,cache,state,run} "$extensions/$driver"
chmod 700 "$home/run"
cp -R "$root/extension" "$extensions/$glass"
glib-compile-schemas --strict "$extensions/$glass/schemas"
ln -s "$root"/tools/driver/* "$root/tools/graphics.js" "$extensions/$driver/"

export XDG_CONFIG_HOME=$home/config XDG_DATA_HOME=$home/data XDG_CACHE_HOME=$home/cache
export XDG_STATE_HOME=$home/state XDG_RUNTIME_DIR=$home/run
export LIMPID_OUT=$out LIMPID_SCENES="$*" LIMPID_ROOT=$root
export LIMPID_SCHEMAS=$extensions/$glass/schemas
if [[ ${LIMPID_EXTENSION:-1} == 1 ]]; then
    export LIMPID_ENABLED="['$glass', '$driver']"
else
    export LIMPID_ENABLED="['$driver']"
fi
unset WAYLAND_DISPLAY DISPLAY DBUS_SESSION_BUS_ADDRESS

# Runs on the session bus of the headless shell.
session() {
    local shell=org.gnome.shell desktop=org.gnome.desktop
    gsettings set "$shell" enabled-extensions "$LIMPID_ENABLED"
    gsettings set "$shell" welcome-dialog-last-shown-version 999
    gsettings set "$shell" favorite-apps "['org.gnome.Nautilus.desktop',
        'org.gnome.TextEditor.desktop', 'org.gnome.Calculator.desktop',
        'org.gnome.Settings.desktop']"
    gsettings set "$desktop.interface" color-scheme "${LIMPID_SCHEME:-prefer-dark}"
    gsettings set "$desktop.interface" accent-color purple
    gsettings set "$desktop.interface" enable-hot-corners false
    if [[ -n ${LIMPID_WALLPAPER:-} ]]; then
        gsettings set "$desktop.background" picture-uri "file://$LIMPID_WALLPAPER"
        gsettings set "$desktop.background" picture-uri-dark "file://$LIMPID_WALLPAPER"
    fi

    # This place is off by default, but the pictures are to show all there is.
    local setting
    for setting in glass-applications=true ${LIMPID_SETTINGS:-}; do
        gsettings --schemadir "$LIMPID_SCHEMAS" set "$shell.extensions.limpid" \
            "${setting%%=*}" "${setting#*=}"
    done

    # The applications wait until the shell is there.
    export GDK_BACKEND=wayland
    if [[ ${LIMPID_WINDOW:-0} != 0 ]]; then
        (sleep 3; WAYLAND_DISPLAY=limpid-test exec gjs -m "$LIMPID_ROOT/tools/window.js") &
    fi
    if [[ -n ${LIMPID_APP:-} ]]; then
        # shellcheck disable=SC2086 # a command with its arguments
        (sleep 3; WAYLAND_DISPLAY=limpid-test exec $LIMPID_APP) &
    fi
    if [[ -n ${LIMPID_SCALE:-} ]]; then
        (sleep 2; gdctl set --logical-monitor --primary --monitor Meta-0 --scale "$LIMPID_SCALE") &
    fi

    local monitors=() size
    for size in ${LIMPID_SIZE:-1920x1200}; do
        monitors+=(--virtual-monitor "$size")
    done
    gnome-shell --headless --no-x11 --wayland-display limpid-test "${monitors[@]}"
}
export -f session

timeout "${LIMPID_TIMEOUT:-120}" dbus-run-session -- bash -c session > "$out/shell.log" 2>&1 ||
    echo "shell exited with $?"
grep -E 'LIMPID |limpid|JS ERROR|CRITICAL|shader|GLSL' "$out/shell.log" || true
