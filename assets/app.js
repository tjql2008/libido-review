/* 利比多题目斩 · 应用逻辑
   数据、引擎、图标都由前面的脚本挂到 window 上，这里负责页面和交互。 */
(function () {
  'use strict';

  var E = window.ZhiyueEngine;
  var DATA = window.ZHIYUE_DATA || {};
  var QUESTIONS = DATA.questions || [];
  var MODULES = (E && E.MODULES) || DATA.modules || [];
  var MODULE_MAP = {};
  MODULES.forEach(function (m) { MODULE_MAP[m.id] = m; });
  var QMAP = {};
  QUESTIONS.forEach(function (q) { QMAP[String(q.id)] = q; });

  var LETTERS = ['A', 'B', 'C', 'D'];
  var BRAND = '利比多题目斩';
  var STORAGE_KEY = (E && E.STORAGE_KEY) || 'zhiyue.state.v1';
  var APP_VERSION = '4.0.0';
  var RING_C = 276.46;
  var RESULT_RING_C = 389.56;
  var toastTimer = null;
  var swipeClickGuardUntil = 0;
  var swipeDrag = null;

  function loadState() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return E.normalizeState(JSON.parse(raw), new Date());
    } catch (err) { /* 存的东西坏了，就当新来的 */ }
    return E.createState(new Date());
  }

  var state = loadState();
  var ui = {
    route: 'home',
    param: null,
    sheet: null,
    allowLeave: false,
    summary: null,
    reviewTab: 'due',
    bank: { query: '', module: 'all', status: 'all' },
    calOffset: 0,
    installPrompt: null,
    pendingPlan: null
  };

  function save() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }
    catch (err) { toast('没存上，可能是手机空间满了'); }
  }

  /* ---------- 小工具 ---------- */

  function pad2(n) { return n < 10 ? '0' + n : String(n); }
  function dateKey(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
  function startToday() { var d = new Date(); d.setHours(0, 0, 0, 0); return d; }
  function addDays(d, n) { var x = new Date(d.getTime()); x.setDate(x.getDate() + n); return x; }
  function monthDayLabel(d) { return (d.getMonth() + 1) + '月' + d.getDate() + '日'; }
  function weekChar(d) { return '日一二三四五六'[d.getDay()]; }
  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function pct(x) { return Math.round(Math.max(0, Math.min(1, Number(x) || 0)) * 100); }
  function svg(name) { return '<span data-icon="' + name + '"></span>'; }

  function haptic(ms) {
    try {
      if (navigator.vibrate && window.matchMedia && window.matchMedia('(pointer: coarse)').matches) navigator.vibrate(ms);
    } catch (e) { /* 不支持就算了 */ }
  }

  function hydrateIcons(root) {
    var map = window.ZHIYUE_ICONS || {};
    var hosts = (root || document).querySelectorAll('[data-icon]');
    for (var i = 0; i < hosts.length; i++) {
      var name = hosts[i].getAttribute('data-icon');
      if (name && map[name]) hosts[i].innerHTML = map[name];
    }
  }

  function toast(msg) {
    var el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 2400);
  }

  /* ---------- 外观 ---------- */

  function effectiveTheme() {
    try { return (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light'; }
    catch (e) { return 'light'; }
  }
  function applyTheme() {
    var eff = effectiveTheme();
    document.documentElement.setAttribute('data-theme', eff);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', eff === 'dark' ? '#03060C' : '#EDF1F7');
  }

  /* ---------- 数据小助手 ---------- */

  function moduleOf(q) { return MODULE_MAP[q && q.module] || { name: '其他', short: '其他', color: '#3D6FD6' }; }
  function moduleName(id) { var m = MODULE_MAP[id]; return m ? m.name : '其他'; }
  function statusText(s) { return { unseen: '还没做', done: '做过', wrong: '做错过', mastered: '记住了' }[s] || '还没做'; }
  function allStats() { return E.getStats(state, QUESTIONS, new Date()); }
  function checkinStats() { return E.getCheckinStats(state, new Date()); }

  function ringHtml(percent, numHtml, sub, size) {
    size = size || 108;
    var r = size === 108 ? 44 : 62;
    var c = size === 108 ? RING_C : RESULT_RING_C;
    var off = c * (1 - Math.max(0, Math.min(1, percent)));
    var wrap = size === 108 ? 'ring' : 'result-ring';
    return '<div class="' + wrap + '" role="img" aria-label="' + esc(sub) + '">' +
      '<svg viewBox="0 0 ' + size + ' ' + size + '" aria-hidden="true">' +
      '<circle class="ring-track" cx="' + (size / 2) + '" cy="' + (size / 2) + '" r="' + r + '"/>' +
      '<circle class="ring-fill" cx="' + (size / 2) + '" cy="' + (size / 2) + '" r="' + r + '" stroke-dasharray="' + c + '" stroke-dashoffset="' + c + '" data-ring-offset="' + off.toFixed(2) + '"/>' +
      '</svg><div class="ring-center">' + numHtml + '<span class="ring-sub">' + esc(sub) + '</span></div></div>';
  }

  /* ---------- 会话 ---------- */

  function remainingOf(session) {
    var done = {};
    (session.answers || []).forEach(function (a) { done[a.qid] = true; });
    var n = 0;
    (session.questionIds || []).forEach(function (id) { if (!done[id]) n += 1; });
    return n;
  }
  function lastAnswer(session, qid) {
    if (!session) return null;
    var list = session.answers || [];
    for (var i = list.length - 1; i >= 0; i--) {
      if (list[i].qid === qid) return list[i];
    }
    return null;
  }
  function currentQ(session) {
    if (!session) return null;
    var ids = session.questionIds || [];
    var i = session.index || 0;
    while (i < ids.length && !QMAP[ids[i]]) i += 1;
    if (i !== session.index) session.index = i;
    return i < ids.length ? QMAP[ids[i]] : null;
  }
  function poolEmptyText(mode) {
    if (mode === 'daily') return '今天的题都做完了，明天再来';
    if (mode === 'review') return '今天没有该复习的题';
    if (mode === 'wrong') return '错题本已经空了';
    if (mode === 'favorite') return '还没收藏过题';
    if (mode === 'module') return '这一章暂时没题';
    return '这组没抽到题，换一组试试';
  }
  function startPlanWithGuard(mode, options) {
    if (state.activeSession) {
      ui.pendingPlan = { mode: mode, options: options || {} };
      openSheet('replace', {});
      return;
    }
    startPlan(mode, options);
  }
  function startPlan(mode, options) {
    options = options || {};
    var plan = E.buildPlan(mode, options, state, QUESTIONS, new Date());
    if (!plan || !plan.questionIds || !plan.questionIds.length) {
      toast(poolEmptyText(mode));
      return false;
    }
    if (mode === 'module') {
      var mm = MODULE_MAP[options.module];
      if (mm) plan.title = mm.name;
    } else if (mode === 'filtered') {
      plan.title = options.title || '这一组';
    }
    var session = E.createSession(plan, new Date());
    if (!session) { toast('这组没抽到题，再试一次'); return false; }
    state.activeSession = session;
    ui.summary = null;
    save();
    closeSheet();
    go('quiz');
    return true;
  }
  function finishSession() {
    var s = state.activeSession;
    if (!s) return;
    if (!s.answers || s.answers.length === 0) {
      state.activeSession = null;
      ui.summary = null;
      save();
      go('home');
      toast('这组没做，先放着吧');
      return;
    }
    s.endedAt = new Date().toISOString();
    s.completed = s.answers.length >= s.questionIds.length;
    var sum = E.summarizeSession(s);
    state.sessions.push(s);
    if (state.sessions.length > 300) state.sessions = state.sessions.slice(-300);
    state.activeSession = null;
    ui.summary = {
      title: s.title,
      mode: s.mode,
      stats: sum,
      answers: s.answers.map(function (a) { return { qid: a.qid, choice: a.choice, correct: a.correct, at: a.at }; }),
      questionIds: s.questionIds.slice()
    };
    save();
    go('result');
  }
  function answerCurrent(choice) {
    var s = state.activeSession;
    if (!s) return;
    var q = currentQ(s);
    if (!q || lastAnswer(s, q.id)) return;
    var now = new Date();
    var res = E.applyAnswer(state, q, choice, now);
    s.answers.push({ qid: q.id, choice: choice, correct: res.correct, at: now.toISOString() });
    haptic(res.correct ? 8 : 16);
    save();
    render();
    requestAnimationFrame(function () {
      var fb = document.getElementById('feedback');
      if (fb && fb.scrollIntoView) {
        try { fb.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (e) { fb.scrollIntoView(false); }
      }
    });
  }
  function nextQuestion() {
    var s = state.activeSession;
    if (!s) return;
    var q = currentQ(s);
    if (!q || !lastAnswer(s, q.id)) return;
    if (s.index >= s.questionIds.length - 1) { finishSession(); return; }
    s.index += 1;
    save();
    render();
    window.scrollTo(0, 0);
  }
  function applyFav(id) {
    id = String(id);
    var on = E.toggleFavorite(state, id);
    haptic(6);
    save();
    if (ui.route === 'quiz') {
      var btns = document.querySelectorAll('#view [data-action="toggle-fav"]');
      for (var i = 0; i < btns.length; i++) {
        if (btns[i].getAttribute('data-id') !== id) continue;
        btns[i].classList.toggle('active', on);
        btns[i].setAttribute('aria-pressed', on ? 'true' : 'false');
        btns[i].setAttribute('aria-label', on ? '取消收藏' : '收藏');
        btns[i].innerHTML = svg(on ? 'star-filled' : 'star');
      }
      hydrateIcons(document.getElementById('view'));
    } else {
      render();
    }
    if (ui.sheet && ui.sheet.type === 'detail' && String(ui.sheet.data.id) === id) renderSheet();
    toast(on ? '收进收藏了' : '从收藏里拿出来了');
    return on;
  }

  /* ---------- 首页 ---------- */

  function renderResumeBanner() {
    var s = state.activeSession;
    if (!s) return '';
    var left = remainingOf(s);
    return '<div class="resume-banner"><div class="rb-main"><p class="rb-title">上次没做完的 ' + esc(s.title) + '</p><p class="rb-sub">还剩 ' + left + ' 道，做过的都记着</p></div><button type="button" class="btn btn-primary btn-sm" data-action="resume-session">接着做</button></div>';
  }
  function renderWeekBars(goal, now) {
    var base = startToday();
    var days = [];
    for (var i = 6; i >= 0; i--) {
      var d = addDays(base, -i);
      var key = dateKey(d);
      var day = state.daily[key];
      days.push({ d: d, key: key, count: day ? day.count : 0 });
    }
    var maxV = Math.max(goal || 1, 1);
    days.forEach(function (x) { if (x.count > maxV) maxV = x.count; });
    var total = 0;
    var cells = days.map(function (x) {
      total += x.count;
      var h = x.count > 0 ? Math.max(6, Math.round(x.count / maxV * 100)) : 0;
      var cls = 'wb-item' + (x.count === 0 ? ' zero' : '') + (x.key === dateKey(base) ? ' today' : '');
      return '<div class="' + cls + '" style="--i:' + (6 - i) + '" title="' + esc(monthDayLabel(x.d)) + '，做了 ' + x.count + ' 题"><div class="wb-track"><div class="wb-fill" style="height:' + h + '%"></div></div><span class="wb-label">' + weekChar(x.d) + '</span></div>';
    }).join('');
    return '<section class="card week-card"><div class="week-head"><h2 class="week-title">这 7 天</h2><span class="week-total">一共做了 ' + total + ' 题</span></div><div class="week-bars">' + cells + '</div></section>';
  }
  function renderHome() {
    var now = new Date();
    var goal = E.getDailyGoal(state);
    var stats = E.getStats(state, QUESTIONS, now);
    var daily = E.getDaily(state, now);
    var ck = E.getCheckinStats(state, now);
    var progress = goal ? Math.min(1, daily.count / goal) : 0;
    var title, sub, dailyLabel;
    if (daily.count >= goal) {
      title = '今天这 ' + goal + ' 道，做完了';
      sub = '想做就再做一组，不想做就歇着。';
      dailyLabel = '再做 ' + goal + ' 道';
    } else if (daily.count > 0) {
      title = '还差 ' + (goal - daily.count) + ' 道';
      sub = '今天的数还没凑齐，接着来。';
      dailyLabel = '接着做，还差 ' + (goal - daily.count) + ' 道';
    } else {
      title = '今天做 ' + goal + ' 道';
      sub = '不多，刷一会儿就完。';
      dailyLabel = '开始今天的 ' + goal + ' 道';
    }
    var dailyCount = daily.count < goal ? (goal - daily.count) : goal;
    var chips = '';
    if (stats.due > 0) chips += '<span class="chip brand">' + stats.due + ' 道该复习了</span>';
    if (stats.wrongOpen > 0) chips += '<span class="chip bad">错题 ' + stats.wrongOpen + ' 道</span>';
    if (stats.due === 0 && stats.wrongOpen === 0) chips += '<span class="chip ok">没有要复习的</span>';
    var checkinTitle = ck.checkedToday ? '今天打过卡了' : '今天还没打卡';
    var checkinSub = ck.checkedToday
      ? '连着打了 ' + ck.current + ' 天，明天也别断'
      : (ck.current > 0 ? '打了今天的卡，就接上第 ' + (ck.current + 1) + ' 天' : '点一下，就算今天来过了');
    return '<div class="page">' +
      '<button type="button" class="checkin-strip" data-action="go-checkin">' +
        '<span class="cs-icon" data-icon="calendar-check"></span>' +
        '<span class="cs-main"><span class="cs-title">' + checkinTitle + '</span><span class="cs-sub">' + checkinSub + '</span></span>' +
        '<span class="cs-go">' + (ck.checkedToday ? '看打卡 →' : '去打卡 →') + '</span>' +
      '</button>' +
      renderResumeBanner() +
      '<section class="card today-card">' +
        '<div class="today-body">' +
          ringHtml(progress, '<span class="ring-num">' + daily.count + '<i>/' + goal + '</i></span>', '今天') +
          '<div class="today-info"><h1 class="today-title">' + title + '</h1><p class="today-meta">' + sub + '</p><div class="today-chips">' + chips + '</div></div>' +
        '</div>' +
        '<div class="today-actions">' +
          '<button type="button" class="btn btn-primary" data-action="start-daily" data-count="' + dailyCount + '">' + dailyLabel + '</button>' +
          (stats.due > 0 ? '<button type="button" class="btn btn-ghost" data-action="start-review-due">复习 ' + stats.due + ' 题</button>' : '') +
        '</div>' +
      '</section>' +
      '<div class="quick-grid">' +
        '<button type="button" class="quick-tile" data-action="quick-wrong"><span class="qt-icon" data-icon="x-circle"></span><span class="qt-label">错题本</span><span class="qt-sub">' + (stats.wrongOpen > 0 ? stats.wrongOpen + ' 道还没弄懂' : '空着呢') + '</span></button>' +
        '<button type="button" class="quick-tile" data-action="quick-fav"><span class="qt-icon" data-icon="star"></span><span class="qt-label">收藏夹</span><span class="qt-sub">' + (stats.favorites > 0 ? stats.favorites + ' 道' : '还没收题') + '</span></button>' +
        '<button type="button" class="quick-tile" data-action="quick-bank"><span class="qt-icon" data-icon="book"></span><span class="qt-label">题库</span><span class="qt-sub">' + QUESTIONS.length + ' 道都能翻</span></button>' +
      '</div>' +
      renderWeekBars(goal, now) +
    '</div>';
  }

  /* ---------- 刷题 ---------- */

  function renderPractice() {
    var now = new Date();
    var stats = E.getStats(state, QUESTIONS, now);
    var mods = E.getModuleStats(state, QUESTIONS);
    var goal = E.getDailyGoal(state);
    var daily = E.getDaily(state, now);
    var left = Math.max(0, goal - daily.count);
    var dailySub = left > 0 ? '还差 ' + left + ' 道' : '今天的做完了，想练就再来';
    var dailyCount = left > 0 ? left : goal;
    var chapters = mods.map(function (m) {
      return '<button type="button" class="chapter-row" data-action="open-count" data-mode="module" data-module="' + esc(m.id) + '" data-title="' + esc(m.name) + '">' +
        '<span class="ch-dot" style="background:' + esc(m.color || '#3D6FD6') + '"></span>' +
        '<span class="ch-main"><span class="ch-name">' + esc(m.name) + '</span><span class="ch-count">' + m.total + ' 道，做过 ' + m.attempted + ' 道</span>' +
        '<span class="ch-bar"><span class="ch-bar-fill" style="width:' + pct(m.coverage) + '%"></span></span></span>' +
        '<span class="ch-go" data-icon="chevron-right"></span></button>';
    }).join('');
    return '<div class="page">' +
      '<div class="page-head"><div><h1 class="large-title">刷题</h1><p class="page-sub">挑一个开始，做完就记下了。</p></div></div>' +
      renderResumeBanner() +
      '<div class="start-grid">' +
        '<button type="button" class="start-card primary" data-action="start-daily" data-count="' + dailyCount + '"><span class="sc-icon" data-icon="flame"></span><span class="sc-title">今日一练</span><span class="sc-sub">' + dailySub + '</span><span class="sc-go" data-icon="arrow-right"></span></button>' +
        '<button type="button" class="start-card" data-action="open-count" data-mode="random" data-title="随便来一组"><span class="sc-icon" data-icon="shuffle"></span><span class="sc-title">随便来一组</span><span class="sc-sub">从 ' + QUESTIONS.length + ' 道里抽</span><span class="sc-go" data-icon="arrow-right"></span></button>' +
      '</div>' +
      '<div class="section-head"><h2 class="section-title">按章练</h2><a class="section-link" href="#/bank">看全部题</a></div>' +
      '<section class="card chapter-list">' + chapters + '</section>' +
      '<div class="section-head"><h2 class="section-title">专门练</h2></div>' +
      '<section class="card list-card">' +
        '<button type="button" class="list-row" data-action="practice-wrong"><span class="lr-icon" data-icon="x-circle"></span><span class="lr-main"><span class="lr-title">错题重练</span><span class="lr-sub">' + (stats.wrongOpen > 0 ? stats.wrongOpen + ' 道还没弄懂' : '现在没有错题') + '</span></span><span class="lr-go" data-icon="chevron-right"></span></button>' +
        '<button type="button" class="list-row" data-action="practice-fav"><span class="lr-icon" data-icon="star"></span><span class="lr-main"><span class="lr-title">收藏重练</span><span class="lr-sub">' + (stats.favorites > 0 ? '收了 ' + stats.favorites + ' 道' : '还没收藏过题') + '</span></span><span class="lr-go" data-icon="chevron-right"></span></button>' +
      '</section>' +
    '</div>';
  }

  /* ---------- 复习 ---------- */

  function segBtn(tab, label, count, active) {
    return '<button type="button" class="seg' + (active === tab ? ' active' : '') + '" role="tab" aria-selected="' + (active === tab) + '" data-action="set-review-tab" data-tab="' + tab + '">' + label + '<span class="seg-count">' + count + '</span></button>';
  }
  function qRow(q, extra) {
    var st = E.getStatus(state, q);
    var m = moduleOf(q);
    return '<div class="q-row" data-row-id="' + esc(q.id) + '">' +
      '<div class="swipe-actions"><button type="button" class="swipe-act" data-action="practice-one" data-id="' + esc(q.id) + '" aria-label="只练这道题" tabindex="-1">' + svg('play') + '<span>练这题</span></button></div>' +
      '<div class="swipe-front">' +
        '<button type="button" class="q-row-main" data-action="open-detail" data-id="' + esc(q.id) + '">' +
          '<span class="q-row-meta"><span class="module-pill">' + esc(m.short || m.name) + '</span>' + (extra || '') + '<span class="q-row-id">第 ' + esc(q.number || '') + ' 题</span></span>' +
          '<span class="q-row-stem">' + esc(q.stem) + '</span>' +
        '</button>' +
        '<button type="button" class="star-btn' + (st.favorite ? ' active' : '') + '" data-action="toggle-fav" data-id="' + esc(q.id) + '" aria-pressed="' + st.favorite + '" aria-label="' + (st.favorite ? '取消收藏' : '收藏') + '">' + svg(st.favorite ? 'star-filled' : 'star') + '</button>' +
      '</div>' +
    '</div>';
  }
  function reviewListHtml(ids, tab) {
    if (!ids.length) return '';
    var rows = ids.slice(0, 60).map(function (id) {
      var q = QMAP[id];
      if (!q) return '';
      var p = E.getProgress(state, id);
      var st = E.getStatus(state, q);
      var extra;
      if (tab === 'due') extra = '<span class="status-chip due">到点了</span>';
      else if (tab === 'wrong') extra = '<span class="status-chip wrong">错 ' + (p ? p.wrongCount : 0) + ' 次</span>';
      else extra = '<span class="status-chip ' + st.status + '">' + statusText(st.status) + '</span>';
      return qRow(q, extra);
    }).join('');
    var more = ids.length > 60 ? '<p class="about-line">先列前 60 道，还剩 ' + (ids.length - 60) + ' 道没列出来</p>' : '';
    return '<div class="section-head"><h2 class="section-title">这些题</h2><span class="section-link" style="color:var(--text-2)">共 ' + ids.length + ' 道</span></div>' +
      '<p class="list-hint">左滑一道题，只练它。</p>' +
      '<section class="q-list card">' + rows + '</section>' + more;
  }
  function renderReview() {
    var now = new Date();
    var due = E.getDueIds(state, QUESTIONS, now);
    var wrong = E.getWrongOpenIds(state, QUESTIONS, now);
    var fav = E.getFavoriteIds(state, QUESTIONS);
    var tab = ui.reviewTab;
    if (tab !== 'due' && tab !== 'wrong' && tab !== 'fav') tab = 'due';
    var ids = tab === 'due' ? due : (tab === 'wrong' ? wrong : fav);
    var n = Math.min(20, ids.length);
    var headTitle, headSub, emptyTitle, emptySub, actionLabel, emptyIcon;
    if (tab === 'due') {
      headTitle = ids.length ? '今天该复习 ' + ids.length + ' 道' : '今天没有该复习的';
      headSub = '做错的题，第二天回到这里。连着答对 2 次，就不来了。';
      emptyTitle = '这一栏今天空着';
      emptySub = '现在没有要复习的题。';
      actionLabel = '开始复习 ' + n + ' 题';
      emptyIcon = 'check-circle';
    } else if (tab === 'wrong') {
      headTitle = ids.length ? '错题本里 ' + ids.length + ' 道' : '错题本是空的';
      headSub = '做错的题都在这。连对两次就不在这儿了。';
      emptyTitle = '错题本空着';
      emptySub = '做错的题会自动进来。现在没有，是好事。';
      actionLabel = '重练错题 ' + n + ' 题';
      emptyIcon = 'check-circle';
    } else {
      headTitle = ids.length ? '收藏了 ' + ids.length + ' 道' : '还没收藏题';
      headSub = '都是你想再看一眼的题。';
      emptyTitle = '收藏夹空着';
      emptySub = '答题时点一下星星，题就收进来了。';
      actionLabel = '重练收藏 ' + n + ' 题';
      emptyIcon = 'star';
    }
    return '<div class="page">' +
      '<div class="page-head"><div><h1 class="large-title">复习</h1><p class="page-sub">做错的题都在这，连对两次就消掉。</p></div></div>' +
      '<div class="segment" role="tablist" aria-label="复习分类" style="--seg-count:3;--seg-index:' + (tab === 'due' ? 0 : (tab === 'wrong' ? 1 : 2)) + '">' +
        segBtn('due', '该复习', due.length, tab) + segBtn('wrong', '错题', wrong.length, tab) + segBtn('fav', '收藏', fav.length, tab) +
      '</div>' +
      '<section class="card review-main">' +
        '<h2 class="rm-title">' + headTitle + '</h2>' +
        '<p class="rm-sub">' + headSub + '</p>' +
        (ids.length ? '<div class="rm-actions"><button type="button" class="btn btn-primary" data-action="start-review">' + actionLabel + '</button></div>' : '') +
      '</section>' +
      (ids.length
        ? reviewListHtml(ids, tab)
        : '<section class="card"><div class="empty"><span class="empty-icon" data-icon="' + emptyIcon + '"></span><p class="empty-title">' + emptyTitle + '</p><p class="empty-sub">' + emptySub + '</p></div></section>') +
      '<div class="rule-note"><span data-icon="info"></span><span>做错的题第二天会出现。连对 2 次就不再出现；答错就得重新连对。</span></div>' +
    '</div>';
  }

  /* ---------- 题库 ---------- */

  function bankFiltered() {
    var kw = String(ui.bank.query || '').trim().toLowerCase();
    var mod = ui.bank.module;
    var stt = ui.bank.status;
    return QUESTIONS.filter(function (q) {
      if (mod !== 'all' && q.module !== mod) return false;
      if (kw) {
        var hay = (q.stem + ' ' + (q.options || []).join(' ') + ' ' + moduleName(q.module)).toLowerCase();
        if (hay.indexOf(kw) === -1) return false;
      }
      if (stt !== 'all') {
        var st = E.getStatus(state, q);
        if (stt === 'fav') { if (!st.favorite) return false; }
        else if (st.status !== stt) return false;
      }
      return true;
    });
  }
  function bankListHtml(res) {
    if (!res.length) {
      return '<section class="card"><div class="empty"><span class="empty-icon" data-icon="search"></span><p class="empty-title">没找到这样的题</p><p class="empty-sub">换个词，或者把筛选清掉再试试。</p></div></section>';
    }
    return '<p class="list-hint">左滑一道题，只练它。</p>' +
      '<div class="q-list card">' + res.slice(0, 60).map(function (q) { return qRow(q); }).join('') + '</div>' +
      (res.length > 60 ? '<p class="about-line">先列前 60 道，筛得再细点就能都看到了</p>' : '');
  }
  function bankFilterActive() {
    return !!(String(ui.bank.query || '').trim() || ui.bank.module !== 'all' || ui.bank.status !== 'all');
  }
  function renderBank() {
    var res = bankFiltered();
    var modChips = '<button type="button" class="chip-btn' + (ui.bank.module === 'all' ? ' active' : '') + '" data-action="bank-module" data-module="all">全部</button>' +
      MODULES.map(function (m) {
        return '<button type="button" class="chip-btn' + (ui.bank.module === m.id ? ' active' : '') + '" data-action="bank-module" data-module="' + esc(m.id) + '">' + esc(m.short || m.name) + '</button>';
      }).join('');
    var statuses = [['all', '全部'], ['unseen', '没做过'], ['wrong', '做错过'], ['done', '做过一次'], ['mastered', '记住了'], ['fav', '收藏']];
    var stChips = statuses.map(function (x) {
      return '<button type="button" class="chip-btn' + (ui.bank.status === x[0] ? ' active' : '') + '" data-action="bank-status" data-status="' + x[0] + '">' + x[1] + '</button>';
    }).join('');
    return '<div class="page">' +
      '<div class="page-head"><div><h1 class="large-title">题库</h1><p class="page-sub">' + QUESTIONS.length + ' 道，想翻哪道翻哪道。</p></div></div>' +
      '<div class="search-field">' + svg('search') + '<input id="bankSearch" type="search" placeholder="搜题目、选项、章节" autocomplete="off" value="' + esc(ui.bank.query) + '" aria-label="搜索题目"></div>' +
      '<div class="chip-row" aria-label="按章筛选">' + modChips + '</div>' +
      '<div class="chip-row" aria-label="按状态筛选">' + stChips + '</div>' +
      '<div class="bank-toolbar"><span class="bank-count" id="bankCount">找到 ' + res.length + ' 道</span><button type="button" class="bank-clear" id="bankClear" data-action="bank-clear"' + (bankFilterActive() ? '' : ' hidden') + '>清空筛选</button></div>' +
      '<div id="bankResults">' + bankListHtml(res) + '</div>' +
    '</div>';
  }
  function refreshBankResults() {
    var wrap = document.getElementById('bankResults');
    if (!wrap) { render(); return; }
    var res = bankFiltered();
    wrap.innerHTML = bankListHtml(res);
    hydrateIcons(wrap);
    var cnt = document.getElementById('bankCount');
    if (cnt) cnt.textContent = '找到 ' + res.length + ' 道';
    var clearBtn = document.getElementById('bankClear');
    if (clearBtn) clearBtn.hidden = !bankFilterActive();
  }

  /* ---------- 我的 ---------- */

  function groupRow(icon, title, sub, action) {
    return '<button type="button" class="group-row" data-action="' + action + '"><span class="gr-icon" data-icon="' + icon + '"></span><span class="gr-main"><span class="gr-title">' + title + '</span><span class="gr-sub">' + sub + '</span></span><span class="gr-go" data-icon="chevron-right"></span></button>';
  }
  function renderHeatmap() {
    var today = startToday();
    var start = addDays(today, -83);
    while (start.getDay() !== 1) start = addDays(start, -1);
    var cells = [];
    var cursor = new Date(start.getTime());
    var guard = 0;
    while (cursor.getTime() <= today.getTime() && guard < 120) {
      var key = dateKey(cursor);
      var day = state.daily[key];
      var cnt = day ? day.count : 0;
      var lvl = cnt === 0 ? '' : (cnt >= 40 ? ' l4' : (cnt >= 20 ? ' l3' : (cnt >= 10 ? ' l2' : ' l1')));
      cells.push('<span class="heat-cell' + lvl + '" title="' + esc(monthDayLabel(cursor)) + '，做了 ' + cnt + ' 题"></span>');
      cursor = addDays(cursor, 1);
      guard += 1;
    }
    var legend = '<div class="heat-legend"><span>少</span><span class="heat-cell"></span><span class="heat-cell l1"></span><span class="heat-cell l2"></span><span class="heat-cell l3"></span><span class="heat-cell l4"></span><span>多</span></div>';
    return '<div class="heat-grid" role="img" aria-label="最近 12 周的做题记录">' + cells.join('') + '</div>' + legend;
  }
  function renderData() {
    var now = new Date();
    var stats = E.getStats(state, QUESTIONS, now);
    var ck = E.getCheckinStats(state, now);
    var mods = E.getModuleStats(state, QUESTIONS);
    var goal = E.getDailyGoal(state);
    var masteryPct = pct(stats.mastered / Math.max(1, stats.totalQuestions));
    var tiles = [
      [stats.todayCount, '题', '今天做了', stats.todayRemaining > 0 ? '还差 ' + stats.todayRemaining + ' 题到今天的数' : '今天的数够了'],
      [pct(stats.todayAccuracy), '%', '今天正确率', stats.todayCount ? '答对 ' + stats.todayCorrect + ' 题' : '今天还没开始'],
      [ck.current, '天', '连着打卡', '最长 ' + ck.best + ' 天'],
      [ck.total, '天', '一共打卡', ck.checkedToday ? '今天已打' : '今天还没打']
    ].map(function (t) {
      return '<div class="stat-tile"><p class="st-num">' + t[0] + '<i>' + t[1] + '</i></p><p class="st-label">' + t[2] + '</p><p class="st-label" style="margin-top:2px">' + t[3] + '</p></div>';
    }).join('');
    var masteryRows = mods.map(function (m) {
      return '<div class="mastery-row"><div class="mr-top"><span class="mr-name">' + esc(m.name) + '</span><span class="mr-count">记住了 ' + m.mastered + ' / ' + m.total + ' 道</span></div><div class="mr-bar"><div class="mr-fill" style="width:' + pct(m.masteryRate) + '%"></div></div></div>';
    }).join('');
    return '<div class="page">' +
      '<div class="page-head"><div><h1 class="large-title">我的</h1><p class="page-sub">学过多少、错在哪、哪天来了，都在这。</p></div></div>' +
      '<section class="card summary-card">' +
        '<p class="sum-title">记住了多少道</p>' +
        '<p class="sum-big">' + stats.mastered + '<i>/ ' + stats.totalQuestions + ' 道</i></p>' +
        '<div class="bar"><div class="bar-fill" style="width:' + masteryPct + '%"></div></div>' +
        '<div class="sum-stats">' +
          '<div class="sum-stat"><p class="ss-num">' + stats.answered + '</p><p class="ss-label">做过</p></div>' +
          '<div class="sum-stat"><p class="ss-num">' + pct(stats.accuracy) + '%</p><p class="ss-label">总正确率</p></div>' +
          '<div class="sum-stat"><p class="ss-num">' + stats.attempts + '</p><p class="ss-label">一共做了</p></div>' +
        '</div>' +
      '</section>' +
      '<div class="stats-grid">' + tiles + '</div>' +
      '<div class="section-head"><h2 class="section-title">每章记住了多少</h2></div>' +
      '<section class="card mastery-list">' + masteryRows + '</section>' +
      '<div class="section-head"><h2 class="section-title">最近 12 周</h2><span class="section-link" style="color:var(--text-2)">颜色越深，做得越多</span></div>' +
      '<section class="card">' + renderHeatmap() + '</section>' +
      '<div class="section-head"><h2 class="section-title">设置</h2></div>' +
      '<section class="group">' +
        groupRow('target', '每天做多少题', '现在是 ' + goal + ' 题', 'open-goal') +
        groupRow('download', '导出学习进度', '存成一个 JSON 文件', 'export-data') +
        groupRow('book', '导出错题本', '存成一个能直接打开的文本', 'export-wrong') +
        groupRow('upload', '导入进度', '从之前导出的文件恢复', 'import-data') +
        groupRow('install', '装到手机上', '桌面有图标，断网也能做', 'show-install') +
        groupRow('lightbulb', '复习是怎么算的', '几句话讲明白', 'show-guide') +
      '</section>' +
      '<section class="group"><button type="button" class="group-row danger" data-action="reset-ask"><span class="gr-icon" data-icon="trash"></span><span class="gr-main"><span class="gr-title">清空全部学习进度</span></span><span class="gr-go" data-icon="chevron-right"></span></button></section>' +
      '<p class="about-line">' + BRAND + ' ' + APP_VERSION + '，' + QUESTIONS.length + ' 道题都在手机里，不联网也能做。</p>' +
    '</div>';
  }

  /* ---------- 打卡 ---------- */

  function renderCalendar(now, ck) {
    var view = new Date(now.getFullYear(), now.getMonth() + ui.calOffset, 1);
    var vy = view.getFullYear(), vm = view.getMonth();
    var first = new Date(vy, vm, 1);
    var daysInMonth = new Date(vy, vm + 1, 0).getDate();
    var lead = (first.getDay() + 6) % 7;
    var today = startToday();
    var todayKeyStr = dateKey(today);
    var checkedSet = {};
    var practicedSet = {};
    ck.dates.forEach(function (k) { checkedSet[k] = true; });
    Object.keys(state.daily).forEach(function (k) { if (state.daily[k] && state.daily[k].count > 0) practicedSet[k] = true; });
    var monthChecked = 0, monthPracticed = 0;
    var cells = '';
    for (var i = 0; i < lead; i++) cells += '<span class="cal-cell"></span>';
    for (var d = 1; d <= daysInMonth; d++) {
      var dt = new Date(vy, vm, d);
      var key = dateKey(dt);
      var cls = 'cal-day';
      if (dt.getTime() > today.getTime()) cls += ' future';
      if (key === todayKeyStr) cls += ' today';
      var isChecked = !!checkedSet[key];
      var isPrac = !isChecked && !!practicedSet[key];
      if (isChecked) { cls += ' checked'; monthChecked += 1; }
      else if (isPrac) { cls += ' practiced'; monthPracticed += 1; }
      cells += '<span class="cal-cell"><span class="' + cls + '"' + ((isChecked || isPrac) ? ' style="--d:' + d + '"' : '') + ' aria-label="' + esc(monthDayLabel(dt)) + (isChecked ? ' 已打卡' : (isPrac ? ' 练过' : '')) + '">' + d + '</span></span>';
    }
    var atCurrent = ui.calOffset >= 0;
    return '<section class="card calendar">' +
      '<div class="cal-head"><div class="cal-title-wrap"><h2 class="cal-title">' + vy + '年' + (vm + 1) + '月</h2><p class="cal-sum">这个月打了 ' + monthChecked + ' 天卡，练了 ' + (monthChecked + monthPracticed) + ' 天</p></div>' +
        '<div class="cal-nav"><button type="button" data-action="cal-prev" aria-label="上个月">' + svg('chevron-left') + '</button><button type="button" data-action="cal-next" aria-label="下个月"' + (atCurrent ? ' disabled' : '') + '>' + svg('chevron-right') + '</button></div></div>' +
      '<div class="cal-week"><span>一</span><span>二</span><span>三</span><span>四</span><span>五</span><span>六</span><span>日</span></div>' +
      '<div class="cal-grid">' + cells + '</div>' +
      '<div class="cal-legend"><span><i class="ck"></i>打卡</span><span><i class="pr"></i>练过没打卡</span></div>' +
    '</section>';
  }
  function renderCheckin() {
    var now = new Date();
    var ck = E.getCheckinStats(state, now);
    var daily = E.getDaily(state, now);
    var goal = E.getDailyGoal(state);
    var heroLabel = ck.checkedToday ? '连着打卡' : (ck.current > 0 ? '今天打个卡，就接上了' : '从今天开始');
    var heroBtn = ck.checkedToday
      ? '<button type="button" class="btn-onhero done" data-action="checkin">' + svg('check-circle') + '今天已打卡</button>'
      : '<button type="button" class="btn-onhero" data-action="checkin">' + svg('check') + '今日打卡</button>';
    var note = daily.count >= goal
      ? '今天做了 ' + daily.count + ' 题，今天的 ' + goal + ' 题够了。'
      : '今天做了 ' + daily.count + ' 题，离今天的 ' + goal + ' 题还差 ' + (goal - daily.count) + ' 题。';
    return '<div class="page">' +
      '<div class="page-head"><div><h1 class="large-title">打卡</h1><p class="page-sub">打过的卡都记在这。</p></div></div>' +
      '<section class="checkin-hero">' +
        '<p class="ck-label">' + heroLabel + '</p>' +
        '<p class="ck-num"><b>' + ck.current + '</b><span>天</span></p>' +
        '<p class="ck-stats"><span>最长连打 <b>' + ck.best + '</b> 天</span><span>一共 <b>' + ck.total + '</b> 天</span></p>' +
        '<div class="ck-actions">' + heroBtn + '<button type="button" class="btn-onhero-outline" data-action="share-checkin">' + svg('share') + '做张打卡图</button></div>' +
      '</section>' +
      renderCalendar(now, ck) +
      '<p class="ck-note">' + note + '浅橙色是练过没打卡，深橙色是打了卡。</p>' +
    '</div>';
  }
  function doCheckin() {
    var now = new Date();
    var r = E.markCheckin(state, now);
    if (r.added) {
      haptic(18);
      save();
      var ck = E.getCheckinStats(state, now);
      toast('打卡成功，连着 ' + ck.current + ' 天');
    } else {
      toast('今天已经打过卡了');
    }
    render();
  }
  function roundRectPath(g, x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  }
  function buildShareCanvas() {
    var c = document.createElement('canvas');
    c.width = 1080; c.height = 1440;
    var g = c.getContext('2d');
    if (!g) return null;
    var now = new Date();
    var ck = E.getCheckinStats(state, now);
    var daily = E.getDaily(state, now);
    var grd = g.createLinearGradient(0, 0, 1080, 1440);
    grd.addColorStop(0, '#1B4FA8'); grd.addColorStop(0.55, '#0B2450'); grd.addColorStop(1, '#040B18');
    g.fillStyle = grd; g.fillRect(0, 0, 1080, 1440);
    g.fillStyle = 'rgba(90,169,255,0.22)';
    g.beginPath(); g.arc(980, 160, 260, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.06)';
    g.beginPath(); g.arc(60, 1280, 300, 0, Math.PI * 2); g.fill();
    var font = '-apple-system, "PingFang SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';
    roundRectPath(g, 88, 100, 104, 104, 28);
    g.fillStyle = 'rgba(255,255,255,0.22)'; g.fill();
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '800 62px ' + font; g.fillText('斩', 140, 154);
    g.textAlign = 'left'; g.textBaseline = 'top';
    g.font = '800 54px ' + font; g.fillText(BRAND, 220, 104);
    g.font = '500 30px ' + font; g.fillStyle = 'rgba(255,255,255,0.88)';
    g.fillText('400 道 AI 通识题，手机上就能刷', 222, 172);
    g.fillStyle = '#fff'; g.font = '600 46px ' + font;
    g.fillText(ck.checkedToday ? '连着打卡' : '已经连着打卡', 88, 360);
    g.font = '800 250px ' + font; g.fillText(String(ck.current), 74, 430);
    var w = g.measureText(String(ck.current)).width;
    g.font = '700 64px ' + font; g.fillText('天', 74 + w + 28, 600);
    g.font = '600 40px ' + font; g.fillStyle = 'rgba(255,255,255,0.95)';
    g.fillText('最长连打 ' + ck.best + ' 天   一共打了 ' + ck.total + ' 天', 88, 780);
    g.fillText((now.getMonth() + 1) + '月' + now.getDate() + '日，今天做了 ' + daily.count + ' 题', 88, 850);
    roundRectPath(g, 70, 1000, 940, 310, 44);
    g.fillStyle = '#F7FAFF'; g.fill();
    g.fillStyle = '#0B4BC4'; g.font = '800 44px ' + font;
    g.fillText('做错的题，第二天会再出现。', 118, 1054);
    g.fillStyle = '#55617A'; g.font = '500 34px ' + font;
    g.fillText('连着答对 2 次，这题就不再出现。', 118, 1130);
    g.fillStyle = '#5F6B7E'; g.font = '600 28px ' + font;
    g.fillText(BRAND + '，手机上刷 AI 通识题', 118, 1218);
    return c;
  }
  function downloadBlob(blob, name) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = name; a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      if (a.parentNode) a.parentNode.removeChild(a);
      URL.revokeObjectURL(url);
    }, 1500);
  }
  function shareCheckin() {
    var c = buildShareCanvas();
    if (!c) { toast('这张图没画出来，换台手机试试'); return; }
    var name = '利比多题目斩-打卡-' + dateKey(new Date()) + '.png';
    c.toBlob(function (blob) {
      if (!blob) { toast('这张图没画出来'); return; }
      var file = null;
      try { file = new File([blob], name, { type: 'image/png' }); } catch (e) { file = null; }
      if (file && navigator.canShare && navigator.share) {
        var can = false;
        try { can = navigator.canShare({ files: [file] }); } catch (e2) { can = false; }
        if (can) {
          navigator.share({ files: [file], title: BRAND + ' 打卡', text: '今天也来过了' }).then(function () {
            toast('发出去了');
          }).catch(function (err) {
            if (err && err.name === 'AbortError') return;
            downloadBlob(blob, name);
            toast('打卡图存好了');
          });
          return;
        }
      }
      downloadBlob(blob, name);
      toast('打卡图存好了');
    }, 'image/png');
  }

  /* ---------- 答题页 ---------- */

  function renderQuiz() {
    var s = state.activeSession;
    if (!s) return '';
    var q = currentQ(s);
    if (!q) {
      return '<div class="page"><div class="card"><div class="empty"><span class="empty-icon" data-icon="check-circle"></span><p class="empty-title">这一组做完了</p><p class="empty-sub">点下面的按钮看结果。</p></div><div class="result-actions"><button type="button" class="btn btn-primary" data-action="finish-session">看看结果</button></div></div></div>';
    }
    var ans = lastAnswer(s, q.id);
    var answered = !!ans;
    var total = s.questionIds.length;
    var done = s.answers.length;
    var idx = Math.min(s.index + 1, total);
    var m = moduleOf(q);
    var st = E.getStatus(state, q);
    var prog = total ? Math.round(done / total * 100) : 0;
    var opts = (q.options || []).map(function (text, i) {
      var cls = 'option';
      var mark = '';
      if (answered) {
        cls += ' answered';
        if (i === q.answerIndex) { cls += ' correct'; mark = '<span class="option-mark" data-icon="check-circle"></span>'; }
        else if (i === ans.choice) { cls += ' wrong'; mark = '<span class="option-mark" data-icon="x-circle"></span>'; }
        else { cls += ' muted'; }
      }
      return '<button type="button" class="' + cls + '" data-action="select-option" data-choice="' + i + '"' + (answered ? ' disabled' : '') + '>' +
        '<span class="option-letter">' + LETTERS[i] + '</span><span class="option-text">' + esc(text) + '</span>' + mark + '</button>';
    }).join('');
    var feedback = '';
    if (answered) {
      var isRight = ans.correct;
      var rightText = LETTERS[q.answerIndex] + '. ' + ((q.options && q.options[q.answerIndex]) || '');
      var myText = LETTERS[ans.choice] + '. ' + ((q.options && q.options[ans.choice]) || '');
      var subText;
      var p = E.getProgress(state, q.id);
      if (isRight) {
        if (p && p.correctStreak >= 2) subText = '连着答对 2 次，这题记住了';
        else if (p && p.wrongCount > 0) subText = '再答对 1 次，这题就不再出现';
        else subText = '接着来';
      } else {
        subText = '记住了，明天复习会再遇到它';
      }
      var last = s.index >= total - 1;
      feedback = '<section class="feedback ' + (isRight ? 'correct' : 'wrong') + '" id="feedback" aria-live="polite">' +
        '<div class="feedback-head"><span class="feedback-icon" data-icon="' + (isRight ? 'check-circle' : 'x-circle') + '"></span><div><p class="feedback-title">' + (isRight ? '答对了' : '答错了') + '</p><p class="feedback-sub">' + subText + '</p></div></div>' +
        (isRight ? '' : '<p class="answer-line">正确答案是 <b>' + esc(rightText) + '</b>，你选的是 ' + esc(myText) + '</p>') +
        '<div class="explain-box"><p class="explain-label"><span data-icon="lightbulb"></span>为什么</p><p class="explain-text">' + esc(q.explanation || '这道题还没写解析。') + '</p></div>' +
        (q.tip ? '<div class="tip-box"><span data-icon="sparkles"></span><span><strong>记一句</strong>' + esc(q.tip) + '</span></div>' : '') +
        '<div class="feedback-actions"><p class="swipe-hint" aria-hidden="true">' + svg('chevron-up') + '<span>' + (last ? '上滑看结果' : '上滑也能翻页') + '</span></p><button type="button" class="btn btn-primary feedback-next" data-action="next-question">' + (last ? '看看结果' : '下一题') + '</button></div>' +
      '</section>';
    }
    return '<div class="quiz-page">' +
      '<div class="quiz-head">' +
        '<button type="button" class="quiz-close" data-action="exit-quiz" aria-label="退出这一组">' + svg('x') + '</button>' +
        '<div class="quiz-head-main"><p class="quiz-title">' + esc(s.title) + '</p><p class="quiz-count">第 ' + idx + ' 题 / 共 ' + total + ' 题</p></div>' +
        '<button type="button" class="q-fav' + (st.favorite ? ' active' : '') + '" data-action="toggle-fav" data-id="' + esc(q.id) + '" aria-pressed="' + st.favorite + '" aria-label="' + (st.favorite ? '取消收藏' : '收藏') + '">' + svg(st.favorite ? 'star-filled' : 'star') + '</button>' +
      '</div>' +
      '<div class="quiz-progress" role="progressbar" aria-valuemin="0" aria-valuemax="' + total + '" aria-valuenow="' + done + '" aria-label="这组进度"><div class="quiz-progress-fill" style="width:' + prog + '%"></div></div>' +
      '<section class="card question-card">' +
        '<div class="q-meta"><div class="q-meta-left"><span class="module-pill">' + esc(m.name) + '</span><span class="q-row-id">' + (q.number ? '第 ' + esc(q.number) + ' 题' : '单选题') + '</span></div></div>' +
        '<h1 class="q-stem">' + esc(q.stem) + '</h1>' +
        '<div class="options">' + opts + '</div>' +
        feedback +
      '</section>' +
    '</div>';
  }

  /* ---------- 结算页 ---------- */

  function renderResult() {
    var sum = ui.summary;
    if (!sum) return '';
    var st = sum.stats;
    var acc = pct(st.accuracy);
    var wrongAns = sum.answers.filter(function (a) { return !a.correct; });
    var doneIds = {};
    sum.answers.forEach(function (a) { doneIds[a.qid] = true; });
    var restIds = sum.questionIds.filter(function (id) { return !doneIds[id]; });
    var completed = st.completed;
    var titleText;
    if (!completed) titleText = '这次先做到这儿';
    else if (st.wrong === 0) titleText = '全对了';
    else if (st.accuracy >= 0.7) titleText = '大多数都做对了';
    else titleText = '错的有点多，回头再看看';
    var metaText = esc(sum.title) + '，做了 ' + st.answered + ' / ' + st.total + ' 题' + (st.durationSec >= 1 ? '，用了 ' + E.formatDuration(st.durationSec) : '');
    var actions = '';
    if (wrongAns.length > 0) {
      actions += '<button type="button" class="btn btn-primary" data-action="replay-wrong">把错题再做一遍</button>';
      if (restIds.length > 0) actions += '<button type="button" class="btn btn-ghost" data-action="replay-rest">把剩下的 ' + restIds.length + ' 道做完</button>';
      actions += '<button type="button" class="btn btn-ghost" data-action="go-home">回首页</button>';
    } else if (restIds.length > 0) {
      actions += '<button type="button" class="btn btn-primary" data-action="replay-rest">把剩下的 ' + restIds.length + ' 道做完</button>';
      actions += '<button type="button" class="btn btn-ghost" data-action="go-home">回首页</button>';
    } else {
      actions += '<button type="button" class="btn btn-primary" data-action="again-random">再来一组</button>';
      actions += '<button type="button" class="btn btn-ghost" data-action="go-home">回首页</button>';
    }
    var wrongHtml = '';
    if (wrongAns.length) {
      wrongHtml = '<div class="section-head"><h2 class="section-title">错的 ' + wrongAns.length + ' 道，再看一眼</h2></div><div class="wrong-review">' + wrongAns.map(function (a) {
        var q = QMAP[a.qid];
        if (!q) return '';
        var m = moduleOf(q);
        return '<article class="wr-item">' +
          '<div class="wr-meta"><span class="module-pill">' + esc(m.short || m.name) + '</span><span class="q-row-id">第 ' + esc(q.number || '') + ' 题</span></div>' +
          '<p class="wr-stem">' + esc(q.stem) + '</p>' +
          '<p class="wr-line">你选的是 <b class="bad-text">' + esc(LETTERS[a.choice] + '. ' + ((q.options || [])[a.choice] || '')) + '</b></p>' +
          '<p class="wr-line">正确答案 <b class="ok-text">' + esc(LETTERS[q.answerIndex] + '. ' + ((q.options || [])[q.answerIndex] || '')) + '</b></p>' +
          '<p class="wr-explain">' + esc(q.explanation || '这道题还没写解析。') + '</p>' +
        '</article>';
      }).join('') + '</div>';
    }
    var checkedToday = E.isCheckedIn(state, new Date());
    var ckBar = checkedToday ? '' : '<div class="resume-banner"><div class="rb-main"><p class="rb-title">今天的卡还没打</p><p class="rb-sub">顺手点一下，打卡页就多一天</p></div><button type="button" class="btn btn-primary btn-sm" data-action="checkin-today">打个卡</button></div>';
    return '<div class="result-page">' +
      '<div class="result-hero">' + ringHtml(st.accuracy, '<span class="ring-num">' + acc + '<i>%</i></span>', '正确率', 150) + '<h1 class="result-title">' + titleText + '</h1><p class="result-meta">' + metaText + '</p></div>' +
      '<div class="result-stats">' +
        '<div class="rs-item"><p class="rs-num ok-text">' + st.correct + '</p><p class="rs-label">答对</p></div>' +
        '<div class="rs-item"><p class="rs-num' + (st.wrong > 0 ? ' bad-text' : '') + '">' + st.wrong + '</p><p class="rs-label">答错</p></div>' +
        '<div class="rs-item"><p class="rs-num">' + st.answered + '</p><p class="rs-label">做了</p></div>' +
      '</div>' +
      ckBar +
      '<div class="result-actions">' + actions + '</div>' +
      wrongHtml +
    '</div>';
  }

  /* ---------- 弹层 ---------- */

  function sheetHead(title, sub, closable) {
    return '<div class="sheet-handle"></div><div class="sheet-head"><div><h2 class="sheet-title" id="sheetTitle">' + title + '</h2>' + (sub ? '<p class="sheet-sub">' + esc(sub) + '</p>' : '') + '</div>' +
      (closable ? '<button type="button" class="sheet-close" data-action="close-sheet" aria-label="关掉">' + svg('x') + '</button>' : '') + '</div>';
  }
  function sheetInner() {
    var sh = ui.sheet;
    if (!sh) return '';
    var d = sh.data || {};
    if (sh.type === 'count') {
      var list = d.list || [];
      var body = list.length
        ? '<div class="choice-grid">' + list.map(function (c) {
            return '<button type="button" class="choice-btn" data-action="start-count" data-count="' + c.count + '"><b>' + c.label + '</b><small>' + c.small + '</small></button>';
          }).join('') + '</div>'
        : '<div class="empty"><span class="empty-icon" data-icon="book"></span><p class="empty-title">这里暂时没题</p><p class="empty-sub">换个章节试试。</p></div>';
      return sheetHead('做几道？', d.title || '', true) + '<div class="sheet-body">' + body + '</div>';
    }
    if (sh.type === 'detail') {
      var q = QMAP[d.id];
      if (!q) return sheetHead('这道题不见了', '', true) + '<div class="sheet-actions"><button type="button" class="btn btn-primary" data-action="close-sheet">知道了</button></div>';
      var st = E.getStatus(state, q);
      var m = moduleOf(q);
      var opts = (q.options || []).map(function (text, i) {
        var cls = 'detail-option';
        var mark = '';
        if (i === q.answerIndex) { cls += ' correct'; mark = '正确答案'; }
        else if (st.lastChoice === i) { cls += ' wrong'; mark = '上次选了这个'; }
        return '<div class="' + cls + '"><span class="do-letter">' + LETTERS[i] + '</span><span class="do-text">' + esc(text) + '</span>' + (mark ? '<span class="do-mark">' + mark + '</span>' : '') + '</div>';
      }).join('');
      return sheetHead('第 ' + esc(q.number || '') + ' 题', m.name, true) +
        '<div class="sheet-body">' +
          '<p class="detail-stem">' + esc(q.stem) + '</p>' +
          '<div class="detail-options">' + opts + '</div>' +
          '<div class="detail-explain"><p class="explain-label"><span data-icon="lightbulb"></span>为什么</p><p class="explain-text">' + esc(q.explanation || '这道题还没写解析。') + '</p></div>' +
          (q.tip ? '<div class="tip-box"><span data-icon="sparkles"></span><span><strong>记一句</strong>' + esc(q.tip) + '</span></div>' : '') +
          '<div class="detail-actions">' +
            '<button type="button" class="btn btn-ghost btn-sm" data-action="toggle-fav" data-id="' + esc(q.id) + '">' + svg(st.favorite ? 'star-filled' : 'star') + (st.favorite ? '已收藏' : '收藏这道') + '</button>' +
            '<button type="button" class="btn btn-primary btn-sm" data-action="close-sheet">知道了</button>' +
          '</div>' +
        '</div>';
    }
    if (sh.type === 'goal') {
      var goals = E.getDailyGoalOptions();
      return sheetHead('每天做多少题', '定个够得着的数，定多了容易半路放弃。', true) +
        '<div class="sheet-body"><div class="choice-grid">' + goals.map(function (g) {
          return '<button type="button" class="choice-btn' + (g === E.getDailyGoal(state) ? ' selected' : '') + '" data-action="set-goal" data-goal="' + g + '"><b>' + g + '</b><small>道/天</small></button>';
        }).join('') + '</div></div>';
    }
    if (sh.type === 'guide') {
      return sheetHead('复习是怎么算的', '就看这几句。', true) +
        '<div class="sheet-body">' +
          '<p>做错的题当天记下，第二天会出现在复习里。</p>' +
          '<p>连着答对 <b>2 次</b>，这题就不再出现。</p>' +
          '<p>要是中间又答错，那就重新数，第二天还得来找你。</p>' +
          '<p>收藏的题不会自动排进复习，想看的时候去收藏里练。</p>' +
        '</div>' +
        '<div class="sheet-actions"><button type="button" class="btn btn-primary" data-action="close-sheet">知道了</button></div>';
    }
    if (sh.type === 'reset') {
      return '<div class="sheet-handle"></div>' +
        '<span class="confirm-icon danger" data-icon="trash"></span>' +
        '<p class="confirm-title">清空全部学习进度？</p>' +
        '<p class="confirm-body">做题记录、错题本、收藏、打卡和没做完的那组都会被清掉，<b>找不回来</b>。想保留的话，点先不删，去导出进度。</p>' +
        '<div class="sheet-actions stack"><button type="button" class="btn btn-ghost" data-action="close-sheet">先不删</button><button type="button" class="btn btn-danger" data-action="reset-do">清空</button></div>';
    }
    if (sh.type === 'import') {
      return '<div class="sheet-handle"></div>' +
        '<span class="confirm-icon" data-icon="upload"></span>' +
        '<p class="confirm-title">导入会盖掉现在的进度</p>' +
        '<p class="confirm-body">现在这份会换成文件里的那份。要保险的话，先取消，导出备份一下再回来。</p>' +
        '<div class="sheet-actions stack"><button type="button" class="btn btn-ghost" data-action="close-sheet">先不导</button><button type="button" class="btn btn-primary" data-action="choose-import-file">选文件</button></div>';
    }
    if (sh.type === 'exit') {
      var s = state.activeSession;
      var left = s ? remainingOf(s) : 0;
      return '<div class="sheet-handle"></div>' +
        '<span class="confirm-icon" data-icon="lightbulb"></span>' +
        '<p class="confirm-title">先到这儿？</p>' +
        '<p class="confirm-body">做过的题都记下了。这组还剩 <b>' + left + '</b> 道，下次能接着做。</p>' +
        '<div class="sheet-actions stack">' +
          '<button type="button" class="btn btn-primary" data-action="close-sheet">接着做</button>' +
          '<button type="button" class="btn btn-ghost" data-action="leave-session">先退出，回头再做</button>' +
          '<button type="button" class="btn btn-plain btn-block" data-action="finish-session">结束这组，看看做得怎么样</button>' +
        '</div>';
    }
    if (sh.type === 'replace') {
      var ps = state.activeSession;
      var pl = ps ? remainingOf(ps) : 0;
      return '<div class="sheet-handle"></div>' +
        '<span class="confirm-icon" data-icon="refresh"></span>' +
        '<p class="confirm-title">还有一组没做完</p>' +
        '<p class="confirm-body">上次那组还剩 <b>' + pl + '</b> 道，做过的都记着。要接着做，还是开新的一组？</p>' +
        '<div class="sheet-actions stack">' +
          '<button type="button" class="btn btn-primary" data-action="resume-session">接着上次</button>' +
          '<button type="button" class="btn btn-ghost" data-action="replace-plan">开新的一组</button>' +
        '</div>';
    }
    if (sh.type === 'install') {
      var steps = '<div class="install-steps">' +
        '<div class="step-item"><span class="step-num">1</span><span>iPhone 上用 Safari 打开这页，点底部中间那个分享箭头。</span></div>' +
        '<div class="step-item"><span class="step-num">2</span><span>在菜单里点添加到主屏幕，再点添加。</span></div>' +
        '<div class="step-item"><span class="step-num">3</span><span>安卓手机上，在浏览器菜单里点安装应用或添加到主屏幕。</span></div>' +
        '</div><p class="sheet-sub" style="margin-top:6px">装好之后，桌面有个橙色图标，坐地铁没信号也能做。</p>';
      return sheetHead('装到手机上', '', true) + '<div class="sheet-body">' + steps + '</div>' +
        '<div class="sheet-actions stack">' + (ui.installPrompt ? '<button type="button" class="btn btn-primary" data-action="do-install">直接安装</button>' : '') + '<button type="button" class="btn btn-ghost" data-action="close-sheet">知道了</button></div>';
    }
    return '';
  }
  function renderSheet() {
    var root = document.getElementById('overlay-root');
    if (!root) return;
    if (!ui.sheet) { root.innerHTML = ''; document.body.classList.remove('sheet-open'); return; }
    root.innerHTML = '<div class="sheet-backdrop" data-sheet-backdrop="1"><div class="sheet" role="dialog" aria-modal="true" tabindex="-1">' + sheetInner() + '</div></div>';
    document.body.classList.add('sheet-open');
    hydrateIcons(root);
    var sheetEl = root.querySelector('.sheet');
    if (sheetEl) { try { sheetEl.focus({ preventScroll: true }); } catch (e) { sheetEl.focus(); } }
  }
  function openSheet(type, data) { ui.sheet = { type: type, data: data || {} }; renderSheet(); }
  function closeSheet() {
    ui.sheet = null;
    var root = document.getElementById('overlay-root');
    if (root) root.innerHTML = '';
    document.body.classList.remove('sheet-open');
  }
  function openExitSheet(then) { openSheet('exit', { then: then || 'home' }); }
  function openCountSheet(mode, options, title) {
    var pool = E.getPoolCount(mode, options || {}, state, QUESTIONS, new Date());
    var base = mode === 'module' ? [10, 15] : [10, 20, 30];
    var list = [];
    base.forEach(function (c) { if (c < pool) list.push({ count: c, label: String(c), small: '道' }); });
    if (pool > 0) list.push({ count: pool, label: '全部', small: pool + ' 道' });
    openSheet('count', { mode: mode, options: options || {}, title: title || '练习', pool: pool, list: list });
  }

  /* ---------- 导出 / 导入 ---------- */

  function exportData() {
    var payload = { app: 'zhiyue', version: 1, exportedAt: new Date().toISOString(), state: state };
    downloadBlob(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }), '利比多题目斩-学习进度-' + dateKey(new Date()) + '.json');
    toast('进度文件存好了');
  }
  function exportWrongNote() {
    var ids = E.getWrongOpenIds(state, QUESTIONS, new Date());
    if (!ids.length) { toast('现在没有错题，不用导'); return; }
    var lines = [BRAND + ' 错题本', '导出于 ' + dateKey(new Date()), '共 ' + ids.length + ' 道', ''];
    ids.forEach(function (id, i) {
      var q = QMAP[id];
      if (!q) return;
      lines.push((i + 1) + '. ' + q.stem);
      (q.options || []).forEach(function (o, j) { lines.push('   ' + LETTERS[j] + '. ' + o); });
      lines.push('   答案：' + q.answer + (q.explanation ? '   ' + q.explanation : ''));
      if (q.tip) lines.push('   记住一句：' + q.tip);
      lines.push('');
    });
    downloadBlob(new Blob([lines.join('\r\n')], { type: 'text/plain;charset=utf-8' }), '利比多题目斩-错题本-' + dateKey(new Date()) + '.txt');
    toast('错题本存好了');
  }
  function handleImportFile(file) {
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var raw = JSON.parse(String(reader.result));
        var src = (raw && typeof raw === 'object' && raw.state && typeof raw.state === 'object') ? raw.state : raw;
        if (!src || typeof src !== 'object' || (!src.progress && !src.daily && !src.sessions && !src.profile && !src.checkins)) throw new Error('bad file');
        state = E.normalizeState(src, new Date());
        save();
        ui.summary = null;
        ui.reviewTab = 'due';
        ui.bank = { query: '', module: 'all', status: 'all' };
        ui.calOffset = 0;
        ui.allowLeave = false;
        closeSheet();
        applyTheme();
        go('home');
        toast('进度导进来了，接着练');
      } catch (err) {
        toast('这个文件读不懂，换一个试试');
      }
    };
    reader.onerror = function () { toast('文件没读出来，再选一次'); };
    reader.readAsText(file);
  }

  /* ---------- 渲染与路由 ---------- */

  var ROUTE_TITLES = { home: '今天', practice: '刷题', review: '复习', bank: '题库', data: '我的', checkin: '打卡' };
  function syncScrollChrome() {
    var tb = document.getElementById('topbar');
    if (tb) tb.classList.toggle('scrolled', window.scrollY > 8);
    var t = document.getElementById('brandRoute');
    if (t) {
      var title = ROUTE_TITLES[ui.route] || '';
      if (t.textContent !== title) t.textContent = title;
    }
  }
  function updateChrome() {
    var route = ui.route;
    var stats = E.getStats(state, QUESTIONS, new Date());
    var ck = E.getCheckinStats(state, new Date());
    var activeTab = 'home';
    if (route === 'review') activeTab = 'review';
    else if (route === 'checkin') activeTab = 'checkin';
    else if (route === 'data') activeTab = 'data';
    else if (route === 'practice' || route === 'bank' || route === 'quiz' || route === 'result') activeTab = 'practice';
    var tabs = document.querySelectorAll('.tab, .side-row');
    for (var i = 0; i < tabs.length; i++) {
      var on = tabs[i].getAttribute('data-nav') === activeTab;
      tabs[i].classList.toggle('active', on);
      if (on) tabs[i].setAttribute('aria-current', 'page');
      else tabs[i].removeAttribute('aria-current');
    }
    var badges = document.querySelectorAll('#sideDueBadge, #sideNavBadge');
    for (var b = 0; b < badges.length; b++) {
      if (stats.due > 0) { badges[b].hidden = false; badges[b].textContent = stats.due > 99 ? '99+' : String(stats.due); }
      else { badges[b].hidden = true; badges[b].textContent = ''; }
    }
    var stText = document.getElementById('topStreakText');
    if (stText) stText.textContent = ck.checkedToday ? '连着 ' + ck.current + ' 天' : (ck.current > 0 ? '今天还没打卡' : '还没打卡');
  }
  function render() {
    var view = document.getElementById('view');
    if (!view) return;
    if (ui.route === 'quiz' && !state.activeSession) {
      ui.route = 'home';
      try { history.replaceState(null, '', '#/home'); } catch (e) {}
    }
    if (ui.route === 'result' && !ui.summary) {
      ui.route = 'home';
      try { history.replaceState(null, '', '#/home'); } catch (e) {}
    }
    var route = ui.route;
    var html;
    if (route === 'practice') html = renderPractice();
    else if (route === 'review') html = renderReview();
    else if (route === 'bank') html = renderBank();
    else if (route === 'data') html = renderData();
    else if (route === 'checkin') html = renderCheckin();
    else if (route === 'quiz') html = renderQuiz();
    else if (route === 'result') html = renderResult();
    else html = renderHome();
    view.innerHTML = html;
    document.body.classList.toggle('in-session', route === 'quiz' || route === 'result');
    updateChrome();
    hydrateIcons(view);
    var fills = view.querySelectorAll('.ring-fill[data-ring-offset]');
    if (fills.length) {
      requestAnimationFrame(function () {
        for (var i = 0; i < fills.length; i++) fills[i].style.strokeDashoffset = fills[i].getAttribute('data-ring-offset');
      });
    }
    syncScrollChrome();
  }
  function parseHash() {
    var raw = (location.hash || '').replace(/^#\/?/, '');
    var qi = raw.indexOf('?');
    if (qi !== -1) raw = raw.slice(0, qi);
    var parts = raw.split('/');
    var routes = ['home', 'practice', 'review', 'checkin', 'data', 'bank', 'quiz', 'result'];
    var route = parts[0] || 'home';
    if (routes.indexOf(route) === -1) route = 'home';
    var param = parts[1] || null;
    if (route === 'quiz' && param === 'result') { route = 'result'; param = null; }
    return { route: route, param: param };
  }
  function go(route) {
    if (state.activeSession && route !== 'quiz' && route !== 'result' && ui.route === 'quiz' && !ui.allowLeave) {
      openExitSheet(route);
      return;
    }
    var h = '#/' + route;
    if (location.hash === h) {
      ui.route = route;
      closeSheet();
      render();
      window.scrollTo(0, 0);
    } else {
      location.hash = h;
    }
  }
  function onHashChange() {
    var p = parseHash();
    if (state.activeSession && ui.route === 'quiz' && p.route !== 'quiz' && p.route !== 'result' && !ui.allowLeave) {
      try { history.replaceState(null, '', '#/quiz'); } catch (e) { location.replace('#/quiz'); }
      openExitSheet(p.route);
      return;
    }
    ui.allowLeave = false;
    if (p.route === 'quiz' && !state.activeSession) {
      try { history.replaceState(null, '', '#/home'); } catch (e) {}
      p = { route: 'home', param: null };
    }
    if (p.route === 'result' && !ui.summary) {
      try { history.replaceState(null, '', '#/home'); } catch (e) {}
      p = { route: 'home', param: null };
    }
    ui.route = p.route;
    ui.param = p.param;
    closeSheet();
    render();
    window.scrollTo(0, 0);
    var v = document.getElementById('view');
    if (v) { try { v.focus({ preventScroll: true }); } catch (e) {} }
  }

  /* ---------- 事件 ---------- */

  function handleAction(action, el) {
    var d = el.dataset || {};
    switch (action) {
      case 'go-checkin': go('checkin'); break;
      case 'quick-bank': go('bank'); break;
      case 'quick-wrong': ui.reviewTab = 'wrong'; go('review'); break;
      case 'quick-fav': ui.reviewTab = 'fav'; go('review'); break;
      case 'start-daily': startPlanWithGuard('daily', { count: Number(d.count) || undefined }); break;
      case 'start-review-due': startPlanWithGuard('review', { scope: 'due', count: 20 }); break;
      case 'start-review':
        if (ui.reviewTab === 'wrong') startPlanWithGuard('wrong', { count: 20 });
        else if (ui.reviewTab === 'fav') startPlanWithGuard('favorite', { count: 20 });
        else startPlanWithGuard('review', { scope: 'due', count: 20 });
        break;
      case 'set-review-tab':
        ui.reviewTab = d.tab === 'wrong' ? 'wrong' : (d.tab === 'fav' ? 'fav' : 'due');
        render();
        break;
      case 'open-count':
        openCountSheet(d.mode === 'module' ? 'module' : 'random', d.mode === 'module' ? { module: d.module } : {}, d.title || '练习');
        break;
      case 'practice-wrong':
        if (E.getWrongOpenIds(state, QUESTIONS, new Date()).length === 0) { toast('错题本空着，没有要重练的'); break; }
        startPlanWithGuard('wrong', { count: 20 });
        break;
      case 'practice-fav':
        if (E.getFavoriteIds(state, QUESTIONS).length === 0) { toast('还没收藏过题，答题时点一下星星'); break; }
        startPlanWithGuard('favorite', { count: 20 });
        break;
      case 'start-count': {
        var sh = ui.sheet;
        if (!sh || sh.type !== 'count') break;
        var opts = {};
        for (var k in sh.data.options) opts[k] = sh.data.options[k];
        opts.count = Number(d.count);
        var mode = sh.data.mode;
        closeSheet();
        startPlanWithGuard(mode, opts);
        break;
      }
      case 'open-detail': openSheet('detail', { id: d.id }); break;
      case 'practice-one':
        if (!QMAP[d.id]) break;
        startPlanWithGuard('filtered', { ids: [d.id], title: '练这题' });
        break;
      case 'toggle-fav': applyFav(d.id); break;
      case 'next-question': nextQuestion(); break;
      case 'select-option': answerCurrent(Number(d.choice)); break;
      case 'exit-quiz': openExitSheet('home'); break;
      case 'leave-session': {
        var then = (ui.sheet && ui.sheet.data && ui.sheet.data.then) || 'home';
        ui.allowLeave = true;
        closeSheet();
        go(then);
        break;
      }
      case 'finish-session': closeSheet(); finishSession(); break;
      case 'resume-session': closeSheet(); go('quiz'); break;
      case 'replace-plan': {
        var pp = ui.pendingPlan;
        ui.pendingPlan = null;
        closeSheet();
        if (pp) startPlan(pp.mode, pp.options);
        break;
      }
      case 'replay-wrong': {
        var sum = ui.summary;
        if (!sum) break;
        var ids = sum.answers.filter(function (a) { return !a.correct; }).map(function (a) { return a.qid; });
        if (!ids.length) { toast('这组没有错题'); break; }
        startPlanWithGuard('filtered', { ids: ids, title: '错题再练' });
        break;
      }
      case 'replay-rest': {
        var sum2 = ui.summary;
        if (!sum2) break;
        var doneIds = {};
        sum2.answers.forEach(function (a) { doneIds[a.qid] = true; });
        var rest = sum2.questionIds.filter(function (id) { return !doneIds[id]; });
        if (!rest.length) { toast('没有剩下的题了'); break; }
        startPlanWithGuard('filtered', { ids: rest, title: '接着做' });
        break;
      }
      case 'again-random': startPlanWithGuard('random', { count: 20 }); break;
      case 'go-home': go('home'); break;
      case 'checkin': case 'checkin-today': doCheckin(); break;
      case 'share-checkin': shareCheckin(); break;
      case 'cal-prev': ui.calOffset -= 1; render(); break;
      case 'cal-next': if (ui.calOffset < 0) { ui.calOffset += 1; render(); } break;
      case 'bank-module': ui.bank.module = d.module || 'all'; render(); break;
      case 'bank-status': ui.bank.status = d.status || 'all'; render(); break;
      case 'bank-clear': ui.bank = { query: '', module: 'all', status: 'all' }; render(); break;
      case 'open-goal': openSheet('goal', {}); break;
      case 'set-goal':
        if (E.setDailyGoal(state, Number(d.goal))) {
          save();
          closeSheet();
          toast('好，每天就做 ' + Number(d.goal) + ' 题');
          render();
        }
        break;
      case 'export-data': exportData(); break;
      case 'export-wrong': exportWrongNote(); break;
      case 'import-data': {
        var statsNow = E.getStats(state, QUESTIONS, new Date());
        if (statsNow.attempts > 0 || statsNow.sessions > 0 || checkinStats().total > 0) openSheet('import', {});
        else { var inp = document.getElementById('importFile'); if (inp) inp.click(); }
        break;
      }
      case 'choose-import-file': {
        closeSheet();
        var inp2 = document.getElementById('importFile');
        if (inp2) inp2.click();
        break;
      }
      case 'show-install': openSheet('install', {}); break;
      case 'show-guide': openSheet('guide', {}); break;
      case 'reset-ask': openSheet('reset', {}); break;
      case 'reset-do':
        state = E.createState(new Date());
        ui.summary = null;
        ui.reviewTab = 'due';
        ui.bank = { query: '', module: 'all', status: 'all' };
        ui.calOffset = 0;
        ui.allowLeave = false;
        save();
        closeSheet();
        go('home');
        toast('清空了，从头再来');
        break;
      case 'close-sheet': closeSheet(); break;
      case 'do-install': {
        var p = ui.installPrompt;
        if (!p) { closeSheet(); break; }
        ui.installPrompt = null;
        try {
          p.prompt();
          if (p.userChoice && p.userChoice.then) p.userChoice.then(function () { closeSheet(); });
          else closeSheet();
        } catch (e) { closeSheet(); }
        break;
      }
      default: break;
    }
  }

  function closeSwipeRows(except) {
    var rows = document.querySelectorAll('.q-row.open');
    for (var i = 0; i < rows.length; i++) {
      if (rows[i] !== except) rows[i].classList.remove('open');
    }
  }

  function bindGestures() {
    document.addEventListener('pointerdown', function (ev) {
      if (ev.pointerType === 'mouse' && ev.button !== 0) return;
      var t = ev.target;
      if (!t || !t.closest) return;

      var head = t.closest('.sheet-handle, .sheet-head');
      if (head && ui.sheet && !t.closest('button, a, input, select, textarea, label')) {
        var sheet = document.querySelector('#overlay-root .sheet');
        var backdrop = document.querySelector('#overlay-root .sheet-backdrop');
        if (!sheet || !backdrop) return;
        sheet.classList.add('dragging');
        backdrop.classList.add('dragging');
        swipeDrag = { kind: 'sheet', id: ev.pointerId, el: head, sheet: sheet, backdrop: backdrop, startY: ev.clientY, dy: 0, lastY: ev.clientY, lastT: Date.now(), moved: false };
        try { head.setPointerCapture(ev.pointerId); } catch (e) {}
        return;
      }

      var front = t.closest('.q-list .q-row .swipe-front');
      if (front) {
        var row = front.parentNode;
        var act = row.querySelector('.swipe-actions');
        var w = act ? act.getBoundingClientRect().width : 88;
        var open = row.classList.contains('open');
        swipeDrag = { kind: 'row', id: ev.pointerId, row: row, front: front, startX: ev.clientX, startY: ev.clientY, width: w, open: open, base: open ? w : 0, shift: open ? -w : 0, lastX: ev.clientX, lastT: Date.now(), active: false, moved: false };
        try { front.setPointerCapture(ev.pointerId); } catch (e) {}
        return;
      }

      var next = t.closest('.feedback-next');
      if (next) {
        swipeDrag = { kind: 'next', id: ev.pointerId, el: next, startY: ev.clientY, dy: 0, lastY: ev.clientY, lastT: Date.now(), moved: false };
        next.classList.add('dragging');
        try { next.setPointerCapture(ev.pointerId); } catch (e) {}
      }
    });

    document.addEventListener('pointermove', function (ev) {
      var g = swipeDrag;
      if (!g || g.id !== ev.pointerId) return;
      if (g.kind === 'sheet') {
        var dy = ev.clientY - g.startY;
        g.dy = dy;
        if (Math.abs(dy) > 2) g.moved = true;
        var ty = dy > 0 ? dy : dy * 0.22;
        g.sheet.style.transform = 'translate3d(0,' + ty + 'px,0)';
        g.backdrop.style.opacity = String(Math.max(0.2, 1 - Math.max(0, dy) / 460));
        g.lastY = ev.clientY;
        g.lastT = Date.now();
        return;
      }
      if (g.kind === 'row') {
        var dx = ev.clientX - g.startX;
        var ddy = ev.clientY - g.startY;
        if (!g.active) {
          if (Math.abs(dx) < 8 && Math.abs(ddy) < 8) return;
          if (Math.abs(ddy) > Math.abs(dx)) { swipeDrag = null; return; }
          g.active = true;
          g.moved = true;
          closeSwipeRows(g.row);
          g.row.classList.add('dragging');
        }
        var lo = -Math.min(260, g.row.offsetWidth * 0.72);
        var shift = Math.max(lo, Math.min(24, -g.base + dx));
        g.shift = shift;
        g.front.style.transform = 'translate3d(' + shift + 'px,0,0)';
        g.lastX = ev.clientX;
        g.lastT = Date.now();
        if (ev.cancelable) ev.preventDefault();
        return;
      }
      if (g.kind === 'next') {
        var ny = ev.clientY - g.startY;
        if (Math.abs(ny) > 6) g.moved = true;
        g.dy = ny;
        var yty = ny < 0 ? Math.max(ny, -72) : Math.min(ny * 0.25, 10);
        g.el.style.transform = 'translate3d(0,' + yty + 'px,0)';
        g.lastY = ev.clientY;
        g.lastT = Date.now();
      }
    }, { passive: false });

    function endGesture(ev, cancelled) {
      var g = swipeDrag;
      if (!g || g.id !== ev.pointerId) return;
      swipeDrag = null;
      var now = Date.now();
      var dt = Math.max(1, now - g.lastT);
      if (g.kind === 'sheet') {
        g.sheet.classList.remove('dragging');
        g.backdrop.classList.remove('dragging');
        var vy = (ev.clientY - g.lastY) / dt;
        g.sheet.style.transform = '';
        g.backdrop.style.opacity = '';
        if (!cancelled && (g.dy > 110 || (g.dy > 28 && vy > 0.55))) {
          g.sheet.classList.add('closing');
          g.backdrop.classList.add('closing');
          setTimeout(function () {
            if (ui.sheet && document.querySelector('#overlay-root .sheet.closing')) closeSheet();
          }, 170);
        }
        return;
      }
      if (g.kind === 'row') {
        if (!g.active) return;
        g.row.classList.remove('dragging');
        g.front.style.transform = '';
        var vx = (ev.clientX - g.lastX) / dt;
        var shift = g.shift || 0;
        swipeClickGuardUntil = now + 140;
        if (cancelled) return;
        var full = Math.min(200, g.row.offsetWidth * 0.55);
        if (!g.open && (shift < -full || vx < -1.4)) {
          g.row.classList.remove('open');
          var act = g.row.querySelector('.swipe-act');
          if (act) handleAction('practice-one', act);
          swipeClickGuardUntil = now + 420;
          return;
        }
        var shouldOpen = g.open ? !(shift > -g.width / 2 || vx > 0.55) : (shift < -g.width / 2 || vx < -0.55);
        g.row.classList.toggle('open', shouldOpen);
        return;
      }
      if (g.kind === 'next') {
        g.el.classList.remove('dragging');
        g.el.style.transform = '';
        if (cancelled) return;
        var vy2 = (ev.clientY - g.lastY) / dt;
        if (g.moved && (g.dy < -38 || vy2 < -0.5)) {
          swipeClickGuardUntil = now + 380;
          nextQuestion();
        }
      }
    }
    document.addEventListener('pointerup', function (ev) { endGesture(ev, false); });
    document.addEventListener('pointercancel', function (ev) { endGesture(ev, true); });
  }

  function bindEvents() {
    document.addEventListener('click', function (ev) {
      var t = ev.target;
      if (!t || !t.closest) return;
      if (Date.now() < swipeClickGuardUntil && (t.closest('.q-row') || t.closest('.feedback-next'))) {
        ev.preventDefault();
        ev.stopPropagation();
        return;
      }
      var openRow = t.closest('.q-row.open');
      if (openRow && !t.closest('.swipe-actions')) {
        closeSwipeRows();
        ev.preventDefault();
        ev.stopPropagation();
        return;
      }
      var backdrop = t.closest('[data-sheet-backdrop]');
      if (backdrop && t === backdrop) { closeSheet(); return; }
      var anchor = t.closest('a[href^="#/"]');
      if (anchor) {
        ev.preventDefault();
        var r = anchor.getAttribute('href').replace(/^#\/?/, '').split('/')[0] || 'home';
        if (r === 'quiz' && !state.activeSession) r = 'home';
        go(r);
        return;
      }
      var el = t.closest('[data-action]');
      if (!el || el.disabled) return;
      handleAction(el.getAttribute('data-action'), el);
    });

    document.addEventListener('input', function (ev) {
      if (ev.target && ev.target.id === 'bankSearch') {
        ui.bank.query = ev.target.value;
        refreshBankResults();
      }
    });

    document.addEventListener('change', function (ev) {
      if (ev.target && ev.target.id === 'importFile') {
        var f = ev.target.files && ev.target.files[0];
        ev.target.value = '';
        handleImportFile(f);
      }
    });

    document.addEventListener('keydown', function (ev) {
      var t = ev.target || {};
      var inField = t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable;
      if (ev.key === 'Escape') {
        if (ui.sheet) { closeSheet(); return; }
        if (ui.route === 'quiz' && state.activeSession) openExitSheet('home');
        return;
      }
      if (inField || ev.metaKey || ev.ctrlKey || ev.altKey) return;
      if (ui.route === 'quiz' && state.activeSession) {
        var s = state.activeSession;
        var q = currentQ(s);
        if (!q) return;
        var ans = lastAnswer(s, q.id);
        var k = String(ev.key || '').toLowerCase();
        var idx = -1;
        if (k >= '1' && k <= '4') idx = Number(k) - 1;
        else if (k.length === 1 && 'abcd'.indexOf(k) !== -1) idx = 'abcd'.indexOf(k);
        if (idx >= 0) {
          ev.preventDefault();
          if (!ans) answerCurrent(idx);
          return;
        }
        if (ev.key === 'Enter' || ev.key === ' ') {
          if (ans) { ev.preventDefault(); nextQuestion(); }
          return;
        }
        if (k === 's') { ev.preventDefault(); applyFav(q.id); return; }
      }
      if (ev.key === 'Enter' && ui.sheet && !inField) {
        var primary = document.querySelector('#overlay-root .btn-primary');
        if (primary) { ev.preventDefault(); primary.click(); }
      }
    });
    bindGestures();
  }

  function registerSW() {
    if (!('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('./sw.js').catch(function () { /* 离线壳没注册上也不耽误刷题 */ });
  }

  function init() {
    applyTheme();
    bindEvents();
    hydrateIcons(document);
    var raw = (location.hash || '').replace(/^#\/?/, '').split('?')[0];
    var p = parseHash();
    if (!raw) {
      try { history.replaceState(null, '', '#/home'); } catch (e) { location.hash = '#/home'; }
      p = { route: 'home', param: null };
    }
    if (p.route === 'quiz' && !state.activeSession) {
      try { history.replaceState(null, '', '#/home'); } catch (e) {}
      p = { route: 'home', param: null };
    }
    if (p.route === 'result' && !ui.summary) {
      try { history.replaceState(null, '', '#/home'); } catch (e) {}
      p = { route: 'home', param: null };
    }
    ui.route = p.route;
    ui.param = p.param;
    window.addEventListener('hashchange', onHashChange);
    render();

    if (document.readyState === 'complete') registerSW();
    else window.addEventListener('load', registerSW);
    window.addEventListener('beforeinstallprompt', function (e) {
      e.preventDefault();
      ui.installPrompt = e;
    });
    window.addEventListener('appinstalled', function () {
      ui.installPrompt = null;
      toast('装好了，桌面上能找到了');
    });
    window.addEventListener('scroll', syncScrollChrome, { passive: true });
    try {
      var mq = window.matchMedia('(prefers-color-scheme: dark)');
      if (mq && mq.addEventListener) {
        mq.addEventListener('change', function () { applyTheme(); });
      }
    } catch (e) { /* 老浏览器不认这个，没关系 */ }
  }

  init();
})();
