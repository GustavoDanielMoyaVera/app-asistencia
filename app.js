const API_URL = '/api';
if (!sessionStorage.getItem('app_asistencia_token')) window.location.replace('/login.html');
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
const navItems = document.querySelectorAll('.nav-item');
const pages = document.querySelectorAll('.page');
const toast = document.querySelector('#toast');
let attendanceStudents = [];
let attendanceRecords = [];
let activeCourseId = null;
let newAttendanceSession = false;
let sessionStudents = [];
let pendingStudent = null;
let sessionClosed = false;
let attendanceSessionId = null;
let sessionModuleCount = 1;
let pendingExistingStudent = false;
let sessionDrafts = new Map();
let courseMaterials = [];
let sessionMaterialIds = new Set();
let courseProgram = { program: null, topics: [] };
let sessionTopics = [];
let undoTimer = null;
let undoAction = null;
let attendanceTableSort = { kind: 'recent', direction: 'desc' };

function formatModuleValue(value) {
  const number = Number(value || 0);
  return Number.isInteger(number) ? String(number) : number.toLocaleString('es-AR', { maximumFractionDigits: 1 });
}

function studentPhotoUrl(student) {
  const code = String(student.student_code || student.email?.match(/alumno(\d+)@/i)?.[1] || '').padStart(3, '0');
  return Number(code) >= 1 && Number(code) <= 6 ? `/assets/students/student-${code}.jpg` : null;
}

function formatCourseContext(course) {
  const now = new Date();
  const weekday = now.toLocaleDateString('es-AR', { weekday: 'long' });
  const date = now.toLocaleDateString('es-AR', { day: 'numeric', month: 'short' }).replace('.', '');
  const suggested = defaultModulesForCourse(course);
  return `${course.subject} · ${course.name} · ${course.year_level} · ${weekday.charAt(0).toUpperCase() + weekday.slice(1)} ${date} · ${formatModuleValue(suggested)} módulo${suggested === 1 ? '' : 's'} sugerido${suggested === 1 ? '' : 's'}`;
}

async function loadCourseProgram(courseId) {
  try {
    courseProgram = await apiFetch(`/courses/${courseId}/program`);
    const picker = document.querySelector('#program-topic-picker');
    if (picker) {
      const units = [...new Map((courseProgram.topics || []).map((item) => [`${item.unit_number}-${item.unit_title}`, { number: item.unit_number, title: item.unit_title }])).values()];
      picker.querySelector('#program-unit-buttons').innerHTML = units.length ? units.map((unit, index) => `<button type="button" class="program-unit-button${index === 0 ? ' selected' : ''}" data-unit-number="${unit.number}">${unit.title}</button>`).join('') : '<small class="program-topics-empty">No hay unidades cargadas</small>';
      renderProgramTopicOptions();
    }
  } catch (error) { showToast(error.message); }
}

function renderProgramTopicOptions() {
  const container = document.querySelector('#program-topic-options');
  const unit = Number(document.querySelector('.program-unit-button.selected')?.dataset.unitNumber || 0);
  const query = document.querySelector('#session-topic')?.value.trim().toLowerCase() || '';
  if (!container) return;
  const topics = (courseProgram.topics || []).filter((item) => (query ? true : (!unit || Number(item.unit_number) === unit)) && (!query || item.title.toLowerCase().includes(query)));
  const selectedIds = new Set(sessionTopics.map((topic) => Number(topic.programTopicId)).filter(Boolean));
  container.innerHTML = topics.length ? topics.map((item) => { const selected = selectedIds.has(Number(item.id)) || sessionTopics.some((topic) => (topic.title || topic).toLowerCase() === item.title.toLowerCase()); return `<button type="button" class="program-topic-option${selected ? ' selected' : ''}" data-topic-id="${item.id}" data-title="${item.title}"><span class="program-topic-check">${selected ? '✓' : ''}</span><span><strong>${item.title}</strong></span></button>`; }).join('') : '<small class="program-topics-empty">No hay contenidos que coincidan.</small>';
}

function renderSessionTopics() {
  const list = document.querySelector('#session-topic-tags');
  if (list) list.innerHTML = sessionTopics.map((topic, index) => `<button type="button" class="topic-tag" data-topic-index="${index}" title="Eliminar contenido">${topic.title || topic}<span aria-hidden="true">×</span></button>`).join('');
  const input = document.querySelector('#session-topic');
  if (input) input.value = '';
  document.querySelectorAll('.topic-tag').forEach((tag) => tag.addEventListener('click', () => removeSessionTopic(Number(tag.dataset.topicIndex))));
  renderProgramTopicOptions();
}

function removeSessionTopic(index) {
  const removed = sessionTopics[index];
  if (!removed) return;
  sessionTopics = sessionTopics.filter((_, itemIndex) => itemIndex !== index);
  renderSessionTopics();
  showToast(`Contenido eliminado: ${removed.title || removed}.`, () => { sessionTopics.splice(index, 0, removed); renderSessionTopics(); showToast(`Contenido restaurado: ${removed.title || removed}.`); }, 'warning');
}

function renderAcademicRules(course) {
  const card = document.querySelector('#academic-rules-card');
  if (!card || !course) return;
  card.innerHTML = `<strong>Condiciones académicas</strong><div><span><b>Promoción</b>${course.promotion_attendance || 90}% de asistencia</span><span><b>Regularidad</b>${course.regular_attendance || 75}% de asistencia</span><span><b>Correlativa</b>${course.prerequisite_name || 'Fisiología II'}</span></div><small>Promoción: ${course.promotion_prerequisite_deadline || 'hasta mesas de mayo'}. Regularidad: ${course.regular_prerequisite_deadline || 'aprobación durante el cursado'}.</small>`;
}

async function addSelectedProgramTopics() {
  const selected = [...document.querySelectorAll('#program-topic-options .program-topic-option.selected')].map((button) => ({ id: Number(button.dataset.topicId), title: button.dataset.title }));
  if (!selected.length) { showToast('Seleccioná al menos un contenido del programa.'); return; }
  for (const topic of selected) {
    if (!sessionTopics.some((item) => Number(item.programTopicId) === topic.id || (item.title || item).toLowerCase() === topic.title.toLowerCase())) {
      if (attendanceSessionId) await saveSessionTopic(topic.title, topic.id);
      else sessionTopics.push({ title: topic.title, programTopicId: topic.id });
    }
  }
  renderSessionTopics();
  document.querySelector('#program-topic-picker').classList.add('hidden');
}

async function saveCourseProgram() {
  if (!activeCourseId) return;
  const topics = document.querySelector('#program-topics').value.split('\n').map((item) => item.trim()).filter(Boolean);
  try {
    await apiFetch(`/courses/${activeCourseId}/program`, { method: 'POST', body: JSON.stringify({ title: document.querySelector('#program-title').value, description: document.querySelector('#program-description').value, topics }) });
    await loadCourseProgram(activeCourseId);
    showToast('Programa guardado correctamente.');
  } catch (error) { showToast(error.message); }
}

async function apiFetch(path, options = {}) {
  const token = sessionStorage.getItem('app_asistencia_token');
  const headers = { ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...(options.headers || {}) };
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(`${API_URL}${path}`, { ...options, headers });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error || 'No se pudo completar la operación.');
    error.status = response.status;
    throw error;
  }
  return data;
}

function dismissToast() {
  if (undoTimer) window.clearTimeout(undoTimer);
  undoTimer = null;
  undoAction = null;
    toast.classList.remove('show', 'toast-warning');
  toast.innerHTML = '';
}

  function showToast(message, undoCallback = null, tone = 'normal') {
  if (undoTimer) window.clearTimeout(undoTimer);
  undoAction = undoCallback;
  toast.innerHTML = '';
  const text = document.createElement('span');
  text.textContent = message;
  toast.appendChild(text);
  if (undoCallback) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'toast-undo';
    button.textContent = 'Deshacer';
    button.addEventListener('click', async () => {
      const action = undoAction;
      dismissToast();
      if (action) await action();
    });
    toast.appendChild(button);
  }
    toast.classList.remove('toast-warning');
    if (tone === 'warning') toast.classList.add('toast-warning');
    toast.classList.add('show');
  undoTimer = window.setTimeout(() => dismissToast(), undoCallback ? 7000 : 3600);
}

function initials(name) {
  return name.split(' ').slice(0, 2).map((part) => part[0]).join('').toUpperCase();
}

async function loadDashboard() {
  try {
    const data = await apiFetch('/dashboard');
    const course = data.course;
    if (!course) return;
    document.querySelector('#stat-attendance').textContent = `${data.attendancePercent}%`;
    document.querySelector('#stat-present').textContent = Number(course.present || 0);
    document.querySelector('#stat-absent').textContent = Number(course.absent || 0);
    document.querySelector('#stat-modules').textContent = data.weeklyModules;
    const percent = data.attendancePercent;
    document.querySelector('#dashboard-course-row').innerHTML = `<tr><td><strong>${course.name}</strong><small>${course.subject}</small></td><td>3 profesores</td><td>${course.present || 0}</td><td>${course.absent || 0}</td><td><div class="progress-cell"><div class="progress"><i style="width:${percent}%"></i></div><span>${percent}%</span></div></td><td><span class="status ${course.recorded ? 'ready' : 'pending'}">${course.recorded ? 'Completo' : 'Pendiente'}</span></td></tr>`;
  } catch (error) {
    document.querySelector('#dashboard-course-row').innerHTML = `<tr><td colspan="6">No se pudo cargar el resumen.</td></tr>`;
  }
}

