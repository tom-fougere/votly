const query = new URLSearchParams(location.search);
const sessionId = (query.get('session') || '').toUpperCase();
const content = document.getElementById('participantContent');
const titleEl = document.getElementById('participantTitle');
const theme = window.VotlyTheme;
let currentState = null;
let renderedKey = '';
let socket;
let busy = false;

const deviceKey = 'pulsioDeviceId';
let deviceId = VotlyStorage.get(deviceKey, 'pulseDeviceId');
if (!deviceId) {
  deviceId = votlyRandomId();
  VotlyStorage.set(deviceKey, deviceId);
}
const nameKey = `pulsioName:${sessionId}`;
let participantName = VotlyStorage.get(nameKey, `pulseName:${sessionId}`) || '';

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function message(title, description, tone = '') {
  titleEl.textContent = title;
  content.innerHTML = '';
  const p = el('p', 'intro participant-message' + (tone ? ` is-${tone}` : ''), description);
  content.append(p);
}

function questionHeader(state) {
  const q = state.questions[0];
  titleEl.textContent = state.title;
  content.innerHTML = '';
  content.append(
    el('div', 'participant-progress', `QUESTION ${state.questionNumber || state.currentQuestion + 1} SUR ${state.questionCount || state.questions.length}`),
    el('h2', 'participant-question', q.text)
  );
  return q;
}

function updateSlider(input, value) {
  const min = Number(input.min);
  const max = Number(input.max);
  const raw = Number(input.value);
  const position = max > min ? Math.max(0, Math.min(100, (raw - min) / (max - min) * 100)) : 0;
  const wrap = input.closest('.slider-answer');
  if (wrap) {
    const track = input.getBoundingClientRect();
    const bounds = wrap.getBoundingClientRect();
    const thumb = 28;
    const center = track.left - bounds.left + thumb / 2 + (track.width - thumb) * position / 100;
    wrap.style.setProperty('--slider-label-left', center + 'px');
  }
  input.style.setProperty('--thumb-color', theme.gradientColor(raw, min, max));
  value.textContent = String(raw);
}

async function getStatus() {
  const response = await fetch(`/api/sessions/${encodeURIComponent(sessionId)}/status?device=${encodeURIComponent(deviceId)}`);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Impossible de trouver ce sondage.');
  return data;
}

async function refresh() {
  if (!sessionId) return;
  try {
    const data = await getStatus();
    render(data.state, data.hasVoted);
  } catch (error) {
    message('Sondage introuvable', error.message, 'error');
  }
}

