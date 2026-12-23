'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {once} = require('node:events');
const {createServer,draft} = require('../yerel.js');
const R = require('../report.js');
const {counts} = R.summarize(R.demo());
const note = {karar:'Sorumlusu eksik işler için ekip belirlenmesini öneriyorum.',soru:'Kapanış referanslarını kim toplayacak?'};

async function session(t, generate) {
  const server = createServer(generate);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.close(); server.closeAllConnections(); });
  const base = 'http://127.0.0.1:' + server.address().port;
  const post = (data,origin = base) => fetch(base + '/editor',{method:'POST',
    headers:{Origin:origin, 'Content-Type':'application/json'},body:JSON.stringify(data),signal:AbortSignal.timeout(4000)});
  return {base,post};
}

test('yerel sunucu yalnızca arayüz dosyalarını ve geçerli özeti işler', async t => {
  let calls = 0;
  const {base,post} = await session(t, async messages => {
    calls++;
    assert.deepEqual(messages, R.messages(counts));
    return note;
  });
  const ui = await fetch(base + '/', {signal:AbortSignal.timeout(4000)});
  assert.equal(ui.status,200);
  assert.match(await ui.text(),/Düzeltme raporu/);
  assert.equal((await fetch(base + '/ornekler/ornek.json')).status,404);
  assert.equal((await post(counts,'https://example.invalid')).status,403);
  assert.equal((await post({...counts, title:'ek veri'})).status,400);
  assert.equal((await post({data:'x'.repeat(1500)})).status,413);
  assert.equal(calls,0);
  assert.deepEqual(await (await post(counts)).json(),note);
  assert.equal(calls,1);
});

test('model hatası veya yarım taslak rapor olarak dönmez', async t => {
  let step = 0;
  const {post} = await session(t, async () => {
    if (++step === 1) throw Error('iç hata');
    return {karar:'Yarım yanıt.'};
  });
  for (let i=0;i<2;i++) {
    const response = await post(counts);
    assert.equal(response.status,502);
    assert.doesNotMatch(await response.text(),/iç hata|Yarım yanıt/);
  }
});

test('Ollama istek gövdesi ve yanıtı, gerçek modele bağlanmadan', async t => {
  const messages = R.messages(counts);
  let done = true;
  t.mock.method(global,'fetch',async (url, options) => {
    assert.equal(url,'http://127.0.0.1:11434/api/chat');
    assert.equal(options.redirect,'error');
    const body = JSON.parse(options.body);
    assert.deepEqual(body.messages,messages);
    assert.equal(body.stream,false);
    return Response.json({message:{content:JSON.stringify(note)},done});
  });
  assert.deepEqual(await draft(messages, AbortSignal.timeout(4000)),note);
  done = false;
  await assert.rejects(draft(messages, AbortSignal.timeout(4000)),/Yarım/);
});

test('uydurulmuş süre reddedilir, ikinci deneme yalnızca sayımları ve sabit talimatı kullanır', async t => {
  const messages = R.messages(counts);
  let attempts = 0;
  t.mock.method(global,'fetch', async (_, opts) => {
    const body = JSON.parse(opts.body);
    assert.equal(body.options.num_ctx,2048);
    assert.equal(body.options.num_batch,128);
    assert.equal(body.format.properties.karar.maxLength,150);
    assert.ok(!opts.body.includes('üç gün'));
    const value = ++attempts === 1 ? {...note, karar:'Teslim planını üç gün içinde güncelleyelim.'} : note;
    return Response.json({done:true, message:{content:JSON.stringify(value)}});
  });
  assert.deepEqual(await draft(messages,AbortSignal.timeout(4000)),note);
  assert.equal(attempts,2);
  assert.equal(messages.length,2);
});

test('biçim hatasında en fazla bir ek deneme yapılır', async t => {
  let attempts = 0;
  t.mock.method(global,'fetch', async () => {
    attempts++;
    return Response.json({done:true,message:{content:'{' }});
  });
  await assert.rejects(draft(R.messages(counts),AbortSignal.timeout(4000)),/denetimini/);
  assert.equal(attempts,2);
});

test('yükleme sorunu ve kurulu olmayan model ayrı açıklanır, ham hata gösterilmez', async t => {
  let status = 500;
  t.mock.method(global,'fetch',async () => Response.json({error:'test-detayı CUDA error'}, {status}));
  for (const [code, expected] of [[500,/bellek/],[404,/bulunamadı/]]) {
    status = code;
    await assert.rejects(draft(R.messages(counts),AbortSignal.timeout(4000)), err => {
      assert.match(err.message, expected);
      assert.doesNotMatch(err.message,/test-detayı/);
      assert.equal(err.status,503);
      return true;
    });
  }
});
