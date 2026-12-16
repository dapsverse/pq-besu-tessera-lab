const __ROOT__ = process.env.LAB_ROOT || require('path').resolve(__dirname, '..');

const rlp = require(__ROOT__ + '/node_modules/rlp'); const { keccak256 } = require(__ROOT__ + '/node_modules/web3-utils'); const Web3 = require(__ROOT__ + '/node_modules/web3'); const web3 = new Web3();
const fs = require('fs'); const rd = i => fs.readFileSync(__ROOT__ + '/nodes/node' + i + '/tm/tm.pub', 'utf8').trim();
const TM = { A: rd(1), B: rd(2), C: rd(3) };
const URL = { A:'http://127.0.0.1:8545', B:'http://127.0.0.1:8546', C:'http://127.0.0.1:8547', D:'http://127.0.0.1:8548' };
const CONTRACT = process.argv[2] || fs.readFileSync(__ROOT__ + '/last-contract.txt', 'utf8').trim();
const javaHash = b => { let h = 1; for (const x of b) h = (Math.imul(31, h) + (x > 127 ? x - 256 : x)) | 0; return h; };
function legacyGroup(from, toList) { const u = [...new Set([from, ...toList])].map(k => Buffer.from(k, 'base64')); u.sort((a, b) => javaHash(a) - javaHash(b)); return Buffer.from(keccak256('0x' + Buffer.from(rlp.encode(u)).toString('hex')).slice(2), 'hex').toString('base64'); }
async function rpc(n, method, params) { const r = await fetch(URL[n], { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) }); const j = await r.json(); if (j.error) throw new Error(JSON.stringify(j.error).slice(0, 160)); return j.result; }
(async () => {
  const gid = legacyGroup(TM.A, [TM.B]); console.log('legacy privacy group id (A,B):', gid);
  const priceSel = web3.eth.abi.encodeFunctionSignature('price()'), skuSel = web3.eth.abi.encodeFunctionSignature('sku()');
  for (const n of ['A', 'B', 'C', 'D']) {
    try {
      const p = await rpc(n, 'priv_call', [gid, { to: CONTRACT, data: priceSel }, 'latest']);
      const s = await rpc(n, 'priv_call', [gid, { to: CONTRACT, data: skuSel }, 'latest']);
      let sku = ''; try { sku = web3.eth.abi.decodeParameter('string', s); } catch (e) {}
      console.log('node ' + n + ' priv_call -> price=' + (p === '0x' ? '(empty)' : parseInt(p, 16)) + ' sku=' + JSON.stringify(sku));
    } catch (e) { console.log('node ' + n + ' priv_call error -> ' + e.message); }
  }
  const head = parseInt(await rpc('C', 'eth_blockNumber', []), 16); let shown = 0;
  for (let b = head; b > Math.max(0, head - 60) && shown < 2; b--) {
    const blk = await rpc('C', 'eth_getBlockByNumber', ['0x' + b.toString(16), true]);
    for (const t of blk.transactions) if (t.to && t.to.toLowerCase().endsWith('7e')) { console.log('node C sees on-chain marker tx in block ' + b + ': to=' + t.to + ' input=' + t.input.slice(0, 40) + '... (' + (t.input.length - 2) / 2 + ' bytes, a hash only)'); shown++; if (shown >= 2) break; }
  }
})().catch(e => console.log('ERR', e.message));
