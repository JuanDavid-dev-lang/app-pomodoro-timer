'use strict';

/* =========================================================
   Pomodoro Timer — lógica principal
   Estado persistido en localStorage:
     pomodoro.settings   -> { focus, shortBreak, longBreak (min), autoSwitch, sound }
     pomodoro.stats      -> { date: 'YYYY-MM-DD', count: N }
   ========================================================= */

const STORAGE_KEYS = {
  settings: 'pomodoro.settings',
  stats: 'pomodoro.stats',
};

const DEFAULT_SETTINGS = {
  focus: 25,
  shortBreak: 5,
  longBreak: 15,
  autoSwitch: false,
  sound: true,
};

const MODE_LABELS = {
  focus: 'Focus',
  shortBreak: 'Short Break',
  longBreak: 'Long Break',
};

// ---------- Elementos del DOM ----------
const el = {
  body: document.body,
  timeDisplay: document.getElementById('time-display'),
  modeLabel: document.getElementById('mode-label'),
  ringProgress: document.getElementById('ring-progress'),
  startPauseBtn: document.getElementById('start-pause-btn'),
  resetBtn: document.getElementById('reset-btn'),
  skipBtn: document.getElementById('skip-btn'),
  modeBtns: Array.from(document.querySelectorAll('.mode-btn')),
  pomodoroCount: document.getElementById('pomodoro-count'),
  notifPermissionBtn: document.getElementById('notif-permission-btn'),
  settingsToggle: document.getElementById('settings-toggle'),
  settingsPanel: document.getElementById('settings-panel'),
  settingsBackdrop: document.getElementById('settings-backdrop'),
  closeSettingsBtn: document.getElementById('close-settings-btn'),
  saveSettingsBtn: document.getElementById('save-settings-btn'),
  focusInput: document.getElementById('focus-input'),
  shortInput: document.getElementById('short-input'),
  longInput: document.getElementById('long-input'),
  autoSwitchInput: document.getElementById('autoswitch-input'),
  soundInput: document.getElementById('sound-input'),
};

// ---------- Geometría del anillo SVG ----------
const RING_RADIUS = 135;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;
el.ringProgress.style.strokeDasharray = `${RING_CIRCUMFERENCE}`;
el.ringProgress.style.strokeDashoffset = '0';

// ---------- Estado ----------
let settings = loadSettings();
let stats = loadStats();

let currentMode = 'focus';
let totalSeconds = settings.focus * 60; // duración total de la fase actual
let remainingSeconds = totalSeconds;
let isRunning = false;
let endTimestamp = null; // Date.now() en el que debería terminar (para precisión sin drift)
let rafId = null;

// ---------- Web Audio (beep) ----------
let audioCtx = null;
function playBeep() {
  if (!settings.sound) return;
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const now = audioCtx.currentTime;

    // Dos beeps cortos en secuencia
    [0, 0.28].forEach((offset) => {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.value = 880;
      gain.gain.setValueAtTime(0.0001, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.25, now + offset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.22);
      osc.connect(gain).connect(audioCtx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + 0.25);
    });
  } catch (e) {
    // Web Audio no disponible; se ignora silenciosamente
  }
}

// ---------- Notification API ----------
function updateNotifButton() {
  if (!('Notification' in window)) {
    el.notifPermissionBtn.textContent = 'Notificaciones no soportadas';
    el.notifPermissionBtn.disabled = true;
    return;
  }
  if (Notification.permission === 'granted') {
    el.notifPermissionBtn.textContent = 'Notificaciones activadas';
    el.notifPermissionBtn.setAttribute('data-granted', 'true');
  } else {
    el.notifPermissionBtn.textContent = 'Activar notificaciones';
    el.notifPermissionBtn.removeAttribute('data-granted');
  }
}

el.notifPermissionBtn.addEventListener('click', () => {
  if (!('Notification' in window)) return;
  Notification.requestPermission().then(updateNotifButton);
});

function notify(title, body) {
  if ('Notification' in window && Notification.permission === 'granted') {
    try {
      new Notification(title, { body, icon: undefined });
    } catch (e) {
      /* algunos navegadores en escritorio requieren service worker; se ignora si falla */
    }
  }
}