function showSection(section) {
  pages.forEach((page) => page.classList.toggle('hidden', page.id !== section));
  navItems.forEach((item) => item.classList.toggle('active', item.dataset.section === section));
  if (section === 'attendance') {
    resetPageScroll();
    void loadAttendance().then(resetPageScroll);
  }
  if (section === 'student-view') loadStudentView();
}

function resetPageScroll() {
  window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
}

let studentViewLoaded = false;
let studentViewData = null;

async function loadStudentView() {
  if (studentViewLoaded) return;
  try {
    const [courses, records] = await Promise.all([apiFetch('/courses'), apiFetch('/attendance/today')]);
    const course = courses.find((item) => item.subject === 'Cátedra de Entrenamiento') || courses[0];
    if (!course) throw new Error('No hay una cátedra disponible.');
    const students = await apiFetch(`/courses/${course.id}/students`);
    const student = students[0];
    const record = records.find((item) => item.course_id === course.id && item.student_id === student?.id);
    const materials = await apiFetch(`/courses/${course.id}/materials`);
    const history = student ? await apiFetch(`/students/${student.id}/course-history?courseId=${course.id}`).catch(() => []) : [];
    studentViewData = { course, student, record, materials, history };
    document.querySelector('#student-class-title').textContent = course.subject;
    renderStudentStage(document.querySelector('#student-stage-select').value);
    document.querySelector('#student-stage-select').addEventListener('change', (event) => renderStudentStage(event.target.value));
    studentViewLoaded = true;
  } catch (error) {
    document.querySelector('#student-class-title').textContent = 'No se pudo cargar la clase';
    document.querySelector('#student-class-meta').textContent = error.message;
  }
}

function renderStudentStage(stageValue) {
  if (!studentViewData) return;
  const stage = Number(stageValue);
  const { student, record } = studentViewData;
  const labels = ['Clase programada', 'Toma de asistencia abierta', 'Clase en curso', 'Clase finalizada'];
  document.querySelector('#student-stage-track').innerHTML = labels.map((label, index) => `<div class="stage-item ${index + 1 === stage ? 'current' : ''} ${index + 1 < stage ? 'completed' : ''}"><span>${index + 1}</span><strong>${label}</strong></div>`).join('');
  const individual = record?.status === 'late' ? 'Tarde' : record?.status === 'excused' ? 'Justificada' : record?.status === 'absent' ? 'Ausente' : record ? 'Presente puntual' : 'Sin registrar';
  const individualClass = record?.status === 'late' ? 'late' : record?.status === 'absent' ? 'absent' : record ? 'present' : 'pending';
  const provisional = stage === 2 || stage === 3;
  document.querySelector('#student-status-card').innerHTML = `<div class="student-avatar-large">${student ? initials(student.full_name) : 'A1'}</div><div><p class="eyebrow">Mi asistencia</p><h3>${student?.full_name || 'Alumno de prueba'}</h3><span class="individual-status ${individualClass}">${individual}</span><p class="student-status-copy">${provisional ? 'El registro es provisional hasta que finalice la clase.' : stage === 4 ? 'Resultado consolidado por el docente.' : 'Todavía no comenzó la toma de asistencia.'}</p><div class="module-pills"><span>Módulo 1: ${record ? (record.status === 'late' ? 'Tarde' : record.status === 'present' ? 'Presente' : individual) : 'Pendiente'}</span><span>Módulo 2: ${stage >= 3 ? 'En curso' : 'No iniciado'}</span></div></div>`;
  document.querySelector('#student-sync-badge').textContent = stage === 2 || stage === 3 ? '● Actualización en vivo' : '● Sincronizado';
  const materialsNode = document.querySelector('#student-materials');
  materialsNode.innerHTML = stage >= 2 && studentViewData.materials.length
    ? studentViewData.materials.map((material) => material.file_url ? `<a href="${material.file_url}" target="_blank" rel="noopener">${material.title}</a>` : `<span>${material.title}</span>`).join('<br>')
    : stage >= 4 ? 'Materiales publicados' : 'Pendientes de publicación';
  document.querySelector('#student-updated').textContent = `Hoy, ${new Date().toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })}`;
  renderStudentHistory();
}

function renderStudentHistory() {
  const container = document.querySelector('#student-history');
  if (!container || !studentViewData) return;
  const statusLabels = { present: 'Presente', late: 'Tarde', absent: 'Ausente', excused: 'Justificada', pending: 'Pendiente' };
  container.innerHTML = studentViewData.history.length
    ? studentViewData.history.map((item) => `<div class="history-row"><div><strong>${item.topic || 'Tema todavía no informado'}</strong><small>${new Date(`${item.session_date}T00:00:00`).toLocaleDateString('es-AR')} · ${item.computed_modules || 0} módulos computados</small></div><span class="individual-status ${item.attendance_status === 'present' ? 'present' : item.attendance_status === 'late' ? 'late' : item.attendance_status === 'excused' ? 'present' : 'absent'}">${statusLabels[item.attendance_status] || item.attendance_status}</span></div>`).join('')
    : '<p class="muted">Todavía no hay sesiones registradas para este alumno.</p>';
}

function defaultModulesForCourse(course) {
  const weekday = new Date().getDay();
  if (weekday === 1 && Number(course.monday_modules)) return Number(course.monday_modules);
  if (weekday === 5 && Number(course.friday_modules)) return Number(course.friday_modules);
  return Number(course.friday_modules || course.monday_modules || 1);
}

function enhanceAttendanceControls() {
  const workspace = document.querySelector('.attendance-workspace');
  const setup = document.querySelector('#session-setup');
  const start = document.querySelector('.session-start-action');
  const topic = document.querySelector('#session-topic-editor');
  const materials = document.querySelector('#session-materials-editor');
  const rules = document.querySelector('#academic-rules-card');
  const tools = document.querySelector('#session-tools');
  const preview = document.querySelector('#student-preview');
  const actions = document.querySelector('.session-actions');
  const log = document.querySelector('.attendance-log');
  if (workspace && setup && start && topic && materials && rules && tools && preview && actions && log) {
    [start, actions, tools, preview, log, setup, topic, materials, rules].forEach((node) => workspace.appendChild(node));
  }
  const logToolbar = document.querySelector('.attendance-log-toolbar');
  if (logToolbar && !document.querySelector('#open-student-search')) {
    const searchButton = document.createElement('button');
    searchButton.id = 'open-student-search'; searchButton.className = 'secondary-button'; searchButton.type = 'button'; searchButton.textContent = 'Buscar';
    logToolbar.appendChild(searchButton);
    searchButton.addEventListener('click', () => {
      const search = document.createElement('input');
      search.id = 'student-search'; search.className = 'student-search'; search.placeholder = 'Buscar por nombre'; search.setAttribute('aria-label', 'Buscar por nombre');
      searchButton.replaceWith(search);
      search.addEventListener('input', () => renderAttendanceRows(newAttendanceSession ? sessionStudents : attendanceStudents));
      search.focus();
    });
  }
  const unitSelect = document.querySelector('#program-unit-select');
  if (unitSelect) {
    const buttons = document.createElement('div');
    buttons.id = 'program-unit-buttons';
    buttons.className = 'program-unit-buttons';
    unitSelect.replaceWith(buttons);
  }
  const shell = document.querySelector('.reader-input-shell');
  if (shell && !document.querySelector('#open-camera')) {
    const camera = document.createElement('button');
    camera.type = 'button'; camera.id = 'open-camera'; camera.className = 'camera-button'; camera.textContent = '◉ Cámara';
    shell.insertBefore(camera, shell.firstElementChild);
    // Quitamos solamente el icono decorativo original antes de envolver el
    // teclado y el mute. Si se hace después, se elimina accidentalmente el
    // propio icono del teclado porque también es un <span>.
    shell.querySelector('span')?.remove();
    const keyboardIcon = shell.querySelector('span');
    if (keyboardIcon) {
      keyboardIcon.className = 'reader-keyboard-icon';
      const soundButton = document.createElement('button');
      soundButton.type = 'button';
      soundButton.id = 'toggle-attendance-sound';
      soundButton.className = 'sound-toggle';
      soundButton.title = 'Silenciar sonidos';
      soundButton.setAttribute('aria-label', 'Silenciar sonidos');
      const updateSoundButton = () => {
        soundButton.textContent = attendanceSoundMuted ? '🔇' : '🔊';
        soundButton.title = attendanceSoundMuted ? 'Activar sonidos' : 'Silenciar sonidos';
        soundButton.setAttribute('aria-label', soundButton.title);
      };
      updateSoundButton();
      soundButton.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        attendanceSoundMuted = !attendanceSoundMuted;
        updateSoundButton();
      });
      const sideControls = document.createElement('div');
      sideControls.className = 'reader-side-controls';
      keyboardIcon.parentNode.insertBefore(sideControls, keyboardIcon);
      sideControls.append(soundButton, keyboardIcon);
    }
    const suggestions = document.createElement('div');
    suggestions.id = 'reader-suggestions'; suggestions.className = 'reader-suggestions hidden';
    shell.parentElement.insertBefore(suggestions, shell.nextElementSibling);
    const panel = document.createElement('div');
    panel.id = 'camera-panel'; panel.className = 'camera-panel hidden';
    panel.innerHTML = '<video id="camera-preview" autoplay muted playsinline aria-label="Cámara activa. Tocá para apagarla"></video><span class="camera-live-badge" aria-label="Cámara activa">◉</span>';
    shell.insertBefore(panel, camera);
    camera.addEventListener('click', () => {
      if (panel.classList.contains('hidden')) { prepareAttendanceAudio(); startCameraScanner(); }
      else stopCameraScanner();
    });
    panel.addEventListener('click', stopCameraScanner);
  }
  const unitButtons = document.querySelector('#program-unit-buttons');
  if (unitButtons && !unitButtons.dataset.bound) {
    unitButtons.dataset.bound = 'true';
    unitButtons.addEventListener('click', (event) => {
      const button = event.target.closest('.program-unit-button');
      if (!button) return;
      unitButtons.querySelectorAll('.program-unit-button').forEach((item) => item.classList.toggle('selected', item === button));
      renderProgramTopicOptions();
    });
  }
  const topicOptions = document.querySelector('#program-topic-options');
  if (topicOptions && !topicOptions.dataset.bound) {
    topicOptions.dataset.bound = 'true';
    topicOptions.addEventListener('click', (event) => {
      const button = event.target.closest('.program-topic-option');
      if (!button) return;
      button.classList.toggle('selected');
      button.querySelector('.program-topic-check').textContent = button.classList.contains('selected') ? '✓' : '';
    });
  }
  const topicInput = document.querySelector('#session-topic');
  if (topicInput && !topicInput.dataset.searchBound) {
    topicInput.dataset.searchBound = 'true';
    topicInput.addEventListener('input', () => {
      const value = topicInput.value.trim();
      const picker = document.querySelector('#program-topic-picker');
      if (!value) { picker?.classList.add('hidden'); return; }
      if ((courseProgram.topics || []).some((item) => item.title.toLowerCase().includes(value.toLowerCase()))) {
        if (picker?.classList.contains('hidden')) picker.classList.remove('hidden');
        renderProgramTopicOptions();
      } else if (picker) picker.classList.add('hidden');
    });
  }
}

