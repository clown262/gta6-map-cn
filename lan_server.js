'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');

const PORT = Number(process.env.PORT || 8088);
const ROOT = __dirname;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8'
};

function getRealLanIps() {
  const ifaces = os.networkInterfaces();
  const bad = /meta|clash|mihomo|tun|tap|wsl|hyper-v|vethernet|vmware|virtualbox|vbox|docker|tailscale|zerotier|wireguard|bluetooth|蓝牙|loopback/i;
  const good = /wlan|wi-fi|wifi|无线|ethernet|以太网/i;
  const list = [];
  for (const [name, addrs] of Object.entries(ifaces)) {
    if (bad.test(name)) continue;
    for (const a of addrs || []) {
      if (a.family !== 'IPv4' || a.internal) continue;
      const ip = a.address;
      if (ip.startsWith('127.') || ip.startsWith('169.254.') || ip.startsWith('198.18.') || ip.startsWith('198.19.')) continue;
      let score = 0;
      if (good.test(name)) score += 50;
      if (ip.startsWith('192.168.')) score += 30;
      else if (ip.startsWith('10.')) score += 20;
      else score += 10;
      list.push({ score, ip, name });
    }
  }
  list.sort((a, b) => b.score - a.score);
  return list;
}

const server = http.createServer((req, res) => {
  try {
    const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
    let rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
    const full = path.resolve(ROOT, rel);
    if (!full.startsWith(ROOT)) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }
    fs.stat(full, (err, st) => {
      if (err || !st.isFile()) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not Found');
        return;
      }
      const ext = path.extname(full).toLowerCase();
      const ct = MIME[ext] || 'application/octet-stream';
      const isStaticImg = ext === '.jpg' || ext === '.webp' || ext === '.png' || ext === '.svg';
      res.writeHead(200, {
        'Content-Type': ct,
        'Content-Length': st.size,
        'Cache-Control': isStaticImg ? 'public, max-age=86400' : 'no-cache'
      });
      if (urlPath === '/' || urlPath === '/index.html') {
        const ip = (req.socket.remoteAddress || '').replace(/^::ffff:/, '');
        console.log(`  [已连接] ${ip} 正在打开地图主页`);
      }
      fs.createReadStream(full).pipe(res);
    });
  } catch (e) {
    res.writeHead(400);
    res.end('Bad Request');
  }
});

server.on('error', (err) => {
  console.error('\n  启动失败:', err.message);
  if (err.code === 'EADDRINUSE') {
    console.error(`  端口 ${PORT} 已被占用，请先关闭之前开着的预览黑框窗口。`);
  }
  process.exit(1);
});

server.listen(PORT, '0.0.0.0', () => {
  const ips = getRealLanIps();
  console.log('====================================================');
  console.log('  GTA 6 雷奥尼达中文地图 · 手机局域网高速服务 (Node)');
  console.log('====================================================\n');
  if (ips.length) {
    console.log('  请确保手机和电脑连在同一个 Wi-Fi 下，在手机浏览器打开：\n');
    console.log(`    http://${ips[0].ip}:${PORT}\n`);
    if (ips.length > 1) {
      console.log('  备用局域网地址：');
      for (const x of ips.slice(1)) {
        console.log(`    http://${x.ip}:${PORT}  (${x.name})`);
      }
      console.log('');
    }
  } else {
    console.log(`  未识别到局域网 IP，请使用本机 IPv4 访问：http://你的电脑IP:${PORT}\n`);
  }
  console.log('  本机电脑测试地址：http://127.0.0.1:' + PORT);
  console.log('  提示：手机成功连上后，下方会出现 [已连接] 提示。');
  console.log('        按 Ctrl+C 或关闭本窗口即可停止服务。');
  console.log('====================================================\n');
});