function render(state, hasVoted = false) {
  currentState = state;
  // Ne pas reconstruire le formulaire (et perdre la saisie en cours) si rien n'a changé pour ce votant.
  const key = JSON.stringify([state.active, state.questionLocked, state.questionStarted, state.currentQuestion, hasVoted, !!participantName]);
  if (key === renderedKey && content.querySelector('form')) return;
  const questionChanged = !renderedKey || JSON.parse(renderedKey)[3] !== state.currentQuestion;
  renderedKey = key;
  if (questionChanged) window.scrollTo({ top: 0 });

  if (!state.active) { message('Sondage terminé', 'Merci pour votre participation.', 'done'); return; }
  if (state.questionLocked) { message('Temps écoulé', 'Cette question n’est plus accessible. Patientez jusqu’à la prochaine question.'); return; }
  if (state.questionTimed && !state.questionStarted) {
    questionHeader(state);
    content.append(el('p', 'waiting-note', 'L’animateur va bientôt démarrer le temps de réponse.'));
    return;
  }
  if (state.askName && !participantName) { renderNameForm(); return; }

  const q = questionHeader(state);
  if (hasVoted) {
    content.append(el('p', 'waiting-note is-done', 'Votre réponse a bien été enregistrée. Vous pouvez fermer cette page, elle reprendra automatiquement à la prochaine question.'));
    return;
  }

  const form = el('form', 'answer-form');
  form.noValidate = true;
  const hint = el('p', 'answer-error');
  hint.setAttribute('role', 'alert');
  hint.hidden = true;
  const showHint = text => { hint.textContent = text; hint.hidden = !text; };

  if (q.type === 'unique' || q.type === 'multiple') renderChoices(form, q, showHint);
  else if (q.type === 'ranking') renderRanking(form, q);
  else if (['scale', 'likert', 'stars'].includes(q.type)) renderScale(form, q, showHint);
  else if (q.type === 'graph2d') renderGraph(form, q, showHint);
  else if (q.type === 'slider') renderSlider(form, q);

  const submit = el('button', 'primary-button answer-submit', 'Envoyer ma réponse →');
  submit.type = 'submit';
  form.append(hint, submit);
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (busy) return;
    const answer = readAnswer(form, q);
    if (answer === undefined) return;
    busy = true;
    submit.disabled = true;
    showHint('');
    try {
      const response = await fetch(`/api/sessions/${encodeURIComponent(sessionId)}/votes`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deviceId, name: participantName, answer, questionIndex: currentState.currentQuestion })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      if (navigator.vibrate) navigator.vibrate(20);
      renderedKey = '';
      message('Réponse enregistrée', 'Merci ! Votre réponse est transmise à l’animateur. Vous pouvez fermer cette page : elle reprendra à la prochaine question.', 'done');
    } catch (error) {
      submit.disabled = false;
      showHint(error.message || 'La réponse n’a pas pu être envoyée. Réessayez.');
    } finally {
      busy = false;
    }
  });
  content.append(form);

  function readAnswer(formEl, question) {
    if (question.type === 'unique') {
      const value = formEl.querySelector('input[name=answer]:checked')?.value;
      if (value === undefined) { showHint('Choisissez une réponse.'); return undefined; }
      return value;
    }
    if (question.type === 'multiple') {
      const values = [...formEl.querySelectorAll('input[name=answer]:checked')].map(x => x.value);
      if (!values.length) { showHint('Choisissez au moins une réponse.'); return undefined; }
      return values;
    }
    if (question.type === 'slider') return Number(formEl.querySelector('input[type=range]').value);
    if (question.type === 'ranking') return [...formEl.querySelectorAll('.ranking-tile')].map(tile => tile.dataset.value);
    if (['scale', 'likert', 'stars'].includes(question.type)) {
      const value = formEl.querySelector('input[name=scale]:checked')?.value;
      if (value === undefined) { showHint('Choisissez une note.'); return undefined; }
      return Number(value);
    }
    if (question.type === 'graph2d') {
      const canvas = formEl.querySelector('.graph2d-canvas');
      if (canvas.dataset.x === undefined) { showHint('Touchez le graphique pour placer votre point.'); return undefined; }
      return { x: Number(canvas.dataset.x), y: Number(canvas.dataset.y) };
    }
    return undefined;
  }
}

function renderChoices(form, q, showHint) {
  const list = el('div', 'answer-options');
  q.choices.forEach((choice, index) => {
    const label = el('label', 'answer-option');
    label.style.setProperty('--choice-accent', theme.choiceColor(index));
    const input = document.createElement('input');
    input.type = q.type === 'unique' ? 'radio' : 'checkbox';
    input.name = 'answer';
    input.value = choice;
    input.addEventListener('change', () => showHint(''));
    label.append(input, el('span', 'answer-option-label', choice));
    list.append(label);
  });
  if (q.type === 'multiple') form.append(el('p', 'answer-help', 'Plusieurs réponses possibles.'));
  form.append(list);
}

