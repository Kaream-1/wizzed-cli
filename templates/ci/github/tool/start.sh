#!/bin/sh
# Starts wz in a CI on Linux: sh .wizzed/tool/start.sh <folder with the release> <words for wz>
# The release must have the checksum of wizzed.sha256 beside this file. Otherwise nothing of it is unpacked. It needs no Node.
set -eu
here=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd -P)
fail() { echo "error RELEASE_REFUSED: $1" >&2; exit 4; }
[ $# -ge 1 ] || fail 'the folder with the release is missing'
folder=$1; shift
read -r sum name < "$here/wizzed.sha256" || [ -n "${name:-}" ] || fail 'wizzed.sha256 is empty'
printf '%s\n' "$sum" | grep -Eqx '[0-9a-f]{64}' || fail 'wizzed.sha256 does not begin with a checksum'
printf '%s\n' "$name" | grep -Eqx 'wizzed-[0-9A-Za-z.-]+\.tar\.gz' || fail 'wizzed.sha256 names no release'
[ -f "$folder/$name" ] || fail "$folder/$name is not there"
[ "$(sha256sum < "$folder/$name" | cut -d' ' -f1)" = "$sum" ] || fail "$name has another checksum than .wizzed/tool/wizzed.sha256 names"
place=$(mktemp -d)
trap 'rm -rf "$place"' EXIT
tar -xzf "$folder/$name" -C "$place"
version=$(sed -n 's/^ *"version": "\([^"]*\)".*/\1/p' "$place/package.json")
# If only an engine is missing, wz itself says which check could not run.
sh "$place/install/install.sh" >&2 || true
app=$HOME/.wizzed/app/$version
[ -x "$app/runtime/node" ] || fail 'the runtime could not be installed'
code=0
"$app/runtime/node" "$app/core/cli.js" "$@" || code=$?
exit $code
