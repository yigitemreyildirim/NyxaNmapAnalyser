(() => {
  'use strict';
  const R = window.Nyxa;
  const el = id => document.getElementById(id);
  const text = (id, str) => { el(id).textContent = str; };
  const blank = () => ({version: 1, name: 'Düzeltme raporu', date: R.today(), items: []});
  let report = R.summarize(blank());
  let editing = null, dirty = false, sample = false, creating = false, pending = null;

  function element(type, value, cls) {
    const node = document.createElement(type);
    node.textContent = value;
    if (cls) node.className = cls;
    return node;
  }
  function notify(message = '') {
    text('notice', message);
    el('notice').hidden = !message;
  }
  function matches(row, filter) {
    if (filter === 'all') return true;
    if (filter === 'active') return row.state !== 'done';
    if (filter === 'late' || filter === 'soon') return row[filter];
    return row.state === filter;
  }
  function renderRows() {
    const term = el('query').value.trim().toLocaleLowerCase('tr');
    const list = el('rows');
    list.replaceChildren();
    for (const row of report.rows) {
      if (!matches(row, el('filter').value)) continue;
      const key = [row.id, row.title, row.owner].join(' ').toLocaleLowerCase('tr');
      if (!key.includes(term)) continue;
      const button = element('button', '', 'record');
      button.title = 'Kaydı düzenle';
      const title = element('span','');
      title.append(element('strong',row.title), element('small',
        [row.id, row.owner || 'Sorumlu atanmadı', row.priority].join('  ·  ')));
      const date = element('span', R.dateTR(row.due), 'date');
      date.append(element('small', row.unconfirmed ? 'Kanıt eksik' : row.timing, row.late ? 'late' : ''));
      button.append(title, element('span', R.labels[row.state], 'pill ' + row.state), date,
        el('editPlan').querySelector('svg').cloneNode(true));
      button.onclick = () => editEntry(row.id);
      list.append(button);
    }
    el('none').hidden = !!list.childElementCount;
    text('quantity',list.childElementCount === report.rows.length ? report.rows.length :
      list.childElementCount + ' / ' + report.rows.length);
  }

  function paint() {
    const {plan, counts:c, percent, gaps, summary} = report;
    text('title', plan.name);
    text('asof', R.dateTR(plan.date));
    el('badge').hidden = !sample;
    text('rate', percent === null ? '—' : '%' + percent.toLocaleString('tr-TR'));
    el('ring').setAttribute('stroke-dasharray', (percent || 0) + ' 100');
    text('ratio', c.closed + ' / ' + c.total + ' kayıt kapandı');
    text('openCount', c.open);
    text('lateCount', c.late);
    el('lateCount').classList.toggle('warn', c.late > 0);
    text('soonCount', c.soon);
    text('high', c.high + ' yüksek öncelikli');
    el('summary').replaceChildren(...(plan.full ? [plan.full.ozet] : summary).map(line => element('p',line)));
    text('fullLabel',plan.full ? 'Tam raporu düzenle' : 'Ollama ile tam rapor');
    el('fullButton').disabled = !c.total;
    el('note').hidden = !plan.note;
    if (plan.note) el('note').replaceChildren(element('strong','Editör notu · öneri'),
      element('p', plan.note.karar), element('p', plan.note.soru));
    el('gaps').replaceChildren(...(gaps.length ? gaps.map(line => element('p',line)) :
      [element('p', c.total ? 'Takip alanlarında eksik bilgi yok.' : 'Kayıt eklediğinizde eksik bilgiler burada görünür.', 'ok')]));
    el('empty').hidden = !!c.total;
    el('records').hidden = el('filters').hidden = el('editor').disabled = el('preview').disabled = !c.total;
    renderRows();
  }

  function setPlan(plan, {modified = true, demo = false, message = ''} = {}) {
    report = R.summarize(plan);
    dirty = modified;
    sample = demo;
    el('query').value = '';
    el('filter').value = 'all';
    notify(message);
    paint();
  }

  function update(plan) {
    const noteRemoved = !!(plan.note || plan.full);
    delete plan.note;
    delete plan.full;
    setPlan(plan, { demo: sample, message: noteRemoved ?
      'Veriler değiştiği için eski rapor metni çıkarıldı. Güncel kayıtlarla yeni rapor hazırlayabilirsiniz.' : '' });
  }

  function allowReplace() {
    return !dirty || confirm('Kaydedilmemiş değişiklikler var. Mevcut raporun yerine yenisi açılsın mı?');
  }
  window.addEventListener('beforeunload', e => {
    if (dirty) { e.preventDefault(); e.returnValue = true; }
  });
  el('query').oninput = renderRows;
  el('filter').onchange = renderRows;
  el('example').onclick = () => { if (allowReplace()) setPlan(R.demo(), {demo: true, modified: false}); };
  el('load').onclick = () => el('file').click();
  el('file').onchange = async e => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      if (file.size > R.maxFileBytes) throw Error('Dosya boyutu 12 MB sınırını aşıyor.');
      const plan = R.parse(new TextDecoder('utf-8', {fatal:true}).decode(await file.arrayBuffer()));
      if (allowReplace()) setPlan(plan, {modified:false, message:'Dosya açıldı. ' + plan.items.length + ' kayıt okundu.'});
    } catch (error) {
      notify(error instanceof TypeError ? 'Dosya UTF-8 olarak okunamadı.' : error.message);
    }
  };

  function show(form, data) {
    form.reset();
    for (const field of form.elements) {
      if (field.name && Object.hasOwn(data, field.name)) field.value = data[field.name];
    }
    form.querySelector('.error').textContent = '';
    form.closest('dialog').showModal();
  }
  function save(form, handler) {
    form.onsubmit = e => {
      e.preventDefault();
      try {
        handler(Object.fromEntries(new FormData(form)));
        form.closest('dialog').close();
      } catch (error) { form.querySelector('.error').textContent = error.message; }
    };
  }
  document.querySelectorAll('[data-close]').forEach(b => { b.onclick = () => b.closest('dialog').close(); });
  el('editPlan').onclick = () => { creating = false; show(el('details'), report.plan); };
  el('newPlan').onclick = () => {
    if (allowReplace()) { creating = true; show(el('details'), blank()); }
  };
  save(el('details'), data => {
    if (creating) setPlan({...blank(), ...data});
    else if (data.date !== report.plan.date) update({...report.plan, ...data});
    else setPlan({...report.plan, ...data}, {demo: sample});
  });

  function editEntry(id) {
    editing = id;
    text('entryTitle', id ? 'Kaydı düzenle' : 'Kayıt ekle');
    el('remove').hidden = !id;
    let seq = 1;
    const ids = new Set(report.plan.items.map(r => r.id));
    const code = () => 'NYX-' + String(seq).padStart(3, '0');
    while (ids.has(code())) seq++;
    show(el('edit'), id ? report.plan.items.find(x => x.id === id) : {id:code()});
  }
  el('add').onclick = () => editEntry(null);
  save(el('edit'), data => {
    const items = report.plan.items;
    update({...report.plan, items: editing ? items.map(x => x.id === editing ? data : x) : [...items, data]});
  });
  el('remove').onclick = () => {
    if (!editing || !confirm(editing + ' kodlu kayıt rapordan çıkarılsın mı?')) return;
    update({...report.plan, items: report.plan.items.filter(r => r.id !== editing)});
    el('entry').close();
  };

  const localServer = location.protocol === 'http:' && location.hostname === '127.0.0.1';
  el('editor').onclick = () => {
    text('prompt', R.messages(report.counts).map(x => x.content).join('\n\n'));
    el('generate').disabled = !localServer;
    text('aiInfo', localServer ? 'Yalnızca bu bilgisayardaki Ollama kullanılır.' :
      'Ollama için rapor klasöründe “node yerel.js” komutunu çalıştırıp gösterilen adresi açın.');
    el('removeNote').hidden = !report.plan.note;
    show(el('aiForm'), report.plan.note || {});
  };
  el('ai').onclose = () => { pending?.abort(); pending = null; };
  el('generate').onclick = async () => {
    const fields = el('aiForm').elements;
    if ((fields.karar.value || fields.soru.value) && !confirm('Alanlardaki metin yeni taslakla değiştirilsin mi?')) return;
    const request = new AbortController();
    pending = request;
    el('generate').disabled = true;
    fields.karar.readOnly = fields.soru.readOnly = true;
    text('aiInfo','Taslak hazırlanıyor…');
    try {
      const response = await fetch('/editor', {method:'POST', headers:{'Content-Type':'application/json'},
        body:JSON.stringify(report.counts), redirect:'error', signal:request.signal});
      if (!response.ok) {
        const detail = await response.text();
        if (!detail || detail.length > 200) throw Error();
        if (pending === request) text('aiInfo', detail);
        return;
      }
      const note = R.validateNote(await response.json());
      if (request !== pending) return;
      fields.karar.value = note.karar;
      fields.soru.value = note.soru;
      text('aiInfo','Yerel taslak hazır. Rapora eklemeden önce okuyup düzenleyin.');
    } catch {
      if (pending === request) text('aiInfo','Geçerli bir taslak alınamadı. Ollama ve model ayarlarını kontrol edin veya notu kendiniz yazın.');
    } finally {
      if (!pending || pending === request) {
        pending = null;
        el('generate').disabled = false;
        fields.karar.readOnly = fields.soru.readOnly = false;
      }
    }
  };
  save(el('aiForm'), data => setPlan({...report.plan, note: R.validateNote(data)}, {demo:sample}));
  el('removeNote').onclick = () => {
    const next = {...report.plan};
    delete next.note;
    setPlan(next, {demo:sample});
    el('ai').close();
  };

  const writer = el('writer');
  const writerForm = el('writerForm');
  const progress = el('writerProgress');
  const generate = el('generateFull');
  const sectionLabels = {ozet:'Yönetici özeti',takvim:'Öncelikler ve teslim planı',
    kalite:'Sorumluluklar ve kayıt kalitesi',kararlar:'Yönetim gündemi ve izleme',yontem:'Yöntem ve sınırlar'};
  let activeJob, work;
  function setWriterBusy(busy) {
    progress.hidden = !busy;
    generate.disabled = !localServer || busy;
    el('discardFull').hidden = busy || !report.plan.full;
    el('writing').hidden = el('writerActions').hidden = busy || !work;
    text('writerClose',busy ? 'Üretimi durdur' : 'Vazgeç');
  }
  function showFull(full, draft) {
    work = full ? structuredClone(full) : null;
    const box = el('writing');
    box.replaceChildren();
    if (work) {
      const originalRows = new Map((draft?.kayitlar || []).map(row=>[row.id,row]));
      function field(source,key,title) {
        const label = element('label',title);
        const area = element('textarea','');
        area.value = source[key];
        area.required = true;
        area.rows = 4;
        area.maxLength = source === work ? 4000 : 3000;
        const warning = element('small','','reviewHint');
        const check = () => {
          warning.textContent = R.reviewText(area.value);
          warning.hidden = !warning.textContent;
        };
        check();
        area.oninput = () => { source[key] = area.value; work.edited = true; check(); };
        label.append(area);
        box.append(label,warning);
        const previous = (source===work ? draft : originalRows.get(source.id))?.[key];
        if (previous && previous !== source[key]) {
          const compare = element('details','','comparison');
          compare.append(element('summary','İlk taslakla karşılaştır'),element('p',previous));
          box.append(compare);
        }
      }
      for (const key of ['ozet','takvim','kalite']) field(work,key,sectionLabels[key]);
      const records = new Map(work.kayitlar.map(x=>[x.id,x]));
      for (const row of report.rows) {
        box.append(element('h3',row.id + ' · ' + row.title),
          element('small',[R.labels[row.state],row.owner || 'Atanmadı',R.dateTR(row.due),row.action,row.evidence].filter(Boolean).join(' / ')));
        const record = records.get(row.id);
        field(record,'degerlendirme','Değerlendirme');
        field(record,'takip','Öneri');
      }
      box.append(element('h3','Sonuç'));
      for (const key of ['kararlar','yontem']) field(work,key,sectionLabels[key]);
    }
    setWriterBusy(false);
    text('generateFull',work ? 'Yeniden oluştur' : 'Tam raporu oluştur');
  }
  el('fullButton').onclick = () => {
    showFull(report.plan.full);
    writerForm.querySelector('.error').textContent = '';
    text('writerState',(work?.review ? 'Ollama incelemesinden geçmiş kayıt. ' : work ? 'Kayıtlı metni düzenleyebilirsiniz. ' : '') + (localServer ?
      'Ollama önce taslağı yazacak, ardından metni kaynak kayıtlarla karşılaştırıp düzeltecek. İki aşama birkaç dakika sürebilir.' :
      'Ollama ile üretim için rapor klasöründe “node yerel.js” çalıştırıp gösterilen adresi açın.'));
    writer.showModal();
    writer.scrollTop = 0;
  };
  writer.onclose = () => {
    activeJob?.abort();
    activeJob = null;
    work = null;
    el('writing').replaceChildren();
  };
  el('discardFull').onclick = () => {
    if (!confirm('Üretilen metin çıkarılsın mı? Düzeltme kayıtları korunur.')) return;
    const plan = {...report.plan};
    delete plan.full;
    setPlan(plan,{demo:sample});
    writer.close();
  };
  generate.onclick = async () => {
    if (work && !confirm('Yeni üretim başarılı olursa ekrandaki taslak değişecek. Devam edilsin mi?')) return;
    const job = new AbortController();
    activeJob = job;
    progress.value = 0;
    setWriterBusy(true);
    text('writerState','Yerel modele bağlanılıyor…');
    writerForm.querySelector('.error').textContent = '';
    try {
      const response = await fetch('/report',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify(R.sourcePlan(report.plan)),redirect:'error',signal:job.signal});
      if (!response.ok) throw Error(response.status === 429 ? 'Başka bir rapor hazırlanıyor.' : 'Rapor isteği işlenemedi.');
      const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = '', complete, initial;
      while (true) {
        const {value,done} = await reader.read();
        if (activeJob !== job) return;
        if (done) break;
        const lines = (buffer+value).split('\n');
        buffer = lines.pop();
        for (const line of lines) {
          const event = JSON.parse(line);
          if (event.error) throw Error(event.error);
          if (event.progress) {
            const {index,total,label,phase} = event.progress;
            progress.max = total;
            progress.value = index;
            const stage = phase === 'review' ? 'İnceleme ve düzeltme' : 'Taslak yazımı';
            text('writerState',stage+' · '+(index+1)+' / '+total+' · '+label);
          }
          if (event.draft) initial = R.validateFull(event.draft,report.plan.items);
          if (event.full) complete = R.validateFull(event.full,report.plan.items);
        }
      }
      if (!complete?.review || buffer.trim()) throw Error('İnceleme tamamlanmadı. Önceki rapor korundu.');
      showFull(complete,initial);
      const {fields,changed} = complete.review;
      text('writerState',complete.model+' modelinin incelediği '+fields+' metin alanından '+changed+' tanesi değişti. '+
        (changed ? 'Bu pencereyi kapatmadan önce ilk taslakla karşılaştırabilirsiniz. ' : '')+
        'Model yanılabilir. Kaydederken yalnızca son metin saklanır.');
    } catch (error) {
      if (activeJob === job) text('writerState',error instanceof TypeError ?
        'Yerel sunucuya bağlantı kesildi. Önceki rapor korundu.' : error.message);
    } finally {
      if (activeJob === job) { activeJob = null; setWriterBusy(false); }
    }
  };
  writerForm.onsubmit = e => {
    e.preventDefault();
    if (activeJob || !work) return;
    try {
      setPlan({...report.plan,full:work},{demo:sample});
      writer.close();
      el('preview').click();
    } catch (error) {
      writerForm.querySelector('.error').textContent = error.message;
    }
  };

  function download(ext, content) {
    const a = document.createElement('a');
    const mime = {txt:'text/plain', md:'text/markdown', json:'application/json'}[ext];
    a.href = URL.createObjectURL(new Blob([content], {type:mime + ';charset=utf-8'}));
    a.download = 'Nyxa-' + report.plan.date + '.' + ext;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  }
  el('backup').onclick = () => {
    download('json', JSON.stringify(report.plan, null, 2) + '\n');
    dirty = false;
    notify('JSON indirme işlemi başlatıldı. Sekmeyi kapatmadan önce dosyanızı kontrol edin.');
  };
  function compose(output) {
    output.replaceChildren();
    const headings = new Set(report.rows.map(row => row.id + ' · ' + row.title));
    for (const line of R.render(report).split('\n')) {
      if (!line || /^─+$/.test(line)) continue;
      const tag = line.startsWith('NYXA · ') ? 'h2' : /^0\d   /.test(line) ? 'h3' :
        headings.has(line) || line === 'Editör notu · öneri' ? 'h4' : 'p';
      output.append(element(tag, line.replace(/^- /,'')));
    }
  }
  el('preview').onclick = () => {
    text('copyState','');
    const label = report.plan.full ? 'Tam rapor · '+report.plan.full.model : 'Standart rapor';
    text('reportType',label+' · '+R.render(report).split(/\s+/).filter(x=>/\p{L}/u.test(x)).length+' kelime');
    compose(el('output'));
    el('reportView').showModal();
    el('reportView').scrollTop = 0;
  };
  el('copy').onclick = async () => {
    try {
      await navigator.clipboard.writeText(R.render(report));
      text('copyState','TXT raporu panoya kopyalandı.');
    } catch {
      const range = document.createRange();
      range.selectNodeContents(el('output'));
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      text('copyState','Metin seçildi. Kopyalamak için Ctrl+C kullanın.');
    }
  };
  el('print').onclick = () => {
    compose(el('printout'));
    window.print();
  };
  window.addEventListener('afterprint', () => text('printout',''));
  for (const ext of ['txt','md']) el(ext).onclick = () => download(ext, R.render(report,ext));
  paint();
})();
