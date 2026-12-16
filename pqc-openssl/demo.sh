#!/usr/bin/env bash
# PQC demo with OpenSSL 3.5+: ML-KEM-768, ML-DSA-65, hybrid TLS 1.3 (X25519MLKEM768)
set -euo pipefail
cd "$(dirname "$0")"; W=work; rm -rf $W; mkdir $W
echo "== OpenSSL: $(openssl version)"

echo; echo "== 1. ML-KEM-768 key encapsulation (FIPS 203)"
openssl genpkey -algorithm ML-KEM-768 -out $W/kem.key
openssl pkey -in $W/kem.key -pubout -out $W/kem.pub
openssl pkeyutl -encap -inkey $W/kem.pub -secret $W/ss_sender.bin -out $W/ct.bin
openssl pkeyutl -decap -inkey $W/kem.key -in $W/ct.bin -secret $W/ss_receiver.bin
cmp $W/ss_sender.bin $W/ss_receiver.bin && echo "shared secret match ($(stat -c%s $W/ss_sender.bin) bytes)"
echo "sizes: public=$(openssl pkey -pubin -in $W/kem.pub -outform DER | wc -c)B ciphertext=$(stat -c%s $W/ct.bin)B"

echo; echo "== 2. ML-DSA-65 signature (FIPS 204)"
openssl genpkey -algorithm ML-DSA-65 -out $W/dsa.key
openssl pkey -in $W/dsa.key -pubout -out $W/dsa.pub
echo "transaction payload" > $W/msg.txt
openssl pkeyutl -sign -inkey $W/dsa.key -rawin -in $W/msg.txt -out $W/sig.bin
openssl pkeyutl -verify -pubin -inkey $W/dsa.pub -rawin -in $W/msg.txt -sigfile $W/sig.bin
echo "tamper test:"; echo "transaction payloaX" > $W/bad.txt
openssl pkeyutl -verify -pubin -inkey $W/dsa.pub -rawin -in $W/bad.txt -sigfile $W/sig.bin 2>&1 | head -1 || true
echo "sizes: public=$(openssl pkey -pubin -in $W/dsa.pub -outform DER | wc -c)B signature=$(stat -c%s $W/sig.bin)B (ECDSA secp256k1 sig ~65B, pub 33B)"

echo; echo "== 3. Hybrid TLS 1.3 (X25519MLKEM768)"
openssl req -x509 -newkey ML-DSA-65 -keyout $W/srv.key -out $W/srv.crt -nodes -subj "/CN=localhost" -days 1 2>/dev/null
openssl s_server -accept 14433 -cert $W/srv.crt -key $W/srv.key -tls1_3 -groups X25519MLKEM768 -www -quiet >/dev/null 2>&1 &
SP=$!; trap "kill $SP 2>/dev/null" EXIT; sleep 1
openssl s_client -connect localhost:14433 -tls1_3 -groups X25519MLKEM768 -CAfile $W/srv.crt </dev/null 2>&1 | grep -E "Negotiated TLS1.3 group|Peer signature type|Verification|Server Temp Key" || true

