const __ROOT__ = process.env.LAB_ROOT || require('path').resolve(__dirname, '..');

const tls = require('tls'); const { execSync } = require('child_process'); const fs = require('fs');
console.log('node', process.version, 'openssl', process.versions.openssl);
const W = __ROOT__ + '/pqc-tls'; fs.mkdirSync(W, { recursive: true });
execSync('openssl req -x509 -newkey ML-DSA-65 -keyout ' + W + '/srv.key -out ' + W + '/srv.crt -nodes -subj /CN=localhost -days 30 2>/dev/null');
console.log('cert sig alg:', execSync('openssl x509 -in ' + W + '/srv.crt -noout -text | grep "Signature Algorithm" | head -1').toString().trim());
const srv = tls.createServer({ key: fs.readFileSync(W + '/srv.key'), cert: fs.readFileSync(W + '/srv.crt'), minVersion: 'TLSv1.3', ecdhCurve: 'X25519MLKEM768' }, s => {
  console.log('server: protocol', s.getProtocol(), 'cipher', s.getCipher().name, 'ephemeral', JSON.stringify(s.getEphemeralKeyInfo()));
  s.end('ok');
}).listen(14440, '127.0.0.1', () => {
  const c = tls.connect({ port: 14440, host: '127.0.0.1', ca: fs.readFileSync(W + '/srv.crt'), servername: 'localhost', minVersion: 'TLSv1.3', ecdhCurve: 'X25519MLKEM768' }, () => {
    console.log('client: authorized', c.authorized, 'protocol', c.getProtocol(), 'ephemeral', JSON.stringify(c.getEphemeralKeyInfo()));
  });
  c.on('data', () => {}); c.on('close', () => { srv.close(); });
  c.on('error', e => { console.log('client error:', e.message); srv.close(); });
});
