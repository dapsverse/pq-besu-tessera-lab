const __ROOT__ = process.env.LAB_ROOT || require('path').resolve(__dirname, '..');

const fs = require('fs');
for (const i of [1, 2, 3]) {
  const f = __ROOT__ + '/nodes/node' + i + '/tm/config.json'; const c = JSON.parse(fs.readFileSync(f, 'utf8'));
  const p2p = c.serverConfigs.find(s => s.app === 'P2P'); const port = Number(new URL(p2p.serverAddress.replace(/^http:\/\/127.0.0.1:(\d+)$/, 'http://127.0.0.1:$1')).port);
  const base = port > 9600 ? port - 600 : port; // idempotent
  p2p.bindingAddress = 'http://127.0.0.1:' + base; p2p.serverAddress = 'http://127.0.0.1:' + (base + 600);
  c.peer = [9093, 9103, 9113].map(x => ({ url: 'http://127.0.0.1:' + (x + 600) }));
  fs.writeFileSync(f, JSON.stringify(c, null, 2));
  console.log('node' + i, 'P2P bind', p2p.bindingAddress, 'advertise', p2p.serverAddress);
}
