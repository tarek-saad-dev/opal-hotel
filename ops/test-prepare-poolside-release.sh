#!/usr/bin/env bash
set -Eeuo pipefail
script="$(cd "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)/prepare-poolside-release.sh"
root="$(mktemp -d)"
trap 'rm -rf -- "$root"' EXIT
mkdir "$root/source" "$root/releases" "$root/bin"
git -C "$root/source" init -q
printf 'fixture\n' > "$root/source/README.md"
git -C "$root/source" add README.md
git -C "$root/source" -c user.name=Fixture -c user.email=fixture@example.invalid commit -qm fixture
sha="$(git -C "$root/source" rev-parse HEAD)"
cat > "$root/bin/node" <<'EOF'
#!/usr/bin/env bash
printf '22\n'
EOF
cat > "$root/bin/npm" <<'EOF'
#!/usr/bin/env bash
set -e
if [[ "$*" == "run build" ]]; then
  mkdir -p .next
  if [[ -n "${RACE_DEST:-}" ]]; then
    mkdir "$RACE_DEST"
    touch "$RACE_DEST/untouched"
  fi
  [[ "${FAIL_BUILD:-0}" == 0 ]] || exit 42
fi
EOF
chmod +x "$root/bin/"*
export PATH="$root/bin:$PATH"
cd "$root/source"
no_incoming() {
  if compgen -G "$root/releases/.opal-incoming.*" >/dev/null; then
    echo "Unexpected leftover incoming build" >&2; exit 1
  fi
}
dest="$root/releases/success"
bash "$script" "$sha" "$dest"
[[ "$(cat "$dest/.opal-release-sha")" == "$sha" && -d "$dest/.next" ]]
no_incoming
echo "PASS: completed candidate published"
dest="$root/releases/failed"
if FAIL_BUILD=1 bash "$script" "$sha" "$dest"; then exit 1; fi
[[ ! -e "$dest" ]]
no_incoming
echo "PASS: failed build removed"
dest="$root/releases/race"
if RACE_DEST="$dest" bash "$script" "$sha" "$dest"; then exit 1; fi
[[ -f "$dest/untouched" && ! -e "$dest/.opal-release-sha" ]]
no_incoming
echo "PASS: competing destination preserved"
