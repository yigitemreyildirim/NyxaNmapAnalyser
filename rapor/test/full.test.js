'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {once} = require('node:events');
const R = require('../report');
const {jobs,generateJob,generateFull} = require('../full');
const {createServer,writeReport} = require('../yerel');
const src = R.summarize(R.demo());
const signal = () => AbortSignal.timeout(5000);
const fake = async ({format}) => JSON.stringify(Object.fromEntries(format.required.map(key =>
  [key,'Çalışma alanına ait örnek referans metni — '+key+'.'])));
const makeFull = () => generateFull(src,'yerel-model',fake,signal());

test('toplu değerlendirmeler ve bütün kayıtlar sırayla işlenir', async () => {
  const events = [];
  const full = await generateFull(src,'yerel-model',fake,signal(),p=>events.push(p));
  assert.equal(events.length,src.rows.length*2+7);
  assert.deepEqual(events.map(x=>x.index),Array.from({length:19},(_,i)=>i));
  assert.ok(events.slice(0,8).every(x=>x.phase==='draft'));
  assert.ok(events.slice(8).every(x=>x.phase==='review'));
  assert.deepEqual(full.review,{fields:17,changed:0});
  for(const key of R.paragraphs) assert.ok(full[key].includes(key));
  assert.deepEqual(full.kayitlar.map(x=>x.id),src.rows.map(x=>x.id));
  for (const x of full.kayitlar) {
    assert.ok(x.degerlendirme.includes('degerlendirme'));
    assert.ok(x.takip.includes('takip'));
  }
});

test('üretim için yalnızca ilgili kayıt metni ve durum bilgisi modele gider', () => {
  const plan = R.demo();
  plan.name = 'Gizli proje';
  plan.items[0].owner = 'Gizli ekip';
  plan.items[0].evidence = 'Gizli referans';
  const inputs = jobs(R.summarize(plan));
  const all = JSON.stringify(inputs.map(x=>x.query));
  assert.doesNotMatch(all,/Gizli|NYX-014|2026-12-20/);
  const first = inputs.find(x=>x.id==='NYX-014');
  assert.ok(first.query.includes(plan.items[0].title));
  assert.ok(first.query.includes(plan.items[0].action));
  assert.ok(!first.query.includes(plan.items[1].title));
  assert.doesNotMatch(inputs.find(x=>x.id==='NYX-011').query,/gecik|tarihi geç/i);
  assert.match(inputs.find(x=>x.id==='NYX-018').query,/referans/);
  assert.match(inputs.find(x=>x.id==='NYX-025').query,/atanmadı/);
  assert.throws(()=>jobs(R.summarize({...plan,items:[]})));
});

