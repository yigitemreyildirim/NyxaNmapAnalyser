'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const R = require('../report.js');
const note = {karar:'Geciken işlere sorumlu atanmasını öneriyorum.',soru:'Eksik belgeleri hangi ekip toplayacak?'};
const one = (overrides = {}) => ({...R.demo(), items:[{ ...R.demo().items[0], ...overrides }]});
const read = file => fs.readFileSync(path.join(__dirname,'..','ornekler',file),'utf8').replace(/\r\n/g,'\n');

test('örnek raporun toplamları ve sıralaması', () => {
  const result = R.summarize(R.demo());
  assert.deepEqual(result.counts, {total:6,closed:2,open:4,late:1,soon:2,high:2,review:1,missingEvidence:1,
    missingOwner:1,missingDate:1,missingAction:0});
  assert.equal(result.percent,33.3);
  assert.match(R.render(result), /%33,3/);
  assert.ok(result.gaps.some(x => x.includes('NYX-018')));
  assert.equal(result.rows[0].id,'NYX-014');
  assert.equal(result.rows[0].days,-3);
  assert.equal(result.teams.get('Altyapı').length,1);
});

test('boş rapor yanıltıcı oran veya çıktı vermez', () => {
  const result = R.summarize({...R.demo(),items:[]});
  assert.equal(result.percent,null);
  assert.throws(() => R.render(result), /en az bir/);
  assert.throws(() => R.messages(result.counts));
});

test('kanıtsız kapanış kaynak kaydı değiştirmeden onay bekler', () => {
  const src = one({status:'done',evidence:'    '});
  const result = R.summarize(src);
  assert.equal(result.rows[0].state,'review');
  assert.equal(src.items[0].status,'done');
  assert.equal(result.counts.open,1);
  assert.equal(result.counts.late,1);
  assert.equal(result.percent,0);
  assert.match(R.render(result), /Kanıt referansı — Eksik/);
});

test('referans verilen kapanışlar teslim hesabından çıkar', () => {
  const result = R.summarize(one({status:'done',evidence:'Belge A'}));
  assert.equal(result.percent,100);
  assert.equal(result.counts.late,0);
  assert.equal(result.counts.open,0);
  assert.doesNotMatch(R.render(result),/gün gecikti/);
});

test('rapor günü ve yedinci gün dahil, sekizinci gün ve eksik tarihler hariç', () => {
  for (const [due,soon,late] of [['2026-12-22',0,1],['2026-12-23',1,0],['2026-12-30',1,0],['2026-12-31',0,0],['',0,0]]) {
    const {counts} = R.summarize(one({due}));
    assert.equal(counts.soon,soon);
    assert.equal(counts.late,late);
  }
  assert.equal(R.summarize({...one({due:'2024-03-01'}),date:'2024-02-29'}).rows[0].days,1);
});

test('hatalı tarih, durum, kod, tür ve ek alanlar reddedilir', () => {
  for (const bad of [{due:'2025-02-29'},{due:'2026-12-32'},{due:null},{status:'constructor'},{id:'../isim'},
    {status:['done']},{priority:'acil'},{title:''},{extra:1},{action:'a\u001bb'},{evidence:'x'.repeat(161)}]) {
    assert.throws(() => R.validate(one(bad)), /1\. kayıt/);
  }
  const source = one();
  source.items.push({...source.items[0],id:source.items[0].id.toLowerCase()});
  assert.throws(() => R.validate(source), /2\. kayıt.*Tekrarlanan/);
});

test('JSON sınırları ve UTF-8 işareti', () => {
  assert.throws(() => R.parse('!'));
  assert.throws(() => R.parse('x'.repeat(R.maxBytes+1)),/2 MB/);
  assert.throws(() => R.validate({...one(),items:Array(501).fill({})}));
  const saved = R.validate({...R.demo(),note});
  assert.deepEqual(R.parse('\uFEFF' + JSON.stringify(saved)),saved);
  assert.match(R.render(R.summarize(saved)),/Eksik belgeleri/);
});

test('Markdown alanları düz metin olarak kalır', () => {
  const result = R.summarize(one({title:'<metin>\n# [etiket](adres)'}));
  const md = R.render(result,'md');
  assert.ok(md.includes('\\<metin\\> \\# \\[etiket\\](adres)'));
  assert.ok(R.render(result).includes('<metin> # [etiket](adres)'));
});

