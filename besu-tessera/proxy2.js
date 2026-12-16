const __ROOT__ = process.env.LAB_ROOT || require('path').resolve(__dirname, '..');
// Compatibility shim: Besu 24.12.x <-> Tessera 24.4.x
// 1) /send 201 -> 200  2) orion content-type -> json  3) 32-byte key -> full 64-byte key
// 4) POST /receive {key,to}  ->  GET /transaction/<key>?to=<to>   (response reshaped to {payload, privacyGroupId})
const http = require('http'); const fs = require('fs');
const LOG = __ROOT__ + '/logs/proxy2.log';
const fullKeys = new Map(); const senderOf = new Map(); const groupOf = new Map();
const rlp = require(__ROOT__ + '/node_modules/rlp'); const { keccak256 } = require(__ROOT__ + '/node_modules/web3-utils');
const javaHash = b => { let h = 1; for (const x of b) h = (Math.imul(31, h) + (x > 127 ? x - 256 : x)) | 0; return h; };
function legacyGroup(from, toList) {
  const uniq = [...new Set([from, ...toList])].map(k => Buffer.from(k, 'base64'));
  uniq.sort((a, b) => javaHash(a) - javaHash(b));
  const enc = Buffer.from(rlp.encode(uniq));
  return Buffer.from(keccak256('0x' + enc.toString('hex')).slice(2), 'hex').toString('base64');
}
const log = o => fs.appendFileSync(LOG, JSON.stringify(Object.assign({t: new Date().toISOString()}, o)) + '\n');
const nodes = [[9291, 9092], [9292, 9102], [9293, 9112]];
for (const [lp, tp] of nodes) http.createServer((req, res) => {
  const chunks = []; req.on('data', c => chunks.push(c));
  req.on('end', () => {
    let body = Buffer.concat(chunks); const hdrs = Object.assign({}, req.headers); let url = req.url; let method = req.method; let note = ''; let recv = false; let recvKey = null;
    for (const h of ['content-type', 'accept']) if (hdrs[h] === 'application/vnd.orion.v1+json') hdrs[h] = 'application/json';
    if (method === 'POST' && url === '/receive') {
      try { const j = JSON.parse(body.toString()); const k = Buffer.from(j.key, 'base64');
        if (k.length === 32 && fullKeys.has(j.key)) { j.key = fullKeys.get(j.key); note = 'key-expanded '; }
        recvKey = j.key; method = 'GET'; url = '/transaction/' + encodeURIComponent(j.key) + (j.to ? '?to=' + encodeURIComponent(j.to) : ''); body = Buffer.alloc(0); recv = true; note += 'recv->GET';
        delete hdrs['content-type'];
      } catch (e) {}
    }
    hdrs['content-length'] = body.length;
    const up = http.request({ host: '127.0.0.1', port: tp, path: url, method, headers: hdrs }, r => {
      const rc = []; r.on('data', c => rc.push(c));
      r.on('end', () => {
        let rb = Buffer.concat(rc); let status = r.statusCode; const outHeaders = Object.assign({}, r.headers);
        if (req.url === '/send' && status === 201) { status = 200; try { const full = JSON.parse(rb.toString()).key; const pre = Buffer.from(full, 'base64').subarray(0, 32).toString('base64'); fullKeys.set(pre, full); try { const rq = JSON.parse(body.toString()); senderOf.set(full, rq.from); groupOf.set(full, legacyGroup(rq.from, rq.to || [])); } catch (e2) { note += ' group-err:' + e2.message; } note += ' send-learned'; } catch (e) {} }
        if (recv && status === 200) { try { const j = JSON.parse(rb.toString()); const o = { payload: j.payload, senderKey: j.senderKey || senderOf.get(recvKey) }; if (!j.senderKey && o.senderKey) note += ' senderKey-injected'; const pg = j.privacyGroupId || groupOf.get(recvKey); if (pg) { o.privacyGroupId = pg; if (!j.privacyGroupId) note += ' group-injected'; } rb = Buffer.from(JSON.stringify(o)); outHeaders['content-type'] = 'application/json'; outHeaders['content-length'] = rb.length; } catch (e) {} }
        if (req.url !== '/upcheck') log({ node: tp, method: req.method, url: req.url, status, upstream: r.statusCode, note, resp: rb.slice(0, 100).toString('latin1') });
        res.writeHead(status, outHeaders); res.end(rb);
      });
    });
    up.on('error', e => { log({ node: tp, url, error: String(e) }); res.writeHead(502); res.end(); });
    up.end(body);
  });
}).listen(lp, '127.0.0.1');