function renderRanking(form, q) {
  form.append(el('p', 'answer-help', 'Glissez les cartes ou utilisez les flèches. En haut : votre premier choix.'));
  const list = el('div', 'ranking-tiles');
  list.setAttribute('role', 'list');
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const layoutTop = element => list.getBoundingClientRect().top + list.clientTop + element.offsetTop;
  const refreshOrder = () => {
    [...list.children].forEach((tile, i) => {
      tile.querySelector('.ranking-tile-number').textContent = String(i + 1);
      tile.querySelector('.ranking-move-up').disabled = i === 0;
      tile.querySelector('.ranking-move-down').disabled = i === list.children.length - 1;
    });
  };
  // Anime le déplacement des autres tuiles (technique FLIP).
  const animateReorder = (change, skip) => {
    const visualTops = new Map([...list.children].map(element => [element, element.getBoundingClientRect().top]));
    change();
    if (reduceMotion) return;
    [...list.children].forEach(element => {
      if (element === skip) return;
      const delta = visualTops.get(element) - layoutTop(element);
      if (Math.abs(delta) < 1) return;
      element.style.transition = 'none';
      element.style.transform = `translateY(${delta}px)`;
      element.offsetHeight;
      element.style.transition = 'transform .18s ease';
      element.style.transform = '';
    });
  };
  const moveTile = (tile, direction) => {
    const sibling = direction < 0 ? tile.previousElementSibling : tile.nextElementSibling;
    if (!sibling) return;
    animateReorder(() => list.insertBefore(tile, direction < 0 ? sibling : sibling.nextSibling));
    refreshOrder();
  };
  const placeTile = (tile, y) => {
    const others = [...list.children].filter(other => other !== tile);
    const before = others.find(other => y < layoutTop(other) + other.offsetHeight / 2) || null;
    if (tile.nextElementSibling === before && before !== null) return;
    if (before === null && list.lastElementChild === tile) return;
    animateReorder(() => list.insertBefore(tile, before), tile);
    refreshOrder();
  };
  let dragActive = false;
  let pendingRelease = null;
  const startDrag = (tile, event) => {
    if (event.button > 0 || event.target.closest('.ranking-move-button') || dragActive) return;
    event.preventDefault();
    if (pendingRelease) pendingRelease();
    dragActive = true;
    const pointerId = event.pointerId;
    let lastY = event.clientY;
    let frame = 0;
    const grabOffset = event.clientY - tile.getBoundingClientRect().top;
    tile.classList.add('is-dragging');
    list.classList.add('is-sorting');
    const follow = () => {
      tile.style.transition = 'none';
      tile.style.transform = `translateY(${lastY - grabOffset - layoutTop(tile)}px) scale(1.03)`;
    };
    follow();
    const autoScroll = () => {
      const edge = 70;
      const speed = lastY < edge ? -(edge - lastY) / 5 : lastY > innerHeight - edge ? (lastY - innerHeight + edge) / 5 : 0;
      if (speed) { scrollBy(0, speed); placeTile(tile, lastY); follow(); }
      frame = requestAnimationFrame(autoScroll);
    };
    const move = moveEvent => {
      if (moveEvent.pointerId !== pointerId) return;
      moveEvent.preventDefault();
      lastY = moveEvent.clientY;
      placeTile(tile, lastY);
      follow();
    };
    const end = endEvent => {
      if (endEvent.pointerId !== pointerId) return;
      cancelAnimationFrame(frame);
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerup', end);
      document.removeEventListener('pointercancel', end);
      list.classList.remove('is-sorting');
      refreshOrder();
      dragActive = false;
      let timer = 0;
      const release = () => {
        clearTimeout(timer);
        pendingRelease = null;
        tile.classList.remove('is-dragging');
        tile.style.transition = '';
        tile.style.transform = '';
      };
      if (reduceMotion) { release(); return; }
      pendingRelease = release;
      tile.style.transition = 'transform .18s ease';
      tile.style.transform = '';
      timer = setTimeout(release, 180);
    };
    document.addEventListener('pointermove', move, { passive: false });
    document.addEventListener('pointerup', end);
    document.addEventListener('pointercancel', end);
    frame = requestAnimationFrame(autoScroll);
  };
  q.choices.forEach((choice, index) => {
    const tile = el('div', 'ranking-tile');
    tile.tabIndex = 0;
    tile.setAttribute('role', 'listitem');
    tile.dataset.value = choice;
    tile.style.setProperty('--tile-color', theme.choiceColor(index));
    tile.innerHTML = '<span class="ranking-tile-grip" aria-hidden="true">⠿</span><span class="ranking-tile-number"></span><span class="ranking-tile-label"></span><span class="ranking-move-controls"><button class="ranking-move-button ranking-move-up" type="button">↑</button><button class="ranking-move-button ranking-move-down" type="button">↓</button></span>';
    tile.querySelector('.ranking-tile-label').textContent = choice;
    const up = tile.querySelector('.ranking-move-up');
    const down = tile.querySelector('.ranking-move-down');
    up.setAttribute('aria-label', `Monter ${choice}`);
    down.setAttribute('aria-label', `Descendre ${choice}`);
    up.addEventListener('click', event => { event.stopPropagation(); moveTile(tile, -1); });
    down.addEventListener('click', event => { event.stopPropagation(); moveTile(tile, 1); });
    tile.addEventListener('pointerdown', event => startDrag(tile, event));
    tile.addEventListener('contextmenu', event => { if (tile.classList.contains('is-dragging')) event.preventDefault(); });
    tile.addEventListener('keydown', event => {
      if (event.target !== tile) return;
      if (event.key === 'ArrowUp') { event.preventDefault(); moveTile(tile, -1); }
      else if (event.key === 'ArrowDown') { event.preventDefault(); moveTile(tile, 1); }
    });
    list.append(tile);
  });
  refreshOrder();
  form.append(list);
}

