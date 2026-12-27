#!/bin/sh
# T1-01 on a Linux computer that has only its system. Run inside a container, see .github/workflows/ci.yml.
# usage: sh clean-computer.sh <folder of Wizzed> <file of the runtime>
set -eu
source=$1 runtime=$2
fail() { echo "FAILED: $1" >&2; exit 1; }
if command -v node >/dev/null 2>&1; then fail 'this computer has Node'; fi

HOME=$(mktemp -d); export HOME
version=$(sed -n 's/.*"version": "\(.*\)".*/\1/p' "$source/package.json")
app=$HOME/.wizzed/app/$version
mkdir -p "$app/runtime" "$HOME/.wizzed/bin"
cp -R "$source/core" "$source/adapters" "$source/schema" "$source/engines" "$source/install" "$source/package.json" "$app/"
cp "$runtime" "$app/runtime/node"
sed "s/{version}/$version/g" "$source/install/wz" > "$HOME/.wizzed/bin/wz"
chmod +x "$HOME/.wizzed/bin/wz"

# State 0A is a listening port. The shells of this script itself come and go, so programs are compared by their file.
ports() { cat /proc/net/tcp /proc/net/tcp6 2>/dev/null | awk '$4 == "0A" { print $2 }' | sort; }
programs() { for p in /proc/[0-9]*; do readlink "$p/exe" || true; done 2>/dev/null | sort -u | grep -v -e /readlink -e /sort -e /grep || true; }
ports_before=$(ports) programs_before=$(programs)

"$HOME/.wizzed/bin/wz" --version --json | grep -q '"ok":true' || fail 'wz does not start'
code=0; "$HOME/.wizzed/bin/wz" no-such-command 2>/dev/null || code=$?
[ "$code" = 2 ] || fail "exit code $code instead of 2"

[ "$(ports)" = "$ports_before" ] || fail 'a port is open'
[ "$(programs)" = "$programs_before" ] || fail "a program is still running: $(programs)"
echo 'T1-01 on a clean computer: passed'
