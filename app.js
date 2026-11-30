/* =========================================================
   Organisation pro / perso
   Application statique : tout tourne dans le navigateur,
   les données restent dans le localStorage.

   Sommaire
     1. Constantes et utilitaires
     2. Dates et durées
     3. Stockage (localStorage)
     4. Modèle : tâches
     5. Chrono
     6. Agenda Apple (.ics)
     7. Vue To-do
     8. Formulaire de tâche
     9. Tableau de bord
    10. Export / Import
    11. Navigation et démarrage
   ========================================================= */
'use strict';

/* =========================================================
   1. Constantes et utilitaires
   ========================================================= */

const STORAGE_KEY = 'orga-pro-perso.v1'; // données (tâches + réglages)
const UI_KEY = 'orga-pro-perso.ui';      // préférences d'affichage
const DATA_VERSION = 1;                  // à incrémenter si le format change
const CATS = ['pro', 'perso'];
const CAT_LABEL = { pro: 'Pro', perso: 'Perso' };
const DEFAULT_EVENT_MIN = 60;            // durée d'un événement agenda sans temps prévu

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

/** Crée un élément DOM. Le texte passe toujours par des nœuds texte (pas d'injection HTML). */
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value == null || value === false) continue;
    if (key === 'class') node.className = value;
    else if (key === 'dataset') Object.assign(node.dataset, value);
    else if (key === 'style') node.style.cssText = value;
    else node.setAttribute(key, value === true ? '' : value);
  }
  for (const child of children.flat()) {
    if (child == null || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

/** Identifiant unique, sans dépendre de crypto.randomUUID (indisponible hors https). */
function uid() {
  return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
}

/** Petit message temporaire en bas de l'écran. */
let toastTimer = null;
function toast(message) {
  const box = $('#toast');
  box.textContent = message;
  box.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => box.classList.remove('show'), 3000);
}

/* =========================================================
   2. Dates et durées
   Les dates sont manipulées en chaînes 'YYYY-MM-DD' (heure locale),
   ce qui évite les décalages de fuseau horaire.
   ========================================================= */

const pad = (n) => String(n).padStart(2, '0');

function toISO(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
function parseISO(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}
function isISODate(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && toISO(parseISO(value)) === value;
}
function todayISO() { return toISO(new Date()); }
function addDays(iso, n) {
  const d = parseISO(iso);
  d.setDate(d.getDate() + n);
  return toISO(d);
}
/** Lundi de la semaine qui contient la date. */
function mondayOf(iso) {
  const d = parseISO(iso);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return toISO(d);
}
function weekDays(monday) {
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}
/** Numéro de semaine ISO : c'est le jeudi qui fixe l'année et le mois de la semaine. */
function isoWeekNumber(iso) {
  const thursday = parseISO(addDays(mondayOf(iso), 3));
  const jan1 = new Date(thursday.getFullYear(), 0, 1);
  return 1 + Math.floor(Math.round((thursday - jan1) / 86400000) / 7);
}
function firstOfMonth(iso) { return iso.slice(0, 7) + '-01'; }
function addMonths(iso, n) {
  const d = parseISO(firstOfMonth(iso));
  d.setMonth(d.getMonth() + n);
  return toISO(d);
}
function lastOfMonth(iso) { return addDays(addMonths(iso, 1), -1); }

// Formats d'affichage en français
const F_LONG = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const F_COL = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'short' });
const F_SHORT = new Intl.DateTimeFormat('fr-FR', { weekday: 'short', day: 'numeric' });
const F_DM = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' });
const F_DMY = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
const F_MONTH = new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric' });
const fmt = (formatter, iso) => capitalize(formatter.format(parseISO(iso)));
const capitalize = (text) => text.charAt(0).toUpperCase() + text.slice(1);

function weekLabel(monday) {
  return `Semaine ${isoWeekNumber(monday)} · ${fmt(F_DM, monday)} – ${fmt(F_DMY, addDays(monday, 6))}`;
}

