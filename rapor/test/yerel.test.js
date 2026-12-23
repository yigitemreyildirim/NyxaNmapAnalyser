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
