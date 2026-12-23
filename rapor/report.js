/* Aynı kayıtları tarayıcıda ve Node'da aynı kurallarla raporla. */
(function (root) {
  'use strict';

  const labels = { planned: 'Planlandı', working: 'Sürüyor', review: 'Onay bekliyor', done: 'Kapandı' };
  const priorities = ['Yüksek', 'Orta', 'Düşük'];
  const maxBytes = 2 * 1024 * 1024;
  const maxRows = 500;
  const fields = ['id', 'title', 'owner', 'priority', 'status', 'due', 'action', 'evidence'];
  const dateTR = iso => iso ? iso.split('-').reverse().join('.') : 'Belirtilmedi';
  const today = () => {
    const now = new Date();
    return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  };

  function day(iso) {
    if (typeof iso !== 'string' || !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(iso) ||
        !Number.isFinite(Date.parse(iso)) || new Date(iso).toISOString().slice(0, 10) !== iso) {
      throw Error('Geçerli bir tarih girin (YYYY-AA-GG).');
    }
    return Date.parse(iso) / 86400000;
  }

  function checkObject(obj, allowed, name) {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj) ||
        Object.keys(obj).some(k => !allowed.includes(k))) {
      throw Error(name + ' biçimi tanınmadı. Nyxa JSON şablonunu kullanın.');
    }
  }

  function clean(s = '', size, name, required = false) {
    if (typeof s !== 'string' || /[\u0000-\u0008\u000b-\u000c\u000e-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(s)) {
      throw Error(name + ' alanında geçersiz karakter veya veri türü var.');
    }
    const value = s.normalize('NFC').replace(/\s+/gu, ' ').trim();
    if (required && !value) throw Error(name + ' gerekli.');
    if (value.length > size) throw Error(name + ' en fazla ' + size + ' karakter olabilir.');
    return value;
  }

  function validate(plan) {
    checkObject(plan, ['version', 'name', 'date', 'items', 'note'], 'Dosya');
    if (plan.version !== 1 || !Array.isArray(plan.items) || plan.items.length > maxRows) {
      throw Error('Sürüm 1 biçiminde en fazla ' + maxRows + ' kayıt yüklenebilir.');
    }
    const name = clean(plan.name, 100, 'Rapor adı', true);
    day(plan.date);
    const seen = new Set();
    const items = plan.items.map((x, i) => {
      try {
        checkObject(x, fields, 'Kayıt');
        const id = clean(x.id, 24, 'Kayıt kodu', true).toUpperCase();
        if (!/^[A-Z0-9][A-Z0-9_-]*$/.test(id)) throw Error('Kod için A–Z, rakam, alt çizgi veya tire kullanın.');
        if (seen.has(id)) throw Error('Tekrarlanan kod ' + id + '.');
        seen.add(id);
        if (!priorities.includes(x.priority)) throw Error('Geçersiz öncelik.');
        if (typeof x.status !== 'string' || !Object.hasOwn(labels, x.status)) throw Error('Geçersiz durum.');
        const due = x.due === undefined ? '' : x.due;
        if (due !== '') day(due);
        return {
          id, title: clean(x.title, 140, 'Başlık', true), owner: clean(x.owner, 60, 'Sorumlu'),
          priority: x.priority, status: x.status, due,
          action: clean(x.action, 400, 'Sonraki adım'), evidence: clean(x.evidence, 160, 'Kanıt referansı')
        };
      } catch (err) {
        throw Error((i + 1) + '. kayıt — ' + err.message);
      }
    });
    const result = { version: 1, name, date: plan.date, items };
    if (plan.note !== undefined) result.note = validateNote(plan.note);
    return result;
  }

  function parse(text) {
    if (new TextEncoder().encode(text).length > maxBytes) throw Error('Dosya boyutu 2 MB sınırını aşıyor.');
    let obj;
    try { obj = JSON.parse(text.replace(/^\uFEFF/, '')); }
    catch { throw Error('JSON okunamadı. Dosyanın biçimini kontrol edin.'); }
    return validate(obj);
  }

  function timing(row) {
    if (row.state === 'done') return 'Kapandı';
    if (row.days === null) return 'Tarih gerekli';
    if (row.days < 0) return -row.days + ' gün gecikti';
    if (row.days === 0) return 'Bugün';
    return row.days + ' gün kaldı';
  }

  function nextStep(row) {
    const steps = [];
    if (row.state === 'done') return 'Kapanış referansı kayıtlı.';
    if (!row.owner) steps.push('Sorumlu ata.');
    if (row.days === null) steps.push('Hedef tarih belirle.');
    if (row.days < 0) steps.push('Gecikme nedenini ve güncel planı kaydet.');
    if (row.unconfirmed) steps.push('Kapanış kanıtının referansını ekle.');
    else if (row.state === 'review') steps.push('Kapanış onayını kaydet.');
    if (row.action) steps.push(row.action);
    else if (row.state !== 'review') steps.push('Sonraki adımı belirle.');
    return steps.join(' ');
  }

  function summarize(input) {
    const plan = validate(input);
    const rows = plan.items.map(x => {
      const unconfirmed = x.status === 'done' && !x.evidence;
      const state = unconfirmed ? 'review' : x.status;
      const days = x.due ? day(x.due) - day(plan.date) : null;
      const late = state !== 'done' && days < 0;
      const soon = state !== 'done' && days !== null && days >= 0 && days <= 7;
      const row = { ...x, state, days, late, soon, unconfirmed };
      return { ...row, timing: timing(row), next: nextStep(row) };
    });
    rows.sort((a,b) => Number(a.state === 'done') - Number(b.state === 'done') ||
      Number(b.late) - Number(a.late) || priorities.indexOf(a.priority) - priorities.indexOf(b.priority) ||
      (a.days ?? Infinity) - (b.days ?? Infinity) || a.id.localeCompare(b.id, 'en'));
    const active = rows.filter(x => x.state !== 'done');
    const count = fn => active.filter(fn).length;
    const counts = {
      total: rows.length, closed: rows.length - active.length, open: active.length,
      late: count(x => x.late), soon: count(x => x.soon), high: count(x => x.priority === 'Yüksek'),
      review: count(x => x.state === 'review'), missingEvidence: count(x => x.unconfirmed),
      missingOwner: count(x => !x.owner), missingDate: count(x => !x.due),
      missingAction: count(x => !x.action && x.state !== 'review')
    };
    const percent = counts.total ? Math.round(1000 * counts.closed / counts.total) / 10 : null;
    const summary = [];
    if (!rows.length) summary.push('Henüz kayıt yok. İlerleme oranı hesaplanmadı.');
    else {
      const rate = percent.toLocaleString('tr-TR');
      summary.push(counts.closed
        ? counts.total + ' kayıttan ' + counts.closed + ' tanesi kanıt referansıyla kapandı. Kapanış oranı %' + rate + '.'
        : counts.total + ' kayıt içinde henüz kanıt referansıyla kapanan iş yok.');
      if (!active.length) summary.push('Takip gerektiren açık kayıt kalmadı.');
      else {
        const status = [counts.open + ' açık iş var.'];
        if (counts.high) status.push('Yüksek öncelikli iş sayısı ' + counts.high + '.');
        if (counts.late) status.push(counts.late + ' işin hedef tarihi geçti.');
        else if (counts.missingDate < counts.open) status.push('Tarihi belirlenen işlerde gecikme yok.');
        if (counts.soon) status.push('Bugün ve önümüzdeki yedi gün içinde ' + counts.soon + ' teslim planlandı.');
        summary.push(status.join(' '));
        const first = active[0];
        summary.push('Öncelikli takip — ' + first.id + ' · ' + first.title + ' (' + (first.owner || 'sorumlu atanmadı') + '). ' + first.next);
      }
    }
    const gaps = [
      ['missingEvidence','kayıtta kapanış kanıtı eksik. Onay bekliyor.', x => x.unconfirmed],
      ['missingOwner','açık iş için sorumlu atanmadı.', x => !x.owner],
      ['missingDate','açık işte hedef tarih eksik. Gecikme hesaplanamadı.', x => !x.due],
      ['missingAction','açık iş için sonraki adım yazılmadı.', x => !x.action && x.state !== 'review']
    ].filter(([k]) => counts[k]).map(([k,desc,match]) => {
      const ids = active.filter(match).map(x => x.id);
      return counts[k] + ' ' + desc + ' (' + ids.slice(0, 4).join(', ') + (ids.length > 4 ? ', …' : '') + ')';
    });
    const teams = new Map();
    for (const row of active) {
      if (!teams.has(row.owner)) teams.set(row.owner, []);
      teams.get(row.owner).push(row);
    }
    return {plan, rows, active, counts, percent, summary, gaps, teams};
  }

  const metrics = {
    total: 'toplam', closed: 'kanıt referansıyla kapalı', open: 'açık', late: 'gecikmiş',
    soon: 'bugün veya sonraki yedi günde teslim', high: 'yüksek öncelikli açık',
    review: 'onay bekleyen', missingEvidence: 'kapalı bildirilmiş ancak kanıt referansı eksik',
    missingOwner: 'sorumlusuz açık', missingDate: 'hedef tarihi eksik açık', missingAction: 'sonraki adımı eksik açık'
  };

  // Bu sınırdan yalnızca tam sayılar geçer. Kayıt başlıkları ve diğer metinler yerelde kalır.
  function messages(counts) {
    checkObject(counts, Object.keys(metrics), 'Özet');
    const lines = Object.entries(metrics).map(([key, label]) => {
      const n = counts[key];
      if (!Number.isInteger(n) || n < 0 || n > maxRows) throw Error('Özet sayıları geçersiz.');
      return label + ' = ' + n;
    });
    if (!counts.total || counts.total !== counts.open + counts.closed ||
        counts.late + counts.soon + counts.missingDate > counts.open ||
        counts.missingEvidence > counts.review ||
        Object.keys(metrics).slice(3).some(k => counts[k] > counts.open)) throw Error('Özet tutarsız.');
    return [
      {role: 'system', content: [
        'Bir iç kontrol toplantısı için Türkçe karar notu yazan editörsün. Yalnızca verilen toplu sayımları kullan.',
        'Sayımları tekrar etme. Kategoriler örtüşebilir. Neden, kişi, kurum, tarih, süre, etki veya teknik ayrıntı uydurma.',
        'Yalnızca iki metin alanı olan bir JSON nesnesi döndür. Markdown, bağlantı, sayı ve açıklama ekleme.',
        '“karar” alanına yöneticinin alabileceği somut bir süreç kararını öner. Kesinleşmiş gibi yazma.',
        '“soru” alanına ekibin toplantıda cevaplayabileceği tek bir takip sorusu yaz. Soru işaretiyle bitir.',
        'Her alan en fazla 180 karakter olsun. Doğal, sade Türkçe kullan. Selamlama ve genel övgü ekleme.'
      ].join('\n')},
      {role: 'user', content: [
        'Açık iş yoksa kapanış belgelerinin saklanmasına odaklan. Açık iş varsa yalnızca sıfırdan büyük grupları ele al.',
        'Gecikme veya sorumlu eksikliği varsa önce bu konuda bir karar öner. Soruyu mümkünse diğer bir kayıt eksikliğine ayır.',
        'Eksik kanıt, işin tamamlanmadığını kanıtlamaz. Kanıtın içeriğini görmedin. Eksik tarih gecikme sayılmaz.',
        'Sayımlar', ...lines
      ].join('\n')}
    ];
  }

  function validateNote(obj) {
    checkObject(obj, ['karar', 'soru'], 'Öneri');
    const karar = clean(obj.karar, 180, 'Öneri', true);
    const soru = clean(obj.soru, 180, 'Soru', true);
    if ([karar,soru].some(t => t.length < 12 || /[\d<>#{}[\]_*~|\\\u0060]|https?:|www\./iu.test(t)) ||
        !soru.endsWith('?') || soru.indexOf('?') !== soru.length - 1 || karar.includes('?')) {
      throw Error('Öneri biçimi uygun değil. Metni ve soru işaretini kontrol edin.');
    }
    return {karar, soru};
  }

  function render(result, format = 'txt', note = result.plan.note) {
    if (!result.rows.length) throw Error('Rapor için en az bir kayıt ekleyin.');
    const {plan, rows, counts, summary, gaps, teams} = result;
    const md = format === 'md';
    const escape = t => md ? t.replace(/[\\\u0060*_[\]<>#|~!&]/gu, '\\$&') : t;
    const lines = [];
    const section = title => lines.push('', (md ? '## ' : '') + title, ...(md ? [''] : ['─'.repeat(title.length)]));
    const item = text => lines.push('- ' + escape(text));
    lines.push((md ? '# ' : '') + 'NYXA · ' + escape(plan.name), '',
      'Düzeltme takibi  /  ' + dateTR(plan.date) + '  /  ' + counts.total + ' kayıt');
    section('01   Yönetici özeti');
    summary.forEach(item);
    if (note) {
      const {karar, soru} = validateNote(note);
      lines.push('', md ? '### Editör notu · öneri' : 'Editör notu · öneri', '');
      item(karar);
      item(soru);
    }
    section('02   Durum ve öncelik dağılımı');
    for (const [state, label] of Object.entries(labels)) item(label + ' — ' + rows.filter(r => r.state === state).length);
    lines.push('');
    for (const p of priorities) {
      const group = result.active.filter(r => r.priority === p);
      item(p + ' öncelik — ' + group.length + ' açık, ' + group.filter(r => r.late).length + ' gecikmiş');
    }
    section('03   Sorumlular ve teslim planı');
    if (!teams.size) lines.push('Sorumlu ataması bekleyen veya devam eden iş yok.');
    for (const [owner, group] of teams) {
      item((owner || 'Sorumlu atanmadı') + ' · ' + group.length + ' açık / ' +
        group.filter(x => x.late).length + ' gecikmiş / ' + group.filter(x => x.soon).length +
        ' yakın teslim — ' + group.map(x => x.id).join(', '));
    }
    section('04   Kayıt kalitesi');
    if (!gaps.length) lines.push('Takip için gerekli alanlarda eksik bilgi saptanmadı.');
    else gaps.forEach(item);
    section('05   İş planı ve kapanış kayıtları');
    for (const r of rows) {
      lines.push((md ? '### ' : '') + escape(r.id + ' · ' + r.title), '');
      item(labels[r.state] + ' / ' + r.priority + ' öncelik / ' + (r.owner || 'Sorumlu atanmadı'));
      item('Hedef tarih — ' + dateTR(r.due) + ' · ' + r.timing);
      if (r.state !== 'done') item('Takip — ' + r.next);
      if (r.evidence || r.unconfirmed) item('Kanıt referansı — ' + (r.evidence || 'Eksik, kaynakta kapalı işaretlenmiş.'));
      lines.push('');
    }
    lines.pop();
    section('06   Hesaplama yöntemi');
    item('Bu rapor girilen kayıtlara dayanır. Kanıtların içeriği ve işlerin tamamlanma durumu bağımsız olarak doğrulanmadı.');
    item('Kapalı işlerde kanıt referansı aranır. Referanssız kapanışlar onay bekleyen açık iş sayılır.');
    item('Hedef tarihi rapor gününden önce olan açık işler gecikmiştir. Yakın teslim aralığı rapor gününü ve sonraki yedi takvim gününü kapsar.');
    item('Açık işler önce gecikme durumuna, ardından verilen önceliğe ve hedef tarihe göre sıralanır. Kategoriler örtüşebilir.');
    return lines.join('\n') + '\n';
  }

  function demo() {
    return { version: 1, name: 'Bilgi güvenliği · Aralık değerlendirmesi', date: '2026-12-23', items: [
      { id:'NYX-014', title:'Erişim yetkilerinin dönemsel onayı', owner:'Kimlik Yönetimi', priority:'Yüksek', status:'working', due:'2026-12-20', action:'Birim yöneticilerinden eksik onayları topla.' },
      { id:'NYX-018', title:'Yedekleme tutanaklarının arşivlenmesi', owner:'Altyapı', priority:'Orta', status:'done', due:'2026-12-24' },
      { id:'NYX-021', title:'Veri saklama takviminin güncellenmesi', owner:'Uyum', priority:'Orta', status:'planned', due:'2026-12-29', action:'Yeni takvimi hukuk biriminin onayına sun.' },
      { id:'NYX-025', title:'İş sürekliliği sorumlularının atanması', priority:'Yüksek', status:'planned', action:'Birimlerin yedek sorumlularını listele.' },
      { id:'NYX-011', title:'Eğitim katılım kayıtlarının tamamlanması', owner:'İnsan Kaynakları', priority:'Düşük', status:'done', due:'2026-12-16', evidence:'EĞT-2026-12 imza listesi' },
      { id:'NYX-012', title:'Değişiklik onay sürecinin belgelenmesi', owner:'Altyapı', priority:'Orta', status:'done', due:'2026-12-18', evidence:'Değişiklik kurulu tutanağı 42' }
    ] };
  }

  const api = { labels, priorities, maxBytes, dateTR, today, validate, parse, summarize, render, messages, validateNote, demo };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Nyxa = api;
})(globalThis);