let cameraStream = null;
let cameraScanFrame = null;
let nativeCameraScanFrame = null;
let cameraReaderControls = null;
let cameraLastRead = '';
let cameraLastReadAt = 0;
let cameraEntryQueue = Promise.resolve();
let attendanceSoundMuted = false;
let attendanceAudioContext = null;

function prepareAttendanceAudio() {
  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    attendanceAudioContext ||= new AudioContextClass();
    attendanceAudioContext.resume?.();
  } catch { /* Algunos dispositivos no exponen Web Audio. */ }
}

function playAttendanceTone(type = 'success') {
  try {
    if (attendanceSoundMuted) return;
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    const context = attendanceAudioContext || new AudioContextClass();
    attendanceAudioContext = context;
    context.resume?.();
    const isError = type === 'duplicate';
    const notes = isError
      ? [{ frequency: 360, start: 0, duration: 0.12 }, { frequency: 220, start: 0.12, duration: 0.2 }]
      : [{ frequency: 740, start: 0, duration: 0.1 }, { frequency: 988, start: 0.1, duration: 0.16 }];
    notes.forEach(({ frequency, start, duration }) => {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      const when = context.currentTime + start;
      oscillator.type = isError ? 'square' : 'triangle';
      oscillator.frequency.setValueAtTime(frequency, when);
      gain.gain.setValueAtTime(0.0001, when);
      gain.gain.exponentialRampToValueAtTime(isError ? 0.78 : 0.68, when + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, when + duration);
      oscillator.connect(gain).connect(context.destination);
      oscillator.start(when);
      oscillator.stop(when + duration);
    });
  } catch { /* El sonido es opcional y no debe interrumpir la toma. */ }
}

function handleCameraRead(rawValue) {
  const raw = String(rawValue || '').trim();
  if (!raw) return;
  const now = Date.now();
  const numericValue = raw.replace(/[^0-9]/g, '');
  const value = numericValue && numericValue.length <= 6 ? numericValue.padStart(3, '0') : raw;
  // El retardo se aplica solamente al mismo código. Los códigos distintos
  // deben poder entrar seguidos, incluso mientras la cámara sigue activa.
  if (value === cameraLastRead && now - cameraLastReadAt < 2000) return;
  cameraLastRead = value;
  cameraLastReadAt = now;
  const input = document.querySelector('#reader-input');
  if (!input) return;
  cameraEntryQueue = cameraEntryQueue
    .then(async () => {
      input.value = value;
      const status = document.querySelector('#camera-status');
      if (status) status.textContent = `Código ${value} leído. Podés presentar el siguiente.`;
      await processStudentEntry();
    })
    .catch(() => { /* La validación visible de la toma informa el error. */ });
}

function loadCameraReader() {
  if (window.ZXingBrowser) return Promise.resolve(window.ZXingBrowser);
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = '/node_modules/@zxing/browser/umd/zxing-browser.min.js';
    script.onload = () => window.ZXingBrowser ? resolve(window.ZXingBrowser) : reject(new Error('No se pudo cargar el lector de cámara.'));
    script.onerror = () => reject(new Error('No se pudo cargar el lector de cámara.'));
    document.head.appendChild(script);
  });
}

function startNativeQrFallback(video) {
  if (!('BarcodeDetector' in window)) return;
  try {
    const detector = new BarcodeDetector({ formats: ['qr_code', 'code_128', 'code_39', 'ean_13', 'ean_8', 'upc_a', 'upc_e'] });
    const scan = async () => {
      if (video.readyState >= 2) {
        try {
          const detected = await detector.detect(video);
          detected.forEach((item) => { if (item.rawValue) handleCameraRead(item.rawValue); });
        } catch { /* ZXing continúa como lector principal. */ }
      }
      nativeCameraScanFrame = window.requestAnimationFrame(scan);
    };
    scan();
  } catch { /* El navegador puede no admitir BarcodeDetector. */ }
}

async function startCameraScanner() {
  const panel = document.querySelector('#camera-panel');
  const video = document.querySelector('#camera-preview');
  if (!panel || !video) return;
  try {
    panel.classList.remove('hidden', 'idle');
    document.querySelector('#open-camera')?.classList.add('hidden');
    document.querySelector('#open-camera')?.classList.add('active');
    const status = panel.querySelector('#camera-status');
    // ZXing se usa como lector principal porque mantiene el mismo comportamiento
    // para QR y códigos de barras en Chrome, el navegador integrado y otros entornos.
    if (true) {
      if (status) status.textContent = 'Cámara activa. Preparando lector QR y de barras…';
      const zxing = await loadCameraReader();
      const hints = new Map();
      // No limitamos los formatos: algunos carnets pueden traer QR y otros barras.
      // TRY_HARDER mejora la lectura desde la pantalla de un celular o con poca luz.
      if (zxing.DecodeHintType?.TRY_HARDER !== undefined) hints.set(zxing.DecodeHintType.TRY_HARDER, true);
      if (!zxing.BrowserMultiFormatReader) throw new Error('El lector QR y de barras no está disponible.');
      const reader = new zxing.BrowserMultiFormatReader(hints);
      reader.timeBetweenDecodingAttempts = 120;
      cameraReaderControls = await reader.decodeFromConstraints({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
          focusMode: { ideal: 'continuous' }
        },
        audio: false
      }, video, (result) => {
        if (result?.getText()) handleCameraRead(result.getText());
      });
      startNativeQrFallback(video);
      if (status) status.textContent = 'Apuntá al QR o código de barras. La ficha del alumno seguirá visible debajo.';
      return;
    }
  } catch (error) { stopCameraScanner(); showToast(`No se pudo abrir la cámara: ${error.message}`); }
}

function stopCameraScanner() {
  if (cameraScanFrame) cancelAnimationFrame(cameraScanFrame);
  cameraScanFrame = null;
  if (nativeCameraScanFrame) cancelAnimationFrame(nativeCameraScanFrame);
  nativeCameraScanFrame = null;
  cameraReaderControls?.stop?.();
  cameraReaderControls = null;
  cameraLastRead = '';
  cameraLastReadAt = 0;
  cameraEntryQueue = Promise.resolve();
  cameraStream?.getTracks().forEach((track) => track.stop());
  cameraStream = null;
  const panel = document.querySelector('#camera-panel');
  const video = document.querySelector('#camera-preview');
  if (video) video.srcObject = null;
  panel?.classList.add('hidden');
  panel?.classList.remove('idle');
  document.querySelector('#open-camera')?.classList.remove('hidden', 'active');
}

