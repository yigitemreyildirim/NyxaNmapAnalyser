'use strict';
// İsteğe bağlı yerel editör. Kayıt dosyalarını okumaz veya saklamaz.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const R = require('./report.js');
const {generateFull,SectionTimeout} = require('./full.js');
const {ReviewError} = require('./review.js');

const files = new Map([
  ['/', ['index.html','text/html']], ['/index.html',['index.html','text/html']],
  ['/style.css',['style.css','text/css']], ['/report.js',['report.js','text/javascript']],
  ['/ui.js',['ui.js','text/javascript']]
]);

// Tarayıcıya yalnızca bu modüldeki sabit hata metinlerini gönder.
class EditorError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function localModel() {
  const model = process.env.NYXA_MODEL || 'qwen3.5:9b';
  if (!/^[a-zA-Z0-9._:/-]{1,90}$/.test(model) || /cloud/i.test(model)) {
    throw new EditorError(400,'NYXA_MODEL için yerel bir model adı seçin.');
  }
  return model;
}

async function draft(messages, signal) {
  const model = localModel();
  for (const seed of [42, 73]) {
    const input = seed === 42 ? messages : [...messages, {role:'user', content:
      'Kısalt. Her alan en fazla sekiz kelime olsun. Zaman, süre veya sayı kullanma. Yalnızca öneri ve soru yaz.'}];
    const content = await chat({model, messages:input, seed, signal, predict:160,
      format:{type:'object', properties:{karar:{type:'string',maxLength:150}, soru:{type:'string',maxLength:150}},
        required:['karar','soru'], additionalProperties:false}});
    try {
      return R.validateDraft(JSON.parse(content));
    } catch {
      // İkinci denemede reddedilen model metnini yeni talimata ekleme.
    }
  }
  throw new EditorError(502,'Modelin taslağı içerik veya biçim denetimini geçemedi. Notu kendiniz yazabilirsiniz.');
}

async function chat({model, messages, seed, signal, format, predict}) {
  const response = await fetch('http://127.0.0.1:11434/api/chat', {
    method:'POST', redirect:'error', signal, headers:{'Content-Type':'application/json'},
    body:JSON.stringify({model, messages, stream:false, think:false, format,
      options:{temperature:0.1, seed, num_ctx:2048, num_batch:128, num_predict:predict}})
  }).catch(() => { throw new EditorError(503,'Ollama bağlantısı kurulamadı. Yerel Ollama hizmetini başlatın.'); });
  if (!response.ok) {
    const detail = await response.json().catch(() => ({}));
    if (response.status === 404) throw new EditorError(503,'Seçilen model bulunamadı. NYXA_MODEL değerini kurulu bir modelle eşleştirin.');
    if (/cuda|out of memory|system memory|allocat/i.test(detail?.error)) {
      throw new EditorError(503,'Ollama modeli yükleyemedi. Ekran kartı ve bellek kullanımını kontrol edin veya daha küçük bir yerel model seçin.');
    }
    throw new EditorError(502,'Ollama isteği işleyemedi. Yerel hizmetin günlüklerini kontrol edin.');
  }
  const answer = await response.json().catch(() => null);
  if (!answer?.done || answer.done_reason === 'length') {
    throw new EditorError(502,'Yarım kalan yanıt rapora eklenmedi. Taslağı yeniden oluşturun.');
  }
  return answer.message?.content;
}

async function writeReport(result, signal, progress, onDraft) {
  const model = localModel();
  const tags = await fetch('http://127.0.0.1:11434/api/tags',{
    redirect:'error',signal:AbortSignal.any([signal,AbortSignal.timeout(10000)])
  }).then(r => r.ok ? r.json() : null).catch(()=>null);
  if (!tags?.models) throw new EditorError(503,'Ollama hizmetine erişilemedi. Yerel Ollama uygulamasını başlatın.');
  const found = tags.models.find(x=>x.name===model || x.name===model+':latest');
  if (!found || found.remote_model || found.remote_host) throw new EditorError(503,'Seçilen model yerel kurulumda bulunamadı. NYXA_MODEL değerini kontrol edin.');
  return generateFull(result,model,chat,signal,progress,onDraft);
}

function createServer(generate = draft, generateReport = writeReport) {
  let busy = false;
  return http.createServer(async (req, res) => {
    const host = '127.0.0.1:' + req.socket.localPort;
    const headers = (status,mime) => {
      res.writeHead(status, {
        'Content-Type':mime + '; charset=utf-8', 'Cache-Control':'no-store',
        'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
        'X-Content-Type-Options':'nosniff'
      });
    };
    const reply = (status, data = '', mime = 'text/plain') => {
      headers(status,mime);
      res.end(data);
    };
    if (req.headers.host !== host) return reply(403);
    if (req.method === 'GET' && files.has(req.url)) {
      const [file, mime] = files.get(req.url);
      return fs.readFile(path.join(__dirname, file), (err, data) => err ? reply(500) : reply(200, data, mime));
    }
    const full = req.url === '/report';
    if (req.method !== 'POST' || (!full && req.url !== '/editor')) return reply(404);
    if (req.headers.origin !== 'http://' + host || req.headers['content-type'] !== 'application/json') return reply(403);
    let messages, result;
    try {
      let body = '';
      let size = 0;
      req.setEncoding('utf8');
      for await (const part of req) {
        size += Buffer.byteLength(part);
        if (size > (full ? R.maxBytes : 1024)) return reply(413);
        body += part;
      }
      if (full) {
        const data = JSON.parse(body);
        if (data.full !== undefined || data.note !== undefined) return reply(400);
        result = R.summarize(data);
        if (!result.rows.length) return reply(400);
      } else {
        messages = R.messages(JSON.parse(body));
      }
    } catch { return reply(400); }
    if (busy) return reply(429,'Başka bir taslak hazırlanıyor. İşlem bitince tekrar deneyin.');
    busy = true;
    const controller = new AbortController();
    const timer = full ? null : setTimeout(() => controller.abort(), 120000);
    res.on('close', () => controller.abort());
    const emit = event => res.write(JSON.stringify(event) + '\n');
    try {
      if (full) {
        headers(200,'application/x-ndjson');
        res.flushHeaders();
        const report = await generateReport(result,controller.signal,progress => emit({progress}),
          draft => emit({draft}));
        if (!res.destroyed) res.end(JSON.stringify({full:R.validateFull(report,result.plan.items)})+'\n');
        return;
      }
      const note = R.validateNote(await generate(messages, controller.signal));
      reply(200, JSON.stringify(note), 'application/json');
    } catch (error) {
      if (res.destroyed) return;
      if (full) {
        const message = error instanceof EditorError ? error.message :
          error instanceof ReviewError ? 'Otomatik inceleme tamamlanamadı. İlk taslak nihai rapor olarak kaydedilmedi. Önceki rapor korundu.' :
          error instanceof SectionTimeout ? 'Bölüm dört dakika içinde tamamlanamadı. Önceki rapor korundu.' :
          'Tam rapor tamamlanamadı. Eksik veya geçersiz içerik kaydedilmedi. Tekrar deneyin.';
        res.end(JSON.stringify({error:message})+'\n');
        return;
      }
      if (controller.signal.aborted) return reply(504, 'Model iki dakika içinde yanıt vermedi. Tekrar deneyin.');
      if (error instanceof EditorError) return reply(error.status, error.message);
      reply(502, 'Yerel editörden geçerli bir taslak alınamadı.');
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
module.exports = {createServer, draft, chat, localModel, writeReport};
