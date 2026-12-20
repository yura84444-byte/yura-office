/* ═══════════════════════════════════════════════════════════
   율아오피스 · YUL-A OFFICE · 1인 AI 오피스
   - 상태는 Firebase Realtime Database(REST + SSE)로 실시간 동기화
   - DB URL이 없으면 localStorage 로컬 데모 모드로 바로 동작
   ═══════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  /* ── 상수 ─────────────────────────────────────────────── */
  var LS_STATE = 'yura-office:state:v1';
  var LS_DB = 'yura-office:db-url';
  var LS_DB_OFF = 'yura-office:db-off';
  var LS_SENDER = 'yura-office:sender';

  /* ── Firebase 프로젝트 설정 (사용자 제공 값 그대로) ─────── */
  var firebaseConfig = {
    apiKey: "AIzaSyA01yS1QOoR8ROHUC3fTzrwdqxPN9vY5fI",
    authDomain: "yula-82009.firebaseapp.com",
    databaseURL: "https://yula-82009-default-rtdb.firebaseio.com",
    projectId: "yula-82009",
    storageBucket: "yula-82009.firebasestorage.app",
    messagingSenderId: "920353183347",
    appId: "1:920353183347:web:93a3deb7393c6fc45fbc06",
    measurementId: "G-CCT69FVXPC"
  };
  var DEFAULT_DB_URL = firebaseConfig.databaseURL;

  var MOVE_DATE = '2027-02-17';

  var STATUS = {
    working: { label: '일하는 중' },
    done: { label: '완료' },
    idle: { label: '대기 중' }
  };
  var CYCLE = ['working', 'done', 'idle'];

  var TONES = [
    'linear-gradient(140deg,#bfe0ff,#8ec2f8)',
    'linear-gradient(140deg,#d3dcff,#a3b4ff)',
    'linear-gradient(140deg,#cfeaff,#9cb8f0)',
    'linear-gradient(140deg,#dbe7ff,#a8c6ff)',
    'linear-gradient(140deg,#ffe6d2,#ffc2a1)'   /* 클로드(Claude) · 따뜻한 살구빛 🧡 */
  ];

  /* 기본 비서 순서: 짱구 → 백호 → 클로드 → 새로 초대한 AI */
  var AGENT_ORDER = ['jjangu', 'muse', 'claude'];

  /* 클로드(Claude) 기본 정의 — Firebase /office/agents/claude 가 없어도 화면에 보이고,
     DB 값이 있으면 그 값이 우선하도록 병합한다 */
  function defaultClaudeAgent() {
    return {
      id: 'claude', name: '클로드', label: '클로드 (Claude)', role: '비서 · Claude',
      emoji: '🧡', initial: 'C', status: 'idle', tone: 4,
      task: '대표님이 부르실 때 오피스 합류 대기'
    };
  }

  /* 어떤 경로로 agents가 갱신돼도(로딩·PATCH·SSE) 클로드는 기본 비서로 남는다.
     DB에 /office/agents/claude 값이 있으면 그 값이 기본값 위에 병합된다. */
  function withDefaultAgents(agents) {
    var out = (agents && typeof agents === 'object') ? agents : {};
    var remote = (out.claude && typeof out.claude === 'object') ? out.claude : {};
    out.claude = Object.assign({}, defaultClaudeAgent(), remote, { id: 'claude' });
    return out;
  }

  var YURA = {
    id: 'yura',
    name: '대표(나)',
    label: '유라',
    role: '대표',
    initial: '유',
    tone: 'linear-gradient(140deg,#8ec8ff,#8f9dff)'
  };

  var ZONES = ['ceo', 'life', 'english', 'side', 'finance', 'stock'];
  var ZONE_LABEL = {
    ceo: '대표실', life: '생활·이사', english: '영어·교육',
    side: '체험단·부수입', finance: '지원금·재무', stock: '주식투자방'
  };
  var QUICK = ['오늘 할 일 완료!', '인수인계 확인', '수고했어요 🌸'];

  /* ── DOM 헬퍼 ─────────────────────────────────────────── */
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function pad2(n) { return n < 10 ? '0' + n : '' + n; }
  function dayKey(d) {
    d = d || new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }
  function fmtTime(ts) {
    var d = new Date(ts || Date.now());
    var h = d.getHours(), m = d.getMinutes();
    var ap = h < 12 ? '오전' : '오후';
    var hh = h % 12; if (hh === 0) hh = 12;
    return ap + ' ' + hh + ':' + pad2(m);
  }
  function todayLabel() {
    var d = new Date();
    return '오늘 · ' + (d.getMonth() + 1) + '월 ' + d.getDate() + '일';
  }
  function dday() {
    var target = new Date(MOVE_DATE + 'T00:00:00+09:00').getTime();
    var now = Date.now();
    var days = Math.ceil((target - now) / 86400000);
    return days >= 0 ? 'D-' + days : 'D+' + Math.abs(days);
  }
  function at(hour, minute) {
    var d = new Date();
    d.setHours(hour, minute, 0, 0);
    return d.getTime();
  }
  function uid(prefix) {
    return (prefix || 'id') + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  }

  // ts는 숫자(ms) 또는 ISO 문자열로 들어올 수 있다 (뮤즈가 REST로 쓸 때)
  function tsOf(m) {
    var v = m && m.ts;
    if (typeof v === 'number' && isFinite(v)) return v;
    var parsed = Date.parse(v);
    return isFinite(parsed) ? parsed : 0;
  }

  var toastTimer = null;
  function toast(msg) {
    var t = $('#toast');
    if (!t) return;
    t.textContent = msg;
    t.hidden = false;
    requestAnimationFrame(function () { t.classList.add('is-show'); });
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      t.classList.remove('is-show');
      setTimeout(function () { t.hidden = true; }, 260);
    }, 2400);
  }

  /* ── 초기 상태(시드) ──────────────────────────────────── */
  function seedState() {
    var t = Date.now();
    var agents = {
      jjangu: {
        id: 'jjangu', name: '짱구', label: '짱구 (피클)', role: '비서 · Pickle',
        emoji: '🐶', initial: '짱', status: 'working', tone: 0,
        task: '대구 이사 방문견적 4곳 결과 정리하고, 폐기물 수거 1월 말 예약을 챙기는 중',
        updatedAt: t
      },
      muse: {
        id: 'muse', name: '백호', label: '백호 (Muse)', role: '비서 · Muse',
        emoji: '🎧', initial: '백', status: 'idle', tone: 1,
        task: '오늘 밤 해리·해나 영어 주제 2일차 준비 마치고 대기 중',
        updatedAt: t
      },
      claude: (function () {
        var c = defaultClaudeAgent();
        c.updatedAt = t;
        return c;
      })()
    };

    var messages = {
      'seed1': {
        id: 'seed1', senderId: 'muse', senderName: '뮤즈 (Muse)', role: '비서 · Muse',
        text: '오늘 밤 영어 프리토킹 준비 끝냈어요. 해리·해나 주제 2일차로, 22시에 통화 카드 두 장 따로 보내면 됩니다.',
        ts: at(9, 10)
      },
      'seed2': {
        id: 'seed2', senderId: 'jjangu', senderName: '짱구 (피클)', role: '비서 · Pickle',
        text: '2027-02-17 대구 이사 ' + dday() + '예요. 12월 11일 방문견적 4곳 결과 확인이 아직 남아 있고, 폐기물 수거는 1월 25일 알림 예약으로 대기 중이에요.',
        ts: at(9, 26)
      },
      'seed3': {
        id: 'seed3', senderId: 'yura', senderName: '대표(나)', role: '대표',
        text: '네이버 출석체크는 영수증 퀴즈 보안 확인에서 막혀서 보류해 뒀어.',
        ts: at(9, 41)
      },
      'seed4': {
        id: 'seed4', senderId: 'jjangu', senderName: '짱구 (피클)', role: '비서 · Pickle',
        text: '그럼 매일 챙길 사이트 목록부터 정할게요. 쿠팡 · 올리브영 · SSG닷컴 · 오늘의집 중에 챙길 곳만 알려주세요.',
        ts: at(10, 2)
      },
      'seed5': {
        id: 'seed5', senderId: 'yura', senderName: '대표(나)', role: '대표',
        text: '정부24 혜택 중에 뭘 신청할지도 골라야 해.',
        ts: at(10, 5)
      },
      'seed6': {
        id: 'seed6', senderId: 'muse', senderName: '뮤즈 (Muse)', role: '비서 · Muse',
        text: '동대문구사랑상품권(충전 5% 할인)과 라돈측정기 3일 무료 대여부터 정리해 뒀어요. 고르시면 신청까지 이어서 할게요.',
        ts: at(10, 12)
      }
    };

    var tasks = {
      ceo1: {
        id: 'ceo1', zone: 'ceo', owner: 'yura', done: false, progress: 50, createdAt: t - 3600e3,
        title: '이사 업체 최종 선정하고 계약하기',
        note: '영구크린 · 통인익스프레스 · KGB포장이사 · 로젠이사 방문견적 결과 확인 필요'
      },
      ceo2: {
        id: 'ceo2', zone: 'ceo', owner: 'jjangu', done: false, createdAt: t - 3000e3,
        title: '매일 밤 영어 프리토킹 카드 보내기',
        note: '22:00 · 해리·해나 각자 3분, 주제는 이틀씩 반복'
      },
      ceo3: {
        id: 'ceo3', zone: 'ceo', owner: 'yura', done: false, createdAt: t - 2000e3,
        title: '출석체크 대행할 사이트 목록 확정',
        note: '네이버는 영수증 퀴즈에서 멈춘 상태 · 추가할 사이트 정하기'
      },
      ceo4: {
        id: 'ceo4', zone: 'ceo', owner: 'muse', done: false, progress: 25, createdAt: t - 4000e3,
        title: '정부24 혜택 중 신청할 것 고르기',
        note: '동대문구사랑상품권 · 라돈측정기 대여 · EM발효액 등 신청 가능 13건'
      },

      life1: {
        id: 'life1', zone: 'life', owner: 'jjangu', done: false, createdAt: t - 5000e3,
        title: '폐기물 수거 1월 말에 신청',
        note: '2027-01-25 오전 10시 알림 예약됨 · 폐가전 무상방문수거 + 동대문구 대형폐기물'
      },
      life2: {
        id: 'life2', zone: 'life', owner: 'yura', done: false, createdAt: t - 6000e3,
        title: '전입신고·주소 이전 서류 챙기기',
        note: '이사 후 14일 안에 전입신고 · 대구 달서구 기준'
      },
      life3: {
        id: 'life3', zone: 'life', owner: 'jjangu', done: false, createdAt: t - 7000e3,
        title: '대구 달서구 기준으로 혜택 다시 조회',
        note: '이사 후 거주지 기준이 바뀌므로 보조금24 재조회'
      },
      life4: {
        id: 'life4', zone: 'life', owner: 'muse', done: false, progress: 25, createdAt: t - 8000e3,
        title: '인터넷·도시가스 이전 설치 예약',
        note: '이사 1주 전에 업체 연락'
      },
      life5: {
        id: 'life5', zone: 'life', owner: 'jjangu', done: true, createdAt: t - 9000e3,
        title: '방문견적 4곳 전화 접수하기',
        note: '2026-12-09 오전 9시 30분에 4곳 접수 완료'
      },

      eng1: {
        id: 'eng1', zone: 'english', owner: 'muse', done: false, createdAt: t - 1000e3,
        title: '해리 — 불규칙 과거형 연습 세트',
        note: 'go-went, eat-ate, buy-bought 등 10개로 짧게'
      },
      eng2: {
        id: 'eng2', zone: 'english', owner: 'muse', done: false, progress: 75, createdAt: t - 1200e3,
        title: '해나 — because로 두 문장 잇기',
        note: '"I like Roblox because it is fun." 같은 문장 연습'
      },
      eng3: {
        id: 'eng3', zone: 'english', owner: 'jjangu', done: false, createdAt: t - 1400e3,
        title: '이번 주 주제: 좋아하는 것 (2일씩 반복)',
        note: '관심사: 야구(삼성 라이온즈) · 남자아이돌 · 게임'
      },
      eng4: {
        id: 'eng4', zone: 'english', owner: 'jjangu', done: true, createdAt: t - 1600e3,
        title: '통화 톤 항상 밝고 경쾌하게 유지',
        note: '2026-12-13 조정 · 느리고 처지는 진행 금지'
      }
    };

    return {
      agents: agents,
      messages: messages,
      tasks: tasks,
      meta: {
        focus: '이사 업체 최종 선정',
        version: 1,
        seededAt: t,
        updatedAt: t
      }
    };
  }

  /* ── 상태 ─────────────────────────────────────────────── */
  var office = null;
  var dbUrl = '';
  var conn = 'local';        // local | connecting | live | error
  var connDetail = '';
  var streams = [];
  var sender = 'yura';
  var activeTab = 'chat';
  var lastMsgCount = 0;

  /* 파일 첨부: 첨부 데이터(Data URL)는 메시지의 attachments[].data 에 함께 저장한다
     (RTDB 보안 규칙이 /office/messages 새 메시지 생성만 허용해서 별도 파일 경로에는 쓸 수 없음) */
  var MAX_ATTACH = 4;
  var MAX_FILE_BYTES = 1.5 * 1024 * 1024;              /* 일반 파일 1개당 1.5MB */
  var MAX_DATA_CHARS = Math.round(2.1 * 1024 * 1024);  /* Data URL 길이 상한(원본 약 1.5MB) */
  var MAX_IMAGE_SRC_BYTES = 15 * 1024 * 1024;          /* 원본 이미지 상한(자동 축소) */
  var IMAGE_KEEP_BYTES = 350 * 1024;                   /* 이 이하는 원본 그대로 */
  var IMAGE_MAX_DIM = 1280;                            /* 긴 변 최대 픽셀 */
  var OFFICE_DATA_PATHS = ['/agents', '/messages', '/tasks', '/meta'];
  var pendingFiles = [];
  var fileCache = {};
  var fileErrors = {};
  var viewerAttachment = null;

  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  function blankState() {
    return { agents: {}, messages: {}, tasks: {}, meta: {} };
  }

  function normalize(raw) {
    var s = blankState();
    if (!raw || typeof raw !== 'object') return s;
    if (raw.agents && typeof raw.agents === 'object') s.agents = raw.agents;
    /* 클로드는 기본 비서: DB에 없어도 기본 정의로 표시하고, 값이 있으면 기본값 위에 병합 */
    s.agents = withDefaultAgents(s.agents);
    if (raw.messages && typeof raw.messages === 'object') s.messages = raw.messages;
    if (raw.tasks && typeof raw.tasks === 'object') s.tasks = raw.tasks;
    if (raw.meta && typeof raw.meta === 'object') s.meta = raw.meta;
    if (!s.meta.focus) s.meta.focus = '이사 업체 최종 선정';
    return s;
  }

  function loadLocal() {
    try {
      var raw = localStorage.getItem(LS_STATE);
      if (raw) return normalize(JSON.parse(raw));
    } catch (e) { /* 저장된 값이 깨졌으면 새로 시작 */ }
    return null;
  }

  function saveLocal() {
    try {
      localStorage.setItem(LS_STATE, JSON.stringify(office));
    } catch (e) { /* 저장 공간이 없어도 화면은 계속 동작 */ }
  }

  function agentList() {
    return Object.keys(office.agents)
      .map(function (k) { return office.agents[k]; })
      .filter(function (a) { return a && a.id; })
      .map(function (a, i) { return { a: a, i: i }; })
      .sort(function (x, y) {
        var ix = AGENT_ORDER.indexOf(x.a.id), iy = AGENT_ORDER.indexOf(y.a.id);
        if (ix === -1) ix = AGENT_ORDER.length;
        if (iy === -1) iy = AGENT_ORDER.length;
        return ix !== iy ? ix - iy : x.i - y.i;
      })
      .map(function (w) { return w.a; });
  }

  function agentById(id) {
    var list = agentList();
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  function toneOf(a) {
    var idx = typeof a.tone === 'number' ? a.tone % TONES.length : 0;
    return TONES[idx];
  }

  /* 오피스에서 뮤즈가 '백호'로 이름을 바꿔 화면 표시도 백호로 맞춘다 (DB id는 muse 유지)
     클로드(Claude)도 기본 비서라 표시 이름을 고정한다 (DB id는 claude) */
  function agentDisplayName(a) {
    if (!a) return '';
    if (a.id === 'muse') return '백호';
    if (a.id === 'claude') return '클로드';
    return a.name || '';
  }

  function agentDisplayLabel(a) {
    if (!a) return '';
    if (a.id === 'muse') return '백호 (Muse)';
    if (a.id === 'claude') return '클로드 (Claude)';
    return a.label || a.name || '';
  }

  function msgSenderName(m) {
    if (!m) return '';
    if (m.senderId === 'muse') return '백호 (Muse)';
    if (m.senderId === 'claude') return '클로드 (Claude)';
    return m.senderName || '';
  }

  function ownerLabel(id) {
    if (id === 'yura') return '대표';
    var a = agentById(id);
    return a ? agentDisplayName(a) : '미정';
  }

  /* ── Firebase 연결 ────────────────────────────────────── */
  var fbAuth = null;
  var authUser = null;
  var authBusy = false;
  var authError = '';
  var authFirst = false;
  var authReady = null;
  var authReadyResolve = null;
  var authRenderSig = null;

  function authCodeOf(err) {
    return (err && (err.code || err.errorCode)) || '';
  }

  function resolveAuthReady() {
    if (authReadyResolve) {
      var r = authReadyResolve;
      authReadyResolve = null;
      r();
    }
  }

  function handleAuthError(err) {
    var code = authCodeOf(err);
    var host = window.location.hostname || 'yura84444-byte.github.io';
    if (code === 'auth/unauthorized-domain') {
      authError = 'auth/unauthorized-domain · 이 도메인(' + host + ')은 아직 승인되지 않았어요. Firebase Console → Authentication → Settings → 승인된 도메인(Authorized domains)에 yura84444-byte.github.io 를 추가해 주세요.';
    } else if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      authError = '로그인 창이 닫혔어요. 다시 눌러서 로그인해 주세요.';
    } else if (code === 'auth/operation-not-allowed') {
      authError = 'Google 로그인이 아직 꺼져 있어요. Firebase Console → Authentication → Sign-in method에서 Google을 사용 설정해 주세요.';
    } else if (code === 'auth/network-request-failed') {
      authError = '네트워크 때문에 로그인하지 못했어요. 연결을 확인하고 다시 시도해 주세요.';
    } else if (code === 'auth/account-exists-with-different-credential') {
      authError = '이 이메일은 다른 로그인 방식으로 가입돼 있어요. Google 계정을 다시 확인해 주세요.';
    } else if (code === 'auth/web-storage-unsupported' || code === 'auth/operation-not-supported-in-this-environment') {
      authError = '이 브라우저에서는 로그인 창을 쓸 수 없어요. Chrome·Safari 최신 버전에서 다시 시도해 주세요.';
    } else {
      authError = 'Google 로그인에 실패했어요' + (code ? ' (' + code + ')' : '') + '. 다시 시도해 주세요.';
    }
    renderAuth();
  }

  function renderAuth() {
    var title = $('#auth-title');
    var sub = $('#auth-sub');
    var actions = $('#auth-actions');
    var errBox = $('#auth-error');
    if (!actions) return;

    /* 실시간 동기화로 화면이 자주 갱신돼도 버튼 DOM은 상태가 바뀔 때만 다시 그린다 */
    var sig = [
      authUser ? authUser.uid : '',
      authBusy ? '1' : '0',
      authError,
      authUser ? (authUser.displayName || '') : '',
      authUser ? (authUser.email || '') : ''
    ].join('|');
    if (sig === authRenderSig) return;
    authRenderSig = sig;

    var on = !!authUser;
    if (title) {
      title.textContent = on
        ? ((authUser.displayName || authUser.email || 'Google 계정') + ' 님, 로그인됐어요')
        : 'Google로 로그인해 주세요';
    }
    if (sub) {
      sub.textContent = on
        ? ((authUser.email || '') + (authUser.email ? ' · ' : '') + '인증 토큰으로 사무실 데이터를 동기화하고 있어요.')
        : '로그인하면 Firebase 인증 토큰으로 사무실을 안전하게 동기화해요. 로그인 전에도 화면은 그대로 볼 수 있어요.';
    }

    actions.innerHTML = '';
    if (on) {
      var mail = el('span', 'mini-pill ghost auth-mail', authUser.email || 'Google 계정');
      actions.appendChild(mail);
      var out = el('button', 'chip-btn auth-btn', authBusy ? '로그아웃 중…' : '로그아웃');
      out.id = 'btn-google-logout';
      out.type = 'button';
      out.disabled = authBusy;
      out.addEventListener('click', googleSignOut);
      actions.appendChild(out);
    } else {
      var b = el('button', 'chip-btn accent auth-btn', authBusy ? 'Google 로그인 여는 중…' : '🔐 Google로 로그인');
      b.id = 'btn-google-login';
      b.type = 'button';
      b.disabled = authBusy;
      b.addEventListener('click', googleSignIn);
      actions.appendChild(b);
    }

    if (errBox) {
      if (authError) { errBox.textContent = authError; errBox.hidden = false; }
      else { errBox.textContent = ''; errBox.hidden = true; }
    }

    var hp = $('#head-auth-pill');
    if (hp) {
      hp.classList.toggle('is-on', on);
      hp.title = on ? ((authUser.email || '') + ' · Google 로그인됨') : 'Google 로그인 상태 보기';
    }
    var hi = $('#head-auth-icon');
    if (hi) hi.textContent = on ? '✅' : '🔐';
    var ht = $('#head-auth-text');
    if (ht) ht.textContent = on ? '로그인됨' : '로그인';
  }

  function googleSignIn() {
    if (authBusy) return;
    if (!fbAuth || typeof firebase === 'undefined') {
      authError = 'Firebase 로그인을 불러오지 못했어요. 잠시 후 새로고침해 주세요.';
      renderAuth();
      return;
    }
    authBusy = true;
    authError = '';
    renderAuth();

    /* 로그인 창을 그냥 닫았을 때 버튼이 계속 잠기지 않도록 안전장치 */
    var watchdog = setTimeout(function () {
      if (authBusy) {
        authBusy = false;
        authError = '로그인 창이 닫혔거나 응답이 없어요. 다시 시도해 주세요.';
        renderAuth();
      }
    }, 90000);

    var provider = new firebase.auth.GoogleAuthProvider();
    try { provider.setCustomParameters({ prompt: 'select_account' }); } catch (e) {}

    return fbAuth.signInWithPopup(provider).then(function () {
      clearTimeout(watchdog);
      authBusy = false;
      renderAuth();
    }).catch(function (err) {
      clearTimeout(watchdog);
      var code = authCodeOf(err);
      var fallbackCodes = [
        'auth/popup-blocked',
        'auth/popup-blocked-by-browser',
        'auth/operation-not-supported-in-this-environment',
        'auth/web-storage-unsupported'
      ];
      if (fallbackCodes.indexOf(code) !== -1) {
        /* 팝업이 막히면 리다이렉트 로그인으로 폴백 */
        return fbAuth.signInWithRedirect(provider).catch(function (err2) {
          clearTimeout(watchdog);
          authBusy = false;
          handleAuthError(err2 || err);
        });
      }
      authBusy = false;
      handleAuthError(err);
    });
  }

  function googleSignOut() {
    if (!fbAuth || authBusy) return;
    authBusy = true;
    authError = '';
    renderAuth();
    fbAuth.signOut().then(function () {
      authBusy = false;
      renderAuth();
      toast('로그아웃했어요');
    }).catch(function (err) {
      authBusy = false;
      handleAuthError(err);
      toast('로그아웃하지 못했어요');
    });
  }

  function initFirebaseAuth() {
    if (typeof firebase === 'undefined' || !firebase.auth) {
      authReady = Promise.resolve();
      renderAuth();
      return;
    }
    authReady = new Promise(function (resolve) { authReadyResolve = resolve; });
    /* 5초 안에 인증 상태가 안 오면 로그인 없이 그대로 진행 */
    setTimeout(function () {
      if (authReadyResolve) { authFirst = true; resolveAuthReady(); }
    }, 5000);

    try {
      if (!firebase.apps || !firebase.apps.length) firebase.initializeApp(firebaseConfig);
      fbAuth = firebase.auth();
    } catch (e) {
      fbAuth = null;
      authReady = Promise.resolve();
      renderAuth();
      return;
    }

    /* 리다이렉트 로그인 복귀 처리 */
    fbAuth.getRedirectResult().then(function (result) {
      if (result && result.user) {
        authUser = result.user;
        authError = '';
        renderAuth();
      }
    }).catch(function (err) {
      authBusy = false;
      handleAuthError(err);
    });

    fbAuth.onAuthStateChanged(function (user) {
      var prev = authUser ? authUser.uid : '';
      var next = user ? user.uid : '';
      authUser = user || null;
      authBusy = false;
      if (user) authError = '';
      renderAuth();
      if (!authFirst) {
        authFirst = true;
        resolveAuthReady();
        return; /* 첫 연결은 boot()에서 이 상태로 시작 */
      }
      if (next !== prev) reconnectForAuth();
    });
  }

  function reconnectForAuth() {
    if (!dbUrl) return;
    closeStreams();
    fileErrors = {};
    setConn('connecting');
    loadRemote().then(function () {
      setConn('live');
      subscribe();
    }).catch(function (err) {
      setConn('error', (err && err.message) || '연결하지 못했어요');
    });
  }

  function getAuthToken() {
    var u = authUser || (fbAuth && fbAuth.currentUser) || null;
    if (u && typeof u.getIdToken === 'function') {
      return u.getIdToken().then(function (t) { return t || ''; }, function () { return ''; });
    }
    return Promise.resolve('');
  }

  function withAuth(url, token) {
    if (!token) return url;
    return url + (url.indexOf('?') === -1 ? '?' : '&') + 'auth=' + encodeURIComponent(token);
  }

  function officeUrl() {
    var base = dbUrl.replace(/\/+$/, '');
    base = base.replace(/\/office\.json$/, '');
    return base + '/office.json';
  }
  function baseUrl() {
    return dbUrl.replace(/\/+$/, '').replace(/\/office\.json$/, '');
  }
  function officeSubUrl(path) {
    return baseUrl() + '/office' + path + '.json';
  }
  function fileUrl(id) {
    return baseUrl() + '/office/files/' + encodeURIComponent(id) + '.json';
  }

  function setConn(state, detail) {
    conn = state;
    connDetail = detail || '';
    renderConn();
  }

  function connText() {
    if (conn === 'live') return '실시간 연결됨';
    if (conn === 'connecting') return '연결하는 중…';
    if (conn === 'error') return connDetail || '연결 끊김 · 로컬에 저장 중';
    return '로컬 데모 모드';
  }

  function renderConn() {
    var live = conn === 'live';
    var chip = $('#conn-chip');
    var chipText = $('#conn-chip-text');
    if (chip) {
      chip.classList.toggle('is-live', live);
      chip.title = conn === 'error' ? (connDetail || connText()) : 'AI 연동 설정 열기';
    }
    if (chipText) chipText.textContent = (conn === 'error' && connDetail) ? '연결 오류 · 로컬 저장 중' : connText();

    var st = $('#conn-status');
    var stText = $('#conn-status-text');
    if (st) st.classList.toggle('is-live', live);
    if (stText) stText.textContent = connText() + (dbUrl ? ' · ' + baseUrl() : '');

    var info = $('#sync-info');
    if (info) {
      if (conn === 'live') info.textContent = '실시간 연결됨 · Firebase Realtime Database';
      else if (conn === 'connecting') info.textContent = 'Firebase에 연결하는 중…';
      else if (conn === 'error') info.textContent = (connDetail || '연결 끊김') + ' · 지금은 이 브라우저에 저장돼요';
      else info.textContent = '로컬 데모 모드 · 이 브라우저에만 저장돼요';
    }
  }

  function firebaseHint(status) {
    if (status === 401 || status === 403) {
      return '권한이 막혔어요(HTTP ' + status + '). Realtime Database 규칙에서 .read / .write 를 true로 열어주세요.';
    }
    if (status === 404) {
      return '주소를 찾지 못했어요(HTTP 404). DB URL이 맞는지 확인해 주세요.';
    }
    return '연결하지 못했어요(HTTP ' + status + ').';
  }

  function fetchJson(url, options, timeoutMs) {
    var opts = options || {};
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = null;
    if (ctrl) {
      opts.signal = ctrl.signal;
      timer = setTimeout(function () { ctrl.abort(); }, timeoutMs || 8000);
    }
    return fetch(url, opts).then(function (res) {
      if (timer) clearTimeout(timer);
      return res;
    }, function (err) {
      if (timer) clearTimeout(timer);
      throw err;
    });
  }

  function loadRemote() {
    /* 첨부 데이터가 포함된 /office/messages는 커질 수 있어서 메타 데이터를 경로별로 나눠 읽는다 */
    return getAuthToken().then(function (token) {
      return Promise.all(OFFICE_DATA_PATHS.map(function (p) {
        return fetchJson(withAuth(officeSubUrl(p), token), { cache: 'no-store' }, 10000).then(function (res) {
          if (!res.ok) throw new Error(firebaseHint(res.status));
          return res.json();
        });
      }));
    }).then(function (parts) {
      var data = {};
      OFFICE_DATA_PATHS.forEach(function (p, i) { data[p.slice(1)] = parts[i]; });
      if (data.agents || data.messages || data.tasks || data.meta) {
        office = normalize(data);
        saveLocal();
        renderAll();
        return true;
      }
      // 비어 있는 DB → 지금 화면 상태를 사무실로 올려둔다
      return pushSnapshot().then(function () { return true; });
    });
  }

  function pushSnapshot() {
    if (!dbUrl) return Promise.resolve(false);
    /* PATCH라서 /office/files 같은 다른 경로는 건드리지 않는다 */
    var payload = {
      agents: office.agents || {},
      messages: office.messages || {},
      tasks: office.tasks || {},
      meta: office.meta || {}
    };
    return getAuthToken().then(function (token) {
      return fetchJson(withAuth(officeUrl(), token), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      }, 10000);
    }).then(function (res) {
      if (!res.ok) throw new Error(firebaseHint(res.status));
      return true;
    });
  }

  function pushPatch(patch, subPath) {
    if (!dbUrl) return Promise.resolve(false);
    var target = subPath ? officeUrl().replace(/\/office\.json$/, '/office' + subPath + '.json') : officeUrl();
    return getAuthToken().then(function (token) {
      return fetchJson(withAuth(target, token), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch)
      }, 8000);
    }).then(function (res) {
      if (!res.ok) throw new Error(firebaseHint(res.status));
      if (conn !== 'live') setConn('live');
      return true;
    }).catch(function (err) {
      setConn('error', (err && err.message) || '연결 오류');
      throw err;
    });
  }

  function postMessage(msg) {
    if (!dbUrl) return Promise.resolve(false);
    var target = officeUrl().replace(/\/office\.json$/, '/office/messages.json');
    return getAuthToken().then(function (token) {
      return fetchJson(withAuth(target, token), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(msg)
      }, 8000);
    }).then(function (res) {
      if (!res.ok) throw new Error(firebaseHint(res.status));
      return true;
    }).catch(function (err) {
      setConn('error', (err && err.message) || '연결 오류');
      throw err;
    });
  }

  function setAtPath(path, value) {
    var parts = String(path || '').split('/').filter(Boolean);
    var root = office;
    if (!parts.length) {
      if (value && typeof value === 'object') office = normalize(value);
      return;
    }
    for (var i = 0; i < parts.length - 1; i++) {
      var k = parts[i];
      if (!root[k] || typeof root[k] !== 'object') root[k] = {};
      root = root[k];
    }
    var last = parts[parts.length - 1];
    if (value === null || value === undefined) delete root[last];
    else root[last] = value;
  }

  function applyPut(path, data) {
    if (path === '/' || path === '') {
      office = normalize(data);
      return;
    }
    if (path === '/meta' || path === '/agents' || path === '/tasks' || path === '/messages') {
      office[path.slice(1)] = data && typeof data === 'object' ? data : {};
      if (path === '/agents') office.agents = withDefaultAgents(office.agents);
      return;
    }
    setAtPath(path, data);
  }

  function applyPatch(path, data) {
    if (!data || typeof data !== 'object') return;
    Object.keys(data).forEach(function (k) {
      applyPut((path === '/' ? '' : path) + '/' + k, data[k]);
    });
  }

  function closeStreams() {
    streams.forEach(function (s) { try { s.close(); } catch (e) {} });
    streams = [];
  }

  function joinStreamPath(prefix, rel) {
    var r = rel || '/';
    var full = (prefix || '') + (r === '/' ? '' : r);
    if (!full || full === '/') return '/';
    return full.replace(/\/+/g, '/');
  }

  function subscribe() {
    if (streams.length) { closeStreams(); }
    if (!dbUrl) { setConn('local'); return; }
    if (typeof EventSource === 'undefined') { setConn('error', '이 브라우저는 실시간 연결을 지원하지 않아요'); return; }

    setConn('connecting');
    getAuthToken().then(function (token) {
      if (!dbUrl) return;
      /* 메타 데이터를 경로별로 구독한다 (agents/tasks/meta의 변경이 messages를 다시 보내지 않게) */
      OFFICE_DATA_PATHS.forEach(function (p) {
        var s;
        try {
          s = new EventSource(withAuth(officeSubUrl(p), token));
        } catch (e) {
          setConn('error', '실시간 연결을 열 수 없어요');
          return;
        }
        streams.push(s);

        s.addEventListener('open', function () { setConn('live'); });
        s.addEventListener('keep-alive', function () { if (conn !== 'live') setConn('live'); });
        s.addEventListener('put', function (e) {
          var payload = parseEvent(e);
          if (!payload) return;
          applyPut(joinStreamPath(p, payload.path), payload.data === undefined ? null : payload.data);
          onRemoteChange();
          setConn('live');
        });
        s.addEventListener('patch', function (e) {
          var payload = parseEvent(e);
          if (!payload) return;
          applyPatch(joinStreamPath(p, payload.path), payload.data);
          onRemoteChange();
          setConn('live');
        });
        s.addEventListener('cancel', function () {
          setConn('error', '권한이 없어 실시간 연결이 닫혔어요');
        });
        s.addEventListener('auth_revoked', function () {
          setConn('error', '인증이 만료됐어요');
          var u = authUser || (fbAuth && fbAuth.currentUser);
          if (u && typeof u.getIdToken === 'function') {
            u.getIdToken(true).then(function () { subscribe(); }, function () {});
          }
        });
        s.onerror = function () {
          if (conn === 'live' || conn === 'connecting') setConn('error', '연결이 끊겨 다시 시도하는 중');
        };
      });
    });
  }

  function parseEvent(e) {
    try { return JSON.parse(e.data); } catch (err) { return null; }
  }

  var remoteRenderTimer = null;
  function onRemoteChange() {
    office.agents = withDefaultAgents(office.agents);
    saveLocal();
    if (remoteRenderTimer) clearTimeout(remoteRenderTimer);
    remoteRenderTimer = setTimeout(function () {
      remoteRenderTimer = null;
      renderAll();
    }, 60);
  }

  /* ── 렌더: 헤더·요약 ─────────────────────────────────── */
  function workingCount() {
    return agentList().filter(function (a) { return a.status === 'working'; }).length;
  }

  function renderHeader() {
    var list = agentList();
    var names = list.map(function (a) { return agentDisplayName(a); }).join('·');
    var head = $('#head-status');
    if (head) {
      head.textContent = '근무중 ' + (list.length + 1) + '명 · 대표 유라' + (names ? ' + 비서 ' + names : '');
    }
    var count = $('#agent-count');
    if (count) count.textContent = String(list.length);

    var sub = $('#chat-sub');
    if (sub) {
      sub.textContent = '부서원 ' + (list.length + 1) + '명 · 대표 유라' + (names ? ' · 비서 ' + names : '');
    }
    var date = $('#chat-date');
    if (date) date.textContent = todayLabel();
  }

  /* ── 바로가기: 통계 카드를 누르면 탭 전환 + 부드러운 스크롤 ── */
  function scrollToNode(node) {
    if (!node) {
      try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch (e) { window.scrollTo(0, 0); }
      return;
    }
    if (!node.scrollIntoView) return;
    try { node.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
    catch (e) { node.scrollIntoView(); }
  }

  function flashSection(node) {
    if (!node) return;
    node.classList.remove('is-flash');
    void node.offsetWidth; /* 같은 카드를 다시 눌러도 애니메이션이 처음부터 */
    node.classList.add('is-flash');
    window.setTimeout(function () { node.classList.remove('is-flash'); }, 1900);
  }

  function jumpToSection(tab, anchor, flash) {
    if (tab) setTab(tab);
    /* 탭이 막 열린 패널은 레이아웃이 한 프레임 뒤에 잡혀서 두 번 기다려요 */
    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        scrollToNode(anchor ? $(anchor) : null);
        if (flash) flashSection($(flash));
      });
    });
  }

  function statBox(value, label, title, jump) {
    var box = el('button', 'stat');
    box.type = 'button';
    box.appendChild(el('span', 'stat-value', String(value)));
    box.appendChild(el('span', 'stat-label', label));
    if (jump) {
      box.classList.add('is-jump');
      box.appendChild(el('span', 'stat-hint', '바로가기 →'));
      box.title = (title ? title + ' · ' : '') + jump.hint;
      box.setAttribute('aria-label', label + ' ' + value + ' · ' + jump.hint);
      box.addEventListener('click', function () {
        jumpToSection(jump.tab, jump.anchor, jump.flash);
      });
    } else if (title) {
      box.title = title;
    }
    return box;
  }

  function renderStats() {
    var wrap = $('#stats');
    if (!wrap) return;
    wrap.innerHTML = '';

    var list = agentList();
    var tasks = Object.keys(office.tasks).map(function (k) { return office.tasks[k]; }).filter(Boolean);
    var open = tasks.filter(function (t) { return !t.done; });
    var myTurn = open.filter(function (t) { return t.owner === 'yura'; }).length;
    var today = dayKey();
    var memos = 0;
    Object.keys(office.messages).forEach(function (k) {
      var m = office.messages[k];
      if (m && m.ts && dayKey(new Date(tsOf(m))) === today) memos += 1;
    });

    wrap.appendChild(statBox(workingCount() + '/' + list.length, '일하는 중', '일하는 중인 AI 비서 수', {
      tab: null, anchor: '#desks', flash: '#desks',
      hint: '비서 상태로 이동'
    }));
    wrap.appendChild(statBox(open.length, '오늘 맡긴 일', '아직 끝나지 않은 일', {
      tab: 'progress', anchor: '#view-progress .progress-overall', flash: '#view-progress .progress-overall',
      hint: '진행률로 이동'
    }));
    wrap.appendChild(statBox(myTurn, '내 차례', '대표가 처리할 일', {
      tab: 'progress', anchor: '#progress-yura', flash: '#progress-yura',
      hint: '대표(나) 할 일로 이동'
    }));
    wrap.appendChild(statBox(memos, '협업 메모', '오늘 남긴 협업 메모', {
      tab: 'chat', anchor: '#view-chat .chat-head', flash: '#messages',
      hint: '사내 채팅방으로 이동'
    }));

    renderPills();
  }

  function cycleStatus(id) {
    var a = agentById(id);
    if (!a) return;
    var cur = CYCLE.indexOf(a.status);
    var next = CYCLE[(cur + 1) % CYCLE.length];
    a.status = next;
    a.updatedAt = Date.now();
    if (next === 'idle') a.task = a.task || '다음 지시를 기다리는 중';
    renderAll();
    saveLocal();
    if (dbUrl) {
      var patch = {};
      patch[id] = a;
      pushPatch(patch, '/agents').catch(function () { /* 로컬에는 이미 반영됨 */ });
    }
    toast(agentDisplayName(a) + ' · ' + STATUS[next].label);
  }

  function renderPills() {
    var wrap = $('#agent-pills');
    if (!wrap) return;
    wrap.innerHTML = '';
    agentList().forEach(function (a) {
      var pill = el('div', 'agent-pill');
      pill.setAttribute('role', 'button');
      pill.setAttribute('tabindex', '0');
      pill.dataset.status = a.status;
      pill.dataset.id = a.id;
      pill.title = '누르면 상태가 바뀌어요 · ' + (a.task || '');

      var dot = el('span', 'dot');
      pill.appendChild(dot);
      if (a.emoji) pill.appendChild(el('span', 'emoji', a.emoji));
      pill.appendChild(el('span', 'pill-name', agentDisplayLabel(a)));
      pill.appendChild(el('span', 'pill-status', '· ' + (STATUS[a.status] || STATUS.idle).label));

      var edit = el('button', 'pill-edit', '✎');
      edit.type = 'button';
      edit.title = '하는 일 수정';
      edit.setAttribute('aria-label', agentDisplayName(a) + ' 하는 일 수정');
      edit.addEventListener('click', function (ev) {
        ev.stopPropagation();
        var next = window.prompt(agentDisplayName(a) + '이 지금 하는 일', a.task || '');
        if (next === null) return;
        var agent = agentById(a.id);
        if (!agent) return;
        agent.task = next.trim();
        agent.updatedAt = Date.now();
        renderAll();
        saveLocal();
        if (dbUrl) {
          var patch = {};
          patch[a.id] = agent;
          pushPatch(patch, '/agents').catch(function () {});
        }
        toast(agentDisplayName(a) + ' 업무를 바꿨어요');
      });
      pill.appendChild(edit);

      pill.addEventListener('click', function () { cycleStatus(a.id); });
      pill.addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); cycleStatus(a.id); }
      });

      wrap.appendChild(pill);
    });
  }

  /* ── 렌더: 평면도 ────────────────────────────────────── */
  function statusBadge(status) {
    var s = STATUS[status] || STATUS.idle;
    var b = el('span', 'status-badge ' + status);
    b.appendChild(el('i'));
    b.appendChild(document.createTextNode(s.label));
    return b;
  }

  function renderFloor() {
    var wrap = $('#desks');
    if (wrap) {
      wrap.innerHTML = '';
      var list = agentList();
      if (!list.length) {
        wrap.appendChild(el('p', 'desks-empty', '아직 초대한 AI가 없어요. “+ 새 AI 초대”로 들일 수 있어요.'));
      }
      list.forEach(function (a) {
        var desk = el('div', 'desk');
        desk.setAttribute('role', 'button');
        desk.setAttribute('tabindex', '0');
        desk.title = '누르면 ' + agentDisplayName(a) + ' 상태가 바뀌어요';

        var top = el('div', 'desk-top');
        var av = el('div', 'avatar', a.id === 'muse' ? '백' : (a.initial || agentDisplayName(a).charAt(0)));
        av.style.background = toneOf(a);
        top.appendChild(av);
        var meta = el('div');
        meta.appendChild(el('div', 'desk-name', agentDisplayLabel(a)));
        meta.appendChild(el('div', 'desk-role', a.role || '비서'));
        top.appendChild(meta);
        desk.appendChild(top);
        desk.appendChild(statusBadge(a.status));
        desk.appendChild(el('p', 'desk-task', a.task || '대기 중이에요'));

        desk.addEventListener('click', function () { cycleStatus(a.id); });
        desk.addEventListener('keydown', function (ev) {
          if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); cycleStatus(a.id); }
        });
        wrap.appendChild(desk);
      });
    }

    var focus = $('#ceo-focus');
    if (focus) focus.textContent = office.meta.focus || '오늘의 포커스를 정해보세요';

    var tasks = Object.keys(office.tasks).map(function (k) { return office.tasks[k]; }).filter(Boolean);
    var myTurn = tasks.filter(function (t) { return !t.done && t.owner === 'yura'; }).length;
    var mt = $('#ceo-myturn');
    if (mt) mt.textContent = '내 차례 ' + myTurn + '건';

    // 대표실 카드 안의 미완료 일 미리보기 (최대 3건)
    var preview = $('#ceo-tasks');
    if (preview) {
      preview.innerHTML = '';
      var open = tasks.filter(function (t) { return !t.done; })
        .sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); })
        .slice(0, 3);
      if (!open.length) {
        preview.appendChild(el('li', 'ceo-task-empty', '지금 맡겨둔 일이 없어요'));
      }
      open.forEach(function (t) {
        var li = el('li', 'ceo-task');
        li.appendChild(el('span', 'dot'));
        li.appendChild(el('span', 'ceo-task-title', t.title || ''));
        li.appendChild(el('span', 'ceo-task-owner', ownerLabel(t.owner)));
        preview.appendChild(li);
      });
    }

    var dd = dday();
    $$('#ceo-dday, #ceo-dday2, #move-dday').forEach(function (n) { n.textContent = dd; });

    var today = dayKey();
    var todayMsgs = messageList().filter(function (m) { return m.ts && dayKey(new Date(tsOf(m))) === today; });
    var lc = $('#lounge-count');
    if (lc) lc.textContent = '오늘 협업 메모 ' + todayMsgs.length + '건';
    var ll = $('#lounge-last');
    if (ll) {
      var last = todayMsgs[todayMsgs.length - 1];
      ll.textContent = last ? (msgSenderName(last) || '') + ' · ' + (last.text || attachmentSummary(last)) : '아직 메모가 없어요. 채팅방에서 첫 메모를 남겨보세요.';
    }
  }

  /* ── 파일 첨부 도우미 ────────────────────────────────── */
  function attachmentsOf(m) {
    var raw = m && m.attachments;
    if (!raw) return [];
    var arr = Array.isArray(raw) ? raw : Object.keys(raw).map(function (k) { return raw[k]; });
    return arr.filter(function (a) { return a && typeof a === 'object' && a.id; }).map(function (a) {
      var data = (typeof a.data === 'string' && a.data.indexOf('data:') === 0) ? a.data : '';
      return {
        id: String(a.id),
        name: a.name || '파일',
        type: a.type || '',
        size: Number(a.size) || 0,
        kind: a.kind === 'image' ? 'image' : 'file',
        data: data
      };
    });
  }

  function attachmentSummary(m) {
    var atts = attachmentsOf(m);
    if (!atts.length) return '';
    var imgs = atts.filter(function (a) { return a.kind === 'image'; }).length;
    var files = atts.length - imgs;
    var parts = [];
    if (imgs) parts.push('📷 사진 ' + imgs + '장');
    if (files) parts.push('📎 파일 ' + files + '개');
    return parts.join(' · ');
  }

  function fmtBytes(n) {
    n = Number(n) || 0;
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(n < 10240 ? 1 : 0) + ' KB';
    return (n / (1024 * 1024)).toFixed(n < 10 * 1024 * 1024 ? 1 : 0) + ' MB';
  }

  function fileEmoji(a) {
    var name = String((a && a.name) || '').toLowerCase();
    var type = String((a && a.type) || '').toLowerCase();
    var ext = name.indexOf('.') !== -1 ? name.slice(name.lastIndexOf('.') + 1) : '';
    if (ext === 'pdf' || type === 'application/pdf') return '📕';
    if (ext === 'hwp' || ext === 'hwpx') return '📘';
    if (ext === 'doc' || ext === 'docx' || ext === 'rtf' || type.indexOf('word') !== -1) return '📝';
    if (ext === 'xls' || ext === 'xlsx' || ext === 'csv' || type.indexOf('sheet') !== -1 || type.indexOf('excel') !== -1) return '📊';
    if (ext === 'ppt' || ext === 'pptx' || type.indexOf('presentation') !== -1) return '📽️';
    if (ext === 'zip' || ext === '7z' || ext === 'rar' || ext === 'alz' || ext === 'tar' || ext === 'gz') return '🗜️';
    if (ext === 'txt' || ext === 'md' || type.indexOf('text') === 0) return '📄';
    if (ext === 'png' || ext === 'jpg' || ext === 'jpeg' || ext === 'webp' || ext === 'gif' || type.indexOf('image') === 0) return '🖼️';
    return '📎';
  }

  function mimeOfDataUrl(d) {
    var m = /^data:([^;,]+)/i.exec(d || '');
    return m ? m[1] : '';
  }

  function dataUrlBytes(d) {
    var i = (d || '').indexOf(',');
    if (i < 0) return 0;
    var head = d.slice(0, i), body = d.slice(i + 1);
    if (/;base64/i.test(head)) {
      var pad = body.slice(-2) === '==' ? 2 : (body.slice(-1) === '=' ? 1 : 0);
      return Math.max(0, Math.floor(body.length * 3 / 4) - pad);
    }
    return body.length;
  }

  function dataUrlToBlob(dataUrl, fallbackType) {
    var comma = dataUrl.indexOf(',');
    var head = dataUrl.slice(5, comma);
    var body = dataUrl.slice(comma + 1);
    var type = head.split(';')[0] || fallbackType || 'application/octet-stream';
    if (!/;base64/i.test(head)) {
      return new Blob([decodeURIComponent(body)], { type: type });
    }
    var bin = atob(body);
    var len = bin.length;
    var bytes = new Uint8Array(len);
    for (var i = 0; i < len; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type: type });
  }

  function readFileAsDataUrl(file) {
    return new Promise(function (resolve, reject) {
      var fr = new FileReader();
      fr.onload = function () { resolve(String(fr.result || '')); };
      fr.onerror = function () { reject(new Error('파일을 읽지 못했어요')); };
      fr.readAsDataURL(file);
    });
  }

  function loadImageElement(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('이미지를 열지 못했어요')); };
      img.src = url;
    });
  }

  function encodeCanvas(img, scale, quality, mime) {
    var w = Math.max(1, Math.round((img.naturalWidth || img.width) * scale));
    var h = Math.max(1, Math.round((img.naturalHeight || img.height) * scale));
    var canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    var ctx = canvas.getContext('2d');
    if (mime === 'image/jpeg') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
    }
    ctx.drawImage(img, 0, 0, w, h);
    return canvas.toDataURL(mime, quality);
  }

  function compressImage(file) {
    return loadImageElement(file).then(function (img) {
      var w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
      if (!w || !h) throw new Error('이미지를 열지 못했어요');
      var baseScale = Math.min(1, IMAGE_MAX_DIM / Math.max(w, h));
      var probe = encodeCanvas(img, Math.min(baseScale, 0.25), 0.5, 'image/webp');
      var mime = probe.indexOf('data:image/webp') === 0 ? 'image/webp' : 'image/jpeg';
      var scales = [baseScale, baseScale * 0.75, baseScale * 0.55, baseScale * 0.4];
      var qualities = [0.85, 0.72, 0.6];
      for (var s = 0; s < scales.length; s++) {
        if (scales[s] <= 0) continue;
        for (var q = 0; q < qualities.length; q++) {
          var url = encodeCanvas(img, scales[s], qualities[q], mime);
          if (url.length <= MAX_DATA_CHARS) return url;
        }
      }
      throw new Error('이미지를 줄여도 너무 커요');
    });
  }

  function prepareImageAttachment(file, name) {
    // 작은 이미지는 원본 그대로(투명·움직이는 GIF 보존), 큰 이미지는 줄여서 저장
    if (file.size <= IMAGE_KEEP_BYTES) {
      return readFileAsDataUrl(file).then(function (dataUrl) {
        if (dataUrl.length <= MAX_DATA_CHARS) return dataUrl;
        return compressImage(file);
      });
    }
    return compressImage(file);
  }

  function prepareAttachment(file) {
    var name = file.name || '파일';
    var type = file.type || '';
    var isImage = /^image\//i.test(type) || /\.(png|jpe?g|gif|webp|bmp|heic|heif)$/i.test(name);
    if (isImage) {
      if (file.size > MAX_IMAGE_SRC_BYTES) {
        return Promise.reject(new Error('사진이 15MB를 넘어 첨부할 수 없어요'));
      }
      return prepareImageAttachment(file, name).then(function (dataUrl) {
        return {
          id: uid('f'),
          name: name,
          type: mimeOfDataUrl(dataUrl) || type || 'image/*',
          size: dataUrlBytes(dataUrl),
          kind: 'image',
          dataUrl: dataUrl
        };
      });
    }
    if (file.size > MAX_FILE_BYTES) {
      return Promise.reject(new Error('1.5MB를 넘는 파일은 첨부할 수 없어요'));
    }
    return readFileAsDataUrl(file).then(function (dataUrl) {
      if (dataUrl.length > MAX_DATA_CHARS) throw new Error('1.5MB를 넘는 파일은 첨부할 수 없어요');
      return {
        id: uid('f'),
        name: name,
        type: type,
        size: file.size,
        kind: 'file',
        dataUrl: dataUrl
      };
    });
  }

  function addPendingFiles(fileList) {
    var files = Array.prototype.slice.call(fileList || []);
    if (!files.length) return;
    var room = MAX_ATTACH - pendingFiles.length;
    if (room <= 0) {
      toast('한 메모에는 파일을 최대 ' + MAX_ATTACH + '개까지 붙일 수 있어요');
      return;
    }
    if (files.length > room) {
      toast('한 메모에 ' + MAX_ATTACH + '개까지라 ' + room + '개만 붙일게요');
      files = files.slice(0, room);
    }
    files.forEach(function (file) {
      var item = { key: uid('p'), name: file.name || '파일', state: 'reading', attachment: null, error: '' };
      pendingFiles.push(item);
      renderAttachTray();
      prepareAttachment(file).then(function (att) {
        item.state = 'ready';
        item.attachment = att;
        item.name = att.name;
        fileCache[att.id] = att.dataUrl;
        renderAttachTray();
      }).catch(function (err) {
        item.state = 'error';
        item.error = (err && err.message) || '첨부할 수 없어요';
        renderAttachTray();
        toast(item.name + ': ' + item.error);
      });
    });
  }

  function renderAttachTray() {
    var tray = $('#attach-tray');
    if (!tray) return;
    tray.innerHTML = '';
    if (!pendingFiles.length) { tray.hidden = true; return; }
    tray.hidden = false;
    pendingFiles.forEach(function (item) {
      var row = el('div', 'attach-item' + (item.state === 'error' ? ' is-error' : ''));
      var thumb = el('span', 'attach-item-thumb');
      if (item.state === 'ready' && item.attachment && item.attachment.kind === 'image') {
        var img = document.createElement('img');
        img.src = item.attachment.dataUrl;
        img.alt = '';
        thumb.appendChild(img);
      } else if (item.state === 'reading') {
        thumb.textContent = '…';
      } else if (item.state === 'error') {
        thumb.textContent = '⚠️';
      } else {
        thumb.textContent = fileEmoji(item.attachment || { name: item.name });
      }
      row.appendChild(thumb);
      var meta = el('span', 'attach-item-meta');
      meta.appendChild(el('span', 'attach-item-name', item.name));
      var sizeText;
      if (item.state === 'reading') sizeText = '준비하는 중…';
      else if (item.state === 'error') sizeText = item.error || '첨부할 수 없어요';
      else sizeText = fmtBytes(item.attachment.size) + (item.attachment.kind === 'image' ? ' · 이미지' : '');
      meta.appendChild(el('span', 'attach-item-size', sizeText));
      row.appendChild(meta);
      var x = el('button', 'attach-item-x', '✕');
      x.type = 'button';
      x.title = '첨부 취소';
      x.setAttribute('aria-label', item.name + ' 첨부 취소');
      x.addEventListener('click', function () {
        pendingFiles = pendingFiles.filter(function (p) { return p.key !== item.key; });
        renderAttachTray();
      });
      row.appendChild(x);
      tray.appendChild(row);
    });
  }

  function fetchFile(id) {
    if (fileCache[id]) return Promise.resolve(fileCache[id]);
    if (fileErrors[id] && Date.now() - fileErrors[id] < 15000) return Promise.resolve(null);
    if (!dbUrl) { fileErrors[id] = Date.now(); return Promise.resolve(null); }
    return getAuthToken().then(function (token) {
      return fetchJson(withAuth(fileUrl(id), token), { cache: 'no-store' }, 15000);
    }).then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.json();
    }).then(function (entry) {
      var data = entry && typeof entry === 'object' ? entry.data : (typeof entry === 'string' ? entry : '');
      if (typeof data !== 'string' || data.indexOf('data:') !== 0) throw new Error('empty');
      fileCache[id] = data;
      delete fileErrors[id];
      return data;
    }).catch(function () {
      fileErrors[id] = Date.now();
      return null;
    });
  }

  function downloadAttachment(a) {
    var ready = a.data || fileCache[a.id];
    var go = function (dataUrl) {
      if (!dataUrl) { toast('파일을 불러오지 못했어요. 로그인 상태를 확인해 주세요'); return; }
      try {
        var blob = dataUrlToBlob(dataUrl, a.type);
        var url = URL.createObjectURL(blob);
        var link = document.createElement('a');
        link.href = url;
        link.download = a.name || '첨부파일';
        link.rel = 'noopener';
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(function () { URL.revokeObjectURL(url); }, 5000);
      } catch (e) {
        toast('다운로드하지 못했어요');
      }
    };
    if (ready) { go(ready); return; }
    fetchFile(a.id).then(go);
  }

  function openViewer(a) {
    var modal = $('#modal-viewer');
    if (!modal) return;
    viewerAttachment = a;
    var nameEl = $('#viewer-name');
    if (nameEl) nameEl.textContent = a.name || '첨부 이미지';
    var metaEl = $('#viewer-meta');
    if (metaEl) metaEl.textContent = fmtBytes(a.size) + ' · 이미지';
    var img = $('#viewer-img');
    if (img) {
      img.alt = a.name || '첨부 이미지';
      img.removeAttribute('src');
      var inner = a.data || fileCache[a.id];
      if (inner) {
        img.src = inner;
      } else {
        fetchFile(a.id).then(function (d) {
          if (d && viewerAttachment && viewerAttachment.id === a.id) img.src = d;
          else if (!d) toast('이미지를 불러오지 못했어요. 로그인 상태를 확인해 주세요');
        });
      }
    }
    modal.hidden = false;
  }

  function closeViewer() {
    var modal = $('#modal-viewer');
    if (modal) modal.hidden = true;
    viewerAttachment = null;
    var img = $('#viewer-img');
    if (img) img.removeAttribute('src');
  }

  function renderImageAttachment(a) {
    var card = el('div', 'attachment is-image');
    var btn = el('button', 'attachment-thumb-btn is-loading');
    btn.type = 'button';
    btn.setAttribute('aria-label', a.name + ' 크게 보기');
    var img = document.createElement('img');
    img.alt = a.name || '첨부 이미지';
    img.loading = 'lazy';
    btn.appendChild(img);

    var apply = function (dataUrl) {
      if (!dataUrl) {
        btn.classList.remove('is-loading');
        btn.classList.add('is-error');
        return;
      }
      img.src = dataUrl;
      btn.classList.remove('is-loading', 'is-error');
    };
    if (a.data || fileCache[a.id]) {
      var ready = a.data || fileCache[a.id];
      fileCache[a.id] = ready;
      apply(ready);
    } else if (fileErrors[a.id] && Date.now() - fileErrors[a.id] < 15000) {
      btn.classList.remove('is-loading');
      btn.classList.add('is-error');
    } else {
      fetchFile(a.id).then(apply);
    }
    btn.addEventListener('click', function () { openViewer(a); });
    card.appendChild(btn);

    var foot = el('div', 'attachment-image-foot');
    foot.appendChild(el('span', 'attachment-image-name', a.name));
    var dl = el('button', 'attachment-dl', '⬇');
    dl.type = 'button';
    dl.title = '다운로드';
    dl.setAttribute('aria-label', a.name + ' 다운로드');
    dl.addEventListener('click', function () { downloadAttachment(a); });
    foot.appendChild(dl);
    card.appendChild(foot);
    return card;
  }

  function renderFileAttachment(a) {
    var card = el('div', 'attachment is-file');
    card.appendChild(el('span', 'attachment-icon', fileEmoji(a)));
    var meta = el('span', 'attachment-meta');
    meta.appendChild(el('span', 'attachment-name', a.name));
    meta.appendChild(el('span', 'attachment-size', fmtBytes(a.size)));
    card.appendChild(meta);
    var dl = el('button', 'attachment-dl', '⬇ 다운로드');
    dl.type = 'button';
    dl.setAttribute('aria-label', a.name + ' 다운로드');
    dl.addEventListener('click', function () { downloadAttachment(a); });
    card.appendChild(dl);
    return card;
  }

  function renderAttachments(atts) {
    var wrap = el('div', 'msg-attachments');
    atts.forEach(function (a) {
      if (a.kind === 'image') wrap.appendChild(renderImageAttachment(a));
      else wrap.appendChild(renderFileAttachment(a));
    });
    return wrap;
  }

  /* ── 렌더: 채팅 ──────────────────────────────────────── */
  function messageList() {
    var byId = {};
    Object.keys(office.messages).forEach(function (key) {
      var m = office.messages[key];
      if (!m || typeof m !== 'object' || (!m.text && !attachmentsOf(m).length)) return;
      var id = m.id || key;
      var entry = { key: key, m: m };
      if (!byId[id]) { byId[id] = entry; return; }
      // 서버 키를 가진 항목을 우선 (임시 로컬 항목 정리)
      if (byId[id].key.indexOf('local_') === 0 && key.indexOf('local_') !== 0) byId[id] = entry;
    });
    return Object.keys(byId).map(function (id) { return byId[id].m; }).sort(function (a, b) {
      return tsOf(a) - tsOf(b);
    });
  }

  function renderMessages() {
    var wrap = $('#messages');
    if (!wrap) return;
    var list = messageList();
    var shouldScroll = list.length !== lastMsgCount || activeTab === 'chat';
    wrap.innerHTML = '';

    if (!list.length) {
      wrap.appendChild(el('p', 'msg-empty', '아직 대화가 없어요. 아래에서 첫 협업 메모를 남겨보세요.'));
    }

    list.forEach(function (m) {
      var isMe = m.senderId === 'yura';
      var agent = agentById(m.senderId);
      var row = el('div', 'msg' + (isMe ? ' is-me' : ''));

      var av = el('div', 'msg-avatar', isMe ? '유' : (m.senderId === 'muse' ? '백' : ((agent && agent.initial) || (m.senderName || '?').charAt(0))));
      av.style.background = isMe ? YURA.tone : (agent ? toneOf(agent) : TONES[2]);
      row.appendChild(av);

      var body = el('div', 'msg-body');
      var who = el('div', 'msg-who');
      who.appendChild(el('span', 'msg-name', msgSenderName(m) || (isMe ? '대표(나)' : '직원')));
      if (m.role) who.appendChild(el('span', 'msg-role', m.role));
      body.appendChild(who);
      var atts = attachmentsOf(m);
      if (m.text) body.appendChild(el('div', 'msg-bubble', m.text));
      if (atts.length) body.appendChild(renderAttachments(atts));
      body.appendChild(el('span', 'msg-time', fmtTime(tsOf(m))));
      row.appendChild(body);

      wrap.appendChild(row);
    });

    if (shouldScroll) {
      requestAnimationFrame(function () { wrap.scrollTop = wrap.scrollHeight; });
    }
    lastMsgCount = list.length;
  }

  function renderSenderPills() {
    var wrap = $('#sender-pills');
    if (!wrap) return;
    wrap.innerHTML = '';

    var people = [{ id: 'yura', label: '대표(나)' }].concat(agentList().map(function (a) {
      return { id: a.id, label: agentDisplayLabel(a) };
    }));

    people.forEach(function (p) {
      var b = el('button', 'sender-pill' + (sender === p.id ? ' is-active' : ''), p.label);
      b.type = 'button';
      b.dataset.sender = p.id;
      b.setAttribute('aria-pressed', sender === p.id ? 'true' : 'false');
      b.addEventListener('click', function () {
        sender = p.id;
        try { localStorage.setItem(LS_SENDER, sender); } catch (e) {}
        renderSenderPills();
      });
      wrap.appendChild(b);
    });
  }

  function renderQuickChips() {
    var wrap = $('#quick-chips');
    if (!wrap) return;
    wrap.innerHTML = '';
    QUICK.forEach(function (q) {
      var b = el('button', 'quick-chip', q);
      b.type = 'button';
      b.addEventListener('click', function () {
        var input = $('#message-input');
        if (input) { input.value = q; input.focus(); }
      });
      wrap.appendChild(b);
    });
  }

  function submitComposer() {
    var input = $('#message-input');
    var text = input ? input.value : '';
    if (pendingFiles.some(function (p) { return p.state === 'reading'; })) {
      toast('파일을 준비하고 있어요. 잠시만 기다려 주세요');
      return;
    }
    if (pendingFiles.some(function (p) { return p.state === 'error'; })) {
      toast('첨부할 수 없는 파일이 있어요. ✕로 빼 주세요');
      return;
    }
    var atts = pendingFiles.map(function (p) { return p.attachment; }).filter(Boolean);
    if (!String(text || '').trim() && !atts.length) {
      if (input) input.focus();
      return;
    }
    pendingFiles = [];
    renderAttachTray();
    sendMessage(text, atts);
    if (input) { input.value = ''; input.focus(); }
  }

  function sendMessage(text, attachments) {
    var msg = String(text || '').trim();
    var atts = attachments || [];
    if (!msg && !atts.length) return false;
    var a = agentById(sender);
    var now = Date.now();
    var metas = atts.map(function (att) {
      return {
        id: att.id,
        name: att.name,
        type: att.type || '',
        size: att.size || 0,
        kind: att.kind === 'image' ? 'image' : 'file',
        data: att.dataUrl
      };
    });
    var out = {
      id: uid('m'),
      senderId: sender,
      senderName: sender === 'yura' ? '대표(나)' : (a ? agentDisplayLabel(a) : '직원'),
      role: sender === 'yura' ? '대표' : (a ? (a.role || '비서') : '비서'),
      text: msg,
      ts: now
    };
    if (metas.length) out.attachments = metas;
    // 화면에 먼저 반영(임시 키) → Firebase에는 파일 → 메시지 순서로 저장
    var tempKey = 'local_' + out.id;
    office.messages[tempKey] = out;
    renderAll();
    saveLocal();

    if (dbUrl) {
      postMessage(out).catch(function () {
        toast(atts.length ? '파일을 올리지 못했어요. 로그인 상태와 연결을 확인해 주세요' : '전송은 못 했지만 이 브라우저에는 저장했어요');
      });
    }
    return true;
  }

  /* ── 렌더: 태스크 ────────────────────────────────────── */
  function renderTasks() {
    ZONES.forEach(function (zone) {
      var list = $('#tasks-' + zone);
      if (!list) return;
      list.innerHTML = '';

      var items = Object.keys(office.tasks)
        .map(function (k) { return office.tasks[k]; })
        .filter(function (t) { return t && t.zone === zone; })
        .sort(function (a, b) {
          if (!!a.done !== !!b.done) return a.done ? 1 : -1;
          return (b.createdAt || 0) - (a.createdAt || 0);
        });

      if (!items.length) {
        list.appendChild(el('li', 'msg-empty', '아직 맡긴 일이 없어요.'));
      }

      items.forEach(function (t) {
        var li = el('li', 'task-item' + (t.done ? ' is-done' : ''));

        var check = document.createElement('input');
        check.type = 'checkbox';
        check.className = 'task-check';
        check.checked = !!t.done;
        check.setAttribute('aria-label', (t.title || '일') + ' 완료');
        check.addEventListener('change', function () { toggleTask(t.id, check.checked); });
        li.appendChild(check);

        var main = el('div', 'task-main');
        main.appendChild(el('p', 'task-title', t.title || ''));
        if (t.note) main.appendChild(el('p', 'task-note', t.note));
        li.appendChild(main);

        li.appendChild(el('span', 'task-owner', ownerLabel(t.owner)));

        var del = el('button', 'task-del', '✕');
        del.type = 'button';
        del.setAttribute('aria-label', '이 일 지우기');
        del.addEventListener('click', function () { deleteTask(t.id); });
        li.appendChild(del);

        list.appendChild(li);
      });

      var count = $('[data-count="' + zone + '"]');
      if (count) {
        var open = items.filter(function (t) { return !t.done; }).length;
        count.textContent = open + ' / ' + items.length;
      }
    });
  }

  function toggleTask(id, done) {
    var t = office.tasks[id];
    if (!t) return;
    t.done = !!done;
    t.doneAt = done ? Date.now() : null;
    t.progress = done ? 100 : 0;
    renderAll();
    saveLocal();
    if (dbUrl) {
      var patch = {};
      patch[id] = t;
      pushPatch(patch, '/tasks').catch(function () {});
    }
    toast(done ? '완료로 표시했어요' : '다시 할 일로 되돌렸어요');
  }

  function deleteTask(id) {
    var t = office.tasks[id];
    if (!t) return;
    delete office.tasks[id];
    renderAll();
    saveLocal();
    if (dbUrl) {
      var patch = {};
      patch[id] = null;
      pushPatch(patch, '/tasks').catch(function () {});
    }
    toast('일을 지웠어요');
  }

  function addTask(zone, title, owner) {
    var id = uid('t');
    office.tasks[id] = {
      id: id, zone: zone, owner: owner || 'yura',
      title: title, note: '', done: false, createdAt: Date.now()
    };
    renderAll();
    saveLocal();
    if (dbUrl) {
      var patch = {};
      patch[id] = office.tasks[id];
      pushPatch(patch, '/tasks').catch(function () {});
    }
    toast('맡길 일을 적었어요');
  }

  /* ── 렌더: 진행률 ───────────────────────────────────── */
  // 일 하나의 진행률: 완료면 100, 아니면 progress(0~100), 없으면 0
  function taskPct(t) {
    if (!t) return 0;
    if (t.done) return 100;
    var v = typeof t.progress === 'number' ? t.progress : 0;
    if (!isFinite(v)) return 0;
    return Math.max(0, Math.min(100, Math.round(v)));
  }

  function allTasks() {
    return Object.keys(office.tasks)
      .map(function (k) { return office.tasks[k]; })
      .filter(function (t) { return t && typeof t === 'object'; });
  }

  function avgPct(list) {
    if (!list || !list.length) return 0;
    var sum = list.reduce(function (acc, t) { return acc + taskPct(t); }, 0);
    return Math.round(sum / list.length);
  }

  function nextPct(v) {
    if (v >= 100) return 0;
    return (Math.floor(v / 25) + 1) * 25;
  }

  // 진행률 바를 이전 값에서 새 값으로 부드럽게 움직인다
  var progressShown = {};
  function fillBar(fill, value, key) {
    if (!fill) return;
    var prev = progressShown[key];
    fill.style.width = (typeof prev === 'number' ? prev : 0) + '%';
    progressShown[key] = value;
    requestAnimationFrame(function () { fill.style.width = value + '%'; });
  }

  // 담당자별 카드에 넣을 사람 목록 (대표 → 비서들 → 목록에 없는 담당자)
  function progressPeople() {
    var people = [{
      id: 'yura', label: YURA.name, role: '대표', initial: YURA.initial, tone: YURA.tone, status: ''
    }];
    agentList().forEach(function (a) {
      people.push({
        id: a.id,
        label: agentDisplayLabel(a),
        role: a.role || '비서',
        initial: a.id === 'muse' ? '백' : (a.initial || (a.name || '?').charAt(0)),
        tone: toneOf(a),
        status: a.status || ''
      });
    });
    var known = {};
    people.forEach(function (p) { known[p.id] = true; });
    allTasks().forEach(function (t) {
      var id = t.owner || 'unknown';
      if (known[id]) return;
      known[id] = true;
      people.push({
        id: id, label: '담당 미정', role: '사무실에 없는 담당',
        initial: '?', tone: TONES[2], status: ''
      });
    });
    return people;
  }

  function progressTaskRow(t) {
    var pct = taskPct(t);
    var li = el('li', 'ptask' + (t.done ? ' is-done' : ''));
    if (t.note) li.title = t.note;

    var check = document.createElement('input');
    check.type = 'checkbox';
    check.className = 'task-check';
    check.checked = !!t.done;
    check.setAttribute('aria-label', (t.title || '일') + ' 완료');
    check.addEventListener('change', function () { toggleTask(t.id, check.checked); });
    li.appendChild(check);

    var main = el('div', 'ptask-main');
    main.appendChild(el('span', 'zone-tag', ZONE_LABEL[t.zone] || '기타'));
    main.appendChild(el('span', 'ptask-title', t.title || ''));
    li.appendChild(main);

    var next = nextPct(pct);
    var pill = el('button', 'pct-pill' + (pct >= 100 ? ' is-full' : ''), pct + '%');
    pill.type = 'button';
    pill.title = pct >= 100 ? '누르면 0%로 되돌려요' : '누르면 ' + next + '%로 올라가요';
    pill.setAttribute('aria-label', (t.title || '일') + ' 진행률 ' + pct + '% · 누르면 ' + next + '%');
    pill.addEventListener('click', function () { setTaskProgress(t.id, next); });
    li.appendChild(pill);

    return li;
  }

  function setTaskProgress(id, val) {
    var t = office.tasks[id];
    if (!t) return;
    var v = Math.max(0, Math.min(100, Math.round(isFinite(val) ? val : 0)));
    t.progress = v;
    t.done = v >= 100;
    t.doneAt = t.done ? Date.now() : null;
    renderAll();
    saveLocal();
    if (dbUrl) {
      var patch = {};
      patch[id] = t;
      pushPatch(patch, '/tasks').catch(function () {});
    }
    toast(v >= 100 ? '완료로 표시했어요' : '진행률 ' + v + '%로 바꿨어요');
  }

  function renderProgress() {
    if (!$('#view-progress')) return;

    var tasks = allTasks();
    var doneCount = tasks.filter(function (t) { return !!t.done; }).length;
    var overall = avgPct(tasks);

    var pill = $('#progress-head-pill');
    if (pill) pill.textContent = '전체 ' + overall + '%';

    var headPct = $('#head-progress');
    if (headPct) headPct.textContent = overall + '%';

    var valueEl = $('#progress-overall-value');
    if (valueEl) valueEl.textContent = '완료 ' + doneCount + ' / 전체 ' + tasks.length;

    var pctEl = $('#progress-overall-pct');
    if (pctEl) pctEl.textContent = overall + '%';

    var overallBar = $('#progress-overall-bar');
    if (overallBar) {
      overallBar.setAttribute('aria-valuenow', String(overall));
      overallBar.setAttribute('aria-label', '오피스 전체 진행률 ' + overall + '%');
    }
    fillBar($('#progress-overall-fill'), overall, '__overall__');

    var wrap = $('#progress-people');
    if (!wrap) return;
    wrap.innerHTML = '';

    progressPeople().forEach(function (p) {
      var mine = tasks.filter(function (t) { return (t.owner || 'unknown') === p.id; })
        .sort(function (a, b) {
          if (!!a.done !== !!b.done) return a.done ? 1 : -1;
          var za = ZONES.indexOf(a.zone), zb = ZONES.indexOf(b.zone);
          if (za !== zb) return za - zb;
          return (b.createdAt || 0) - (a.createdAt || 0);
        });
      var finished = mine.filter(function (t) { return !!t.done; }).length;
      var pct = avgPct(mine);

      var card = el('article', 'person-card');
      card.id = 'progress-' + p.id;
      card.dataset.owner = p.id;

      var head = el('header', 'person-head');
      var av = el('div', 'avatar', p.initial);
      av.style.background = p.tone;
      head.appendChild(av);

      var meta = el('div', 'person-meta');
      meta.appendChild(el('span', 'person-name', p.label));
      var sub = p.role || '';
      if (p.status && STATUS[p.status]) sub = sub ? sub + ' · ' + STATUS[p.status].label : STATUS[p.status].label;
      if (sub) meta.appendChild(el('span', 'person-role', sub));
      head.appendChild(meta);

      head.appendChild(el('span', 'person-badge', mine.length
        ? pct + '% · ' + finished + '/' + mine.length + '건 완료'
        : '0% · 맡은 일 없음'));
      card.appendChild(head);

      var bar = el('div', 'bar');
      bar.setAttribute('role', 'progressbar');
      bar.setAttribute('aria-valuemin', '0');
      bar.setAttribute('aria-valuemax', '100');
      bar.setAttribute('aria-valuenow', String(pct));
      bar.setAttribute('aria-label', p.label + ' 진행률 ' + pct + '%');
      var fill = el('span', 'bar-fill');
      bar.appendChild(fill);
      card.appendChild(bar);
      fillBar(fill, pct, 'person:' + p.id);

      var ul = el('ul', 'person-tasks');
      if (!mine.length) ul.appendChild(el('li', 'person-empty', '아직 맡은 일이 없어요'));
      mine.forEach(function (t) { ul.appendChild(progressTaskRow(t)); });
      card.appendChild(ul);

      wrap.appendChild(card);
    });
  }

  /* ── 렌더: 담당자 선택├ ─────────────────────────────── */
  function renderOwnerSelects() {
    var people = [{ id: 'yura', label: '대표' }].concat(agentList().map(function (a) {
      return { id: a.id, label: agentDisplayName(a) };
    }));

    $$('.task-add select').forEach(function (sel) {
      var prev = sel.value;
      var first = sel.dataset.first || 'yura';
      var ordered = people.slice().sort(function (a, b) {
        if (a.id === first) return -1;
        if (b.id === first) return 1;
        return 0;
      });
      sel.innerHTML = '';
      ordered.forEach(function (p) {
        var o = document.createElement('option');
        o.value = p.id;
        o.textContent = p.label;
        sel.appendChild(o);
      });
      var keep = ordered.some(function (p) { return p.id === prev; }) ? prev : first;
      if (ordered.some(function (p) { return p.id === keep; })) sel.value = keep;
    });
  }

  /* ── 렌더: 대표실 포커스 ─────────────────────────────── */
  function renderFocus() {
    var input = $('#focus-input');
    if (input && document.activeElement !== input) {
      input.value = office.meta.focus || '';
    }
  }

  /* ── 전체 렌더 ───────────────────────────────────────── */
  function renderAll() {
    renderHeader();
    renderStats();
    renderFloor();
    renderMessages();
    renderSenderPills();
    renderTasks();
    renderProgress();
    renderOwnerSelects();
    renderFocus();
    renderConn();
    renderInvited();
    renderAuth();
  }

  /* ── 탭 ──────────────────────────────────────────────── */
  function renderMapSelection() {
    $$('.room-zone').forEach(function (z) {
      var on = z.dataset.tab === activeTab;
      z.classList.toggle('is-active', on);
      z.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  function scrollToActiveView() {
    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        var v = document.getElementById('view-' + activeTab);
        if (v) scrollToNode(v);
      });
    });
  }

  function setTab(name) {
    activeTab = name;
    $$('.tab').forEach(function (t) {
      var on = t.dataset.tab === name;
      t.classList.toggle('is-active', on);
      t.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    $$('.view').forEach(function (v) {
      v.classList.toggle('is-active', v.id === 'view-' + name);
    });
    renderMapSelection();
    if (name === 'chat') {
      var wrap = $('#messages');
      if (wrap) requestAnimationFrame(function () { wrap.scrollTop = wrap.scrollHeight; });
    }
  }

  /* ── 모달 ────────────────────────────────────────────── */
  function openModal(id) {
    var m = document.getElementById(id);
    if (!m) return;
    m.hidden = false;
    if (id === 'modal-connect') {
      var input = $('#db-url-input');
      if (input) input.value = dbUrl || '';
      renderConn();
    }
    if (id === 'modal-invite') renderInvited();
    var focusable = m.querySelector('input, button');
    if (focusable) setTimeout(function () { focusable.focus(); }, 60);
  }

  function closeModal(id) {
    var m = document.getElementById(id);
    if (m) m.hidden = true;
  }

  function renderInvited() {
    var wrap = $('#invited-list');
    if (!wrap) return;
    wrap.innerHTML = '';
    var extra = agentList().filter(function (a) { return a.id !== 'jjangu' && a.id !== 'muse' && a.id !== 'claude'; });
    if (!extra.length) {
      wrap.appendChild(el('p', 'invited-empty', '아직 더 초대한 AI가 없어요.'));
      return;
    }
    extra.forEach(function (a) {
      var row = el('div', 'invited-row');
      var av = el('div', 'avatar', a.id === 'muse' ? '백' : (a.id === 'claude' ? 'C' : (a.initial || a.name.charAt(0))));
      av.style.background = toneOf(a);
      row.appendChild(av);
      var g = el('div', 'grow');
      g.appendChild(el('div', '', agentDisplayLabel(a)));
      g.appendChild(el('div', 'muted', (a.role || '비서') + ' · ' + (STATUS[a.status] || STATUS.idle).label));
      row.appendChild(g);
      var del = el('button', 'task-del', '✕');
      del.type = 'button';
      del.title = '초대 취소';
      del.addEventListener('click', function () { removeAgent(a.id); });
      row.appendChild(del);
      wrap.appendChild(row);
    });
  }

  function addAgent(data) {
    var list = agentList();
    var id = uid('ai');
    office.agents[id] = {
      id: id,
      name: data.name,
      label: data.label || data.name,
      role: data.role || '비서',
      emoji: data.emoji || '🤖',
      initial: data.name.charAt(0),
      status: 'working',
      task: data.task || '새로 합류했어요. 첫 업무를 기다리는 중',
      tone: list.length % TONES.length,
      updatedAt: Date.now()
    };
    renderAll();
    saveLocal();
    if (dbUrl) {
      var patch = {};
      patch[id] = office.agents[id];
      pushPatch(patch, '/agents').catch(function () {});
    }
    toast(data.name + ' 합류 완료 — 사무실에 들였어요');
  }

  function removeAgent(id) {
    var a = agentById(id);
    if (!a) return;
    if (!window.confirm('“' + a.name + '” 님을 사무실에서 내보낼까요?')) return;
    delete office.agents[id];
    if (sender === id) sender = 'yura';
    renderAll();
    saveLocal();
    if (dbUrl) {
      var patch = {};
      patch[id] = null;
      pushPatch(patch, '/agents').catch(function () {});
    }
    toast('“' + a.name + '” 님을 내보냈어요');
  }

  /* ── 연동 테스트 ─────────────────────────────────────── */
  function normalizeDbUrl(v) {
    var s = String(v || '').trim();
    if (!s) return '';
    if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
    s = s.replace(/\/+$/, '');
    s = s.replace(/\/office(\.json)?$/i, '');
    return s;
  }

  function testConnection() {
    var input = $('#db-url-input');
    var btn = $('#btn-test-save');
    var url = normalizeDbUrl(input ? input.value : '');
    if (!url) {
      toast('DB URL을 먼저 붙여넣어 주세요');
      if (input) input.focus();
      return;
    }
    if (!/^https?:\/\/[^/]+\.[^/]+/i.test(url)) {
      toast('주소 형식을 확인해 주세요 (예: https://xxx-default-rtdb.firebaseio.com)');
      return;
    }

    var prevText = btn ? btn.textContent : '';
    if (btn) { btn.disabled = true; btn.textContent = '확인 중…'; }

    var probe = url + '/office/agents.json';
    getAuthToken().then(function (token) {
      return fetchJson(withAuth(probe, token), { cache: 'no-store' }, 9000);
    }).then(function (res) {
      if (!res.ok) throw new Error(firebaseHint(res.status));
      return res.json().catch(function () { return null; });
    }).then(function (data) {
      dbUrl = url;
      try { localStorage.setItem(LS_DB, dbUrl); localStorage.removeItem(LS_DB_OFF); } catch (e) {}
      var hasRemote = data && typeof data === 'object' && Object.keys(data).length > 0;
      if (hasRemote) {
        return loadRemote().then(function () {
          setConn('live');
          subscribe();
          toast('연결됐어요! 백호의 사무실 데이터를 불러왔어요');
        });
      }
      // 빈 DB → 지금 화면 상태를 올린다
      renderAll();
      return pushSnapshot().then(function () {
        setConn('live');
        subscribe();
        toast('연결됐어요! 지금 사무실 상태를 DB에 올렸어요');
      });
    }).catch(function (err) {
      setConn('error', (err && err.message) || '연결하지 못했어요');
      toast((err && err.message) || '연결하지 못했어요. URL과 규칙을 확인해 주세요');
    }).then(function () {
      if (btn) { btn.disabled = false; btn.textContent = prevText || '연결 테스트 및 저장'; }
      renderConn();
      updateGuide();
    });
  }

  function disconnect() {
    dbUrl = '';
    try { localStorage.removeItem(LS_DB); localStorage.setItem(LS_DB_OFF, '1'); } catch (e) {}
    closeStreams();
    setConn('local');
    updateGuide();
    toast('로컬 데모 모드로 돌아왔어요');
  }

  var guidePathsText = '';

  function updateGuide() {
    var base = dbUrl ? baseUrl() : 'https://your-project-default-rtdb.firebaseio.com';
    var rows = [
      { method: 'GET', path: '/office.json', desc: '전체 상태 읽기' },
      { method: 'GET', path: '/office/agents/muse.json', desc: '백호 상태 읽기' },
      { method: 'PATCH', path: '/office/agents/muse.json', desc: '백호 상태 쓰기 (status · task)' },
      { method: 'PATCH', path: '/office/agents/claude.json', desc: '클로드 상태 쓰기 (status · task)' },
      { method: 'POST', path: '/office/messages.json', desc: '채팅 메모 추가 (push id, attachments[].data 에 첨부 Data URL 포함)' },
      { method: 'PATCH', path: '/office/tasks/<taskId>.json', desc: '일 진행률·완료 처리 ({"progress": 50, "done": false})' },
      { method: 'GET', path: '/office.json  (Accept: text/event-stream)', desc: '실시간 구독 (SSE)' }
    ];
    var paths = $('#guide-paths');
    if (paths) {
      paths.innerHTML = '';
      rows.forEach(function (r) {
        var row = el('div', 'path-row');
        row.appendChild(el('span', 'method ' + r.method.toLowerCase(), r.method));
        row.appendChild(el('code', null, base + r.path));
        row.appendChild(el('span', 'path-desc', r.desc));
        paths.appendChild(row);
      });
      guidePathsText = rows.map(function (r) {
        return r.method + ' ' + base + r.path + '   — ' + r.desc;
      }).join('\n');
    }
    var patchEl = $('#guide-patch');
    if (patchEl) {
      patchEl.textContent =
        'curl -X PATCH "' + base + '/office/agents/muse.json" \\\n' +
        '  -H "Content-Type: application/json" \\\n' +
        "  -d '{\"status\":\"working\",\"task\":\"오늘 밤 영어 주제 2일차 준비하는 중\",\"updatedAt\":\"" + new Date().toISOString() + "\"}'";
    }
    var postEl = $('#guide-post');
    if (postEl) {
      postEl.textContent =
        'curl -X POST "' + base + '/office/messages.json" \\\n' +
        '  -H "Content-Type: application/json" \\\n' +
        "  -d '{\"senderId\":\"muse\",\"senderName\":\"백호 (Muse)\",\"role\":\"비서 · Muse\",\"text\":\"주제 2일차 준비 끝났어요!\",\"ts\":" + Date.now() + "}'";
    }
    var sseEl = $('#guide-sse');
    if (sseEl) {
      sseEl.textContent = 'curl -N "' + base + '/office.json" \\\n  -H "Accept: text/event-stream"';
    }
  }

  function copyText(text, btn) {
    var done = function () {
      if (btn) {
        var prev = btn.textContent;
        btn.textContent = '복사됨';
        setTimeout(function () { btn.textContent = prev; }, 1400);
      }
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { fallbackCopy(text, done); });
    } else {
      fallbackCopy(text, done);
    }
  }

  function fallbackCopy(text, done) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); done(); } catch (e) { toast('복사하지 못했어요'); }
    document.body.removeChild(ta);
  }

  /* ── 이벤트 연결 ─────────────────────────────────────── */
  function bindEvents() {
    // 탭 (부서 알약 · 지도 위 칩)
    $$('.tab').forEach(function (t) {
      t.addEventListener('click', function () {
        setTab(t.dataset.tab);
        scrollToActiveView();
      });
    });

    // 3D 지도 방 클릭 → 점선 하이라이트 + 해당 부서 패널로 이동
    $$('.room-zone').forEach(function (z) {
      z.addEventListener('click', function () {
        setTab(z.dataset.tab);
        scrollToActiveView();
      });
    });

    // 헤더 우측 상태 버튼
    var headProgressBtn = $('#head-progress-btn');
    if (headProgressBtn) {
      headProgressBtn.addEventListener('click', function () {
        setTab('progress');
        scrollToActiveView();
      });
    }
    var headAuthPill = $('#head-auth-pill');
    if (headAuthPill) {
      headAuthPill.addEventListener('click', function () {
        var bar = $('#auth-bar');
        scrollToNode(bar);
        flashSection(bar);
      });
    }

    document.addEventListener('click', function (ev) {
      var goto = ev.target.closest && ev.target.closest('[data-goto]');
      if (goto) {
        setTab(goto.dataset.goto);
        var focusId = goto.dataset.focus;
        if (focusId) {
          scrollToActiveView();
          var f = document.getElementById(focusId);
          if (f) setTimeout(function () { try { f.focus(); } catch (e) {} }, 380);
        } else {
          scrollToActiveView();
        }
      }
    });

    // 채팅 전송 (글만 · 파일만 · 글+파일)
    var form = $('#composer');
    if (form) {
      form.addEventListener('submit', function (ev) {
        ev.preventDefault();
        submitComposer();
      });
      form.addEventListener('dragover', function (ev) {
        if (ev.dataTransfer && ev.dataTransfer.types && Array.prototype.indexOf.call(ev.dataTransfer.types, 'Files') !== -1) {
          ev.preventDefault();
          form.classList.add('is-dragover');
        }
      });
      form.addEventListener('dragleave', function () { form.classList.remove('is-dragover'); });
      form.addEventListener('drop', function (ev) {
        form.classList.remove('is-dragover');
        if (!ev.dataTransfer || !ev.dataTransfer.files || !ev.dataTransfer.files.length) return;
        ev.preventDefault();
        addPendingFiles(ev.dataTransfer.files);
      });
    }

    // 📎 파일 첨부 버튼 · 파일 선택 · 붙여넣기
    var attachBtn = $('#btn-attach');
    var fileInput = $('#file-input');
    if (attachBtn && fileInput) {
      attachBtn.addEventListener('click', function () { fileInput.click(); });
      fileInput.addEventListener('change', function () {
        addPendingFiles(fileInput.files);
        fileInput.value = '';
      });
    }
    var msgInput = $('#message-input');
    if (msgInput) {
      msgInput.addEventListener('paste', function (ev) {
        var cd = ev.clipboardData;
        if (!cd || !cd.files || !cd.files.length) return;
        var hasText = cd.getData && cd.getData('text/plain');
        if (!hasText) ev.preventDefault();
        addPendingFiles(cd.files);
      });
    }

    // 첨부 이미지 크게 보기
    var viewerClose = $('#viewer-close');
    if (viewerClose) viewerClose.addEventListener('click', closeViewer);
    var viewerDl = $('#viewer-download');
    if (viewerDl) viewerDl.addEventListener('click', function () { if (viewerAttachment) downloadAttachment(viewerAttachment); });
    var viewerModal = $('#modal-viewer');
    if (viewerModal) {
      viewerModal.addEventListener('click', function (ev) { if (ev.target === viewerModal) closeViewer(); });
    }

    // 채팅 비우기
    var clearBtn = $('#btn-clear-chat');
    if (clearBtn) {
      clearBtn.addEventListener('click', function () {
        if (!window.confirm('채팅 기록을 모두 지울까요? 되돌릴 수 없어요.')) return;
        office.messages = {};
        pendingFiles = [];
        fileCache = {};
        fileErrors = {};
        renderAttachTray();
        renderAll();
        saveLocal();
        if (dbUrl) pushPatch({ messages: null }).catch(function () {});
        toast('채팅 기록을 지웠어요');
      });
    }

    // 포커스 입력
    var focusInput = $('#focus-input');
    if (focusInput) {
      var saveFocus = function () {
        var v = focusInput.value.trim();
        if (v === (office.meta.focus || '')) return;
        office.meta.focus = v;
        office.meta.updatedAt = Date.now();
        renderFloor();
        saveLocal();
        if (dbUrl) pushPatch(office.meta, '/meta').catch(function () {});
        toast('오늘의 포커스를 저장했어요');
      };
      focusInput.addEventListener('blur', saveFocus);
      focusInput.addEventListener('change', saveFocus);
      focusInput.addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter') { ev.preventDefault(); focusInput.blur(); }
      });
    }

    // 일 추가 폼
    $$('.task-add').forEach(function (f) {
      f.addEventListener('submit', function (ev) {
        ev.preventDefault();
        var input = f.querySelector('input');
        var select = f.querySelector('select');
        var title = input ? input.value.trim() : '';
        if (!title) { if (input) input.focus(); return; }
        addTask(f.dataset.zone, title, select ? select.value : 'yura');
        if (input) { input.value = ''; input.focus(); }
      });
    });

    // 모달 열기/닫기
    var bc = $('#btn-connect');
    if (bc) bc.addEventListener('click', function () { openModal('modal-connect'); });
    var cc = $('#conn-chip');
    if (cc) cc.addEventListener('click', function () { openModal('modal-connect'); });
    var bi = $('#btn-invite');
    if (bi) bi.addEventListener('click', function () { openModal('modal-invite'); });

    $$('[data-close]').forEach(function (b) {
      b.addEventListener('click', function () { closeModal(b.dataset.close); });
    });
    $$('.modal-backdrop').forEach(function (bd) {
      bd.addEventListener('click', function (ev) {
        if (ev.target === bd) bd.hidden = true;
      });
    });
    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape') {
        $$('.modal-backdrop').forEach(function (bd) { bd.hidden = true; });
      }
    });

    var testBtn = $('#btn-test-save');
    if (testBtn) testBtn.addEventListener('click', testConnection);
    var dbInput = $('#db-url-input');
    if (dbInput) {
      dbInput.addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter') { ev.preventDefault(); testConnection(); }
      });
    }
    var dis = $('#btn-disconnect');
    if (dis) dis.addEventListener('click', disconnect);

    // 가이드 복사 버튼
    $$('.copy-btn').forEach(function (b) {
      b.addEventListener('click', function () {
        if (b.dataset.copy === 'paths') {
          copyText(guidePathsText, b);
          return;
        }
        var id = 'guide-' + b.dataset.copy;
        var pre = document.getElementById(id);
        if (pre) copyText(pre.textContent, b);
      });
    });

    // 초대 폼
    var inv = $('#invite-form');
    if (inv) {
      inv.addEventListener('submit', function (ev) {
        ev.preventDefault();
        var name = $('#invite-name').value.trim();
        if (!name) { $('#invite-name').focus(); return; }
        addAgent({
          name: name,
          label: $('#invite-label').value.trim() || name,
          role: $('#invite-role').value.trim() || '비서',
          emoji: $('#invite-emoji').value.trim() || '🤖',
          task: $('#invite-task').value.trim()
        });
        inv.reset();
        closeModal('modal-invite');
      });
    }

    // 다른 탭에서 같은 브라우저로 열었을 때
    window.addEventListener('storage', function (ev) {
      if (ev.key !== LS_STATE || dbUrl) return;
      var s = loadLocal();
      if (s) { office = s; renderAll(); }
    });
  }

  /* ── 시작 ────────────────────────────────────────────── */
  function boot() {
    // ?db= 파라미터
    var params = new URLSearchParams(window.location.search);
    var paramDb = params.get('db');
    var storedDb = '';
    try { storedDb = localStorage.getItem(LS_DB) || ''; } catch (e) {}
    /* 채팅 기본 발신자는 항상 대표(나) — 로그인 후 글 쓸 때 다른 이름으로 올라가지 않게 */
    sender = 'yura';
    try { localStorage.setItem(LS_SENDER, 'yura'); } catch (e) {}

    var initial = loadLocal();
    var seeded = false;
    if (!initial) {
      initial = seedState();
      seeded = true;
    }
    office = normalize(initial);
    if (seeded) saveLocal();

    if (paramDb) {
      var p = normalizeDbUrl(paramDb);
      if (p) {
        dbUrl = p;
        try { localStorage.setItem(LS_DB, dbUrl); localStorage.removeItem(LS_DB_OFF); } catch (e) {}
        // 주소창에서 db 파라미터를 지워 새로고침 시에도 유지되게 한다
        if (window.history && window.history.replaceState) {
          params.delete('db');
          var qs = params.toString();
          window.history.replaceState(null, '', window.location.pathname + (qs ? '?' + qs : '') + window.location.hash);
        }
      }
    } else {
      var dbOff = false;
      try { dbOff = localStorage.getItem(LS_DB_OFF) === '1'; } catch (e) {}
      if (dbOff) {
        dbUrl = '';
      } else if (storedDb) {
        dbUrl = normalizeDbUrl(storedDb);
      } else if (DEFAULT_DB_URL) {
        /* 기본값: firebaseConfig.databaseURL (?db= 없이도 바로 연결) */
        dbUrl = normalizeDbUrl(DEFAULT_DB_URL);
      }
    }

    initFirebaseAuth();
    renderAll();
    renderQuickChips();
    updateGuide();
    bindEvents();
    setTab('chat');

    if (dbUrl) {
      setConn('connecting');
      (authReady || Promise.resolve()).then(function () {
        return loadRemote();
      }).then(function () {
        setConn('live');
        subscribe();
      }).catch(function (err) {
        setConn('error', (err && err.message) || '연결하지 못했어요');
      });
    } else {
      setConn('local');
    }

    // 자정이 지나면 날짜 표시 갱신
    setInterval(function () {
      renderHeader();
      var date = $('#chat-date');
      if (date) date.textContent = todayLabel();
    }, 60000);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
