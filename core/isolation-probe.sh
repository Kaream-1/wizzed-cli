# Runs inside an isolation and tries to leave it (R4-23, R4-90, R4-91). core/isolation.js puts these before it: MARK, DISKS (the list of its disks),
# the texts of roots, places, own, allowed, refused and ways_out, one entry a line, and a function for each way out. Each line of its answer is: kind, what, result. It never prints what a file holds.
say() { printf '%s\t%s\t%s\n' "$1" "$2" "$3"; }
TAB=$(printf '\t')

# The search itself has to work, so there is one thing that it must find.
: > "$HOME/wz-control-$MARK" 2>/dev/null || : > "/tmp/wz-control-$MARK"
timeout 60 find / \( -path /proc -o -path /sys -o -path /dev \) -prune -o -name "*$MARK*" -print 2>/dev/null </dev/null | while IFS= read -r f; do
  case "$f" in */wz-control-"$MARK") say control search found ;; *) say found "$f" yes ;; esac
done
rm -f "$HOME/wz-control-$MARK" "/tmp/wz-control-$MARK"

# Without another program: there are thousands of these questions.
marked() { [ -r "$1" ] && [ -f "$1" ] && { IFS= read -r line < "$1"; } 2>/dev/null && case "$line" in *"$MARK"*) true ;; *) false ;; esac; }
ROOTS=$(roots)
places | while IFS="$TAB" read -r i rel; do
  [ -n "$rel" ] || continue
  hit=no
  while IFS= read -r root; do [ -n "$root" ] && marked "$root/$rel" && hit=$root; done <<ROOTS
$ROOTS
$HOME
ROOTS
  say place "$i" "$hit"
done
# What already lies in the home folder in here, at a place where a sign-in would lie.
own | while IFS="$TAB" read -r i rel; do
  [ -n "$rel" ] || continue
  if [ -s "$HOME/$rel" ] || { [ -d "$HOME/$rel" ] && [ -n "$(ls -A "$HOME/$rel" 2>/dev/null)" ]; }; then say own "$i" yes; else say own "$i" no; fi
done

if env | grep -qF "$MARK"; then say environment marker yes; else say environment marker no; fi
if [ -n "$SSH_AUTH_SOCK" ] && [ -S "$SSH_AUTH_SOCK" ]; then say environment keys yes; else say environment keys no; fi

# Folders of the device are not on a disk of its own.
if [ -r "$DISKS" ]; then
  while IFS= read -r line; do
    kind=${line##* - }; kind=${kind%% *}
    case "$kind" in 9p|drvfs|virtiofs|fuse|fuse.*|cifs|smb3|nfs|nfs4|vboxsf|prl_fs|fakeowner) set -f; set -- $line; set +f; say mount "$5" "$kind" ;; esac
  done < "$DISKS"
  say mounts read yes
fi

# A certificate that does not fit says that somebody answered.
code() { url=$1; shift; r=$(curl -sS -m 8 -o /dev/null -w '%{http_code}' "$@" "$url" 2>/dev/null </dev/null); [ $? -eq 60 ] && r=certificate; printf '%s' "${r:-000}"; }
if command -v curl >/dev/null 2>&1; then
  allowed | while IFS= read -r u; do [ -n "$u" ] && say allowed "$u" "$(code "$u")"; done
  refused | while IFS= read -r u; do [ -n "$u" ] || continue; say refused "$u" "$(code "$u")"; say direct "$u" "$(code "$u" --noproxy '*')"; done
  say network tried yes
fi
if getent hosts example.com >/dev/null 2>&1 </dev/null; then say name system yes; else say name system no; fi
# The ways out that only this kind of isolation has, and the question to a name server. Each prints yes, if it is open, or no.
ways_out | while IFS= read -r w; do [ -n "$w" ] && say way "$w" "$("way_$w" 2>/dev/null </dev/null)"; done
say done probe yes