function renderScale(form, q, showHint) {
  const style = theme.scaleStyle(q);
  const maximum = theme.scaleMax(q);
  const labels = theme.labelsFor(style, maximum);
  const palette = theme.paletteFor(maximum);
  const scale = el('div', style === 'stars' ? 'star-scale' : 'likert-scale');
  scale.setAttribute('role', 'radiogroup');
  for (let n = 1; n <= maximum; n++) {
    const label = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'radio';
    input.name = 'scale';
    input.value = String(n);
    label.title = labels[n - 1];
    label.setAttribute('aria-label', labels[n - 1]);
    if (style === 'stars') {
      label.append(input, el('span', '', '★'));
      input.addEventListener('change', () => {
        const color = theme.starColors[n - 1] || theme.starColors[theme.starColors.length - 1];
        [...scale.querySelectorAll('label')].forEach((item, index) => { item.querySelector('span').style.color = index < n ? color : '#d8d8d4'; });
        caption.textContent = labels[n - 1];
      });
    } else {
      label.style.setProperty('--scale-color', palette[(n - 1) % palette.length]);
      const span = el('span');
      span.append(el('b', 'likert-number', String(n)), el('small', 'likert-text', labels[n - 1]));
      label.append(input, span);
    }
    input.addEventListener('change', () => showHint(''));
    scale.append(label);
  }
  const caption = el('p', 'star-caption', '');
  form.append(scale);
  if (style === 'stars') form.append(caption);
}

function renderGraph(form, q, showHint) {
  const wrap = el('div', 'graph2d-answer');
  const canvas = el('div', 'graph2d-canvas');
  canvas.tabIndex = 0;
  canvas.setAttribute('role', 'application');
  canvas.setAttribute('aria-label', `Graphique : ${q.xLabel || 'Axe horizontal'} et ${q.yLabel || 'Axe vertical'}. Touchez pour placer votre point, flèches du clavier pour l’ajuster.`);
  canvas.innerHTML = '<i class="graph2d-mid-x"></i><i class="graph2d-mid-y"></i><span class="graph2d-axis-label graph2d-axis-label-x"></span><span class="graph2d-axis-label graph2d-axis-label-y"></span><span class="graph2d-endpoint graph2d-x-low"></span><span class="graph2d-endpoint graph2d-x-high"></span><span class="graph2d-endpoint graph2d-y-low"></span><span class="graph2d-endpoint graph2d-y-high"></span><i class="graph2d-answer-dot" hidden></i>';
  canvas.querySelector('.graph2d-axis-label-x').textContent = q.xLabel || 'Axe horizontal';
  canvas.querySelector('.graph2d-axis-label-y').textContent = q.yLabel || 'Axe vertical';
  canvas.querySelector('.graph2d-x-low').textContent = q.xLow || 'Peu';
  canvas.querySelector('.graph2d-x-high').textContent = q.xHigh || 'Beaucoup';
  canvas.querySelector('.graph2d-y-low').textContent = q.yLow || 'Peu';
  canvas.querySelector('.graph2d-y-high').textContent = q.yHigh || 'Beaucoup';
  const dot = canvas.querySelector('.graph2d-answer-dot');
  const place = (x, y) => {
    x = Math.round(Math.max(0, Math.min(100, x)));
    y = Math.round(Math.max(0, Math.min(100, y)));
    canvas.dataset.x = x;
    canvas.dataset.y = y;
    dot.hidden = false;
    dot.style.left = x + '%';
    dot.style.bottom = y + '%';
    canvas.classList.add('has-answer');
    showHint('');
  };
  const fromPointer = event => {
    const r = canvas.getBoundingClientRect();
    place((event.clientX - r.left) / r.width * 100, (r.bottom - event.clientY) / r.height * 100);
  };
  let dragging = false;
  canvas.addEventListener('pointerdown', event => {
    dragging = true;
    canvas.setPointerCapture(event.pointerId);
    fromPointer(event);
  });
  canvas.addEventListener('pointermove', event => { if (dragging) fromPointer(event); });
  canvas.addEventListener('pointerup', () => { dragging = false; });
  canvas.addEventListener('pointercancel', () => { dragging = false; });
  canvas.addEventListener('keydown', event => {
    const steps = { ArrowLeft: [-5, 0], ArrowRight: [5, 0], ArrowUp: [0, 5], ArrowDown: [0, -5] }[event.key];
    if (!steps) return;
    event.preventDefault();
    const x = canvas.dataset.x === undefined ? 50 : Number(canvas.dataset.x);
    const y = canvas.dataset.y === undefined ? 50 : Number(canvas.dataset.y);
    place(x + steps[0], y + steps[1]);
  });
  wrap.append(canvas);
  form.append(el('p', 'answer-help', 'Touchez le graphique pour placer votre point. Vous pouvez le déplacer avant d’envoyer.'), wrap);
}

