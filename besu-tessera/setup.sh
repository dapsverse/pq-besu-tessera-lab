#!/usr/bin/env bash
# Generate QBFT genesis (4 validators) and node dirs; create Tessera keys/configs for nodes 1-3 (orgs A, B, C).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"; cd "$ROOT"
export JAVA_HOME=$(echo $HOME/tools/jdk-21*); export PATH=$JAVA_HOME/bin:$PATH
BESU=$HOME/tools/besu-24.12.2/bin/besu
TESS=$HOME/tools/tessera/bin/tessera
rm -rf networkFiles nodes; mkdir nodes
$BESU operator generate-blockchain-config --config-file=besu-tessera/qbftConfig.json --to=networkFiles --private-key-file-name=key > /dev/null 2>&1
i=0
for k in networkFiles/keys/*; do
  i=$((i+1)); d=nodes/node$i; mkdir -p $d
  cp $k/key $d/key; cp $k/key.pub $d/key.pub
done
$BESU public-key export --node-private-key-file=nodes/node1/key 2>/dev/null | tail -1 | sed 's/^0x//' > nodes/bootnode.pub
for i in 1 2 3; do
  d=nodes/node$i; mkdir -p $d/tm
  (cd $d/tm && printf '\n' | $TESS -keygen -filename tm >/dev/null 2>&1 || true)
  b=$((9080+i*10))
  cat > $d/tm/config.json <<EOF
{
  "useWhiteList": false,
  "jdbc": {"username":"sa","password":"","url":"jdbc:h2:$PWD/$d/tm/db;MODE=Oracle;TRACE_LEVEL_SYSTEM_OUT=0","autoCreateTables":true},
  "serverConfigs": [
    {"app":"ThirdParty","enabled":true,"serverAddress":"http://127.0.0.1:$((b+1))","communicationType":"REST"},
    {"app":"Q2T","enabled":true,"serverAddress":"http://127.0.0.1:$((b+2))","sslConfig":{"tls":"OFF"},"communicationType":"REST"},
    {"app":"P2P","enabled":true,"serverAddress":"http://127.0.0.1:$((b+3))","sslConfig":{"tls":"OFF"},"communicationType":"REST"}
  ],
  "peer": [{"url":"http://127.0.0.1:9093"},{"url":"http://127.0.0.1:9103"},{"url":"http://127.0.0.1:9113"}],
  "keys": {"passwords":[],"keyData":[{"privateKeyPath":"$PWD/$d/tm/tm.key","publicKeyPath":"$PWD/$d/tm/tm.pub"}]},
  "alwaysSendTo": []
}
EOF
done
# advertise the PQ-TLS gateway address (p2p+600) instead of the plain listener
node besu-tessera/patch-p2p-config.js
echo "setup done: 4 Besu nodes, Tessera keys for nodes 1-3"
