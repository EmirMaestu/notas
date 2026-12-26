#!/usr/bin/env bash
# Cambia el dominio público de Notas. Se corre EN la VPS, con el DNS del dominio nuevo ya apuntando a ella:
#   bash cambiar-dominio.sh notas.nuevo.com
# Pasa el sitio de Caddy al dominio nuevo, deja el viejo redirigiendo, actualiza ~/notas/.env (APP_URL y, si
# usaba el dominio viejo, VAPID_SUBJECT) y recrea la app con la misma imagen. Si algo falla, restaura todo.
# Pide sudo para tocar /etc/caddy. No toca la base de datos.
set -euo pipefail

NEW="${1:-}"
BASE="${NOTAS_BASE:-$HOME/notas}"
ENV_FILE="$BASE/.env"
CADDY_FILE="${NOTAS_CADDY_FILE:-/etc/caddy/notas.caddy}"
CADDY_MAIN="${NOTAS_CADDY_MAIN:-/etc/caddy/Caddyfile}"

die() { echo "!! $*" >&2; exit 1; }

[[ "$NEW" =~ ^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$ ]] || die "Uso: bash cambiar-dominio.sh notas.nuevo.com (sin https://)"
OLD="$(sed -n 's#^APP_URL=https://\([^/"]*\)/*$#\1#p' "$ENV_FILE")"
[ -n "$OLD" ] || die "No encontré APP_URL=https://… en $ENV_FILE"
[ "$OLD" != "$NEW" ] || die "APP_URL ya es https://$NEW: no hay nada que cambiar"
grep -qxF "$OLD {" "$CADDY_FILE" || die "$CADDY_FILE no tiene un bloque '$OLD {': revisalo a mano"
! grep -qF "$NEW" "$CADDY_FILE" "$CADDY_MAIN" || die "$NEW ya aparece en la configuración de Caddy: revisalo a mano"

# Sin DNS correcto Caddy no puede sacar el certificado (y TRUSTED_PROXY_HOPS=1 supone que no hay proxy delante).
NEW_IPS="$(getent ahostsv4 "$NEW" | awk '{print $1}' | sort -u || true)"
OLD_IPS="$(getent ahostsv4 "$OLD" | awk '{print $1}' | sort -u || true)"
[ -n "$NEW_IPS" ] || die "$NEW todavía no resuelve: falta el registro A, o no se propagó"
[ "$NEW_IPS" = "$OLD_IPS" ] || die "$NEW apunta a $(echo $NEW_IPS) y $OLD a $(echo $OLD_IPS): tienen que ser la misma IP (sin proxy de Cloudflare)"

REL="$(basename "$(readlink -f "$BASE/current")")"
STAMP="$(date -u +%Y%m%d-%H%M%S)"
ENV_BAK="$ENV_FILE.$STAMP.bak"
CADDY_BAK="$BASE/notas.caddy.$STAMP.bak"

# El mismo lock que deploy.sh: que no se cruce con un despliegue.
exec 9>"$BASE/.deploy.lock"
flock -n 9 || die "Hay un despliegue en curso: probá de nuevo en unos minutos"

up() {
  NOTAS_TAG="$REL" docker compose -p notas --env-file "$ENV_FILE" \
    -f "$BASE/current/deploy/docker-compose.yml" up -d --no-build app
}

# responde <url> <texto que tiene que aparecer>: hasta 2 minutos (el certificado puede tardar).
responde() {
  local i
  for i in $(seq 1 "${NOTAS_INTENTOS:-40}"); do
    if curl -fsS --max-time 5 "$1" 2>/dev/null | grep -qF -- "$2"; then return 0; fi
    sleep "${NOTAS_ESPERA:-3}"
  done
  return 1
}

cp -p "$ENV_FILE" "$ENV_BAK"
cp "$CADDY_FILE" "$CADDY_BAK"
ENV_CHANGED=0
restaurar() {
  local rc=$?
  [ "$rc" -ne 0 ] || return 0
  trap - EXIT
  echo "==> Falló: se vuelve a $OLD" >&2
  sudo cp "$CADDY_BAK" "$CADDY_FILE" && sudo systemctl reload caddy || echo "!! Revisar Caddy a mano ($CADDY_BAK)" >&2
  if [ "$ENV_CHANGED" -eq 1 ]; then
    cp -p "$ENV_BAK" "$ENV_FILE"
    up || echo "!! Revisar la app a mano ($ENV_BAK)" >&2
  fi
  exit "$rc"
}
trap restaurar EXIT

echo "==> Caddy: $NEW sirve la app y $OLD redirige"
{
  sed "s/^${OLD//./\\.} {\$/$NEW {/" "$CADDY_BAK"
  # 307: conserva el método y los navegadores no lo guardan, así se puede volver atrás.
  printf '\n# Dominio anterior de Notas.\n%s {\n\tredir https://%s{uri} 307\n}\n' "$OLD" "$NEW"
} | sudo tee "$CADDY_FILE" >/dev/null
sudo caddy validate --config "$CADDY_MAIN" --adapter caddyfile
sudo systemctl reload caddy

echo "==> App: APP_URL=https://$NEW"
ENV_CHANGED=1
# Se reescribe el contenido (no el archivo) para conservar el chmod 600.
sed -e "s#^APP_URL=.*#APP_URL=https://$NEW#" \
    -e "s#^VAPID_SUBJECT=https://${OLD//./\\.}/*\$#VAPID_SUBJECT=https://$NEW#" "$ENV_BAK" > "$ENV_FILE"
up

echo "==> Verificando https://$NEW"
responde "https://$NEW/.well-known/oauth-authorization-server" "https://$NEW" \
  || die "https://$NEW no respondió con el dominio nuevo"

echo "==> Listo: https://$NEW (copias: $ENV_BAK y $CADDY_BAK)"
