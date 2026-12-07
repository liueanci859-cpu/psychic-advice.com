/*
 * Advice Compass: інтерфейс інструмента (vanilla JS, без залежностей).
 * Конфіг сторінки — JSON у #pac-config; відповідь Worker — SSE {"t": "..."} (потік), {"cut": true} (обрив).
 * Запит іде на window.PA_COMPASS.endpoint; на локальному хості — на локальний Worker.
 */
(function () {
  'use strict';
  var root = document.getElementById('pac-app');
  var cfgEl = document.getElementById('pac-config');
  if (!root || !cfgEl) return;
  var cfg;
  try { cfg = JSON.parse(cfgEl.textContent); } catch (e) { return; }

  var ENDPOINT = (window.PA_COMPASS && window.PA_COMPASS.endpoint) || '/api/advice-compass/';
  // Локальна розробка: Worker запускається run_local_worker.py. У експорті hostname не локальний, тож ця гілка не спрацьовує.
  if (/^(127\.0\.0\.1|localhost)$/.test(location.hostname)) ENDPOINT = 'http://127.0.0.1:' + (window.PA_COMPASS_LOCAL_PORT || 8832) + '/api/advice-compass/';

  var ADV = cfg.advisors;                       // порядок: N, E, S, W
  var ANGLES = [0, 90, 180, 270];
  var LETTERS = ['A', 'B', 'C'];
  var state = {
    decision: '', options: [{ label: '', head: 5, heart: 5 }, { label: '', head: 5, heart: 5 }],
    adv: 0, angle: 0, busy: false
  };
  var qs = new URLSearchParams(location.search);
  var pre = qs.get('advisor');
  ADV.forEach(function (a, i) { if (a.slug === pre) { state.adv = i; state.angle = ANGLES[i]; } });

  var NS = 'http://www.w3.org/2000/svg';
  function el(tag, attrs, kids) {
    var n = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k === 'class') n.className = attrs[k]; else if (k === 'text') n.textContent = attrs[k]; else n.setAttribute(k, attrs[k]);
    });
    (kids || []).forEach(function (c) { if (c) n.appendChild(c); });
    return n;
  }
  function sv(tag, attrs, kids) {
    var n = document.createElementNS(NS, tag);
    Object.keys(attrs || {}).forEach(function (k) { n.setAttribute(k, attrs[k]); });
    (kids || []).forEach(function (c) { if (c) n.appendChild(c); });
    return n;
  }

  /* ---------- Крок 1: перехрестя ---------- */
  var decisionInput = el('textarea', { id: 'pac-decision', rows: '3', maxlength: '300', placeholder: 'e.g. Should I take the new job in another city, or stay where my life is settled?' });
  decisionInput.addEventListener('input', function () { state.decision = decisionInput.value; counter.textContent = decisionInput.value.length + '/300'; });
  var counter = el('span', { class: 'pac-count', text: '0/300' });
  var optionsBox = el('div', { class: 'pac-options' });
  var addBtn = el('button', { type: 'button', class: 'pac-add', text: '+ Add a third path' });
  addBtn.addEventListener('click', function () {
    if (state.options.length < 3) { state.options.push({ label: '', head: 5, heart: 5 }); renderOptions(); }
  });

  /* ---------- Крок 2: вага кожного шляху ---------- */
  var weighBox = el('div', { class: 'pac-weigh' });

  function verdict(o) {
    var d = o.heart - o.head;
    if (d >= 3) return ['split', 'Split signal: your heart leans in while your head hesitates.'];
    if (d <= -3) return ['split', 'Split signal: it makes sense on paper, but your heart is quieter.'];
    if (o.head >= 7 && o.heart >= 7) return ['agree', 'Head and heart both lean toward this path.'];
    if (o.head <= 3 && o.heart <= 3) return ['quiet', 'Neither head nor heart is pulling toward this path.'];
    return ['agree', 'Head and heart roughly agree.'];
  }

  function renderOptions() {
    optionsBox.textContent = '';
    state.options.forEach(function (o, i) {
      var inp = el('input', { type: 'text', maxlength: '60', placeholder: i === 0 ? 'e.g. Take the job' : i === 1 ? 'e.g. Stay put' : 'e.g. Ask for a remote role', 'aria-label': 'Path ' + LETTERS[i] + ' name' });
      inp.value = o.label;
      inp.addEventListener('input', function () { o.label = inp.value; renderWeigh(true); });
      var row = el('div', { class: 'pac-opt' }, [el('span', { class: 'pac-letter', text: LETTERS[i] }), inp]);
      if (i === 2) {
        var rm = el('button', { type: 'button', class: 'pac-rm', 'aria-label': 'Remove path C', text: '×' });
        rm.addEventListener('click', function () { state.options.pop(); renderOptions(); });
        row.appendChild(rm);
      }
      optionsBox.appendChild(row);
    });
    addBtn.style.display = state.options.length >= 3 ? 'none' : '';
    renderWeigh();
  }

  var dumbbells = [];
  function renderWeigh(labelsOnly) {
    if (labelsOnly) {
      dumbbells.forEach(function (d, i) { d.title.textContent = 'Path ' + LETTERS[i] + (state.options[i].label ? ': ' + state.options[i].label : ''); });
      return;
    }
    weighBox.textContent = '';
    dumbbells = [];
    state.options.forEach(function (o, i) {
      var title = el('h4', { text: 'Path ' + LETTERS[i] + (o.label ? ': ' + o.label : '') });
      var track = el('div', { class: 'pac-track' });
      var bar = el('i', { class: 'pac-bar' });
      var dh = el('b', { class: 'pac-dot pac-head', title: 'Head' });
      var dt = el('b', { class: 'pac-dot pac-heart', title: 'Heart' });
      track.appendChild(bar); track.appendChild(dh); track.appendChild(dt);
      var note = el('p', { class: 'pac-verdict' });
      function slider(key, label, hint) {
        var out = el('output', { text: String(o[key]) });
        var r = el('input', { type: 'range', min: '0', max: '10', step: '1', value: String(o[key]), 'aria-label': label + ' for path ' + LETTERS[i] + ': ' + hint });
        r.addEventListener('input', function () { o[key] = parseInt(r.value, 10); out.textContent = r.value; paint(); });
        return el('label', { class: 'pac-slider' }, [el('span', { class: 'pac-slabel' }, [el('strong', { text: label }), el('em', { text: hint })]), r, out]);
      }
      function paint() {
        var a = Math.min(o.head, o.heart) * 10, b = Math.max(o.head, o.heart) * 10;
        dh.style.left = (o.head * 10) + '%'; dt.style.left = (o.heart * 10) + '%';
        bar.style.left = a + '%'; bar.style.width = (b - a) + '%';
        var v = verdict(o);
        note.textContent = v[1]; note.className = 'pac-verdict ' + v[0];
      }
      var card = el('div', { class: 'pac-weigh-card' }, [title,
        slider('head', 'Head', 'how sensible it seems'), slider('heart', 'Heart', 'how right it feels'), track,
        el('div', { class: 'pac-legend' }, [el('span', { class: 'lg-head', text: 'Head' }), el('span', { class: 'lg-heart', text: 'Heart' })]), note]);
      weighBox.appendChild(card);
      dumbbells.push({ title: title });
      paint();
    });
  }

  /* ---------- Крок 3: компас ---------- */
  var needle, wobble, stationEls = [], hubName, hubRole, advCard;
  function buildCompass() {
    var svg = sv('svg', { viewBox: '0 0 400 400', class: 'pac-dial', role: 'img', 'aria-label': 'Compass with four advisors: Heart, Path, Ground and Spirit' });
    var defs = sv('defs', {});
    ADV.forEach(function (a, i) {
      defs.appendChild(sv('clipPath', { id: 'pac-clip-' + i }, [sv('circle', { cx: '0', cy: '0', r: '36' })]));
    });
    svg.appendChild(defs);
    svg.appendChild(sv('circle', { cx: '200', cy: '200', r: '192', class: 'pac-ring-o' }));
    svg.appendChild(sv('circle', { cx: '200', cy: '200', r: '176', class: 'pac-ring-i' }));
    for (var t = 0; t < 72; t++) {
      var ang = t * 5 * Math.PI / 180, big = t % 6 === 0, r1 = big ? 164 : 170, r2 = 176;
      svg.appendChild(sv('line', { x1: 200 + r1 * Math.sin(ang), y1: 200 - r1 * Math.cos(ang), x2: 200 + r2 * Math.sin(ang), y2: 200 - r2 * Math.cos(ang), class: big ? 'pac-tick big' : 'pac-tick' }));
    }
    svg.appendChild(sv('circle', { cx: '200', cy: '200', r: '112', class: 'pac-face' }));
    // Станції-радіобатони: аватар кожного спеціаліста на своєму румбі
    ADV.forEach(function (a, i) {
      var ang = ANGLES[i] * Math.PI / 180, x = 200 + 134 * Math.sin(ang), y = 200 - 134 * Math.cos(ang);
      var g = sv('g', { class: 'pac-station', transform: 'translate(' + x + ' ' + y + ')', tabindex: '0', role: 'radio', 'aria-checked': 'false', 'aria-label': a.name + ', ' + a.dir });
      g.appendChild(sv('circle', { r: '40', class: 'pac-st-ring' }));
      var gi = sv('g', { 'clip-path': 'url(#pac-clip-' + i + ')' });
      gi.appendChild(sv('image', { href: a.avatar, x: '-36', y: '-36', width: '72', height: '72', preserveAspectRatio: 'xMidYMid slice' }));
      g.appendChild(gi);
      var lab = sv('text', { class: 'pac-st-label', x: '0', y: '58', 'text-anchor': 'middle' }); lab.textContent = a.dir;
      if (i === 0) lab.setAttribute('y', '-47'); // північна мітка — над аватаром
      g.appendChild(lab);
      g.addEventListener('click', function () { pick(i); });
      g.addEventListener('keydown', function (ev) { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); pick(i); } });
      svg.appendChild(g); stationEls.push(g);
    });
    wobble = sv('g', { class: 'pac-wobble' });
    needle = sv('g', { class: 'pac-needle' });
    needle.appendChild(sv('path', { d: 'M200 120 L212 200 L188 200 Z', class: 'pac-n-tip' }));
    needle.appendChild(sv('path', { d: 'M200 280 L212 200 L188 200 Z', class: 'pac-n-tail' }));
    wobble.appendChild(needle);
    svg.appendChild(wobble);
    svg.appendChild(sv('circle', { cx: '200', cy: '200', r: '9', class: 'pac-hub' }));
    // Перетягування стрілки: кут від центру, прив'язка до найближчого румба
    var dragging = false;
    function angleFrom(ev) {
      var r = svg.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      var a = Math.atan2(ev.clientX - cx, -(ev.clientY - cy)) * 180 / Math.PI;
      return (a + 360) % 360;
    }
    svg.addEventListener('pointerdown', function (ev) {
      if (state.busy || ev.target.closest('.pac-station')) return;
      dragging = true; try { svg.setPointerCapture(ev.pointerId); } catch (e) { /* ігноруємо */ }
      pick(Math.round(angleFrom(ev) / 90) % 4);
    });
    svg.addEventListener('pointermove', function (ev) { if (dragging && !state.busy) pick(Math.round(angleFrom(ev) / 90) % 4); });
    svg.addEventListener('pointerup', function () { dragging = false; });
    svg.addEventListener('pointercancel', function () { dragging = false; });
    return svg;
  }

  function pick(i) {
    if (state.busy) return;
    state.adv = i;
    // Найкоротший поворот
    var target = ANGLES[i], cur = state.angle % 360; if (cur < 0) cur += 360;
    var diff = ((target - cur + 540) % 360) - 180;
    state.angle = state.angle + diff;
    paintCompass();
  }
  function paintCompass() {
    needle.style.transform = 'rotate(' + state.angle + 'deg)';
    stationEls.forEach(function (g, i) {
      var on = i === state.adv;
      g.setAttribute('aria-checked', on ? 'true' : 'false');
      g.classList.toggle('on', on);
    });
    var a = ADV[state.adv];
    advCard.querySelector('img').src = a.avatar;
    advCard.querySelector('img').alt = a.name;
    hubName.textContent = a.name; hubRole.textContent = a.role;
    advCard.querySelector('.pac-adv-blurb').textContent = a.blurb;
    advCard.querySelector('a').href = '/our-advisors/' + a.slug + '/';
    advCard.querySelector('a').textContent = 'View ' + a.first + '’s profile';
  }

  /* ---------- Результат ---------- */
  var resultBox = el('section', { class: 'pac-result', 'aria-live': 'polite', hidden: 'hidden' });
  var goBtn = el('button', { type: 'button', class: 'btn btn-primary btn-lg pac-go', 'data-nebula-preserve': '1', text: 'Read the compass' });
  var msg = el('p', { class: 'pac-msg', role: 'alert' });
  goBtn.addEventListener('click', run);

  function validate() {
    if (state.decision.trim().length < 8) return 'Describe the decision in a sentence or two (at least 8 characters).';
    for (var i = 0; i < state.options.length; i++) if (!state.options[i].label.trim()) return 'Give each path a short name.';
    return '';
  }

  function renderSections(text, target, live) {
    target.textContent = '';
    var paras = text.split(/\n\s*\n/).map(function (p) { return p.trim(); }).filter(Boolean);
    paras.forEach(function (p) {
      var m = /^\*\*(.+?)\*\*\s*(.*)$/s.exec(p);
      var box = el('div', { class: 'pac-sec' });
      if (m) { box.appendChild(el('h3', { text: m[1].replace(/\.$/, '') })); box.appendChild(el('p', { text: m[2].replace(/\*\*/g, '') })); }
      else box.appendChild(el('p', { text: p.replace(/\*\*/g, '') }));
      target.appendChild(box);
    });
    if (live && paras.length) target.lastChild.classList.add('pac-live');
  }

  function showResult(a) {
    resultBox.hidden = false; resultBox.textContent = '';
    var body = el('div', { class: 'pac-text' });
    var head = el('div', { class: 'pac-res-head' }, [
      el('img', { src: a.avatar, alt: a.name, width: '64', height: '64' }),
      el('div', {}, [el('p', { class: 'pac-eyebrow', text: 'AI reflection · in the style of ' + a.name }), el('h2', { text: 'Your compass reading' })])]);
    var paths = el('p', { class: 'pac-res-paths', text: state.options.map(function (o, i) { return LETTERS[i] + ': ' + o.label.trim(); }).join('   •   ') });
    resultBox.appendChild(head); resultBox.appendChild(paths); resultBox.appendChild(body);
    return body;
  }

  function finishActions(a) {
    var again = el('button', { type: 'button', class: 'btn btn-outline', text: 'Ask a different advisor' });
    again.addEventListener('click', function () { root.querySelector('.pac-dial').scrollIntoView({ behavior: 'smooth', block: 'center' }); });
    var reset = el('button', { type: 'button', class: 'btn btn-outline', text: 'Start over' });
    reset.addEventListener('click', function () {
      state.decision = ''; decisionInput.value = ''; counter.textContent = '0/300';
      state.options = [{ label: '', head: 5, heart: 5 }, { label: '', head: 5, heart: 5 }];
      renderOptions(); resultBox.hidden = true; root.scrollIntoView({ behavior: 'smooth' });
    });
    var live = el('a', { class: 'btn btn-primary', href: cfg.cta_url, text: 'Talk it through with a live advisor →' });
    resultBox.appendChild(el('div', { class: 'pac-res-actions' }, [again, reset, live]));
    resultBox.appendChild(el('p', { class: 'pac-disclaimer', text: 'Generated automatically for reflection and entertainment. It is not a prediction, not a live session with ' + a.first + ', and not medical, legal, financial or mental-health advice.' }));
  }

  function fail(text) {
    state.busy = false; setBusy(false);
    msg.textContent = text;
    var retry = el('button', { type: 'button', class: 'pac-retry', text: 'Try again' });
    retry.addEventListener('click', run);
    resultBox.appendChild(retry);
  }

  function setBusy(b) {
    state.busy = b;
    goBtn.disabled = b;
    goBtn.textContent = b ? 'The needle is settling…' : 'Read the compass';
    root.classList.toggle('pac-seek', b);
  }

  function run() {
    msg.textContent = '';
    var err = validate();
    if (err) { msg.textContent = err; return; }
    if (state.busy) return;
    var a = ADV[state.adv];
    setBusy(true);
    var body = showResult(a);
    body.appendChild(el('p', { class: 'pac-wait', text: a.first + ' is weighing your paths…' }));
    resultBox.scrollIntoView({ behavior: 'smooth', block: 'start' });
    var payload = {
      advisor: a.slug, decision: state.decision.trim().replace(/\s+/g, ' '),
      options: state.options.map(function (o) { return { label: o.label.trim().replace(/\s+/g, ' '), head: o.head, heart: o.heart }; })
    };
    var full = '', cut = false;
    fetch(ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) }).then(function (res) {
      if (!res.ok) {
        return res.json().catch(function () { return {}; }).then(function (j) { throw new Error(j.error || 'The reading is unavailable right now. Please try again in a moment.'); });
      }
      var reader = res.body.getReader(), dec = new TextDecoder(), buf = '';
      function pump() {
        return reader.read().then(function (r) {
          if (r.done) return;
          buf += dec.decode(r.value, { stream: true });
          var idx;
          while ((idx = buf.indexOf('\n\n')) >= 0) {
            var line = buf.slice(0, idx).trim(); buf = buf.slice(idx + 2);
            if (line.indexOf('data:') !== 0) continue;
            var d = line.slice(5).trim();
            if (d === '[DONE]') continue;
            try { var j = JSON.parse(d); if (typeof j.t === 'string') full += j.t; if (j.cut) cut = true; } catch (e) { /* неповний рядок */ }
          }
          if (full) renderSections(full, body, true);
          return pump();
        });
      }
      return pump();
    }).then(function () {
      if (!full.trim()) throw new Error('The reading came back empty. Please try again.');
      if (cut) throw new Error('This reading was cut short. Please try again for a complete one.');
      renderSections(full, body, false);
      setBusy(false); finishActions(a);
    }).catch(function (e) {
      body.textContent = '';
      fail(e && e.message ? e.message : 'The reading is unavailable right now. Please try again in a moment.');
    });
  }

  /* ---------- Збірка ---------- */
  function step(n, title, hint, kids) {
    return el('section', { class: 'pac-step' }, [
      el('header', {}, [el('span', { class: 'pac-num', text: String(n) }), el('div', {}, [el('h2', { text: title }), el('p', { text: hint })])])].concat(kids));
  }
  hubName = el('strong', { class: 'pac-hub-name' }); hubRole = el('span', { class: 'pac-hub-role' });
  advCard = el('div', { class: 'pac-adv' }, [el('img', { alt: '', width: '56', height: '56' }),
    el('div', {}, [hubName, hubRole, el('p', { class: 'pac-adv-blurb' }), el('a', { href: '#', text: '' })])]);

  var left = el('div', { class: 'pac-col-main' }, [
    step(1, 'Name the crossroads', 'Describe the decision, then name the paths you are choosing between.', [
      el('label', { class: 'pac-field', for: 'pac-decision' }, [el('span', { text: 'The decision' }), counter]), decisionInput, optionsBox, addBtn]),
    step(2, 'Weigh each path', 'Slide each path for how sensible it seems (head) and how right it feels (heart). Nothing is right or wrong; the gap is the useful part.', [weighBox])
  ]);
  var dial = buildCompass();
  var right = el('aside', { class: 'pac-col-dial' }, [
    el('div', { class: 'pac-dial-card' }, [
      el('div', { class: 'pac-step-h' }, [el('span', { class: 'pac-num', text: '3' }), el('h2', { text: 'Point the compass' })]),
      el('p', { class: 'pac-dial-hint', text: 'Drag the needle, or tap an advisor. Each direction is a different voice.' }), dial, advCard, goBtn, msg])
  ]);
  root.appendChild(el('div', { class: 'pac-grid' }, [left, right]));
  root.appendChild(resultBox);
  renderOptions();
  paintCompass();
})();