async function loadAttendance() {
  const page = document.querySelector('#attendance');
  const emptyState = page.querySelector('.empty-state');
  if (!emptyState || emptyState.dataset.loaded === 'true') return;
  try {
    const [courses, records] = await Promise.all([apiFetch('/courses'), apiFetch('/attendance/today')]);
    emptyState.dataset.loaded = 'true';
    emptyState.className = 'attendance-workspace';
    emptyState.innerHTML = `<div class="attendance-toolbar mobile-attendance-heading"><div><p class="institution-label">FACDEF · UNT</p><h2>Tomar asistencia</h2><p class="muted">Vista operativa del docente</p></div><div class="course-picker"><strong>Seleccioná una cátedra</strong><div id="course-buttons" class="course-buttons">${courses.map((course) => `<button class="course-button" type="button" data-course-id="${course.id}">${course.subject}<small>${course.name} · ${course.year_level}</small></button>`).join('')}</div><select id="course-select" class="course-select-hidden" aria-hidden="true"><option value="">Seleccionar cátedra</option>${courses.map((course) => `<option value="${course.id}">${course.subject} · ${course.name}</option>`).join('')}</select></div></div><div class="course-context mobile-course-card" id="course-context">Elegí una cátedra para comenzar</div>`;
    emptyState.querySelector('#course-context').insertAdjacentHTML('afterend', '<div class="session-start-action"><button class="primary-button" id="start-session" type="button">Iniciar nueva toma</button></div><div class="session-setup hidden" id="session-setup"><div><strong>Configuración opcional</strong><small>Podés modificar la cantidad de módulos antes de comenzar.</small></div><label for="session-modules">Módulos a registrar<select id="session-modules"><option value="1" selected>1 módulo</option><option value="2">2 módulos</option></select></label></div><div class="session-tools hidden" id="session-tools"><div class="reader-field"><label for="reader-input">Escanear o ingresar código</label><div class="reader-input-shell"><span>⌗</span><input id="reader-input" placeholder="Escaneá el código o ingresá el número de D.N.I. / L.U." autocomplete="off" /><span>⌨</span></div><small>El lector envía Enter automáticamente. Para probar manualmente: 001 + Enter.</small></div></div><div id="student-preview"></div><div class="session-actions"><button class="secondary-button hidden" id="finish-session" type="button">Finalizar toma inicial</button><button class="secondary-button hidden" id="reopen-session" type="button">Reabrir toma inicial</button><button class="secondary-button hidden" id="normalize-session" type="button">Registrar todos como 1 módulo</button></div><div class="session-topic-editor hidden" id="session-topic-editor"><label for="session-topic">Tema de la clase</label><div class="topic-entry-row"><input id="session-topic" placeholder="Escribí un tema o buscá un contenido" /><button class="secondary-button" id="select-program-topic" type="button">Seleccionar del programa</button><button class="primary-button" id="save-session-topic" type="button">Guardar tema</button></div><div class="program-topic-picker hidden" id="program-topic-picker"><div id="program-unit-buttons" class="program-unit-buttons"></div><div id="program-topic-options" class="program-topic-options"></div><button class="secondary-button" id="use-program-topic" type="button">Agregar contenidos seleccionados</button></div><div id="session-topic-tags" class="topic-tags"></div><small>Podés agregar varios contenidos y quedan registrados como etiquetas.</small></div><div class="attendance-log"><div class="attendance-log-toolbar"><strong>Alumnos registrados</strong><button class="secondary-button" id="open-student-search" type="button">Buscar</button></div><div class="attendance-message" id="attendance-message">${courses.length ? "Elegí un curso para comenzar." : "Todavía no hay cursos cargados en la base de datos."}</div><div class="attendance-table-wrap" id="attendance-table-wrap"></div></div>');
    emptyState.querySelector('#session-setup').insertAdjacentHTML('afterend', '<div class="session-materials-editor hidden" id="session-materials-editor"><div class="materials-heading"><strong>Materiales de la clase</strong><small>Seleccioná archivos existentes o cargá uno nuevo. No se duplican.</small></div><div id="session-material-options" class="material-options"></div><div class="material-upload-row"><input id="new-material-title" placeholder="Título del archivo" /><input id="new-material-file" type="file" /><button class="secondary-button" id="upload-material" type="button">Cargar archivo</button></div></div><div class="academic-rules-card hidden" id="academic-rules-card"></div>');
    enhanceAttendanceControls();
    document.querySelector('#attendance-message').textContent = courses.length ? 'Elegí un curso para comenzar.' : 'Todavía no hay cursos cargados en la base de datos.';
    const select = document.querySelector('#course-select');
    select.addEventListener('change', () => {
      const course = courses.find((item) => item.id === Number(select.value));
      newAttendanceSession = false;
      attendanceSessionId = null;
      sessionClosed = false;
      sessionStudents = [];
      pendingStudent = null;
      pendingExistingStudent = false;
      sessionDrafts = new Map();
      sessionMaterialIds = new Set();
      courseMaterials = [];
      sessionTopics = [];
      document.querySelector('#session-tools').classList.add('hidden');
      document.querySelector('#session-setup').classList.toggle('hidden', !course);
      document.querySelector('#session-topic-editor').classList.toggle('hidden', !course);
      document.querySelector('#session-materials-editor').classList.toggle('hidden', !course);
      document.querySelector('#academic-rules-card').classList.toggle('hidden', !course);
      if (course) document.querySelector('#session-modules').value = String(Math.min(2, defaultModulesForCourse(course)));
      document.querySelector('#start-session').textContent = 'Iniciar nueva toma';
      document.querySelector('#start-session').disabled = false;
      document.querySelector('#course-context').textContent = course ? formatCourseContext(course) : 'Elegí una cátedra para comenzar';
      renderStudents(select.value, records);
      document.querySelectorAll('.course-button').forEach((button) => button.classList.toggle('selected', Number(button.dataset.courseId) === course?.id));
      if (course) { loadCourseMaterials(course.id); loadCourseProgram(course.id); renderAcademicRules(course); }
    });
    document.querySelectorAll('.course-button').forEach((button) => button.addEventListener('click', () => { select.value = button.dataset.courseId; select.dispatchEvent(new Event('change')); }));
    document.querySelector('#start-session').addEventListener('click', () => startNewSession());
    document.querySelector('#finish-session').addEventListener('click', () => finishSession());
    document.querySelector('#normalize-session').addEventListener('click', () => normalizeSessionModules());
    document.querySelector('#save-session-topic').addEventListener('click', () => saveSessionTopic());
    document.querySelector('#select-program-topic').addEventListener('click', () => document.querySelector('#program-topic-picker').classList.toggle('hidden'));
    document.querySelector('#program-unit-buttons')?.addEventListener('click', () => renderProgramTopicOptions());
    document.querySelector('#use-program-topic').addEventListener('click', () => addSelectedProgramTopics());
    document.querySelector('#reopen-session')?.addEventListener('click', () => reopenSession());
    document.querySelector('#upload-material').addEventListener('click', () => uploadMaterial());
    document.querySelector('#reader-input').addEventListener('input', (event) => renderReaderSuggestions(event.target.value));
    document.querySelector('#reader-input').addEventListener('keydown', (event) => { if (event.key === 'Enter') { event.preventDefault(); prepareAttendanceAudio(); document.querySelector('#reader-suggestions')?.classList.add('hidden'); processStudentEntry(); } });
  } catch (error) {
    emptyState.innerHTML = `<div class="empty-icon">!</div><h2>No se pudo cargar la asistencia</h2><p>${error.message}. Iniciá sesión y asegurate de que el backend esté activo.</p>`;
  }
}

async function renderStudents(courseId, records) {
  const message = document.querySelector('#attendance-message');
  const table = document.querySelector('#attendance-table-wrap');
  if (!courseId) { message.textContent = 'Elegí un curso para comenzar.'; table.innerHTML = ''; return; }
  try {
    const students = await apiFetch(`/courses/${courseId}/students`);
    attendanceStudents = students;
    attendanceRecords = records;
    activeCourseId = Number(courseId);
    if (!students.length) { message.textContent = 'Este curso todavía no tiene alumnos cargados.'; table.innerHTML = ''; return; }
    message.textContent = `${students.length} alumnos en el curso.`;
    renderAttendanceRows(newAttendanceSession ? [] : students);
  } catch (error) { message.textContent = error.message; }
}

async function loadCourseMaterials(courseId) {
  try {
    courseMaterials = await apiFetch(`/courses/${courseId}/materials`);
    renderMaterialOptions();
  } catch (error) {
    showToast(error.message);
  }
}

function renderMaterialOptions() {
  const container = document.querySelector('#session-material-options');
  if (!container) return;
  container.innerHTML = courseMaterials.length
    ? courseMaterials.map((material) => `<label><input type="checkbox" value="${material.id}" ${sessionMaterialIds.has(material.id) ? 'checked' : ''} /> <span>${material.title}</span>${material.file_url ? '<small>Archivo disponible</small>' : ''}</label>`).join('')
    : '<span class="materials-empty">Todavía no hay materiales cargados para esta cátedra.</span>';
  container.querySelectorAll('input[type="checkbox"]').forEach((checkbox) => checkbox.addEventListener('change', async () => {
    const materialId = Number(checkbox.value);
    if (checkbox.checked) sessionMaterialIds.add(materialId); else sessionMaterialIds.delete(materialId);
    if (attendanceSessionId && checkbox.checked) await attachMaterial(materialId);
  }));
}