/** Minutes → « 45 min », « 2 h », « 1 h 05 ». */
function fmtMin(min) {
  if (min > 0 && min < 0.5) return '< 1 min'; // un court passage n'est pas affiché « 0 min »
  min = Math.round(min || 0);
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60), m = min % 60;
  return m ? `${h} h ${pad(m)}` : `${h} h`;
}
/** Écart signé : « +1 h 20 », « −15 min ». */
function fmtDelta(min) {
  const r = Math.round(min);
  if (r === 0) return '0 min';
  return (r > 0 ? '+' : '−') + fmtMin(Math.abs(r));
}
/** Millisecondes → « 1:02:09 » pour le chrono. */
function fmtClock(ms) {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 3600)}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`;
}
/** Minutes → valeur courte pour un champ de saisie (« 1h30 », « 45 »). */
function durInput(min) {
  min = Math.round(min || 0);
  if (!min) return '';
  if (min < 60) return String(min);
  const h = Math.floor(min / 60), m = min % 60;
  return m ? `${h}h${pad(m)}` : `${h}h`;
}
/**
 * Lit une durée saisie : « 90 » (minutes), « 1h30 », « 1 h », « 1:30 », « 1,5h », « 45 min ».
 * Renvoie un nombre de minutes, 0 si vide, NaN si illisible.
 */
function parseDuration(text) {
  const s = String(text || '').trim().toLowerCase().replace(',', '.').replace(/\s+/g, '');
  if (!s) return 0;
  let m;
  if ((m = s.match(/^(\d+(?:\.\d+)?)$/))) return Math.round(Number(m[1]));
  if ((m = s.match(/^(\d+):(\d{1,2})$/))) return Number(m[1]) * 60 + Number(m[2]);
  if ((m = s.match(/^(\d+(?:\.\d+)?)h(\d{1,2})?(?:min|mn|m)?$/))) return Math.round(Number(m[1]) * 60 + Number(m[2] || 0));
  if ((m = s.match(/^(\d+)(?:min|mn|m)$/))) return Number(m[1]);
  return NaN;
}

/* =========================================================
   3. Stockage (localStorage)
   Format : { version, tasks: [...], settings: {...} }
   « settings » est prévu pour les évolutions (capacité horaire par jour, etc.).
   ========================================================= */

let state = { version: DATA_VERSION, tasks: [], settings: {} };

// Préférences d'affichage (le jour affiché revient toujours à aujourd'hui au chargement)
const ui = {
  view: 'todo',          // 'todo' | 'bord'
  todoMode: 'day',       // 'day' | 'week'
  todoDate: todayISO(),
  filter: 'all',         // 'all' | 'pro' | 'perso'
  dashMode: 'week',      // 'week' | 'month'
  dashDate: todayISO(),
};

function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const data = JSON.parse(raw);
      state = {
        version: DATA_VERSION,
        tasks: (Array.isArray(data.tasks) ? data.tasks : []).map(normalizeTask).filter(Boolean),
        settings: data.settings && typeof data.settings === 'object' ? data.settings : {},
      };
      ensureSingleTimer();
    }
  } catch (err) {
    console.error(err);
    toast('Données illisibles dans ce navigateur : pensez à importer une sauvegarde.');
  }
  try {
    const prefs = JSON.parse(localStorage.getItem(UI_KEY) || '{}');
    if (['day', 'week'].includes(prefs.todoMode)) ui.todoMode = prefs.todoMode;
    if (['all', ...CATS].includes(prefs.filter)) ui.filter = prefs.filter;
    if (['week', 'month'].includes(prefs.dashMode)) ui.dashMode = prefs.dashMode;
  } catch { /* préférences ignorées si illisibles */ }
}

function save() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (err) {
    console.error(err);
    toast('Impossible d\'enregistrer (stockage plein ou désactivé).');
  }
}

function saveUI() {
  try {
    localStorage.setItem(UI_KEY, JSON.stringify({ todoMode: ui.todoMode, filter: ui.filter, dashMode: ui.dashMode }));
  } catch { /* sans importance */ }
}

/* =========================================================
   4. Modèle : tâches
   ========================================================= */

const toNumber = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : 0);

/**
 * Vérifie et complète une tâche (chargement, import, enregistrement).
 * Renvoie null si l'objet n'est pas exploitable.
 * Règle : si la tâche a une date, sa semaine est toujours celle de cette date.
 */
function normalizeTask(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const title = String(raw.title ?? '').trim();
  if (!title) return null;
  const date = isISODate(raw.date) ? raw.date : null;
  const week = date ? mondayOf(date) : isISODate(raw.week) ? mondayOf(raw.week) : mondayOf(todayISO());
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : uid(),
    title,
    cat: raw.cat === 'perso' ? 'perso' : 'pro',
    date,
    week,
    time: typeof raw.time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(raw.time) ? raw.time : null,
    planned: toNumber(raw.planned),
    spent: toNumber(raw.spent),
    timerStart: Number.isFinite(raw.timerStart) && raw.timerStart > 0 ? raw.timerStart : null,
    notes: typeof raw.notes === 'string' ? raw.notes : '',
    done: Boolean(raw.done),
    created: Number.isFinite(raw.created) ? raw.created : Date.now(),
  };
}

function getTask(id) { return state.tasks.find((t) => t.id === id); }

function addTask(fields) {
  const task = normalizeTask({ ...fields, id: uid(), created: Date.now() });
  state.tasks.push(task);
  save();
  return task;
}

function updateTask(id, fields) {
  const i = state.tasks.findIndex((t) => t.id === id);
  if (i < 0) return null;
  state.tasks[i] = normalizeTask({ ...state.tasks[i], ...fields, id });
  save();
  return state.tasks[i];
}

function deleteTask(id) {
  state.tasks = state.tasks.filter((t) => t.id !== id);
  save();
}

/** Change le jour d'une tâche. date = null → « sans jour précis » dans la semaine indiquée. */
function moveTask(id, date, week) {
  return updateTask(id, { date, week: date ? mondayOf(date) : week });
}

/** Temps passé en minutes, chrono en cours compris. */
function spentNow(task, now = Date.now()) {
  return task.spent + (task.timerStart ? Math.max(0, now - task.timerStart) / 60000 : 0);
}

/** Ordre dans une colonne : à faire d'abord, puis par heure, puis par date de création. */
function compareTasks(a, b) {
  if (a.done !== b.done) return a.done ? 1 : -1;
  if (a.time !== b.time) return a.time === null ? 1 : b.time === null ? -1 : a.time.localeCompare(b.time);
  return a.created - b.created;
}

/* =========================================================
   5. Chrono
   Un seul chrono à la fois. L'heure de départ est enregistrée
   dans la tâche (timerStart), donc il survit à un rechargement.
   ========================================================= */

function runningTask() { return state.tasks.find((t) => t.timerStart); }

function startTimer(id) {
  const running = runningTask();
  if (running && running.id !== id) stopTimer(running.id);
  updateTask(id, { timerStart: Date.now() });
}

function stopTimer(id) {
  const task = getTask(id);
  if (!task || !task.timerStart) return;
  const session = spentNow(task) - task.spent;
  const spent = Math.round(spentNow(task) * 100) / 100; // minutes, 2 décimales
  updateTask(id, { spent, timerStart: null });
  toast(`⏱ ${fmtMin(session)} ajoutée(s) à « ${task.title} » · total ${fmtMin(spent)}`);
}

/** Si plusieurs chronos tournent (import), on ne garde que le plus récent. */
function ensureSingleTimer() {
  const running = state.tasks.filter((t) => t.timerStart).sort((a, b) => b.timerStart - a.timerStart);
  for (const t of running.slice(1)) {
    t.spent = Math.round(spentNow(t) * 100) / 100;
    t.timerStart = null;
  }
}

/** Met à jour chaque seconde l'affichage des chronos (sans tout redessiner). */
function tick() {
  const task = runningTask();
  if (!task) return;
  for (const node of $$(`[data-live="${task.id}"]`)) {
    node.textContent = fmtClock(spentNow(task) * 60000);
  }
}

/* =========================================================
   6. Agenda Apple (.ics)
   Le fichier est généré dans le navigateur au format iCalendar
   (RFC 5545), que Calendrier (iPhone, Mac) sait ouvrir.
   ========================================================= */

/** Échappe le texte : antislash, point-virgule, virgule, retours à la ligne. */
function icsEscape(text) {
  return String(text)
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r\n|\r|\n/g, '\\n');
}

/** Coupe les lignes à 75 octets (UTF-8) ; chaque suite commence par une espace. */
function icsFold(line) {
  const encoder = new TextEncoder();
  let out = '', current = '', bytes = 0;
  for (const ch of line) {
    const size = encoder.encode(ch).length;
    if (bytes + size > 75) {
      out += current + '\r\n ';
      current = '';
      bytes = 1; // l'espace de continuation compte
    }
    current += ch;
    bytes += size;
  }
  return out + current;
}

/** Date locale « flottante » : Calendrier l'interprète dans le fuseau de l'appareil. */
function icsLocal(d) {
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}00`;
}
function icsUTC(d) {
  return d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

function buildICS(task, now = new Date()) {
  const start = parseISO(task.date);
  const [h, m] = task.time.split(':').map(Number);
  start.setHours(h, m, 0, 0);
  const end = new Date(start);
  end.setMinutes(end.getMinutes() + (task.planned > 0 ? Math.round(task.planned) : DEFAULT_EVENT_MIN));
  // SEQUENCE croissante : une nouvelle version de l'événement remplace l'ancienne (même UID)
  const sequence = Math.max(0, Math.floor((now.getTime() - Date.UTC(2025, 0, 1)) / 1000));

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Organisation pro-perso//FR',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${task.id}@orga-pro-perso`,
    `DTSTAMP:${icsUTC(now)}`,
    `SEQUENCE:${sequence}`,
    `DTSTART:${icsLocal(start)}`,
    `DTEND:${icsLocal(end)}`,
    `SUMMARY:${icsEscape(`[${CAT_LABEL[task.cat]}] ${task.title}`)}`,
    task.notes ? `DESCRIPTION:${icsEscape(task.notes)}` : null,
    `CATEGORIES:${CAT_LABEL[task.cat]}`,
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${icsEscape(task.title)}`,
    'TRIGGER:-PT10M',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return lines.filter(Boolean).map(icsFold).join('\r\n') + '\r\n';
}

/** iPhone, iPod, et iPad (qui se présente comme un Mac tactile depuis iPadOS 13). */
function isIOS() {
  return /iP(hone|ad|od)/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

function fileName(title, ext) {
  const base = title.normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40).toLowerCase();
  return (base || 'tache') + '.' + ext;
}

/** Déclenche le téléchargement d'un lien (blob: ou data:). */
function clickLink(href, name, target) {
  const a = el('a', { href, download: name, rel: 'noopener', target });
  document.body.append(a);
  a.click();
  a.remove();
}

let icsBlobUrl = null; // lien blob de la boîte iPhone, libéré à sa fermeture

/**
 * Envoie la tâche vers l'agenda.
 * - iPhone / iPad : Safari ignore les clics « simulés » sur un lien de téléchargement.
 *   On ouvre donc une boîte avec de vrais liens que l'utilisateur touche lui-même :
 *     1. data:text/calendar (sans attribut download) → Safari affiche l'aperçu Calendrier ;
 *     2. blob text/calendar (sans download) → autre voie, selon la version d'iOS ;
 *     3. téléchargement .ics classique (arrive dans Fichiers, d'où on peut l'ajouter).
 * - Ordinateur : téléchargement direct du fichier .ics (double-clic → Calendrier).
 */
function sendToCalendar(task) {
  const ics = buildICS(task);
  const name = fileName(task.title, 'ics');
  if (isIOS()) {
    if (icsBlobUrl) URL.revokeObjectURL(icsBlobUrl);
    icsBlobUrl = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' }));
    const dataUrl = 'data:text/calendar;charset=utf-8,' + encodeURIComponent(ics);
    $('#ics-open').href = dataUrl;
    $('#ics-alt').href = icsBlobUrl;
    const download = $('#ics-download');
    download.href = icsBlobUrl;
    download.download = name;

    const end = new Date(parseISO(task.date));
    const [h, m] = task.time.split(':').map(Number);
    end.setHours(h, m + (task.planned > 0 ? Math.round(task.planned) : DEFAULT_EVENT_MIN));
    $('#ics-summary').textContent =
      `[${CAT_LABEL[task.cat]}] ${task.title}\n${fmt(F_COL, task.date)} · ${task.time} – ${pad(end.getHours())}:${pad(end.getMinutes())}\nRappel 10 min avant`;
    $('#ics-dialog').showModal();
  } else {
    const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' }));
    clickLink(url, name);
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    toast('Fichier agenda téléchargé : ouvrez-le pour l\'ajouter à Calendrier.');
  }
}

/** Bouton 📅 : planifie directement, ou ouvre le formulaire s'il manque le jour ou l'heure. */
function scheduleTask(id) {
  const task = getTask(id);
  if (!task) return;
  if (task.date && task.time) {
    sendToCalendar(task);
  } else {
    openForm(id, {}, 'Pour planifier dans l\'agenda, indiquez un jour précis et une heure de début.', true);
  }
}

/* =========================================================
   7. Vue To-do
   ========================================================= */

/** Colonnes à afficher selon le mode Jour / Semaine. */
function todoColumns() {
  const today = todayISO();
  const monday = mondayOf(ui.todoDate);
  const nodate = { date: null, week: monday, title: ui.todoMode === 'day' ? 'À caser cette semaine' : 'Sans jour précis' };
  if (ui.todoMode === 'day') {
    return [{ date: ui.todoDate, week: monday, title: fmt(F_COL, ui.todoDate), today: ui.todoDate === today }, nodate];
  }
  return [...weekDays(monday).map((d) => ({ date: d, week: monday, title: fmt(F_SHORT, d), today: d === today })), nodate];
}

function tasksOfColumn(col) {
  return state.tasks
    .filter((t) => ui.filter === 'all' || t.cat === ui.filter)
    .filter((t) => (col.date ? t.date === col.date : !t.date && t.week === col.week))
    .sort(compareTasks);
}

function renderTodo() {
  // Barre d'outils
  $$('[data-todo-mode]').forEach((b) => b.classList.toggle('active', b.dataset.todoMode === ui.todoMode));
  $$('[data-filter]').forEach((b) => b.classList.toggle('active', b.dataset.filter === ui.filter));
  $('#todo-label').textContent = ui.todoMode === 'day' ? fmt(F_LONG, ui.todoDate) : weekLabel(mondayOf(ui.todoDate));

  const board = $('#board');
  board.className = 'board ' + ui.todoMode;
  board.replaceChildren(...todoColumns().map(renderColumn));
}

function renderColumn(col) {
  const tasks = tasksOfColumn(col);
  const planned = tasks.reduce((s, t) => s + t.planned, 0);
  const spent = tasks.reduce((s, t) => s + spentNow(t), 0);
  return el('section', {
    class: 'col' + (col.today ? ' today' : ''),
    dataset: { date: col.date || '', week: col.week },
  },
    el('div', { class: 'col-head' },
      el('strong', {}, col.title),
      (planned || spent) ? el('small', { title: 'Prévu / passé' }, `${fmtMin(planned)} · ${fmtMin(spent)}`) : null,
    ),
    tasks.length ? tasks.map(renderTaskCard) : el('div', { class: 'empty' }, 'Rien de prévu'),
    el('button', { type: 'button', class: 'col-add' }, '+ Ajouter'),
  );
}

function renderTaskCard(t) {
  const running = Boolean(t.timerStart);
  const timeInfo = (t.planned || t.spent || running)
    ? el('span', { title: 'Passé / prévu' },
        '⏱ ',
        running ? el('span', { class: 'running-dot', dataset: { live: t.id } }, fmtClock(spentNow(t) * 60000))
                : fmtMin(t.spent),
        t.planned ? ` / ${fmtMin(t.planned)}` : '')
    : null;

  return el('article', {
    class: `task ${t.cat}${t.done ? ' done' : ''}`,
    draggable: 'true',
    dataset: { id: t.id },
  },
    el('input', { type: 'checkbox', class: 't-done', checked: t.done, 'aria-label': 'Terminée' }),
    el('div', { class: 't-title' }, t.title),
    el('div', { class: 't-meta' },
      el('span', { class: `badge ${t.cat}` }, CAT_LABEL[t.cat]),
      t.time ? el('span', {}, t.time) : null,
      timeInfo,
      t.notes ? el('span', { title: t.notes }, '📝') : null,
    ),
    el('div', { class: 't-actions' },
      el('button', { type: 'button', class: 'timer' + (running ? ' running' : ''), title: running ? 'Arrêter le chrono' : 'Lancer le chrono' },
        running ? '■' : '▶', el('span', { class: 'txt' }, running ? ' Stop' : '')),
      el('button', { type: 'button', class: 'plan', title: 'Planifier dans l\'agenda' }, '📅', el('span', { class: 'txt' }, ' Planifier')),
    ),
  );
}

/** Clics dans les colonnes (délégation d'événements). */
function onBoardClick(e) {
  const card = e.target.closest('.task');
  if (e.target.closest('.col-add')) {
    const col = e.target.closest('.col');
    openForm(null, { date: col.dataset.date || null, week: col.dataset.week });
    return;
  }
  if (!card) return;
  const id = card.dataset.id;
  if (e.target.classList.contains('t-done')) {
    const task = getTask(id);
    if (!task.done && task.timerStart) stopTimer(id); // terminer arrête le chrono
    updateTask(id, { done: !task.done });
  } else if (e.target.closest('.timer')) {
    getTask(id).timerStart ? stopTimer(id) : startTimer(id);
  } else if (e.target.closest('.plan')) {
    scheduleTask(id);
    return;
  } else {
    openForm(id);
    return;
  }
  render();
}

/* --- Glisser-déposer (HTML5) --- */
let draggedId = null;

function onDragStart(e) {
  const card = e.target.closest('.task');
  if (!card) return;
  draggedId = card.dataset.id;
  e.dataTransfer.effectAllowed = 'move';
  e.dataTransfer.setData('text/plain', draggedId);
  card.classList.add('dragging');
}
function onDragEnd() {
  draggedId = null;
  $$('.dragging, .col.drop').forEach((n) => n.classList.remove('dragging', 'drop'));
}
function onDragOver(e) {
  const col = e.target.closest('.col');
  if (!col || !draggedId) return;
  e.preventDefault(); // autorise le dépôt
  e.dataTransfer.dropEffect = 'move';
  $$('.col.drop').forEach((n) => n !== col && n.classList.remove('drop'));
  col.classList.add('drop');
}
function onDrop(e) {
  const col = e.target.closest('.col');
  const id = draggedId || e.dataTransfer.getData('text/plain');
  if (!col || !id) return;
  e.preventDefault();
  moveTask(id, col.dataset.date || null, col.dataset.week);
  onDragEnd();
  render();
}

/* =========================================================
   8. Formulaire de tâche
   ========================================================= */

let editingId = null;          // null = création
let scheduleAfterSave = false; // vrai si on vient du bouton 📅
let referenceWeek = null;      // semaine utilisée si « pas de jour précis » sans date saisie
let initialSpentText = '';     // pour ne pas arrondir le temps passé s'il n'a pas été modifié

/**
 * Ouvre le formulaire.
 * @param {string|null} id  tâche à modifier, ou null pour en créer une
 * @param {object} defaults pré-remplissage en création ({ date, week })
 * @param {string} hint     message affiché en haut du formulaire
 * @param {boolean} schedule envoyer vers l'agenda après l'enregistrement
 */
function openForm(id, defaults = {}, hint = '', schedule = false) {
  const form = $('#task-form');
  const task = id ? getTask(id) : null;
  editingId = task ? task.id : null;
  scheduleAfterSave = schedule;
  form.reset();

  const data = task || {
    title: '', cat: ui.filter === 'perso' ? 'perso' : 'pro',
    date: defaults.date || null, week: defaults.week || mondayOf(ui.todoDate),
    time: null, planned: 0, spent: 0, notes: '', done: false,
  };
  referenceWeek = data.week;

  $('#form-title').textContent = task ? 'Modifier la tâche' : 'Nouvelle tâche';
  $('#form-hint').textContent = hint;
  $('#form-hint').hidden = !hint;
  $('#btn-delete').hidden = !task;
  $('#btn-save').textContent = schedule ? 'Enregistrer et planifier' : 'Enregistrer';

  form.title.value = data.title;
  form.cat.value = data.cat;
  form.date.value = data.date || data.week;     // sans jour précis : on montre le lundi (grisé)
  form.nodate.checked = !data.date;
  form.date.disabled = !data.date;
  form.time.value = data.time || '';
  form.planned.value = durInput(data.planned);
  // Temps passé affiché chrono en cours compris
  initialSpentText = durInput(spentNow(data));
  form.spent.value = initialSpentText;
  $('#spent-label').textContent = data.timerStart ? 'Temps passé (chrono en cours)' : 'Temps passé';
  form.notes.value = data.notes;
  form.done.checked = data.done;

  $('#task-dialog').showModal();
  // Place le curseur sur le champ utile
  const focus = schedule ? (data.date ? form.time : form.nodate) : form.title;
  if (!task || schedule) focus.focus();
}

function closeForm() {
  $('#task-dialog').close();
  editingId = null;
  scheduleAfterSave = false;
}

function onFormSubmit(e) {
  e.preventDefault();
  const form = e.target;

  // Durées : on refuse une saisie illisible
  const planned = parseDuration(form.planned.value);
  const spentText = form.spent.value.trim();
  const spent = parseDuration(spentText);
  form.planned.setCustomValidity(Number.isNaN(planned) ? 'Durée non reconnue (ex. 45, 1h30, 2h)' : '');
  form.spent.setCustomValidity(Number.isNaN(spent) ? 'Durée non reconnue (ex. 45, 1h30, 2h)' : '');
  if (!form.reportValidity()) return;

  const noDate = form.nodate.checked || !form.date.value;
  const fields = {
    title: form.title.value,
    cat: form.cat.value,
    date: noDate ? null : form.date.value,
    week: form.date.value ? mondayOf(form.date.value) : referenceWeek,
    time: form.time.value || null,
    planned,
    notes: form.notes.value.trim(),
    done: form.done.checked,
  };

  let task;
  if (editingId) {
    const old = getTask(editingId);
    // Temps passé : conservé tel quel (décimales du chrono) si le champ n'a pas été touché
    const edited = spentText !== initialSpentText;
    if (!old.timerStart) {
      fields.spent = edited ? spent : old.spent;
    } else if (edited) {
      // Saisie manuelle : elle remplace le total ; le chrono repart de maintenant s'il continue
      fields.spent = spent;
      fields.timerStart = fields.done ? null : Date.now();
    } else if (fields.done) {
      stopTimer(editingId); // « Terminée » arrête le chrono et enregistre le temps
      fields.spent = getTask(editingId).spent;
      fields.timerStart = null;
    } else {
      fields.spent = old.spent; // le chrono continue
    }
    task = updateTask(editingId, fields);
  } else {
    fields.spent = spent;
    task = addTask(fields);
  }

  const schedule = scheduleAfterSave;
  closeForm();
  render();

  if (schedule) {
    if (task.date && task.time) sendToCalendar(task);
    else toast('Jour ou heure manquant : la tâche est enregistrée mais pas planifiée.');
  }
}

function onDeleteClick() {
  const task = getTask(editingId);
  if (task && confirm(`Supprimer « ${task.title} » ?`)) {
    deleteTask(task.id);
    closeForm();
    render();
    toast('Tâche supprimée.');
  }
}

/* =========================================================
   9. Tableau de bord
   Règles de calcul :
   - une tâche datée compte dans la période qui contient sa date ;
   - une tâche sans jour précis compte dans sa semaine ; en vue mois,
     dans le mois qui contient le jeudi de cette semaine (règle ISO) ;
   - le temps réalisé inclut le chrono en cours.
   ========================================================= */

function dashPeriod() {
  if (ui.dashMode === 'week') {
    const monday = mondayOf(ui.dashDate);
    return { mode: 'week', start: monday, end: addDays(monday, 6), monday };
  }
  const start = firstOfMonth(ui.dashDate);
  return { mode: 'month', start, end: lastOfMonth(start), month: start.slice(0, 7) };
}

function inPeriod(task, p) {
  if (task.date) return task.date >= p.start && task.date <= p.end;
  if (p.mode === 'week') return task.week === p.monday;
  return addDays(task.week, 3).slice(0, 7) === p.month; // jeudi de la semaine
}

/** Sous-périodes du graphique : jours (+ « sans jour ») en semaine, semaines en mois. */
function periodBuckets(p) {
  if (p.mode === 'week') {
    return [
      ...weekDays(p.monday).map((d) => ({ label: fmt(F_SHORT, d), long: fmt(F_COL, d), match: (t) => t.date === d })),
      { label: 'Sans jour', long: 'Sans jour précis', match: (t) => !t.date },
    ];
  }
  const buckets = [];
  for (let m = mondayOf(p.start); m <= p.end; m = addDays(m, 7)) {
    buckets.push({
      label: `S${isoWeekNumber(m)}`,
      long: `S${isoWeekNumber(m)} · ${fmt(F_DM, m)} – ${fmt(F_DM, addDays(m, 6))}`,
      match: (t) => (t.date ? mondayOf(t.date) : t.week) === m,
    });
  }
  return buckets;
}

/** Totaux par catégorie pour une liste de tâches. */
function aggregate(tasks, now = Date.now()) {
  const zero = () => ({ pro: 0, perso: 0 });
  const a = { planned: zero(), spent: zero(), count: zero(), done: zero() };
  for (const t of tasks) {
    a.planned[t.cat] += t.planned;
    a.spent[t.cat] += spentNow(t, now);
    a.count[t.cat] += 1;
    if (t.done) a.done[t.cat] += 1;
  }
  return a;
}
const sum = (o) => o.pro + o.perso;

function renderDashboard() {
  $$('[data-dash-mode]').forEach((b) => b.classList.toggle('active', b.dataset.dashMode === ui.dashMode));
  const p = dashPeriod();
  $('#dash-label').textContent = p.mode === 'week' ? weekLabel(p.monday) : fmt(F_MONTH, p.start);
  $('#chart-title').textContent = p.mode === 'week' ? 'Charge par jour' : 'Charge par semaine';

  const now = Date.now();
  const tasks = state.tasks.filter((t) => inPeriod(t, p));
  const total = aggregate(tasks, now);
  const rows = periodBuckets(p).map((b) => ({ ...b, agg: aggregate(tasks.filter(b.match), now) }));

  renderKpis(total);
  renderSplit(total);
  renderChart(rows);
  renderTable(rows, total);
}

function renderKpis(a) {
  const planned = sum(a.planned), spent = sum(a.spent);
  const sub = (fn) => el('div', { class: 'k-sub' },
    el('span', { class: 'c-pro' }, 'Pro ' + fn('pro')),
    el('span', { class: 'c-perso' }, 'Perso ' + fn('perso')));
  const kpi = (label, value, subline, extra) =>
    el('div', { class: 'kpi' }, el('div', { class: 'k-label' }, label), el('div', { class: 'k-value' }, value), extra, subline);

  $('#kpis').replaceChildren(
    kpi('Temps prévu', fmtMin(planned), sub((c) => fmtMin(a.planned[c]))),
    kpi('Temps réalisé', fmtMin(spent), sub((c) => fmtMin(a.spent[c]))),
    kpi('Écart réalisé / prévu', fmtDelta(spent - planned),
      sub((c) => fmtDelta(a.spent[c] - a.planned[c])),
      el('div', { class: 'k-sub' }, planned ? `${Math.round((spent / planned) * 100)} % du prévu` : 'aucun temps prévu')),
    kpi('Tâches terminées', `${sum(a.done)} / ${sum(a.count)}`, sub((c) => `${a.done[c]}/${a.count[c]}`)),
  );
}

/** Deux barres 100 % : répartition du prévu (en amont) et du réalisé (a posteriori). */
function renderSplit(a) {
  const bar = (label, values, pale) => {
    const total = sum(values);
    const parts = total
      ? CATS.filter((c) => values[c] > 0).map((c) => {
          const pct = Math.round((values[c] / total) * 100);
          return el('div', {
            class: `${c}${pale ? ' pale' : ''}`,
            style: `width:${(values[c] / total) * 100}%`,
            title: `${CAT_LABEL[c]} : ${fmtMin(values[c])} (${pct} %)`,
          }, pct >= 12 ? `${CAT_LABEL[c]} ${pct} %` : '');
        })
      : [el('div', { class: 'none' }, 'Aucun temps')];
    return el('div', { class: 'split-row' }, el('span', {}, label), el('div', { class: 'split-bar' }, parts));
  };
  $('#split').replaceChildren(bar('Prévu', a.planned, true), bar('Réalisé', a.spent, false));
}

/** Graphique : pour chaque sous-période, barre pâle = prévu, barre pleine = réalisé (pro en bas). */
function renderChart(rows) {
  const max = Math.max(60, ...rows.map((r) => Math.max(sum(r.agg.planned), sum(r.agg.spent))));
  const stack = (values, pale, label) => {
    const total = sum(values);
    return el('div', {
      class: 'bar' + (pale ? ' pale' : ''),
      style: `height:${(total / max) * 100}%`,
      title: `${label} — Pro ${fmtMin(values.pro)}, Perso ${fmtMin(values.perso)}`,
    },
      total ? el('div', { class: 'seg-pro', style: `height:${(values.pro / total) * 100}%` }) : null,
      total ? el('div', { class: 'seg-perso', style: `height:${(values.perso / total) * 100}%` }) : null,
    );
  };
  $('#chart').replaceChildren(...rows.map((r) =>
    el('div', { class: 'group' },
      el('div', { class: 'bars' },
        stack(r.agg.planned, true, `${r.long} · prévu`),
        stack(r.agg.spent, false, `${r.long} · réalisé`)),
      el('div', { class: 'lbl', title: r.long }, r.label),
      el('div', { class: 'tot' }, `${fmtMin(sum(r.agg.planned))} / ${fmtMin(sum(r.agg.spent))}`),
    )));
}

function renderTable(rows, total) {
  const cells = (label, a) => [
    label,
    fmtMin(a.planned.pro), fmtMin(a.planned.perso), fmtMin(sum(a.planned)),
    fmtMin(a.spent.pro), fmtMin(a.spent.perso), fmtMin(sum(a.spent)),
    fmtDelta(sum(a.spent) - sum(a.planned)),
    `${sum(a.done)} / ${sum(a.count)}`,
  ];
  const tr = (values, tag = 'td') => el('tr', {}, values.map((v) => el(tag, {}, v)));
  $('#detail').replaceChildren(
    el('thead', {}, tr(['Période', 'Prévu pro', 'Prévu perso', 'Prévu', 'Réalisé pro', 'Réalisé perso', 'Réalisé', 'Écart', 'Terminées'], 'th')),
    el('tbody', {}, rows.map((r) => tr(cells(r.long, r.agg)))),
    el('tfoot', {}, tr(cells('Total', total))),
  );
}

/* =========================================================
   10. Export / Import (JSON)
   ========================================================= */

function exportData() {
  const payload = {
    app: 'orga-pro-perso',
    version: DATA_VERSION,
    exportedAt: new Date().toISOString(),
    tasks: state.tasks,
    settings: state.settings,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  clickLink(url, `orga-pro-perso-${todayISO()}.json`);
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  toast(`${state.tasks.length} tâche(s) exportée(s).`);
}

/** Lit un fichier de sauvegarde ; accepte aussi un simple tableau de tâches. */
function parseBackup(text) {
  const data = JSON.parse(text);
  const list = Array.isArray(data) ? data : data && Array.isArray(data.tasks) ? data.tasks : null;
  if (!list) throw new Error('format');
  return {
    tasks: list.map(normalizeTask).filter(Boolean),
    settings: !Array.isArray(data) && data.settings && typeof data.settings === 'object' ? data.settings : null,
    exportedAt: data.exportedAt || null,
  };
}

/** Applique une sauvegarde : 'merge' (fusion par identifiant) ou 'replace'. */
function applyBackup(backup, mode) {
  if (mode === 'replace') {
    state.tasks = backup.tasks;
    state.settings = backup.settings || {};
  } else {
    const byId = new Map(state.tasks.map((t) => [t.id, t]));
    for (const t of backup.tasks) byId.set(t.id, t);
    state.tasks = [...byId.values()];
    if (backup.settings) state.settings = { ...state.settings, ...backup.settings };
  }
  ensureSingleTimer();
  save();
}

async function onImportFile(e) {
  const file = e.target.files[0];
  e.target.value = ''; // permet de réimporter le même fichier
  if (!file) return;
  let backup;
  try {
    backup = parseBackup(await file.text());
  } catch {
    toast('Fichier non reconnu : choisissez une sauvegarde JSON exportée par l\'application.');
    return;
  }
  if (!backup.tasks.length) { toast('Aucune tâche valide dans ce fichier.'); return; }

  const when = backup.exportedAt ? ` (export du ${new Date(backup.exportedAt).toLocaleString('fr-FR')})` : '';
  $('#import-summary').textContent = `${backup.tasks.length} tâche(s) trouvée(s)${when}. Vous en avez actuellement ${state.tasks.length}.`;
  const dialog = $('#import-dialog');
  dialog.returnValue = '';
  dialog.onclose = () => {
    if (dialog.returnValue !== 'merge' && dialog.returnValue !== 'replace') return;
    applyBackup(backup, dialog.returnValue);
    render();
    toast(dialog.returnValue === 'merge' ? 'Sauvegarde fusionnée.' : 'Données remplacées par la sauvegarde.');
  };
  dialog.showModal();
}

/* =========================================================
   11. Navigation et démarrage
   ========================================================= */

function render() {
  ui.view = location.hash === '#bord' ? 'bord' : 'todo';
  $$('.tab').forEach((a) => a.classList.toggle('active', a.dataset.view === ui.view));
  $('#view-todo').hidden = ui.view !== 'todo';
  $('#view-bord').hidden = ui.view !== 'bord';
  if (ui.view === 'todo') renderTodo(); else renderDashboard();
}

function bindEvents() {
  window.addEventListener('hashchange', render);

  // To-do : mode, filtre, navigation
  $$('[data-todo-mode]').forEach((b) => b.addEventListener('click', () => {
    ui.todoMode = b.dataset.todoMode; saveUI(); render();
  }));
  $$('[data-filter]').forEach((b) => b.addEventListener('click', () => {
    ui.filter = b.dataset.filter; saveUI(); render();
  }));
  const stepTodo = (dir) => { ui.todoDate = addDays(ui.todoDate, dir * (ui.todoMode === 'day' ? 1 : 7)); render(); };
  $('#todo-prev').addEventListener('click', () => stepTodo(-1));
  $('#todo-next').addEventListener('click', () => stepTodo(1));
  $('#todo-today').addEventListener('click', () => { ui.todoDate = todayISO(); render(); });

  const board = $('#board');
  board.addEventListener('click', onBoardClick);
  board.addEventListener('dragstart', onDragStart);
  board.addEventListener('dragend', onDragEnd);
  board.addEventListener('dragover', onDragOver);
  board.addEventListener('drop', onDrop);

  // Tableau de bord : période et navigation
  $$('[data-dash-mode]').forEach((b) => b.addEventListener('click', () => {
    ui.dashMode = b.dataset.dashMode; saveUI(); render();
  }));
  const stepDash = (dir) => {
    ui.dashDate = ui.dashMode === 'week' ? addDays(ui.dashDate, dir * 7) : addMonths(ui.dashDate, dir);
    render();
  };
  $('#dash-prev').addEventListener('click', () => stepDash(-1));
  $('#dash-next').addEventListener('click', () => stepDash(1));
  $('#dash-today').addEventListener('click', () => { ui.dashDate = todayISO(); render(); });

  // Formulaire
  const form = $('#task-form');
  form.addEventListener('submit', onFormSubmit);
  form.nodate.addEventListener('change', () => { form.date.disabled = form.nodate.checked; });
  form.planned.addEventListener('input', () => form.planned.setCustomValidity(''));
  form.spent.addEventListener('input', () => form.spent.setCustomValidity(''));
  $('#btn-cancel').addEventListener('click', closeForm);
  $('#btn-delete').addEventListener('click', onDeleteClick);
  $('#task-dialog').addEventListener('close', () => { editingId = null; scheduleAfterSave = false; });

  // Sauvegarde
  $('#btn-export').addEventListener('click', exportData);
  $('#btn-import').addEventListener('click', () => $('#file-import').click());
  $('#file-import').addEventListener('change', onImportFile);

  // Données modifiées dans un autre onglet : on recharge
  window.addEventListener('storage', (e) => {
    if (e.key === STORAGE_KEY) { load(); render(); }
  });

  // Chrono : affichage à la seconde, tableau de bord toutes les 30 s
  setInterval(tick, 1000);
  setInterval(() => {
    if (ui.view === 'bord' && runningTask() && !$('#task-dialog').open) renderDashboard();
  }, 30000);
}

load();
bindEvents();
render();
