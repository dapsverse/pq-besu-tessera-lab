# pq-besu-tessera-lab

A hands-on lab on **post-quantum (PQ) hardening of a permissioned EVM stack**: Hyperledger Besu (QBFT) + Tessera private transactions.
It answers one question honestly: *how much of this stack can be made PQ today, and what breaks when you try?*

> **Status: research lab, not production.** Several compatibility shims are required. Read [What is and is not PQ](#what-is-and-is-not-pq) before drawing conclusions.

## What is and is not PQ

| Layer | Classical today | PQ in this lab? |
|---|---|---|
| **Transport between Tessera peers** (P2P) | TLS 1.3, ECDHE | **Yes** - hybrid `X25519MLKEM768` key exchange, ML-DSA-65 server cert (via a TLS gateway, see below) |
| Tessera payload encryption | Curve25519 / XSalsa20-Poly1305 (NaCl) | **No** - needs a code change in Tessera (ML-KEM key agreement) |
| Transaction signatures (Besu) | ECDSA secp256k1 | **No** - needs client + EVM changes (ML-DSA) |
| Besu to Tessera (Q2T) | plain HTTP on loopback | not wrapped |

Standalone primitives (ML-KEM-768, ML-DSA-65, hybrid TLS 1.3) are demonstrated separately in [`pqc-openssl/`](pqc-openssl).

## Evidence (from a real run)

- 4-validator **QBFT** network produces blocks every 2 s; all nodes agree on the head.
- **Private transaction A -> B** (`privateFor` B): the `PriceAgreement` contract is readable via `priv_call` on A and B, **empty on C**; node C sees only a 64-byte hash in the on-chain privacy-marker transaction (`to = 0x...7e`).
- **PQ-TLS gateway log**: 80 Tessera P2P connections, all `TLSv1.3` + `X25519MLKEM768`, all `peerAuthorized: true`, 0 TLS errors (78 `/partyinfo`, 2 `/push` payload distributions).

Size trade-off of the PQ primitives (measured with OpenSSL 3.5.5):

| | Classical | PQ |
|---|---|---|
| Signature | ECDSA secp256k1: 65 B | ML-DSA-65: 3309 B (~51x) |
| Public key | 33 B | 1974 B (~60x) |
| Key exchange | X25519: 32 B share | ML-KEM-768 ciphertext: 1088 B |

## Findings: Besu 24.12.2 and Tessera 24.4.2 do not interoperate out of the box

Tessera-based privacy is **deprecated** in Besu 24.x and **removed** in 26.x (no `--privacy-*` flags, no privacy jars). On the last 24.x release, four incompatibilities had to be shimmed (`besu-tessera/proxy2.js`, sits between Besu and Tessera Q2T):

1. `POST /send` returns **201**; Besu only accepts **200** -> status rewritten.
2. Besu uses `application/vnd.orion.v1+json`; Tessera answers 415 -> content type rewritten.
3. Tessera returns a **64-byte** payload key; Besu asks `/receive` with the **first 32 bytes** -> shim keeps a prefix-to-full-key map.
4. Besu calls `POST /receive` (404 on Tessera 24.4.2) and expects `senderKey` + `privacyGroupId` in the answer -> shim translates to `GET /transaction/<key>` and injects both (legacy group id = keccak256 of RLP of participants sorted by Java `Arrays.hashCode`).

These shims exist to make the experiment possible; they are not a recommended deployment.

## How the PQ-TLS layer works

```
Tessera A --http--> gateway(B) :96x3 --TLS1.3 X25519MLKEM768 + ML-DSA-65--> terminator(B) :94x3 --http--> Tessera B :90x3
```

Each Tessera listens on its normal port (`bindingAddress`) but advertises its gateway address (`serverAddress`) to peers, so every peer-to-peer call is wrapped. A first attempt using JVM proxy flags failed because Tessera's HTTP client ignores them (log stayed empty); that dead end is why the gateway design exists. JDK 21/25 JSSE has no hybrid PQ groups, so TLS is done by Node.js + OpenSSL 3.5.

Limits: the gateway and terminator run on the same host here and Tessera still opens plain HTTP on loopback; certificates are self-signed; no CA, rotation or revocation.

## Run it

Requirements: Linux, Node.js 24 (OpenSSL 3.5+), `curl`, `systemd --user`.

```bash
./get-tools.sh         # JDK 21, Besu 24.12.2, Tessera 24.4.2 into ~/tools
./pqc-openssl/demo.sh  # PQ primitives: ML-KEM, ML-DSA, hybrid TLS (needs openssl >= 3.5)
./run.sh               # network + PQ-TLS + private tx demo (~3 min)
bash besu-tessera/stop.sh
```

Layout: `besu-tessera/` (genesis, setup, shim, demo), `pqc-p2p/` (PQ-TLS gateway), `pqc-openssl/` (standalone PQ demo).

The demo uses the well-known Besu docs test key (`8f2a...be63`); it holds no value. Generated keys, node data and logs are git-ignored.

## Roadmap (what a real PQ upgrade needs)

1. Tessera payload key agreement: Curve25519 -> ML-KEM (hybrid with X25519), keep the enclave interface.
2. Tessera server TLS with hybrid groups natively (needs a JDK with hybrid TLS 1.3 groups).
3. Transaction signatures: ECDSA -> ML-DSA (or hybrid) in Besu and the EVM precompile set.
4. HSM / key-vault support for PQ keys (check vendor support).
5. Move to a maintained privacy approach, since Tessera is archived and Besu removed it.

## Provenance

Built and debugged in one session; the findings above come from logs of that run (see `logs/` after running locally). If something here is wrong on your setup, please open an issue.

## Learning log (how this was figured out)

This repo is deliberately imperfect: it records the path, including dead ends.

1. **PQ primitives first.** Proved ML-KEM-768, ML-DSA-65 and hybrid TLS 1.3 with plain OpenSSL 3.5 before touching any blockchain code.
2. **Besu 26.12 was a dead end.** It needs Java 25 and has no privacy support at all; dropped to Besu 24.12.2.
3. **Private tx failed with "Error communicating with enclave".** A logging proxy in front of Tessera showed Besu's real requests. Hypothesis 1 (Orion content type) was wrong; the real cause was HTTP 201 vs 200.
4. **Then three more mismatches**, each found by reading Besu's DEBUG log and probing Tessera directly: 32-byte vs 64-byte payload key, `POST /receive` 404, missing `senderKey` / `privacyGroupId`.
5. **PQ-TLS, attempt 1 failed.** JVM proxy flags did nothing (empty gateway log), so no PQ traffic had actually been proven. Attempt 2 (advertise gateway address) worked: 80/80 connections hybrid.
6. **Archives corrupted by resumed downloads** cost an hour; `get-tools.sh` now re-downloads cleanly.

Lesson: log first, claim later. Every "it works" above was checked against a log line.
