const sourcePaths = {
  win32: '/code/parcheggio_win32.c',
  pthread: '/code/parcheggio_pthread.c',
  win32VsExpress2012: '/code/parcheggio_win32_vsexpress2012.c',
};

const sourceLabels = {
  win32: {
    title: 'API Win32 · toolset moderno',
    description: 'Versione Win32 per compilatori Visual C++ recenti; usa C11 e /std:c11, opzioni non disponibili in Visual Studio Express 2012.',
    command: 'cl /std:c11 /W4 /O2 parcheggio_win32.c',
    download: '/code/parcheggio_win32.c',
    file: 'parcheggio_win32.c',
    tab: 'tab-win32',
  },
  pthread: {
    title: 'POSIX · pthread',
    description: 'Versione portabile per Linux e macOS. Compilata e verificata con GCC e warning rigorosi.',
    command: 'gcc -std=c11 -Wall -Wextra -O2 -pthread parcheggio_pthread.c -o parcheggio',
    download: '/code/parcheggio_pthread.c',
    file: 'parcheggio_pthread.c',
    tab: 'tab-pthread',
  },
  win32VsExpress2012: {
    title: 'Win32 · Visual Studio Express 2012',
    description: 'Variante per MSVC 2012: sintassi C ANSI C89 e API Win32 compatibili; non richiede /std:c11.',
    command: 'cl /TC /W4 /O2 parcheggio_win32_vsexpress2012.c',
    download: '/code/parcheggio_win32_vsexpress2012.c',
    file: 'parcheggio_win32_vsexpress2012.c',
    tab: 'tab-win32-vs2012',
  },
};

let currentSource = 'win32';
let sourceText = '';

const explanations = {
  create: {
    title: 'CreateSemaphore: creare un contatore di permessi',
    body: 'CreateSemaphoreA(NULL, iniziale, massimo, NULL) crea un semaforo Win32. Nel progetto i due valori sono entrambi la capienza della categoria: se ci sono 35 stalli standard, il contatore parte da 35 e non può superare 35. Ogni auto ammessa consuma un permesso; ogni uscita ne restituisce uno. Un semaforo per categoria evita che un’auto standard consumi uno stallo riservato.',
  },
  wait: {
    title: 'WaitForSingleObject: attendere senza occupare la CPU',
    body: 'WaitForSingleObject(handle, INFINITE) sospende il thread chiamante finché il semaforo non segnala un permesso. INFINITE significa che non si usa un timeout. Il valore restituito va controllato: WAIT_OBJECT_0 conferma l’acquisizione; un errore non deve far proseguire il thread come se avesse ottenuto un posto. La versione POSIX usa sem_wait e ripete la chiamata solo se viene interrotta da EINTR.',
  },
  critical: {
    title: 'EnterCriticalSection: proteggere lo stato condiviso',
    body: 'EnterCriticalSection acquisisce un lock leggero all’interno del processo Windows. Da quel punto un solo thread alla volta può aggiornare contatori e statistiche. LeaveCriticalSection va eseguito sullo stesso percorso, subito dopo la modifica. Non mettere la sosta dentro il lock: tratterrebbe la protezione per secondi e serializzerebbe inutilmente tutte le auto.',
  },
  thread: {
    title: 'CreateThread: avviare un’attività indipendente',
    body: 'CreateThread riceve una funzione con firma DWORD WINAPI funzione(LPVOID arg) e un puntatore di contesto. Il puntatore deve riferirsi a memoria valida per tutta la vita del thread; nel programma ogni Veicolo è allocato con malloc e liberato dal thread che lo gestisce. Conservare l’handle e aspettare la terminazione evita di distruggere semafori ancora in uso.',
  },
  release: {
    title: 'ReleaseSemaphore: segnalare che la capacità è tornata libera',
    body: 'ReleaseSemaphore(handle, 1, NULL) incrementa il contatore di una unità e può risvegliare un thread in attesa. Va chiamato una sola volta per ogni permesso acquisito. Nell’uscita prima si aggiorna lo stato protetto dal mutex, poi si rilascia il semaforo: così l’auto risvegliata trova già coerenti contatore e pannello.',
  },
  stats: {
    title: 'difftime, clock monotono e percentuale di occupazione',
    body: 'Nel listato originale difftime(time(NULL), inizio) sottrae due time_t e restituisce secondi, ma l’orologio civile ha risoluzione grossolana e può essere corretto. La versione Win32 per Visual Studio Express 2012 usa GetTickCount e differenze DWORD per intervalli brevi; la versione Win32 moderna usa GetTickCount64, mentre POSIX usa CLOCK_MONOTONIC. Il tasso medio è stalli-secondi occupati / (50 × durata) × 100; il picco (massimo_occupati / 50 × 100) è una misura distinta, non il tasso medio.',
  },
};

function escapeHtml(value) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