test('istem yalnızca sayıları kullanır', () => {
  const result = R.summarize({...one({title:'GİZLİ',owner:'GİZLİ',action:'GİZLİ',evidence:'GİZLİ'}), name:'GİZLİ'});
  const messages = R.messages(result.counts);
  assert.deepEqual(messages.map(x=>x.role),['system','user']);
  assert.doesNotMatch(JSON.stringify(messages), /GİZLİ|NYX-014/);
  assert.throws(() => R.messages({...result.counts,owner:'metin'}));
  assert.throws(() => R.messages({...result.counts,late:'1'}));
  assert.throws(() => R.messages({...result.counts,late:2}));
});

test('geçersiz editör yanıtı rapora eklenmez', () => {
  assert.deepEqual(R.validateNote(note),note);
  for (const bad of [{soru:'yarım'}, {karar:'Kesin olarak 14 tane kayıt var.'}, {soru:'Ne yapmalıyız.'},
    {karar:'Buraya bakın https://example.org'}, {bilgi:'başka'}]) {
    assert.throws(() => R.validateNote({...note,...bad}));
  }
});

test('örnek JSON, TXT ve Markdown çıktıları birbiriyle tutarlı', () => {
  const result = R.summarize(R.parse(read('ornek.json')));
  assert.deepEqual(result.plan,R.validate(R.demo()));
  for (const format of ['txt','md']) assert.equal(read('rapor.'+format),R.render(result,format));
});

test('gündem konuları yalnızca mevcut kayıt türlerinden seçilir', () => {
  const topics = p => R.messages(R.summarize(p).counts)[1].content;
  const [decision,question] = topics(R.demo()).split('\n');
  assert.match(decision,/geciken/);
  assert.doesNotMatch(decision,/sorumlu/);
  assert.match(question,/sorumlusu olmayan/);
  assert.doesNotMatch(question,/geciken/);
  const closed = topics(one({status:'done',evidence:'Belge'}));
  assert.match(closed,/arşiv/);
  assert.doesNotMatch(closed,/geciken|açık|sorumlu/);
  const missing = topics(one({due:'', priority:'Orta'}));
  assert.match(missing,/hedef tarih/);
  assert.doesNotMatch(missing,/geciken/);
  const high = topics(one({priority:'Yüksek',due:'2027-01-31'}));
  assert.match(high,/Aciliyet bilgisi yok/);
  assert.doesNotMatch(high,/geciken/);
});

test('Ollama çıktısında süre uydurma, uzunluk ve çoklu cümle denetimi', () => {
  for (const karar of ['Hedef tarihi yarına kadar yazalım.', 'Tarihleri üç gün içinde ekleyelim.',
      'Bugün tamamlayalım.', 'Yüksek öncelikli işleri hemen değerlendirelim.',
      'Planı güncelleyelim. Bir not ekleyelim.', 'a'.repeat(181)+'.']) {
    assert.throws(() => R.validateDraft({...note,karar}));
  }
  const valid = {karar:'Geciken işler için teslim planını güncelleyelim.',soru:'Sorumlusu olmayan işi kim üstlenecek?'};
  assert.deepEqual(R.validateDraft(valid),valid);
  assert.equal(R.validateNote({...note,karar:'Bugün tamamlayalım.'}).karar,'Bugün tamamlayalım.');
});

test('yerel model örneği tüm kayıtlara ve hesaplara sadık kalır', () => {
  const sample = R.summarize(R.parse(read('ollama-qwen35.json')));
  const original = R.summarize(R.demo());
  assert.deepEqual(sample.plan.items,original.plan.items);
  assert.deepEqual(sample.counts,original.counts);
  assert.deepEqual(sample.summary,original.summary);
  assert.deepEqual(R.validateDraft(sample.plan.note),sample.plan.note);
  for (const ext of ['txt','md']) {
    const output = read('ollama-qwen35.'+ext);
    assert.equal(output,R.render(sample,ext));
    assert.ok(output.includes(sample.plan.note.karar));
    assert.ok(output.includes(sample.plan.note.soru));
  }
});
