const __ROOT__ = process.env.LAB_ROOT || require('path').resolve(__dirname, '..');

const Web3 = require('web3'); const solc = require('solc'); const rlp = require('rlp'); const secp = require('secp256k1');
const web3 = new Web3();
const PK = '8f2a55949038a9610f50fb23b5883af3b4ecb3c3bb792cbcefbd1542c692be63';
const ACC = web3.eth.accounts.privateKeyToAccount('0x'+PK).address;
const CHAIN = 1337;
const fs = require('fs'); const rd = i => fs.readFileSync(__ROOT__ + '/nodes/node' + i + '/tm/tm.pub', 'utf8').trim();
const TM = { A: rd(1), B: rd(2), C: rd(3) };
const URL = { A:'http://127.0.0.1:8545', B:'http://127.0.0.1:8546', C:'http://127.0.0.1:8547', D:'http://127.0.0.1:8548' };
async function rpc(node, method, params){ const r = await fetch(URL[node],{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})}); const j = await r.json(); if(j.error) throw new Error(method+': '+JSON.stringify(j.error)); return j.result; }
const sleep = ms => new Promise(r=>setTimeout(r,ms));
const b = h => Buffer.from(h.replace(/^0x/,''), 'hex');
const num = n => n===0 ? Buffer.alloc(0) : b(n.toString(16).padStart(n.toString(16).length%2?n.toString(16).length+1:n.toString(16).length,'0'));
async function sendPrivate(node, privateFor, to, data){
  const privateFrom = Buffer.from(TM[node==='A'?'A':node],'base64');
  const pf = privateFor.map(k=>Buffer.from(TM[k],'base64'));
  const nonceHex = await rpc(node,'priv_getEeaTransactionCount',[ACC, TM[node], privateFor.map(k=>TM[k])]);
  const nonce = parseInt(nonceHex,16);
  const toB = to ? b(to) : Buffer.alloc(0);
  const base = [num(nonce), num(0), num(3000000), toB, num(0), b(data)];
  const tail = [privateFrom, pf, Buffer.from('restricted')];
  const h = b(web3.utils.keccak256('0x'+Buffer.from(rlp.encode([...base, num(CHAIN), Buffer.alloc(0), Buffer.alloc(0), ...tail])).toString('hex')));
  const sig = secp.ecdsaSign(h, b(PK));
  const v = sig.recid + 35 + CHAIN*2;
  const raw = '0x'+Buffer.from(rlp.encode([...base, num(v), Buffer.from(sig.signature.slice(0,32)), Buffer.from(sig.signature.slice(32)), ...tail])).toString('hex');
  const hash = await rpc(node,'eea_sendRawTransaction',[raw]);
  return hash;
}
async function waitReceipt(node, hash, from){
  for(let i=0;i<30;i++){ try{ const r = await rpc(node,'priv_getTransactionReceipt',[hash, from]); if(r) return r; }catch(e){} await sleep(2000);} throw new Error('no receipt');
}
(async()=>{
  const src = 'pragma solidity ^0.8.19; contract PriceAgreement { uint256 public price; string public sku; function setPrice(string memory s, uint256 p) public { sku = s; price = p; } }';
  const out = JSON.parse(solc.compile(JSON.stringify({language:'Solidity',sources:{'P.sol':{content:src}},settings:{evmVersion:'london',outputSelection:{'*':{'*':['abi','evm.bytecode.object']}}}})));
  if(out.errors && out.errors.some(e=>e.severity==='error')) throw new Error(JSON.stringify(out.errors));
  const c = out.contracts['P.sol'].PriceAgreement; const bytecode = '0x'+c.evm.bytecode.object;
  console.log('A -> B (privateFor B), C and D are not recipients');
  const dep = await sendPrivate('A',['B'],null,bytecode);
  console.log('deploy marker tx hash:', dep);
  const rc = await waitReceipt('A', dep, TM.A);
  console.log('contract (private) address:', rc.contractAddress);
  const callData = new web3.eth.Contract(c.abi).methods.setPrice('ARABICA-GAYO-GR1', 142000).encodeABI();
  const tx2 = await sendPrivate('A',['B'],rc.contractAddress,callData);
  await waitReceipt('A', tx2, TM.A);
  console.log('setPrice payload sent privately:', callData.slice(0,74)+'...');
  fs.writeFileSync(__ROOT__ + '/last-contract.txt', rc.contractAddress);
  console.log('contract address saved to last-contract.txt');
  require('child_process').execSync('node ' + __dirname + '/read-private.js ' + rc.contractAddress, { stdio: 'inherit', env: process.env });
})().catch(e=>{console.error('FAIL', e.message); process.exit(1);});
