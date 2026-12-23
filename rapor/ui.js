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
    el('summary').replaceChildren(...summary.map(line => element('p',line)));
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
    const noteRemoved = !!plan.note;
    delete plan.note;
    setPlan(plan, { demo: sample, message: noteRemoved ?
      'Veriler değiştiği için önceki karar notu çıkarıldı. Yeni not hazırlayabilirsiniz.' : '' });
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
      if (file.size > R.maxBytes) throw Error('Dosya boyutu 2 MB sınırını aşıyor.');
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
      if (!response.ok) throw Error();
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