async function attachMaterial(materialId) {
  if (!attendanceSessionId) return true;
  try {
    await apiFetch(`/attendance-sessions/${attendanceSessionId}/materials`, { method: 'POST', body: JSON.stringify({ materialId }) });
    return true;
  } catch (error) {
    showToast(error.message);
    return false;
  }
}

async function uploadMaterial() {
  const titleInput = document.querySelector('#new-material-title');
  const fileInput = document.querySelector('#new-material-file');
  const file = fileInput.files[0];
  const title = titleInput.value.trim() || file?.name;
  if (!title || !file || !activeCourseId) {
    showToast('Elegí un archivo y escribí su título.');
    return;
  }
  const reader = new FileReader();
  reader.onload = async () => {
    try {
      const material = await apiFetch('/materials', { method: 'POST', body: JSON.stringify({ courseId: activeCourseId, title, fileName: file.name, mimeType: file.type, fileData: reader.result }) });
      courseMaterials.unshift(material);
      sessionMaterialIds.add(material.id);
      renderMaterialOptions();
      await attachMaterial(material.id);
      titleInput.value = '';
      fileInput.value = '';
      showToast('Material cargado y asociado a la clase.');
    } catch (error) {
      showToast(error.message);
    }
  };
  reader.readAsDataURL(file);
}

function renderAttendanceRows(students) {
  const message = document.querySelector('#attendance-message');
  const table = document.querySelector('#attendance-table-wrap');
  if (!students.length) {
    message.textContent = newAttendanceSession ? 'Escaneá un alumno o agregalo manualmente para comenzar.' : 'No hay alumnos para mostrar.';
    table.innerHTML = '';
    return;
  }
  message.textContent = `${students.length} alumno${students.length === 1 ? '' : 's'} en esta toma.`;
  const getCurrent = (student) => sessionDrafts.get(student.id) || attendanceRecords.find((record) => record.course_id === activeCourseId && record.student_id === student.id);
  const getState = (student) => { const current = getCurrent(student); return current?.earlyExit ? 'early-exit' : current?.status || 'pending'; };
  const searchTerm = document.querySelector('#student-search')?.value.trim().toLowerCase() || '';
  const filteredStudents = students.filter((student) => !searchTerm || `${student.full_name} ${student.email} ${student.student_code || ''}`.toLowerCase().includes(searchTerm));
  const orderedStudents = [...filteredStudents].sort((left, right) => {
    const leftCode = Number(left.email?.match(/alumno(\d+)@/i)?.[1] || left.id);
    const rightCode = Number(right.email?.match(/alumno(\d+)@/i)?.[1] || right.id);
    if (attendanceTableSort.kind === 'name') { const result = left.full_name.localeCompare(right.full_name, 'es'); return attendanceTableSort.direction === 'asc' ? result : -result; }
    if (attendanceTableSort.kind === 'status') { const result = getState(left).localeCompare(getState(right), 'es'); return attendanceTableSort.direction === 'asc' ? result : -result; }
    if (attendanceTableSort.kind === 'record') return leftCode - rightCode;
    const leftIndex = sessionStudents.findIndex((student) => student.id === left.id);
    const rightIndex = sessionStudents.findIndex((student) => student.id === right.id);
    return attendanceTableSort.direction === 'asc' ? leftIndex - rightIndex : rightIndex - leftIndex;
  });
  table.innerHTML = `<table class="attendance-table"><thead><tr><th>Alumno</th><th>Estado</th><th>Módulos</th><th>Observación</th><th></th></tr></thead><tbody>${orderedStudents.map((student) => { const current = getCurrent(student); const statusLabels = { present: 'Presente', absent: 'Ausente', late: 'Tarde', excused: 'Justificada' }; const status = current?.earlyExit ? 'Retiro anticipado' : statusLabels[current?.status] || 'Pendiente'; const statusClass = current?.earlyExit ? 'early-exit' : current?.status || 'pending'; return `<tr data-student="${student.id}"><td><div class="student-cell"><span class="student-avatar">${initials(student.full_name)}</span><span><strong>${student.full_name}</strong><small>${student.email || ''}</small></span></div></td><td><span class="row-status ${statusClass}">${status}</span></td><td>${current?.computedModules ?? '—'}</td><td>${current?.notes || '—'}</td><td><button class="edit-attendance" type="button">Editar</button></td></tr>`; }).join('')}</tbody></table>`;
  table.querySelectorAll('.edit-attendance').forEach((button) => button.addEventListener('click', () => editRegisteredStudent(Number(button.closest('tr').dataset.student))));
  const headers = table.querySelectorAll('thead th');
  if (headers[0]) { headers[0].innerHTML = '<button type="button" class="table-sort-button" data-sort="name-asc">Alumno ↕</button>'; headers[0].querySelector('button').addEventListener('click', () => toggleTableSort('name')); }
  if (headers[1]) { headers[1].innerHTML = '<button type="button" class="table-sort-button" data-sort="status">Estado ↕</button>'; headers[1].querySelector('button').addEventListener('click', () => toggleTableSort('status')); }
}

function toggleTableSort(kind) {
  if (attendanceTableSort.kind === kind) attendanceTableSort.direction = attendanceTableSort.direction === 'asc' ? 'desc' : 'asc';
  else attendanceTableSort = { kind, direction: 'asc' };
  renderAttendanceRows(newAttendanceSession ? sessionStudents : attendanceStudents);
}

function editRegisteredStudent(studentId) {
  const student = attendanceStudents.find((item) => item.id === studentId);
  if (!student) return;
  const current = sessionDrafts.get(studentId) || attendanceRecords.find((record) => record.course_id === activeCourseId && record.student_id === studentId) || { status: 'present', computedModules: sessionModuleCount, notes: null };
  pendingStudent = student;
  pendingExistingStudent = true;
  renderStudentPreview(student, current.status || 'present', Number(current.computedModules || sessionModuleCount));
  document.querySelector('#edit-preview').click();
  scrollToAttendanceArea();
}

async function startNewSession() {
  if (!activeCourseId) { showToast('Seleccioná una cátedra primero.'); return; }
  if (newAttendanceSession || sessionClosed) { showToast('La toma actual ya está abierta o finalizada. Usá “Reabrir toma inicial” para aceptar presentes puntuales nuevamente.'); return; }
  const draftTopics = [...sessionTopics];
  newAttendanceSession = true;
  sessionClosed = false;
  attendanceSessionId = null;
  sessionStudents = [];
  pendingStudent = null;
  pendingExistingStudent = false;
  sessionDrafts = new Map();
  sessionModuleCount = Number(document.querySelector('#session-modules').value) || 1;
  document.querySelector('#session-tools').classList.remove('hidden');
  document.querySelector('#session-setup').classList.add('hidden');
  document.querySelector('#start-session').textContent = 'Toma en curso';
  document.querySelector('#start-session').disabled = true;
  document.querySelector('#finish-session').classList.remove('hidden');
  document.querySelector('#normalize-session').classList.add('hidden');
  document.querySelector('#reopen-session').classList.add('hidden');
  document.querySelector('#session-topic-editor').classList.remove('hidden');
  attendanceRecords = [];
  renderAttendanceRows([]);
  document.querySelector('#student-preview').innerHTML = '';
  try {
    const typedTopic = document.querySelector('#session-topic')?.value.trim() || null;
    if (typedTopic && !draftTopics.some((item) => (item.title || item) === typedTopic)) draftTopics.push({ title: typedTopic, programTopicId: null });
    const created = await apiFetch('/attendance-sessions', {
      method: 'POST',
      body: JSON.stringify({ courseId: activeCourseId, modules: sessionModuleCount, topic: draftTopics[0]?.title || null, attendanceRegime: 'normal' })
    });
    attendanceSessionId = created.sessionId;
    sessionTopics = [];
    for (const topic of draftTopics) {
      await apiFetch(`/attendance-sessions/${attendanceSessionId}/topics`, { method: 'POST', body: JSON.stringify({ title: topic.title || topic, programTopicId: topic.programTopicId || null }) });
      sessionTopics.push(topic);
    }
    renderSessionTopics();
    await apiFetch(`/attendance-sessions/${attendanceSessionId}/status`, {
      method: 'POST',
      body: JSON.stringify({ status: 'attendance_open' })
    });
    for (const materialId of sessionMaterialIds) await attachMaterial(materialId);
  } catch (error) {
    if (error.status !== 503) showToast(error.message);
  }
  document.querySelector('#reader-input').focus();
  scrollToAttendanceArea();
}

