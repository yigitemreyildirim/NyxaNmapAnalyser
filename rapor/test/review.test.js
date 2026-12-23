'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../report');
const {generateFull} = require('../full');
const {reviewPass, reviewJobs, revise, issue, ReviewError} = require('../review');
const raw = R.validate(require('../ornekler/tam-rapor-qwen35.json'));
const source = R.summarize(R.sourcePlan(raw));
const items = reviewJobs(source,raw.full);

function sampleAnswer({format,review}) {
  return JSON.stringify(Object.fromEntries(format.required.map(key=>[key,
    (review ? 'Düzeltilmiş' : 'İlk') + ' referans metni burada yer alır. Alan adı '+key+'.'
  ])));
}

test('her metin alanının taslağı tamamlandıktan sonra gerçek kaynak bilgisiyle karşılaştırılır', async () => {
  const tasks = [];
  const events = [];
  let before;
  const answer = await generateFull(source,'test',async opt => {
    tasks.push(opt.review ? 'review' : 'draft');
    if (opt.review) {
      assert.ok(before);
      const input = opt.messages.at(-1).content;
      assert.match(input,/İlk referans metni/);
      assert.match(input,/Esas alınacak kayıt bilgisi/);
      assert.doesNotMatch(input,/NYX-014|2026-12-20|EĞT-2026-12|Kimlik Yönetimi/);
    }
    return sampleAnswer(opt);
  },new AbortController().signal,e=>events.push(e),x=>{before=x;});
  assert.deepEqual(tasks,[...Array(8).fill('draft'),...Array(11).fill('review')]);
  assert.deepEqual(answer.review,{fields:17,changed:17});
  assert.match(before.ozet,/İlk referans/);
  assert.match(answer.ozet,/Düzeltilmiş referans/);
  assert.deepEqual(answer.kayitlar.map(x=>x.id),source.rows.map(x=>x.id));
  assert.ok(events.every((e,i)=>e.index===i && e.total===19));
  assert.equal(events.at(-1).phase,'review');
});

test('daha önceki modelin dayanaksız varsayımları denetimi geçemez', () => {
  const row = id => items.find(j=>j.row?.id===id);
  assert.ok(issue(raw.full.takvim,items[1],'takvim'));
  assert.ok(issue(raw.full.yontem,items[4],'yontem'));
  for(const [id,key] of [['NYX-025','takip'],['NYX-018','degerlendirme'],['NYX-012','degerlendirme']]) {
    const job = row(id);
    assert.ok(issue(job.original[key],job,key));
  }
  assert.equal(issue('Kapanış bildirildi ancak belge referansı kayda eklenmedi.',row('NYX-018'),'degerlendirme'),'');
  assert.equal(issue('Referans eksikliği işin tamamlanmadığını göstermez.',items[4],'yontem'),'');
  assert.ok(issue('Hedef tarih girilmediği için iş gecikmiştir.',row('NYX-025'),'degerlendirme'));
});

test('başarılı alan korunur ve yalnızca sorunlu alan yeniden incelenir', async () => {
  const job=items.find(x=>x.row?.id==='NYX-025');
  let calls=0;
  const text='İş planlandı. Sorumlu ve hedef tarih henüz belirlenmedi.';
  const corrected='Ekip sorumluyu ve hedef tarihi birlikte belirleyebilir.';
  const out=await revise(job,'test',async options=>{
    if (++calls===1) return JSON.stringify({degerlendirme:text,takip:job.original.takip});
    assert.deepEqual(options.format.required,['takip']);
    assert.match(options.messages.at(-1).content,/bağımlılık/);
    return JSON.stringify({takip:corrected});
  },new AbortController().signal);
  assert.equal(calls,2);
  assert.deepEqual(out,{degerlendirme:text,takip:corrected});
});

test('iki bozuk yanıt olursa taslak son metin olarak sunulmaz',async()=>{
  for (const invalid of ['{}','bozuk','{"ozet":"Sonraki çalışmayı yarın bitireceğiz."}']) {
    let calls=0;
    await assert.rejects(reviewPass(source,raw.full,async()=>{calls++;return invalid;},new AbortController().signal),ReviewError);
    assert.equal(calls,2);
  }
});

test('inceleme sırasında iptal edilirse sonraki kayda geçilmez',async()=>{
  const c=new AbortController();
  let calls=0;
  await assert.rejects(reviewPass(source,raw.full,async opt=>{
    c.abort(); calls++;
    return sampleAnswer(opt);
  },c.signal),{name:'AbortError'});
  assert.equal(calls,1);
});

test('inceleme bilgisi JSON içinde korunur ve yanlış sayılar reddedilir',()=>{
  const review={fields:17,changed:16};
  const save = info=>R.parse(JSON.stringify({...raw,full:{...raw.full,review:info}}));
  assert.deepEqual(save(review).full.review,review);
  assert.match(R.render(R.summarize(save(review))),/Modelin gözden geçirdiği/);
  assert.match(R.render(R.summarize(raw)),/Model taslağı/);
  for(const bad of [{fields:16,changed:10},{fields:17,changed:18},{fields:17,changed:-1}]) assert.throws(()=>save(bad));
});
