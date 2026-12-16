const __ROOT__ = process.env.LAB_ROOT || require('path').resolve(__dirname, '..');
// Hybrid-PQ TLS 1.3 (X25519MLKEM768, ML-DSA-65 cert) between Tessera P2P peers.
// Each node advertises gateway G (= p2p+600, plain, local). G -> TLS(PQ hybrid) -> terminator (= p2p+400) -> Tessera P2P (plain, loopback).
const http = require('http'); const https = require('https'); const tls = require('tls'); const net = require('net'); const fs = require('fs');
const W = __ROOT__ + '/pqc-tls'; const LOG = __ROOT__ + '/logs/pqc-p2p.log';
const log = o => fs.appendFileSync(LOG, JSON.stringify(Object.assign({ t: new Date().toISOString() }, o)) + '\n');
const key = fs.readFileSync(W + '/srv.key'), cert = fs.readFileSync(W + '/srv.crt');
[9093, 9103, 9113].forEach(p => {
  const srv = tls.createServer({ key, cert, minVersion: 'TLSv1.3', ecdhCurve: 'X25519MLKEM768' }, s => {
    const up = net.connect(p, '127.0.0.1'); s.pipe(up); up.pipe(s); s.on('error', () => up.destroy()); up.on('error', () => s.destroy());
  });
  srv.on('tlsClientError', e => log({ side: 'terminator', port: p + 400, tlsClientError: e.message }));
  srv.listen(p + 400, '127.0.0.1');
  http.createServer((req, res) => {
    const chunks = []; req.on('data', c => chunks.push(c));
    req.on('end', () => {
      const headers = Object.assign({}, req.headers); headers.host = 'localhost';
      const r = https.request({ host: '127.0.0.1', port: p + 400, method: req.method, path: req.url, headers, ca: cert, servername: 'localhost', minVersion: 'TLSv1.3', ecdhCurve: 'X25519MLKEM768', agent: false }, up => {
        const rc = []; up.on('data', c => rc.push(c)); up.on('end', () => { res.writeHead(up.statusCode, up.headers); res.end(Buffer.concat(rc)); });
      });
      r.on('socket', s => s.on('secureConnect', () => log({ side: 'gateway', to: p, method: req.method, path: req.url, protocol: s.getProtocol(), group: (s.getEphemeralKeyInfo() || {}).name, cipher: s.getCipher().name, peerAuthorized: s.authorized })));
      r.on('error', e => { log({ side: 'gateway', to: p, error: e.message }); res.writeHead(502); res.end(); });
      r.end(Buffer.concat(chunks));
    });
  }).listen(p + 600, '127.0.0.1');
});
