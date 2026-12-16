#!/usr/bin/env bash
# One-shot: install deps, make PQ certs, set up + start the network, run the private-transaction demo.
set -euo pipefail
cd "$(dirname "$0")"
[ -d "$HOME/tools/besu-24.12.2" ] && [ -d "$HOME/tools/tessera" ] || { echo "run ./get-tools.sh first"; exit 1; }
[ -d node_modules ] || npm install --no-audit --no-fund
node pqc-p2p/pqc-tls-test.js          # creates ML-DSA-65 cert and proves X25519MLKEM768 locally
bash besu-tessera/setup.sh
bash besu-tessera/start.sh
echo "waiting for the network (about 60s)..."; sleep 60
NO_PROXY=127.0.0.1,localhost node besu-tessera/private-tx.js
echo; echo "== PQ-TLS evidence (gateway log)"
grep -o '"group":"[^"]*"' logs/pqc-p2p.log | sort | uniq -c
grep -o '"peerAuthorized":[a-z]*' logs/pqc-p2p.log | sort | uniq -c
echo "stop everything with: bash besu-tessera/stop.sh"
