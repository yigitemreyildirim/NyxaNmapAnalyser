/* Aynı kayıtları tarayıcıda ve Node'da aynı kurallarla raporla. */
(function (root) {
  'use strict';

  const labels = { planned: 'Planlandı', working: 'Sürüyor', review: 'Onay bekliyor', done: 'Kapandı' };
  const priorities = ['Yüksek', 'Orta', 'Düşük'];
  const maxBytes = 2 * 1024 * 1024;
  const maxFileBytes = 12 * 1024 * 1024;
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
    checkObject(plan, ['version', 'name', 'date', 'items', 'note', 'full'], 'Dosya');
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
    if (plan.full !== undefined) result.full = validateFull(plan.full, items);
    return result;
  }

  const paragraphs = ['ozet','takvim','kalite','kararlar','yontem'];
  function reviewText(value) {
    const s = value.toLocaleLowerCase('tr');
    if (/belirlenemeyeceğ|mümkün değildir|zorunlu|şarttır|tamamlanana kadar|olmadan.{0,45}(?:yapılamaz|edilemez|belirlenemez)/u.test(s)) {
      return 'Bu ön koşul kayıtta açıkça belirtilmiş mi? Kaynakta yoksa çıkarın veya öneri olarak ifade edin.';
    }
    if (/fiil[iî] tamamlanma durumu mevcut değil|tamamlanmadığını|tamamlandığını|bağımsız.{0,50}incelen|doğrulanmış|kanıtlanmış/u.test(s)) {
      return 'Fiilî tamamlanma ve kanıt içeriği bağımsız olarak doğrulanmadı. Bu ifadeyi kayıttaki bilgilerle karşılaştırın.';
    }
    if (/acilen|derhal|tamamlanması beklen|öngörülmektedir|neden olmuştur|kaynaklanmaktadır/u.test(s)) {
      return 'Aciliyet, tahmin veya neden belirten ifadeleri kaynaktaki bilgilerle karşılaştırın.';
    }
    return '';
  }

  function validateFull(data, items) {
    checkObject(data, ['model','kayitlar','edited','review',...paragraphs], 'Tam rapor');
    const ids = new Set(items.map(x => x.id));
    if (!items.length || !Array.isArray(data.kayitlar) || data.kayitlar.length !== ids.size) {
      throw Error('Tam rapor bütün kayıtları kapsamalıdır.');
    }
    const result = {model:clean(data.model,90,'Model',true)};
    if (data.edited === true) result.edited = true;
    if (data.review !== undefined) {
      checkObject(data.review,['fields','changed'],'İnceleme');
      const {fields,changed} = data.review;
      if (fields !== paragraphs.length + 2 * items.length ||
          !Number.isInteger(changed) || changed < 0 || changed > fields) {
        throw Error('İnceleme sayıları kayıtlarla eşleşmiyor.');
      }
      result.review = {fields,changed};
    }
    if (!/^[a-zA-Z0-9._:/-]+$/.test(result.model)) throw Error('Geçersiz model adı.');
    for (const field of paragraphs) result[field] = clean(data[field],4000,'Bölüm metni',true);
    result.kayitlar = data.kayitlar.map(x => {
      checkObject(x,['id','degerlendirme','takip'],'Kayıt değerlendirmesi');
      if (!ids.delete(x.id)) throw Error('Raporda tekrarlı veya bilinmeyen kayıt kodu var.');
      return {id:x.id, degerlendirme:clean(x.degerlendirme,3000,'Değerlendirme',true),
        takip:clean(x.takip,3000,'İzleme önerisi',true)};
    });
    return result;
  }

  // Yerel sunucuya yalnızca temel plan gider. Önceki taslaklar yeni üretime katılmaz.
  function sourcePlan({version,name,date,items}) {
    return {version,name,date,items};
  }

  function parse(text) {
    const bytes = new TextEncoder().encode(text).length;
    if (bytes > maxFileBytes) throw Error('Dosya boyutu 12 MB sınırını aşıyor.');
    let obj;
    try { obj = JSON.parse(text.replace(/^\uFEFF/, '')); }
    catch {
      if (bytes > maxBytes) throw Error('Dosya boyutu 2 MB sınırını aşıyor.');
      throw Error('JSON okunamadı. Dosyanın biçimini kontrol edin.');
    }
    if (bytes > maxBytes && !obj?.full) throw Error('Dosya boyutu 2 MB sınırını aşıyor.');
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
      ['missingEvidence','kayıtta kapanış kanıtının referansı eksik. Onay bekliyor.', x => x.unconfirmed],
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
    soon: 'teslimi yaklaşan', high: 'yüksek öncelikli açık',
    review: 'onay bekleyen', missingEvidence: 'kapalı bildirilmiş ancak kanıt referansı eksik',
    missingOwner: 'sorumlusuz açık', missingDate: 'hedef tarihi eksik açık', missingAction: 'sonraki adımı eksik açık'
  };

  // Konular ayrı seçilir. Toplu sayılardan aynı işte iki eksik olduğu çıkarılamaz.
  const topics = [
    ['late', 'geciken işler için teslim planını güncelleme', 'gecikmeyi gidermek için atılacak ilk adım'],
    ['missingOwner', 'sorumlusu bulunmayan iş için ekip içinde sorumlu belirleme', 'sorumlusu olmayan işleri kimin üstleneceği'],
    ['missingEvidence', 'kapanış kaydına eksik belge referansını ekleme', 'belge referansını sağlayacak kişi'],
    ['missingDate', 'tarihi belirtilmeyen işlere hedef tarih belirleme', 'eksik hedef tarihini kimin belirleyeceği'],
    ['missingAction', 'yapılacak bir sonraki adımı belirleme', 'sonraki adımı kayda ekleyecek kişi'],
    ['review', 'bekleyen kapanış onaylarını inceleme', 'kapanışı kimin onaylayacağı'],
    ['soon', 'yaklaşan teslimler için hazırlığı gözden geçirme', 'teslim öncesi kalan adımlar'],
    ['high', 'yüksek öncelikli işlerin durumunu değerlendirme', 'bu işlerde öncelikle ele alınacak adım'],
    ['open', 'devam eden işlerin ilerlemesini gözden geçirme', 'açık işlerde atılacak ilk adım'],
    ['closed', 'kapanış belgelerini arşivleme', 'arşivlenen kapanış belgelerine nasıl erişileceği']
  ];

  function messages(counts) {
    checkObject(counts, Object.keys(metrics), 'Özet');
    for (const key of Object.keys(metrics)) {
      const n = counts[key];
      if (!Number.isInteger(n) || n < 0 || n > maxRows) throw Error('Özet sayıları geçersiz.');
    }
    if (!counts.total || counts.total !== counts.open + counts.closed ||
        counts.late + counts.soon + counts.missingDate > counts.open ||
        counts.missingEvidence > counts.review || counts.missingAction + counts.review > counts.open ||
        Object.keys(metrics).slice(3).some(k => counts[k] > counts.open)) throw Error('Özet tutarsız.');
    const selected = topics.filter(([key]) => counts[key] > 0 &&
      !(key === 'closed' && counts.open) && !(key === 'review' && counts.missingEvidence));
    const [decision, other] = selected;
    const question = other && !['open','high','soon'].includes(other[0]) ? other : decision;
    const focus = ([key, action, followUp], isQuestion) =>
      (isQuestion ? 'soru — ' + followUp : 'karar — ' + action) +
      ' (' + metrics[key] + ' kayıt sayısı = ' + counts[key] + ')';
    const agenda = [focus(decision, false), focus(question, true)];
    if ([decision, question].some(([key]) => key === 'missingEvidence')) {
      agenda.push('Eksik olan bilgi belge referansıdır. Bu konudaki her cümlede “referans” sözcüğünü kullan. Belgenin eksik olduğunu söyleme.');
    }
    if (decision[0] === 'missingOwner') {
      agenda.push('Sorumluyu ekip seçsin. Belirli bir kişiye veya unvana görev verme.');
    }
    if (decision[0] === 'high') {
      agenda.push('Öncelik yalnızca iş sırasını belirtir. Aciliyet bilgisi yok. “Hemen”, “şimdi” veya “acilen” deme.');
    }
    return [
      {role: 'system', content: [
        'Türkçe toplantı notu yaz. JSON içinde iki kısa cümle döndür. Her cümle en fazla on iki kelime olsun.',
        'karar alanında tek bir eylem öner. Öneriyi “-alım” veya “-elim” ile kur ve noktayla bitir.',
        'soru alanında doğrudan ekibe tek bir soru sor. Soru işaretiyle bitir.',
        'Her alan yalnızca kendi konusuna değinsin. İki grubun aynı kayıtlardan oluştuğunu varsayma.',
        'Süre ve takvim taahhüdü verme. Bugün, yarın, gün sayısı veya benzer zaman ifadesi yazma.',
        'Sayı, ad, neden veya ek görev yazma. Eksik veya gecikmiş olduğu belirtilmeyen bir işi öyle gösterme.'
      ].join('\n')},
      {role: 'user', content: agenda.join('\n')}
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

  function validateDraft(obj) {
    const note = validateNote(obj);
    // Süre ve öncelik taahhütleri sayımlardan çıkarılamaz. Elle girilen notlara uygulanmaz.
    const words = (note.karar + ' ' + note.soru).toLocaleLowerCase('tr').match(/\p{L}+/gu) || [];
    const calendar = /^(?:bugün|yarın|dün|hafta|saat|pazartesi|salı|çarşamba|perşembe|cuma|pazar|derhal|hemen|acilen|aylık|yıllık|dakika|gün(?!cel|dem))/u;
    const amounts = /^(?:ay|yıl|iki|üç|dört|beş|altı|yedi|sekiz|dokuz|on|yirmi|otuz|kırk|elli)$/u;
    const informal = /^(?:sen|sana|senden|kimsin|soruyoruz|etelim)$/u;
    if (words.some(word => calendar.test(word) || amounts.test(word) || informal.test(word)) ||
        !/^[^.!?;]+[.]$/u.test(note.karar) || !/^[^.!?;]+[?]$/u.test(note.soru)) {
      throw Error('Taslakta uygunsuz ifade, ek süre veya birden çok cümle var.');
    }
    return note;
  }

  function render(result, format = 'txt', note = result.plan.note) {
    if (!result.rows.length) throw Error('Rapor için en az bir kayıt ekleyin.');
    if (result.plan.full) return renderFull(result, format, note);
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
      item('Karar önerisi — ' + karar);
      item('Takip sorusu — ' + soru);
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

  function renderFull(result, format, note) {
    const {plan, rows, active, counts:c, teams, percent} = result;
    const f = plan.full;
    const byId = new Map(f.kayitlar.map(x => [x.id,x]));
    const md = format === 'md';
    const lines = [];
    const safe = t => md ? t.replace(/[\\\u0060*_[\]<>#|~!&]/gu, '\\$&') : t;
    function heading(level, title) {
      if (lines.length) lines.push('');
      lines.push((md ? '#'.repeat(level) + ' ' : '') + safe(title));
      if (!md && level < 3) lines.push('─'.repeat(Math.min(title.length, 76)));
    }
    const paragraph = t => lines.push('',safe(t));
    const entry = t => lines.push('- ' + safe(t));
    heading(1, 'NYXA · ' + plan.name);
    const version = f.edited ? 'Düzenlenmiş metin' : f.review ? 'Modelin gözden geçirdiği rapor' : 'Model taslağı';
    paragraph('Düzeltme raporu  /  ' + dateTR(plan.date) + '  /  ' + version + ' · ' + f.model);
    heading(2,'01   Yönetici özeti');
    paragraph(c.total + ' kayıt  ·  ' + c.closed + ' kapalı  ·  ' + c.open + ' açık  ·  %' + percent.toLocaleString('tr-TR') + ' kapanış');
    paragraph(f.ozet);
    heading(2,'02   Öncelikler ve teslim planı');
    paragraph(f.takvim);
    lines.push('');
    const list = (label, group) => {
      if (group.length) entry(label + ' (' + group.length + ') — ' + group.map(x=>x.id).join(', '));
    };
    list('Yüksek öncelikli açık işler',active.filter(x=>x.priority==='Yüksek'));
    list('Gecikenler',active.filter(x=>x.late));
    list('Yakın teslimler',active.filter(x=>x.soon));
    list('Hedef tarihi beklenenler',active.filter(x=>!x.due));
    list('Onay bekleyenler',active.filter(x=>x.state==='review'));
    if (!c.open) entry('Takip gerektiren açık iş yok.');
    heading(2,'03   Sorumluluklar ve kayıt kalitesi');
    paragraph(f.kalite);
    if (teams.size) {
      lines.push('');
      for (const [owner, group] of teams) list(owner || 'Sorumlu atanmadı', group);
      list('Kapanış referansı beklenenler',active.filter(x=>x.unconfirmed));
      list('Sonraki adımı eksik olanlar',active.filter(x=>!x.action && x.state!=='review'));
    }
    heading(2,'04   Kayıt bazında değerlendirme');
    for (const row of rows) {
      const part = byId.get(row.id);
      heading(3,row.id+' · '+row.title);
      paragraph([labels[row.state],row.priority+' öncelik',row.owner || 'Sorumlu atanmadı'].join('  /  '));
      lines.push('');
      entry('Hedef tarih — ' + dateTR(row.due) + (row.state==='done' || !row.due ? '' : ' · ' + row.timing));
      if (row.action && row.state!=='done') entry('Kayıtlı adım — ' + row.action);
      if (row.unconfirmed) entry('Kapanış bildirildi. Belge referansı henüz kayda girilmedi.');
      if (row.evidence) entry('Kanıt referansı — ' + row.evidence);
      paragraph(part.degerlendirme);
      paragraph('Öneri — ' + part.takip);
    }
    heading(2,'05   Yönetim gündemi ve izleme');
    paragraph(f.kararlar);
    if (note) {
      heading(3,'Editör notu · öneri');
      paragraph(note.karar);
      paragraph(note.soru);
    }
    heading(2,'06   Yöntem ve sınırlar');
    paragraph(f.yontem);
    paragraph('Bu raporda yalnızca kayıt alanları değerlendirildi. Belge içerikleri ve işlerin fiilen tamamlanıp tamamlanmadığı bağımsız olarak doğrulanmadı. Eksik bir referans, işin yapılmadığını göstermez.');
    paragraph('Kapanış oranı, belge referansıyla kapatılan kayıtların toplam kayıtlara oranıdır. Yakın teslim aralığı rapor günü ile sonraki yedi takvim gününü kapsar. Bir kayıt birden fazla grupta yer alabilir.');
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

  const api = { labels, priorities, maxBytes, maxFileBytes, dateTR, today, validate, parse, summarize, render, messages, validateNote, validateDraft, validateFull, sourcePlan, paragraphs, reviewText, demo };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Nyxa = api;
})(globalThis);
