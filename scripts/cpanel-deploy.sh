#!/usr/bin/env bash
set -Eeuo pipefail
umask 077

app="$(realpath -m -- "$1")"
revision="$2"
node_bin="$(realpath -m -- "$3")"
home="$(realpath -- "$HOME")"
domain='crm.compulago.com'
origin="https://$domain"

[[ "$revision" =~ ^[a-f0-9]{40}$ ]]
[[ "$app" == "$home/"* && "$app" != "$home/public_html" && "$app" != "$home/public_html/"* ]] || {
  printf 'La aplicación debe estar en un directorio privado dentro de la cuenta cPanel.\n' >&2
  exit 1
}
[[ -x "$node_bin/node" && -x "$node_bin/npm" ]]
export PATH="$node_bin:$PATH"
node -e 'if (![24, 26].includes(Number(process.versions.node.split(".")[0]))) process.exit(1)'

npm_command=("$node_bin/npm")
node_runtime="$("$node_bin/node" -p 'process.execPath')"
npm_cli="${node_runtime%/*}/../lib/node_modules/npm/bin/npm-cli.js"
if [[ -f "$npm_cli" ]]; then
  npm_command=("$node_bin/node" "$npm_cli")
fi

archive="$home/.compulago-deploy/$revision.tar.gz"
[[ -f "$archive" ]]
mkdir -p -- "$app/releases" "$app/tmp" "$app/shared/uploads"
exec 9>"$app/.deploy.lock"
flock -w 45 9

[[ ! -e "$app/current" || -L "$app/current" ]]
previous="$(readlink "$app/current" || true)"
if [[ -n "$previous" ]]; then
  previous_dir="$(realpath -- "$app/current")"
  [[ "$previous_dir" == "$app/releases/"* ]]
fi

release="$(mktemp -d "$app/releases/$revision.XXXXXX")"
link="$app/.current-${release##*/}"
headers="$(mktemp "$app/tmp/headers.XXXXXX")"
activated=false
completed=false

finish() {
  local result=$?
  trap - EXIT
  rm -f -- "$link" "$archive" "$headers"
  if [[ "$activated" == true && "$completed" == false ]]; then
    printf 'La versión no pasó las verificaciones. Restaurando la versión anterior.\n' >&2
    if [[ -n "$previous" ]]; then
      ln -s -- "$previous" "$link"
      mv -Tf -- "$link" "$app/current"
    else
      rm -f -- "$app/current"
    fi
    touch "$app/tmp/restart.txt"
  fi
  exit "$result"
}
trap finish EXIT
trap 'exit 1' HUP INT TERM

tar -xzf "$archive" --no-same-owner --no-same-permissions -C "$release"
[[ -f "$release/dist/main.js" && -f "$release/deploy/cpanel-app.cjs" && -f "$release/package.json" ]]
[[ -f "$release/package-lock.json" ]] || {
  printf 'El paquete de la versión debe incluir package-lock.json.\n' >&2
  exit 1
}
(
  cd "$release"
  npm_project=("${npm_command[@]}" --prefix "$release" --global=false)
  [[ "$("${npm_project[@]}" root)" == "$release/node_modules" ]] || {
    printf 'npm está apuntando fuera del directorio de la versión. Revisa el entorno Node.js de cPanel.\n' >&2
    exit 1
  }
  "${npm_project[@]}" ci --omit=dev --ignore-scripts --no-audit --no-fund </dev/null
)
printf '%s\n' "$revision" > "$release/.release"

if [[ -e "$app/app.js" || -L "$app/app.js" ]]; then
  cmp -s "$release/deploy/cpanel-app.cjs" "$app/app.js" || {
    printf 'app.js ya existe con otro contenido. Revisa el arranque registrado en cPanel.\n' >&2
    exit 1
  }
else
  install -m 0644 "$release/deploy/cpanel-app.cjs" "$app/app.js"
fi

ln -s -- "$release" "$link"
mv -Tf -- "$link" "$app/current"
activated=true
touch "$app/tmp/restart.txt"

verified=false
for attempt in {1..15}; do
  if curl -fsS --max-time 8 "$origin/health/ready" |
    node -e 'let body = ""; process.stdin.setEncoding("utf8"); process.stdin.on("data", (chunk) => body += chunk); process.stdin.on("end", () => { try { const data = JSON.parse(body); if (data.status === "ok" && data.release === process.argv[1]) return; } catch {} process.exitCode = 1; });' "$revision"; then
    verified=true
    break
  fi
  sleep 4
done
[[ "$verified" == true ]]

status="$(curl -fsS --max-time 10 -D "$headers" -o /dev/null -w '%{http_code}' "$origin/login")"
[[ "$status" == 200 ]]
grep -Eqi '^Strict-Transport-Security:[[:space:]]*max-age=[1-9]' "$headers"
grep -Ei '^Set-Cookie: __Host-plp2_session=' "$headers" | grep -Eqi ';[[:space:]]*Secure([[:space:];]|$)'
grep -Ei '^Set-Cookie: __Host-plp2_session=' "$headers" | grep -Eqi ';[[:space:]]*HttpOnly([[:space:];]|$)'
http_redirect="$(curl -sS --max-time 10 -o /dev/null -w '%{http_code} %{redirect_url}' "http://$domain/login")"
case "$http_redirect" in
  "301 $origin/login"|"308 $origin/login") ;;
  *) printf 'El sitio debe redirigir de HTTP a HTTPS.\n' >&2; exit 1 ;;
esac

completed=true
printf 'Versión %s activa y verificada en %s.\n' "$revision" "$origin"
