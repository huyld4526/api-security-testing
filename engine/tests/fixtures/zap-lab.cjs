// Synthetic loopback-only HTTP receiver. No request headers or body in logs.
const http = require('node:http');
http.createServer((req, res) => {
  const route = ['/', '/redirect', '/clean'].includes(req.url) ? req.url : 'unexpected';
  console.log(req.method + ' ' + route);
  if (route === '/redirect') {
    res.writeHead(302, { Location: '/unexpected' }).end();
    return;
  }
  if (route === '/clean') {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
  }
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify({ ok: true }));
}).listen(8080, '127.0.0.1');
