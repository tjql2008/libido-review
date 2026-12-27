/*!
 * AI 题斩 · 学习引擎
 * 题库计划、错题记忆、打卡统计，还有数据校验。
 * 浏览器里挂在 window.ZhiyueEngine；Node 里可以 require 跑测试。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.ZhiyueEngine = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var STORAGE_KEY = 'zhiyue.state.v1';
  var APP_VERSION = 1;

  var MODULES = [
    { id: 'basics', name: '认识 AI 与信息获取', short: 'AI 基础', desc: '定义、发展脉络、应用与三代信息获取', color: '#2F6B56' },
    { id: 'ml', name: '机器学习与模型评估', short: '机器学习', desc: '学习范式、数据划分、过拟合与评价指标', color: '#C47A4E' },
    { id: 'cv', name: '计算机视觉', short: '计算机视觉', desc: '图像识别、目标检测、分割与人脸识别', color: '#5D7A9E' },
    { id: 'llm', name: '自然语言与大模型', short: '大模型', desc: '语言模型、提示词、对话理解与局限', color: '#906882' },
    { id: 'aigc', name: '生成式 AI 与 AIGC', short: '生成式 AI', desc: '文生图、文生视频、语音合成与创作工具', color: '#B38B33' },
    { id: 'agent', name: 'AI Agent 与自动化', short: 'Agent', desc: '感知规划、记忆、工具调用与多智能体', color: '#3F7C8C' },
    { id: 'safety', name: '偏见、隐私与安全', short: '安全素养', desc: '算法偏见、隐私保护、费用陷阱与防诈骗', color: '#B15C4A' },
    { id: 'future', name: '行业应用与未来发展', short: '行业未来', desc: '行业落地、岗位变化与个人能力', color: '#66754A' }
  ];

  var MODULE_MAP = {};
  MODULES.forEach(function (m) { MODULE_MAP[m.id] = m; });

  var DAILY_GOALS = [10, 20, 30, 50];

  function pad2(n) { return n < 10 ? '0' + n : String(n); }

  function dateKey(date) {
    var d = date instanceof Date ? date : new Date(date || Date.now());
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function startOfDay(date) {
    var d = date instanceof Date ? date : new Date(date || Date.now());
    return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0);
  }

  function addDays(date, days) {
    var d = date instanceof Date ? date : new Date(date || Date.now());
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days, d.getHours(), d.getMinutes(), d.getSeconds(), d.getMilliseconds());
  }

  function nextMorning(date) {
    var d = date instanceof Date ? date : new Date(date || Date.now());
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 0, 0, 0, 0);
  }

  function dayDiff(a, b) {
    return Math.round((startOfDay(b).getTime() - startOfDay(a).getTime()) / 86400000);
  }

  function iso(date) {
    var d = date instanceof Date ? date : new Date(date || Date.now());
    return d.toISOString();
  }

  function isDateString(v) {
    return typeof v === 'string' && !isNaN(new Date(v).getTime());
  }

  function toInt(v, fallback, min, max) {
    var n = Number(v);
    if (!isFinite(n)) n = fallback;
    n = Math.floor(n);
    if (typeof min === 'number' && n < min) n = min;
    if (typeof max === 'number' && n > max) n = max;
    return n;
  }

  function clamp(v, min, max) { return Math.min(max, Math.max(min, v)); }

  function createState(now) {
    var d = now instanceof Date ? now : new Date(now || Date.now());
    return {
      app: 'zhiyue',
      version: APP_VERSION,
      profile: { dailyGoal: 20, createdAt: iso(d) },
      progress: {},
      daily: {},
      sessions: [],
      activeSession: null,
      checkins: []
    };
  }

  function blankProgress() {
    return {
      attempts: 0,
      correctAttempts: 0,
      wrongCount: 0,
      correctStreak: 0,
      favorite: false,
      lastChoice: null,
      lastSeen: null,
      lastWrongAt: null,
      dueAt: null
    };
  }

  function getProgress(state, id) {
    if (!state || !state.progress || !state.progress[id]) return null;
    return state.progress[id];
  }

  function ensureProgress(state, id) {
    if (!state.progress[id]) state.progress[id] = blankProgress();
    return state.progress[id];
  }

  function normalizeProgress(p) {
    var out = blankProgress();
    if (!p || typeof p !== 'object') return out;
    out.attempts = toInt(p.attempts, 0, 0);
    out.correctAttempts = toInt(p.correctAttempts, 0, 0, out.attempts);
    out.wrongCount = toInt(p.wrongCount, 0, 0, out.attempts);
    out.correctStreak = toInt(p.correctStreak, 0, 0);
    out.favorite = p.favorite === true;
    out.lastChoice = (p.lastChoice === 0 || p.lastChoice === 1 || p.lastChoice === 2 || p.lastChoice === 3) ? p.lastChoice : null;
    out.lastSeen = isDateString(p.lastSeen) ? p.lastSeen : null;
    out.lastWrongAt = isDateString(p.lastWrongAt) ? p.lastWrongAt : null;
    out.dueAt = isDateString(p.dueAt) ? p.dueAt : null;
    if (out.correctAttempts > out.attempts) out.correctAttempts = out.attempts;
    if (out.wrongCount > out.attempts) out.wrongCount = out.attempts;
    if (out.correctStreak > out.correctAttempts) out.correctStreak = out.correctAttempts;
    if (!out.dueAt && out.wrongCount > 0 && out.correctStreak < 2) out.dueAt = iso(nextMorning(out.lastWrongAt || new Date()));
    return out;
  }

  function normalizeAnswers(list) {
    if (!Array.isArray(list)) return [];
    var out = [];
    list.forEach(function (a) {
      if (!a || typeof a !== 'object' || typeof a.qid !== 'string') return;
      var choice = toInt(a.choice, 0, 0, 3);
      out.push({ qid: a.qid, choice: choice, correct: a.correct === true, at: isDateString(a.at) ? a.at : new Date().toISOString() });
    });
    return out;
  }

  function normalizeSession(raw, fallbackActive) {
    if (!raw || typeof raw !== 'object') return null;
    if (typeof raw.id !== 'string' || !raw.id) return null;
    var qids = Array.isArray(raw.questionIds) ? raw.questionIds.filter(function (x) { return typeof x === 'string'; }) : [];
    if (!qids.length) return null;
    var answers = normalizeAnswers(raw.answers).filter(function (a) { return qids.indexOf(a.qid) !== -1; });
    return {
      id: raw.id,
      mode: typeof raw.mode === 'string' ? raw.mode : 'random',
      title: typeof raw.title === 'string' ? raw.title.slice(0, 80) : '练习',
      questionIds: qids,
      answers: answers,
      index: clamp(toInt(raw.index, 0, 0), 0, qids.length - 1),
      startedAt: isDateString(raw.startedAt) ? raw.startedAt : new Date().toISOString(),
      endedAt: isDateString(raw.endedAt) ? raw.endedAt : null,
      completed: raw.completed === true,
      meta: raw.meta && typeof raw.meta === 'object' ? raw.meta : {}
    };
  }

  function normalizeState(raw, now) {
    var state = createState(now);
    if (!raw || typeof raw !== 'object') return state;

    if (raw.profile && typeof raw.profile === 'object') {
      if (DAILY_GOALS.indexOf(Number(raw.profile.dailyGoal)) !== -1) state.profile.dailyGoal = Number(raw.profile.dailyGoal);
      if (isDateString(raw.profile.createdAt)) state.profile.createdAt = raw.profile.createdAt;
    }

    if (raw.progress && typeof raw.progress === 'object' && !Array.isArray(raw.progress)) {
      Object.keys(raw.progress).forEach(function (id) {
        if (typeof id === 'string' && id) state.progress[id] = normalizeProgress(raw.progress[id]);
      });
    }

    if (raw.daily && typeof raw.daily === 'object' && !Array.isArray(raw.daily)) {
      Object.keys(raw.daily).forEach(function (key) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return;
        var day = raw.daily[key];
        if (!day || typeof day !== 'object') return;
        var count = toInt(day.count, 0, 0);
        var correct = clamp(toInt(day.correct, 0, 0), 0, count);
        var ids = Array.isArray(day.ids) ? day.ids.filter(function (x, i, arr) { return typeof x === 'string' && arr.indexOf(x) === i; }) : [];
        state.daily[key] = { count: count, correct: correct, ids: ids };
      });
    }

    if (Array.isArray(raw.sessions)) {
      var seen = {};
      raw.sessions.forEach(function (item) {
        var s = normalizeSession(item, false);
        if (s && !seen[s.id]) {
          seen[s.id] = true;
          state.sessions.push(s);
        }
      });
    }

    if (raw.activeSession) {
      var active = normalizeSession(raw.activeSession, true);
      if (active) state.activeSession = active;
    }

    if (Array.isArray(raw.checkins)) {
      var seenDay = {};
      raw.checkins.forEach(function (key) {
        if (typeof key === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(key) && !seenDay[key]) {
          seenDay[key] = true;
          state.checkins.push(key);
        }
      });
      state.checkins.sort();
    }

    return state;
  }

  function getDaily(state, date) {
    var key = dateKey(date || new Date());
    if (!state.daily[key]) state.daily[key] = { count: 0, correct: 0, ids: [] };
    return state.daily[key];
  }

  function getDailyGoal(state) {
    var goal = Number(state && state.profile && state.profile.dailyGoal);
    return DAILY_GOALS.indexOf(goal) !== -1 ? goal : 20;
  }

  function setDailyGoal(state, goal) {
    goal = Number(goal);
    if (DAILY_GOALS.indexOf(goal) === -1) return false;
    state.profile.dailyGoal = goal;
    return true;
  }

  function getStatus(state, question) {
    var p = getProgress(state, question.id);
    if (!p) return { status: 'unseen', attempts: 0, correct: 0, wrongCount: 0, correctStreak: 0, favorite: false, dueAt: null, lastWrongAt: null, lastSeen: null, lastChoice: null };
    var status = 'unseen';
    if (p.attempts > 0) {
      if (p.correctStreak >= 2) status = 'mastered';
      else if (p.wrongCount > 0) status = 'wrong';
      else status = 'done';
    }
    return {
      status: status,
      attempts: p.attempts,
      correct: p.correctAttempts,
      wrongCount: p.wrongCount,
      correctStreak: p.correctStreak,
      favorite: p.favorite === true,
      dueAt: p.dueAt,
      lastWrongAt: p.lastWrongAt,
      lastSeen: p.lastSeen,
      lastChoice: p.lastChoice
    };
  }

  function getWrongOpenIds(state, questions, now) {
    var t = now ? new Date(now).getTime() : Date.now();
    return questions.filter(function (q) {
      var p = getProgress(state, q.id);
      return p && p.wrongCount > 0 && p.correctStreak < 2;
    }).map(function (q) { return q.id; });
  }

  function getMasteredWrongIds(state, questions) {
    return questions.filter(function (q) {
      var p = getProgress(state, q.id);
      return p && p.wrongCount > 0 && p.correctStreak >= 2;
    }).map(function (q) { return q.id; });
  }

  function getDueIds(state, questions, now) {
    var t = now ? new Date(now).getTime() : Date.now();
    return questions.filter(function (q) {
      var p = getProgress(state, q.id);
      return p && p.wrongCount > 0 && p.correctStreak < 2 && p.dueAt && new Date(p.dueAt).getTime() <= t;
    }).sort(function (a, b) {
      var pa = getProgress(state, a.id), pb = getProgress(state, b.id);
      return new Date(pa.dueAt).getTime() - new Date(pb.dueAt).getTime();
    }).map(function (q) { return q.id; });
  }

  function getFavoriteIds(state, questions) {
    return questions.filter(function (q) {
      var p = getProgress(state, q.id);
      return p && p.favorite === true;
    }).map(function (q) { return q.id; });
  }

  function ansCorrect(q, choice) {
    if (!q || !q.options) return false;
    var letter = ['A', 'B', 'C', 'D'][choice];
    return q.answer === letter;
  }

  /**
   * 记录一次作答（唯一会写入学习进度的地方）。
   * @returns {{correct: boolean, progress: object, firstAttempt: boolean, newlyWrong: boolean}}
   */
  function applyAnswer(state, question, choice, now) {
    if (!question) throw new Error('question is required');
    var d = now ? new Date(now) : new Date();
    if (isNaN(d.getTime())) d = new Date();
    choice = toInt(choice, -1, -1, 3);
    if (choice < 0) throw new Error('choice must be 0-3');

    var p = ensureProgress(state, question.id);
    var firstAttempt = p.attempts === 0;
    var wasWrongOpen = p.wrongCount > 0 && p.correctStreak < 2;
    var correct = ansCorrect(question, choice);

    p.attempts += 1;
    p.lastSeen = iso(d);
    p.lastChoice = choice;

    if (correct) {
      p.correctAttempts += 1;
      p.correctStreak += 1;
      if (p.wrongCount > 0) {
        if (p.correctStreak >= 2) {
          p.dueAt = null;
        } else {
          p.dueAt = iso(nextMorning(d));
        }
      }
    } else {
      p.wrongCount += 1;
      p.correctStreak = 0;
      p.lastWrongAt = iso(d);
      p.dueAt = iso(nextMorning(d));
    }

    var key = dateKey(d);
    var day = getDaily(state, d);
    day.count += 1;
    if (correct) day.correct += 1;
    if (day.ids.indexOf(question.id) === -1) day.ids.push(question.id);

    return {
      correct: correct,
      progress: p,
      firstAttempt: firstAttempt,
      newlyWrong: !correct && !wasWrongOpen
    };
  }

  function toggleFavorite(state, questionId) {
    if (!questionId) return false;
    var p = ensureProgress(state, questionId);
    p.favorite = !p.favorite;
    return p.favorite;
  }

  function dayAverage(state, date) {
    var day = state.daily[dateKey(date)];
    return day && day.count > 0 ? day.correct / day.count : 0;
  }

  function getStreak(state, now) {
    var today = startOfDay(now || new Date());
    var cursor = new Date(today);
    if (!(state.daily[dateKey(cursor)] && state.daily[dateKey(cursor)].count > 0)) {
      cursor = addDays(cursor, -1);
    }
    var streak = 0;
    var guard = 0;
    while (guard < 3650) {
      var day = state.daily[dateKey(cursor)];
      if (day && day.count > 0) {
        streak += 1;
        cursor = addDays(cursor, -1);
        guard += 1;
      } else break;
    }
    return streak;
  }

  function getBestStreak(state) {
    var keys = Object.keys(state.daily).filter(function (k) {
      return state.daily[k] && state.daily[k].count > 0;
    }).sort();
    var best = 0, run = 0, prev = null;
    keys.forEach(function (k) {
      var parts = k.split('-').map(Number);
      var d = new Date(parts[0], parts[1] - 1, parts[2]);
      if (prev && dayDiff(prev, d) === 1) run += 1;
      else run = 1;
      best = Math.max(best, run);
      prev = d;
    });
    return best;
  }

  function getStats(state, questions, now) {
    var t = now ? new Date(now) : new Date();
    var stats = {
      totalQuestions: questions.length,
      answered: 0,
      mastered: 0,
      wrongOpen: 0,
      wrongTotal: 0,
      favorites: 0,
      due: 0,
      attempts: 0,
      correctAttempts: 0,
      accuracy: 0,
      todayCount: 0,
      todayCorrect: 0,
      todayAccuracy: 0,
      dailyGoal: getDailyGoal(state),
      todayRemaining: 0,
      streak: getStreak(state, t),
      bestStreak: getBestStreak(state),
      sessions: state.sessions.length,
      wrongMastered: 0
    };

    questions.forEach(function (q) {
      var p = getProgress(state, q.id);
      if (!p) return;
      stats.attempts += p.attempts;
      stats.correctAttempts += p.correctAttempts;
      if (p.attempts > 0) stats.answered += 1;
      if (p.attempts > 0 && p.correctStreak >= 2) stats.mastered += 1;
      if (p.wrongCount > 0) {
        stats.wrongTotal += 1;
        if (p.correctStreak < 2) stats.wrongOpen += 1;
        else stats.wrongMastered += 1;
      }
      if (p.favorite) stats.favorites += 1;
    });

    var todayKey = dateKey(t);
    var day = state.daily[todayKey];
    stats.todayCount = day ? day.count : 0;
    stats.todayCorrect = day ? day.correct : 0;
    stats.todayAccuracy = stats.todayCount ? stats.todayCorrect / stats.todayCount : 0;
    stats.todayRemaining = Math.max(0, stats.dailyGoal - stats.todayCount);
    stats.accuracy = stats.attempts ? stats.correctAttempts / stats.attempts : 0;
    stats.due = getDueIds(state, questions, t).length;
    return stats;
  }

  function getModuleStats(state, questions) {
    var map = {};
    MODULES.forEach(function (m) {
      map[m.id] = {
        id: m.id, name: m.name, short: m.short, desc: m.desc, color: m.color,
        total: 0, attempted: 0, mastered: 0, wrongOpen: 0, attempts: 0, correctAttempts: 0,
        accuracy: 0, coverage: 0, masteryRate: 0, unseen: 0
      };
    });
    questions.forEach(function (q) {
      var m = map[q.module];
      if (!m) return;
      m.total += 1;
      var p = getProgress(state, q.id);
      if (!p) { m.unseen += 1; return; }
      m.attempts += p.attempts;
      m.correctAttempts += p.correctAttempts;
      if (p.attempts > 0) m.attempted += 1;
      else m.unseen += 1;
      if (p.attempts > 0 && p.correctStreak >= 2) m.mastered += 1;
      if (p.wrongCount > 0 && p.correctStreak < 2) m.wrongOpen += 1;
    });
    return MODULES.map(function (m) {
      var item = map[m.id];
      item.accuracy = item.attempts ? item.correctAttempts / item.attempts : 0;
      item.coverage = item.total ? item.attempted / item.total : 0;
      item.masteryRate = item.total ? item.mastered / item.total : 0;
      return item;
    });
  }

  /* ---------- deterministic randomness ---------- */

  function hashString(str) {
    var h = 2166136261;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function rngFor(seed) {
    if (typeof seed === 'function') return seed;
    return mulberry32(hashString(String(seed == null ? Date.now() : seed)));
  }

  function shuffle(list, rng) {
    var arr = list.slice();
    var r = rngFor(rng == null ? Date.now() + ':' + Math.random() : rng);
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(r() * (i + 1));
      var tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp;
    }
    return arr;
  }

  function uniqueIds(ids) {
    var seen = {}, out = [];
    ids.forEach(function (id) { if (typeof id === 'string' && !seen[id]) { seen[id] = true; out.push(id); } });
    return out;
  }

  /* ---------- queue builders ---------- */

  function moduleCoverage(state, questions) {
    var cov = {};
    MODULES.forEach(function (m) { cov[m.id] = { total: 0, attempted: 0 }; });
    questions.forEach(function (q) {
      if (!cov[q.module]) return;
      cov[q.module].total += 1;
      var p = getProgress(state, q.id);
      if (p && p.attempts > 0) cov[q.module].attempted += 1;
    });
    return MODULES.map(function (m, index) {
      var c = cov[m.id];
      return { id: m.id, coverage: c.total ? c.attempted / c.total : 0, index: index };
    }).sort(function (a, b) { return a.coverage - b.coverage || a.index - b.index; }).map(function (x) { return x.id; });
  }

  function buildDailyQueue(state, questions, count, now) {
    var t = now ? new Date(now) : new Date();
    count = Math.max(0, toInt(count, 0, 0));
    if (!count) return [];
    var today = getDaily(state, t);
    var attemptedToday = {};
    today.ids.forEach(function (id) { attemptedToday[id] = true; });

    var selected = [];
    var selectedMap = {};
    var pool = questions.filter(function (q) { return !attemptedToday[q.id]; });
    var poolMap = {};
    pool.forEach(function (q) { poolMap[q.id] = true; });

    function add(id) {
      if (!poolMap[id] || selectedMap[id]) return false;
      selectedMap[id] = true;
      selected.push(id);
      return true;
    }

    var rng = rngFor('daily:' + dateKey(t));

    // 到期错题最多占 30%；剩余名额用于新题与薄弱模块。
    var dueSlots = count >= 4 ? Math.floor(count * 0.3) : (count >= 2 ? 1 : 0);
    dueSlots = Math.max(0, dueSlots);
    var due = getDueIds(state, questions, t);
    var dueAdded = 0;
    for (var i = 0; i < due.length && dueAdded < dueSlots; i++) {
      if (add(due[i])) dueAdded += 1;
    }

    var order = moduleCoverage(state, questions);
    var usedIds = selectedMap;

    function tierOf(q) {
      var p = getProgress(state, q.id);
      if (!p || p.attempts === 0) return 0;
      if (p.wrongCount > 0 && p.correctStreak < 2) return 1;
      if (p.correctStreak < 2) return 2;
      return 3;
    }

    for (var tier = 0; tier <= 3 && selected.length < count; tier++) {
      var buckets = {};
      order.forEach(function (mid) { buckets[mid] = []; });
      pool.forEach(function (q) {
        if (usedIds[q.id] || tierOf(q) !== tier) return;
        if (buckets[q.module]) buckets[q.module].push(q.id);
      });
      order.forEach(function (mid) {
        buckets[mid] = shuffle(buckets[mid], mulberry32(hashString('daily:' + dateKey(t) + ':' + tier + ':' + mid)));
      });
      var addedInRound = true;
      while (selected.length < count && addedInRound) {
        addedInRound = false;
        for (var k = 0; k < order.length && selected.length < count; k++) {
          var bucket = buckets[order[k]];
          if (bucket.length) {
            var id = bucket.shift();
            if (add(id)) addedInRound = true;
          }
        }
      }
    }

    return shuffle(selected, mulberry32(hashString('daily-order:' + dateKey(t))));
  }

  function buildRandomQueue(questions, count, seed) {
    var list = shuffle(questions.map(function (q) { return q.id; }), seed == null ? 'random:' + Date.now() + Math.random() : seed);
    return list.slice(0, Math.max(0, count == null ? list.length : count));
  }

  function buildModuleQueue(state, questions, moduleId, count) {
    var inModule = questions.filter(function (q) { return q.module === moduleId; });
    var order = moduleCoverage(state, inModule);
    var rng = 'module:' + moduleId + ':' + Date.now() + Math.random();
    var tiers = [[], [], [], []];
    inModule.forEach(function (q) {
      var p = getProgress(state, q.id);
      if (!p || p.attempts === 0) tiers[0].push(q.id);
      else if (p.wrongCount > 0 && p.correctStreak < 2) tiers[1].push(q.id);
      else if (p.correctStreak < 2) tiers[2].push(q.id);
      else tiers[3].push(q.id);
    });
    var out = [];
    tiers.forEach(function (tier) {
      shuffle(tier, mulberry32(hashString(rng + tier.join(',')))).forEach(function (id) {
        if (out.length < count) out.push(id);
      });
    });
    return out;
  }

  function buildWrongQueue(state, questions, count, options) {
    options = options || {};
    var now = options.now ? new Date(options.now) : new Date();
    var dueOnly = options.scope === 'due';
    var pool = questions.filter(function (q) {
      var p = getProgress(state, q.id);
      return p && p.wrongCount > 0 && p.correctStreak < 2;
    });
    if (dueOnly) {
      pool = pool.filter(function (q) {
        var p = getProgress(state, q.id);
        return p.dueAt && new Date(p.dueAt).getTime() <= now.getTime();
      });
    }
    pool.sort(function (a, b) {
      var pa = getProgress(state, a.id), pb = getProgress(state, b.id);
      var da = pa.dueAt ? new Date(pa.dueAt).getTime() : Infinity;
      var db = pb.dueAt ? new Date(pb.dueAt).getTime() : Infinity;
      if (da !== db) return da - db;
      return (pa.lastWrongAt || '').localeCompare(pb.lastWrongAt || '');
    });
    var ids = pool.map(function (q) { return q.id; });
    return count == null ? ids : ids.slice(0, Math.max(0, count));
  }

  function buildFavoriteQueue(state, questions, count, seed) {
    var ids = getFavoriteIds(state, questions);
    var shuffled = shuffle(ids, seed == null ? 'fav:' + Date.now() + Math.random() : seed);
    return count == null ? shuffled : shuffled.slice(0, count);
  }

  function buildFilteredQueue(ids, questions, count, seed) {
    var map = {};
    questions.forEach(function (q) { map[q.id] = true; });
    var valid = uniqueIds(ids || []).filter(function (id) { return map[id]; });
    var shuffled = shuffle(valid, seed == null ? 'filtered:' + Date.now() + Math.random() : seed);
    return count == null ? shuffled : shuffled.slice(0, count);
  }

  function getPoolCount(mode, options, state, questions, now) {
    options = options || {};
    var t = now ? new Date(now) : new Date();
    if (mode === 'random') return questions.length;
    if (mode === 'daily') {
      var day = getDaily(state, t);
      return Math.max(0, questions.length - day.ids.length);
    }
    if (mode === 'review') return options.scope === 'all' ? getWrongOpenIds(state, questions).length : getDueIds(state, questions, t).length;
    if (mode === 'wrong') return getWrongOpenIds(state, questions).length;
    if (mode === 'favorite') return getFavoriteIds(state, questions).length;
    if (mode === 'module') return questions.filter(function (q) { return q.module === options.module; }).length;
    if (mode === 'filtered') {
      var map = {};
      questions.forEach(function (q) { map[q.id] = true; });
      return uniqueIds(options.ids || []).filter(function (id) { return map[id]; }).length;
    }
    return 0;
  }

  /**
   * 生成一组练习计划。
   * mode: daily | random | wrong | review | favorite | module | filtered
   */
  function buildPlan(mode, options, state, questions, now) {
    options = options || {};
    var t = now ? new Date(now) : new Date();
    var count = options.count == null ? null : toInt(options.count, 0, 0);
    var ids = [];
    var title = '练习';
    var meta = {};

    if (mode === 'daily') {
      ids = buildDailyQueue(state, questions, count == null ? getDailyGoal(state) : count, t);
      title = '今日一练';
    } else if (mode === 'random') {
      ids = buildRandomQueue(questions, count == null ? 20 : count, 'random:' + t.getTime() + Math.random());
      title = '随机练习';
    } else if (mode === 'review') {
      ids = buildWrongQueue(state, questions, count == null ? undefined : count, { scope: options.scope === 'all' ? 'all' : 'due', now: t });
      title = options.scope === 'all' ? '错题重练' : '今日复习';
    } else if (mode === 'wrong') {
      ids = buildWrongQueue(state, questions, count == null ? undefined : count, { scope: 'all', now: t });
      title = '错题重练';
    } else if (mode === 'favorite') {
      ids = buildFavoriteQueue(state, questions, count == null ? undefined : count, 'fav:' + t.getTime() + Math.random());
      title = '收藏重练';
    } else if (mode === 'module') {
      var m = MODULE_MAP[options.module];
      ids = buildModuleQueue(state, questions, options.module, count == null ? 15 : count);
      title = (m ? m.name : '章节') + ' 专项练习';
      meta.module = options.module;
    } else if (mode === 'filtered') {
      ids = buildFilteredQueue(options.ids, questions, count == null ? undefined : count, 'filtered:' + t.getTime() + Math.random());
      title = options.title || '筛选题练习';
      meta.ids = (options.ids || []).slice();
    } else {
      throw new Error('unknown mode: ' + mode);
    }

    return {
      mode: mode,
      title: title,
      questionIds: ids,
      meta: meta,
      count: ids.length
    };
  }

  /* ---------- sessions ---------- */

  function createSession(plan, now) {
    var d = now ? new Date(now) : new Date();
    if (!plan || !plan.questionIds || !plan.questionIds.length) return null;
    return {
      id: 's' + d.getTime().toString(36) + '-' + Math.floor(Math.random() * 1e6).toString(36),
      mode: plan.mode,
      title: plan.title,
      questionIds: plan.questionIds.slice(),
      answers: [],
      index: 0,
      startedAt: iso(d),
      endedAt: null,
      completed: false,
      meta: plan.meta || {}
    };
  }

  function summarizeSession(session) {
    var total = session.questionIds.length;
    var answered = session.answers.length;
    var correct = session.answers.filter(function (a) { return a.correct; }).length;
    var wrong = answered - correct;
    var durationSec = 0;
    var end = session.endedAt ? new Date(session.endedAt) : new Date();
    var start = new Date(session.startedAt);
    if (!isNaN(start.getTime()) && !isNaN(end.getTime())) {
      durationSec = Math.max(0, Math.round((end.getTime() - start.getTime()) / 1000));
    }
    return {
      total: total,
      answered: answered,
      correct: correct,
      wrong: wrong,
      accuracy: answered ? correct / answered : 0,
      durationSec: durationSec,
      completed: session.completed === true && answered === total
    };
  }

  function formatDuration(seconds) {
    seconds = Math.max(0, Math.round(Number(seconds) || 0));
    if (seconds < 60) return seconds + ' 秒';
    var m = Math.floor(seconds / 60), s = seconds % 60;
    if (m < 60) return m + ' 分' + (s ? ' ' + s + ' 秒' : '');
    var h = Math.floor(m / 60);
    return h + ' 小时' + (m % 60 ? ' ' + (m % 60) + ' 分' : '');
  }

  function getDailyGoalOptions() { return DAILY_GOALS.slice(); }

  function markCheckin(state, date) {
    var key = dateKey(date || new Date());
    if (!Array.isArray(state.checkins)) state.checkins = [];
    if (state.checkins.indexOf(key) !== -1) return { added: false, date: key };
    state.checkins.push(key);
    state.checkins.sort();
    return { added: true, date: key };
  }

  function isCheckedIn(state, date) {
    var key = dateKey(date || new Date());
    return !!(state && Array.isArray(state.checkins) && state.checkins.indexOf(key) !== -1);
  }

  function getCheckinStats(state, now) {
    var today = startOfDay(now || new Date());
    var days = Array.isArray(state && state.checkins) ? state.checkins.slice().sort() : [];
    var has = {};
    days.forEach(function (k) { has[k] = true; });
    var total = days.length;
    var best = 0, run = 0, prev = null;
    days.forEach(function (k) {
      var d = new Date(k + 'T00:00:00');
      if (isNaN(d.getTime())) return;
      if (prev && dayDiff(prev, d) === 1) run += 1;
      else run = 1;
      if (run > best) best = run;
      prev = d;
    });
    var cursor = today;
    if (!has[dateKey(cursor)]) cursor = addDays(cursor, -1);
    var current = 0;
    while (has[dateKey(cursor)]) {
      current += 1;
      cursor = addDays(cursor, -1);
    }
    return {
      today: dateKey(today),
      checkedToday: !!has[dateKey(today)],
      current: current,
      best: best,
      total: total,
      dates: days
    };
  }

  return {
    STORAGE_KEY: STORAGE_KEY,
    APP_VERSION: APP_VERSION,
    MODULES: MODULES,
    MODULE_MAP: MODULE_MAP,
    DAILY_GOALS: DAILY_GOALS,

    createState: createState,
    normalizeState: normalizeState,
    normalizeProgress: normalizeProgress,
    blankProgress: blankProgress,
    getProgress: getProgress,
    getStatus: getStatus,
    getDaily: getDaily,
    getDailyGoal: getDailyGoal,
    setDailyGoal: setDailyGoal,
    getDailyGoalOptions: getDailyGoalOptions,

    applyAnswer: applyAnswer,
    toggleFavorite: toggleFavorite,
    getDueIds: getDueIds,
    getWrongOpenIds: getWrongOpenIds,
    getMasteredWrongIds: getMasteredWrongIds,
    getFavoriteIds: getFavoriteIds,
    getStreak: getStreak,
    getBestStreak: getBestStreak,
    getStats: getStats,
    getModuleStats: getModuleStats,

    buildDailyQueue: buildDailyQueue,
    buildRandomQueue: buildRandomQueue,
    buildModuleQueue: buildModuleQueue,
    buildWrongQueue: buildWrongQueue,
    buildFavoriteQueue: buildFavoriteQueue,
    buildFilteredQueue: buildFilteredQueue,
    getPoolCount: getPoolCount,
    buildPlan: buildPlan,
    createSession: createSession,
    summarizeSession: summarizeSession,
    formatDuration: formatDuration,

    markCheckin: markCheckin,
    isCheckedIn: isCheckedIn,
    getCheckinStats: getCheckinStats,

    dateKey: dateKey,
    startOfDay: startOfDay,
    addDays: addDays,
    dayDiff: dayDiff,
    shuffle: shuffle,
    rngFor: rngFor
  };
});