async function recordSessionEvent(studentId, eventType, options = {}) {
  if (!attendanceSessionId) return true;
  try {
    await apiFetch(`/attendance-sessions/${attendanceSessionId}/events`, {
      method: 'POST',
      body: JSON.stringify({
        studentId,
        eventType,
        source: options.source || 'manual',
        physicalStatus: options.physicalStatus || null,
        computedModules: options.computedModules ?? null,
        reason: options.reason || null,
        notes: options.notes || null
      })
    });
    return true;
  } catch (error) {
    showToast(error.message);
    return false;
  }
}

function findStudent(query) {
  const normalized = query.trim().toLowerCase();
  const numericCode = /^\d+$/.test(normalized) ? normalized.padStart(3, '0') : null;
  return attendanceStudents.find((item) => {
    const code = String(item.student_code || item.email.match(/alumno(\d+)@/i)?.[1] || '').padStart(3, '0');
    return (numericCode && code === numericCode) || item.full_name.toLowerCase() === normalized || item.email.toLowerCase() === normalized;
  });
}

function renderReaderSuggestions(query) {
  const box = document.querySelector('#reader-suggestions');
  if (!box) return;
  const normalized = query.trim().toLowerCase();
  if (!normalized || /^\d+$/.test(normalized)) { box.classList.add('hidden'); box.innerHTML = ''; return; }
  const matches = attendanceStudents.filter((student) => student.full_name.toLowerCase().includes(normalized) || student.email.toLowerCase().includes(normalized));
  box.innerHTML = matches.slice(0, 8).map((student) => `<button type="button" data-student-id="${student.id}"><strong>${student.full_name}</strong><small>Legajo ${student.student_code || student.email.match(/alumno(\d+)@/i)?.[1] || ''}</small></button>`).join('');
  box.classList.toggle('hidden', !matches.length);
  box.querySelectorAll('button').forEach((button) => button.addEventListener('click', () => {
    const student = attendanceStudents.find((item) => item.id === Number(button.dataset.studentId));
    if (!student) return;
    document.querySelector('#reader-input').value = student.student_code || student.email.match(/alumno(\d+)@/i)?.[1] || '';
    box.classList.add('hidden');
    processStudentEntry();
  }));
}

function scrollToAttendanceArea() {
  const target = document.querySelector('#session-tools');
  if (!target) return;
  requestAnimationFrame(() => target.scrollIntoView({ behavior: 'smooth', block: 'start' }));
}

async function processStudentEntry() {
  const input = document.querySelector('#reader-input');
  dismissToast();
  if (document.querySelector('#duplicate-alert')) { showToast('Elegí una opción para resolver la doble lectura.'); return; }
  const selected = findStudent(input.value);
  if (!selected) { showToast('No encontré ese alumno. Probá con 001 o el nombre completo.'); input.select(); return; }
  if (pendingStudent && pendingStudent.id !== selected.id && !(await savePendingStudent())) return;
  if (sessionStudents.some((student) => student.id === selected.id)) {
    playAttendanceTone('duplicate');
    void recordSessionEvent(selected.id, 'duplicate_scan');
    showDuplicateOptions(selected);
    input.value = '';
    return;
  }
  pendingStudent = selected;
  pendingExistingStudent = false;
  sessionStudents.push(selected);
  sessionDrafts.set(selected.id, { status: sessionClosed ? 'late' : 'present', computedModules: sessionModuleCount, notes: null });
  renderAttendanceRows(sessionStudents);
  renderStudentPreview(selected, sessionClosed ? 'late' : 'present', sessionModuleCount);
  playAttendanceTone('success');
  input.value = '';
  input.focus();
  scrollToAttendanceArea();
}

function renderStudentPreview(student, defaultStatus = 'present', modules = sessionModuleCount) {
  const preview = document.querySelector('#student-preview');
  preview.classList.remove('duplicate-warning');
  const statusLabels = { present: 'Presente', late: 'Tardanza', absent: 'Ausente', excused: 'Justificada' };
  const statusTitles = { present: 'PRESENTE', late: 'TARDANZA', absent: 'AUSENTE', excused: 'JUSTIFICADA' };
  const statusIcons = { present: '✓', late: '◷', absent: '×', excused: '✓' };
  const todayValue = defaultStatus === 'late' ? `${formatModuleValue(Number(modules) * 0.5)} / ${formatModuleValue(modules)}` : `${formatModuleValue(modules)} / ${formatModuleValue(modules)}`;
  const statusNote = defaultStatus === 'late' ? 'Llegó después de finalizar la toma inicial' : '';
  const code = student.email?.match(/alumno(\d+)@/i)?.[1] || String(student.id).padStart(3, '0');
  const photo = studentPhotoUrl(student);
  const photoMarkup = photo ? `<img src="${photo}" alt="Foto de ${student.full_name}" />` : initials(student.full_name);
  preview.innerHTML = `<article class="student-preview state-${defaultStatus}" data-base-state="${defaultStatus}" data-modules="${modules}"><div class="preview-banner"><span class="preview-banner-icon">${statusIcons[defaultStatus]}</span><strong>${statusTitles[defaultStatus]}</strong></div><div class="preview-card-body"><div class="preview-identity"><div class="preview-photo">${photoMarkup}</div><div class="preview-info"><h3>${student.full_name}</h3><p>Legajo: ${code}</p></div></div><div class="preview-metrics"><div><span>▥</span><small>Asistencia acumulada</small><strong>${student.attendance_percent}%</strong></div><div><span>✓</span><small>Asistencia de hoy</small><strong>${todayValue}</strong></div></div><div class="preview-time"><span>◷</span><small>Hora</small><strong>${new Date().toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })}</strong></div>${statusNote ? `<div class="preview-note state-note">ⓘ ${statusNote}</div>` : ''}<div class="preview-actions"><button class="secondary-button" id="edit-preview" type="button">✎ Editar</button><button class="cancel-button" id="cancel-preview" type="button">▣ Borrar registro</button></div><div class="preview-editor hidden" id="preview-editor"><select id="preview-status"><option value="present" ${defaultStatus === 'present' ? 'selected' : ''}>Presente</option><option value="absent" ${defaultStatus === 'absent' ? 'selected' : ''}>Ausente</option><option value="late" ${defaultStatus === 'late' ? 'selected' : ''}>Llegó tarde</option><option value="excused" ${defaultStatus === 'excused' ? 'selected' : ''}>Justificada</option></select><label>Módulos<select id="preview-modules"><option value="0" ${Number(modules) === 0 ? 'selected' : ''}>0 módulos</option><option value="0.5" ${Number(modules) === 0.5 ? 'selected' : ''}>Medio módulo</option><option value="1" ${Number(modules) === 1 ? 'selected' : ''}>1 módulo</option><option value="2" ${Number(modules) === 2 ? 'selected' : ''}>2 módulos</option></select></label><input id="preview-notes" placeholder="Observación opcional" /><button class="primary-button" id="save-preview" type="button">Guardar cambios</button></div></div></article>`;
  document.querySelector('.preview-actions').insertAdjacentHTML('afterbegin', '<button class="primary-button" id="save-preview-primary" type="button">Guardar registro</button>');
  document.querySelector('#save-preview-primary').addEventListener('click', async () => {
    if (await savePendingStudent()) {
      renderAttendanceRows(newAttendanceSession ? sessionStudents : attendanceStudents);
      document.querySelector('#student-preview').innerHTML = '';
      document.querySelector('#reader-input').focus();
    }
  });
  document.querySelector('#edit-preview').addEventListener('click', () => {
    const editor = document.querySelector('#preview-editor');
    const button = document.querySelector('#edit-preview');
    editor.classList.toggle('hidden');
    button.textContent = editor.classList.contains('hidden') ? 'Editar estado' : 'Cerrar edición';
    if (!editor.classList.contains('hidden')) {
      pendingStudent = student;
      pendingExistingStudent = true;
    }
  });
  document.querySelector('#preview-status').addEventListener('change', (event) => {
    const article = document.querySelector('.student-preview');
    article.classList.remove('state-present', 'state-late', 'state-absent', 'state-excused');
    article.classList.add(`state-${event.target.value}`);
    const statusBadge = document.querySelector('.preview-status');
    if (statusBadge) statusBadge.textContent = event.target.options[event.target.selectedIndex].text;
  });
  document.querySelector('#preview-modules').addEventListener('change', (event) => {
    const article = document.querySelector('.student-preview');
    article.dataset.modules = event.target.value;
    const currentStatus = document.querySelector('#preview-status').value;
    const value = Number(event.target.value); document.querySelector('.preview-metrics strong:last-child').textContent = currentStatus === 'late' ? `${formatModuleValue(value * 0.5)} / ${formatModuleValue(value)}` : `${formatModuleValue(value)} / ${formatModuleValue(value)}`;
  });
  document.querySelector('#save-preview').addEventListener('click', async () => {
    if (await savePendingStudent()) {
      renderAttendanceRows(newAttendanceSession ? sessionStudents : attendanceStudents);
      document.querySelector('#student-preview').innerHTML = '';
      document.querySelector('#reader-input').focus();
    }
  });
  document.querySelector('#cancel-preview').addEventListener('click', () => deleteStudentFromSession(student));
}

