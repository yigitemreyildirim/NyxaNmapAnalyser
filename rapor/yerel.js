'use strict';
// İsteğe bağlı yerel editör. Kayıt dosyalarını okumaz veya saklamaz.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const R = require('./report.js');

const files = new Map([
  ['/', ['index.html','text/html']], ['/index.html',['index.html','text/html']],
  ['/style.css',['style.css','text/css']], ['/report.js',['report.js','text/javascript']],
  ['/ui.js',['ui.js','text/javascript']]
]);

async function draft(messages, signal) {
  const model = process.env.NYXA_MODEL || 'qwen3.5:9b';
  if (!/^[a-zA-Z0-9._:/-]{1,90}$/.test(model) || /cloud/i.test(model)) throw Error('Yerel bir model adı gerekli.');
  const response = await fetch('http://127.0.0.1:11434/api/chat', {
    method:'POST', redirect:'error', signal, headers:{'Content-Type':'application/json'},
    body:JSON.stringify({model, messages, stream:false, think:false,
      format:{type:'object', properties:{karar:{type:'string'}, soru:{type:'string'}},
        required:['karar','soru'], additionalProperties:false},
      options:{temperature:0.2, num_predict:300}})
  });
  if (!response.ok) throw Error('Ollama taslak üretemedi.');
  const answer = await response.json();
  if (!answer.done || answer.done_reason === 'length') throw Error('Yarım kalan yanıt.');
  return JSON.parse(answer.message.content);
}

function createServer(generate = draft) {
  let busy = false;
  return http.createServer(async (req, res) => {
    const host = '127.0.0.1:' + req.socket.localPort;
    const reply = (status, data = '', mime = 'text/plain') => {
      res.writeHead(status, {
        'Content-Type':mime + '; charset=utf-8', 'Cache-Control':'no-store',
        'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
        'X-Content-Type-Options':'nosniff'
      });
      res.end(data);
    };
    if (req.headers.host !== host) return reply(403);
    if (req.method === 'GET' && files.has(req.url)) {
      const [file, mime] = files.get(req.url);
      return fs.readFile(path.join(__dirname, file), (err, data) => err ? reply(500) : reply(200, data, mime));
    }
    if (req.method !== 'POST' || req.url !== '/editor') return reply(404);
    if (req.headers.origin !== 'http://' + host || req.headers['content-type'] !== 'application/json') return reply(403);
    let messages;
    try {
      let body = '';
      req.setEncoding('utf8');
      for await (const part of req) {
        body += part;
        if (body.length > 1024) return reply(413);
      }
      messages = R.messages(JSON.parse(body));
    } catch { return reply(400); }
    if (busy) return reply(429);
    busy = true;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 120000);
    res.on('close', () => controller.abort());
    try {
      const note = R.validateNote(await generate(messages, controller.signal));
      reply(200, JSON.stringify(note), 'application/json');
    } catch {
      if (!res.destroyed) reply(502, 'Yerel editörden geçerli bir taslak alınamadı.');
    } finally {
      clearTimeout(timer);
      busy = false;
    }
  });
}

if (require.main === module) {
  const server = createServer();
  server.on('error', () => { console.error('Yerel oturum başlatılamadı.'); process.exitCode = 1; });
  server.listen(0, '127.0.0.1', () => {
    console.log('NYXA · Düzeltme takibi\nTarayıcıda açın  http://127.0.0.1:' + server.address().port +
      '\nOllama modeli  ' + (process.env.NYXA_MODEL || 'qwen3.5:9b') + '\nDurdurmak için Ctrl+C.');
  });
}
module.exports = {createServer, draft};
