#!/bin/sh
# Installs Wizzed on Linux: sh install/install.sh. Fetches the runtime that the release names, then the installer itself takes over.
# It needs curl or wget, or the file in the folder given with --from. Options: see install.js.
set -eu
here=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd -P) source=$(dirname -- "$here")
fail() { echo "error ENGINE_NOT_INSTALLED: runtime: $1" >&2; exit 4; }
case $(uname -m) in x86_64) system=linux-x64 ;; aarch64) system=linux-arm64 ;; *) system=linux-$(uname -m) ;; esac
version=$(sed -n 's/^ *"version": "\([^"]*\)".*/\1/p' "$source/package.json")
# Each file of an engine stands on one line of its own (T1-28).
line=$(sed -n '/"id": "runtime"/,/^ *\],*$/p' "$source/engines/engines.json" | grep "\"system\": \"$system\"" || true)
[ -n "$line" ] || fail "the release has no files for $system"
field() { printf '%s\n' "$line" | sed -n "s/.*\"$1\": \"\([^\"]*\)\".*/\1/p"; }
url=$(field url) sum=$(field sha256) member=$(printf '%s\n' "$line" | sed -n 's/.*"take": { "\([^"]*\)": "node".*/\1/p')
kept=$HOME/.wizzed/engines/files/$sum runtime=$HOME/.wizzed/app/$version/runtime draft=$HOME/.wizzed/engines/files/$sum.$$.tmp
right() { [ -f "$1" ] && [ "$(sha256sum < "$1" | cut -d' ' -f1)" = "$sum" ]; }
trap 'rm -f "$draft" "$runtime/node.$$.tmp"' EXIT
mkdir -p "$HOME/.wizzed/engines/files" "$runtime"
if ! right "$kept"; then
  from='' before=''
  for word; do [ "$before" = --from ] && from=$word; before=$word; done
  if [ -n "$from" ]; then for name in "$sum" "$(basename "$url")"; do if right "$from/$name"; then cp "$from/$name" "$draft"; break; fi; done; fi
  if [ ! -f "$draft" ]; then
    echo 'The runtime ...' >&2
    if command -v curl >/dev/null 2>&1; then curl -fsS --max-redirs 0 -o "$draft" "$url" || fail "$url: could not be fetched"
    elif command -v wget >/dev/null 2>&1; then wget -q --max-redirect=0 -O "$draft" "$url" || fail "$url: could not be fetched"
    else fail 'this computer has neither curl nor wget. Install one, or give a folder that holds the file: --from <folder>'; fi
  fi
  right "$draft" || fail "$url: the file has another checksum than the release names"
  mv -f "$draft" "$kept"
fi
tar -xzOf "$kept" "$member" > "$runtime/node.$$.tmp"
chmod 755 "$runtime/node.$$.tmp"
mv -f "$runtime/node.$$.tmp" "$runtime/node"
"$runtime/node" "$here/install.js" "$@"
