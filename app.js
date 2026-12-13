/* 연세중앙교회 남전도회 5그룹 — PWA 앱
 * 백엔드: Google Sheets + Apps Script v2.5.0 (이미 배포된 웹 앱)
 * 공개 JS 에는 앱 키(API_KEY)·Firebase 웹 구성값만 있습니다. 기관 코드·마스터 코드·
 * 서비스 계정 키는 넣지 않고, 입력한 값은 서버에서만 검증합니다.
 * 로그인: 기관 → 이름 → 숫자 4자리 비밀번호(처음 1234) → 서버가 세션 토큰 발급.
 */
'use strict';

/* ───────────── 설정 ───────────── */
const CONFIG = {
  API: 'https://script.google.com/macros/s/AKfycbwcy63TfpcEVlK-KbQySCiaLjPrIEJEmw5ua4N7iTi6jqsTcLjuvLs2XCLWDupSpb7V/exec',
  KEY: 'g5-2027-yunine',
  BIBLE: 'https://yhkim8862-create.github.io/52men-bible/',
  VERSION: '1.1.1',
  TIMEOUT: 25000,
  /* Firebase 프로젝트 g5-notice-pwa — 공개되어도 되는 웹 앱 구성값 */
  FIREBASE: {
    apiKey: 'AIzaSyBX4kLXDyDlXieYIAf4S9VMnzax0iZ_nFU',
    authDomain: 'g5-notice-pwa.firebaseapp.com',
    projectId: 'g5-notice-pwa',
    storageBucket: 'g5-notice-pwa.firebasestorage.app',
    messagingSenderId: '531749777987',
    appId: '1:531749777987:web:56a88a66173409a8eedaf6',
  },
  VAPID_KEY:
    'BPGrgtKfjOWWmTX-yQ6Ul9E5w6878zU5x13F48kmxhy4eHSnInks7YIIdGzC4HaVo49DrBoH-_l4xNldV_7EVvU',
};

const ALL = 'ALL';
const LEADER_DEPT = '5그룹';
const CATEGORIES = ['일반', '기도', '예배', '모임', '충성'];
const RSVP_CATEGORIES = ['기도', '예배', '모임', '충성'];
const ROLES = ['회장', '실장', '부회장', '차장', '총무', '서기', '부서기', '회계', '부회계', '전도부장', '섬김부장'];
const ROLE_GROUPS = [
  { key: 'head', label: '회장/실장', roles: ['회장', '실장'] },
  { key: 'vice', label: '부회장/차장', roles: ['부회장', '차장'] },
  { key: 'secretary', label: '총무', roles: ['총무'] },
  { key: 'clerk', label: '서기', roles: ['서기'] },
  { key: 'subclerk', label: '부서기', roles: ['부서기'] },
  { key: 'treasurer', label: '회계', roles: ['회계'] },
  { key: 'subtreasurer', label: '부회계', roles: ['부회계'] },
  { key: 'evangelism', label: '전도부장', roles: ['전도부장'] },
  { key: 'care', label: '섬김부장', roles: ['섬김부장'] },
];
const HEAD_ROLES = ['회장', '실장'];
const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

/* ───────────── 저장소 ───────────── */
const store = {
  get(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) { return fallback; }
  },
  set(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* 저장 공간 부족 등 */ }
  },
  del(key) {
    try { localStorage.removeItem(key); } catch (e) { /* noop */ }
  },
};

/* ───────────── 상태 ───────────── */
const S = {
  profile: store.get('g5.profile', null),       // { memberId, name, department, role, permission, token }
  admin: store.get('g5.admin', null),          // { code, session }
  roster: { members: [], departments: [], at: 0 },
  directory: [],                               // 로그인 전 기관 목록(이름만)
  hints: [],                                   // 이름 힌트
  hintQuery: '',
  content: store.get('g5.content', null),      // 마지막 성공 응답
  notices: [],
  schedule: [],
  tab: 'notices',
  filter: 'all',
  memberDept: '',
  memberQuery: '',
  showPast: false,
  offline: false,
  loading: false,
  loaded: false,
  gateDept: '',
  gateQuery: '',
  bibleLoaded: false,
  write: {
    category: '일반',
    title: '',
    body: '',
    pinned: false,
    mode: '',
    roles: [],
    dept: '',
    memberIds: [],       // 특정 인물 발송
    memberQuery: '',
    rsvp: null,       // null = 종류 기본값
  },
  records: null,
  recordsAt: 0,
  push: { supported: false, state: 'unknown', token: '', error: '' },
};

function sessionToken() {
  return (S.profile && S.profile.token) || '';
}

/* ───────────── 작은 도구 ───────────── */
const $ = (sel, root) => (root || document).querySelector(sel);
const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

function esc(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function pad(n) { return String(n).padStart(2, '0'); }
function arr(value) { return Array.isArray(value) ? value : []; }
function uniq(list) { return Array.from(new Set(list)); }

function parseWhen(value) {
  const m = String(value || '').match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?/);
  if (!m) return null;
  const y = +m[1], mo = +m[2], d = +m[3];
  const hh = m[4] == null ? null : +m[4];
  const mm = m[5] == null ? 0 : +m[5];
  return { y, mo, d, hh, mm, date: new Date(y, mo - 1, d, hh || 0, mm) };
}

function dayDiff(date) {
  const today = new Date();
  const a = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const b = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.round((a - b) / 86400000);
}

function relativeTime(value) {
  const p = parseWhen(value);
  if (!p) return '';
  const diff = dayDiff(p.date);
  const time = p.hh == null ? '' : ` ${pad(p.hh)}:${pad(p.mm)}`;
  if (diff === 0) return '오늘' + time;
  if (diff === -1) return '어제' + time;
  if (diff > -7 && diff < 0) return `${-diff}일 전`;
  return `${p.mo}월 ${p.d}일` + time;
}