const cKeywords = new Set('auto break case char const continue default do double else enum extern float for goto if inline int long register restrict return short signed sizeof static struct switch typedef union unsigned void volatile while _Bool _Complex _Imaginary'.split(' '));
const cTypes = new Set('HANDLE DWORD BOOL LPVOID ULONGLONG CRITICAL_SECTION Veicolo TipoVeicolo Parcheggio ConfigFlusso pthread_t pthread_mutex_t sem_t time_t FILE NULL'.split(' '));
const cCalls = new Set('CreateSemaphoreA CreateThread WaitForSingleObject ReleaseSemaphore EnterCriticalSection LeaveCriticalSection InitializeCriticalSection DeleteCriticalSection CloseHandle pthread_create pthread_join pthread_mutex_lock pthread_mutex_unlock pthread_mutex_init pthread_mutex_destroy sem_open sem_close sem_unlink sem_wait sem_post clock_gettime nanosleep printf fprintf perror malloc free time difftime GetTickCount64 GetTickCount GetLastError Sleep'.split(' '));

function highlightCLine(line) {
  let html = '';
  let i = 0;
  while (i < line.length) {
    if (line.startsWith('/*', i)) {
      const end = line.indexOf('*/', i + 2);
      const stop = end === -1 ? line.length : end + 2;
      html += `<span class="tok-comment">${escapeHtml(line.slice(i, stop))}</span>`;
      i = stop;
      continue;
    }
    if (line.startsWith('//', i)) {
      html += `<span class="tok-comment">${escapeHtml(line.slice(i))}</span>`;
      break;
    }
    const ch = line[i];
    if (ch === '"' || ch === "'") {
      const quote = ch;
      let j = i + 1;
      while (j < line.length) {
        if (line[j] === '\\') { j += 2; continue; }
        if (line[j] === quote) { j++; break; }
        j++;
      }
      html += `<span class="tok-string">${escapeHtml(line.slice(i, j))}</span>`;
      i = j;
      continue;
    }
    if (ch === '#' && /^#\s*[A-Za-z_]\w*/.test(line.slice(i))) {
      const token = line.slice(i).match(/^#\s*[A-Za-z_]\w*/)[0];
      html += `<span class="tok-pre">${escapeHtml(token)}</span>`;
      i += token.length;
      continue;
    }
    if (/[A-Za-z_]/.test(ch)) {
      const token = line.slice(i).match(/^[A-Za-z_]\w*/)[0];
      let cls = '';
      if (cKeywords.has(token)) cls = 'tok-keyword';
      else if (cTypes.has(token)) cls = 'tok-type';
      else if (cCalls.has(token)) cls = 'tok-function';
      html += cls ? `<span class="${cls}">${token}</span>` : token;
      i += token.length;
      continue;
    }
    if (/\d/.test(ch)) {
      const token = line.slice(i).match(/^\d+(?:\.\d+)?(?:[uUlLfF]+)?/)[0];
      html += `<span class="tok-number">${token}</span>`;
      i += token.length;
      continue;
    }
    html += escapeHtml(ch);
    i++;
  }
  return html || '&nbsp;';
}

function renderSource(source) {
  const inBlock = { active: false };
  const lines = source.replaceAll('\r\n', '\n').split('\n');
  const markup = lines.map((line, index) => {
    let code = '';
    if (inBlock.active) {
      const end = line.indexOf('*/');
      if (end === -1) {
        code = `<span class="tok-comment">${escapeHtml(line)}</span>`;
      } else {
        code = `<span class="tok-comment">${escapeHtml(line.slice(0, end + 2))}</span>${highlightCLine(line.slice(end + 2))}`;
        inBlock.active = false;
      }
    } else {
      const start = line.indexOf('/*');
      const end = start === -1 ? -1 : line.indexOf('*/', start + 2);
      if (start !== -1 && end === -1) {
        code = `${highlightCLine(line.slice(0, start))}<span class="tok-comment">${escapeHtml(line.slice(start))}</span>`;
        inBlock.active = true;
      } else {
        code = highlightCLine(line);
      }
    }
    return `<div class="code-line"><span class="line-no" aria-hidden="true">${String(index + 1).padStart(3, '0')}</span><span class="line-code">${code}</span></div>`;
  }).join('');
  return markup;
}

if (document.getElementById('code-panel')) {
  async function loadSource(version) {
    const panel = document.getElementById('code-panel');
    const meta = sourceLabels[version];
    panel.setAttribute('aria-labelledby', meta.tab);
    panel.innerHTML = '<div class="code-loading">Caricamento del sorgente C…</div>';
    document.getElementById('code-caption').innerHTML = `<div><strong>${meta.title}</strong><span>${meta.description}</span></div><code>${escapeHtml(meta.command)}</code>`;
    document.getElementById('download-code').href = meta.download;
    document.getElementById('download-code').download = meta.file;
    try {
      const response = await fetch(sourcePaths[version]);
      if (!response.ok) throw new Error('HTTP ' + response.status);
      sourceText = await response.text();
      currentSource = version;
      panel.innerHTML = renderSource(sourceText);
      panel.scrollTop = 0;
      panel.scrollLeft = 0;
    } catch (error) {
      panel.innerHTML = `<div class="code-loading">Il sorgente non è disponibile (${escapeHtml(error.message)}). Usa il link di download.</div>`;
    }
  }

  document.querySelectorAll('[data-code]').forEach((button) => {
    button.addEventListener('click', () => {
      document.querySelectorAll('[data-code]').forEach((tab) => {
        const selected = tab === button;
        tab.classList.toggle('active', selected);
        tab.setAttribute('aria-selected', String(selected));
        tab.tabIndex = selected ? 0 : -1;
      });
      loadSource(button.dataset.code);
    });
  });
  loadSource('win32');

  // Pattern ARIA tablist: le frecce e Home/End spostano il focus e attivano la scheda.
  const codeTabs = [...document.querySelectorAll('.code-tab')];
  codeTabs.forEach((tab, index) => tab.addEventListener('keydown', (event) => {
    let next = index;
    if (event.key === 'ArrowRight') next = (index + 1) % codeTabs.length;
    else if (event.key === 'ArrowLeft') next = (index - 1 + codeTabs.length) % codeTabs.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = codeTabs.length - 1;
    else return;
    event.preventDefault();
    codeTabs[next].focus();
    codeTabs[next].click();
  }));

  const explainDetail = document.getElementById('explain-detail');
  function showExplanation(key) {
    const item = explanations[key];
    if (!item) return;
    explainDetail.innerHTML = `<h4>${item.title}</h4><p>${item.body}</p>`;
    document.querySelectorAll('[data-explain]').forEach((button) => button.classList.toggle('selected', button.dataset.explain === key));
  }
  document.querySelectorAll('[data-explain]').forEach((button) => button.addEventListener('click', () => showExplanation(button.dataset.explain)));
  showExplanation('create');

  document.getElementById('copy-code').addEventListener('click', async (event) => {
    const button = event.currentTarget;
    const label = button.innerHTML;
    try {
      await navigator.clipboard.writeText(sourceText);
      button.textContent = 'Copiato ✓';
      window.setTimeout(() => { button.innerHTML = label; }, 1500);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = sourceText;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.append(textarea);
      textarea.select();
      document.execCommand('copy');
      textarea.remove();
      button.textContent = 'Copiato ✓';
      window.setTimeout(() => { button.innerHTML = label; }, 1500);
    }
  });
}

const unsafeStates = [
  'A legge 1 libero',
  'B legge 1 libero',
  'decrementa a 0',
  'scrive 0: crede di prenotare',
];
const safeStates = [
  'A controlla lo stato dentro la sezione critica',
  'B non può leggere mentre A possiede il lock',
  'A decrementa a 0 e rilascia il mutex',
  'B vede 0: non entra e resta in attesa',
];
const unsafeOperations = ['legge 1', 'legge 1', 'scrive 0', 'scrive 0'];
const safeOperations = ['lock → legge 1', 'tenta lock → attende', 'decrementa 0 → unlock', 'lock → legge 0'];
function setRaceMode(mode) {
  const safe = mode === 'safe';
  document.querySelectorAll('[data-race-mode]').forEach((button) => {
    const selected = button.dataset.raceMode === mode;
    button.classList.toggle('selected', selected);
    button.setAttribute('aria-pressed', String(selected));
  });
  const rows = document.querySelectorAll('.timeline-row');
  rows.forEach((row, i) => {
    row.children[1].textContent = (safe ? safeOperations : unsafeOperations)[i];
    row.querySelector('.timeline-state').textContent = (safe ? safeStates : unsafeStates)[i];
  });
  const lastRow = document.querySelectorAll('.timeline-row')[3];
  lastRow?.classList.toggle('danger-row', !safe);
  const outcome = document.getElementById('race-outcome');
  outcome.classList.toggle('safe-outcome', safe);
  outcome.innerHTML = safe
    ? '<span aria-hidden="true">✓</span><strong>MUTUA ESCLUSIONE</strong><span>B attende, poi trova 0</span>'
    : '<span aria-hidden="true">!</span><strong>OVERBOOKING</strong><span>due auto, uno stallo</span>';
}
document.querySelectorAll('[data-race-mode]').forEach((button) => button.addEventListener('click', () => setRaceMode(button.dataset.raceMode)));

if (document.getElementById('sim-start')) {
  // Simulatore deterministico: stessa regola C, resa visuale con uno scheduler JS.
  const capacities = { standard: 32, vip: 3, disabled: 5, pink: 5, electric: 5 };
  const totalCapacity = Object.values(capacities).reduce((sum, capacity) => sum + capacity, 0);
  const categoryNames = { standard: 'standard', vip: 'VIP', disabled: 'accessibile', pink: 'rosa (gravidanza)', electric: 'ricarica elettrica' };
  const vehicleLabels = { standard: 'auto standard', moto: 'moto (stallo standard)', disabled: 'richiesta stallo accessibile', vip: 'richiesta stallo VIP', pink: 'richiesta stallo rosa (gravidanza)', electric: 'auto elettrica (ricarica)' };
  const typeCycle = ['standard', 'moto', 'disabled', 'vip', 'pink', 'electric'];
  let sim = null;
  let simTimer = null;
  let speed = 1.5;

  function emptySim() {
    return {
      phase: 'ready', target: Number(document.getElementById('vehicle-count').value),
      now: 0, lastMetricAt: 0, areaOccupancy: 0, tick: 0, flowDue: [250, 480], spawned: 0, nextId: 1,
      free: { ...capacities },
      slots: Object.fromEntries(Object.entries(capacities).map(([category, capacity]) => [category, Array(capacity).fill(null)])),
      active: [], queue: [], log: [], acquired: 0, released: 0, completed: 0,
      waitTotal: 0, waitCount: 0, peak: 0, maxQueue: 0,
    };
  }

  function integrateOccupancy() {
    const elapsed = sim.now - sim.lastMetricAt;
    if (elapsed > 0) {
      sim.areaOccupancy += sim.active.length * elapsed;
      sim.lastMetricAt = sim.now;
    }
  }

  function writeLog(message, kind = 'info') {
    if (!sim) return;
    const timestamp = `T+${(sim.now / 1000).toFixed(1).padStart(5, '0')}s`;
    sim.log.push({ timestamp, message, kind });
    if (sim.log.length > 60) sim.log.shift();
    const area = document.getElementById('sim-log');
    area.innerHTML = sim.log.map((entry) => `<div class="log-row"><time>${entry.timestamp}</time><span class="log-${entry.kind}">${escapeHtml(entry.message)}</span></div>`).join('');
    area.scrollTop = area.scrollHeight;
  }

  function usedCategory(vehicle) {
    return vehicle.type === 'moto' ? 'standard' : vehicle.type;
  }

  function enterParking(vehicle) {
    const category = usedCategory(vehicle);
    if (sim.free[category] <= 0) return false;
    const slot = sim.slots[category].findIndex((value) => value === null);
    if (slot < 0) return false;
    sim.free[category]--;
    sim.slots[category][slot] = vehicle;
    vehicle.category = category;
    vehicle.slot = slot;
    vehicle.enteredAt = sim.now;
    vehicle.exitAt = sim.now + (3400 + (vehicle.id % 4) * 1000); // 3,4–6,4 s per rendere visibili brevi attese.
    vehicle.wait = sim.now - vehicle.arrivedAt;
    sim.active.push(vehicle);
    sim.acquired++;
    sim.waitTotal += vehicle.wait;
    sim.waitCount++;
    const occupied = Object.values(sim.free).reduce((sum, free) => sum + free, 0);
    const currentOccupied = totalCapacity - occupied;
    sim.peak = Math.max(sim.peak, currentOccupied);
    writeLog(`[PARCHEGGIO] Auto-${vehicle.id} entra nello stallo ${slot + 1} (${categoryNames[category]}). Occupati: ${capacities[category] - sim.free[category]} / ${capacities[category]}.`, 'enter');
    return true;
  }

  function createVehicle(flow) {
    if (sim.spawned >= sim.target) return;
    const id = sim.nextId++;
    const type = typeCycle[(id - 1) % typeCycle.length];
    const vehicle = { id, type, flow, arrivedAt: sim.now, slot: -1, category: usedCategory({ type }) };
    sim.spawned++;
    writeLog(`[Ingresso ${flow}] Auto-${id} (${vehicleLabels[type]}) arriva.`, 'info');
    if (!enterParking(vehicle)) {
      sim.queue.push(vehicle);
      sim.maxQueue = Math.max(sim.maxQueue, sim.queue.length);
      writeLog(`[ATTESA] Auto-${id} in coda per un posto ${categoryNames[vehicle.category]}.`, 'wait');
    }
  }

  function drainQueues() {
    // Ogni categoria ha il proprio semaforo: una coda non blocca gli altri tipi di stallo.
    for (const category of Object.keys(capacities)) {
      while (sim.free[category] > 0) {
        const index = sim.queue.findIndex((vehicle) => vehicle.category === category);
        if (index === -1) break;
        const [vehicle] = sim.queue.splice(index, 1);
        writeLog(`[RISVEGLIO] Auto-${vehicle.id} ottiene il permesso liberato.`, 'done');
        enterParking(vehicle);
      }
    }
  }

  function finishVehicle(vehicle) {
    const category = vehicle.category;
    sim.slots[category][vehicle.slot] = null;
    sim.free[category]++;
    sim.released++;
    sim.completed++;
    writeLog(`[USCITA] Auto-${vehicle.id} libera lo stallo ${vehicle.slot + 1}; semaforo ${categoryNames[category]} +1.`, 'exit');
  }

  function renderSlots() {
    document.getElementById('parking-capacity').textContent = totalCapacity;
    document.getElementById('slots-total').textContent = totalCapacity;
    const entries = Object.keys(capacities).map((category) => [category, `slots-${category}`]);
    for (const [category, id] of entries) {
      const grid = document.getElementById(id);
      grid.innerHTML = sim.slots[category].map((vehicle, index) => `<span class="slot${vehicle ? ' filled' : ''}" title="${vehicle ? `Stallo ${index + 1}: auto ${vehicle.id}` : `Stallo ${index + 1}: libero`}" aria-hidden="true"></span>`).join('');
      const count = grid.closest('.live-category').querySelector('.live-count b');
      count.textContent = capacities[category] - sim.free[category];
    }
    document.getElementById('queue-count').textContent = sim.queue.length;
    const queue = sim.queue.slice(0, 8).map((vehicle) => `<span class="queue-car">A-${vehicle.id} · ${vehicle.type === 'moto' ? 'moto' : categoryNames[vehicle.category]}</span>`).join('');
    document.getElementById('queue-list').innerHTML = queue || '<span class="empty-queue">Nessuna auto in coda</span>';
    const occupied = totalCapacity - Object.values(sim.free).reduce((sum, free) => sum + free, 0);
    document.getElementById('occupancy-fill').style.width = `${(occupied / totalCapacity) * 100}%`;
    document.getElementById('peak-value').textContent = `${((sim.peak / totalCapacity) * 100).toFixed(0)}%`;
    document.getElementById('occupied-count').textContent = `${occupied} occupati`;
    document.getElementById('average-wait').textContent = sim.waitCount ? `${(sim.waitTotal / sim.waitCount / 1000).toFixed(2)}` : '—';
    document.getElementById('completed-count').textContent = sim.completed;
    document.getElementById('released-count').textContent = `${sim.released} / ${sim.acquired}`;
    const meanRate = sim.now > 0 ? sim.areaOccupancy / (totalCapacity * sim.now) * 100 : 0;
    document.getElementById('mean-utilization').textContent = `${meanRate.toFixed(1)}%`;
    document.getElementById('sim-clock').textContent = `${String(Math.floor(sim.now / 60000)).padStart(2, '0')}:${String(Math.floor((sim.now % 60000) / 1000)).padStart(2, '0')}`;
  }

  function finishSimulation() {
    if (simTimer) window.clearInterval(simTimer);
    simTimer = null;
    sim.phase = 'done';
    document.getElementById('sim-status').textContent = 'Simulazione completata';
    document.getElementById('sim-led').style.background = '#8c9a92';
    document.getElementById('sim-start').disabled = false;
    document.getElementById('sim-start').innerHTML = '<span aria-hidden="true">▶</span> Nuova prova';
    document.getElementById('sim-pause').disabled = true;
    const meanRate = sim.now > 0 ? sim.areaOccupancy / (totalCapacity * sim.now) * 100 : 0;
    writeLog(`[FINE] ${sim.completed} auto completate; permessi restituiti ${sim.released}/${sim.acquired}; tasso medio ${meanRate.toFixed(1)}%, picco ${(sim.peak / totalCapacity * 100).toFixed(0)}%.`, 'done');
    renderSlots();
  }

  function tickSimulation() {
    if (!sim || sim.phase !== 'running') return;
    sim.now += 100 * speed;
    integrateOccupancy(); /* Integra l'occupazione durante l'intervallo appena trascorso. */
    sim.tick++;
    const leaving = sim.active.filter((vehicle) => vehicle.exitAt <= sim.now);
    for (const vehicle of leaving) {
      sim.active = sim.active.filter((current) => current !== vehicle);
      finishVehicle(vehicle);
    }
    drainQueues();
    const intervals = [360, 520];
    for (let flow = 0; flow < 2; flow++) {
      while (sim.flowDue[flow] <= sim.now && sim.spawned < sim.target) {
        createVehicle(flow + 1);
        sim.flowDue[flow] += intervals[flow];
      }
    }
    renderSlots();
    if (sim.spawned >= sim.target && sim.active.length === 0 && sim.queue.length === 0) finishSimulation();
  }

  function updateControls() {
    const running = sim?.phase === 'running';
    const paused = sim?.phase === 'paused';
    document.getElementById('sim-start').disabled = running;
    document.getElementById('sim-pause').disabled = !running && !paused;
    document.getElementById('sim-pause').innerHTML = paused ? '<span aria-hidden="true">▶</span> Riprendi' : '<span aria-hidden="true">Ⅱ</span> Pausa';
  }

  function resetSimulation() {
    if (simTimer) window.clearInterval(simTimer);
    simTimer = null;
    sim = emptySim();
    document.getElementById('sim-status').textContent = 'Pronto per la prova';
    document.getElementById('sim-led').style.background = '';
    document.getElementById('sim-start').disabled = false;
    document.getElementById('sim-start').innerHTML = '<span aria-hidden="true">▶</span> Avvia';
    document.getElementById('sim-pause').disabled = true;
    document.getElementById('sim-pause').innerHTML = '<span aria-hidden="true">Ⅱ</span> Pausa';
    document.getElementById('sim-log').innerHTML = '<div class="terminal-empty">Il log mostrerà le operazioni eseguite dai thread…</div>';
    document.getElementById('sim-clock').textContent = '00:00';
    renderSlots();
  }

  function startSimulation() {
    resetSimulation();
    sim.target = Number(document.getElementById('vehicle-count').value);
    sim.phase = 'running';
    document.getElementById('sim-status').textContent = 'Due ingressi stanno generando veicoli';
    document.getElementById('sim-led').style.background = '#4c7a5a';
    writeLog(`[AVVIO] Due flussi; ${sim.target} veicoli; velocità ${speed.toFixed(1)}×.`, 'done');
    updateControls();
    simTimer = window.setInterval(tickSimulation, 100);
  }

  document.getElementById('vehicle-count').addEventListener('input', (event) => {
    document.getElementById('vehicle-count-value').firstChild.textContent = `${event.target.value} `;
    event.target.setAttribute('aria-valuetext', `${event.target.value} veicoli`);
  });
  document.getElementById('speed-range').addEventListener('input', (event) => {
    speed = Number(event.target.value);
    const localizedSpeed = speed.toLocaleString('it-IT', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    document.getElementById('speed-value').textContent = localizedSpeed;
    event.target.setAttribute('aria-valuetext', `${localizedSpeed} volte più veloce`);
  });
  document.getElementById('sim-start').addEventListener('click', startSimulation);
  document.getElementById('sim-reset').addEventListener('click', resetSimulation);
  document.getElementById('sim-pause').addEventListener('click', () => {
    if (!sim) return;
    if (sim.phase === 'running') {
      window.clearInterval(simTimer);
      simTimer = null;
      sim.phase = 'paused';
      document.getElementById('sim-status').textContent = 'In pausa';
      document.getElementById('sim-led').style.background = '#bd9455';
      writeLog('[PAUSA] Il tempo simulato è fermo.', 'wait');
    } else if (sim.phase === 'paused') {
      sim.phase = 'running';
      document.getElementById('sim-status').textContent = 'Simulazione ripresa';
      document.getElementById('sim-led').style.background = '#4c7a5a';
      writeLog('[RIPRESA] I due flussi continuano.', 'done');
      simTimer = window.setInterval(tickSimulation, 100);
    }
    updateControls();
  });
  document.getElementById('clear-log').addEventListener('click', () => {
    if (sim) sim.log = [];
    document.getElementById('sim-log').innerHTML = '<div class="terminal-empty">Log pulito; gli eventi successivi appariranno qui…</div>';
  });

  // Confronto guidato e leggibile: ogni passaggio resta visibile 2,5 secondi.
  const replayRace = document.getElementById('race-replay');
  const pauseRace = document.getElementById('race-pause');
  const safeSteps = [...document.querySelectorAll('.sim-race-card.safe .race-sim-step')];
  const unsafeSteps = [...document.querySelectorAll('.sim-race-card.unsafe .race-sim-step')];
  const result = document.getElementById('sim-race-result');
  const narrations = [
    'Passo 1/4: A entra nella sezione critica; senza protezione, A legge 1.',
    'Passo 2/4: B resta fuori dal mutex; senza protezione, B legge ancora 1.',
    'Passo 3/4: A porta il valore a 0 e sblocca; le due scritture non protette si sovrappongono.',
    'Passo 4/4: B trova 0 e attende; senza lock, entrambe le auto risultano ammesse nello stesso stallo: overbooking.'
  ];
  const raceStepDelay = 2500;
  let raceStep = 0;
  let raceTimer = null;
  let racePaused = false;
  let currentNarration = '';

  const advanceRace = () => {
    raceTimer = null;
    if (racePaused) return;
    if (raceStep >= safeSteps.length) {
      result.textContent = 'Esito: con semaforo + mutex il limite di 1 è rispettato; senza sincronizzazione si verifica overbooking.';
      replayRace.disabled = false;
      replayRace.textContent = '▶ Riproduci confronto';
      pauseRace.disabled = true;
      pauseRace.innerHTML = '<span aria-hidden="true">Ⅱ</span> Pausa';
      pauseRace.setAttribute('aria-pressed', 'false');
      return;
    }
    safeSteps.forEach((row, index) => row.classList.toggle('active', index === raceStep));
    unsafeSteps.forEach((row, index) => row.classList.toggle('active', index === raceStep));
    currentNarration = narrations[raceStep];
    result.textContent = currentNarration;
    raceStep++;
    raceTimer = window.setTimeout(advanceRace, raceStepDelay);
  };

  replayRace.addEventListener('click', () => {
    if (raceTimer) window.clearTimeout(raceTimer);
    raceStep = 0;
    currentNarration = '';
    racePaused = false;
    replayRace.disabled = true;
    replayRace.textContent = 'Confronto in corso…';
    pauseRace.disabled = false;
    pauseRace.innerHTML = '<span aria-hidden="true">Ⅱ</span> Pausa';
    pauseRace.setAttribute('aria-pressed', 'false');
    advanceRace();
  });

  pauseRace.addEventListener('click', () => {
    if (pauseRace.disabled) return;
    racePaused = !racePaused;
    pauseRace.setAttribute('aria-pressed', String(racePaused));
    if (racePaused) {
      if (raceTimer) window.clearTimeout(raceTimer);
      raceTimer = null;
      pauseRace.innerHTML = '<span aria-hidden="true">▶</span> Riprendi';
      result.textContent = `In pausa — ${currentNarration}`;
      return;
    }
    pauseRace.innerHTML = '<span aria-hidden="true">Ⅱ</span> Pausa';
    result.textContent = currentNarration;
    raceTimer = window.setTimeout(advanceRace, raceStepDelay);
  });
  resetSimulation();
}

// Progresso della pagina e stato attivo dei link di navigazione multi-pagina.
const progressFill = document.getElementById('reading-progress-fill');
const progressText = document.getElementById('reading-percent');
let scheduled = false;
function updateProgress() {
  const scrollable = document.documentElement.scrollHeight - window.innerHeight;
  const value = scrollable > 0 ? Math.min(100, Math.max(0, window.scrollY / scrollable * 100)) : 0;
  if (progressFill) progressFill.style.width = `${value}%`;
  if (progressText) progressText.textContent = `${Math.round(value)}%`;
  scheduled = false;
}
window.addEventListener('scroll', () => {
  if (!scheduled) {
    scheduled = true;
    window.requestAnimationFrame(updateProgress);
  }
}, { passive: true });
updateProgress();
function normalizeRoute(path) {
  const route = path.replace(/\/index\.html$/, '').replace(/\/+$/, '');
  return route ? `${route}/` : '/';
}
const currentRoute = normalizeRoute(window.location.pathname);
const railLinks = [...document.querySelectorAll('.rail-link')];
railLinks.forEach((link) => {
  const linkRoute = normalizeRoute(new URL(link.href, window.location.href).pathname);
  const active = linkRoute === currentRoute;
  link.classList.toggle('active', active);
  if (active) link.setAttribute('aria-current', 'page');
  else link.removeAttribute('aria-current');
});

// Le immagini archiviate hanno una copia locale di ripiego per l'anteprima.
document.querySelectorAll('img[data-fallback]').forEach((image) => {
  image.addEventListener('error', () => {
    if (image.dataset.fallback && !image.dataset.fallbackUsed) {
      image.dataset.fallbackUsed = 'true';
      image.src = image.dataset.fallback;
    }
  }, { once: true });
});


// Tema globale persistente, disponibile in tutte le pagine che condividono questo modulo.
function initThemeToggle() {
  const topbar = document.querySelector('.topbar');
  if (!topbar || topbar.querySelector('.theme-toggle')) return;

  let theme = 'light';
  try {
    theme = window.localStorage.getItem('parking-theme') === 'dark' ? 'dark' : 'light';
  } catch {
    // Se lo storage è bloccato, il controllo continua a funzionare solo per la visita corrente.
  }

  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'theme-toggle';
  toggle.setAttribute('aria-pressed', 'false');
  toggle.innerHTML = '<span aria-hidden="true" class="theme-toggle-icon"></span>';

  const updateTheme = (nextTheme) => {
    theme = nextTheme;
    document.documentElement.dataset.theme = theme;
    const isDark = theme === 'dark';
    const label = isDark ? 'Attiva modalità chiara' : 'Attiva modalità scura';
    toggle.setAttribute('aria-label', label);
    toggle.setAttribute('title', label);
    toggle.setAttribute('aria-pressed', String(isDark));
    toggle.querySelector('.theme-toggle-icon').textContent = isDark ? '☼' : '☾';
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', isDark ? '#141a17' : '#f4f7f6');
  };

  const topCta = topbar.querySelector('.top-cta');
  if (topCta) {
    const actions = document.createElement('div');
    actions.className = 'top-actions';
    topbar.insertBefore(actions, topCta);
    actions.append(toggle, topCta);
  } else {
    topbar.append(toggle);
  }

  toggle.addEventListener('click', () => {
    const nextTheme = theme === 'dark' ? 'light' : 'dark';
    updateTheme(nextTheme);
    try {
      window.localStorage.setItem('parking-theme', nextTheme);
    } catch {
      // La preferenza resta applicata finché la pagina è aperta.
    }
  });

  updateTheme(theme);
}

initThemeToggle();


// Percorso didattico condiviso: rende esplicita la tappa successiva in tutte le pagine.
const learningJourney = [
  { path: '/', label: 'Panoramica', nextPath: '/sistema/', nextLabel: 'Il modello', title: 'Inizia dal modello del sistema.', description: 'Segui le otto tappe: dal parcheggio e dai thread fino alla verifica e alle conseguenze civiche delle regole.', action: 'Vai al modello' },
  { path: '/sistema/', label: 'Il modello', nextPath: '/race-condition/', nextLabel: 'Race condition', title: 'Scopri cosa può andare storto senza protezioni.', description: 'Osserva come due ingressi possono leggere lo stesso stato e ammettere più auto del consentito.', action: 'Vai a Race condition' },
  { path: '/race-condition/', label: 'Race condition', nextPath: '/sincronizzazione/', nextLabel: 'Sincronizzazione', title: 'Metti il lavoro in sicurezza.', description: 'Passa dal problema alle tecniche che coordinano i thread: semafori e mutex.', action: 'Vai a Sincronizzazione' },
  { path: '/sincronizzazione/', label: 'Sincronizzazione', nextPath: '/codice/', nextLabel: 'Codice C', title: 'Ritrova le primitive nel codice.', description: 'Confronta le versioni Win32, VS Express 2012 e pthread; leggi le istruzioni che proteggono lo stato condiviso.', action: 'Apri il Codice C' },
  { path: '/codice/', label: 'Codice C', nextPath: '/simulatore/', nextLabel: 'Simulatore', title: 'Osserva la concorrenza in movimento.', description: 'Avvia i due flussi, modifica i parametri e segui attese, stalli e permessi restituiti.', action: 'Apri il simulatore' },
  { path: '/simulatore/', label: 'Simulatore', nextPath: '/verifica/', nextLabel: 'Verifica', title: 'Controlla gli invarianti, non solo il risultato.', description: 'Verifica capienza, pulizia dei thread e restituzione dei permessi anche sotto stress.', action: 'Vai alla verifica' },
  { path: '/verifica/', label: 'Verifica', nextPath: '/educazione-civica/', nextLabel: 'Educazione civica', title: 'Una regola corretta è anche equa?', description: 'Concludi il percorso discutendo accesso alle risorse, giustizia sociale ed etica dell’intelligenza artificiale.', action: 'Vai a Educazione civica' },
  { path: '/educazione-civica/', label: 'Educazione civica', nextPath: '/', nextLabel: 'Panoramica', title: 'Percorso completato: rivedi la mappa o ricomincia.', description: 'Hai attraversato otto tappe, dalla correttezza del codice alle conseguenze civiche delle regole.', action: 'Torna alla panoramica', complete: true },
];

function initLearningJourney() {
  const stepIndex = learningJourney.findIndex((step) => step.path === currentRoute);
  if (stepIndex < 0) return;

  const railLabel = document.querySelector('.rail-label');
  if (railLabel) railLabel.textContent = 'PERCORSO · 8 TAPPE';
  const rail = document.querySelector('.reading-rail');
  if (rail) rail.setAttribute('aria-label', 'Percorso didattico, otto tappe');
  const progressCaption = document.querySelector('.rail-progress-copy span:last-child');
  if (progressCaption) progressCaption.textContent = 'pagina letta';

  const mobileNav = document.querySelector('.mobile-nav');
  if (mobileNav) {
    const hasOverview = [...mobileNav.querySelectorAll('a')].some((link) => normalizeRoute(new URL(link.href, window.location.href).pathname) === '/');
    if (!hasOverview) {
      const overview = document.createElement('a');
      overview.href = '/';
      overview.textContent = 'Panoramica';
      mobileNav.prepend(overview);
    }
    mobileNav.querySelectorAll('a').forEach((link) => {
      const linkRoute = normalizeRoute(new URL(link.href, window.location.href).pathname);
      const index = learningJourney.findIndex((step) => step.path === linkRoute);
      if (index >= 0) {
        link.dataset.step = String(index).padStart(2, '0');
        link.setAttribute('aria-label', `Tappa ${String(index).padStart(2, '0')}: ${learningJourney[index].label}`);
      }
      if (linkRoute === currentRoute) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
  }

  const current = learningJourney[stepIndex];
  const isComplete = Boolean(current.complete);
  const nextIndex = isComplete ? 0 : stepIndex + 1;
  const kicker = isComplete
    ? 'PERCORSO COMPLETATO'
    : `PROSSIMA TAPPA · ${String(nextIndex).padStart(2, '0')} / ${learningJourney[nextIndex].label.toUpperCase()}`;
  const footer = document.querySelector('.site-footer');
  if (!footer) return;

  const panel = document.createElement('section');
  panel.className = 'learning-next section-wrap';
  panel.setAttribute('aria-labelledby', 'learning-next-title');
  panel.innerHTML = `<div class="learning-next-copy"><span class="learning-next-kicker">${kicker}</span><h2 id="learning-next-title">${current.title}</h2><p>${current.description}</p></div><a class="learning-next-link" href="${current.nextPath}">${current.action}<span aria-hidden="true">→</span></a>`;
  footer.before(panel);
}

initLearningJourney();