function showDuplicateOptions(student) {
  const preview = document.querySelector('#student-preview');
  const current = sessionDrafts.get(student.id) || attendanceRecords.find((record) => record.course_id === activeCourseId && record.student_id === student.id) || { status: 'present', computedModules: sessionModuleCount };
  pendingStudent = student;
  pendingExistingStudent = true;
  renderStudentPreview(student, current.status || 'present', Number(current.computedModules || sessionModuleCount));
  preview.classList.add('duplicate-warning');
  const article = preview.querySelector('.student-preview');
  const baseState = article.dataset.baseState || 'present';
  article.classList.add('duplicate-warning');
  article.querySelector('.preview-banner').innerHTML = '<span class="preview-banner-icon">×</span><strong>REGISTRO DUPLICADO</strong>';
  article.querySelector('.preview-actions').insertAdjacentHTML('beforebegin', `<div class="duplicate-alert" id="duplicate-alert"><strong>Doble lectura detectada</strong><span>${student.full_name} ya fue cargado en esta toma.</span><div><button class="secondary-button" id="ignore-duplicate" type="button">Omitir</button><button class="cancel-button" id="early-exit" type="button">Registrar salida anticipada</button></div></div>`);
  scrollToAttendanceArea();
  document.querySelector('#ignore-duplicate').addEventListener('click', () => { showToast(`Lectura omitida: ${student.full_name}. No se modificó su asistencia.`, null, 'warning'); renderStudentPreview(student, baseState); document.querySelector('#reader-input').focus(); });
  document.querySelector('#early-exit').addEventListener('click', () => showEarlyExitEditor(student));
}

function showEarlyExitEditor(student) {
  if (document.querySelector('#early-exit-editor')) return;
  document.querySelector('.student-preview .preview-card-body').insertAdjacentHTML('beforeend', `<div class="early-exit-editor" id="early-exit-editor"><div><span class="eyebrow">Cierre de asistencia</span><strong>Registrar salida anticipada de ${student.full_name}</strong></div><label>Módulos computados<select id="completed-modules"><option value="0">0 módulos</option><option value="1" selected>1 módulo</option><option value="2">2 módulos</option><option value="3">3 módulos</option></select></label><label>Motivo<select id="early-exit-reason"><option>Retiro anticipado</option><option>Actividad institucional</option><option>Situación personal</option><option>Otro</option></select></label><label class="exit-note">Observación<input id="early-exit-note" placeholder="Opcional" /></label><div class="exit-followup"><span>Seguimiento</span><label><input type="checkbox" id="exit-justified" /> Justificado</label><label><input type="checkbox" id="exit-pending" checked /> Pendiente de revisión</label><label><input type="checkbox" id="exit-next-class" /> Hablar en la próxima clase</label></div><small>La hora de salida se registrará automáticamente: ${new Date().toLocaleTimeString('es-AR')}</small><div class="early-exit-actions"><button class="secondary-button" id="cancel-early-exit" type="button">Cancelar</button><button class="cancel-button" id="confirm-early-exit" type="button">Confirmar salida</button></div></div>`);
  document.querySelector('#cancel-early-exit').addEventListener('click', () => document.querySelector('#early-exit-editor')?.remove());
  document.querySelector('#confirm-early-exit').addEventListener('click', () => recordEarlyExit(student));
}

async function recordEarlyExit(student) {
  const previousRecord = attendanceRecords.find((record) => record.course_id === activeCourseId && record.student_id === student.id) || null;
  const previousDraft = sessionDrafts.get(student.id) ? { ...sessionDrafts.get(student.id) } : null;
  const modules = document.querySelector('#completed-modules').value;
  const reason = document.querySelector('#early-exit-reason').value;
  const note = document.querySelector('#early-exit-note').value.trim();
  const followup = [
    document.querySelector('#exit-justified')?.checked ? 'Justificado' : null,
    document.querySelector('#exit-pending')?.checked ? 'Pendiente de revisión' : null,
    document.querySelector('#exit-next-class')?.checked ? 'Hablar en la próxima clase' : null
  ].filter(Boolean).join(' · ');
  const notes = `Salida anticipada · ${modules} módulo${modules === '1' ? '' : 's'} computado${modules === '1' ? '' : 's'} · ${reason}${followup ? ` · ${followup}` : ''}${note ? ` · ${note}` : ''}`;
  if (pendingStudent?.id === student.id) {
    if (!(await savePendingStudent('present', notes, true))) return;
  } else {
    try {
      await apiFetch('/attendance', { method: 'POST', body: JSON.stringify({ courseId: activeCourseId, studentId: student.id, status: 'present', notes }) });
    } catch (error) { showToast(error.message); return; }
  }
  if (!(await recordSessionEvent(student.id, 'early_exit', { physicalStatus: 'present', computedModules: Number(modules), reason, notes }))) return;
  document.querySelector('#duplicate-alert')?.remove();
  document.querySelector('#early-exit-editor')?.remove();
  document.querySelector('#student-preview').classList.remove('duplicate-warning');
  sessionDrafts.set(student.id, { ...(sessionDrafts.get(student.id) || {}), status: 'present', notes, computedModules: Number(modules), earlyExit: true });
  renderAttendanceRows(newAttendanceSession ? sessionStudents : attendanceStudents);
  document.querySelector('.student-preview .preview-card-body')?.insertAdjacentHTML('beforeend', `<div class="attendance-message">Salida anticipada registrada: ${modules} módulo${modules === '1' ? '' : 's'} computado${modules === '1' ? '' : 's'}. El lector sigue activo.</div>`);
  showToast(`Cambios guardados: ${student.full_name} quedó como retiro anticipado (${formatModuleValue(modules)} módulo${Number(modules) === 1 ? '' : 's'}).`, () => restoreAttendanceChange(student, previousRecord, previousDraft), 'warning');
  document.querySelector('#reader-input').focus();
}

async function savePendingStudent(forceStatus = null, forceNotes = null, suppressToast = false) {
  if (!pendingStudent) return true;
  const status = forceStatus || document.querySelector('#preview-status')?.value || 'present';
  const notes = forceNotes || document.querySelector('#preview-notes')?.value || null;
  const computedModules = Number(document.querySelector('#preview-modules')?.value || sessionModuleCount);
  const studentToSave = pendingStudent;
  const wasEditing = pendingExistingStudent;
  const previousRecord = attendanceRecords.find((record) => record.course_id === activeCourseId && record.student_id === studentToSave.id) || null;
  const previousDraft = sessionDrafts.get(studentToSave.id) ? { ...sessionDrafts.get(studentToSave.id) } : null;
  try {
    await apiFetch('/attendance', { method: 'POST', body: JSON.stringify({ courseId: activeCourseId, studentId: studentToSave.id, status, notes }) });
    if (!(await recordSessionEvent(studentToSave.id, pendingExistingStudent || forceStatus ? 'manual_adjustment' : 'entry', { physicalStatus: status, computedModules, notes }))) return false;
    attendanceRecords = attendanceRecords.filter((record) => !(record.course_id === activeCourseId && record.student_id === studentToSave.id));
    attendanceRecords.push({ course_id: activeCourseId, student_id: studentToSave.id, status, notes });
    sessionDrafts.set(studentToSave.id, { status, notes, computedModules, earlyExit: Boolean(forceNotes?.startsWith('Salida anticipada')) });
    pendingStudent = null;
    pendingExistingStudent = false;
    const statusLabels = { present: 'presente', late: 'tardanza', absent: 'ausente', excused: 'justificada' };
    const action = wasEditing || forceStatus ? 'Cambios guardados' : 'Registro guardado';
    renderAttendanceRows(newAttendanceSession ? sessionStudents : attendanceStudents);
    if (!suppressToast && (wasEditing || forceStatus)) {
      showToast(`${action}: ${studentToSave.full_name} quedó como ${statusLabels[status] || status}, ${formatModuleValue(computedModules)} módulo${computedModules === 1 ? '' : 's'}.`, () => restoreAttendanceChange(studentToSave, previousRecord, previousDraft), 'warning');
    }
    return true;
  } catch (error) { showToast(error.message); return false; }
}

async function restoreAttendanceChange(student, previousRecord, previousDraft) {
  try {
    if (previousRecord) {
      await apiFetch('/attendance', { method: 'POST', body: JSON.stringify({ courseId: activeCourseId, studentId: student.id, status: previousRecord.status, notes: previousRecord.notes || null }) });
      attendanceRecords = attendanceRecords.filter((record) => !(record.course_id === activeCourseId && record.student_id === student.id));
      attendanceRecords.push(previousRecord);
      if (attendanceSessionId && previousDraft) await recordSessionEvent(student.id, 'manual_adjustment', { physicalStatus: previousDraft.status || previousRecord.status, computedModules: previousDraft.computedModules || sessionModuleCount, notes: previousDraft.notes || previousRecord.notes || null });
      if (previousDraft) sessionDrafts.set(student.id, previousDraft);
    } else {
      if (attendanceSessionId) await apiFetch(`/attendance-sessions/${attendanceSessionId}/students/${student.id}`, { method: 'DELETE' });
      attendanceRecords = attendanceRecords.filter((record) => !(record.course_id === activeCourseId && record.student_id === student.id));
      sessionDrafts.delete(student.id);
      sessionStudents = sessionStudents.filter((item) => item.id !== student.id);
    }
    renderAttendanceRows(newAttendanceSession ? sessionStudents : attendanceStudents);
    pendingStudent = student;
    pendingExistingStudent = Boolean(previousRecord);
    renderStudentPreview(student, previousDraft?.status || previousRecord?.status || 'present', previousDraft?.computedModules || sessionModuleCount);
    if (previousDraft?.notes && document.querySelector('#preview-notes')) document.querySelector('#preview-notes').value = previousDraft.notes;
    scrollToAttendanceArea();
    showToast(`Acción deshecha: ${student.full_name} volvió a su estado anterior y la tarjeta quedó lista para editar.`);
  } catch (error) { showToast(`No se pudo deshacer: ${error.message}`); }
}