// ---------- Persistencia ----------
function loadSettings() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.settings);
    if (!raw) return { ...DEFAULT_SETTINGS };
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch (e) {
    return { ...DEFAULT_SETTINGS };
  }
}

function saveSettings() {
  localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(settings));
}

function todayStr() {
  const d = new Date();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

function loadStats() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.stats);
    const parsed = raw ? JSON.parse(raw) : null;
    if (parsed && parsed.date === todayStr()) return parsed;
  } catch (e) {
    /* noop */
  }
  // Reset diario si no hay datos o la fecha cambió
  return { date: todayStr(), count: 0 };
}

function saveStats() {
  localStorage.setItem(STORAGE_KEYS.stats, JSON.stringify(stats));
}

function incrementPomodoroCount() {
  // Revalida la fecha por si el timer quedó abierto durante la medianoche
  if (stats.date !== todayStr()) {
    stats = { date: todayStr(), count: 0 };
  }
  stats.count += 1;
  saveStats();
  renderStats();
}

function renderStats() {
  el.pomodoroCount.textContent = `Pomodoros hoy: ${stats.count}`;
}

// ---------- Duración por modo (segundos) ----------
function modeDurationSeconds(mode) {
  return settings[mode] * 60;
}

// ---------- Render ----------
function formatTime(totalSecs) {
  const m = Math.max(0, Math.floor(totalSecs / 60));
  const s = Math.max(0, Math.floor(totalSecs % 60));
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function renderTime() {
  const text = formatTime(remainingSeconds);
  el.timeDisplay.textContent = text;
  document.title = `${text} - ${MODE_LABELS[currentMode]}`;

  const progress = totalSeconds > 0 ? (totalSeconds - remainingSeconds) / totalSeconds : 0;
  const offset = RING_CIRCUMFERENCE * progress;
  el.ringProgress.style.strokeDashoffset = `${offset}`;
}

function renderModeUI() {
  el.body.setAttribute('data-mode', currentMode);
  el.modeLabel.textContent = MODE_LABELS[currentMode];
  el.modeBtns.forEach((btn) => {
    const active = btn.dataset.mode === currentMode;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', String(active));
  });
}

function renderStartPauseBtn() {
  el.startPauseBtn.textContent = isRunning ? 'Pause' : 'Start';
}

// ---------- Control del timer (basado en timestamps, sin drift) ----------
function switchMode(mode, { resetRunning = true } = {}) {
  currentMode = mode;
  totalSeconds = modeDurationSeconds(mode);
  remainingSeconds = totalSeconds;
  if (resetRunning) {
    isRunning = false;
    endTimestamp = null;
    cancelAnimationFrame(rafId);
  }
  renderModeUI();
  renderTime();
  renderStartPauseBtn();
}

function start() {
  if (isRunning) return;
  isRunning = true;
  endTimestamp = Date.now() + remainingSeconds * 1000;
  renderStartPauseBtn();
  tick();
}

function pause() {
  if (!isRunning) return;
  isRunning = false;
  cancelAnimationFrame(rafId);
  // Congela remainingSeconds en el valor actual exacto
  remainingSeconds = Math.max(0, Math.round((endTimestamp - Date.now()) / 1000));
  renderStartPauseBtn();
  renderTime();
}

function reset() {
  isRunning = false;
  cancelAnimationFrame(rafId);
  endTimestamp = null;
  remainingSeconds = totalSeconds;
  renderStartPauseBtn();
  renderTime();
}

function tick() {
  if (!isRunning) return;

  // Calcula el tiempo restante a partir de timestamps reales (evita drift acumulado)
  const msLeft = endTimestamp - Date.now();
  remainingSeconds = Math.max(0, Math.ceil(msLeft / 1000));
  renderTime();

  if (msLeft <= 0) {
    completePhase();
    return;
  }

  rafId = requestAnimationFrame(tick);
}

function completePhase() {
  isRunning = false;
  cancelAnimationFrame(rafId);
  remainingSeconds = 0;
  renderTime();
  renderStartPauseBtn();

  playBeep();

  const finishedMode = currentMode;

  if (finishedMode === 'focus') {
    incrementPomodoroCount();
    notify('¡Pomodoro completado!', 'Buen trabajo. Es hora de un descanso.');
  } else {
    notify('Descanso terminado', 'Es hora de volver al focus.');
  }

  // Determina el siguiente modo sugerido
  let nextMode;
  if (finishedMode === 'focus') {
    // Cada 4 pomodoros, descanso largo
    nextMode = stats.count > 0 && stats.count % 4 === 0 ? 'longBreak' : 'shortBreak';
  } else {
    nextMode = 'focus';
  }

  if (settings.autoSwitch) {
    switchMode(nextMode);
    start();
  } else {
    switchMode(nextMode);
  }
}

// ---------- Eventos: controles principales ----------
el.startPauseBtn.addEventListener('click', () => {
  if (isRunning) {
    pause();
  } else {
    start();
  }
});

el.resetBtn.addEventListener('click', reset);

el.skipBtn.addEventListener('click', () => {
  completePhaseSkip();
});

function completePhaseSkip() {
  // Salta la fase actual sin sonar notificación de "completado", pero sí cuenta si era focus
  isRunning = false;
  cancelAnimationFrame(rafId);

  const finishedMode = currentMode;
  if (finishedMode === 'focus') {
    incrementPomodoroCount();
  }

  let nextMode;
  if (finishedMode === 'focus') {
    nextMode = stats.count > 0 && stats.count % 4 === 0 ? 'longBreak' : 'shortBreak';
  } else {
    nextMode = 'focus';
  }
  switchMode(nextMode);
}

el.modeBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    switchMode(btn.dataset.mode);
  });
});

