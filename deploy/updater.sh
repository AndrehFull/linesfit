#!/bin/sh
# Espera o pedido do app, baixa a imagem nova e troca api + web. Se a nova não ficar saudável, volta a anterior.
DIR=/updates
IMAGE="${LINESFIT_IMAGE:-ghcr.io/andrehfull/linesfit}:${LINESFIT_VERSION:-latest}"
PREVIOUS=linesfit:previous
swap() { docker compose --project-directory /project -f /project/compose.prod.yaml up -d --no-deps --wait --wait-timeout 180 api web; }
status() { printf '{"phase":"%s","at":"%s"}' "$1" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > "$DIR/status.tmp" && mv "$DIR/status.tmp" "$DIR/status.json"; echo "atualização: $1"; }

chown 1000:1000 "$DIR"
# interrompido no meio (ex.: servidor reiniciou): não deixa a tela presa em "atualizando"
grep -qE '"(pulling|restarting)"' "$DIR/status.json" 2>/dev/null && status failed
echo "atualizador pronto"
while true; do
  touch "$DIR/heartbeat"
  if [ -f "$DIR/request" ]; then
    rm -f "$DIR/request"
    status pulling
    # a anterior ganha nome próprio: sem isso o Docker a apaga quando a nova assume a tag
    old=$(docker inspect --format '{{.Image}}' linesfit-api 2>/dev/null)
    docker rmi "$PREVIOUS" >/dev/null 2>&1
    if [ -z "$old" ] || ! docker tag "$old" "$PREVIOUS"; then
      echo "não consegui guardar a versão atual; nada foi trocado"
      status failed
    elif ! docker pull -q "$IMAGE"; then
      status failed
    else
      status restarting
      if swap; then
        status done
      else
        docker logs --tail 40 linesfit-api
        docker tag "$PREVIOUS" "$IMAGE"
        if swap; then status rolled_back; else status failed; fi
      fi
    fi
  fi
  sleep 3
done