async function deleteStudentFromSession(student) {
  const previousRecord = attendanceRecords.find((record) => record.course_id === activeCourseId && record.student_id === student.id) || null;
  const previousDraft = sessionDrafts.get(student.id) ? { ...sessionDrafts.get(student.id) } : null;
  const wasInSession = sessionStudents.some((item) => item.id === student.id);
  try {
    if (attendanceSessionId) await apiFetch(`/attendance-sessions/${attendanceSessionId}/students/${student.id}`, { method: 'DELETE' });
    attendanceRecords = attendanceRecords.filter((record) => !(record.course_id === activeCourseId && record.student_id === student.id));
    sessionStudents = sessionStudents.filter((item) => item.id !== student.id);
    sessionDrafts.delete(student.id);
    if (pendingStudent?.id === student.id) { pendingStudent = null; pendingExistingStudent = false; }
    renderAttendanceRows(newAttendanceSession ? sessionStudents : attendanceStudents);
    document.querySelector('#student-preview').innerHTML = '';
    document.querySelector('#reader-input').focus();
  showToast(`Registro eliminado: ${student.full_name}. Podés volver a escanearlo.`, async () => {
      try {
        if (previousRecord) await apiFetch('/attendance', { method: 'POST', body: JSON.stringify({ courseId: activeCourseId, studentId: student.id, status: previousRecord.status, notes: previousRecord.notes || null }) });
        if (attendanceSessionId && previousDraft) await recordSessionEvent(student.id, 'manual_adjustment', { physicalStatus: previousDraft.status || previousRecord?.status || 'present', computedModules: previousDraft.computedModules || sessionModuleCount, notes: previousDraft.notes || previousRecord?.notes || null });
        if (previousRecord) attendanceRecords.push(previousRecord);
        if (previousDraft) sessionDrafts.set(student.id, previousDraft);
        if (wasInSession && !sessionStudents.some((item) => item.id === student.id)) sessionStudents.push(student);
        renderAttendanceRows(newAttendanceSession ? sessionStudents : attendanceStudents);
        pendingStudent = student;
        pendingExistingStudent = Boolean(previousRecord);
        renderStudentPreview(student, previousDraft?.status || previousRecord?.status || 'present', previousDraft?.computedModules || sessionModuleCount);
        if (previousDraft?.notes && document.querySelector('#preview-notes')) document.querySelector('#preview-notes').value = previousDraft.notes;
        scrollToAttendanceArea();
        showToast(`Acción deshecha: se restauró el registro de ${student.full_name} y la tarjeta quedó lista para editar.`);
      } catch (error) { showToast(`No se pudo deshacer: ${error.message}`); }
  }, 'warning');
  } catch (error) { showToast(error.message); }
}

function cancelPendingStudent() {
  if (!pendingStudent) return;
  sessionStudents = sessionStudents.filter((student) => student.id !== pendingStudent.id);
  pendingStudent = null;
  renderAttendanceRows(sessionStudents);
  document.querySelector('#student-preview').innerHTML = '<div class="attendance-message">Alumno cancelado. El lector sigue activo.</div>';
  document.querySelector('#reader-input').focus();
}

async function finishSession() {
  if (pendingStudent && !(await savePendingStudent())) return;
  const registeredIds = new Set(sessionStudents.map((student) => student.id));
  for (const student of attendanceStudents) {
    if (registeredIds.has(student.id)) continue;
    sessionDrafts.set(student.id, { status: 'absent', computedModules: 0, notes: 'No registrado en la toma inicial' });
    if (attendanceSessionId) {
      const eventSaved = await recordSessionEvent(student.id, 'absence', { physicalStatus: 'absent', computedModules: 0, notes: 'No registrado en la toma inicial' });
      if (!eventSaved) return;
    }
    try {
      await apiFetch('/attendance', { method: 'POST', body: JSON.stringify({ courseId: activeCourseId, studentId: student.id, status: 'absent', notes: 'No registrado en la toma inicial' }) });
    } catch (error) { showToast(error.message); return; }
  }
  if (attendanceSessionId) {
    const statusSaved = await apiFetch(`/attendance-sessions/${attendanceSessionId}/status`, {
      method: 'POST',
      body: JSON.stringify({ status: 'in_progress' })
    }).then(() => true).catch((error) => {
      showToast(error.message);
      return false;
    });
    if (!statusSaved) return;
  }
  newAttendanceSession = false;
  sessionClosed = true;
  document.querySelector('#finish-session').classList.add('hidden');
  document.querySelector('#reopen-session').classList.remove('hidden');
  document.querySelector('#normalize-session').classList.remove('hidden');
  document.querySelector('#session-topic-editor').classList.remove('hidden');
  document.querySelector('#start-session').disabled = false;
  document.querySelector('#start-session').textContent = 'Iniciar nueva toma';
  document.querySelector('#session-tools').classList.remove('hidden');
  document.querySelector('#student-preview').innerHTML = '<div class="attendance-message">Toma finalizada y guardada. El lector sigue abierto para gestionar una posible salida anticipada.</div>';
  renderAttendanceRows(attendanceStudents);
  showToast('Toma de asistencia guardada correctamente.');
}

async function reopenSession() {
  if (!attendanceSessionId) { showToast('Todavía no hay una sesión para reabrir.'); return; }
  try {
    await apiFetch(`/attendance-sessions/${attendanceSessionId}/status`, { method: 'POST', body: JSON.stringify({ status: 'attendance_open' }) });
    sessionClosed = false;
    newAttendanceSession = false;
    document.querySelector('#reopen-session').classList.add('hidden');
    document.querySelector('#finish-session').classList.remove('hidden');
    document.querySelector('#student-preview').innerHTML = '<div class="attendance-message">Toma inicial reabierta. Los nuevos registros se guardarán como presentes puntuales.</div>';
    document.querySelector('#reader-input').focus();
    showToast('Toma inicial reabierta.');
  } catch (error) { showToast(error.message); }
}

async function saveSessionTopic(topicOverride = null, programTopicId = null) {
  const topic = String(topicOverride || document.querySelector('#session-topic').value).trim();
  if (!topic) {
    showToast('Escribí el tema de la clase antes de guardar.');
    return;
  }
  try {
    if (sessionTopics.some((item) => (item.title || item).toLowerCase() === topic.toLowerCase())) { showToast('Ese tema ya fue agregado.'); return; }
    if (attendanceSessionId) await apiFetch(`/attendance-sessions/${attendanceSessionId}/topics`, { method: 'POST', body: JSON.stringify({ title: topic, programTopicId }) });
    if (!sessionTopics.some((item) => (item.title || item) === topic)) sessionTopics = [...sessionTopics, { title: topic, programTopicId }];
    renderSessionTopics();
    showToast('Tema agregado a la clase.');
  } catch (error) {
    showToast(error.message);
  }
}

async function normalizeSessionModules() {
  if (!attendanceSessionId || !sessionStudents.length) {
    showToast('No hay registros de esta toma para modificar.');
    return;
  }
  if (pendingStudent && !(await savePendingStudent())) return;
  for (const student of sessionStudents) {
    const record = attendanceRecords.find((item) => item.course_id === activeCourseId && item.student_id === student.id);
    if (record) {
      await apiFetch('/attendance', { method: 'POST', body: JSON.stringify({ courseId: activeCourseId, studentId: student.id, status: record.status, notes: record.notes ? `${record.notes} · Ajuste general: 1 módulo` : 'Ajuste general: 1 módulo' }) });
    }
    if (!(await recordSessionEvent(student.id, 'manual_adjustment', { physicalStatus: record?.status || 'present', computedModules: 1, notes: 'Ajuste general de la toma a 1 módulo' }))) return;
  }
  sessionModuleCount = 1;
  document.querySelector('#normalize-session').disabled = true;
  showToast('Todos los registros de esta toma quedaron configurados como 1 módulo.');
}

navItems.forEach((item) => item.addEventListener('click', () => showSection(item.dataset.section)));
document.querySelector('#new-record').addEventListener('click', () => showSection('attendance'));
document.querySelector('#start-attendance')?.addEventListener('click', () => showSection('attendance'));
document.querySelector('.menu-toggle').addEventListener('click', () => document.querySelector('.sidebar').classList.toggle('mobile-open'));
loadDashboard();