// ---------- Panel de configuración ----------
function openSettings() {
  el.settingsPanel.classList.add('open');
  el.settingsPanel.setAttribute('aria-hidden', 'false');
  el.settingsBackdrop.hidden = false;
  el.settingsToggle.setAttribute('aria-expanded', 'true');
  el.settingsToggle.classList.add('spin');
  populateSettingsForm();
}

function closeSettings() {
  el.settingsPanel.classList.remove('open');
  el.settingsPanel.setAttribute('aria-hidden', 'true');
  el.settingsBackdrop.hidden = true;
  el.settingsToggle.setAttribute('aria-expanded', 'false');
  el.settingsToggle.classList.remove('spin');
}

function populateSettingsForm() {
  el.focusInput.value = settings.focus;
  el.shortInput.value = settings.shortBreak;
  el.longInput.value = settings.longBreak;
  el.autoSwitchInput.checked = settings.autoSwitch;
  el.soundInput.checked = settings.sound;
}

el.settingsToggle.addEventListener('click', () => {
  const isOpen = el.settingsPanel.classList.contains('open');
  isOpen ? closeSettings() : openSettings();
});
el.closeSettingsBtn.addEventListener('click', closeSettings);
el.settingsBackdrop.addEventListener('click', closeSettings);

el.saveSettingsBtn.addEventListener('click', () => {
  const focus = clampInt(el.focusInput.value, 1, 180, DEFAULT_SETTINGS.focus);
  const shortBreak = clampInt(el.shortInput.value, 1, 60, DEFAULT_SETTINGS.shortBreak);
  const longBreak = clampInt(el.longInput.value, 1, 90, DEFAULT_SETTINGS.longBreak);

  settings = {
    focus,
    shortBreak,
    longBreak,
    autoSwitch: el.autoSwitchInput.checked,
    sound: el.soundInput.checked,
  };
  saveSettings();

  // Si el timer no está corriendo, refleja la nueva duración del modo actual
  if (!isRunning) {
    totalSeconds = modeDurationSeconds(currentMode);
    remainingSeconds = totalSeconds;
    renderTime();
  }

  closeSettings();
});

function clampInt(value, min, max, fallback) {
  const n = parseInt(value, 10);
  if (Number.isNaN(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

// ---------- Manejo de pestaña en segundo plano ----------
// requestAnimationFrame se pausa en pestañas ocultas; al volver, recalculamos
// el tiempo restante desde el timestamp real, así que no hay drift.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && isRunning) {
    tick();
  }
});

// ---------- Inicialización ----------
function init() {
  renderStats();
  updateNotifButton();
  switchMode('focus', { resetRunning: true });
}

init();
