/* 力比多复习题 · 应用层：路由、页面渲染、练习会话与本地数据管理 */
(function () {
  'use strict';

  var E = window.ZhiyueEngine;
  var DATA = window.ZHIYUE_DATA;
  var ICONS = window.ZHIYUE_ICONS || {};
  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  if (!E || !DATA) {
    var bootView = $('#view');
    if (bootView) {
      bootView.innerHTML = '<div class="empty"><h3>页面没有加载完整</h3><p>请确认 assets 目录中的题库、引擎和脚本都已就位，然后刷新页面。</p></div>';
    }
    return;
  }

  var QUESTIONS = DATA.questions || [];
  var QMAP = {};
  QUESTIONS.forEach(function (q) { QMAP[q.id] = q; });
  var MODULES = E.MODULES || [];
  var MODULE_MAP = E.MODULE_MAP || {};
  var ICON = function (name) { return '<span data-icon="' + name + '" aria-hidden="true"></span>'; };

  var BRAND_MARK = '<svg viewBox="0 0 44 44" role="img" aria-hidden="true">' +
    '<rect width="44" height="44" rx="13" fill="#1D473A"/>' +
    '<path d="M11 29.5c4.6-1 8.1-2.6 11-4.9 2.9 2.3 6.4 3.9 11 4.9" fill="none" stroke="#F6F1E6" stroke-width="2.5" stroke-linecap="round"/>' +
    '<path d="M22 25V11m0 0-4.2 4.2M22 11l4.2 4.2" fill="none" stroke="#F26B4E" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>' +
    '<circle cx="32.5" cy="12.5" r="2.6" fill="#F6F1E6"/></svg>';

  var STATUS_TEXT = { unseen: '未做', done: '已做', wrong: '错题', mastered: '已掌握' };
  var MODE_ICON = { daily: 'sparkles', random: 'shuffle', wrong: 'refresh', review: 'refresh', favorite: 'bookmark', module: 'layers', filtered: 'target' };
  var MODE_LABEL = { daily: '每日一练', random: '随机练习', wrong: '错题重练', review: '错题复习', favorite: '收藏重练', module: '章节专项', filtered: '单题练习' };

  var state = loadState();
  var pendingPrompt = null;
  var toastTimer = null;
  var storageWarned = false;

  var ui = {
    reviewTab: 'due',
    reviewModule: 'all',
    bankTab: 'all',
    bankModule: 'all',
    bankSearch: '',
    bankLimit: 40,
    historyLimit: 5,
    quizSelected: null,
    sheet: null,
    pendingPlan: null,
    pendingImport: null
  };

  /* ------------------------------------------------------------------------
     基础工具
     ------------------------------------------------------------------------ */

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  function pct(value) { return Math.round((Number(value) || 0) * 100); }
  function clamp(n, min, max) { return Math.min(max, Math.max(min, n)); }
  function pad2(n) { return n < 10 ? '0' + n : String(n); }

  function letterAt(index) { return index == null || index < 0 ? '—' : 'ABCD'.charAt(index); }

  function loadState() {
    var raw = null;
    try {
      raw = JSON.parse(window.localStorage.getItem(E.STORAGE_KEY) || 'null');
    } catch (err) {
      raw = null;
    }
    try {
      return E.normalizeState(raw, new Date());
    } catch (err) {
      return E.createState(new Date());
    }
  }

  function save() {
    try {
      window.localStorage.setItem(E.STORAGE_KEY, JSON.stringify(state));
    } catch (err) {
      if (!storageWarned) {
        storageWarned = true;
        toast('浏览器禁止了本地存储，本次进度可能无法保留', true);
      }
    }
  }

  function resetUi() {
    ui.reviewTab = 'due';
    ui.reviewModule = 'all';
    ui.bankTab = 'all';
    ui.bankModule = 'all';
    ui.bankSearch = '';
    ui.bankLimit = 40;
    ui.historyLimit = 5;
    ui.quizSelected = null;
    ui.pendingPlan = null;
    ui.pendingImport = null;
  }

  function toast(message, isError) {
    var el = $('#toast');
    if (!el) return;
    el.textContent = message;
    el.classList.toggle('error', !!isError);
    el.classList.add('show');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () { el.classList.remove('show'); }, 2600);
  }

  function hydrateIcons(root) {
    $$('[data-icon]', root || document).forEach(function (el) {
      var name = el.getAttribute('data-icon');
      if (ICONS[name]) el.innerHTML = ICONS[name];
    });
  }

  function moduleOf(q) { return MODULE_MAP[q.module] || { name: q.module, color: '#2F6B56', short: q.module }; }

  function dateKey(date) { return E.dateKey(date); }

  function monthDay(date) {
    var d = new Date(date);
    return (d.getMonth() + 1) + ' 月 ' + d.getDate() + ' 日';
  }

  function timeLabel(date) {
    var d = new Date(date);
    return pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  function relativeTime(value) {
    if (!value) return '';
    var d = new Date(value);
    if (isNaN(d.getTime())) return '';
    var delta = E.dayDiff(E.startOfDay(new Date()), E.startOfDay(d));
    if (delta === 0) return '今天 ' + timeLabel(d);
    if (delta === -1) return '昨天 ' + timeLabel(d);
    if (delta === 1) return '明天 ' + timeLabel(d);
    return (d.getMonth() + 1) + ' 月 ' + d.getDate() + ' 日 ' + timeLabel(d);
  }

  function planTitle(mode, options) {
    options = options || {};
    if (mode === 'daily') return '今日一练';
    if (mode === 'random') return '随机练习';
    if (mode === 'wrong') return '错题重练';
    if (mode === 'review') return options.scope === 'all' ? '错题重练' : '今日复习';
    if (mode === 'favorite') return '收藏重练';
    if (mode === 'module') return (MODULE_MAP[options.module] ? MODULE_MAP[options.module].name : '章节') + ' · 专项练习';
    return options.title || '专项练习';
  }

  function answerOf(session, qid) {
    for (var i = 0; i < session.answers.length; i++) {
      if (session.answers[i].qid === qid) return session.answers[i];
    }
    return null;
  }

  function findSession(id) {
    for (var i = 0; i < state.sessions.length; i++) {
      if (state.sessions[i].id === id) return state.sessions[i];
    }
    return null;
  }

  function sortedSessions() {
    return state.sessions.slice()
      .filter(function (s) { return s && s.answers && s.answers.length > 0; })
      .sort(function (a, b) {
        return new Date(b.endedAt || b.startedAt).getTime() - new Date(a.endedAt || a.startedAt).getTime();
      });
  }

  function parseRoute() {
    var raw = location.hash.replace(/^#\/?/, '');
    var parts = raw.split('/').filter(Boolean);
    var name = parts[0] || 'home';
    if (['home', 'practice', 'review', 'bank', 'data', 'quiz', 'result'].indexOf(name) < 0) name = 'home';
    var id = null;
    if (parts[1]) {
      try { id = decodeURIComponent(parts[1]); } catch (err) { id = parts[1]; }
    }
    return { name: name, id: id };
  }

  function go(path, replace) {
    var target = '#' + path;
    if (location.hash === target) {
      hideSheet();
      ui.quizSelected = null;
      render();
    } else if (replace) {
      location.replace(target);
    } else {
      location.hash = target;
    }
  }

  function ringHtml(percent, centerValue, label, extraClass) {
    var radius = 66;
    var circumference = 2 * Math.PI * radius;
    var safe = clamp(percent, 0, 1);
    var offset = circumference * (1 - safe);
    return '<div class="ring ' + (extraClass || '') + '">' +
      '<svg viewBox="0 0 162 162" aria-hidden="true">' +
      '<circle class="ring-track" cx="81" cy="81" r="' + radius + '"></circle>' +
      '<circle class="ring-value" cx="81" cy="81" r="' + radius + '" stroke-dasharray="' + circumference.toFixed(2) + '" stroke-dashoffset="' + offset.toFixed(2) + '"></circle>' +
      '</svg>' +
      '<div class="ring-center"><strong>' + centerValue + '</strong><span>' + esc(label) + '</span></div>' +
      '</div>';
  }

  function brandLink(extraClass) {
    return '<a class="brand ' + (extraClass || '') + '" href="#/home" aria-label="力比多复习题 · 回到今日">' +
      '<span class="brand-mark" aria-hidden="true">' + BRAND_MARK + '</span>' +
      '<span class="brand-text"><span class="brand-name">力比多复习题</span><span class="brand-sub">AI 通识 · 每日一练</span></span>' +
      '</a>';
  }

  function statusChip(status) {
    return '<span class="status-chip ' + status + '">' + (STATUS_TEXT[status] || '未做') + '</span>';
  }

  function emptyHtml(icon, title, text, actionHtml) {
    return '<div class="empty"><div class="empty-icon">' + ICON(icon) + '</div><h3>' + esc(title) + '</h3><p>' + esc(text) + '</p>' + (actionHtml || '') + '</div>';
  }

  function progressBar(value, cls) {
    var width = clamp(Number(value) || 0, 0, 1) * 100;
    return '<div class="progress-track ' + (cls || '') + '"><span class="progress-fill" style="width:' + width.toFixed(1) + '%"></span></div>';
  }

  function starButton(id, active, extraClass) {
    return '<button type="button" class="star-btn ' + (extraClass || '') + ' ' + (active ? 'active' : '') + '" data-action="toggle-favorite" data-id="' + esc(id) + '" aria-label="' + (active ? '取消收藏' : '收藏这道题') + '" aria-pressed="' + (active ? 'true' : 'false') + '">' + ICON(active ? 'star-filled' : 'star') + '</button>';
  }

  /* ------------------------------------------------------------------------
     外壳：导航高亮、侧栏目标、角标
     ------------------------------------------------------------------------ */

  function updateShell(route) {
    var now = new Date();
    var stats = E.getStats(state, QUESTIONS, now);
    var goal = E.getDailyGoal(state);
    var today = E.getDaily(state, dateKey(now));
    var done = today.count;
    var bar = goal ? clamp(done / goal, 0, 1) * 100 : 0;

    var sideDone = $('#sideGoalDone');
    if (sideDone) sideDone.textContent = String(done);
    var sideTotal = $('#sideGoalTotal');
    if (sideTotal) sideTotal.textContent = String(goal);
    var sideBar = $('#sideGoalBar');
    if (sideBar) sideBar.style.width = bar.toFixed(1) + '%';
    var sideNote = $('#sideGoalNote');
    if (sideNote) {
      sideNote.textContent = done >= goal ? '今日目标已完成，保持节奏。' : '今天还差 ' + Math.max(0, goal - done) + ' 题，做完就讲。';
    }

    var badges = [$('#sideDueBadge'), $('#bottomDueBadge')];
    badges.forEach(function (badge) {
      if (!badge) return;
      badge.hidden = stats.due <= 0;
      badge.textContent = stats.due > 99 ? '99+' : String(stats.due);
    });

    var streak = $('#mobileStreak');
    if (streak) streak.textContent = stats.streak + ' 天';

    var activeNav = route.name === 'quiz' ? 'practice' : route.name;
    $$('.nav-link, .bottom-link').forEach(function (link) {
      var isActive = link.getAttribute('data-nav') === activeNav && ['home', 'practice', 'review', 'bank', 'data'].indexOf(activeNav) >= 0;
      link.classList.toggle('active', isActive);
      if (isActive) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });

    var titles = {
      home: '力比多复习题 · 今天，练一点 AI',
      practice: '练习 · 力比多复习题',
      review: '错题本 · 力比多复习题',
      bank: '题库 · 力比多复习题',
      data: '学习数据 · 力比多复习题',
      quiz: '练习中 · 力比多复习题',
      result: '练习结算 · 力比多复习题'
    };
    document.title = titles[route.name] || titles.home;
    document.body.classList.toggle('immersive', route.name === 'quiz' || route.name === 'result');
  }

  /* ------------------------------------------------------------------------
     今日
     ------------------------------------------------------------------------ */

  function renderHome() {
    var now = new Date();
    var stats = E.getStats(state, QUESTIONS, now);
    var goal = E.getDailyGoal(state);
    var today = E.getDaily(state, now);
    var done = today.count;
    var remain = Math.max(0, goal - done);
    var progress = goal ? clamp(done / goal, 0, 1) : 0;
    var active = state.activeSession;
    var hasActive = !!(active && active.answers && active.answers.length > 0);
    var mods = E.getModuleStats(state, QUESTIONS);
    var recent = sortedSessions().slice(0, 3);
    var hour = now.getHours();
    var greeting = hour < 6 ? '夜深了' : hour < 11 ? '早上好' : hour < 14 ? '中午好' : hour < 18 ? '下午好' : '晚上好';
    var pad = function (n) { return pad2(n); };
    var dateStr = monthDay(now) + ' · ' + (now.getDay() === 0 ? '周日' : '周' + '日一二三四五六'.charAt(now.getDay()));

    var headline;
    if (hasActive) headline = '上次那组，还差 ' + (active.questionIds.length - active.answers.length) + ' 道。';
    else if (done >= goal) headline = '今天的份额，已经拿下。';
    else if (done > 0) headline = '还差 ' + remain + ' 题，把今天的 AI 份额补上。';
    else headline = '今天，先练一点 AI。';

    var primaryAction = hasActive
      ? '<button type="button" class="btn btn-primary btn-lg" data-action="resume-session">' + ICON('play') + ' 继续上次 <span style="opacity:.72;font-weight:500">' + active.answers.length + '/' + active.questionIds.length + '</span></button>'
      : '<button type="button" class="btn btn-primary btn-lg" data-action="quick-daily">' + ICON('play') + ' ' + (done >= goal ? '再练一组' : '开始今日一练') + '</button>';

    var moduleCards = mods.map(function (m, index) {
      return '<button type="button" class="module-card" style="--mcolor:' + esc(m.color) + '" data-action="open-count" data-mode="module" data-module="' + esc(m.id) + '">' +
        '<span class="module-card-top"><span class="module-index">0' + (index + 1) + ' / ' + pad2(mods.length) + '</span><span class="module-arrow">' + ICON('arrow-right') + '</span></span>' +
        '<span class="module-name">' + esc(m.name) + '</span>' +
        '<span class="module-desc">' + esc(m.desc || m.short || '') + '</span>' +
        '<span class="module-meta"><span>已做 <strong>' + m.attempted + '</strong> / ' + m.total + '</span><span>' + pct(m.masteryRate) + '% 掌握</span></span>' +
        progressBar(m.coverage) +
        '</button>';
    }).join('');

    var recentHtml = recent.length ? recent.map(function (s) {
      var sum = E.summarizeSession(s);
      var acc = pct(sum.accuracy);
      return '<button type="button" class="recent-row" data-action="open-result" data-id="' + esc(s.id) + '">' +
        '<span class="recent-icon">' + ICON(MODE_ICON[s.mode] || 'layers') + '</span>' +
        '<span class="recent-info"><span class="recent-title">' + esc(s.title) + '</span><span class="recent-meta">' + relativeTime(s.endedAt || s.startedAt) + ' · ' + E.formatDuration(sum.durationSec) + '</span></span>' +
        '<span class="recent-acc ' + (sum.completed && sum.accuracy < 0.6 ? 'low' : '') + '">' + (sum.completed ? acc + '<small>%</small>' : '—') + '</span>' +
        '</button>';
    }).join('') : '<div class="recent-empty"><p>还没有练习记录。做完第一组，它会出现在这里，也会自动记下每一道错题。</p><button type="button" class="btn btn-soft btn-sm" data-action="quick-daily">' + ICON('play') + ' 开始第一组</button></div>';

    var reviewCopy = stats.due > 0
      ? '它们在等你把记忆补上，趁热复习最省力。'
      : stats.wrongOpen > 0
        ? '今天到期的已经清空，未到期的错题会在之后的早晨回来。'
        : '错题本空着，说明你还没把哪道题“记错”。做错不可惜，错过复习才可惜。';

    return '<section class="page">' +
      '<div class="page-head home-head">' +
        '<div><span class="eyebrow">今日 · ' + dateStr + '</span><h1>' + greeting + '，今天<em>练一点 AI</em></h1>' +
        '<p class="lede">400 道选择题，每天抽一点。答完立刻讲，错题自己回来找你——不用整理，也不用记着该复习什么。</p></div>' +
        '<div class="head-side"><span class="date-chip">' + ICON('calendar') + dateStr + '</span><span class="pill pill-green">' + ICON('flame') + '连续 ' + stats.streak + ' 天</span></div>' +
      '</div>' +

      '<div class="home-grid">' +
        '<div class="hero-card">' +
          '<div class="hero-top"><span class="hero-kicker"><span class="pulse-dot"></span>' + (done >= goal ? '今日目标已完成' : '今日进度') + '</span>' +
          '<button type="button" class="hero-edit" data-action="goal-open">' + ICON('target') + ' 每天 ' + goal + ' 题 · 调整</button></div>' +
          '<div class="hero-main">' +
            '<div class="hero-copy"><h2>' + esc(headline) + '</h2><p>每天约 ' + Math.max(1, Math.round(goal * 0.75)) + ' 分钟，把知识练成能想起来的东西。</p></div>' +
            ringHtml(progress, done + '<small>/' + goal + '</small>', done >= goal ? '目标达成' : '今日进度', '') +
          '</div>' +
          '<div class="hero-actions">' + primaryAction +
            (hasActive
              ? '<button type="button" class="btn btn-light btn-lg" data-action="quick-daily">' + ICON('sparkles') + ' ' + (done >= goal ? '再练一组' : '今日一练') + '</button>'
              : '<a class="btn btn-light btn-lg" href="#/practice">' + ICON('layers') + ' 自选练习</a>') +
          '</div>' +
          '<div class="hero-meta">' +
            '<span class="hero-meta-item">' + ICON('check') + '已练 <strong>' + stats.answered + '</strong> / ' + stats.totalQuestions + '</span>' +
            '<span class="hero-meta-item">' + ICON('trophy') + '已掌握 <strong>' + stats.mastered + '</strong> 题</span>' +
            '<span class="hero-meta-item">' + ICON('clock') + '连续 <strong>' + stats.streak + '</strong> 天</span>' +
          '</div>' +
        '</div>' +

        '<div class="home-side">' +
          '<div class="review-card">' +
            '<div class="review-head"><span class="review-label"><span class="review-dot">' + ICON('refresh') + '</span>今日复习</span><span class="pill pill-coral">错题本</span></div>' +
            '<div class="review-num"><strong>' + stats.due + '</strong><span>道到期</span></div>' +
            '<p class="review-text">' + reviewCopy + '</p>' +
            '<div class="review-foot"><span class="review-empty-log">' + (stats.wrongOpen ? '还有 ' + stats.wrongOpen + ' 道未掌握' : '错题会按节奏回来') + '</span><a class="btn btn-dark btn-sm" href="#/review">查看错题本</a></div>' +
          '</div>' +
          '<div class="quote-card">' +
            '<div class="quote-label">' + ICON('lightbulb') + '记忆小贴士</div>' +
            '<div class="quote-title">错一道，不可惜；隔天再看一遍，才算数。</div>' +
            '<p class="quote-body">答错的题会在第二天早上进入复习；连续答对两次，才会从错题本里毕业。把「不会」留在这里，比留在考场上好。</p>' +
          '</div>' +
        '</div>' +
      '</div>' +

      '<div class="stat-grid">' +
        '<div class="stat-card"><span class="stat-icon">' + ICON('target') + '</span><div class="stat-body"><div class="stat-label">已练题目</div><div class="stat-value">' + stats.answered + '<small>/ ' + stats.totalQuestions + '</small></div><div class="stat-sub">还有 ' + (stats.totalQuestions - stats.answered) + ' 道没见</div></div></div>' +
        '<div class="stat-card"><span class="stat-icon gold">' + ICON('trophy') + '</span><div class="stat-body"><div class="stat-label">已掌握</div><div class="stat-value">' + stats.mastered + '<small>题</small></div><div class="stat-sub">连续答对 2 次的题</div></div></div>' +
        '<div class="stat-card"><span class="stat-icon coral">' + ICON('refresh') + '</span><div class="stat-body"><div class="stat-label">错题待复习</div><div class="stat-value">' + stats.wrongOpen + '<small>题</small></div><div class="stat-sub">' + (stats.wrongTotal ? '累计 ' + stats.wrongTotal + ' 道曾有错' : '还没有错题') + '</div></div></div>' +
        '<div class="stat-card"><span class="stat-icon blue">' + ICON('chart') + '</span><div class="stat-body"><div class="stat-label">作答正确率</div><div class="stat-value">' + pct(stats.accuracy) + '<small>%</small></div><div class="stat-sub">' + stats.correctAttempts + ' / ' + stats.attempts + ' 次作答</div></div></div>' +
      '</div>' +

      '<div class="home-lower">' +
        '<div class="card knowledge-card">' +
          '<div class="data-card-head"><div><h2>按章节练</h2><p>找一块最想补的，集中拿下。</p></div><a class="link-btn" href="#/practice">全部练习 ' + ICON('arrow-right') + '</a></div>' +
          '<div class="module-grid">' + moduleCards + '</div>' +
        '</div>' +
        '<div class="card recent-card">' +
          '<div class="data-card-head"><div><h2>最近练习</h2><p>做完的每一组，都可以回来再看。</p></div><a class="link-btn" href="#/data">全部记录 ' + ICON('arrow-right') + '</a></div>' +
          '<div class="recent-list">' + recentHtml + '</div>' +
        '</div>' +
      '</div>' +
    '</section>';
  }

  /* ------------------------------------------------------------------------
     练习
     ------------------------------------------------------------------------ */

  function renderPractice() {
    var now = new Date();
    var stats = E.getStats(state, QUESTIONS, now);
    var goal = E.getDailyGoal(state);
    var today = E.getDaily(state, now);
    var mods = E.getModuleStats(state, QUESTIONS);
    var active = state.activeSession;
    var hasActive = !!(active && active.answers && active.answers.length > 0);
    var dailyLeft = Math.min(Math.max(0, goal - today.count), QUESTIONS.length - today.ids.length);
    var open = stats.wrongOpen;

    var resume = hasActive ? '<div class="resume-banner">' +
      '<div class="resume-banner-main"><span class="resume-icon">' + ICON('play') + '</span><div><div class="resume-title">上次练到一半：' + esc(active.title) + '</div><div class="resume-meta">已答 ' + active.answers.length + ' / ' + active.questionIds.length + ' · 开始于 ' + relativeTime(active.startedAt) + '</div></div></div>' +
      '<button type="button" class="btn btn-dark btn-sm" data-action="resume-session">' + ICON('arrow-right') + ' 继续</button>' +
      '</div>' : '';

    var chapters = mods.map(function (m, index) {
      return '<button type="button" class="chapter-row" style="--mcolor:' + esc(m.color) + '" data-action="open-count" data-mode="module" data-module="' + esc(m.id) + '">' +
        '<span class="chapter-num">' + pad2(index + 1) + '</span>' +
        '<span class="chapter-info"><span class="chapter-name">' + esc(m.name) + '</span><span class="chapter-desc">' + esc(m.desc || m.short || '') + '</span>' +
        '<span class="chapter-progress">' + progressBar(m.coverage) + '<span>已做 ' + m.attempted + ' / ' + m.total + '</span></span></span>' +
        '<span class="chapter-go">' + ICON('chevron-right') + '</span>' +
        '</button>';
    }).join('');

    return '<section class="page">' +
      '<div class="page-head"><div><span class="eyebrow">练习 · PRACTICE</span><h1>把不会的，练成<em>会的</em></h1>' +
      '<p class="lede">选择今天的状态：按目标稳步推进、随机抽一组，或者把错题本里欠下的记忆还上。</p></div>' +
      '<div class="page-head-side"><span class="pill pill-green">' + ICON('layers') + ' 题库 ' + QUESTIONS.length + ' 题</span><span class="pill pill-muted">' + ICON('check') + ' 已练 ' + stats.answered + ' 题</span></div></div>' +
      resume +
      '<div class="mode-grid">' +
        '<button type="button" class="mode-card featured" data-action="open-count" data-mode="daily">' +
          '<div class="mode-top"><span class="mode-icon">' + ICON('sparkles') + '</span><span class="mode-count">' + (dailyLeft > 0 ? '今天还差 ' + dailyLeft + ' 题' : '目标已达成') + '</span></div>' +
          '<div class="mode-title">今日一练</div><p class="mode-desc">按你的每日目标，从今天还没做过的题里抽题。先完成今天的分量，再谈加练。</p>' +
          '<div class="mode-foot"><span class="mode-cta">开始 ' + ICON('arrow-right') + '</span><span class="mode-arrow">' + ICON('arrow-right') + '</span></div>' +
        '</button>' +
        '<button type="button" class="mode-card" data-action="open-count" data-mode="random">' +
          '<div class="mode-top"><span class="mode-icon">' + ICON('shuffle') + '</span><span class="mode-count">' + QUESTIONS.length + ' 道题池</span></div>' +
          '<div class="mode-title">随机练习</div><p class="mode-desc">从整本题库里随机抽题，适合想换换脑子，或者快速摸一摸底。</p>' +
          '<div class="mode-foot"><span class="mode-cta">抽一组 ' + ICON('arrow-right') + '</span><span class="mode-arrow">' + ICON('arrow-right') + '</span></div>' +
        '</button>' +
        '<button type="button" class="mode-card warm" data-action="open-count" data-mode="wrong">' +
          '<div class="mode-top"><span class="mode-icon">' + ICON('refresh') + '</span><span class="mode-count">' + open + ' 道未掌握</span></div>' +
          '<div class="mode-title">错题重练</div><p class="mode-desc">按到期时间和上次答错时间排序。答对一次还不够，连续答对两次才算记住。</p>' +
          '<div class="mode-foot"><span class="mode-cta">去复习 ' + ICON('arrow-right') + '</span><span class="mode-arrow">' + ICON('arrow-right') + '</span></div>' +
        '</button>' +
      '</div>' +
      '<div class="section-head" style="display:flex;align-items:flex-end;justify-content:space-between;gap:14px;margin:0 2px 12px"><div><h2 style="font-family:var(--font-serif);font-size:22px;font-weight:800">按章节专项练</h2><p style="margin-top:4px;font-size:12px;color:var(--muted)">8 个模块，每一块都能单独练。</p></div><span class="pill pill-muted">' + ICON('target') + ' ' + pct(stats.answered / QUESTIONS.length) + '% 覆盖</span></div>' +
      '<div class="chapter-list">' + chapters + '</div>' +
      '<div class="info-strip" style="margin-top:22px">' + ICON('lightbulb') + '<p><strong>不用自己整理错题。</strong>答错的题会自动进错题本，第二天早上回来；连续答对两次，就会毕业。每次作答和解析都会保存在本机，随时可以回看。</p></div>' +
    '</section>';
  }

  /* ------------------------------------------------------------------------
     错题本 / 复习
     ------------------------------------------------------------------------ */

  function reviewLists(now) {
    var lists = {
      due: E.getDueIds(state, QUESTIONS, now).slice().sort(function (a, b) {
        var pa = E.getProgress(state, a), pb = E.getProgress(state, b);
        return new Date(pa && pa.dueAt || 0).getTime() - new Date(pb && pb.dueAt || 0).getTime();
      }),
      wrong: E.getWrongOpenIds(state, QUESTIONS).slice().sort(function (a, b) {
        var pa = E.getProgress(state, a), pb = E.getProgress(state, b);
        return String(pb && pb.lastWrongAt || '').localeCompare(String(pa && pa.lastWrongAt || ''));
      }),
      mastered: E.getMasteredWrongIds(state, QUESTIONS).slice().sort(function (a, b) {
        var pa = E.getProgress(state, a), pb = E.getProgress(state, b);
        return String(pb && pb.lastSeen || '').localeCompare(String(pa && pa.lastSeen || ''));
      })
    };
    if (ui.reviewModule !== 'all') {
      ['due', 'wrong', 'mastered'].forEach(function (key) {
        lists[key] = lists[key].filter(function (id) { return QMAP[id] && QMAP[id].module === ui.reviewModule; });
      });
    }
    return lists;
  }

  function reviewRow(q, now) {
    var p = E.getProgress(state, q.id) || E.blankProgress();
    var st = E.getStatus(state, q);
    var m = moduleOf(q);
    var due = p.dueAt ? new Date(p.dueAt).getTime() <= now.getTime() : false;
    var dueHtml = due ? '<span class="due">' + ICON('clock') + '已到期</span>' : '';
    var foot = '答错 ' + p.wrongCount + ' 次 · 连续答对 ' + p.correctStreak + ' 次' + (p.lastWrongAt ? ' · 上次答错 ' + relativeTime(p.lastWrongAt) : '');
    return '<div class="q-row">' +
      '<button type="button" class="q-row-main" data-action="open-detail" data-id="' + esc(q.id) + '">' +
        '<span class="q-row-meta"><span class="module-pill" style="--mcolor:' + esc(m.color) + '">' + esc(m.name) + '</span><span class="q-row-id">第 ' + q.number + ' 题</span>' + statusChip(st.status) + dueHtml + '</span>' +
        '<span class="q-row-stem">' + esc(q.stem) + '</span>' +
        '<span class="q-row-foot">' + ICON('refresh') + ' ' + esc(foot) + '</span>' +
      '</button>' +
      '<div class="q-row-side">' + starButton(q.id, p.favorite) +
        '<button type="button" class="q-row-go" data-action="practice-one" data-id="' + esc(q.id) + '" aria-label="练这道题">' + ICON('play') + '</button>' +
      '</div>' +
    '</div>';
  }

  function renderReview() {
    var now = new Date();
    var stats = E.getStats(state, QUESTIONS, now);
    var lists = reviewLists(now);
    var counts = {
      due: E.getDueIds(state, QUESTIONS, now).length,
      wrong: E.getWrongOpenIds(state, QUESTIONS).length,
      mastered: E.getMasteredWrongIds(state, QUESTIONS).length
    };
    var current = lists[ui.reviewTab] || [];
    var tabs = [
      ['due', '待复习', lists.due.length],
      ['wrong', '未掌握', lists.wrong.length],
      ['mastered', '已掌握', lists.mastered.length]
    ];

    var tabHtml = tabs.map(function (t) {
      return '<button type="button" class="segment ' + (ui.reviewTab === t[0] ? 'active' : '') + '" data-action="review-tab" data-tab="' + t[0] + '">' + t[1] + '<span class="seg-count">' + t[2] + '</span></button>';
    }).join('');

    var moduleOptions = '<option value="all"' + (ui.reviewModule === 'all' ? ' selected' : '') + '>全部章节</option>' +
      MODULES.map(function (m) {
        return '<option value="' + esc(m.id) + '"' + (ui.reviewModule === m.id ? ' selected' : '') + '>' + esc(m.name) + '</option>';
      }).join('');

    var rows = current.length ? current.map(function (id) { var q = QMAP[id]; return q ? reviewRow(q, now) : ''; }).join('') : '';
    var empty;
    if (ui.reviewTab === 'due') {
      empty = emptyHtml('check', '今天到期的错题，已经清空', counts.due ? '这个章节没有到期错题，换个章节看看。' : '到期的错题会出现在这里。先把今天的一练做完，或者去题库里挑几道新题。', '<a class="btn btn-primary btn-sm" href="#/practice">' + ICON('layers') + ' 去练习</a>');
    } else if (ui.reviewTab === 'wrong') {
      empty = emptyHtml('bookmark', '错题本还没有未掌握的题', counts.wrong ? '这个章节没有未掌握的错题，换个章节看看。' : '做错的题会自动加进来。答错不可惜，错过复习才可惜。', '<button type="button" class="btn btn-primary btn-sm" data-action="quick-daily">' + ICON('play') + ' 做一组题</button>');
    } else {
      empty = emptyHtml('trophy', '还没有从错题本毕业的题', '答错过的题，连续答对两次，就会出现在这里。', '<button type="button" class="btn btn-primary btn-sm" data-action="quick-daily">' + ICON('play') + ' 继续积累</button>');
    }

    var bannerTitle = counts.due > 0
      ? '今天有 ' + counts.due + ' 道错题，等你再看一遍。'
      : counts.wrong > 0
        ? '今天到期的错题，已经清空。'
        : '错题本还是空的。';
    var bannerText = counts.due > 0
      ? '它们不会一直等你。先复习到期的，把「差点忘了」变成「还记得」。'
      : counts.wrong > 0
        ? '还有 ' + counts.wrong + ' 道未掌握的错题会在之后的早晨回来；也可以现在就把它们重练一遍。'
        : '做错一道题，它会在第二天早上进入复习；连续答对两次，才会从错题本里毕业。';

    return '<section class="page">' +
      '<div class="page-head"><div><span class="eyebrow">复习 · REVIEW</span><h1>错题本，不是惩罚，是<em>记忆的入口</em></h1>' +
      '<p class="lede">只练你做错的、快忘的、还没掌握的。每次复习都有明确的下一步，不用自己判断该看什么。</p></div></div>' +
      '<div class="review-banner">' +
        '<div class="review-banner-copy"><span class="eyebrow">今日记忆账单</span><h2>' + esc(bannerTitle) + '</h2><p>' + esc(bannerText) + '</p>' +
          '<div class="review-banner-actions">' +
            '<button type="button" class="btn btn-primary" data-action="start-review" data-scope="due"' + (counts.due === 0 ? ' disabled' : '') + '>' + ICON('refresh') + ' 开始今日复习' + (counts.due ? '（' + counts.due + '）' : '') + '</button>' +
            '<button type="button" class="btn btn-ghost" data-action="start-review" data-scope="all"' + (counts.wrong === 0 ? ' disabled' : '') + '>重练全部未掌握' + (counts.wrong ? '（' + counts.wrong + '）' : '') + '</button>' +
          '</div>' +
        '</div>' +
        '<div class="review-orbit"><div class="review-orbit-inner"><strong>' + counts.due + '</strong><span>今日待复习</span></div></div>' +
      '</div>' +

      '<div class="review-stats">' +
        '<div class="review-stat"><span class="review-stat-icon coral">' + ICON('clock') + '</span><div><div class="review-stat-value">' + counts.due + '</div><div class="review-stat-label">今日到期</div></div></div>' +
        '<div class="review-stat"><span class="review-stat-icon">' + ICON('target') + '</span><div><div class="review-stat-value">' + counts.wrong + '</div><div class="review-stat-label">未掌握错题</div></div></div>' +
        '<div class="review-stat"><span class="review-stat-icon green">' + ICON('trophy') + '</span><div><div class="review-stat-value">' + counts.mastered + '</div><div class="review-stat-label">已从错题本毕业</div></div></div>' +
      '</div>' +

      '<div class="toolbar">' +
        '<div class="toolbar-group"><div class="segmented" role="tablist" aria-label="错题筛选">' + tabHtml + '</div></div>' +
        '<div class="select-wrap"><select class="select-input" data-change="review-module" aria-label="按章节筛选错题">' + moduleOptions + '</select></div>' +
      '</div>' +

      '<div class="q-list" id="reviewList">' + (current.length ? rows : empty) + '</div>' +

      '<div class="rhythm-note">' +
        '<strong>复习节奏</strong>' +
        '<span class="rhythm-step">' + ICON('x') + ' 答错，进入错题本</span>' +
        '<span class="rhythm-step">' + ICON('refresh') + ' 次日到期，回来复习</span>' +
        '<span class="rhythm-step">' + ICON('check') + ' 连续答对 2 次，毕业</span>' +
      '</div>' +
    '</section>';
  }

  /* ------------------------------------------------------------------------
     题库
     ------------------------------------------------------------------------ */

  function bankBaseList() {
    var raw = ui.bankSearch.trim().toLowerCase().replace(/\s+/g, '');
    var list = QUESTIONS.slice();
    if (ui.bankModule !== 'all') list = list.filter(function (q) { return q.module === ui.bankModule; });
    if (raw) {
      list = list.filter(function (q) {
        var hay = (q.stem + ' ' + q.options.join(' ') + ' ' + q.explanation + ' ' + (q.tip || '') + ' ' + q.number).toLowerCase().replace(/\s+/g, '');
        return hay.indexOf(raw) >= 0;
      });
    }
    list = list.filter(function (q) {
      var p = E.getProgress(state, q.id);
      if (ui.bankTab === 'all') return true;
      if (ui.bankTab === 'unseen') return !p || p.attempts === 0;
      if (ui.bankTab === 'done') return !!(p && p.attempts > 0);
      if (ui.bankTab === 'wrong') return !!(p && p.wrongCount > 0);
      if (ui.bankTab === 'favorite') return !!(p && p.favorite);
      if (ui.bankTab === 'mastered') return !!(p && p.attempts > 0 && p.correctStreak >= 2);
      return true;
    });
    return list;
  }

  function bankRow(q, now) {
    var p = E.getProgress(state, q.id) || E.blankProgress();
    var st = E.getStatus(state, q);
    var m = moduleOf(q);
    var extra = '';
    if (p.attempts > 0) extra = ' · 答对 ' + p.correctAttempts + ' / ' + p.attempts + ' 次';
    if (st.status === 'wrong' && p.dueAt) extra += ' · ' + (new Date(p.dueAt).getTime() <= now.getTime() ? '已到期' : relativeTime(p.dueAt) + ' 复习');
    return '<div class="q-row">' +
      '<button type="button" class="q-row-main" data-action="open-detail" data-id="' + esc(q.id) + '">' +
        '<span class="q-row-meta"><span class="module-pill" style="--mcolor:' + esc(m.color) + '">' + esc(m.name) + '</span><span class="q-row-id">第 ' + q.number + ' 题</span>' + statusChip(st.status) + '</span>' +
        '<span class="q-row-stem">' + esc(q.stem) + '</span>' +
        '<span class="q-row-foot">' + esc(extra || '还没有作答记录' + (p.favorite ? ' · 已收藏' : '')) + '</span>' +
      '</button>' +
      '<div class="q-row-side">' + starButton(q.id, p.favorite) +
        '<button type="button" class="q-row-go" data-action="practice-one" data-id="' + esc(q.id) + '" aria-label="练这道题">' + ICON('play') + '</button>' +
      '</div>' +
    '</div>';
  }

  function bankResultsHtml() {
    var now = new Date();
    var list = bankBaseList();
    var shown = list.slice(0, ui.bankLimit);
    var rows = shown.map(function (q) { return bankRow(q, now); }).join('');
    var body;
    if (!list.length) {
      body = '<div class="empty"><div class="empty-icon">' + ICON('search') + '</div><h3>没有找到匹配的题</h3><p>换一个关键词，或者放宽章节和状态筛选。也可以只搜题干里的一个词。</p><button type="button" class="btn btn-primary btn-sm" data-action="bank-clear">' + ICON('rotate') + ' 清除搜索和筛选</button></div>';
    } else {
      body = '<div class="q-list">' + rows + '</div>' +
        (list.length > shown.length ? '<div class="load-more"><button type="button" class="btn btn-ghost" data-action="bank-more">' + ICON('chevron-down') + ' 再看 ' + Math.min(40, list.length - shown.length) + ' 道（还有 ' + (list.length - shown.length) + ' 道）</button></div>' : '');
    }
    return '<div class="bank-list-head"><p>共 <strong style="color:var(--ink-soft)">' + list.length + '</strong> 道' + (list.length > shown.length ? ' · 已显示 ' + shown.length + ' 道' : '') + '</p><p>按题号排序</p></div>' + body;
  }

  function renderBank() {
    var stats = E.getStats(state, QUESTIONS, new Date());
    var tabs = [
      ['all', '全部', QUESTIONS.length],
      ['unseen', '未做', stats.totalQuestions - stats.answered],
      ['done', '已做', stats.answered],
      ['wrong', '错题', stats.wrongTotal],
      ['mastered', '已掌握', stats.mastered],
      ['favorite', '收藏', stats.favorites]
    ];
    var tabHtml = tabs.map(function (t) {
      return '<button type="button" class="segment ' + (ui.bankTab === t[0] ? 'active' : '') + '" data-action="bank-tab" data-tab="' + t[0] + '">' + t[1] + '<span class="seg-count">' + t[2] + '</span></button>';
    }).join('');
    var moduleOptions = '<option value="all"' + (ui.bankModule === 'all' ? ' selected' : '') + '>全部章节</option>' +
      MODULES.map(function (m) {
        return '<option value="' + esc(m.id) + '"' + (ui.bankModule === m.id ? ' selected' : '') + '>' + esc(m.name) + '</option>';
      }).join('');

    return '<section class="page">' +
      '<div class="page-head"><div><span class="eyebrow">题库 · BANK</span><h1>' + QUESTIONS.length + ' 道题，都在<em>这里</em></h1>' +
      '<p class="lede">可以搜索题干、选项和解析；每道题都留着你的作答记录。做过的、没做的、错过的，一眼就能分清。</p></div>' +
      '<div class="page-head-side"><span class="pill pill-green">' + ICON('book') + ' 官方题库</span></div></div>' +
      '<div class="bank-summary">' +
        '<span class="pill pill-muted">' + ICON('book') + ' 全部 ' + QUESTIONS.length + '</span>' +
        '<span class="pill">' + ICON('layers') + ' 未做 ' + (stats.totalQuestions - stats.answered) + '</span>' +
        '<span class="pill pill-green">' + ICON('check') + ' 已做 ' + stats.answered + '</span>' +
        '<span class="pill pill-coral">' + ICON('refresh') + ' 错题 ' + stats.wrongTotal + '</span>' +
        '<span class="pill pill-gold">' + ICON('trophy') + ' 已掌握 ' + stats.mastered + '</span>' +
        '<span class="pill pill-gold">' + ICON('star') + ' 收藏 ' + stats.favorites + '</span>' +
      '</div>' +
      '<div class="bank-tools">' +
        '<div class="bank-tools-row">' +
          '<label class="search-box">' + ICON('search') + '<input class="search-input" type="search" inputmode="search" autocomplete="off" placeholder="搜题干、选项、解析，或题号…" aria-label="搜索题库" data-input="bank-search" value="' + esc(ui.bankSearch) + '"><button type="button" class="search-clear" data-action="bank-clear" aria-label="清空搜索"' + (ui.bankSearch ? '' : ' hidden') + '>' + ICON('x') + '</button></label>' +
          '<div class="select-wrap"><select class="select-input" data-change="bank-module" aria-label="按章节筛选">' + moduleOptions + '</select></div>' +
        '</div>' +
        '<div class="bank-tools-foot"><div class="segmented bank-tabs" role="tablist" aria-label="按作答状态筛选">' + tabHtml + '</div><span class="bank-count">' + (ui.bankSearch ? '正在搜索' : '全部题都在本机') + '</span></div>' +
      '</div>' +
      '<div id="bankResults">' + bankResultsHtml() + '</div>' +
    '</section>';
  }

  function updateBankResults() {
    var box = $('#bankResults');
    if (!box) return;
    box.innerHTML = bankResultsHtml();
    hydrateIcons(box);
    var clear = $('.search-clear');
    if (clear) clear.hidden = !ui.bankSearch;
    var count = $('.bank-count');
    if (count) count.textContent = ui.bankSearch ? '正在搜索「' + ui.bankSearch.trim().slice(0, 12) + '」' : '全部题都在本机';
  }

  /* ------------------------------------------------------------------------
     数据
     ------------------------------------------------------------------------ */

  function heatmapHtml(now) {
    var goal = E.getDailyGoal(state);
    var mondayOffset = (now.getDay() + 6) % 7;
    var monday = E.startOfDay(now);
    monday = E.addDays(monday, -mondayOffset);
    var start = E.addDays(monday, -15 * 7);
    var todayKey = dateKey(now);
    var cells = '';
    for (var i = 0; i < 112; i++) {
      var d = E.addDays(start, i);
      var key = dateKey(d);
      var rec = state.daily[key];
      var count = rec ? rec.count : 0;
      var level = count >= Math.max(20, goal * 2) ? 'l4' : count >= Math.max(10, goal) ? 'l3' : count >= 5 ? 'l2' : count > 0 ? 'l1' : '';
      var future = d.getTime() > now.getTime();
      var classes = 'heatmap-cell ' + (future ? 'future' : level) + (key === todayKey ? ' today' : '');
      var label = (d.getMonth() + 1) + ' 月 ' + d.getDate() + ' 日，' + (future ? '还未到' : count ? '已练 ' + count + ' 题' : '没有练习');
      cells += '<span class="' + classes + '" title="' + esc(label) + '" aria-label="' + esc(label) + '"></span>';
    }
    return '<div class="heatmap-card card">' +
      '<div class="heatmap-head"><div><h2>坚持的痕迹</h2><p>最近 16 周 · 每个格子是一天，颜色越深练得越多</p></div><span class="pill pill-green">' + ICON('flame') + '连续 ' + E.getStreak(state, now) + ' 天</span></div>' +
      '<div class="heatmap-scroll"><div class="heatmap-inner"><div class="heatmap-weekdays" aria-hidden="true"><span>一</span><span>二</span><span>三</span><span>四</span><span>五</span><span>六</span><span>日</span></div><div class="heatmap" role="img" aria-label="最近 16 周学习热力图">' + cells + '</div></div></div>' +
      '<div class="heatmap-foot"><span class="heatmap-legend">少 <span class="heatmap-cell"></span><span class="heatmap-cell l1"></span><span class="heatmap-cell l2"></span><span class="heatmap-cell l3"></span><span class="heatmap-cell l4"></span> 多</span><span class="heatmap-tip">今天已练 ' + E.getDaily(state, todayKey).count + ' 题</span></div>' +
    '</div>';
  }

  function renderData() {
    var now = new Date();
    var stats = E.getStats(state, QUESTIONS, now);
    var goal = E.getDailyGoal(state);
    var today = E.getDaily(state, now);
    var mods = E.getModuleStats(state, QUESTIONS);
    var history = sortedSessions();
    var shown = history.slice(0, ui.historyLimit);

    var goalChips = E.getDailyGoalOptions().map(function (n) {
      return '<button type="button" class="goal-chip ' + (n === goal ? 'active' : '') + '" data-action="set-goal" data-goal="' + n + '">' + n + ' 题</button>';
    }).join('');

    var bars = mods.map(function (m) {
      return '<div class="bar-item">' +
        '<div class="bar-item-head"><span class="bar-item-name"><span class="bar-dot" style="background:' + esc(m.color) + '"></span>' + esc(m.name) + '</span><span class="bar-item-stats">' + m.mastered + ' / ' + m.total + ' 已掌握</span></div>' +
        progressBar(m.masteryRate) +
        '<div class="bar-item-sub"><span>已做 ' + m.attempted + ' / ' + m.total + '</span><span>正确率 ' + pct(m.accuracy) + '%</span></div>' +
      '</div>';
    }).join('');

    var historyHtml;
    if (!history.length) {
      historyHtml = emptyHtml('chart', '还没有练习记录', '完成一组练习后，这里会留下时间、题量、正确率和完整的作答回顾。', '<button type="button" class="btn btn-primary btn-sm" data-action="quick-daily">' + ICON('play') + ' 开始第一组</button>');
    } else {
      historyHtml = '<div class="history-list">' + shown.map(function (s) {
        var sum = E.summarizeSession(s);
        var d = new Date(s.endedAt || s.startedAt);
        var partial = !sum.completed;
        var acc = pct(sum.accuracy);
        var cls = sum.accuracy < 0.5 ? 'low' : sum.accuracy < 0.7 ? 'mid' : '';
        return '<button type="button" class="history-row ' + (partial ? 'partial' : '') + '" data-action="open-result" data-id="' + esc(s.id) + '">' +
          '<span class="history-date"><strong>' + d.getDate() + '</strong><span>' + (d.getMonth() + 1) + ' 月</span></span>' +
          '<span class="history-info"><span class="history-title">' + esc(s.title) + (partial ? '<span class="pill pill-muted">未完成</span>' : '') + '</span><span class="history-meta">' + E.formatDuration(sum.durationSec) + ' · 答对 ' + sum.correct + ' / ' + sum.answered + ' 题</span></span>' +
          '<span class="history-score"><strong class="' + cls + '">' + (partial ? '—' : acc + '%') + '</strong><span>' + (partial ? '未完成' : '正确率') + '</span></span>' +
        '</button>';
      }).join('') + '</div>' +
      (history.length > shown.length ? '<div class="history-more"><button type="button" class="btn btn-ghost btn-sm" data-action="history-more">' + ICON('chevron-down') + ' 展开更多记录（还有 ' + (history.length - shown.length) + ' 条）</button></div>' : '');
    }

    return '<section class="page">' +
      '<div class="page-head"><div><span class="eyebrow">数据 · DATA</span><h1>你的学习，<em>有迹可循</em></h1>' +
      '<p class="lede">每天练了多少、哪一章最薄弱、错题什么时候该回来，都放在这一页。进度只保存在这台设备上。</p></div>' +
      '<div class="page-head-side"><span class="pill pill-green">' + ICON('flame') + ' 当前连续 ' + stats.streak + ' 天</span><span class="pill pill-muted">' + ICON('trophy') + ' 最长 ' + stats.bestStreak + ' 天</span></div></div>' +

      '<div class="data-top-grid">' +
        heatmapHtml(now) +
        '<div class="side-data-card card">' +
          '<h3>每天练多少？</h3><p>目标只影响今日一练的默认题量，不会限制你多练。</p>' +
          '<div class="goal-big"><strong>' + goal + '</strong><span>题 / 天</span></div>' +
          '<div class="goal-options-row">' + goalChips + '</div>' +
          '<div class="data-note-list" style="margin-top:16px">' +
            '<div class="data-note">' + ICON('target') + '<span>今天已经练了 <strong>' + today.count + ' 题</strong>，' + (today.count >= goal ? '目标已完成。' : '还差 ' + (goal - today.count) + ' 题。') + '</span></div>' +
            '<div class="data-note">' + ICON('flame') + '<span>连续 <strong>' + stats.streak + ' 天</strong>有练习；最长连续 ' + stats.bestStreak + ' 天。</span></div>' +
            '<div class="data-note">' + ICON('clock') + '<span>今日一练优先抽今天没做过的题，做过的不再重复占额度。</span></div>' +
          '</div>' +
        '</div>' +
      '</div>' +

      '<div class="data-card card">' +
        '<div class="data-card-head"><div><h2>章节掌握</h2><p>已掌握 = 连续答对 2 次；正确率按每次作答计算</p></div><span class="pill pill-muted">' + ICON('book') + ' 8 个章节</span></div>' +
        '<div class="bar-grid">' + bars + '</div>' +
      '</div>' +

      '<div class="data-card card">' +
        '<div class="data-card-head"><div><h2>练习记录</h2><p>每次练习都能点开回顾，包括没做完的那组</p></div><span class="pill pill-muted">' + ICON('clock') + ' ' + history.length + ' 次</span></div>' +
        historyHtml +
      '</div>' +

      '<div class="settings-grid">' +
        '<div class="setting-card"><span class="setting-icon">' + ICON('target') + '</span><h3>学习目标</h3><p>现在是每天 ' + goal + ' 题。按自己的节奏来，10 题只要几分钟。</p><div class="setting-actions"><button type="button" class="btn btn-primary btn-sm" data-action="goal-open">' + ICON('target') + ' 调整目标</button><a class="btn btn-ghost btn-sm" href="#/practice">' + ICON('layers') + ' 去练习</a></div></div>' +
        '<div class="setting-card"><span class="setting-icon">' + ICON('shield') + '</span><h3>数据与备份</h3><p>所有作答、错题本和记录都在本机浏览器里。导出 JSON 可以换设备或留一份底。</p><div class="setting-actions"><button type="button" class="btn btn-soft btn-sm" data-action="export-data">' + ICON('download') + ' 导出进度</button><button type="button" class="btn btn-ghost btn-sm" data-action="import-data">' + ICON('upload') + ' 导入进度</button></div></div>' +
        '<div class="setting-card danger"><span class="setting-icon">' + ICON('trash') + '</span><h3>错题本与重置</h3><p>把错题本导出成一份可离线看的小册子；或者清空全部进度，从头开始。</p><div class="setting-actions"><button type="button" class="btn btn-ghost btn-sm" data-action="export-wrong">' + ICON('book') + ' 导出错题本</button><button type="button" class="btn btn-danger btn-sm" data-action="reset-progress">' + ICON('rotate') + ' 重置进度</button></div></div>' +
      '</div>' +

      '<div class="about-strip">' +
        '<span class="about-brand"><span class="brand-mark" aria-hidden="true">' + BRAND_MARK + '</span><strong>力比多复习题</strong><span>1.0 · ' + QUESTIONS.length + ' 题 · 离线可用 · 进度只在本机</span></span>' +
        '<span class="about-links"><button type="button" data-action="instructions">使用说明</button><button type="button" data-action="install-app">安装到桌面</button></span>' +
      '</div>' +
    '</section>';
  }

  /* ------------------------------------------------------------------------
     刷题与结算（下一部分）
     ------------------------------------------------------------------------ */

  var overlayRoot = $('#overlay-root');
  var fileInput = $('#importFile');
  var installPrompt = null;

  function render() {
    var route = parseRoute();
    var view = $('#view');
    if (!view) return;
    var html;

    if (route.name === 'quiz') {
      var active = state.activeSession;
      if (!active) {
        toast('没有进行中的练习');
        go('/home', true);
        return;
      }
      if (active.answers.length >= active.questionIds.length) {
        var done = finalizeSession(active, true);
        go('/result/' + encodeURIComponent(done.id), true);
        return;
      }
      html = renderQuiz();
    } else if (route.name === 'result') {
      var session = findSession(route.id);
      if (!session) {
        toast('没有找到这次练习的记录');
        go('/home', true);
        return;
      }
      html = renderResult(session);
    } else if (route.name === 'practice') {
      html = renderPractice();
    } else if (route.name === 'review') {
      html = renderReview();
    } else if (route.name === 'bank') {
      html = renderBank();
    } else if (route.name === 'data') {
      html = renderData();
    } else {
      html = renderHome();
    }

    updateShell(route);
    view.innerHTML = html;
    hydrateIcons(view);
  }

  /* ------------------------------------------------------------------------
     刷题
     ------------------------------------------------------------------------ */

  function renderQuiz() {
    var s = state.activeSession;
    if (!s) return '';
    var total = s.questionIds.length;
    var index = clamp(s.index || 0, 0, total - 1);
    var q = QMAP[s.questionIds[index]];
    if (!q) return '';
    var ans = answerOf(s, q.id);
    var answered = !!ans;
    var p = E.getProgress(state, q.id) || E.blankProgress();
    var m = moduleOf(q);
    var chosen = answered ? ans.choice : ui.quizSelected;
    var progress = total ? ((index + (answered ? 1 : 0)) / total) * 100 : 0;

    var optionsHtml = q.options.map(function (text, i) {
      var cls = 'option';
      if (!answered) {
        if (chosen === i) cls += ' selected';
      } else {
        if (i === q.answerIndex) cls += (ans.choice === i ? ' is-correct' : ' is-correct');
        if (ans.choice === i && i !== q.answerIndex) cls += ' is-wrong';
        if (i !== q.answerIndex && ans.choice !== i) cls += ' is-muted';
        cls += ' is-locked';
      }
      var mark = '';
      if (answered && i === q.answerIndex) mark = ICON('check');
      else if (answered && ans.choice === i) mark = ICON('x');
      return '<button type="button" class="' + cls + '" data-action="select-option" data-index="' + i + '"' + (answered ? ' aria-disabled="true"' : '') + '>' +
        '<span class="option-key">' + letterAt(i) + '</span>' +
        '<span class="option-text">' + esc(text) + '</span>' +
        '<span class="option-mark">' + mark + '</span>' +
        '</button>';
    }).join('');

    var feedbackHtml = '';
    if (answered) {
      var badge;
      if (!ans.correct) badge = '<span class="pill pill-coral feedback-badge">' + ICON('refresh') + ' 已收入错题本</span>';
      else if (p.wrongCount > 0 && p.correctStreak >= 2) badge = '<span class="pill pill-green feedback-badge">' + ICON('trophy') + ' 已从错题本毕业</span>';
      else if (p.wrongCount > 0) badge = '<span class="pill pill-gold feedback-badge">再对 1 次毕业</span>';
      else badge = '<span class="pill pill-green feedback-badge">' + (p.attempts === 1 ? '首次作答' : '已记录') + '</span>';

      var title;
      if (ans.correct) {
        if (p.wrongCount > 0 && p.correctStreak >= 2) title = '这次答对了，而且真正掌握了。';
        else if (p.wrongCount > 0) title = '这次答对了，再从错题本里拿一分。';
        else title = '答对了，记住这个感觉。';
      } else {
        title = '答错了，先把它记下来。';
      }

      var sub;
      if (ans.correct) {
        if (p.wrongCount > 0 && p.correctStreak < 2) sub = '正确答案是 ' + letterAt(q.answerIndex) + '。再连续答对一次，这道题就从错题本毕业。';
        else if (p.wrongCount > 0) sub = '正确答案是 ' + letterAt(q.answerIndex) + '。这道题已经掌握，之后会偶尔回来巩固。';
        else sub = '正确答案是 ' + letterAt(q.answerIndex) + '。已记录到今日进度。';
      } else {
        sub = '正确答案是 ' + letterAt(q.answerIndex) + '，你选的是 ' + letterAt(ans.choice) + '。明早它会回来找你。';
      }

      var note;
      if (!ans.correct) note = '明早进入复习，<strong>连续答对 2 次</strong>才毕业';
      else if (p.wrongCount > 0 && p.correctStreak < 2) note = '再答对 <strong>1 次</strong>，就从错题本毕业';
      else if (p.wrongCount > 0) note = '已毕业，之后会偶尔回来巩固';
      else note = '已记录到今日进度和练习历史';

      feedbackHtml = '<div class="feedback ' + (ans.correct ? 'correct' : 'wrong') + '">' +
        '<div class="feedback-head"><span class="feedback-icon">' + ICON(ans.correct ? 'check' : 'x') + '</span>' +
        '<div class="feedback-head-text"><div class="feedback-title">' + title + '</div><div class="feedback-sub">' + sub + '</div></div>' + badge + '</div>' +
        '<div class="feedback-body"><div class="explain-label">' + ICON('book') + ' 题目讲解</div><div class="explain-text">' + esc(q.explanation) + '</div>' +
        (q.tip ? '<div class="tip-box">' + ICON('lightbulb') + '<span><strong>记忆钩子</strong>' + esc(q.tip) + '</span></div>' : '') +
        '</div>' +
        '<div class="feedback-actions"><span class="feedback-note">' + note + '</span><button type="button" class="btn btn-primary feedback-next" data-action="next-question">' + (index + 1 >= total ? '查看本次结算' : '下一题') + ' ' + ICON('arrow-right') + '</button></div>' +
      '</div>';
    }

    var actionsHtml = answered ? '' : '<div class="quiz-actions">' +
      '<span class="quiz-hint"><kbd>1</kbd>–<kbd>4</kbd> 选择 · <kbd>Enter</kbd> 确认答案</span>' +
      '<div class="quiz-actions-right"><button type="button" class="btn btn-primary quiz-confirm" data-action="confirm-answer"' + (chosen == null ? ' disabled' : '') + '>' + ICON('check') + ' 确认答案</button></div>' +
    '</div>';

    return '<div class="quiz-page">' +
      '<header class="quiz-top"><div class="quiz-top-inner">' +
        '<button type="button" class="quiz-brand" data-action="quiz-exit" aria-label="退出当前练习">' +
          '<span class="brand-mark" aria-hidden="true">' + BRAND_MARK + '</span>' +
          '<span class="brand-text"><span class="brand-name">力比多复习题</span><span class="brand-sub">AI 通识 · 每日一练</span></span>' +
        '</button>' +
        '<div class="quiz-center"><strong>' + esc(s.title) + '</strong><span>第 ' + (index + 1) + ' / ' + total + ' 题 · 已答 ' + s.answers.length + '</span></div>' +
        '<button type="button" class="quiz-exit" data-action="quiz-exit">' + ICON('x') + ' 退出</button>' +
      '</div><div class="quiz-progress-line"><span style="width:' + progress.toFixed(1) + '%"></span></div></header>' +
      '<main class="quiz-body">' +
        '<div class="quiz-meta"><div class="quiz-meta-left"><span class="module-pill" style="--mcolor:' + esc(m.color) + '">' + esc(m.name) + '</span><span class="quiz-index">第 <strong>' + (index + 1) + '</strong> / ' + total + ' 题</span></div>' +
          '<button type="button" class="quiz-fav ' + (p.favorite ? 'active' : '') + '" data-action="toggle-favorite" data-id="' + esc(q.id) + '" aria-label="' + (p.favorite ? '取消收藏' : '收藏这道题') + '" aria-pressed="' + (p.favorite ? 'true' : 'false') + '">' + ICON(p.favorite ? 'star-filled' : 'star') + '</button>' +
        '</div>' +
        '<div class="question-card">' +
          '<div class="q-type">单项选择题 · SINGLE CHOICE</div>' +
          '<div class="q-stem">' + esc(q.stem) + '</div>' +
          '<div class="options" role="group" aria-label="选项">' + optionsHtml + '</div>' +
        '</div>' +
        actionsHtml + feedbackHtml +
        '<div class="quiz-footnote"><span>1–4 选择</span><span>Enter 确认 / 下一题</span><span>S 收藏</span><span>Esc 退出</span></div>' +
      '</main>' +
    '</div>';
  }

  function confirmAnswer() {
    var s = state.activeSession;
    if (!s) return;
    var index = clamp(s.index || 0, 0, s.questionIds.length - 1);
    var q = QMAP[s.questionIds[index]];
    if (!q) return;
    if (answerOf(s, q.id)) return;
    if (ui.quizSelected == null || ui.quizSelected < 0 || ui.quizSelected >= q.options.length) {
      toast('先选一个选项', true);
      return;
    }
    var now = new Date();
    var result = E.applyAnswer(state, q, ui.quizSelected, now);
    s.answers.push({ qid: q.id, choice: ui.quizSelected, correct: result.correct, at: now.toISOString() });
    save();
    render();
    var feedback = $('.feedback');
    if (feedback) feedback.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    var next = $('.feedback-next');
    if (next) next.focus({ preventScroll: true });
  }

  function nextQuestion() {
    var s = state.activeSession;
    if (!s) return;
    var index = clamp(s.index || 0, 0, s.questionIds.length - 1);
    var q = QMAP[s.questionIds[index]];
    if (!q) return;
    if (!answerOf(s, q.id)) {
      toast('先确认答案，再看下一题', true);
      return;
    }
    if (index + 1 >= s.questionIds.length) {
      var done = finalizeSession(s, true);
      go('/result/' + encodeURIComponent(done.id));
      return;
    }
    s.index = index + 1;
    ui.quizSelected = null;
    save();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    render();
    var view = $('#view');
    if (view) view.focus({ preventScroll: true });
  }

  function startPlan(plan, options) {
    if (state.activeSession) {
      if (state.activeSession.answers.length > 0) finalizeSession(state.activeSession, false);
      else state.activeSession = null;
    }
    var session = E.createSession(plan, new Date());
    if (!session) {
      toast('没有可用的题目', true);
      return;
    }
    session.meta = Object.assign({}, session.meta, { replay: cleanReplayOptions(plan.mode, options, plan) });
    state.activeSession = session;
    state.sessions = state.sessions.filter(function (item) { return item.id !== session.id; });
    ui.quizSelected = null;
    save();
    hideSheet();
    go('/quiz');
  }

  function cleanReplayOptions(mode, options, plan) {
    options = options || {};
    var out = { count: options.count != null ? options.count : plan.questionIds.length };
    if (mode === 'module') out.module = options.module || (plan.meta && plan.meta.module);
    if (mode === 'review') out.scope = options.scope === 'all' ? 'all' : 'due';
    if (mode === 'filtered') {
      out.ids = (plan.meta && plan.meta.ids) || options.ids || [];
      out.title = options.title || plan.title;
      out.count = out.ids.length;
    }
    return out;
  }

  function finalizeSession(session, completed) {
    if (!session) return null;
    session.endedAt = new Date().toISOString();
    session.completed = !!completed && session.answers.length === session.questionIds.length;
    var replaced = false;
    for (var i = 0; i < state.sessions.length; i++) {
      if (state.sessions[i].id === session.id) {
        state.sessions[i] = session;
        replaced = true;
        break;
      }
    }
    if (!replaced) state.sessions.push(session);
    if (state.activeSession && state.activeSession.id === session.id) state.activeSession = null;
    save();
    return session;
  }

  function beginPlan(mode, options, settings) {
    options = options || {};
    var plan;
    try {
      plan = E.buildPlan(mode, options, state, QUESTIONS, new Date());
    } catch (err) {
      toast('组题失败，请刷新后再试', true);
      return false;
    }
    if (!plan || !plan.count) {
      toast('暂时没有可用的题目', true);
      return false;
    }
    if (state.activeSession && state.activeSession.answers.length > 0 && !(settings && settings.force)) {
      ui.pendingPlan = { mode: mode, options: options };
      var active = state.activeSession;
      showSheet({
        type: 'confirm',
        data: {
          icon: 'refresh',
          title: '还有一组没做完',
          body: '你还有一组未完成的练习（已答 <strong>' + active.answers.length + ' / ' + active.questionIds.length + '</strong>）。开始新练习会先把上次的记录收进历史，再开始新的练习。',
          confirmLabel: '保存上次，开始新的',
          cancelLabel: '先不开始',
          confirmAction: 'pending-start'
        }
      });
      return false;
    }
    startPlan(plan, options);
    return true;
  }

  function replayPlan(session) {
    if (!session) return;
    var replay = session.meta && session.meta.replay;
    if (replay && replay.mode) {
      beginPlan(replay.mode, replay.options || {}, {});
      return;
    }
    var options = { count: session.questionIds.length };
    if (session.mode === 'module') options.module = session.meta && session.meta.module;
    if (session.mode === 'review') options.scope = session.title === '错题重练' ? 'all' : 'due';
    if (session.mode === 'filtered') {
      options.ids = (session.meta && session.meta.ids) || session.questionIds.slice();
      options.title = session.title;
    }
    beginPlan(session.mode, options, {});
  }

  /* ------------------------------------------------------------------------
     结算
     ------------------------------------------------------------------------ */

  function renderResult(session) {
    var sum = E.summarizeSession(session);
    var pctValue = pct(sum.accuracy);
    var complete = !!sum.completed;
    var left = sum.total - sum.answered;
    var title;
    var sub;
    if (!complete) {
      title = '这次先练到这儿。';
      sub = '已答 ' + sum.answered + ' / ' + sum.total + ' 题，答对 ' + sum.correct + ' 题。' + (left > 0 ? '还有 ' + left + ' 题没做，本次按已答部分计算。' : '');
    } else if (pctValue >= 80) {
      title = '练得漂亮，记忆更牢了。';
      sub = '答对的题会继续留在记忆里；答错的题已经进入错题本，明早会回来。';
    } else if (pctValue >= 60) {
      title = '稳扎稳打，错题会帮你记住。';
      sub = '错题不是白错的。它们会在明天早上回来，连续答对两次，就会从错题本毕业。';
    } else {
      title = '错得多，记得更牢；明天再见面。';
      sub = '别急着否定自己。先看清错在哪里，明天复习时再看一遍，比现在硬背更有用。';
    }

    var rows = session.questionIds.map(function (qid) {
      var q = QMAP[qid];
      if (!q) return '';
      var a = answerOf(session, qid);
      var status = a ? (a.correct ? 'ok' : 'bad') : 'skip';
      var icon = a ? (a.correct ? 'check' : 'x') : 'clock';
      var meta = a
        ? '你选 ' + letterAt(a.choice) + ' · 正确答案 ' + letterAt(q.answerIndex) + ' · ' + (a.correct ? '答对' : '答错')
        : '未作答 · 正确答案 ' + letterAt(q.answerIndex);
      return '<button type="button" class="result-row" data-action="open-detail" data-id="' + esc(qid) + '" data-choice="' + (a ? String(a.choice) : 'none') + '">' +
        '<span class="result-status ' + status + '">' + ICON(icon) + '</span>' +
        '<span class="result-row-main"><span class="result-row-title">' + esc(q.stem) + '</span><span class="result-row-meta">' + meta + '</span></span>' +
        '<span class="result-row-arrow">' + ICON('chevron-right') + '</span>' +
      '</button>';
    }).join('');

    var note = complete
      ? '<strong>错题会自己回来。</strong> 答错的题明早进入复习，连续答对两次才算掌握；每次练习都会保存在「学习数据」里，随时可以回看。'
      : '<strong>进度已经记下。</strong> 已答的题照常计入今日进度；未答的题不会计入本次正确率。你可以随时从首页继续下一次练习。';

    return '<div class="result-page">' +
      '<header class="result-top">' + brandLink('') +
        '<div class="result-top-right"><a class="icon-btn" href="#/practice" aria-label="去练习">' + ICON('layers') + '</a><a class="btn btn-ghost btn-sm" href="#/home">返回今日</a></div>' +
      '</header>' +
      '<main class="result-body">' +
        '<section class="result-hero">' +
          ringHtml(sum.answered ? sum.accuracy : 0, pctValue + '<small>%</small>', complete ? '正确率' : '已答正确率', 'result-ring') +
          '<div class="result-copy"><span class="eyebrow" style="color:rgba(248,243,233,.62)">练习结算 · ' + relativeTime(session.endedAt || session.startedAt) + '</span><h1>' + title + '</h1><p>' + sub + '</p>' +
            '<div class="result-metrics"><span class="result-metric"><strong>' + sum.answered + '/' + sum.total + '</strong>已答</span><span class="result-metric"><strong>' + sum.correct + '</strong>答对</span><span class="result-metric"><strong>' + E.formatDuration(sum.durationSec) + '</strong>用时</span></div>' +
            '<div class="result-actions"><button type="button" class="btn btn-primary" data-action="replay-session" data-id="' + esc(session.id) + '">' + ICON('refresh') + ' 再练一组</button><a class="btn btn-light" href="#/review">' + ICON('book') + ' 回到错题本</a><a class="btn btn-light" href="#/home">返回今日</a></div>' +
          '</div>' +
        '</section>' +
        '<section class="result-section"><div class="result-list-card">' +
          '<div class="result-list-head"><h2>作答回顾</h2><span>' + sum.answered + ' 题已答 · 点击看解析</span></div>' +
          rows +
        '</div>' +
        '<div class="result-summary-note">' + ICON('lightbulb') + '<span>' + note + '</span></div>' +
        '</section>' +
      '</main>' +
    '</div>';
  }

  /* ------------------------------------------------------------------------
     弹层内容
     ------------------------------------------------------------------------ */

  function countSheetHtml(data) {
    var mode = data.mode;
    var options = data.options || {};
    var now = new Date();
    var pool = E.getPoolCount(mode, options, state, QUESTIONS, now);
    var selected = data.selected;
    var actual = Math.min(selected, pool);
    var minutes = Math.max(1, Math.round(actual * 0.75));
    var note = '先做没见过的题，再做错题和已掌握的题。';
    if (mode === 'daily') note = '每日一练优先抽今天还没做过的题；做过的题不会重复出现，目标之外也可以加练。';
    else if (mode === 'random') note = '从整本题库里随机抽取，可能抽到做过的题；每次作答都会照常记录。';
    else if (mode === 'wrong') note = '按到期时间和上次答错时间排序；错题答对一次还不够，连续答对两次才会毕业。';
    else if (mode === 'review') note = options.scope === 'all' ? '包含所有还没掌握的错题，按上次答错时间从近到远排序。' : '只包含今天到期的错题；连续答对两次后从错题本毕业。';
    else if (mode === 'favorite') note = '只抽你收藏过的题，适合集中回看。';

    var counts = [10, 20, 30, 50].map(function (n) {
      return '<button type="button" class="count-option ' + (n === selected ? 'active' : '') + '" data-action="pick-count" data-count="' + n + '">' + n + '<span>道题</span></button>';
    }).join('');

    return '<div class="sheet" role="dialog" aria-modal="true" aria-labelledby="sheetTitle" tabindex="-1">' +
      '<div class="sheet-head"><div><h2 id="sheetTitle">选一个题量</h2><p class="sheet-sub">' + esc(planTitle(mode, options)) + ' · 当前可用 ' + pool + ' 道</p></div><button type="button" class="sheet-close" data-action="close-sheet" aria-label="关闭">' + ICON('x') + '</button></div>' +
      '<div class="count-grid">' + counts + '</div>' +
      '<div class="sheet-estimate">' + ICON('clock') + (actual > 0 ? '本组将抽取 <strong>' + actual + '</strong> 道，预计约 ' + minutes + ' 分钟' : '当前没有可用的题目，先完成今天的一练或去题库挑几道新题。') + '</div>' +
      '<div class="sheet-note"><strong>这一组怎么抽：</strong>' + esc(note) + '</div>' +
      '<div class="sheet-actions"><button type="button" class="btn btn-primary" data-action="start-count-plan"' + (actual === 0 ? ' disabled' : '') + '>' + ICON('play') + ' 开始练习</button><button type="button" class="btn btn-ghost" data-action="close-sheet">再想想</button></div>' +
    '</div>';
  }

  function goalSheetHtml() {
    var goal = E.getDailyGoal(state);
    var today = E.getDaily(state, new Date());
    var descs = { 10: '轻量启动，几分钟就好', 20: '稳步推进，推荐', 30: '每天多一点', 50: '高强度冲刺' };
    var options = E.getDailyGoalOptions().map(function (n) {
      return '<button type="button" class="goal-option ' + (n === goal ? 'active' : '') + '" data-action="set-goal" data-goal="' + n + '">' +
        '<span class="goal-radio" aria-hidden="true"></span>' +
        '<span class="goal-option-info"><span class="goal-option-title">' + (n === 20 ? '标准节奏' : n === 10 ? '轻松一点' : n === 30 ? '认真一点' : '冲刺模式') + '</span><span class="goal-option-desc">' + descs[n] + '</span></span>' +
        '<span class="goal-option-num">' + n + '<small>题</small></span>' +
      '</button>';
    }).join('');
    return '<div class="sheet sheet-small" role="dialog" aria-modal="true" aria-labelledby="sheetTitle" tabindex="-1">' +
      '<div class="sheet-head"><div><h2 id="sheetTitle">每天练多少？</h2><p class="sheet-sub">今天是 ' + monthDay(new Date()) + '，你已练 ' + today.count + ' 题。目标只影响今日一练的默认题量。</p></div><button type="button" class="sheet-close" data-action="close-sheet" aria-label="关闭">' + ICON('x') + '</button></div>' +
      '<div class="goal-grid">' + options + '</div>' +
      '<div class="sheet-note">选一个适合当下的节奏。目标不会限制你多练，也不会改变已记录的进度；之后随时可以在「学习数据」里再改。</div>' +
    '</div>';
  }

  function detailSheetHtml(data) {
    var q = QMAP[data.id];
    if (!q) return '';
    var p = E.getProgress(state, q.id) || E.blankProgress();
    var st = E.getStatus(state, q);
    var m = moduleOf(q);
    var hasChoice = Object.prototype.hasOwnProperty.call(data, 'choice');
    var shownChoice = hasChoice ? data.choice : p.lastChoice;
    var options = q.options.map(function (text, i) {
      var cls = 'detail-option';
      var tag = '';
      if (i === q.answerIndex) {
        cls += shownChoice === i ? ' correct user-pick' : ' correct';
        tag = '正确答案' + (shownChoice === i ? ' · 你选了' : '');
      } else if (shownChoice === i) {
        cls += ' user-wrong';
        tag = '你的选择';
      }
      return '<div class="' + cls + '"><span class="option-key">' + letterAt(i) + '</span><span>' + esc(text) + '</span>' + (tag ? '<span class="detail-tag">' + tag + '</span>' : '') + '</div>';
    }).join('');
    return '<div class="sheet sheet-wide" role="dialog" aria-modal="true" aria-labelledby="sheetTitle" tabindex="-1">' +
      '<div class="sheet-head"><div><h2 id="sheetTitle">题目详情</h2><p class="sheet-sub">第 ' + q.number + ' 题 · ' + esc(m.name) + '</p></div><button type="button" class="sheet-close" data-action="close-sheet" aria-label="关闭">' + ICON('x') + '</button></div>' +
      '<div class="detail-head-meta"><span class="module-pill" style="--mcolor:' + esc(m.color) + '">' + esc(m.name) + '</span>' + statusChip(st.status) + '<span class="q-row-id">' + (p.favorite ? '已收藏' : '未收藏') + '</span></div>' +
      '<div class="detail-stem">' + esc(q.stem) + '</div>' +
      '<div class="detail-options">' + options + '</div>' +
      '<div class="detail-explain"><span class="explain-label">' + ICON('book') + ' 题目讲解</span><div class="explain-text">' + esc(q.explanation) + '</div>' + (q.tip ? '<div class="tip-box">' + ICON('lightbulb') + '<span><strong>记忆钩子</strong>' + esc(q.tip) + '</span></div>' : '') + '</div>' +
      '<div class="detail-stats"><div class="detail-stat"><strong>' + p.attempts + '</strong><span>作答次数</span></div><div class="detail-stat"><strong>' + p.correctAttempts + '</strong><span>答对次数</span></div><div class="detail-stat"><strong>' + p.wrongCount + '</strong><span>答错次数</span></div></div>' +
      '<div class="detail-actions"><button type="button" class="btn btn-primary" data-action="practice-one" data-id="' + esc(q.id) + '">' + ICON('play') + ' 练这道</button>' +
        '<button type="button" class="btn btn-ghost" data-action="toggle-favorite" data-id="' + esc(q.id) + '">' + ICON(p.favorite ? 'star-filled' : 'star') + ' ' + (p.favorite ? '已收藏' : '收藏') + '</button></div>' +
    '</div>';
  }

  function confirmSheetHtml(data) {
    return '<div class="sheet sheet-small" role="dialog" aria-modal="true" aria-labelledby="sheetTitle" tabindex="-1">' +
      '<div class="confirm-icon">' + ICON(data.icon || 'info') + '</div>' +
      '<div class="sheet-head"><div><h2 id="sheetTitle">' + esc(data.title) + '</h2></div></div>' +
      '<p class="confirm-text">' + data.body + '</p>' +
      '<div class="sheet-actions"><button type="button" class="btn btn-ghost" data-action="close-sheet">' + esc(data.cancelLabel || '再想想') + '</button><button type="button" class="btn ' + (data.danger ? 'btn-danger' : 'btn-primary') + '" data-action="sheet-confirm">' + esc(data.confirmLabel || '确定') + '</button></div>' +
    '</div>';
  }

  function exitSheetHtml() {
    var s = state.activeSession;
    if (!s) return '';
    var answered = s.answers.length;
    var title;
    var sub;
    var options;
    if (answered === 0) {
      title = '要离开这组练习吗？';
      sub = '还没有作答，离开后不会留下记录。';
      options = '<div class="exit-list">' +
        '<button type="button" class="exit-option primary" data-action="leave-session"><span class="exit-icon">' + ICON('arrow-left') + '</span><span class="exit-info"><span class="exit-title">退出练习</span><span class="exit-desc">不保存这组空练习，回到首页</span></span><span class="exit-arrow">' + ICON('chevron-right') + '</span></button>' +
        '<button type="button" class="exit-option" data-action="close-sheet"><span class="exit-icon">' + ICON('play') + '</span><span class="exit-info"><span class="exit-title">继续答题</span><span class="exit-desc">留在当前题目</span></span><span class="exit-arrow">' + ICON('chevron-right') + '</span></button>' +
      '</div>';
    } else {
      title = '先停在这里，还是结束这一组？';
      sub = '已答 ' + answered + ' / ' + s.questionIds.length + ' 题。保留进度，随时可以从首页或练习页继续。';
      options = '<div class="exit-list">' +
        '<button type="button" class="exit-option primary" data-action="leave-session"><span class="exit-icon">' + ICON('bookmark') + '</span><span class="exit-info"><span class="exit-title">保留进度，稍后继续</span><span class="exit-desc">这组题会留在首页，已答的内容不会丢</span></span><span class="exit-arrow">' + ICON('chevron-right') + '</span></button>' +
        '<button type="button" class="exit-option danger" data-action="finish-session"><span class="exit-icon">' + ICON('check') + '</span><span class="exit-info"><span class="exit-title">结束本次练习</span><span class="exit-desc">已答部分会记入练习记录，并查看结算</span></span><span class="exit-arrow">' + ICON('chevron-right') + '</span></button>' +
        '<button type="button" class="exit-option" data-action="close-sheet"><span class="exit-icon">' + ICON('play') + '</span><span class="exit-info"><span class="exit-title">继续答题</span><span class="exit-desc">回到当前题目</span></span><span class="exit-arrow">' + ICON('chevron-right') + '</span></button>' +
      '</div>';
    }
    return '<div class="sheet" role="dialog" aria-modal="true" aria-labelledby="sheetTitle" tabindex="-1">' +
      '<div class="sheet-head"><div><h2 id="sheetTitle">' + esc(title) + '</h2><p class="sheet-sub">' + esc(sub) + '</p></div><button type="button" class="sheet-close" data-action="close-sheet" aria-label="关闭">' + ICON('x') + '</button></div>' +
      options +
    '</div>';
  }

  function instructionsSheetHtml() {
    var steps = [
      ['今日一练', '在首页点「开始今日一练」，按你的每日目标抽题。首页也会显示已经练了多少、还差多少。'],
      ['作答与讲解', '选中选项后确认，立刻看到对错、正确答案、完整讲解和一条记忆钩子。每道题都来自你的题库。'],
      ['错题本', '答错的题会自动进入错题本，第二天早上到期；连续答对两次，才会从错题本毕业。「待复习 / 未掌握 / 已掌握」可以分开看。'],
      ['回看与数据', '题库、练习记录和题目详情都会保留你的作答次数、正误和收藏。数据页有 16 周热力图和章节掌握度。'],
      ['键盘操作', '刷题时可以用 1–4 或 A–D 选择，Enter 确认 / 下一题，S 收藏，Esc 退出。'],
      ['安装（安卓 / 电脑）', '用 Chrome 或 Edge 打开本页，在「学习数据 → 安装到桌面」按提示安装；不安装也可以直接用。'],
      ['安装（iPhone / iPad）', '用 Safari 打开本页 → 点底部「分享」→「添加到主屏幕」→「添加」。之后从主屏幕图标进入，断网也能继续做题。']
    ];
    var list = steps.map(function (s, i) {
      return '<li><span class="instruction-num">' + (i + 1) + '</span><span><strong>' + s[0] + '</strong> · ' + s[1] + '</span></li>';
    }).join('');
    return '<div class="sheet sheet-wide" role="dialog" aria-modal="true" aria-labelledby="sheetTitle" tabindex="-1">' +
      '<div class="sheet-head"><div><h2 id="sheetTitle">使用说明</h2><p class="sheet-sub">每天做一点，答错的题会自己回来找你。</p></div><button type="button" class="sheet-close" data-action="close-sheet" aria-label="关闭">' + ICON('x') + '</button></div>' +
      '<ol class="instruction-list">' + list + '</ol>' +
      '<div class="sheet-divider"></div>' +
      '<div class="sheet-note"><strong>数据说明：</strong>所有作答、错题本、收藏和练习记录都保存在当前浏览器的本地存储里，不会上传服务器。换设备或清理浏览器数据前，请到「学习数据 → 导出进度」留一份 JSON 备份。</div>' +
      '<div class="sheet-actions"><button type="button" class="btn btn-primary" data-action="close-sheet">知道了</button></div>' +
    '</div>';
  }

  function sheetHtml(sheet) {
    if (!sheet) return '';
    if (sheet.type === 'count') return countSheetHtml(sheet.data);
    if (sheet.type === 'goal') return goalSheetHtml();
    if (sheet.type === 'detail') return detailSheetHtml(sheet.data);
    if (sheet.type === 'confirm') return confirmSheetHtml(sheet.data);
    if (sheet.type === 'exit') return exitSheetHtml();
    if (sheet.type === 'instructions') return instructionsSheetHtml();
    return '';
  }

  function showSheet(sheet) {
    if (!overlayRoot) return;
    ui.sheet = sheet;
    overlayRoot.innerHTML = '<div class="overlay-backdrop" data-action="backdrop">' + sheetHtml(sheet) + '</div>';
    document.body.classList.add('sheet-open');
    hydrateIcons(overlayRoot);
    var el = $('.sheet', overlayRoot);
    if (el) el.focus({ preventScroll: true });
  }

  function refreshSheet() {
    if (!overlayRoot || !ui.sheet) return;
    overlayRoot.innerHTML = '<div class="overlay-backdrop" data-action="backdrop">' + sheetHtml(ui.sheet) + '</div>';
    hydrateIcons(overlayRoot);
    var el = $('.sheet', overlayRoot);
    if (el) el.focus({ preventScroll: true });
  }

  function hideSheet() {
    if (overlayRoot) overlayRoot.innerHTML = '';
    ui.sheet = null;
    document.body.classList.remove('sheet-open');
  }

  function closeSheet() {
    var wasConfirm = !!(ui.sheet && ui.sheet.type === 'confirm');
    hideSheet();
    if (wasConfirm) {
      ui.pendingPlan = null;
      ui.pendingImport = null;
    }
    render();
  }

  function trapFocus(ev) {
    var nodes = $$('button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])', overlayRoot)
      .filter(function (el) { return el.offsetParent !== null; });
    if (!nodes.length) {
      ev.preventDefault();
      return;
    }
    var first = nodes[0];
    var last = nodes[nodes.length - 1];
    var active = document.activeElement;
    if (!overlayRoot.contains(active)) {
      ev.preventDefault();
      first.focus();
    } else if (ev.shiftKey && active === first) {
      ev.preventDefault();
      last.focus();
    } else if (!ev.shiftKey && active === last) {
      ev.preventDefault();
      first.focus();
    }
  }

  /* ------------------------------------------------------------------------
     动作
     ------------------------------------------------------------------------ */

  function openCountSheet(mode, options) {
    var pool = E.getPoolCount(mode, options || {}, state, QUESTIONS, new Date());
    var selected = mode === 'daily' ? E.getDailyGoal(state) : pool >= 20 ? 20 : 10;
    showSheet({ type: 'count', data: { mode: mode, options: options || {}, selected: selected } });
  }

  function startSingle(id) {
    var q = QMAP[id];
    if (!q) {
      toast('没有找到这道题', true);
      return;
    }
    hideSheet();
    beginPlan('filtered', { ids: [id], title: '第 ' + q.number + ' 题 · 单题练习', count: 1 }, {});
  }

  function toggleFavorite(id) {
    if (!QMAP[id]) return;
    var active = E.toggleFavorite(state, id);
    save();
    toast(active ? '已收藏，方便回头重练' : '已取消收藏');
    if (ui.sheet && ui.sheet.type === 'detail') refreshSheet();
    else render();
  }

  function leaveSession() {
    var s = state.activeSession;
    if (s && s.answers.length === 0) {
      state.activeSession = null;
      save();
    }
    hideSheet();
    go('/home');
    toast('已退出练习，随时可以再开始');
  }

  function finishSession() {
    var s = state.activeSession;
    if (!s) {
      closeSheet();
      return;
    }
    if (s.answers.length === 0) {
      state.activeSession = null;
      save();
      hideSheet();
      go('/home');
      return;
    }
    var done = finalizeSession(s, false);
    hideSheet();
    go('/result/' + encodeURIComponent(done.id));
  }

  function handleConfirm(kind) {
    if (kind === 'pending-start') {
      var pending = ui.pendingPlan;
      if (!pending) {
        closeSheet();
        return;
      }
      var plan;
      try {
        plan = E.buildPlan(pending.mode, pending.options || {}, state, QUESTIONS, new Date());
      } catch (err) {
        plan = null;
      }
      if (!plan || !plan.count) {
        hideSheet();
        ui.pendingPlan = null;
        toast('没有可用的题目', true);
        return;
      }
      var options = pending.options || {};
      ui.pendingPlan = null;
      startPlan(plan, options);
      return;
    }
    if (kind === 'reset-progress') {
      state = E.createState(new Date());
      save();
      resetUi();
      hideSheet();
      go('/home');
      toast('学习进度已重置，从今天重新开始');
      return;
    }
    if (kind === 'import') {
      var incoming = ui.pendingImport;
      if (!incoming) {
        closeSheet();
        return;
      }
      try {
        state = E.normalizeState(incoming, new Date());
      } catch (err) {
        toast('导入失败：进度文件格式不正确', true);
        return;
      }
      save();
      resetUi();
      hideSheet();
      go('/home');
      toast('进度已导入，欢迎回来');
      return;
    }
    closeSheet();
  }

  function handleAction(action, data, target, ev) {
    if (action === 'top-backdrop' || action === 'backdrop') return;
    if (action === 'sheet-close' || action === 'close-sheet') {
      closeSheet();
      return;
    }
    if (action === 'sheet-confirm') {
      handleConfirm(ui.sheet && ui.sheet.data ? ui.sheet.data.confirmAction : '');
      return;
    }
    if (action === 'goal-open') {
      showSheet({ type: 'goal' });
      return;
    }
    if (action === 'set-goal') {
      var n = parseInt(data.goal, 10);
      if (E.getDailyGoalOptions().indexOf(n) < 0) return;
      E.setDailyGoal(state, n);
      save();
      closeSheet();
      toast('每日目标已调整为 ' + n + ' 题');
      return;
    }
    if (action === 'quick-daily') {
      beginPlan('daily', {}, {});
      return;
    }
    if (action === 'resume-session') {
      if (state.activeSession) {
        hideSheet();
        go('/quiz');
      }
      return;
    }
    if (action === 'open-count') {
      var mode = data.mode || 'daily';
      var options = {};
      if (mode === 'module') options.module = data.module;
      openCountSheet(mode, options);
      return;
    }
    if (action === 'pick-count') {
      if (ui.sheet && ui.sheet.type === 'count') {
        var count = parseInt(data.count, 10);
        if ([10, 20, 30, 50].indexOf(count) >= 0) {
          ui.sheet.data.selected = count;
          refreshSheet();
        }
      }
      return;
    }
    if (action === 'start-count-plan') {
      if (!ui.sheet || ui.sheet.type !== 'count') return;
      var sheetData = ui.sheet.data;
      var planOptions = Object.assign({}, sheetData.options, { count: sheetData.selected });
      beginPlan(sheetData.mode, planOptions, {});
      return;
    }
    if (action === 'open-result') {
      var resultId = data.id;
      if (findSession(resultId)) go('/result/' + encodeURIComponent(resultId));
      else toast('没有找到这次练习的记录');
      return;
    }
    if (action === 'open-detail') {
      var qid = data.id;
      if (!QMAP[qid]) return;
      var detail = { id: qid };
      if (Object.prototype.hasOwnProperty.call(data, 'choice')) {
        detail.choice = data.choice === 'none' ? null : parseInt(data.choice, 10);
      }
      showSheet({ type: 'detail', data: detail });
      return;
    }
    if (action === 'toggle-favorite') {
      toggleFavorite(data.id);
      return;
    }
    if (action === 'practice-one') {
      startSingle(data.id);
      return;
    }
    if (action === 'bank-tab') {
      if (['all', 'unseen', 'done', 'wrong', 'mastered', 'favorite'].indexOf(data.tab) < 0) return;
      ui.bankTab = data.tab;
      ui.bankLimit = 40;
      render();
      return;
    }
    if (action === 'bank-clear') {
      var onlySearch = target && target.classList && target.classList.contains('search-clear');
      ui.bankSearch = '';
      ui.bankLimit = 40;
      if (!onlySearch) {
        ui.bankTab = 'all';
        ui.bankModule = 'all';
      }
      render();
      var input = $('[data-input="bank-search"]');
      if (input) input.focus();
      return;
    }
    if (action === 'bank-more') {
      ui.bankLimit += 40;
      updateBankResults();
      return;
    }
    if (action === 'review-tab') {
      if (['due', 'wrong', 'mastered'].indexOf(data.tab) < 0) return;
      ui.reviewTab = data.tab;
      render();
      return;
    }
    if (action === 'start-review') {
      var scope = data.scope === 'all' ? 'all' : 'due';
      beginPlan('review', { scope: scope }, {});
      return;
    }
    if (action === 'history-more') {
      ui.historyLimit += 5;
      render();
      return;
    }
    if (action === 'replay-session') {
      replayPlan(findSession(data.id));
      return;
    }
    if (action === 'quiz-exit') {
      if (state.activeSession) showSheet({ type: 'exit' });
      else go('/home');
      return;
    }
    if (action === 'select-option') {
      var route = parseRoute();
      if (route.name !== 'quiz' || !state.activeSession) return;
      var index = parseInt(data.index, 10);
      var s = state.activeSession;
      var q = QMAP[s.questionIds[clamp(s.index || 0, 0, s.questionIds.length - 1)]];
      if (!q || index < 0 || index >= q.options.length) return;
      if (answerOf(s, q.id)) return;
      ui.quizSelected = index;
      render();
      var confirm = $('.quiz-confirm');
      if (confirm && !confirm.disabled) confirm.focus({ preventScroll: true });
      return;
    }
    if (action === 'confirm-answer') {
      confirmAnswer();
      return;
    }
    if (action === 'next-question') {
      nextQuestion();
      return;
    }
    if (action === 'leave-session') {
      leaveSession();
      return;
    }
    if (action === 'finish-session') {
      finishSession();
      return;
    }
    if (action === 'export-data') {
      exportProgress();
      return;
    }
    if (action === 'export-wrong') {
      exportWrongBook();
      return;
    }
    if (action === 'import-data') {
      if (fileInput) fileInput.click();
      return;
    }
    if (action === 'reset-progress') {
      showSheet({
        type: 'confirm',
        data: {
          icon: 'trash',
          title: '清空全部学习进度？',
          body: '这会删除当前的<strong>作答记录、错题本、收藏、每日目标和全部练习历史</strong>，且无法撤销。题库本身不会被删除。',
          confirmLabel: '确认清空',
          cancelLabel: '先不清空',
          confirmAction: 'reset-progress',
          danger: true
        }
      });
      return;
    }
    if (action === 'instructions') {
      showSheet({ type: 'instructions' });
      return;
    }
    if (action === 'install-app') {
      if (installPrompt) {
        installPrompt.prompt();
        installPrompt.userChoice.then(function (choice) {
          if (choice && choice.outcome === 'accepted') toast('已安装到桌面');
          installPrompt = null;
        }).catch(function () { installPrompt = null; });
      } else {
        showSheet({ type: 'instructions' });
      }
      return;
    }
  }

  /* ------------------------------------------------------------------------
     导入导出
     ------------------------------------------------------------------------ */

  function downloadBlob(blob, filename) {
    var url = URL.createObjectURL(blob);
    var link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    window.setTimeout(function () {
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    }, 1200);
  }

  function exportProgress() {
    var payload = {
      app: 'zhiyue',
      version: 1,
      exportedAt: new Date().toISOString(),
      state: state
    };
    var blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
    downloadBlob(blob, '力比多复习题-学习进度-' + E.dateKey(new Date()) + '.json');
    toast('学习进度已导出，保存好这份 JSON');
  }

  function exportWrongBook() {
    var now = new Date();
    var wrong = QUESTIONS.filter(function (q) {
      var p = E.getProgress(state, q.id);
      return p && p.wrongCount > 0;
    }).sort(function (a, b) { return a.number - b.number; });
    if (!wrong.length) {
      toast('错题本还是空的，先去做几道题吧');
      return;
    }
    var lines = [];
    lines.push('# 力比多复习题 · 错题本');
    lines.push('');
    lines.push('导出时间：' + now.toLocaleString('zh-CN'));
    lines.push('');
    lines.push('共 ' + wrong.length + ' 道题，包含未掌握和已从错题本毕业的题。每题附正确答案、你的最近选择和解析。');
    lines.push('');
    wrong.forEach(function (q) {
      var p = E.getProgress(state, q.id);
      var st = E.getStatus(state, q).status;
      var m = moduleOf(q);
      lines.push('---');
      lines.push('');
      lines.push('## 第 ' + q.number + ' 题 · ' + m.name + ' · ' + (STATUS_TEXT[st] || '') );
      lines.push('');
      lines.push('**作答记录：** 答错 ' + p.wrongCount + ' 次，连续答对 ' + p.correctStreak + ' 次，累计作答 ' + p.attempts + ' 次。');
      lines.push('');
      lines.push(q.stem);
      lines.push('');
      q.options.forEach(function (text, i) {
        lines.push('- ' + letterAt(i) + '. ' + text);
      });
      lines.push('');
      lines.push('**正确答案：** ' + letterAt(q.answerIndex) + (p.lastChoice != null ? '　**你的最近选择：** ' + letterAt(p.lastChoice) : ''));
      lines.push('');
      lines.push('**题目讲解：** ' + q.explanation);
      lines.push('');
      if (q.tip) lines.push('> 记忆钩子：' + q.tip);
      lines.push('');
    });
    var blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
    downloadBlob(blob, '力比多复习题-错题本-' + E.dateKey(now) + '.md');
    toast('错题本已导出为 Markdown 小册子');
  }

  function handleImportFile(file) {
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      var raw;
      try {
        raw = JSON.parse(String(reader.result || '').replace(/^\uFEFF/, ''));
      } catch (err) {
        toast('文件不是有效的 JSON', true);
        return;
      }
      var incoming = raw && raw.state ? raw.state : raw;
      if (!incoming || typeof incoming !== 'object' || !incoming.progress || typeof incoming.progress !== 'object') {
        toast('这不是力比多复习题的学习进度文件', true);
        return;
      }
      var count = Object.keys(incoming.progress).length;
      ui.pendingImport = incoming;
      showSheet({
        type: 'confirm',
        data: {
          icon: 'upload',
          title: '导入这份学习进度？',
          body: '文件中包含 <strong>' + count + ' 道题</strong> 的作答记录、错题和收藏。导入会<strong>覆盖当前设备上的全部进度</strong>，且无法撤销。',
          confirmLabel: '导入并覆盖',
          cancelLabel: '先不导入',
          confirmAction: 'import',
          danger: true
        }
      });
    };
    reader.onerror = function () { toast('读取文件失败，请重试', true); };
    reader.readAsText(file, 'utf-8');
  }

  /* ------------------------------------------------------------------------
     事件与启动
     ------------------------------------------------------------------------ */

  document.addEventListener('click', function (ev) {
    var el = ev.target && ev.target.closest ? ev.target.closest('[data-action]') : null;
    if (!el) return;
    var action = el.getAttribute('data-action');
    if (action === 'backdrop') {
      if (ev.target === el) closeSheet();
      return;
    }
    if (el.tagName === 'A') ev.preventDefault();
    handleAction(action, el.dataset || {}, el, ev);
  });

  document.addEventListener('change', function (ev) {
    var target = ev.target;
    if (!target || !target.getAttribute) return;
    var hook = target.getAttribute('data-change');
    if (hook === 'bank-module') {
      ui.bankModule = target.value;
      ui.bankLimit = 40;
      render();
    } else if (hook === 'review-module') {
      ui.reviewModule = target.value;
      render();
    }
  });

  document.addEventListener('input', function (ev) {
    var target = ev.target;
    if (!target || !target.getAttribute || target.getAttribute('data-input') !== 'bank-search') return;
    ui.bankSearch = target.value;
    ui.bankLimit = 40;
    updateBankResults();
  });

  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape') {
      if (ui.sheet) {
        ev.preventDefault();
        closeSheet();
        return;
      }
      if (parseRoute().name === 'quiz' && state.activeSession) {
        ev.preventDefault();
        showSheet({ type: 'exit' });
        return;
      }
    }
    if (ui.sheet) {
      if (ev.key === 'Tab') trapFocus(ev);
      return;
    }
    var route = parseRoute();
    if (route.name !== 'quiz' || !state.activeSession) return;
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    var tag = (ev.target && ev.target.tagName || '').toUpperCase();
    if (['INPUT', 'TEXTAREA', 'SELECT'].indexOf(tag) >= 0) return;
    var s = state.activeSession;
    var total = s.questionIds.length;
    var index = clamp(s.index || 0, 0, total - 1);
    var q = QMAP[s.questionIds[index]];
    if (!q) return;
    var ans = answerOf(s, q.id);
    var key = String(ev.key || '').toLowerCase();

    if (!ans) {
      var map = { '1': 0, '2': 1, '3': 2, '4': 3, 'a': 0, 'b': 1, 'c': 2, 'd': 3 };
      if (Object.prototype.hasOwnProperty.call(map, key)) {
        ev.preventDefault();
        var choice = map[key];
        if (choice < q.options.length) {
          ui.quizSelected = choice;
          render();
          var confirm = $('.quiz-confirm');
          if (confirm && !confirm.disabled) confirm.focus({ preventScroll: true });
        }
        return;
      }
      if (ev.key === 'Enter') {
        if (tag === 'BUTTON' || tag === 'A') return;
        ev.preventDefault();
        confirmAnswer();
        return;
      }
    } else if (ev.key === 'Enter') {
      if (tag === 'BUTTON' || tag === 'A') return;
      ev.preventDefault();
      nextQuestion();
      return;
    }
    if (key === 's') {
      ev.preventDefault();
      toggleFavorite(q.id);
    }
  });

  if (fileInput) {
    fileInput.addEventListener('change', function () {
      var file = fileInput.files && fileInput.files[0];
      fileInput.value = '';
      handleImportFile(file);
    });
  }

  window.addEventListener('hashchange', function () {
    hideSheet();
    ui.quizSelected = null;
    window.scrollTo(0, 0);
    render();
  });

  window.addEventListener('beforeinstallprompt', function (ev) {
    ev.preventDefault();
    installPrompt = ev;
  });

  window.addEventListener('appinstalled', function () {
    installPrompt = null;
    toast('力比多复习题已安装到桌面');
  });

  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('./sw.js').catch(function () { /* 本地静态打开时没有 SW 也能用 */ });
    });
  }

  // 让浏览器尽量把题库进度当作需要长期保留的数据，降低被自动清理的概率。
  if (navigator.storage && navigator.storage.persist) {
    navigator.storage.persist().catch(function () {});
  }

  if (!location.hash || location.hash === '#' || location.hash === '#/') {
    history.replaceState(null, '', '#/home');
  }

  init();

  function init() {
    hydrateIcons(document);
    render();
    if (!overlayRoot) overlayRoot = $('#overlay-root');
    if (!fileInput) fileInput = $('#importFile');
  }

})();