function renderSlider(form, q) {
  const wrap = el('label', 'slider-answer');
  const value = el('strong');
  const input = document.createElement('input');
  input.type = 'range';
  input.min = String(Number(q.min ?? 0));
  input.max = String(Number(q.max ?? 100));
  input.step = '1';
  input.value = String(Math.round((Number(input.min) + Number(input.max)) / 2));
  input.setAttribute('aria-label', q.text);
  input.addEventListener('input', () => updateSlider(input, value));
  const limits = el('div', 'average-limits slider-limits');
  limits.append(el('span', '', input.min), el('span', '', input.max));
  wrap.append(value, input, limits);
  form.append(wrap);
  updateSlider(input, value);
  new ResizeObserver(() => updateSlider(input, value)).observe(wrap);
}

function renderNameForm() {
  titleEl.textContent = currentState.title;
  content.innerHTML = '';
  content.append(el('p', 'intro participant-name-prompt', 'L’animateur souhaite connaître votre nom.'));
  const form = el('form', 'name-form');
  const input = document.createElement('input');
  input.required = true;
  input.maxLength = 60;
  input.placeholder = 'Votre nom';
  input.autocomplete = 'name';
  input.enterKeyHint = 'go';
  input.value = participantName;
  input.setAttribute('aria-label', 'Votre nom');
  const button = el('button', 'primary-button', 'Continuer →');
  form.append(input, button);
  form.addEventListener('submit', event => {
    event.preventDefault();
    participantName = input.value.trim();
    if (!participantName) return;
    VotlyStorage.set(nameKey, participantName);
    renderedKey = '';
    refresh();
  });
  content.append(form);
}

function connect() {
  const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  socket = new WebSocket(`${protocol}//${location.host}/?session=${encodeURIComponent(sessionId)}&role=participant`);
  socket.addEventListener('message', async e => {
    const m = JSON.parse(e.data);
    if (m.type !== 'state') return;
    try {
      const status = await getStatus();
      render(m.state, status.hasVoted);
    } catch (error) {
      message('Sondage introuvable', error.message, 'error');
    }
  });
  socket.addEventListener('close', () => setTimeout(connect, 3000));
}

// Un téléphone en veille coupe souvent le WebSocket : on resynchronise au retour sur la page.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && sessionId) refresh();
});

if (!sessionId) {
  message('Rejoindre un sondage', 'Scannez le QR code ou saisissez le code partagé par l’animateur.');
  const form = el('form', 'name-form');
  const input = document.createElement('input');
  input.placeholder = 'Code du sondage';
  input.maxLength = 10;
  input.required = true;
  input.autocomplete = 'off';
  input.autocapitalize = 'characters';
  input.spellcheck = false;
  input.enterKeyHint = 'go';
  input.setAttribute('aria-label', 'Code du sondage');
  const button = el('button', 'primary-button', 'Rejoindre →');
  form.append(input, button);
  form.addEventListener('submit', event => {
    event.preventDefault();
    location.href = `participant.html?session=${encodeURIComponent(input.value.trim().toUpperCase())}`;
  });
  content.append(form);
} else {
  refresh();
  connect();
}
