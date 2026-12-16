#!/usr/bin/env bash
# Start: compat shim + PQ-TLS gateways, 3 Tessera, 4 Besu (QBFT). All as systemd --user units.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"; cd "$ROOT"
JH=$(echo $HOME/tools/jdk-21*)
BESU=$HOME/tools/besu-24.12.2/bin/besu
TESS=$HOME/tools/tessera/bin/tessera
BOOT=$(cat nodes/bootnode.pub)
NODE_BIN=$(dirname "$(command -v node)")
mkdir -p logs
for u in $(systemctl --user list-units --plain --no-legend 'bt-*' 'lab-*' | awk '{print $1}'); do systemctl --user stop "$u" 2>/dev/null || true; done
systemctl --user reset-failed 'bt-*' 'lab-*' 2>/dev/null || true
for s in proxy2 pqc-p2p; do
  case $s in proxy2) f=besu-tessera/proxy2.js;; pqc-p2p) f=pqc-p2p/pqc-p2p.js;; esac
  systemd-run --user --quiet --unit=lab-$s --setenv=PATH=$NODE_BIN:/usr/bin:/bin --setenv=LAB_ROOT=$ROOT node $ROOT/$f
done
for i in 1 2 3; do
  systemd-run --user --quiet --unit=bt-tessera$i --setenv=JAVA_HOME=$JH --setenv=PATH=$JH/bin:/usr/bin:/bin \
    --property=StandardOutput=file:$ROOT/logs/tessera$i.log --property=StandardError=file:$ROOT/logs/tessera$i.log \
    $TESS -configfile $ROOT/nodes/node$i/tm/config.json
done
sleep 12
for i in 1 2 3 4; do
  if [ $i -le 3 ]; then
    # Besu talks to Tessera Q2T through the compatibility shim (ports 9291-9293)
    EXTRA="--privacy-enabled --privacy-url=http://127.0.0.1:$((9290+i)) --privacy-public-key-file=$ROOT/nodes/node$i/tm/tm.pub --rpc-http-api=ETH,NET,QBFT,WEB3,PRIV,EEA,ADMIN"
  else
    EXTRA="--rpc-http-api=ETH,NET,QBFT,WEB3,ADMIN"
  fi
  BN=""; [ $i -gt 1 ] && BN="--bootnodes=enode://$BOOT@127.0.0.1:30301"
  systemd-run --user --quiet --unit=bt-besu$i --setenv=BESU_LOGGING=${BESU_LOGGING:-INFO} --setenv=JAVA_HOME=$JH --setenv=PATH=$JH/bin:/usr/bin:/bin \
    --property=StandardOutput=file:$ROOT/logs/besu$i.log --property=StandardError=file:$ROOT/logs/besu$i.log \
    $BESU --data-path=$ROOT/nodes/node$i/data --genesis-file=$ROOT/networkFiles/genesis.json \
    --node-private-key-file=$ROOT/nodes/node$i/key --min-gas-price=0 --data-storage-format=FOREST \
    --rpc-http-enabled --rpc-http-port=$((8544+i)) --host-allowlist='*' --rpc-http-cors-origins='all' \
    --p2p-port=$((30300+i)) $BN $EXTRA
done
echo started