test('rapor JSON ile yeniden yüklenebilir, tüm referanslar ve başlıklar korunur', async () => {
  const full = await makeFull();
  full.kayitlar.reverse();
  full.edited = true;
  const p = R.parse(JSON.stringify({...src.plan,full}));
  const result = R.summarize(p);
  assert.deepEqual(result.counts,src.counts);
  assert.deepEqual(R.sourcePlan(p),src.plan);
  const text = R.render(result);
  assert.equal((text.match(/^0[1-6]   /gm)||[]).length,6);
  assert.match(text,/Düzenlenmiş metin/);
  assert.match(text,/%33,3/);
  for (const row of src.rows) {
    assert.ok(text.includes(row.id+' · '+row.title));
    if (row.evidence) assert.ok(text.includes(row.evidence));
  }
  assert.equal((R.render(result,'md').match(/^### NYX/gm)||[]).length,6);
});

test('eksik, tekrarlı veya tanınmayan değerlendirmeler yayımlanmaz', async () => {
  const f = await makeFull();
  const wrong = [...f.kayitlar];
  wrong[1] = wrong[0];
  for (const bad of [{ozet:''},{kalite:undefined},{kayitlar:wrong},{kayitlar:wrong.slice(2)},{other:'ek'}]) {
    assert.throws(()=>R.validate({...src.plan,full:{...f,...bad}}));
  }
});

test('işlenmemiş içerik, uydurulmuş tarih ve doğrulama iddiaları yeniden yazdırılır', async () => {
  const job = jobs(src)[1];
  for(const invalid of ['Belgeler bağımsız incelenerek değerlendirme yapılmıştır.',
    'İşin 18 gün içinde tamamlanması gerekiyor.', 'Yazım kuralları hakkında talimatlar verildi.']) {
    let calls = 0;
    const data = await generateJob(job,'test',async q => {
      calls++;
      if (calls===1) return JSON.stringify({kalite:invalid,yontem:'Kapanış için belge referansı gerekir.'});
      assert.ok(!JSON.stringify(q).includes(invalid));
      return fake(q);
    },signal());
    assert.equal(calls,2);
    assert.ok(!data.kalite.includes(invalid));
  }
  await assert.rejects(generateJob(job,'test',async()=>'{',signal()),/denetimden/);
});

test('iptal edildiğinde sonraki modele istek gönderilmez', async () => {
  const ctrl = new AbortController();
  let calls = 0;
  await assert.rejects(generateFull(src,'test',q=>{
    calls++;
    ctrl.abort();
    return fake(q);
  },ctrl.signal),{name:'AbortError'});
  assert.equal(calls,1);
});

test('uzak veya bulunamayan model için içerik gönderilmez', async t => {
  const model = process.env.NYXA_MODEL || 'qwen3.5:9b';
  const mock = t.mock.method(global,'fetch', async url => {
    assert.equal(url,'http://127.0.0.1:11434/api/tags');
    return Response.json({models:[{name:model,remote_host:'uzak'}]});
  });
  await assert.rejects(writeReport(src,signal()),/yerel kurulum/);
  assert.equal(mock.mock.callCount(),1);
});

test('yerel tam rapor akışı, ara durumlar, hatalar ve istek sınırları', async t => {
  const server = createServer(undefined,(data,abort,notify) =>
    data.plan.name === 'geçersiz' ? Promise.reject(Error('gizli ayrıntı')) :
      generateFull(data,'model',fake,abort,notify));
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>{server.close();server.closeAllConnections();});
  const url = 'http://127.0.0.1:'+server.address().port;
  const post = (data,origin = url)=>fetch(url+'/report',{method:'POST',signal:signal(),
    headers:{origin,'content-type':'application/json'},body:JSON.stringify(data)});
  assert.equal((await post(src.plan,'https://example.invalid')).status,403);
  assert.equal((await post({...src.plan,items:[]})).status,400);
  assert.equal((await post({...src.plan,full:{}})).status,400);
  const response = await post(src.plan);
  assert.match(response.headers.get('content-type'),/ndjson/);
  const events = (await response.text()).trim().split('\n').map(x=>JSON.parse(x));
  assert.equal(events[0].progress.index,0);
  assert.equal(events[7].progress.index,7);
  assert.equal(events[8].progress.phase,'review');
  assert.equal(events[19].full.kayitlar.length,6);
  const failure = await (await post({...src.plan,name:'geçersiz'})).text();
  assert.doesNotMatch(failure,/gizli ayrıntı/);
  assert.ok(JSON.parse(failure).error);
});

test('gerçek modelin raporu ve düzenlenmiş metin aynı kayıtlardan üretilir', () => {
  const fs = require('node:fs');
  const read = file => fs.readFileSync(require.resolve('../ornekler/'+file),'utf8').replace(/\r\n/g,'\n');
  for (const name of ['tam-rapor','tam-rapor-qwen35']) {
    const report = R.summarize(R.parse(read(name+'.json')));
    assert.deepEqual(R.sourcePlan(report.plan),src.plan);
    assert.equal(Boolean(report.plan.full.edited),name==='tam-rapor');
    for(const format of ['txt','md']) {
      const rendered = R.render(report,format);
      assert.equal(read(name+'.'+format),rendered);
      assert.ok(rendered.includes('Düzeltme raporu'));
      assert.doesNotMatch(rendered,/\uFFFD|\p{L}\?\p{L}/u);
    }
  }
});

test('düzenleme sırasında kayda dayanmayan varsayımlar görünür',()=>{
  assert.ok(R.reviewText('Liste tamamlanana kadar tarih belirlenemeyeceği belirtiliyor.'));
  assert.ok(R.reviewText('Bu sonuç işin tamamlanmadığını göstermektedir.'));
  assert.equal(R.reviewText('Takvim için sorumlu atanması önerilir.'),'');
});
