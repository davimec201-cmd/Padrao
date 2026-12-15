/* Caso do Dia: o catálogo público é compartilhado; tentativas e XP ficam no Copeiro. */
(function (global) {
  'use strict';
  const STORE = 'copeiro.residencia.catalogo.v1';
  const DATE = /^\d{4}-\d{2}-\d{2}$/;
  const obj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
  const str = (x) => typeof x === 'string' && !!x.trim();
  const clip = (x, n) => typeof x === 'string' ? x.slice(0, n) : '';
  const normalize = (x) => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[\s–—-]+/g, ' ').trim();
  const https = (x) => { try { return new URL(x).protocol === 'https:'; } catch (_) { return false; } };

  function catalogoValido(c) {
    if (!obj(c) || c.schema_version !== 1 || !str(c.revision) || !obj(c.scope)
        || !str(c.scope.exam) || !str(c.scope.area) || !Array.isArray(c.scope.years) || !c.scope.years.length
        || !c.scope.years.every(Number.isInteger) || !Array.isArray(c.topics) || !c.topics.length
        || !Array.isArray(c.cases) || !c.cases.length) return false;
    const ids = new Set();
    for (const t of c.topics) {
      if (!obj(t) || !str(t.id) || ids.has(t.id) || !str(t.title) || !Array.isArray(t.aliases) || !t.aliases.every(str))
        return false;
      ids.add(t.id);
      const f = t.frequency;
      if (f !== null && (!obj(f) || !Array.isArray(f.editions) || !f.editions.length
          || new Set(f.editions).size !== f.editions.length || !f.editions.every((n) => c.scope.years.includes(n))
          || !Number.isInteger(f.question_count) || !Number.isInteger(f.denominator) || f.question_count < 1
          || f.question_count > f.denominator || !Array.isArray(f.references) || !f.references.every(str) || !str(f.detail))) return false;
    }
    const cases = new Set();
    for (const x of c.cases) {
      if (!obj(x) || !str(x.id) || cases.has(x.id) || !ids.has(x.topic_id)
          || !['initial','review'].includes(x.phase) || ![x.title,x.stem,x.clue,x.question].every(str)
          || !Array.isArray(x.choices) || x.choices.length < 2 || x.choices.length > 6 || !x.choices.every(str)
          || !Number.isInteger(x.answer_index) || x.answer_index < 0 || x.answer_index >= x.choices.length
          || !obj(x.feedback) || ![x.feedback.decision,x.feedback.clue,x.feedback.contrast].every(str) || !https(x.source_url)) return false;
      cases.add(x.id);
    }
    if (c.exam_questions !== undefined && !Array.isArray(c.exam_questions)) return false;
    const exams = new Set();
    for (const e of c.exam_questions || []) {
      if (!obj(e) || !str(e.id) || exams.has(e.id) || !ids.has(e.topic_id) || !c.scope.years.includes(e.year)
          || !Number.isInteger(e.number) || e.number < 1 || e.number > 100 || !str(e.title) || !https(e.pdf_url)
          || !['A','B','C','D'].includes(e.answer_key) || !https(e.key_url) || !str(e.feedback)) return false;
      exams.add(e.id);
    }
    return true;
  }

  function normaliza(saved) {
    const d = obj(saved) ? saved : {};
    const attempts = (Array.isArray(d.attempts) ? d.attempts : []).flatMap((a) => {
      if (!obj(a) || !str(a.caseId) || !str(a.topicId) || !Number.isFinite(a.at) || !DATE.test(a.day) || !Number.isFinite(Date.parse(a.day))) return [];
      const out = {};
      for (const field of ['eventId','caseId','topicId','caseTitle','topicTitle','revision','initial','final','reason','study','note']) out[field] = clip(a[field], 700);
      for (const field of ['assisted','decision','clue','reasoning']) out[field] = a[field] === true;
      return [Object.assign(out, {at:a.at, day:a.day, choice:Number.isInteger(a.choice) ? a.choice : null})];
    }).sort((a,b) => a.at - b.at);
    return {
      mode: d.mode === 'semestre' ? 'semestre' : 'ferias',
      attempts,
      exams: (Array.isArray(d.exams) ? d.exams : []).filter((a) => obj(a) && str(a.id) && Number.isFinite(a.at)
        && ['A','B','C','D'].includes(a.answer) && ['A','B','C','D'].includes(a.key)).map((a) => ({id:clip(a.id,200),
          topicId:clip(a.topicId,120), at:a.at, answer:a.answer, key:a.key, day:clip(a.day,10),
          title:clip(a.title,160), year:Number.isInteger(a.year) ? a.year : null, number:Number.isInteger(a.number) ? a.number : null})),
      drafts: obj(d.drafts) ? Object.fromEntries(Object.entries(d.drafts).filter(([k,v]) =>
        str(k) && obj(v)).map(([k,v]) => [k, {
          initial:clip(v.initial,700), final:clip(v.final,700), reason:clip(v.reason,700),
          stage:Math.max(0,Math.min(2,Math.trunc(Number(v.stage)) || 0)), revision:clip(v.revision,80),
          assisted:v.assisted === true, choice:Number.isInteger(v.choice) ? v.choice : null
        }])) : {}
    };
  }

  function topicFor(catalog, subject) {
    const key = normalize(subject);
    if (!key || !catalog) return null;
    const found = catalog.topics.filter((t) => [t.title,...t.aliases].some((s) => normalize(s) === key));
    return found.length === 1 ? found[0] : null;
  }
  function schoolFor(catalog, subject) {
    const key = normalize(subject);
    if (!key) return null;
    return (catalog?.school_tracks || []).find((t) => normalize(t.title.replace(/,/g,'')) === normalize(String(subject).replace(/,/g,'')) || (t.aliases || []).some(a => normalize(a) === key)) || null;
  }
  function areaReport(catalog, picks) {
    const lastById = new Map(picks.map(a => [a.id,a]));
    return (catalog?.scope?.areas || []).map(a => {
      const eligible = catalog.exam_questions.filter(e => e.area_id === a.id);
      const tried = eligible.map(e => lastById.get(e.id)).filter(Boolean);
      return { ...a, eligible:eligible.length, tried:tried.length, correct:tried.filter(x => x.answer === x.key).length };
    });
  }
  function status(attempts, topic) {
    const rows = attempts.filter((a) => a.topicId === topic);
    if (!rows.length) return 'Não treinado';
    const ok = (a) => !a.assisted && a.decision && a.clue && a.reasoning;
    const last = rows[rows.length - 1];
    if (!ok(last)) return 'Em treino';
    return rows.some((a) => ok(a) && a.caseId !== last.caseId && a.day < last.day)
      ? 'Consistente' : 'Consolidando';
  }
  function xpFor(attempts) { return new Set(attempts.map((a) => a.caseId)).size * 10; }
  function levelFor(xp) {
    // Marcos crescentes e vitalícios: 0, 30, 80, 150...
    let level = 1;
    while (xp >= (level + 1) * (level + 1) * 10 - 10) level++;
    return { level, next:(level + 1) * (level + 1) * 10 - 10 };
  }
  function plusDays(day, n) {
    const d = new Date(day + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0,10);
  }
  function queue(catalog, state, day, topic) {
    if (!catalog) return [];
    const rows = state.attempts;
    const result = [];
    for (const t of catalog.topics) {
      if (topic && topic !== t.id) continue;
      const bank = catalog.cases.filter((c) => c.topic_id === t.id);
      const done = rows.filter((a) => a.topicId === t.id);
      const initial = done.find((a) => bank.some((c) => c.id === a.caseId && c.phase === 'initial'));
      for (const c of bank) {
        if (rows.some((a) => a.caseId === c.id)) continue;
        if (c.phase === 'review') {
          if (initial && day >= plusDays(initial.day, 3)) result.push({c, priority:0});
        } else result.push({c, priority:1});
      }
    }
    return result.sort((a,b) => a.priority - b.priority).map((x) => x.c);
  }
  function el(tag, text, cls) {
    const n = document.createElement(tag);
    if (text) n.textContent = text;
    if (cls) n.className = cls;
    return n;
  }
  const lit = (tag, text) => el(tag, text, 'sub');
  function btn(label, fn, strong) {
    const b = el('button', label, 'bt ' + (strong ? 'bt-azul' : 'bt-fantasma'));
    b.type = 'button';
    b.addEventListener('click', fn);
    return b;
  }
  function link(label, url) {
    const a = el('a', label);
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    return a;
  }

  function create(api) {
    const q = (id) => document.getElementById(id);
    let catalog = null, pedido = false, erro = false, ultimaConsulta = 0;
    let filter = '', current = null, draft = null, selected = null, finished = false, ava = null, mastered = false;
    let activeSubject = '';
    let examOpen = false, examActive = null, examResult = null, examArea='*', examTopic='';
    const state = () => api.state().residencia;
    const today = () => api.today();
    const reset = () => { current=null; draft=null; selected=null; finished=false; ava=null; mastered=false; examOpen=false; examActive=null; examResult=null; examArea='*'; examTopic=''; };
    const save = () => { api.save(); };
    const panel = () => q('residenciaPainel');
    const titleFor = (id) => catalog?.topics.find((t) => t.id === id)?.title || id;

    async function refresh(force) {
      if (pedido || (!force && Date.now() - ultimaConsulta < 60 * 1000)) return;
      pedido = true;
      ultimaConsulta = Date.now();
      try {
        const opt = {cache:'no-store', credentials:'omit'};
        if (typeof AbortSignal !== 'undefined' && AbortSignal.timeout) opt.signal = AbortSignal.timeout(7000);
        const reply = await fetch('./residencia-catalogo.json', opt);
        if (!reply.ok) throw new Error('Catálogo indisponível');
        const next = await reply.json();
        if (!catalogoValido(next)) throw new Error('Catálogo inválido');
        if (!catalog || next.revision.localeCompare(catalog.revision, 'pt-BR', {numeric:true}) >= 0) {
          const changed = catalog?.revision !== next.revision;
          catalog = next;
          try { localStorage.setItem(STORE, JSON.stringify(next)); } catch (_) {}
          if (changed && !current && !examActive) render();
        }
        erro = false;
      } catch (_) {
        erro = true;
        if (!catalog) console.warn('[copeiro] sem catálogo de residência válido');
      } finally {
        pedido = false;
        renderHint(activeSubject);
        renderProgresso();
        if (!current && !examActive) render();
      }
    }
    function frequency(t) {
      if (!t?.frequency) return '';
      const f = t.frequency;
      return f.editions.length + ' de ' + catalog.scope.years.length + ' edições · '
        + f.question_count + '/' + f.denominator + ' questões de ' + (f.area_title || catalog.scope.area);
    }
    function frequencyDetails(t) {
      if (!t?.frequency) return null;
      const d = el('details');
      d.append(el('summary', 'Onde caiu na ' + catalog.scope.exam));
      d.append(lit('p', frequency(t) + '. Ingresso ' + t.frequency.editions.join(', ') + '.'));
      d.append(lit('p', t.frequency.references.join(' · ')));
      d.append(lit('p', t.frequency.detail));
      d.append(link('Arquivo da AMRIGS', 'https://www.amrigs.org.br/prova-edic-anter/'));
      return d;
    }
    function renderHint(subject) {
      activeSubject = subject;
      const hint = q('residenciaFocoDica');
      const box = q('residenciaFoco');
      if (!hint || !box) return;
      const t = topicFor(catalog, subject);
      const school = schoolFor(catalog,subject);
      const area = catalog?.scope?.areas?.find(a => a.id === t?.area_id);
      const label = t?.frequency ? 'AMRIGS ' + (area?.short || catalog.scope.area) + ' · ' + t.frequency.editions.length + '/' + catalog.scope.years.length + ' edições · ' + t.frequency.question_count + '/' + t.frequency.denominator + ' questões'
        : school ? 'AMRIGS · ver temas desta unidade' : '';
      if (hint.textContent !== label) hint.textContent = label;
      hint.hidden = !label;
      const b = q('residenciaFocoAbrir');
      if (b) {
        const priority = queue(catalog, state(), today(), t?.id || '').length;
        const name = t && !t.frequency ? (priority ? 'Caso do Dia: treinar este tema' : 'Caso do Dia: ver tema') : 'Caso do Dia';
        if (b.textContent !== name) b.textContent = name;
        b.hidden = !!label;
      }
    }
    function focusPicker(input) {
      if (!input || input.dataset.residenciaLigada) return;
      input.dataset.residenciaLigada = '1';
      const hint = lit('p','');
      hint.setAttribute('role','status');
      hint.hidden = true;
      input.insertAdjacentElement('afterend',hint);
      const paint = () => {
        const t = topicFor(catalog,input.value);
        hint.textContent = t?.frequency ? t.title + ' · ' + frequency(t) + ' na AMRIGS.'
          : schoolFor(catalog,input.value) ? 'Há temas desta unidade nas cinco edições analisadas. Veja as referências no Caso do Dia.' : '';
        hint.hidden = !hint.textContent;
      };
      input.addEventListener('input',paint);
      paint();
    }
    function renderHistorico() {
      const block = q('residenciaHistorico');
      if (!block) return;
      block.replaceChildren(el('h2','Histórico clínico'));
      const rows = state().attempts;
      const exams = state().exams;
      if (exams.length) {
        const details=el('details');
        details.append(el('summary','Questões oficiais · ' + exams.length + ' tentativa(s)'));
        for (const a of exams.slice(-20).reverse()) details.append(lit('p',a.day.split('-').reverse().join('/')
          + ' · ' + a.year + ' Q' + a.number + ' · marcou ' + a.answer + ' · chave ' + a.key));
        if (exams.length > 20) details.append(lit('p','Últimas 20 tentativas. Todas ficam no backup.'));
        block.append(details);
      }
      if (!rows.length) return block.append(lit('p','Os casos concluídos aparecem aqui, separados dos blocos de foco.'));
      const list = el('div',null,'residencia-lista');
      for (const a of rows.slice(-30).reverse()) {
        const label = a.topicTitle || titleFor(a.topicId);
        const sum = a.assisted ? 'com ajuda' : [a.decision,a.clue,a.reasoning].filter(Boolean).length + '/3 sem ajuda';
        const detail = el('details');
        detail.append(el('summary', a.day.split('-').reverse().join('/') + ' · ' + label + ' · ' + sum));
        if (a.caseTitle) detail.append(lit('p',a.caseTitle));
        if (a.note) detail.append(lit('p','Pra anotar: ' + a.note));
        for (const [k,v] of [['Hipótese inicial',a.initial],['Decisão',a.final],['Minha justificativa',a.reason]]) {
          if (v) detail.append(lit('p',k + ': ' + v));
        }
        list.append(detail);
      }
      if (rows.length > 30) block.append(lit('p','Últimas 30 tentativas. Todas ficam no backup.'));
      block.append(list);
    }
    function renderProgresso() {
      const block = q('residenciaMapa');
      if (!block) return;
      const s = state();
      const xp = xpFor(s.attempts);
      const l = levelFor(xp);
      const painel = el('div', null, 'pg-nivel');
      painel.append(el('h3','Nível ' + l.level),el('b',xp + ' de ' + l.next + ' XP'));
      const barra = el('progress');
      barra.max = l.next;
      barra.value = xp;
      barra.setAttribute('aria-label', 'XP até o próximo nível');
      painel.append(barra,lit('p','O XP conta os casos praticados. O domínio exige acertar a decisão, a pista e a justificativa sem ajuda.'));
      block.replaceChildren(painel);
      if (!catalog) {
        block.append(lit('p', erro ? 'Catálogo indisponível. Reconecte para carregar os temas.' : 'Carregando temas…'));
        return;
      }
      const list = el('div', null,'residencia-lista');
      const caseTopics = new Set(catalog.cases.map(c => c.topic_id));
      for (const t of catalog.topics.filter(t => caseTopics.has(t.id))) {
        const wrap = el('div',null,'residencia-item');
        const label = status(s.attempts,t.id);
        const titulo = el('div', null, 'pg-tema');
        const selo = el('span', label, 'pg-status');
        selo.dataset.estado = label;
        titulo.append(el('strong', t.title), selo);
        wrap.append(titulo);
        const rows = s.attempts.filter((a) => a.topicId === t.id);
        const last = rows.at(-1);
        const message = label === 'Não treinado' ? 'Experimenta o primeiro caso.'
          : label === 'Consistente' ? 'Dois casos diferentes, em dias diferentes, com justificativa sem ajuda.'
          : label === 'Consolidando' ? 'Volta num caso diferente, em outro dia.'
          : last?.assisted ? 'Tenta a próxima variação antes de abrir as alternativas.'
          : !last?.decision ? 'Treina a escolha da decisão.'
          : !last?.clue ? 'Revê qual pista diferencia as hipóteses.' : 'Pratica justificar por que a pista muda a decisão.';
        wrap.append(lit('p',message));
        const f = frequencyDetails(t);
        if (f) wrap.append(f);
        wrap.append(btn('Ver casos do tema',() => api.open(t.id),false));
        list.append(wrap);
      }
      block.append(list);
      const overall = areaReport(catalog,s.exams);
      if (overall.length) {
        const overview = el('details');
        overview.append(el('summary','Progresso na prova inteira'));
        renderAreas(overview,overall);
        overview.append(lit('p','Acerto usa a última tentativa de cada questão, não é estimativa da tua nota na prova.'));
        block.insertBefore(overview, list);
      }
    }
    function renderAreas(box, report) {
      const rows=el('div',null,'residencia-lista');
      for (const a of report) {
        const row = el('div',null,'residencia-item');
        row.append(el('strong',a.title),lit('p',a.questions_per_edition + '/100 na prova · ' +
          (a.tried ? a.correct + '/' + a.tried + ' certas no treino' : 'Ainda sem tentativas')));
        const bar = el('progress');
        bar.max = Math.max(1,a.eligible); bar.value = a.tried;
        bar.setAttribute('aria-label',a.tried + ' de ' + a.eligible + ' questões já vistas em ' + a.title);
        row.append(bar);
        rows.append(row);
      }
      box.append(rows);
    }
    function render() {
      const box = panel();
      if (!box) return;
      box.replaceChildren();
      if (current) return renderCase(box);
      if (examOpen) return renderExam(box);
      const s = state();
      const xp = xpFor(s.attempts);
      const lv = levelFor(xp);
      box.append(el('h2','Caso do Dia'),lit('p','Raciocínio clínico em poucos minutos · Nível ' + lv.level + ' · ' + xp + ' XP'));
      if (catalog?.exam_questions?.length) box.append(btn('Questões oficiais · 5 áreas',() => {
        examOpen = true; examArea='*'; examTopic=filter === '*' ? '' : filter; render(); headingFocus();
      },false));
      const modes = el('div',null,'residencia-botoes');
      modes.setAttribute('role','group'); modes.setAttribute('aria-label','Ritmo de estudo');
      for (const [id,title] of [['ferias','Férias'],['semestre','Semestre']]) {
        const b = btn(title,() => { state().mode = id; save(); render(); },s.mode === id);
        b.setAttribute('aria-pressed',String(s.mode === id)); modes.append(b);
      }
      box.append(modes);
      box.append(lit('p',s.mode === 'ferias'
        ? 'Férias: pratique a prova inteira ou revise um caso. Sem meta obrigatória.'
        : 'Um caso curto ligado ao teu assunto de Foco. Se não houver correspondência, o teu estudo segue sem sugestão.'));
      if (!catalog) {
        box.append(lit('p',erro ? 'Sem catálogo salvo. Abre com internet uma vez pra baixar os casos.' : 'Carregando catálogo compartilhado…'));
        box.append(btn('Tentar de novo',() => refresh(true),false)); return;
      }
      box.append(lit('p',erro ? 'Usando o catálogo salvo neste aparelho.' : 'Mesmo catálogo do Plantão UPA'));
      const school = schoolFor(catalog,activeSubject);
      if (school && (filter === '' || filter === 'uc-' + school.id)) {
        const crosswalk=el('details');
        crosswalk.append(el('summary','Tua UC na AMRIGS'));
        crosswalk.append(lit('p',school.title + ' · tópicos relacionados no plano de referência da 7ª fase. Não é a frequência da UC inteira.'));
        for (const topic of catalog.topics.filter(t => school.topic_ids.includes(t.id))) {
          crosswalk.append(btn(topic.title,() => { examOpen=true; examArea='*'; examTopic=topic.id; render(); headingFocus(); },false));
        }
        box.append(crosswalk);
      }
      const chosen = filter === '*' ? null : catalog.topics.find((t) => t.id === filter) || (s.mode === 'semestre' ? topicFor(catalog,activeSubject) : null);
      const select = el('select');
      select.setAttribute('aria-label','Tema dos casos');
      const any = el('option','Todos os temas'); any.value = '*'; select.append(any);
      if (s.mode === 'semestre') {
        const active = el('option','Tema do bloco de estudo'); active.value = ''; select.append(active);
      }
      for (const t of catalog.topics.filter(t => t.id === chosen?.id || catalog.cases.some(c => c.topic_id === t.id))) {
        const option = el('option',t.title); option.value = t.id; select.append(option);
      }
      select.value = chosen?.id || (filter === '*' || s.mode === 'ferias' ? '*' : '');
      select.addEventListener('change',() => { filter = select.value; render(); });
      box.append(select);
      const f = frequencyDetails(chosen);
      if (f) box.append(f);
      const eligible = queue(catalog,s,today(),chosen?.id);
      const suggestions = s.mode === 'semestre' && !chosen && filter !== '*' ? [] : eligible;
      const alreadyToday = s.attempts.some((a) => a.day === today());
      if (s.mode === 'semestre' && alreadyToday) box.append(lit('p','Tu já treinou hoje. Se quiser, pode fazer outro, mas não precisa.'));
      const show = s.mode === 'semestre' ? suggestions.slice(0,1) : suggestions;
      const group = el('div',null,'residencia-lista');
      for (const c of show) {
        const b = btn((c.phase === 'review' ? 'Revisar: ' : 'Treinar: ') + titleFor(c.topic_id), () => start(c), true);
        group.append(b);
      }
      if (!show.length) {
        group.append(lit('p',s.mode === 'semestre' && !chosen && filter !== '*' ? 'Seleciona um tema aqui ou escolhe um assunto correspondente em Foco.'
          : 'Sem casos novos liberados neste recorte. A variação volta três dias depois da primeira tentativa.'));
      }
      box.append(group);
      const revisit = catalog.cases.filter((c) => (!chosen || chosen.id === c.topic_id) && s.attempts.some((a) => a.caseId === c.id));
      if (revisit.length) {
        const details = el('details');
        details.append(el('summary','Refazer casos concluídos (sem XP adicional)'));
        for (const c of revisit) details.append(btn(c.title,() => start(c),false));
        box.append(details);
      }
      const data = el('details');
      data.append(el('summary','Catálogo e integração com o Plantão'));
      data.append(lit('p','O catálogo atualiza automaticamente quando o app tem internet. Teu progresso fica no aparelho; transfere por arquivo só se quiser.'));
      data.append(btn('Atualizar catálogo',() => refresh(true),false),btn('Exportar progresso',exportProgress,false),btn('Importar do Plantão',() => file.click(),false));
      const file = el('input'); file.type = 'file'; file.accept = '.json,application/json'; file.hidden = true;
      const msg = lit('p',''); msg.setAttribute('role','status');
      file.addEventListener('change',async () => {
        const input = file.files?.[0];
        if (!input) return;
        try {
          if (input.size > 2_000_000) throw new Error();
          const report = importProgress(JSON.parse(await input.text()));
          renderHistorico(); renderProgresso(); renderHint(activeSubject);
          msg.textContent = report + ' tentativa(s) nova(s) importada(s). Duplicadas não contam duas vezes.';
        } catch (_) { msg.textContent = 'Não consegui importar esse arquivo de progresso.'; }
        file.value = '';
      });
      data.append(file,msg);
      box.append(data);
    }
    function renderExam(box) {
      box.append(el('h2','Questões oficiais da AMRIGS'));
      box.append(btn('Voltar ao Caso do Dia',() => { examOpen=false; examActive=null; examResult=null; render(); headingFocus(); },false));
      if (!catalog?.exam_questions?.length) {
        box.append(lit('p','Ainda não há questões oficiais disponíveis no catálogo salvo.'));
        box.append(btn('Atualizar catálogo',() => refresh(true),false)); return;
      }
      if (examActive) {
        const e = examActive;
        box.append(el('h3','Ingresso ' + e.year + ' · Questão ' + e.number));
        box.append(lit('p','Abre a página do caderno e volta aqui pra registrar tua letra. O PDF precisa de internet.'));
        box.append(link('Abrir questão no caderno',e.pdf_url));
        if (examResult) {
          box.append(el('p',(examResult.answer === e.answer_key ? 'Acertou. ' : 'Resposta esperada: ' + e.answer_key + '. ') + e.feedback));
          box.append(link('Conferir gabarito definitivo',e.key_url));
          box.append(btn('Outra questão',() => { examActive=null; examResult=null; render(); headingFocus(); },true));
          return;
        }
        const group = el('div',null,'residencia-botoes');
        group.setAttribute('role','group'); group.setAttribute('aria-label','Sua alternativa');
        for (const answer of ['A','B','C','D']) group.append(btn(answer,() => {
          if (examResult) return;
          examResult = {id:e.id,topicId:e.topic_id,at:Date.now(),day:today(),answer,key:e.answer_key,title:e.title,year:e.year,number:e.number};
          state().exams.push(examResult); save(); render(); renderHistorico(); headingFocus();
        },false));
        box.append(group); return;
      }
      const questions = catalog.exam_questions;
      if (catalog.scope.areas?.length) return renderIntegralExam(box);
      const currentTopic = filter !== '*' && (catalog.topics.find((t) => t.id === filter) || topicFor(catalog,activeSubject));
      const chosen = currentTopic?.id || '*';
      const select = el('select');
      select.setAttribute('aria-label','Tema das questões oficiais');
      const all = el('option','Todos os temas'); all.value='*'; select.append(all);
      for (const t of catalog.topics) {
        if (t.id !== chosen && !questions.some((e) => e.topic_id === t.id)) continue;
        const opt=el('option',t.title); opt.value=t.id; select.append(opt);
      }
      select.value=chosen;
      select.addEventListener('change',() => { filter=select.value; render(); });
      box.append(select);
      const visible = questions.filter((e) => chosen === '*' || e.topic_id === chosen).sort((a,b) => {
        const priority = (e) => {
          const last = state().exams.findLast((x) => x.id === e.id);
          return !last ? 0 : last.answer !== last.key ? 1 : 2;
        };
        return priority(a)-priority(b) || b.year-a.year || a.number-b.number;
      });
      if (!visible.length) box.append(lit('p','Nenhuma questão oficial deste tema no primeiro pacote. Podes escolher outro acima.'));
      else {
        const group=el('div',null,'residencia-lista');
        const activate = (e) => { examActive=e; examResult=null; render(); headingFocus(); };
        group.append(btn('Treinar próxima questão',() => activate(visible[0]),true));
        const rest = el('details');
        rest.append(el('summary','Escolher por edição e número'));
        for (const e of visible) rest.append(btn(e.year + ' · Q' + e.number,() => activate(e),false));
        group.append(rest); box.append(group);
      }
      const attempts = state().exams;
      if (attempts.length) box.append(lit('p',attempts.filter((a) => a.answer === a.key).length + '/' + attempts.length
        + ' respostas certas nas questões oficiais. Essa nota não muda o mapa clínico.'));
    }
    function renderIntegralExam(box) {
      const s=state();
      const questions=catalog.exam_questions;
      const report=areaReport(catalog,s.exams);
      box.append(lit('p','Prova inteira: 100 questões, 20 por área. Pediatria é o objetivo, não o único bloco.'));
      const goal=el('details');
      goal.append(el('summary','Meta e equilíbrio da prova'));
      for (const alvo of catalog.scope.targets || []) goal.append(lit('p',alvo));
      renderAreas(goal,report);
      goal.append(lit('p','Banco: ' + questions.length + ' questões com gabarito válido. Não inclui anuladas. Acerto usa a última tentativa em cada questão.'));
      box.append(goal);

      const area = el('select');
      area.setAttribute('aria-label','Área da prova');
      const all = el('option','Geral · rodízio de 5 áreas'); all.value='*'; area.append(all);
      for (const a of report) { const opt=el('option',a.title); opt.value=a.id; area.append(opt); }
      area.value=examArea;
      area.addEventListener('change',() => { examArea=area.value; examTopic=''; render(); });
      box.append(area);
      const byArea = questions.filter(e => examArea==='*' || e.area_id===examArea);
      const filtered = examTopic ? byArea.filter(e => e.topic_id===examTopic) : byArea;
      const filterBox=el('details');
      filterBox.append(el('summary','Filtrar tema e edição'));
      const selector=el('select'); selector.setAttribute('aria-label','Tema das questões oficiais');
      const any=el('option','Todos os temas'); any.value=''; selector.append(any);
      const topicsAvailable = new Set(byArea.map(e => e.topic_id));
      for (const t of catalog.topics.filter(t => t.id===examTopic || topicsAvailable.has(t.id))) {
        const choice=el('option',t.title); choice.value=t.id; selector.append(choice);
      }
      selector.value=examTopic; selector.addEventListener('change',() => { examTopic=selector.value; render(); });
      filterBox.append(selector);
      // A lista manual tem edição separada pra poupar rolagem e ainda oferecer o banco completo.
      const years=el('select'); years.setAttribute('aria-label','Edição para escolha manual');
      for (const y of catalog.scope.years.slice().reverse()) { const opt=el('option','Ingresso ' + y); opt.value=String(y); years.append(opt); }
      const manual=el('select'); manual.setAttribute('aria-label','Questão por edição e número');
      const paintManual=() => {
        manual.replaceChildren();
        for (const e of filtered.filter(e => e.year===Number(years.value)).sort((a,b) => a.number-b.number)) {
          const opt=el('option','Q' + e.number + ' · ' + (report.find(a=>a.id===e.area_id)?.short || e.area_id));
          opt.value=e.id; manual.append(opt);
        }
        manual.disabled = !manual.options.length;
      };
      years.addEventListener('change',paintManual); paintManual();
      const openQuestion = (e) => { if (!e) return; examActive=e; examResult=null; render(); headingFocus(); };
      filterBox.append(years,manual,btn('Abrir questão escolhida',() => openQuestion(filtered.find(e => e.id===manual.value)),false));
      const topic = catalog.topics.find(t=>t.id===examTopic);
      if (examTopic && topic) {
        const evidence=frequencyDetails(topic);
        if(evidence)box.append(evidence);
      }
      if (filtered.length) {
        let next = filtered;
        if (examArea==='*' && !examTopic) {
          const worst = report.slice().sort((a,b) => a.tried-b.tried ||
            (a.tried ? a.correct/a.tried : 0) - (b.tried ? b.correct/b.tried : 0))[0];
          const bucket = next.filter(e=>e.area_id===worst?.id);
          if(bucket.length) next=bucket;
        }
        const last=new Map(s.exams.map(a=>[a.id,a]));
        const rank=e=>{ const a=last.get(e.id);return !a?0:a.answer!==a.key?1:2; };
        const suggested = next.slice().sort((a,b)=>rank(a)-rank(b) || b.year-a.year || a.number-b.number)[0];
        box.append(btn('Treinar próxima questão',() => openQuestion(suggested),true));
        const a=report.find(x=>x.id===suggested.area_id);
        box.append(lit('p',a.title + ' · ingresso ' + suggested.year + ' · questão ' + suggested.number));
      } else box.append(lit('p','Nenhuma questão oficial neste recorte. Escolhe outro tema ou área.'));
      if (examTopic) filterBox.open = true;
      box.append(filterBox);
    }
    function eventKey(a) { return a.eventId || 'copeiro-' + a.at + '-' + a.caseId; }
    function exportProgress() {
      const payload = {schema_version:1, kind:'residencia-progress', attempts:state().attempts.map((a) => ({
        id:eventKey(a), case_id:a.caseId, topic_id:a.topicId, completed_at:new Date(a.at).toISOString(), day:a.day,
        phase:catalog?.cases.find((c) => c.id === a.caseId)?.phase || '',
        correct:a.decision, decision:a.decision, clue:a.clue, justification:a.reasoning, assisted:a.assisted,
        guess:a.initial, final:a.final, reasoning:a.reason, choice_index:a.choice, catalog_revision:a.revision
      }))};
      const uri = URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:'application/json'}));
      const a = el('a'); a.href=uri; a.download='residencia-progress.json'; document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(uri),2000);
    }
    function importProgress(payload) {
      if (!obj(payload) || payload.kind !== 'residencia-progress' || payload.schema_version !== 1
          || !Array.isArray(payload.attempts) || payload.attempts.length > 4000) throw new Error('Formato incorreto');
      const already = new Set(state().attempts.map(eventKey));
      const entries = [];
      for (const a of payload.attempts) {
        const c = catalog?.cases.find((v) => v.id === a?.case_id && v.topic_id === a?.topic_id);
        const at = a?.completed_at ? Date.parse(a.completed_at) : NaN;
        if (!c || !str(a.id) || already.has(a.id) || !Number.isFinite(at) || at > Date.now() + 86400000) continue;
        already.add(a.id);
        entries.push({eventId:clip(a.id,200),caseId:c.id,topicId:c.topic_id,caseTitle:c.title,topicTitle:titleFor(c.topic_id),
          at,day:DATE.test(a.day || '') && Number.isFinite(Date.parse(a.day)) ? a.day : api.day(at),revision:clip(a.catalog_revision,80),
          initial:clip(a.guess,700),final:clip(a.final,700),reason:clip(a.reasoning,700),assisted:a.assisted===true,
          note:clip(c.feedback.note,700),study:clip(c.feedback.study,700),
          decision:a.decision===true || a.correct===true,clue:a.clue===true,reasoning:a.justification===true,
          choice:Number.isInteger(a.choice_index) ? a.choice_index : null});
      }
      state().attempts = [...state().attempts,...entries].sort((a,b) => a.at - b.at);
      save();
      return entries.length;
    }
    function start(c) {
      current = c;
      draft = Object.hasOwn(state().drafts,c.id) ? state().drafts[c.id] : null;
      if (!draft || draft.revision !== catalog.revision) {
        draft = {initial:'',final:'',reason:'',stage:0,assisted:false,choice:null,revision:catalog.revision};
      }
      selected = draft.choice;
      finished = false;
      render();
      headingFocus();
    }
    function headingFocus() {
      const h = panel()?.querySelector('h2');
      if (h) { h.tabIndex = -1; h.focus(); }
    }
    function saveDraft() {
      Object.defineProperty(state().drafts,current.id,{value:draft,enumerable:true,configurable:true,writable:true});
      save();
    }
    function textbox(label,key,wrap) {
      const w = el('label',label,'residencia-campo');
      const ta = el('textarea');
      ta.value = draft[key]; ta.maxLength = 700; ta.rows = 2;
      w.append(ta); wrap.append(w);
      ta.addEventListener('input',() => { draft[key] = ta.value; saveDraft(); });
    }
    function renderCase(box) {
      const c = current;
      // O diagnóstico não vai no título antes da resposta.
      box.append(el('h2',finished ? 'Revisão do raciocínio' : (c.phase === 'initial' ? 'Caso novo' : 'Caso de revisão')));
      box.append(btn('Voltar aos casos',() => { reset(); render(); headingFocus(); },false));
      box.append(el('p',c.stem));
      if (draft.stage === 0 && !finished) {
        textbox('Qual é tua hipótese inicial? Se não souber, escreve o que procuraria.', 'initial', box);
        box.append(btn('Revelar a pista',() => {
          if (!draft.initial.trim()) draft.initial = 'Ainda não sei.';
          draft.stage = 1; saveDraft(); render(); headingFocus();
        },true)); return;
      }
      if (draft.initial) box.append(lit('p','Tua hipótese inicial: ' + draft.initial));
      const clue = el('blockquote',c.clue);
      box.append(el('h3','Nova pista'),clue,el('p',c.question));
      if (!finished && draft.stage === 1) {
        textbox('Qual a tua decisão agora?', 'final', box);
        textbox('Por que a pista te fez manter ou mudar de ideia?', 'reason', box);
        box.append(btn('Ver a explicação', () => {
          if (!draft.final.trim() || !draft.reason.trim()) {
            q('residenciaRetorno').textContent = 'Registra decisão e justificativa ou abre as alternativas se precisar de ajuda.';
            return;
          }
          draft.stage = 2; saveDraft(); render(); headingFocus();
        }, true));
        const feedback = lit('p',''); feedback.id = 'residenciaRetorno'; feedback.setAttribute('role','status'); box.append(feedback);
        box.append(btn('Preciso de ajuda: ver alternativas', () => {
          draft.assisted = true; saveDraft(); render();
        }, false));
        if (draft.assisted) {
          const choices = el('fieldset');
          choices.append(el('legend','Escolhe uma alternativa pra continuar.'));
          c.choices.forEach((v,i) => {
            const label = el('label',null,'residencia-alternativa');
            const input = el('input'); input.type='radio'; input.name='residencia-alternativa'; input.value=String(i);
            input.checked = selected === i;
            input.addEventListener('change',() => { draft.choice=i; selected=i; saveDraft(); });
            label.append(input,document.createTextNode(v)); choices.append(label);
          });
          box.append(choices,btn('Corrigir a escolha', () => {
            if (selected === null) { feedback.textContent = 'Marca uma alternativa.'; return; }
            if (!draft.final.trim()) draft.final = c.choices[selected];
            draft.stage=2; saveDraft(); render(); headingFocus();
          }, true));
        }
        return;
      }
      if (draft.final) box.append(lit('p','Tua decisão: ' + draft.final));
      if (draft.reason) box.append(lit('p','Tua justificativa: ' + draft.reason));
      const feedback = el('div',null,'residencia-explicacao');
      feedback.append(el('h3','O que muda a decisão'));
      for (const [h,p] of [['Decisão',c.feedback.decision],['Pista que pesa',c.feedback.clue],['O que mudaria',c.feedback.contrast]]) {
        const line = el('p'); line.append(el('strong',h + ': '),document.createTextNode(p)); feedback.append(line);
      }
      if (selected !== null) feedback.append(lit('p',selected === c.answer_index ? 'Alternativa correta.' : 'Alternativa esperada: ' + c.choices[c.answer_index]));
      const study = Array.isArray(c.feedback.study) ? c.feedback.study.filter(str).join(' · ')
        : clip(c.feedback.study, 700);
      const note = clip(c.feedback.note, 700);
      const guide = el('details');
      guide.append(el('summary',finished && !mastered
        ? 'O que revisar agora' : 'O que estudar'));
      if (study) guide.append(lit('p',study));
      else guide.append(lit('p','Revê a pista que mais pesou e compara com o cenário que mudaria a decisão.'));
      if (note) {
        const hint = el('p');
        hint.append(el('strong','Pra anotar: '),document.createTextNode(note));
        guide.append(hint);
      }
      guide.append(link('Referência clínica',c.source_url));
      feedback.append(guide);
      box.append(feedback);
      if (finished) {
        box.append(lit('p',ava));
        box.append(btn('Ver Mapa clínico',() => api.progress(),true));
        return;
      }
      if (draft.assisted) {
        box.append(lit('p','Essa tentativa conta como prática. Com ajuda, ela não sobe o domínio.'));
        box.append(btn('Registrar tentativa',() => conclude(selected === c.answer_index,false,false),true)); return;
      }
      const checks = el('fieldset');
      checks.append(el('legend','Confere com a tua resposta. Marca só o que tu explicou antes de ver a correção.'));
      const controls = ['Acertei a decisão','Identifiquei a pista certa','Justifiquei por que ela pesa'].map((s) => {
        const lb = el('label',null,'residencia-alternativa'); const input = el('input'); input.type='checkbox';
        lb.append(input,document.createTextNode(s)); checks.append(lb); return input;
      });
      box.append(checks,btn('Registrar tentativa',() => conclude(...controls.map((n) => n.checked)),true));
    }
    function conclude(decision, clue, reasoning) {
      if (!current || finished) return;
      const s = state();
      const before = xpFor(s.attempts);
      s.attempts.push({
        eventId:global.crypto?.randomUUID?.() || 'copeiro-' + Date.now() + '-' + current.id,
        caseId:current.id, topicId:current.topic_id, caseTitle:current.title, topicTitle:titleFor(current.topic_id),
        at:Date.now(), day:today(), revision:draft.revision, initial:draft.initial, final:draft.final, reason:draft.reason,
        choice:selected, assisted:draft.assisted, decision, clue, reasoning,
        note:clip(current.feedback.note,700),study:clip(current.feedback.study,700)
      });
      delete s.drafts[current.id];
      save();
      const score = xpFor(s.attempts) - before;
      mastered = !draft.assisted && decision && clue && reasoning;
      ava = (score ? 'Tentativa registrada · +' + score + ' XP.' : 'Tentativa registrada · sem XP repetido.') + (mastered ? ' 3/3 sem ajuda.' : '');
      finished = true;
      render(); renderHistorico(); renderProgresso(); renderHint(activeSubject); headingFocus();
    }
    function setFilter(topic) {
      if (topic === 'oficiais') { reset(); filter=''; examOpen=true; }
      else if (typeof topic==='string' && topic.startsWith('treinar-')) { reset(); examTopic=topic.slice(8); examOpen=true; }
      else if (typeof topic === 'string') { if (topic !== filter || examOpen) reset(); filter = topic; }
      render();
    }
    function init() {
      try { const cached=JSON.parse(localStorage.getItem(STORE) || 'null'); if (catalogoValido(cached)) catalog=cached; } catch (_) {}
      q('residenciaFocoAbrir')?.addEventListener('click',() => api.open(topicFor(catalog,activeSubject)?.id || ''));
      q('residenciaFocoDica')?.addEventListener('click',() => {
        const topic=topicFor(catalog,activeSubject);
        if (topic && !catalog?.cases.some(c=>c.topic_id===topic.id)) api.open('treinar-'+topic.id);
        else api.open(topic?.id || '');
      });
      q('residenciaVoltarFoco')?.addEventListener('click',() => api.focus());
      document.addEventListener('visibilitychange',() => { if (document.visibilityState === 'visible') refresh(false); });
      global.addEventListener('focus',() => refresh(false));
      global.addEventListener('online',() => refresh(true));
      render(); renderHistorico(); renderProgresso(); refresh(true);
    }
    return {init, setFilter, renderHint, renderHistorico, renderProgresso, focusPicker, reset};
  }

  global.CopeiroResidencia = {create, normaliza, catalogoValido, normalize, topicFor, schoolFor, areaReport, status, xpFor, levelFor, queue};
})(typeof window === 'undefined' ? globalThis : window);