function stampText(ms) {
  const d = new Date(ms);
  return `${d.getMonth() + 1}월 ${d.getDate()}일 ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function scheduleDate(value) {
  const p = parseWhen(value);
  if (!p) return null;
  return {
    month: p.mo, day: p.d, weekday: WEEKDAYS[p.date.getDay()],
    time: p.hh == null ? '' : `${pad(p.hh)}:${pad(p.mm)}`,
    diff: dayDiff(p.date), date: p.date,
  };
}

function roleOrder(role) {
  const i = ROLES.indexOf(role);
  return i < 0 ? (role === '그룹장' ? -1 : 99) : i;
}

function deptShort(dept) { return dept === LEADER_DEPT ? '5그룹' : dept; }

function permissionLabel(permission) {
  if (permission === 'GROUP_LEADER') return '5그룹장';
  if (permission === 'DEPT_ADMIN') return '기관 임원';
  if (permission === 'MASTER') return '마스터';
  return '회원';
}

function rolesLabel(roles) {
  const list = uniq(arr(roles));
  if (!list.length) return '';
  if (list.length === ROLES.length) return '임원 전체';
  if (list.length === HEAD_ROLES.length && HEAD_ROLES.every((r) => list.includes(r))) return '기관장';
  const labels = [];
  ROLE_GROUPS.forEach((g) => { if (g.roles.every((r) => list.includes(r))) labels.push(g.label); });
  list.forEach((r) => { if (!ROLE_GROUPS.some((g) => g.roles.includes(r))) labels.push(r); });
  return uniq(labels).join(', ');
}

function targetLabel(targetDept, roles, memberIds) {
  const ids = uniq(arr(memberIds));
  if (ids.length) {
    const names = ids
      .map((id) => (arr(S.roster.members).find((m) => m.memberId === id) || {}).name || '')
      .filter(Boolean);
    const head = names.length
      ? `${names.slice(0, 2).join(', ')}${names.length > 2 ? ` 외 ${names.length - 2}명` : ''}`
      : `${ids.length}명 지정`;
    const scope = !targetDept || targetDept === ALL || targetDept === LEADER_DEPT ? '' : `${targetDept} · `;
    return `${scope}👤 ${head}`;
  }
  const list = uniq(arr(roles));
  const isAll = !targetDept || targetDept === ALL || targetDept === LEADER_DEPT;
  if (!list.length) return isAll ? '5그룹 전체' : `${targetDept} · 전체`;
  return `${isAll ? '5그룹' : targetDept} · ${rolesLabel(list)}`;
}

function isManager() {
  return Boolean(S.admin && S.admin.session && S.admin.session.permission !== 'MEMBER');
}

function isLeader() {
  const p = S.admin && S.admin.session && S.admin.session.permission;
  return p === 'GROUP_LEADER' || p === 'MASTER';
}

/** 서버가 알려 준 관리자 권한(직분 자동 / 코드)을 상태·배지에 바로 반영합니다. */
function applyManager(manager, member) {
  if (manager && manager.isManager) {
    const keptCode = S.admin && S.admin.code ? S.admin.code : '';
    S.admin = {
      code: keptCode,
      auto: !keptCode,
      session: {
        memberId: (member && member.memberId) || '',
        name: (member && member.name) || manager.name || '',
        department: manager.department || (member && member.department) || '',
        role: (member && member.role) || manager.role || '',
        permission: manager.permission || 'MEMBER',
      },
    };
    store.set('g5.admin', S.admin);
  } else if (S.admin && S.admin.auto) {
    S.admin = null;
    store.del('g5.admin');
  }
}

/* ───────────── API ───────────── */
async function readJson(res) {
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); } catch (e) {
    throw new Error('서버 응답을 읽지 못했습니다. 잠시 뒤 다시 시도해 주세요.');
  }
  if (!data || data.ok === false) {
    const err = new Error((data && data.message) || '요청을 처리하지 못했습니다.');
    if (data) {
      err.needId = Boolean(data.needId);
      err.locked = Boolean(data.locked);
      err.expired = Boolean(data.expired);
      err.needLogin = Boolean(data.needLogin);
    }
    if (data && (data.expired || data.needLogin) && sessionToken() && data.action !== 'memberLogin') {
      setTimeout(onSessionLost, 0);
    }
    throw err;
  }
  return data;
}

function onSessionLost() {
  S.profile = null;
  S.admin = null;
  S.roster = { members: [], departments: S.roster.departments || [], at: 0 };
  S.notices = [];
  S.schedule = [];
  S.content = null;
  store.del('g5.profile');
  store.del('g5.admin');
  store.del('g5.content');
  applyChrome();
  setTab('notices');
  openGate('');
  toast('로그인이 만료되었습니다. 다시 로그인해 주세요', 'error');
}

function withTimeout(promise) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), CONFIG.TIMEOUT);
  return { signal: ctrl.signal, done: () => clearTimeout(timer) };
}

async function apiGet(params) {
  const url = new URL(CONFIG.API);
  const all = Object.assign({ key: CONFIG.KEY }, params);
  Object.keys(all).forEach((k) => {
    if (all[k] !== undefined && all[k] !== null) url.searchParams.set(k, String(all[k]));
  });
  const t = withTimeout();
  try {
    const res = await fetch(url.toString(), { method: 'GET', redirect: 'follow', cache: 'no-store', signal: t.signal });
    return await readJson(res);
  } finally { t.done(); }
}

async function apiPost(payload) {
  const t = withTimeout();
  try {
    const res = await fetch(CONFIG.API, {
      method: 'POST',
      redirect: 'follow',
      cache: 'no-store',
      signal: t.signal,
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(Object.assign({ key: CONFIG.KEY }, payload)),
    });
    return await readJson(res);
  } finally { t.done(); }
}

/** 관리자 기능 요청 본문 — 세션 토큰(직분 자동) + 입력한 기관 코드가 있으면 함께 보냅니다. */
function adminBody(extra) {
  const body = Object.assign({}, extra);
  const token = sessionToken();
  if (token) body.token = token;
  if (S.admin && S.admin.code) body.adminCode = S.admin.code;
  return body;
}

/* ───────────── 데이터 불러오기 ───────────── */
async function loadDirectory() {
  try {
    const data = await apiGet({ action: 'directory' });
    S.directory = arr(data.departments).map((d) => (typeof d === 'string'
      ? { department: d, members: 0 }
      : { department: String(d.department || ''), members: Number(d.members || 0) }))
      .filter((d) => d.department);
    S.roster.departments = S.directory.map((d) => d.department);
    return true;
  } catch (e) {
    return false;
  }
}

async function loadRoster() {
  if (!sessionToken()) return false;
  try {
    const data = await apiGet({ action: 'roster', token: sessionToken() });
    S.roster = {
      members: arr(data.members).map((m) => ({
        memberId: String(m.memberId || ''),
        name: String(m.name || ''),
        department: String(m.department || ''),
        role: String(m.role || ''),
        permission: String(m.permission || 'MEMBER'),
      })),
      departments: arr(data.departments).map(String),
      at: Date.now(),
      version: data.version || '',
    };
    return true;
  } catch (e) {
    if (arr(S.roster.members).length) return true;
    return false;
  }
}

async function loadContent(opts) {
  if (!S.profile || !sessionToken()) return false;
  const force = opts && opts.force;
  const base = { token: sessionToken() };
  S.loading = true;
  renderNotices();
  try {
    const data = await apiPost(adminBody({ action: 'list' }));
    S.notices = arr(data.notices).map(normalizeNotice);
    S.schedule = arr(data.schedule);
    S.content = { notices: S.notices, schedule: S.schedule, at: Date.now() };
    S.offline = false;
    S.loaded = true;
    store.set('g5.content', S.content);
    renderNotices();
    renderSchedule();
    return true;
  } catch (e) {
    const cached = S.content || store.get('g5.content', null);
    if (cached) {
      S.notices = arr(cached.notices).map(normalizeNotice);
      S.schedule = arr(cached.schedule);
      S.offline = true;
      S.loaded = true;
      renderNotices();
      renderSchedule();
      toast('연결이 안 되어 마지막 저장본을 보여 줍니다');
    } else {
      renderNotices(true);
      toast(e.message || '공지를 불러오지 못했습니다', 'error');
    }
    return false;
  } finally {
    S.loading = false;
    renderNotices();
  }
}

function normalizeNotice(n) {
  return {
    id: String(n.id || ''),
    title: String(n.title || ''),
    body: String(n.body || ''),
    category: String(n.category || '일반'),
    pinned: Boolean(n.pinned),
    author: String(n.author || ''),
    authorId: String(n.authorId || ''),
    authorRole: String(n.authorRole || ''),
    authorDept: String(n.authorDept || ''),
    targetDept: String(n.targetDept || ALL),
    targetRoles: arr(n.targetRoles).map(String),
    targetMemberIds: arr(n.targetMemberIds).map(String),
    rsvpEnabled: Boolean(n.rsvpEnabled),
    createdAt: String(n.createdAt || ''),
    myRsvp: n.myRsvp && n.myRsvp.status
      ? { status: String(n.myRsvp.status), memo: String(n.myRsvp.memo || '') }
      : null,
  };
}

/* ───────────── 화면 전환 ───────────── */
function setTab(tab) {
  S.tab = tab;
  $$('.view').forEach((v) => { v.hidden = v.dataset.view !== tab; });
  $$('#tabbar button').forEach((b) => {
    const on = b.dataset.tab === tab;
    b.classList.toggle('active', on);
    if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
  if (tab === 'bible') loadBible();
  if (tab === 'members') { renderMembers(); if (isManager()) loadRoster().then(renderMembers); }
  if (tab === 'admin') { renderAdmin(); if (isManager() && !arr(S.roster.members).length) loadRoster().then(() => { writeRendered = false; renderAdmin(); }); }
  window.scrollTo({ top: 0, behavior: 'auto' });
}

function applyChrome() {
  const name = S.profile ? S.profile.name : '';
  const face = $('#badgeFace');
  face.textContent = name ? name.slice(0, 1) : '?';
  face.classList.toggle('empty', !name);
  $('#profileBadge').setAttribute('aria-label', name ? `${name} · 내 소속·설정` : '내 소속 설정');

  const manager = isManager();
  $('#adminDot').hidden = !manager;
  $('#tabMembers').hidden = !manager;
  $('#tabAdmin').hidden = !manager;
  if (!manager && (S.tab === 'members' || S.tab === 'admin')) setTab('notices');
  $('#memberScope').textContent = manager
    ? (isLeader() ? '14개 기관 전체' : (S.admin.session.department || ''))
    : '';
}

async function openApp(firstTime) {
  $('#gate').hidden = true;
  applyChrome();
  if (!firstTime) return;
  await loadContent({ force: true });
  if (isManager() && !arr(S.roster.members).length) {
    await loadRoster();
    if (S.tab === 'members') renderMembers();
    if (S.tab === 'admin') renderAdmin();
  }
}

function openGate(dept) {
  S.gateDept = dept === undefined
    ? (S.profile && S.profile.department) || ''
    : dept;
  S.gateQuery = '';
  $('#gate').hidden = false;
  renderGate();
}

/* ───────────── 로그인(기관 → 이름 → 비밀번호) ───────────── */
function gateDepartments() {
  return S.directory.map((d) => d.department).filter(Boolean);
}

function renderGate() {
  const gate = $('#gate');
  if (gate.hidden) return;
  const depts = gateDepartments();
  const step1 = $('#gateDeptStep');
  const step2 = $('#gateNameStep');
  const dept = S.gateDept;

  if (!dept) {
    step1.hidden = false;
    step2.hidden = true;
    $('#gateNote').textContent = '기관을 고르고 이름을 입력하면 비밀번호를 물어봅니다. 처음 비밀번호는 1234이고, 들어가면 바로 바꿀 수 있어요.';
    const box = $('#gateDepts');
    if (!depts.length) {
      box.innerHTML = '<p class="gate-note" style="grid-column:1/-1;text-align:center">기관 목록을 불러오는 중…</p>';
    } else {
      box.innerHTML = depts.map((d) => {
        const label = d === LEADER_DEPT ? '5그룹장' : d;
        return `<button class="dept-cell${d === LEADER_DEPT ? ' leader' : ''}" data-dept="${esc(d)}">${esc(label)}</button>`;
      }).join('');
    }
    return;
  }

  step1.hidden = true;
  step2.hidden = false;
  $('#gateDeptName').textContent = dept === LEADER_DEPT ? '5그룹장' : dept;
  $('#gateNote').textContent = '이름을 입력하고 비밀번호(숫자 4자리)를 넣으면 들어갑니다.';

  const q = S.gateQuery.trim();
  const box = $('#gateNames');
  if (!q) {
    box.innerHTML = '<p class="gate-note" style="padding:16px;text-align:center">이름을 입력하면 명단에서 찾아 드립니다.</p>';
    return;
  }
  if (S.hintQuery !== q) {
    box.innerHTML = '<p class="gate-note" style="padding:16px;text-align:center">찾는 중…</p>';
    return;
  }
  const names = arr(S.hints);
  box.innerHTML = names.length
    ? names.map((name) => `
      <button class="name-item" data-name="${esc(name)}">
        <span>${esc(name)}</span>
        <small>비밀번호 입력</small>
      </button>`).join('')
    : `<p class="gate-note" style="padding:12px 16px;text-align:center">'${esc(q)}' 이름을 찾지 못했습니다.</p>
       <button class="name-item" data-name="${esc(q)}"><span>${esc(q)}</span><small>이 이름으로 계속</small></button>`;
}

let hintTimer = null;
function scheduleHints() {
  clearTimeout(hintTimer);
  const dept = S.gateDept;
  const q = S.gateQuery.trim();
  if (!dept || !q) { S.hints = []; S.hintQuery = q; renderGate(); return; }
  hintTimer = setTimeout(async () => {
    try {
      const data = await apiGet({ action: 'nameHints', department: dept, q });
      if (S.gateDept !== dept || S.gateQuery.trim() !== q) return;
      S.hints = arr(data.names).map(String);
      S.hintQuery = q;
    } catch (e) {
      S.hints = [];
      S.hintQuery = q;
    }
    renderGate();
  }, 220);
}

function openLoginSheet(name) {
  const dept = S.gateDept;
  if (!dept || !name) return;
  openSheet(`
    <h2 id="sheetTitle">${esc(name)}</h2>
    <p class="sheet-sub">${esc(dept === LEADER_DEPT ? '5그룹장' : dept)} · 숫자 4자리 비밀번호</p>
    <div class="field">
      <label for="loginPw">비밀번호</label>
      <input class="pin" type="password" id="loginPw" inputmode="numeric" maxlength="4" pattern="[0-9]{4}" autocomplete="off" placeholder="숫자 4자리">
      <div class="hint">처음 비밀번호는 <b>1234</b> 입니다. 들어가면 새 비밀번호로 바꿀 수 있어요.</div>
    </div>
    <div class="field" id="loginIdField" hidden>
      <label for="loginId">교적ID</label>
      <input type="text" id="loginId" inputmode="numeric" autocomplete="off" placeholder="같은 이름이 여러 명일 때 입력">
    </div>
    <div class="sheet-actions">
      <button class="primary-btn" id="loginBtn">들어가기</button>
    </div>
  `, {
    onOpen: () => {
      const pw = $('#loginPw');
      pw.focus();
      pw.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); doLogin(name); }
      });
      pw.addEventListener('input', () => {
        pw.value = pw.value.replace(/\D/g, '').slice(0, 4);
      });
      $('#loginBtn').addEventListener('click', () => doLogin(name));
    },
  });
}

async function doLogin(name) {
  const dept = S.gateDept;
  const pwEl = $('#loginPw');
  const idEl = $('#loginId');
  const btn = $('#loginBtn');
  const password = pwEl ? pwEl.value.trim() : '';
  if (!/^\d{4}$/.test(password)) { toast('비밀번호는 숫자 4자리입니다', 'error'); if (pwEl) pwEl.focus(); return; }
  const payload = { action: 'memberLogin', department: dept, name, password };
  if (idEl && idEl.value.trim()) payload.memberId = idEl.value.trim();
  payload.device = String(navigator.userAgent || '').slice(0, 100);
  if (btn) btn.disabled = true;
  try {
    const res = await apiPost(payload);
    S.profile = Object.assign({}, res.member, { token: res.token, mustChangePw: Boolean(res.mustChangePw) });
    store.set('g5.profile', S.profile);
    store.del('g5.roster');
    store.del('g5.content');
    S.content = null;
    S.notices = [];
    S.schedule = [];
    S.gateDept = '';
    S.gateQuery = '';
    S.hints = [];
    // 회장·실장·5그룹장은 코드 없이 관리자 권한이 바로 열립니다.
    S.admin = null;
    store.del('g5.admin');
    applyManager(res.manager, res.member);
    closeSheet();
    await openApp(true);
    toast(
      res.manager && res.manager.isManager
        ? `${res.member.name}님 환영합니다 · ${permissionLabel(res.manager.permission)} 권한이 열렸습니다`
        : `${res.member.department === LEADER_DEPT ? '5그룹장' : res.member.department} · ${res.member.name}님 환영합니다`
    );
    if (res.mustChangePw) openChangePasswordSheet({ forced: true });
  } catch (e) {
    if (btn) btn.disabled = false;
    if (e && e.needId) {
      const field = $('#loginIdField');
      if (field) field.hidden = false;
      if (idEl) idEl.focus();
    }
    if (pwEl) pwEl.select();
    toast(e.message || '로그인하지 못했습니다', 'error');
  }
}

/* ───────────── 비밀번호 변경 / 초기화 ───────────── */
function openChangePasswordSheet(opts) {
  const forced = Boolean(opts && opts.forced);
  openSheet(`
    <h2 id="sheetTitle">${forced ? '새 비밀번호를 정해 주세요' : '비밀번호 변경'}</h2>
    <p class="sheet-sub">숫자 4자리로 정합니다. 잊으면 기관 임원이 1234로 초기화할 수 있어요.</p>
    <div class="field">
      <label for="pwNow">지금 비밀번호</label>
      <input class="pin" type="password" id="pwNow" inputmode="numeric" maxlength="4" pattern="[0-9]{4}" autocomplete="off" placeholder="숫자 4자리">
    </div>
    <div class="field">
      <label for="pwNew">새 비밀번호</label>
      <input class="pin" type="password" id="pwNew" inputmode="numeric" maxlength="4" pattern="[0-9]{4}" autocomplete="off" placeholder="새 비밀번호">
    </div>
    <div class="field">
      <label for="pwNew2">새 비밀번호 한 번 더</label>
      <input class="pin" type="password" id="pwNew2" inputmode="numeric" maxlength="4" pattern="[0-9]{4}" autocomplete="off" placeholder="한 번 더">
    </div>
    <div class="sheet-actions">
      <button class="primary-btn" id="pwSave">저장</button>
      ${forced ? '' : '<button class="ghost-wide" id="pwCancel">나중에</button>'}
    </div>
  `, {
    onOpen: () => {
      ['#pwNow', '#pwNew', '#pwNew2'].forEach((sel) => {
        const el = $(sel);
        if (el) el.addEventListener('input', () => { el.value = el.value.replace(/\D/g, '').slice(0, 4); });
      });
      const now = $('#pwNow');
      if (now) now.focus();
      $('#pwSave').addEventListener('click', saveNewPassword);
      const cancel = $('#pwCancel');
      if (cancel) cancel.addEventListener('click', closeSheet);
    },
  });
}

async function saveNewPassword() {
  const current = ($('#pwNow') || {}).value || '';
  const next = ($('#pwNew') || {}).value || '';
  const again = ($('#pwNew2') || {}).value || '';
  if (!/^\d{4}$/.test(current)) { toast('지금 비밀번호(4자리)를 넣어 주세요', 'error'); return; }
  if (!/^\d{4}$/.test(next)) { toast('새 비밀번호는 숫자 4자리입니다', 'error'); return; }
  if (next !== again) { toast('새 비밀번호가 서로 다릅니다', 'error'); return; }
  const btn = $('#pwSave');
  if (btn) btn.disabled = true;
  try {
    await apiPost({
      action: 'changePassword',
      token: sessionToken(),
      currentPassword: current,
      newPassword: next,
    });
    if (S.profile) {
      S.profile.mustChangePw = false;
      store.set('g5.profile', S.profile);
    }
    closeSheet();
    toast('비밀번호를 바꿨습니다');
  } catch (e) {
    if (btn) btn.disabled = false;
    toast(e.message || '비밀번호를 바꾸지 못했습니다', 'error');
  }
}

/* ───────────── 공지 ───────────── */
function filterOptions() {
  const dept = S.profile ? S.profile.department : '';
  const opts = [{ key: 'all', label: '전체' }, { key: 'group', label: '5그룹 전체' }];
  if (dept && dept !== LEADER_DEPT) opts.push({ key: dept, label: deptShort(dept) });
  return opts;
}

function noticesForFilter() {
  const f = S.filter;
  if (f === 'all') return S.notices;
  if (f === 'group') return S.notices.filter((n) => !n.targetDept || n.targetDept === ALL || n.targetDept === LEADER_DEPT);
  return S.notices.filter((n) => n.targetDept === f);
}

function renderNotices(errorOnly) {
  const chips = $('#noticeFilters');
  const list = $('#noticeList');
  const opts = filterOptions();
  if (!opts.some((o) => o.key === S.filter)) S.filter = 'all';

  chips.innerHTML = opts.map((o) => {
    const count = o.key === 'all' ? S.notices.length
      : noticesForFilterFor(o.key).length;
    return `<button class="chip${S.filter === o.key ? ' active' : ''}" data-filter="${esc(o.key)}" role="tab" aria-selected="${S.filter === o.key}">${esc(o.label)}<span class="cnt">${count}</span></button>`;
  }).join('');

  if (errorOnly) {
    list.innerHTML = emptyState('📡', '공지를 불러오지 못했습니다', '연결을 확인하고 ↻ 를 눌러 주세요.');
    return;
  }
  if (S.loading && !S.loaded) {
    list.innerHTML = '<div class="skeleton"></div><div class="skeleton"></div><div class="skeleton"></div>';
    return;
  }
  const rows = noticesForFilter();
  if (!rows.length) {
    list.innerHTML = emptyState('📢', '아직 공지가 없습니다', S.filter === 'all' ? '새 공지가 올라오면 여기에 보입니다.' : '이 범위의 공지는 아직 없습니다.');
    return;
  }
  const note = S.offline && S.content && S.content.at
    ? `<div class="offline-note">오프라인 저장본 · ${esc(stampText(S.content.at))} 기준</div>`
    : '';
  list.innerHTML = note + rows.map(noticeCard).join('');
}

function noticesForFilterFor(key) {
  if (key === 'all') return S.notices;
  if (key === 'group') return S.notices.filter((n) => !n.targetDept || n.targetDept === ALL || n.targetDept === LEADER_DEPT);
  return S.notices.filter((n) => n.targetDept === key);
}

function noticeCard(n) {
  const mine = S.profile && n.targetDept === S.profile.department;
  const tags = [
    `<span class="tag cat-${esc(n.category)}">${esc(n.category)}</span>`,
    n.pinned ? '<span class="tag pin">필독</span>' : '',
    mine ? '<span class="tag mine">내 기관</span>' : `<span class="tag target">${esc(targetLabel(n.targetDept, n.targetRoles, n.targetMemberIds))}</span>`,
  ].filter(Boolean).join('');

  const me = n.myRsvp;
  const rsvp = n.rsvpEnabled ? `
    <div class="rsvp-row" data-rsvp-for="${esc(n.id)}">
      <span class="rsvp-label">참석 회신</span>
      <button class="rsvp-btn attend${me && me.status === '참석' ? ' active' : ''}" data-rsvp="참석" data-id="${esc(n.id)}">✅ 참석</button>
      <button class="rsvp-btn absent${me && me.status === '불참' ? ' active' : ''}" data-rsvp="불참" data-id="${esc(n.id)}">❌ 불참</button>
    </div>` : '';

  return `
    <div class="card${n.pinned ? ' pinned' : ''}" role="button" tabindex="0" data-notice="${esc(n.id)}">
      <div class="card-top">${tags}</div>
      <h3>${esc(n.title)}</h3>
      <p class="preview">${esc(n.body)}</p>
      <div class="meta">
        <span>${esc(n.author || '5그룹')}</span><span class="dot"></span>
        <span>${esc(relativeTime(n.createdAt))}</span>
        ${me ? `<span class="dot"></span><span class="rsvp-me">내 회신 <b>${esc(me.status)}</b></span>` : ''}
      </div>
      ${rsvp}
    </div>`;
}

async function submitRsvp(noticeId, status, memo) {
  if (!S.profile) { openGate(); return; }
  const notice = S.notices.find((n) => n.id === noticeId);
  if (!notice) return;
  const before = notice.myRsvp ? Object.assign({}, notice.myRsvp) : null;
  const nextMemo = memo !== undefined ? memo : (before ? before.memo : '');
  notice.myRsvp = { status, memo: nextMemo };
  renderNotices();
  const sheetOpen = !$('#sheetBackdrop').hidden;
  if (sheetOpen) renderNoticeSheet(notice);
  try {
    const res = await apiPost({
      action: 'submitRsvp',
      token: sessionToken(),
      noticeId,
      status,
      memo: nextMemo,
    });
    notice.myRsvp = { status: res.response.status, memo: res.response.memo || '' };
    toast(status === '참석' ? '참석으로 남겼습니다' : '불참으로 남겼습니다');
    renderNotices();
    if (sheetOpen) renderNoticeSheet(notice);
  } catch (e) {
    notice.myRsvp = before;
    renderNotices();
    if (sheetOpen) renderNoticeSheet(notice);
    toast(e.message || '회신을 저장하지 못했습니다', 'error');
  }
}

/* ───────────── 공지 상세 시트 ───────────── */
function openSheet(html, opts) {
  const backdrop = $('#sheetBackdrop');
  $('#sheetBody').innerHTML = html;
  backdrop.hidden = false;
  document.body.style.overflow = 'hidden';
  $('#sheet').scrollTop = 0;
  if (opts && opts.onOpen) opts.onOpen();
}

function closeSheet() {
  $('#sheetBackdrop').hidden = true;
  $('#sheetBody').innerHTML = '';
  document.body.style.overflow = '';
}

function renderNoticeSheet(n) {
  const me = n.myRsvp;
  const canManage = isManager() && (
    isLeader() ||
    (S.admin.session.permission === 'DEPT_ADMIN' && n.targetDept === S.admin.session.department)
  );
  const lede = [
    `<span class="tag cat-${esc(n.category)}">${esc(n.category)}</span>`,
    n.pinned ? '<span class="tag pin">필독</span>' : '',
    `<span class="tag target">${esc(targetLabel(n.targetDept, n.targetRoles, n.targetMemberIds))}</span>`,
  ].filter(Boolean).join(' ');

  const rsvpPanel = n.rsvpEnabled ? `
    <div class="sheet-section">
      <h3>참석 회신</h3>
      <div class="rsvp-row" data-rsvp-for="${esc(n.id)}">
        <button class="rsvp-btn attend${me && me.status === '참석' ? ' active' : ''}" data-rsvp="참석" data-id="${esc(n.id)}">✅ 참석</button>
        <button class="rsvp-btn absent${me && me.status === '불참' ? ' active' : ''}" data-rsvp="불참" data-id="${esc(n.id)}">❌ 불참</button>
      </div>
      <div class="field" style="margin-top:10px">
        <textarea id="rsvpMemo" placeholder="메모 (선택) — 예: 저녁 식사 후 도착" maxlength="300">${esc(me ? me.memo : '')}</textarea>
        <div class="hint">참석/불참을 먼저 고르면 메모도 함께 저장됩니다.</div>
      </div>
      <button class="ghost-wide" id="rsvpMemoSave" ${me ? '' : 'disabled'}>메모 저장</button>
      <div id="rsvpSummary" class="sheet-section" style="border-top:0;padding-top:6px">
        <p class="hint">회신 현황을 불러오는 중…</p>
      </div>
    </div>` : '';

  const actions = canManage ? `
    <div class="sheet-section">
      <h3>관리</h3>
      <div class="opt-row">
        <button class="opt small" id="pinToggle">${n.pinned ? '필독 해제' : '필독으로 올리기'}</button>
        <button class="opt small" id="noticeDelete" style="color:#C2453F">삭제</button>
      </div>
    </div>` : '';

  openSheet(`
    <h2 id="sheetTitle">${esc(n.title)}</h2>
    <p class="sheet-sub">${lede} · ${esc(n.author || '5그룹')}${n.authorDept ? ' · ' + esc(n.authorDept) : ''} · ${esc(relativeTime(n.createdAt))}</p>
    <div class="sheet-body">${esc(n.body)}</div>
    ${rsvpPanel}
    ${actions}
  `, {
    onOpen: () => {
      if (n.rsvpEnabled) loadRsvpSummary(n.id, $('#rsvpSummary'));
      const memo = $('#rsvpMemoSave');
      if (memo) {
        memo.addEventListener('click', () => {
          const current = S.notices.find((x) => x.id === n.id);
          if (!current || !current.myRsvp) return;
          submitRsvp(n.id, current.myRsvp.status, $('#rsvpMemo').value.slice(0, 300));
        });
      }
      const pin = $('#pinToggle');
      if (pin) pin.addEventListener('click', () => togglePin(n));
      const del = $('#noticeDelete');
      if (del) del.addEventListener('click', () => deleteNotice(n));
    },
  });
}

async function togglePin(n) {
  try {
    await apiPost(adminBody({ action: 'setPinned', id: n.id, pinned: !n.pinned }));
    n.pinned = !n.pinned;
    toast(n.pinned ? '필독으로 올렸습니다' : '필독을 해제했습니다');
    renderNotices();
    renderNoticeSheet(n);
  } catch (e) { toast(e.message, 'error'); }
}

async function deleteNotice(n) {
  const ok = await confirmSheet({
    title: '공지를 삭제할까요?',
    message: `'${n.title}' 공지가 시트에서 지워집니다. 되돌릴 수 없습니다.`,
    confirmText: '삭제',
    danger: true,
  });
  if (!ok) return;
  try {
    await apiPost(adminBody({ action: 'deleteNotice', id: n.id }));
    S.notices = S.notices.filter((x) => x.id !== n.id);
    closeSheet();
    renderNotices();
    toast('공지를 삭제했습니다');
  } catch (e) { toast(e.message, 'error'); }
}

async function loadRsvpSummary(noticeId, el) {
  if (!el) return;
  try {
    const params = { action: 'getRsvpSummary', noticeId, token: sessionToken() };
    if (S.admin && S.admin.code) params.adminCode = S.admin.code;
    const data = await apiGet(params);
    el.innerHTML = summaryHtml(data, { full: true });
  } catch (e) {
    el.innerHTML = `<p class="hint">회신 현황을 불러오지 못했습니다. ${esc(e.message || '')}</p>`;
  }
}

function summaryHtml(sum, opts) {
  const counts = sum.counts || { attend: 0, absent: 0, pending: 0, total: 0 };
  const full = opts && opts.full;
  const depts = arr(sum.byDepartment);
  const maxTotal = Math.max.apply(null, [1].concat(depts.map((d) => d.total || 1)));

  const deptBars = depts.map((d) => {
    const a = Math.round((d.attend / maxTotal) * 100);
    const b = Math.round((d.absent / maxTotal) * 100);
    return `<div class="dept-bar">
      <span class="name">${esc(deptShort(d.department))}</span>
      <span class="bar"><i style="width:${a}%;background:#4CAF7D"></i><i style="width:${b}%;background:#E08B85"></i></span>
      <span class="num">참석 ${d.attend} · 불참 ${d.absent} · 미응답 ${d.pending}</span>
    </div>`;
  }).join('');

  const listOf = (rows, cls) => rows.length
    ? `<div class="person-chips">${rows.map((r) => `<span class="person-chip ${cls}">${esc(r.name)}</span>`).join('')}</div>`
    : '<p class="hint">없습니다.</p>';

  const responses = arr(sum.responses);
  const attend = responses.filter((r) => r.status === '참석');
  const absent = responses.filter((r) => r.status === '불참');
  const pending = arr(sum.pending);

  const memoLines = responses.filter((r) => r.memo)
    .map((r) => `<div class="memo-line"><b>${esc(r.name)}</b> ${esc(r.memo)}</div>`).join('');

  return `
    <div class="counts">
      <div class="count-box a"><b>${counts.attend}</b><span>참석</span></div>
      <div class="count-box b"><b>${counts.absent}</b><span>불참</span></div>
      <div class="count-box"><b>${counts.pending}</b><span>미응답</span></div>
    </div>
    <p class="hint">대상 ${counts.total}명 · ${esc(targetLabel(sum.targetDept, String(sum.targetRoles || '').split(',').filter(Boolean), String(sum.targetMemberIds || '').split(',').filter(Boolean)))}</p>
    ${full && deptBars ? `<div class="sheet-section"><h3>기관별</h3>${deptBars}</div>` : ''}
    ${full ? (sum.canSeeNames === false
      ? '<p class="hint">이름별 명단은 기관 임원에게만 보입니다.</p>'
      : `
      <div class="sheet-section"><h3>참석 ${attend.length}명</h3>${listOf(attend, 'a')}</div>
      <div class="sheet-section"><h3>불참 ${absent.length}명</h3>${listOf(absent, 'b')}</div>
      <div class="sheet-section"><h3>미응답 ${pending.length}명</h3>${listOf(pending, '')}</div>
      ${memoLines ? `<div class="sheet-section"><h3>메모</h3>${memoLines}</div>` : ''}
    `) : ''}`;
}

/* ───────────── 일정 ───────────── */
function renderSchedule() {
  const box = $('#scheduleList');
  const rows = arr(S.schedule).map((s) => ({ s, d: scheduleDate(s.date) })).filter((x) => x.d);
  const upcoming = rows.filter((x) => x.d.diff >= 0).sort((a, b) => a.d.diff - b.d.diff || a.d.date - b.d.date);
  const past = rows.filter((x) => x.d.diff < 0).sort((a, b) => b.d.date - a.d.date);

  if (!rows.length) {
    box.innerHTML = emptyState('📅', '등록된 일정이 없습니다', '시트의 일정 탭에 한 줄씩 추가하면 여기에 나옵니다.');
    return;
  }

  const cardOf = (x) => {
    const d = x.d;
    const badge = d.diff === 0 ? 'D-DAY' : d.diff > 0 ? `D-${d.diff}` : '지난 일정';
    return `<div class="card sched-item">
      <div class="sched-date"><span class="m">${d.month}월</span><span class="d">${d.day}</span><span class="w">${d.weekday}</span></div>
      <div class="sched-body">
        <h3>${esc(x.s.title)}</h3>
        <div class="when">${d.month}월 ${d.day}일 (${d.weekday})${d.time ? ' ' + d.time : ''}</div>
        ${x.s.location ? `<div class="where">📍 ${esc(x.s.location)}</div>` : ''}
        ${x.s.note ? `<div class="note">${esc(x.s.note)}</div>` : ''}
      </div>
      <span class="dday${d.diff < 0 ? ' past' : ''}">${badge}</span>
    </div>`;
  };

  let html = '';
  if (upcoming.length) {
    html += '<div class="sched-group-title">다가오는 일정</div>' + upcoming.map(cardOf).join('');
  }
  if (past.length) {
    html += `<button class="past-toggle" id="pastToggle">지난 일정 ${past.length}개 ${S.showPast ? '접기 ▴' : '보기 ▾'}</button>`;
    if (S.showPast) html += '<div class="stack" style="margin-top:8px">' + past.map(cardOf).join('') + '</div>';
  }
  box.innerHTML = html;
  const toggle = $('#pastToggle');
  if (toggle) toggle.addEventListener('click', () => { S.showPast = !S.showPast; renderSchedule(); });
}

/* ───────────── 성경읽기 ───────────── */
function loadBible() {
  if (S.bibleLoaded) return;
  S.bibleLoaded = true;
  const frame = $('#bibleFrame');
  const loading = $('#bibleLoading');
  frame.addEventListener('load', () => { loading.hidden = true; }, { once: true });
  frame.src = frame.dataset.src;
  setTimeout(() => {
    if (loading && !loading.hidden) loading.innerHTML = '<p style="text-align:center;padding:0 20px">불러오는 데 시간이 걸립니다.<br>오른쪽 위 ↗ 로 새 창에서 열 수 있어요.</p>';
  }, 8000);
}

/* ───────────── 회원관리 ───────────── */
function scopedDepartments() {
  if (!isManager()) return [];
  if (isLeader()) return arr(S.roster.departments).filter((d) => d !== LEADER_DEPT || true);
  return [S.admin.session.department];
}

function renderMembers() {
  if (!isManager()) return;
  const depts = isLeader()
    ? arr(S.roster.departments)
    : [S.admin.session.department];

  $('#memberScope').textContent = isLeader() ? '14개 기관 전체' : (S.admin.session.department || '');

  const chips = $('#memberDepts');
  chips.innerHTML = isLeader()
    ? [{ d: '', label: '전체' }].concat(depts.map((d) => ({ d, label: deptShort(d) })))
      .map((x) => `<button class="chip${S.memberDept === x.d ? ' active' : ''}" data-member-dept="${esc(x.d)}">${esc(x.label)}</button>`).join('')
    : '';

  const q = S.memberQuery.trim();
  const pool = arr(S.roster.members)
    .filter((m) => {
      if (isLeader()) return !S.memberDept || m.department === S.memberDept;
      return m.department === S.admin.session.department;
    })
    .filter((m) => !q || m.name.includes(q) || m.memberId.includes(q));

  const deptIndex = (d) => {
    const i = arr(S.roster.departments).indexOf(d);
    return i < 0 ? 99 : i;
  };
  pool.sort((a, b) => deptIndex(a.department) - deptIndex(b.department)
    || roleOrder(a.role) - roleOrder(b.role)
    || a.name.localeCompare(b.name, 'ko'));

  $('#memberCount').textContent = `${pool.length}명${q ? ` · '${q}' 검색` : ''}`;
  $('#memberList').innerHTML = pool.length
    ? pool.map((m) => `
      <button class="member-row" data-edit-member="${esc(m.memberId)}">
        <span class="member-face">${esc(m.name.slice(0, 1))}</span>
        <span class="member-main">
          <strong>${esc(m.name)}</strong>
          <small>${esc(m.department)} · 교적 ${esc(m.memberId)}</small>
        </span>
        <span class="role-badge${m.role && m.role !== '회원' ? '' : ' plain'}">${esc(m.role || '회원')}</span>
      </button>`).join('')
    : emptyState('👥', '해당하는 회원이 없습니다', '검색어나 기관을 바꿔 보세요.');
}

function openMemberEdit(memberId) {
  const m = arr(S.roster.members).find((x) => x.memberId === memberId);
  if (!m) return;
  const leader = isLeader();
  const roleOptions = ['', '그룹장'].concat(ROLES);
  const canEdit = leader || m.department === S.admin.session.department;

  openSheet(`
    <h2 id="sheetTitle">${esc(m.name)}</h2>
    <p class="sheet-sub">${esc(m.department)} · 교적 ${esc(m.memberId)}</p>
    ${canEdit ? `
      <div class="field"><label for="editName">이름</label><input type="text" id="editName" value="${esc(m.name)}" maxlength="20"></div>
      <div class="field"><label for="editRole">직분</label>
        <select id="editRole">${roleOptions.map((r) => `<option value="${esc(r)}"${(m.role || '') === r ? ' selected' : ''}>${esc(r || '없음')}</option>`).join('')}</select>
      </div>
      ${leader ? `<div class="field"><label for="editDept">기관</label>
        <select id="editDept">${arr(S.roster.departments).map((d) => `<option value="${esc(d)}"${m.department === d ? ' selected' : ''}>${esc(d === LEADER_DEPT ? '5그룹장' : d)}</option>`).join('')}</select>
        <div class="hint">기관을 옮기면 5그룹장만 할 수 있습니다.</div></div>` : ''}
      <div class="sheet-actions">
        <button class="primary-btn" id="memberSave">저장</button>
      </div>
      <div class="sheet-section">
        <h3>비밀번호</h3>
        <p class="hint" style="margin-bottom:8px">잊어버렸을 때 1234로 되돌립니다. 회원은 다음 로그인 때 새 비밀번호를 정하게 됩니다.</p>
        <button class="ghost-wide" id="memberResetPw">비밀번호 1234로 초기화</button>
      </div>` : '<p class="hint">다른 기관 회원은 수정할 수 없습니다.</p>'}
  `, {
    onOpen: () => {
      const resetPw = $('#memberResetPw');
      if (resetPw) resetPw.addEventListener('click', async () => {
        const ok = await confirmSheet({
          title: `${m.name}님 비밀번호를 1234로 되돌릴까요?`,
          message: '지금 쓰던 비밀번호는 없어지고, 로그인 상태도 끊깁니다.',
          confirmText: '초기화',
        });
        if (!ok) return;
        resetPw.disabled = true;
        try {
          await apiPost(adminBody({ action: 'resetMemberPassword', memberId: m.memberId }));
          toast(`${m.name}님 비밀번호를 1234로 초기화했습니다`);
          resetPw.disabled = false;
        } catch (e) {
          resetPw.disabled = false;
          toast(e.message || '초기화하지 못했습니다', 'error');
        }
      });
      const save = $('#memberSave');
      if (!save) return;
      save.addEventListener('click', async () => {
        const payload = adminBody({
          action: 'updateMember',
          memberId: m.memberId,
          name: $('#editName').value.trim(),
          role: $('#editRole').value,
        });
        if (leader && $('#editDept')) payload.department = $('#editDept').value;
        if (!payload.name) { toast('이름을 비울 수 없습니다', 'error'); return; }
        save.disabled = true;
        try {
          const res = await apiPost(payload);
          const target = arr(S.roster.members).find((x) => x.memberId === m.memberId);
          if (target && res.member) {
            target.name = res.member.name;
            target.role = res.member.role;
            target.department = res.member.department;
          }
          if (S.profile && S.profile.memberId === m.memberId && res.member) {
            S.profile.name = res.member.name;
            S.profile.role = res.member.role;
            S.profile.department = res.member.department;
            store.set('g5.profile', S.profile);
            applyChrome();
          }
          closeSheet();
          renderMembers();
          toast('회원 정보를 저장했습니다');
        } catch (e) {
          save.disabled = false;
          toast(e.message || '저장하지 못했습니다', 'error');
        }
      });
    },
  });
}

/* ───────────── 관리: 공지 발송 ───────────── */
function defaultMode() {
  return isLeader() ? 'all' : 'deptAll';
}

function writeTarget() {
  const w = S.write;
  const deptAdmin = !isLeader();
  const adminDept = S.admin && S.admin.session ? S.admin.session.department : '';
  if (w.mode === 'people') {
    return {
      targetDept: deptAdmin ? adminDept : ALL,
      roles: [],
      memberIds: w.memberIds.slice(),
    };
  }
  if (deptAdmin) {
    return {
      targetDept: adminDept,
      roles: w.mode === 'deptRoles' ? w.roles : [],
      memberIds: [],
    };
  }
  if (w.mode === 'all') return { targetDept: ALL, roles: [], memberIds: [] };
  if (w.mode === 'heads') return { targetDept: ALL, roles: HEAD_ROLES.slice(), memberIds: [] };
  if (w.mode === 'roles') return { targetDept: ALL, roles: w.roles, memberIds: [] };
  if (w.mode === 'dept') return { targetDept: w.dept || '', roles: w.mode === 'deptRoles' ? w.roles : [], memberIds: [] };
  return { targetDept: ALL, roles: [], memberIds: [] };
}

function estimateAudience(targetDept, roles, memberIds) {
  const ids = arr(memberIds);
  if (ids.length) return uniq(ids).length;
  return arr(S.roster.members).filter((m) => {
    if (targetDept && targetDept !== ALL && m.department !== targetDept) return false;
    if (roles.length && !roles.includes(m.role)) return false;
    return true;
  }).length;
}

function renderAdmin() {
  if (!isManager()) return;
  if (!S.write.mode) {
    S.write.mode = defaultMode();
    if (isLeader()) S.write.dept = '';
  }
  const deptModes = ['deptAll', 'deptRoles', 'people'];
  if (!isLeader() && !deptModes.includes(S.write.mode)) S.write.mode = 'deptAll';
  if (isLeader() && (S.write.mode === 'deptAll' || S.write.mode === 'deptRoles')) S.write.mode = 'all';
  $('#adminTabs').querySelectorAll('button').forEach((b) => {
    b.classList.toggle('active', b.dataset.adminTab === adminTab);
    b.setAttribute('aria-selected', String(b.dataset.adminTab === adminTab));
  });
  $('#adminWrite').hidden = adminTab !== 'write';
  $('#adminRecords').hidden = adminTab !== 'records';
  if (!writeRendered) renderWrite();
  if (adminTab === 'records') loadRecords();
  updateWriteDynamic();
}

let adminTab = 'write';
let writeRendered = false;

function renderWrite() {
  const leader = isLeader();
  const adminDept = S.admin.session.department;
  const modes = leader
    ? [['all', '5그룹 전체'], ['heads', '기관장만'], ['roles', '직분별'], ['dept', '특정 기관'], ['people', '👤 특정 인물만']]
    : [['deptAll', `${adminDept} 전체`], ['deptRoles', `${adminDept} 직분별`], ['people', '👤 특정 인물만']];

  $('#adminWrite').innerHTML = `
    <div class="panel">
      <p class="panel-title">새 공지 <span style="font-weight:600;color:#98A6BA;font-size:11px">${esc(permissionLabel(S.admin.session.permission))} · ${esc(S.admin.session.name)}</span></p>
      <div class="field">
        <label>종류</label>
        <div class="opt-row" id="catRow">
          ${CATEGORIES.map((c) => `<button class="opt small${S.write.category === c ? ' active' : ''}" data-cat="${esc(c)}">${esc(c)}</button>`).join('')}
        </div>
        <div class="hint">기도·예배·모임·충성은 참석 회신이 기본으로 열립니다.</div>
      </div>
      <div class="field">
        <label for="noticeTitle">제목 <span class="counter" id="titleCount">0/100</span></label>
        <input type="text" id="noticeTitle" maxlength="100" placeholder="예: 12월 5그룹 월례회 안내">
      </div>
      <div class="field">
        <label for="noticeBody">내용 <span class="counter" id="bodyCount">0/5000</span></label>
        <textarea id="noticeBody" maxlength="5000" placeholder="일시·장소·준비물을 적어 주세요."></textarea>
      </div>
      <div class="field">
        <div class="switch-row">
          <div class="switch-copy"><strong>필독으로 올리기</strong><small>목록 맨 위에 고정되고 '필독' 배지가 붙습니다.</small></div>
          <button class="switch${S.write.pinned ? ' on' : ''}" id="pinSwitch" role="switch" aria-checked="${S.write.pinned}" aria-label="필독으로 올리기"></button>
        </div>
      </div>
    </div>

    <div class="panel" id="targetPanel">
      <p class="panel-title">발송 대상</p>
      <div class="field">
        <div class="opt-row" id="modeRow">
          ${modes.map(([k, l]) => `<button class="opt${S.write.mode === k ? ' active' : ''}" data-mode="${k}">${esc(l)}</button>`).join('')}
        </div>
      </div>
      <div id="targetDetail"></div>
      <div class="estimate" style="margin-top:4px"><span>명단 기준 대상</span> <span><b id="estimateNum">0</b>명</span></div>
    </div>

    <div class="panel">
      <div class="switch-row">
        <div class="switch-copy"><strong>참석/불참 회신 받기</strong><small>회원이 공지에서 참석·불참을 남길 수 있습니다.</small></div>
        <button class="switch${rsvpEffective() ? ' on' : ''}" id="rsvpSwitch" role="switch" aria-checked="${rsvpEffective()}" aria-label="참석/불참 회신 받기"></button>
      </div>
    </div>

    <button class="primary-btn" id="sendBtn">공지 발송</button>
    <p class="helper">발송하면 시트에 저장되고 회원 앱 공지에 바로 보입니다. 알림을 켠 회원에게는 잠금화면 알림도 함께 나갑니다.</p>
  `;
  writeRendered = true;

  $('#catRow').addEventListener('click', (e) => {
    const b = e.target.closest('[data-cat]');
    if (!b) return;
    S.write.category = b.dataset.cat;
    S.write.rsvp = null;
    $('#catRow').querySelectorAll('[data-cat]').forEach((x) => x.classList.toggle('active', x.dataset.cat === S.write.category));
    updateWriteDynamic();
  });
  $('#noticeTitle').addEventListener('input', (e) => {
    S.write.title = e.target.value;
    $('#titleCount').textContent = `${e.target.value.length}/100`;
  });
  $('#noticeBody').addEventListener('input', (e) => {
    S.write.body = e.target.value;
    $('#bodyCount').textContent = `${e.target.value.length}/5000`;
  });
  $('#pinSwitch').addEventListener('click', () => {
    S.write.pinned = !S.write.pinned;
    $('#pinSwitch').classList.toggle('on', S.write.pinned);
    $('#pinSwitch').setAttribute('aria-checked', String(S.write.pinned));
  });
  $('#rsvpSwitch').addEventListener('click', () => {
    S.write.rsvp = !rsvpEffective();
    updateWriteDynamic();
  });
  $('#targetDetail').addEventListener('click', onRoleChipClick);
  $('#modeRow').addEventListener('click', (e) => {
    const b = e.target.closest('[data-mode]');
    if (!b) return;
    S.write.mode = b.dataset.mode;
    if (S.write.mode === 'heads') S.write.roles = HEAD_ROLES.slice();
    else if (S.write.mode === 'roles' || S.write.mode === 'deptRoles') S.write.roles = S.write.roles.length ? S.write.roles : [];
    $('#modeRow').querySelectorAll('[data-mode]').forEach((x) => x.classList.toggle('active', x.dataset.mode === S.write.mode));
    renderTargetDetail();
    updateWriteDynamic();
  });
  $('#sendBtn').addEventListener('click', sendNotice);
}

function rsvpEffective() {
  if (S.write.rsvp !== null) return S.write.rsvp;
  return RSVP_CATEGORIES.includes(S.write.category);
}

/** 지명 발송 대상 후보 — 그룹장은 전체, 기관장은 본인 기관 */
function peoplePool() {
  const all = arr(S.roster.members);
  if (isLeader()) return all;
  const dept = S.admin && S.admin.session ? S.admin.session.department : '';
  return all.filter((m) => m.department === dept);
}

function peopleMatches() {
  const q = S.write.memberQuery.trim();
  return peoplePool()
    .slice()
    .sort((a, b) =>
      a.department.localeCompare(b.department, 'ko') ||
      roleOrder(a.role) - roleOrder(b.role) ||
      a.name.localeCompare(b.name, 'ko'))
    .filter((m) => !q || m.name.includes(q) || m.memberId.includes(q));
}

function renderPeopleTarget() {
  const box = $('#targetDetail');
  if (!box) return;
  const scope = isLeader() ? '5그룹 전체' : S.admin.session.department;
  box.innerHTML = `
    <div class="field">
      <label for="peopleQuery">이름 검색</label>
      <input type="text" id="peopleQuery" value="${esc(S.write.memberQuery)}" autocomplete="off" placeholder="이름 또는 교적ID">
      <div class="hint">${esc(scope)} 회원 중에서 고릅니다. 여러 명을 고를 수 있습니다.</div>
    </div>
    <div id="peoplePicked"></div>
    <div id="peopleResults"></div>`;
  const input = $('#peopleQuery');
  if (input) {
    input.addEventListener('input', () => {
      S.write.memberQuery = input.value;
      renderPeopleLists();
    });
  }
  renderPeopleLists();
}

/** 고른 회원 칩과 검색 결과만 다시 그립니다(검색칸의 초점·글자는 그대로). */
function renderPeopleLists() {
  const picked = $('#peoplePicked');
  const results = $('#peopleResults');
  if (!picked || !results) return;
  const ids = S.write.memberIds;
  const chosen = ids
    .map((id) => arr(S.roster.members).find((m) => m.memberId === id))
    .filter(Boolean);
  picked.innerHTML = chosen.length
    ? `<div class="person-chips" style="margin:8px 0">${chosen
        .map((m) => `<button class="person-chip on" data-unpick-id="${esc(m.memberId)}">${esc(m.name)} ✕</button>`)
        .join('')}</div>`
    : '<p class="hint" style="margin:8px 0">아직 고른 회원이 없습니다.</p>';
  const matches = peopleMatches()
    .filter((m) => !ids.includes(m.memberId))
    .slice(0, 30);
  results.innerHTML = matches.length
    ? `<div class="opt-row" style="flex-wrap:wrap">${matches
        .map(
          (m) =>
            `<button class="opt small" data-pick-id="${esc(m.memberId)}">${esc(m.name)}<span style="color:#98A6BA;font-size:11px"> ${esc(deptShort(m.department))}</span></button>`
        )
        .join('')}</div>`
    : '<p class="hint">해당하는 회원이 없습니다.</p>';
}

function renderTargetDetail() {
  const box = $('#targetDetail');
  if (!box) return;
  const leader = isLeader();
  const mode = S.write.mode;

  if (mode === 'people') {
    renderPeopleTarget();
    return;
  }

  const roleChips = (selected) => `
    <div class="opt-row" id="roleRow" style="margin-top:8px">
      <button class="opt small${selected.length === ROLES.length ? ' active' : ''}" data-roles-all="1">임원 전체</button>
      ${ROLE_GROUPS.map((g) => {
        const on = g.roles.every((r) => selected.includes(r));
        return `<button class="opt small${on ? ' active' : ''}" data-role-group="${esc(g.key)}">${esc(g.label)}</button>`;
      }).join('')}
    </div>`;

  if (!leader) {
    box.innerHTML = mode === 'deptRoles' ? `${roleChips(S.write.roles)}<div class="hint">본인 기관(${esc(S.admin.session.department)}) 임원에게만 보냅니다.</div>` : '';
    return;
  }

  if (mode === 'dept') {
    const depts = arr(S.roster.departments).filter((d) => d !== LEADER_DEPT);
    box.innerHTML = `
      <div class="field">
        <label for="targetDeptSelect">기관 선택</label>
        <select id="targetDeptSelect">
          <option value="">기관을 고르세요</option>
          ${depts.map((d) => `<option value="${esc(d)}"${S.write.dept === d ? ' selected' : ''}>${esc(d)}</option>`).join('')}
        </select>
      </div>`;
    $('#targetDeptSelect').addEventListener('change', (e) => {
      S.write.dept = e.target.value;
      updateWriteDynamic();
    });
    return;
  }

  if (mode === 'roles') {
    box.innerHTML = `${roleChips(S.write.roles)}<div class="hint">고른 직분에게만 5그룹 전체 범위로 보냅니다.</div>`;
  } else if (mode === 'deptRoles') {
    box.innerHTML = `${roleChips(S.write.roles)}<div class="hint">본인 기관 임원에게만 보냅니다.</div>`;
  } else if (mode === 'heads') {
    box.innerHTML = '<div class="hint">14개 기관의 회장·실장에게만 보냅니다.</div>';
  } else {
    box.innerHTML = '<div class="hint">5그룹 387명 전원에게 보냅니다.</div>';
  }

}

/** 직분 칩 — #targetDetail 에 한 번만 위임으로 연결합니다(칩은 계속 다시 그려지므로). */
function onRoleChipClick(e) {
  const pick = e.target.closest('[data-pick-id]');
  if (pick) {
    const id = pick.dataset.pickId;
    if (id && !S.write.memberIds.includes(id)) S.write.memberIds.push(id);
    updateWriteDynamic();
    const input = $('#peopleQuery');
    if (input) input.focus();
    return;
  }
  const unpick = e.target.closest('[data-unpick-id]');
  if (unpick) {
    const id = unpick.dataset.unpickId;
    S.write.memberIds = S.write.memberIds.filter((x) => x !== id);
    updateWriteDynamic();
    return;
  }
  const all = e.target.closest('[data-roles-all]');
  if (all) {
    S.write.roles = S.write.roles.length === ROLES.length ? [] : ROLES.slice();
    updateWriteDynamic();
    return;
  }
  const g = e.target.closest('[data-role-group]');
  if (!g) return;
  const group = ROLE_GROUPS.find((x) => x.key === g.dataset.roleGroup);
  if (!group) return;
  const on = group.roles.every((r) => S.write.roles.includes(r));
  if (on) S.write.roles = S.write.roles.filter((r) => !group.roles.includes(r));
  else S.write.roles = uniq(S.write.roles.concat(group.roles));
  updateWriteDynamic();
}

function updateWriteDynamic() {
  if (!writeRendered) return;
  const sw = $('#rsvpSwitch');
  if (sw) {
    const on = rsvpEffective();
    sw.classList.toggle('on', on);
    sw.setAttribute('aria-checked', String(on));
  }
  if ($('#titleCount')) $('#titleCount').textContent = `${S.write.title.length}/100`;
  if ($('#bodyCount')) $('#bodyCount').textContent = `${S.write.body.length}/5000`;
  const est = $('#estimateNum');
  if (est) {
    const t = writeTarget();
    est.textContent = estimateAudience(t.targetDept, t.roles, t.memberIds);
  }
  if (S.write.mode === 'people') renderPeopleLists();
  else renderTargetDetail();
}

async function sendNotice() {
  const title = S.write.title.trim();
  const body = S.write.body.trim();
  if (!title) { toast('제목을 입력해 주세요', 'error'); return; }
  if (!body) { toast('내용을 입력해 주세요', 'error'); return; }
  const target = writeTarget();
  if (S.write.mode === 'people' && !arr(target.memberIds).length) {
    toast('보낼 회원을 한 명 이상 골라 주세요', 'error'); return;
  }
  if (!target.targetDept && !arr(target.memberIds).length) { toast('발송할 기관을 골라 주세요', 'error'); return; }
  if ((S.write.mode === 'roles' || S.write.mode === 'deptRoles') && !target.roles.length) {
    toast('발송할 직분을 하나 이상 골라 주세요', 'error'); return;
  }

  const label = targetLabel(target.targetDept, target.roles, target.memberIds);
  const count = estimateAudience(target.targetDept, target.roles, target.memberIds);
  const ok = await confirmSheet({
    title: '공지를 발송할까요?',
    message: `대상: ${label} · 명단 기준 ${count}명\n\n${title}\n\n발송 후에는 회원 앱에 바로 보입니다.`,
    confirmText: '발송',
  });
  if (!ok) return;

  const btn = $('#sendBtn');
  btn.disabled = true;
  btn.textContent = '발송 중…';
  try {
    const res = await apiPost(
      adminBody({
        action: 'createNotice',
        title,
        body,
        category: S.write.category,
        pinned: S.write.pinned,
        targetDept: target.targetDept,
        targetRoles: target.roles.join(','),
        targetMemberIds: arr(target.memberIds).join(','),
        rsvpEnabled: rsvpEffective(),
        sendPush: true,
      })
    );
    toast(
      '공지를 보냈습니다 · ' +
        (arr(target.memberIds).length
          ? targetLabel(res.targetDept, String(res.targetRoles || '').split(',').filter(Boolean), String(res.targetMemberIds || '').split(',').filter(Boolean))
          : targetLabel(res.targetDept, String(res.targetRoles || '').split(',').filter(Boolean)))
    );
    S.write.title = '';
    S.write.body = '';
    S.write.pinned = false;
    S.write.rsvp = null;
    S.write.memberIds = [];
    S.write.memberQuery = '';
    writeRendered = false;
    renderWrite();
    S.recordsAt = 0;
    await loadContent({ force: true });
    setTab('notices');
  } catch (e) {
    toast(e.message || '공지를 보내지 못했습니다', 'error');
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = '공지 발송'; }
  }
}

/* ───────────── 관리: 기록관리 ───────────── */
async function loadRecords(force) {
  const box = $('#adminRecords');
  if (!box || !isManager()) return;
  if (!force && S.records && Date.now() - S.recordsAt < 30000) {
    renderRecords();
    return;
  }
  box.innerHTML = '<div class="skeleton"></div><div class="skeleton"></div>';
  try {
    const data = await apiPost(adminBody({ action: 'rsvpStats' }));
    S.records = arr(data.notices);
    S.recordsAt = Date.now();
    renderRecords();
  } catch (e) {
    box.innerHTML = emptyState('📊', '기록을 불러오지 못했습니다', e.message || '잠시 뒤 다시 시도해 주세요.');
  }
}

function renderRecords() {
  const box = $('#adminRecords');
  if (!box) return;
  const rows = arr(S.records);
  if (!rows.length) {
    box.innerHTML = emptyState('📊', '회신 받는 공지가 없습니다', '참석/불참 회신을 켠 공지를 보내면 여기에 집계됩니다.');
    return;
  }
  box.innerHTML = `
    <p class="list-meta">회신 받는 공지 ${rows.length}개 · 숫자를 누르면 명단이 열립니다</p>
    ${rows.map((r) => `
      <button class="stat-row" data-record="${esc(r.id)}">
        <h3>${esc(r.title)}</h3>
        <div class="sub">${esc(targetLabel(r.targetDept, String(r.targetRoles || '').split(',').filter(Boolean), String(r.targetMemberIds || '').split(',').filter(Boolean)))} · ${esc(relativeTime(r.createdAt))}</div>
        <div class="stat-nums">
          <span class="stat-pill a">참석 ${r.counts.attend}</span>
          <span class="stat-pill b">불참 ${r.counts.absent}</span>
          <span class="stat-pill c">미응답 ${r.counts.pending}</span>
          <span class="stat-pill c">대상 ${r.counts.total}</span>
        </div>
      </button>`).join('')}
    <button class="ghost-wide" id="recordsRefresh" style="margin-top:10px">새로고침</button>
  `;
  $('#recordsRefresh').addEventListener('click', () => loadRecords(true));
}

async function openRecord(id) {
  openSheet(`
    <h2 id="sheetTitle">회신 현황</h2>
    <p class="sheet-sub">불러오는 중…</p>
    <div id="recordSummary"><div class="skeleton" style="height:80px"></div></div>
  `, {
    onOpen: async () => {
      try {
        const data = await apiGet({ action: 'getRsvpSummary', noticeId: id });
        $('#sheetTitle').textContent = data.title || '회신 현황';
        $('#sheetBody .sheet-sub').textContent = targetLabel(data.targetDept, String(data.targetRoles || '').split(',').filter(Boolean), String(data.targetMemberIds || '').split(',').filter(Boolean));
        $('#recordSummary').innerHTML = summaryHtml(data, { full: true });
      } catch (e) {
        $('#recordSummary').innerHTML = `<p class="hint">${esc(e.message || '불러오지 못했습니다')}</p>`;
      }
    },
  });
}

/* ───────────── 프로필·관리자 시트 ───────────── */
function openProfileSheet() {
  const name = S.profile ? S.profile.name : '로그인이 필요합니다';
  const dept = S.profile ? (S.profile.department === LEADER_DEPT ? '5그룹장' : S.profile.department) : '';
  const role = S.profile ? S.profile.role : '';
  const admin = S.admin && S.admin.session;
  const push = pushStatusView();

  openSheet(`
    <div class="profile-card">
      <div class="face">${esc((S.profile ? S.profile.name : '?').slice(0, 1))}</div>
      <div>
        <strong id="sheetTitle">${esc(name)}</strong>
        <small>${esc([dept, role].filter(Boolean).join(' · ')) || '이름과 비밀번호로 로그인해 주세요'}</small>
      </div>
    </div>
    ${admin ? `<p class="hint" style="margin-top:10px">관리자 권한 열림 · ${esc(permissionLabel(admin.permission))}${admin.permission === 'DEPT_ADMIN' ? ' · ' + esc(admin.department) : ' · 14개 기관'}</p>` : ''}
    <div class="sheet-section">
      <h3>🔔 공지 알림</h3>
      <p class="hint" style="margin-bottom:8px">${esc(push.text)}</p>
      ${push.button ? `<button class="ghost-wide" id="pushToggle">${esc(push.button)}</button>` : ''}
    </div>
    <div class="sheet-actions">
      ${S.profile ? '<button class="ghost-wide" id="changePw">비밀번호 변경</button>' : ''}
      <button class="ghost-wide" id="changeProfile">${S.profile ? '다른 사람으로 로그인' : '로그인'}</button>
      <button class="ghost-wide" id="adminEntry">${S.admin ? '관리자 권한 보기' : '관리자 코드 입력'}</button>
      <button class="ghost-wide" id="installGuide">홈 화면에 추가하는 방법</button>
      <button class="ghost-wide" id="reloadAll">새로고침</button>
    </div>
    <p class="hint" style="margin-top:14px;text-align:center">남전도회 5그룹 앱 v${esc(CONFIG.VERSION)} · 서버 v${esc(S.roster.version || '2.5.0')}</p>
  `, {
    onOpen: () => {
      const pw = $('#changePw');
      if (pw) pw.addEventListener('click', () => openChangePasswordSheet({ forced: false }));
      $('#changeProfile').addEventListener('click', async () => {
        closeSheet();
        await logoutMember();
        openGate('');
      });
      const pushBtn = $('#pushToggle');
      if (pushBtn) pushBtn.addEventListener('click', async () => {
        pushBtn.disabled = true;
        try {
          await enablePush();
        } catch (e) {
          toast(e.message || '알림을 켜지 못했습니다', 'error');
        }
        pushBtn.disabled = false;
        openProfileSheet();
      });
      $('#adminEntry').addEventListener('click', () => { closeSheet(); openAdminSheet(); });
      $('#installGuide').addEventListener('click', () => { closeSheet(); openInstallGuide(); });
      $('#reloadAll').addEventListener('click', async () => {
        closeSheet();
        await loadRoster();
        await loadContent({ force: true });
        toast('새로고침했습니다');
      });
    },
  });
}

async function logoutMember() {
  const token = sessionToken();
  S.profile = null;
  S.admin = null;
  S.roster = { members: [], departments: S.roster.departments || [], at: 0 };
  S.notices = [];
  S.schedule = [];
  S.content = null;
  S.push = { supported: S.push.supported, state: 'unknown', token: '', error: '' };
  store.del('g5.profile');
  store.del('g5.admin');
  store.del('g5.content');
  applyChrome();
  if (token) {
    try { await apiPost({ action: 'logout', token }); } catch (e) { /* 이미 만료됐을 수 있음 */ }
  }
}

/* ───────────── 웹푸시(FCM) ───────────── */
function isIOS() {
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
}

function isStandalone() {
  return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
}

function pushSupport() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    return { ok: false, reason: 'unsupported' };
  }
  if (isIOS() && !isStandalone()) return { ok: false, reason: 'ios-install' };
  if (!window.firebase) return { ok: false, reason: 'unsupported' };
  return { ok: true, reason: '' };
}

function firebaseMessaging() {
  if (!(window.firebase && window.firebase.messaging)) return null;
  try {
    if (!firebase.apps.length) firebase.initializeApp(CONFIG.FIREBASE);
    return firebase.messaging();
  } catch (e) {
    return null;
  }
}

function pushStatusView() {
  const support = pushSupport();
  if (!support.ok && support.reason === 'ios-install') {
    return { text: '아이폰은 홈 화면에 추가한 뒤에 알림을 켤 수 있습니다.', button: '홈 화면 추가 방법' };
  }
  if (!support.ok) {
    return { text: '이 브라우저에서는 알림을 켤 수 없습니다. 안드로이드는 Chrome, 아이폰은 홈 화면에 추가한 앱에서 열어 주세요.', button: '' };
  }
  if (Notification.permission === 'denied') {
    return { text: '이 기기에서 알림이 막혀 있습니다. 브라우저 설정에서 알림을 허용해 주세요.', button: '' };
  }
  if (S.push.state === 'on') {
    return { text: '알림이 켜져 있습니다. 새 공지가 올라오면 잠금화면에 표시됩니다.', button: '알림 다시 연결' };
  }
  if (Notification.permission === 'granted') {
    return { text: '알림 권한은 허용되어 있습니다. 한 번만 연결해 주세요.', button: '알림 켜기' };
  }
  return { text: '공지가 올라오면 잠금화면에 알려 드립니다.', button: '🔔 알림 켜기' };
}

async function enablePush() {
  const support = pushSupport();
  if (!support.ok) {
    if (support.reason === 'ios-install') { openInstallGuide(); return; }
    throw new Error('이 브라우저에서는 알림을 켤 수 없습니다.');
  }
  if (!S.profile) throw new Error('먼저 로그인해 주세요.');

  const permission = Notification.permission === 'granted'
    ? 'granted'
    : await Notification.requestPermission();
  if (permission !== 'granted') throw new Error('알림 권한을 허용해야 받을 수 있습니다.');

  const messaging = firebaseMessaging();
  if (!messaging) throw new Error('알림 모듈을 불러오지 못했습니다. 잠시 뒤 다시 시도해 주세요.');

  const reg = await navigator.serviceWorker.ready;
  const token = await messaging.getToken({ vapidKey: CONFIG.VAPID_KEY, serviceWorkerRegistration: reg });
  if (!token) throw new Error('알림 토큰을 받지 못했습니다.');

  await apiPost({
    action: 'registerToken',
    token,
    platform: 'web',
    sessionToken: sessionToken(),
    deviceName: `${isIOS() ? 'iPhone' : 'Android/PC'} · ${(navigator.userAgent.match(/(Chrome|Safari|Firefox|Edge)\/[\d.]+/) || [''])[0]}`,
  });
  S.push = { supported: true, state: 'on', token, error: '' };
  store.set('g5.push', { state: 'on' });
  toast('알림을 켰습니다');
}

/** 앱을 열 때마다 토큰을 조용히 다시 등록해 둡니다(토큰이 바뀌어도 유지). */
async function syncPushToken() {
  const support = pushSupport();
  if (!support.ok || !S.profile) return;
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  try {
    const messaging = firebaseMessaging();
    if (!messaging) return;
    const reg = await navigator.serviceWorker.ready;
    const token = await messaging.getToken({ vapidKey: CONFIG.VAPID_KEY, serviceWorkerRegistration: reg });
    if (!token) return;
    S.push = { supported: true, state: 'on', token, error: '' };
    await apiPost({
      action: 'registerToken',
      token,
      platform: 'web',
      sessionToken: sessionToken(),
      deviceName: `${isIOS() ? 'iPhone' : 'Android/PC'}`,
    });
  } catch (e) {
    S.push.state = S.push.state === 'on' ? 'on' : 'unknown';
  }
}

function bindForegroundPush() {
  const messaging = firebaseMessaging();
  if (!messaging || !messaging.onMessage) return;
  messaging.onMessage((payload) => {
    const data = (payload && payload.data) || {};
    toast(data.title ? `${data.title}` : '새 공지가 올라왔습니다');
    loadContent({ force: true });
  });
}

function openAdminSheet() {
  const logged = Boolean(S.admin && S.admin.session);
  const auto = Boolean(S.admin && S.admin.auto);
  openSheet(`
    <h2 id="sheetTitle">관리자 권한</h2>
    <p class="sheet-sub">회장·실장·5그룹장은 본인 비밀번호로 로그인하면 관리자 권한이 자동으로 열립니다. 부회장·총무·서기 등 다른 임원이 대신 쓸 때만 아래 기관 코드를 넣어 주세요.</p>
    ${logged ? `<p class="hint" style="margin-bottom:12px">지금 ${esc(S.admin.session.name)} · ${esc(permissionLabel(S.admin.session.permission))}${S.admin.session.permission === 'DEPT_ADMIN' ? ' · ' + esc(S.admin.session.department) : ''} 로 열려 있습니다.${auto ? ' (직분으로 자동 열림)' : ''}</p>` : ''}
    <div class="field">
      <label for="adminCode">기관 코드 (보조)</label>
      <input type="text" id="adminCode" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="예: 52nam2027">
    </div>
    <div class="sheet-actions">
      <button class="primary-btn" id="adminLoginBtn">코드로 열기</button>
      ${logged && !auto ? '<button class="ghost-wide" id="adminOff">관리자 권한 닫기</button>' : ''}
    </div>
  `, {
    onOpen: () => {
      $('#adminLoginBtn').addEventListener('click', async () => {
        const code = $('#adminCode').value.trim();
        if (!code) { toast('코드를 입력해 주세요', 'error'); return; }
        const btn = $('#adminLoginBtn');
        btn.disabled = true;
        try {
          const res = await apiPost({ action: 'adminLogin', adminCode: code });
          S.admin = { code, auto: false, session: res.session };
          store.set('g5.admin', S.admin);
          closeSheet();
          applyChrome();
          await loadRoster();
          await loadContent({ force: true });
          toast(`${res.session.name} · ${permissionLabel(res.session.permission)} 권한이 열렸습니다`);
          if (S.tab === 'admin') { writeRendered = false; renderAdmin(); }
          if (S.tab === 'members') renderMembers();
        } catch (e) {
          btn.disabled = false;
          toast(e.message || '코드가 맞지 않습니다', 'error');
        }
      });
      const off = $('#adminOff');
      if (off) off.addEventListener('click', async () => {
        S.admin = null;
        store.del('g5.admin');
        S.records = null;
        writeRendered = false;
        closeSheet();
        applyChrome();
        await loadRoster();
        await loadContent({ force: true });
        toast('관리자 권한을 닫았습니다');
      });
    },
  });
}

function openInstallGuide() {
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  openSheet(`
    <h2 id="sheetTitle">홈 화면에 추가</h2>
    <p class="sheet-sub">한 번 추가하면 앱처럼 전체 화면으로 열립니다.</p>
    <div class="sheet-section">
      <h3>아이폰 · 아이패드 (Safari)</h3>
      <p class="sheet-body">1. 사파리 아래 가운데 <b>공유</b> 버튼을 누릅니다.<br>2. 목록에서 <b>홈 화면에 추가</b>를 고릅니다.<br>3. 오른쪽 위 <b>추가</b>를 누르면 끝.</p>
    </div>
    <div class="sheet-section">
      <h3>안드로이드 (Chrome)</h3>
      <p class="sheet-body">1. 오른쪽 위 <b>⋮</b> 메뉴를 엽니다.<br>2. <b>앱 설치</b> 또는 <b>홈 화면에 추가</b>를 고릅니다.<br>3. <b>설치</b>를 누르면 끝.</p>
    </div>
    <p class="hint" style="margin-top:14px">${ios ? '지금 사파리로 보고 있다면 위 1~3번 그대로 하면 됩니다.' : '설치 배너가 보이면 배너의 설치 버튼을 눌러도 됩니다.'}</p>
  `);
}

/* ───────────── 확인 시트 ───────────── */
function confirmSheet(opts) {
  return new Promise((resolve) => {
    openSheet(`
      <h2 id="sheetTitle">${esc(opts.title)}</h2>
      <p class="sheet-body">${esc(opts.message)}</p>
      <div class="sheet-actions">
        <button class="primary-btn" id="confirmYes" ${opts.danger ? 'style="background:#C2453F"' : ''}>${esc(opts.confirmText || '확인')}</button>
        <button class="ghost-wide" id="confirmNo">취소</button>
      </div>
    `, {
      onOpen: () => {
        $('#confirmYes').addEventListener('click', () => { closeSheet(); resolve(true); });
        $('#confirmNo').addEventListener('click', () => { closeSheet(); resolve(false); });
      },
    });
  });
}

/* ───────────── 토스트 ───────────── */
let toastTimer = null;
function toast(message, kind) {
  const el = $('#toast');
  el.textContent = message;
  el.classList.toggle('error', kind === 'error');
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 2600);
}

function emptyState(emoji, title, text) {
  return `<div class="empty"><span class="emoji">${emoji}</span><strong>${esc(title)}</strong><p>${esc(text)}</p></div>`;
}

/* ───────────── 설치 배너 ───────────── */
let deferredPrompt = null;
let installTimer = null;

function shouldShowInstall() {
  if (store.get('g5.installDismiss', false)) return false;
  if (window.matchMedia('(display-mode: standalone)').matches) return false;
  if (window.navigator.standalone) return false;
  return true;
}

function showInstall(kind) {
  if (!shouldShowInstall()) return;
  const banner = $('#installBanner');
  const copy = $('#installCopy');
  const action = $('#installAction');
  if (kind === 'android') {
    copy.innerHTML = '<b>홈 화면에 추가</b>하면 앱처럼 열려요.';
    action.textContent = '설치';
    action.dataset.kind = 'android';
  } else {
    copy.innerHTML = 'Safari <b>공유 → 홈 화면에 추가</b>로 앱처럼 쓰세요.';
    action.textContent = '안내';
    action.dataset.kind = 'ios';
  }
  banner.hidden = false;
}

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredPrompt = e;
  clearTimeout(installTimer);
  installTimer = setTimeout(() => showInstall('android'), 1200);
});

window.addEventListener('appinstalled', () => {
  $('#installBanner').hidden = true;
  store.set('g5.installDismiss', true);
});

/* ───────────── 이벤트 연결 ───────────── */
function bindEvents() {
  $('#profileBadge').addEventListener('click', openProfileSheet);
  $('#refreshBtn').addEventListener('click', async () => {
    const btn = $('#refreshBtn');
    btn.style.opacity = '.4';
    await loadContent({ force: true });
    btn.style.opacity = '';
  });
  $('#tabbar').addEventListener('click', (e) => {
    const b = e.target.closest('[data-tab]');
    if (!b || b.hidden) return;
    setTab(b.dataset.tab);
  });

  $('#noticeFilters').addEventListener('click', (e) => {
    const b = e.target.closest('[data-filter]');
    if (!b) return;
    S.filter = b.dataset.filter;
    renderNotices();
  });

  $('#noticeList').addEventListener('click', (e) => {
    const rsvp = e.target.closest('[data-rsvp]');
    if (rsvp) {
      e.stopPropagation();
      submitRsvp(rsvp.dataset.id, rsvp.dataset.rsvp);
      return;
    }
    const card = e.target.closest('[data-notice]');
    if (!card) return;
    const n = S.notices.find((x) => x.id === card.dataset.notice);
    if (n) renderNoticeSheet(n);
  });
  $('#noticeList').addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const card = e.target.closest('[data-notice]');
    if (!card) return;
    e.preventDefault();
    const n = S.notices.find((x) => x.id === card.dataset.notice);
    if (n) renderNoticeSheet(n);
  });

  $('#sheetBody').addEventListener('click', (e) => {
    const rsvp = e.target.closest('[data-rsvp]');
    if (rsvp) { submitRsvp(rsvp.dataset.id, rsvp.dataset.rsvp); }
  });
  $('#sheetBackdrop').addEventListener('click', (e) => {
    if (e.target.id === 'sheetBackdrop') closeSheet();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !$('#sheetBackdrop').hidden) closeSheet();
  });

  $('#memberSearch').addEventListener('input', (e) => {
    S.memberQuery = e.target.value;
    renderMembers();
  });
  $('#memberDepts').addEventListener('click', (e) => {
    const b = e.target.closest('[data-member-dept]');
    if (!b) return;
    S.memberDept = b.dataset.memberDept;
    renderMembers();
  });
  $('#memberList').addEventListener('click', (e) => {
    const b = e.target.closest('[data-edit-member]');
    if (b) openMemberEdit(b.dataset.editMember);
  });

  $('#adminTabs').addEventListener('click', (e) => {
    const b = e.target.closest('[data-admin-tab]');
    if (!b) return;
    adminTab = b.dataset.adminTab;
    renderAdmin();
  });
  $('#adminRecords').addEventListener('click', (e) => {
    const b = e.target.closest('[data-record]');
    if (b) openRecord(b.dataset.record);
  });
  $('#adminLogout').addEventListener('click', async () => {
    S.admin = null;
    store.del('g5.admin');
    S.records = null;
    writeRendered = false;
    applyChrome();
    await loadRoster();
    await loadContent({ force: true });
    toast('관리자 권한을 닫았습니다');
  });

  $('#bibleNewWindow').addEventListener('click', () => {
    window.open(CONFIG.BIBLE, '_blank', 'noopener');
  });

  $('#installAction').addEventListener('click', async (e) => {
    const kind = e.currentTarget.dataset.kind;
    if (kind === 'android' && deferredPrompt) {
      $('#installBanner').hidden = true;
      deferredPrompt.prompt();
      try { await deferredPrompt.userChoice; } catch (err) { /* noop */ }
      deferredPrompt = null;
    } else {
      $('#installBanner').hidden = true;
      openInstallGuide();
    }
  });
  $('#installClose').addEventListener('click', () => {
    $('#installBanner').hidden = true;
    store.set('g5.installDismiss', true);
  });

  $('#gateDepts').addEventListener('click', (e) => {
    const b = e.target.closest('[data-dept]');
    if (!b) return;
    S.gateDept = b.dataset.dept;
    S.gateQuery = '';
    S.hints = [];
    S.hintQuery = '';
    renderGate();
    const input = $('#gateSearch');
    if (input) { input.value = ''; input.focus(); }
  });
  $('#gateBack').addEventListener('click', () => {
    S.gateDept = '';
    S.gateQuery = '';
    S.hints = [];
    S.hintQuery = '';
    renderGate();
  });
  $('#gateSearch').addEventListener('input', (e) => {
    S.gateQuery = e.target.value;
    scheduleHints();
  });
  $('#gateNames').addEventListener('click', (e) => {
    const b = e.target.closest('[data-name]');
    if (b) openLoginSheet(b.dataset.name);
  });
  $('#gateAdmin').addEventListener('click', openAdminSheet);
}

/* ───────────── 시작 ───────────── */
function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => { /* 오프라인 셸 없이도 동작 */ });
  });
}

function start() {
  const params = new URLSearchParams(location.search);
  const noticeParam = params.get('notice');
  const tabParam = params.get('tab');
  if (tabParam && ['notices', 'schedule', 'bible'].includes(tabParam)) S.tab = tabParam;

  bindEvents();
  registerServiceWorker();
  bindForegroundPush();

  // 이전 버전(비밀번호 없던 시절)의 프로필·명단 캐시는 지웁니다.
  if (S.profile && !S.profile.token) {
    S.profile = null;
    store.del('g5.profile');
  }
  store.del('g5.roster');

  applyChrome();
  setTab(S.tab);
  loadDirectory().then(() => {
    if (!S.profile) renderGate();
  });

  if (!S.profile) {
    openGate();
  } else {
    const token = sessionToken();
    apiGet({ action: 'me', token })
      .then(async (res) => {
        S.profile = Object.assign({}, res.member, { token, mustChangePw: Boolean(res.mustChangePw) });
        store.set('g5.profile', S.profile);
        applyManager(res.manager, res.member);
        applyChrome();
        await openApp(true);
        if (noticeParam) {
          const n = S.notices.find((x) => x.id === noticeParam);
          if (n) renderNoticeSheet(n);
          history.replaceState(null, '', location.pathname);
        }
        syncPushToken();
        if (res.mustChangePw) openChangePasswordSheet({ forced: true });
      })
      .catch(() => {
        if (!S.profile) openGate();
      });
  }

  if (shouldShowInstall()) {
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
    if (ios && !isStandalone()) installTimer = setTimeout(() => showInstall('ios'), 2200);
  }
}

document.addEventListener('DOMContentLoaded', start);
