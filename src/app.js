(function () {
  var CAMPS = window.CAMPS, NOTES = window.NOTES, LEARN = window.LEARN || {}, MIS = window.MIS || {}, KEY = "santa-integral-v1", MARK = "①②③④⑤⑥";
  var API_URL = String(window.GAME_API_URL || "").trim();   /* config.js 에 적은 앱스크립트 웹 앱 주소 */
  var HAS = /^https:\/\/script\.google\.com\/.+\/exec$/.test(API_URL);
  var app = document.getElementById("app");
  var BYID = {}, BYKEY = {};
  CAMPS.forEach(function (c, ci) { BYKEY[c.key] = ci; c.probs.forEach(function (p, pi) { p.camp = ci; p.idx = pi; BYID[p.id] = p; }); });
  /* 차시: 단계마다 ses(1 또는 2). 차시 안에서 앞 단계를 통과해야 다음 단계가 열리고, 차시의 마지막 단계 뒤에 마지막 확인이 있다.
     두 차시는 서로 막지 않는다(1차시를 다 못 해도 2차시를 할 수 있다). */
  var SES = [1, 2], SES_NAME = { 1: "정적분과 넓이", 2: "구간에 따른 정적분 · 속도와 거리" };
  function inSes(ses) { var out = []; CAMPS.forEach(function (c, ci) { if (c.ses === ses) out.push(ci); }); return out; }
  function firstOf(ses) { return inSes(ses)[0]; }
  function lastOf(ses) { var a = inSes(ses); return a[a.length - 1]; }
  function isLast(ci) { return ci === lastOf(CAMPS[ci].ses); }
  /* 서버 설정의 기본값. limC = 선택형 기회, limN = 입력형 기회, wait = 오답 뒤 제출을 막는 시간(초) */
  var DEFAULTS = { limC: 2, limN: 5, wait: 5 };
  function withDefaults(o) { var c = {}, k; for (k in DEFAULTS) c[k] = DEFAULTS[k]; for (k in (o || {})) if (o[k] != null && DEFAULTS.hasOwnProperty(k)) c[k] = o[k]; return c; }
  var CFG = withDefaults();

  function fresh(name) { return { name: name || "", start: 0, end: 0, probs: {}, cele: {}, learn: {}, note: {}, rev: 0, synced: false, outbox: [], view: "intro", cur: null }; }
  var S = fresh("");
  try { var sv = JSON.parse(localStorage.getItem(KEY) || "null"); if (sv && sv.probs) S = sv; } catch (e) {}
  S.view = "intro"; S.cur = null;
  function norm() {
    S.cele = S.cele || {}; S.outbox = S.outbox || []; S.rev = S.rev || 0; S.probs = S.probs || {}; S.note = S.note || {}; S.learn = S.learn || {};
    S.fin = S.fin || {};
    SES.forEach(function (k) { S.fin[k] = S.fin[k] || { done: false, ok: {}, tries: {}, vals: {}, miss: 0 }; });
    if (SES.indexOf(S.ses) < 0) S.ses = 1;
  }
  /* 지금 고른 차시의 마지막 확인 기록 */
  function finOf(ses) { return S.fin[ses || S.ses]; }
  norm();
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} }

  function freshUi() { return { order: null, vals: [], active: 0, ok: [], no: [], fb: null, busy: false, fresh: false, page: 0 }; }
  var ui = freshUi(), joining = false, joinErr = "", joinForce = "", joinSes = 0, dirty = false;
  var exOpen = {};
  function freshAdm() { return { byBad: false, data: null, err: "", busy: false, open: null, stu: null, pw: "", sel: {}, msg: "" }; }
  var adm = freshAdm(), gateFb = {};

  /* ---------- 도우미 ---------- */
  function parse(s) {
    var m = /^(-?\d+)(?:\/(\d+))?$/.exec(String(s).trim());
    if (!m) return null;
    var d = m[2] ? +m[2] : 1; if (!d) return null;
    return [+m[1], d];
  }
  function same(a, b) { var x = parse(a), y = parse(b); return !!x && !!y && x[0] * y[1] === y[0] * x[1]; }
  function texNum(s) { var x = parse(s); if (!x) return s; return x[1] === 1 ? String(x[0]) : (x[0] < 0 ? "-" : "") + "\\tfrac{" + Math.abs(x[0]) + "}{" + x[1] + "}"; }
  function st(id) {
    var s = S.probs[id] || (S.probs[id] = { step: 0, miss: 0, done: false, score: 0, log: [] });
    if (s.tries == null) { s.tries = 0; s.wrong = []; s.hint = false; s.fail = false; s.resets = 0; }
    var p = BYID[id];
    if (p && p.variants && s.ver == null) s.ver = 0;
    return s;
  }
  /* 문항을 쓰는 모든 곳은 이 함수를 거친다: 그 학생의 판본(숫자)을 입힌 문항 */
  function view(p, ver) {
    if (!p || !p.variants) return p;
    if (ver == null) { var s = S.probs[p.id]; ver = s && s.ver != null ? s.ver : 0; }
    var v = p.variants[Math.min(ver, p.variants.length - 1)], o = {}, k;
    for (k in p) o[k] = p[k];
    for (k in v) o[k] = v[k];
    o.ver = ver; return o;
  }
  function isDone(p) { return !!(S.probs[p.id] && S.probs[p.id].done); }
  /* 도전(완전 정복): 필수(묶음마다 하나)를 넘어 차시의 모든 문제를 푸는 것 */
  function sesProbs(ses) { var a = []; inSes(ses).forEach(function (ci) { a = a.concat(CAMPS[ci].probs); }); return a; }
  function remaining(ses) { return sesProbs(ses).filter(function (p) { return !isDone(p); }); }
  function mastered(ses) { return finOf(ses).done && remaining(ses).length === 0; }
  /* 단계의 집 위에 붙는 금빛 별: 필수 개수를 넘겨 푼 문제마다 하나. 단계의 문제를 다 풀면 집이 금빛 */
  function extraOf(ci) {
    var c = CAMPS[ci], n = c.probs.filter(isDone).length, need = c.tiers.length;
    return { got: Math.max(0, n - need), max: c.probs.length - need, all: n === c.probs.length };
  }
  function starsSvg(ci, x, y) {
    if (ci == null) return "";
    var e = extraOf(ci), h = "";
    for (var i = 0; i < e.max; i++) h += '<path class="sk-xstar' + (i < e.got ? " on" : "") + '" d="' + starPath(x + (i - (e.max - 1) / 2) * 11, y, 4.6) + '"/>';
    return h;
  }
  /* 단계의 문제 묶음. 순서대로 열리고, 묶음마다 하나씩 풀면 단계를 통과한다. */
  function stages(c) { return c.tiers.map(function (t) { return { label: t.label, list: t.ids.map(function (id) { return BYID[id]; }) }; }); }
  function stageDone(sg) { return sg.list.some(isDone); }
  function stageOpen(c, k) { return k === 0 || stageDone(stages(c)[k - 1]); }
  function learned(c) { return !LEARN[c.key] || !!S.learn[c.key]; }
  function probOpen(p) {
    var c = CAMPS[p.camp], sts = stages(c);
    if (!unlocked(p.camp) || !learned(c)) return false;
    for (var k = 0; k < sts.length; k++) if (sts[k].list.indexOf(p) >= 0) return stageOpen(c, k);
    return false;
  }
  function probsPassed(ci) { return !!S.cele["c:" + CAMPS[ci].key] || stages(CAMPS[ci]).every(stageDone); }
  /* 차시의 마지막 단계는 문제에 더해 마지막 확인(핵심 정리 빈칸)까지 통과해야 한다 */
  function passed(ci) { return probsPassed(ci) && (!isLast(ci) || finOf(CAMPS[ci].ses).done); }
  function progress() { return { c: CAMPS.map(function (_, ci) { return probsPassed(ci) ? 1 : 0; }), f: { 1: S.fin[1].done ? 1 : 0, 2: S.fin[2].done ? 1 : 0 } }; }
  function gateOk(ses) { return inSes(ses).filter(function (ci) { return finOf(ses).ok[CAMPS[ci].key]; }).length; }
  function unlocked(ci) { return ci === firstOf(CAMPS[ci].ses) || passed(ci - 1); }
  function total() { var t = 0; Object.keys(S.probs).forEach(function (k) { if (BYID[k] && S.probs[k].done) t += S.probs[k].score; }); return t; }   /* 없어진 문제의 옛 기록은 세지 않는다 */
  /* 그 차시에서 차례로 통과한 단계 수 */
  function reached(ses) { var a = inSes(ses), n = 0; while (n < a.length && passed(a[n])) n++; return n; }
  function nPassed() { return CAMPS.filter(function (_, ci) { return passed(ci); }).length; }
  function position() {
    return SES.map(function (k) { var a = inSes(k), n = reached(k); return k + "차시 " + (n >= a.length ? "완료" : CAMPS[a[n]].name); }).join(" · ");
  }
  function lim(step) { return step.t === "nums" ? CFG.limN : CFG.limC; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function M(tex) { return "\\(\\displaystyle " + tex + "\\)"; }
  /* 긴 수식을 조각으로 나눠, 좁은 화면에서는 글처럼 다음 줄로 넘어가게 한다.
     괄호 밖에 있는 '=' 앞, '\Rightarrow' 앞, '+\int' 앞, ',\quad' 에서 나눈다. 조각 하나가 그래도 넓으면 CSS가 칸에 맞게 줄인다. */
  function splitTex(tex) {
    var out = [], cur = "", depth = 0, i = 0, s = String(tex), arrow = false;
    while (i < s.length) {
      var ch = s.charAt(i);
      if (ch === "," && s.substr(i, 6) === ",\\quad" && depth === 0) { out.push(cur); cur = ""; i += 6; arrow = false; continue; }
      if (ch === "{") depth++;
      if (ch === "}") depth--;
      /* ⇒ 앞에서도 나눈다(앞의 띄어쓰기 "\\ "는 떼어 낸다). ⇒ 뒤는 한 덩어리로 두어 "식 ⇒ 식" 이 좁은 칸에서 두 줄로 깔끔하게 나뉜다 */
      if (depth === 0 && cur && ch === "\\" && s.substr(i, 11) === "\\Rightarrow") { out.push(cur.replace(/(\\ |\s)+$/, "")); cur = ""; arrow = true; }
      if (depth === 0 && cur && !arrow && (ch === "=" || (ch === "+" && s.substr(i + 1, 4) === "\\int"))) { out.push(cur); cur = ""; }
      cur += ch; i++;
    }
    if (cur) out.push(cur);
    return out.filter(function (x) { return x.trim(); });
  }
  function MX(tex) {
    return String(tex).split(",\\quad").map(function (g) {
      return '<span class="mgrp">' + splitTex(g).map(function (t) { return '<span class="mpc">' + M(t) + "</span>"; }).join("") + "</span>";
    }).join("");
  }
  function optHtml(o) { return o.indexOf("T:") === 0 ? o.slice(2) : MX(o); }
  function qHtml(p) { return '<div class="q text">' + p.text + "</div>" + (p.fig ? figHtml(p.fig) : ""); }
  /* 맞힌 소문제 뒤에 나타나는 그래프: upto 앞의 소문제 가운데 rev(그림)가 있는 마지막 것. 방금 맞혀 새로 나타나면 색칠이 차오른다 */
  function revHtml(p, upto, fresh) {
    var k = -1;
    for (var i = 0; i < Math.min(upto, p.steps.length); i++) if (p.steps[i].rev) k = i;
    if (k < 0) return "";
    return '<div class="fig rev' + (fresh && k === upto - 1 ? " new" : "") + '"><p class="rev-cap">✓ ' + MARK[k] + "번을 맞혀서 그래프가 열렸습니다</p>" + (p.steps[k].rev.pair ? window.FIGPAIR(p.steps[k].rev.pair[0], p.steps[k].rev.pair[1], p.steps[k].rev.caps && p.steps[k].rev.caps[0], p.steps[k].rev.caps && p.steps[k].rev.caps[1]) : window.PLOT(p.steps[k].rev)) + "</div>";
  }
  function typeset(el) { if (window.__mjReady && MathJax.typesetPromise) MathJax.typesetPromise([el || app]).catch(function () {}); }
  window.__typeset = function () { typeset(); };
  function shuffle(n) { var a = []; for (var i = 0; i < n; i++) a.push(i); for (i = n - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  var calm = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------- 오답 뒤 대기: 설정에서 초를 정하면 틀린 뒤 잠시 제출 버튼을 막는다 ---------- */
  var lockTimer = 0;
  function lockLeft() { return Math.max(0, Math.ceil(((S.lockUntil || 0) - Date.now()) / 1000)); }
  function startLock() { var w = Number(CFG.wait); if (!(w >= 0)) w = 0; S.lockUntil = w > 0 ? Date.now() + w * 1000 : 0; }
  function applyLock() {
    clearTimeout(lockTimer);
    var n = lockLeft();
    Array.prototype.forEach.call(document.querySelectorAll("[data-lockable]"), function (el) {
      el.disabled = n > 0 || el.dataset.off === "1";
      if (el.dataset.label && el.dataset.off !== "1") el.textContent = n > 0 ? n + "초 뒤 가능" : el.dataset.label;
    });
    Array.prototype.forEach.call(document.querySelectorAll("[data-wait]"), function (el) {
      el.textContent = n > 0 ? n + "초 뒤에 다시 제출할 수 있습니다. 그동안 아래 안내를 보고 다시 생각해 보세요." : "";
    });
    if (n > 0) lockTimer = setTimeout(applyLock, 250);
  }

  /* ---------- 서버(앱스크립트) ---------- */
  function call(fn, arg) {
    return new Promise(function (res, rej) {
      if (!HAS) return rej(new Error("demo"));
      /* text/plain 으로 보내야 브라우저가 사전 요청(preflight) 없이 앱스크립트에 전달한다 */
      fetch(API_URL, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify({ fn: fn, arg: arg }), redirect: "follow" })
        .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
        .then(res, rej);
    });
  }
  var sending = false, syncState = "";
  function setSync(v) { syncState = v; var el = document.querySelector(".sync"); if (el) { el.textContent = syncText(); el.className = "sync" + (v === "bad" ? " bad" : ""); } }
  function syncText() { return !HAS ? "연결 전 · 이 기기에만 저장" : syncState === "busy" ? "저장 중…" : syncState === "bad" ? "저장 안 됨 · 다시 시도 중" : syncState === "ok" ? "저장됨" : ""; }
  function summary() {
    var miss = 0, resets = 0, done = 0;
    Object.keys(S.probs).forEach(function (k) { var s = S.probs[k]; if (!BYID[k]) return; miss += s.miss; resets += s.resets || 0; if (s.done) done++; });
    return { pos: position(), stage: nPassed(), score: total(), done: done, miss: miss, resets: resets, end: S.end || 0 };
  }
  function queueSave(entry) {
    if (entry) { entry.at = Date.now(); S.outbox.push(entry); }
    S.rev++; dirty = false; save(); pump();
  }
  function pump() {
    if (!HAS || sending || !S.name) return;
    sending = true; setSync("busy");
    var logs = S.outbox.slice(), rev = S.rev, copy = JSON.parse(JSON.stringify(S));
    copy.outbox = []; copy.synced = true; copy.view = "intro"; copy.cur = null; copy.prog = progress();
    call("apiSave", { name: S.name, rev: rev, synced: !!S.synced, state: JSON.stringify(copy), sum: summary(), logs: logs }).then(function (r) {
      sending = false;
      if (r && r.gone) { wiped(); return; }
      if (!r || !r.ok) throw new Error("save");
      S.outbox = S.outbox.slice(logs.length); S.synced = true; save(); setSync("ok");
      if (S.rev !== rev) pump();
    }).catch(function () { sending = false; setSync("bad"); setTimeout(pump, 6000); });
  }

  /* 서버에 저장했던 기록이 사라졌다 = 선생님이 지웠다. 이 기기의 기록도 지우고 첫 화면으로 돌아간다. */
  function wiped() {
    var sid = S.sid, sname = S.sname;
    Array.prototype.forEach.call(document.querySelectorAll(".cele, .note, .tour"), function (el) { el.remove(); });
    S = fresh(""); S.sid = sid; S.sname = sname; norm(); save(); dirty = false; syncState = "";
    joinErr = "선생님이 학습 기록을 지웠습니다. 다시 입장하면 처음부터 시작합니다.";
    ui = freshUi(); render(); window.scrollTo(0, 0);
  }

  /* ---------- 화면 전환 ---------- */
  function go(view, cur) {
    if (dirty && view !== "prob") queueSave();
    S.view = view; S.cur = cur || null; save();
    ui = freshUi(); render(); window.scrollTo(0, 0);
    if (view === "map") { var el = app.querySelector(".camp.open"); if (el && el.scrollIntoView) el.scrollIntoView({ block: "center" }); checkNote(); maybeTour(); }
  }

  function bar(back) {
    return '<div class="bar"><div>' + (back ? '<button class="btn small" data-act="map">← 학습 지도</button>' : '<span class="who">' + esc(S.name) + '</span><span class="ses-chip">' + S.ses + "차시</span>") +
      '</div><div class="right"><span class="sync' + (syncState === "bad" ? " bad" : "") + '">' + syncText() + '</span><span class="total">' + total() + "점</span>" +
      (S.view !== "record" ? '<button class="btn small" data-act="record">학습 기록</button>' : "") + "</div></div>";
  }

  /* 문제 그림: lesson.js 의 그래프 설정을 plot.js 로 그린다 */
  function figHtml(fig) { return fig && fig.plot ? '<div class="fig">' + window.PLOT(fig.plot) + "</div>" : ""; }

  /* ====================================================================
     테마: 밤하늘을 나는 산타 썰매. 썰매가 지나는 길은 곡선 y=f(x)이고, 단계를 통과할 때마다
     그 구간의 ‘곡선 아래 넓이’가 색으로 차고(정적분 = 넓이), 그 집 창문에 불이 켜지며 굴뚝에 선물이 놓인다.
     ses = 차시, filled = 색을 채울 구간 수, at = 썰매가 선 집(0 출발 … N 마지막 집)
     ==================================================================== */
  var SK = { X0: 34, X1: 330, G: 156 };
  var STRIP = ["#E8505B", "#2FA36B", "#F2B705", "#5AA9E6"];
  function skX(j, N) { return SK.X0 + (SK.X1 - SK.X0) * j / N; }
  function skY(x) { return 78 - 22 * Math.sin((x - SK.X0) / (SK.X1 - SK.X0) * Math.PI * 1.6) + 10 * Math.cos((x - SK.X0) / 40); }
  function sleighSvg(x, y) {
    return '<g class="sk-sleigh" id="skSleigh" style="transform:translate(' + x.toFixed(1) + "px," + y.toFixed(1) + 'px)"><g class="sk-bob">' +
      /* 순록 */
      '<path class="sk-rein" d="M-2,-6 Q12,-14 22,-9"/>' +
      '<ellipse class="sk-deer" cx="24" cy="-6" rx="9" ry="5"/><path class="sk-leg" d="M18,-2 l-2,7 M22,-2 l0,7 M27,-2 l1,7 M31,-3 l2,7"/>' +
      '<path class="sk-neck" d="M30,-9 L34,-17"/><circle class="sk-deer" cx="35" cy="-19" r="4.2"/><circle class="sk-nose" cx="39.2" cy="-18.4" r="1.9"/>' +
      '<path class="sk-antler" d="M33,-22 l-3,-6 m1.5,3 l-3,0 M36,-22.5 l2,-6 m-1,3 l3,-1"/><circle class="sk-eye" cx="36" cy="-20" r=".8"/>' +
      /* 썰매와 산타 */
      '<circle class="sk-sack" cx="-21" cy="-11" r="7"/>' +
      '<path class="sk-body" d="M-30,-8 L0,-8 Q4,-8 4,-3 L4,0 L-26,0 Q-31,0 -30,-8Z"/><path class="sk-runner" d="M-30,4 L2,4 Q8,4 8,-1"/><path class="sk-strut" d="M-24,0 l0,4 M-6,0 l0,4"/>' +
      '<circle class="sk-coat" cx="-11" cy="-11" r="6"/><circle class="sk-face" cx="-10" cy="-19" r="3.6"/><path class="sk-beard" d="M-13.4,-18 Q-10,-11 -6.6,-18Z"/>' +
      '<path class="sk-hat" d="M-13.8,-21 Q-10,-29 -4,-26 L-6.4,-21.5Z"/><circle class="sk-pom" cx="-4" cy="-26" r="1.6"/></g></g>';
  }
  function houseSvg(x, j, on, base, ci) {
    var y = base || SK.G, gold = ci != null && extraOf(ci).all;
    return starsSvg(ci, x, y - 54) + '<g class="sk-house' + (on ? " on" : "") + (gold ? " gold" : "") + '" data-house="' + j + '"><rect class="sk-chim" x="' + (x + 3) + '" y="' + (y - 33) + '" width="5" height="10"/>' +
      '<path class="sk-wall" d="M' + (x - 11) + "," + y + " L" + (x - 11) + "," + (y - 16) + " L" + (x + 11) + "," + (y - 16) + " L" + (x + 11) + "," + y + 'Z"/>' +
      '<path class="sk-roof" d="M' + (x - 14) + "," + (y - 15) + " L" + x + "," + (y - 29) + " L" + (x + 14) + "," + (y - 15) + 'Z"/>' +
      '<rect class="sk-win" x="' + (x - 4) + '" y="' + (y - 12) + '" width="8" height="7" rx="1"/>' +
      '<g class="sk-gift"><rect x="' + (x + 1.5) + '" y="' + (y - 41) + '" width="8" height="7" rx="1"/><path d="M' + (x + 5.5) + "," + (y - 41) + " l0,7 M" + (x + 1.5) + "," + (y - 37.5) + ' l8,0"/></g></g>';
  }
  function sceneSvg(ses, filled, at) {
    if (ses === 2) return roadSvg(filled);
    var list = inSes(ses), N = list.length, h = "", j, i;
    h += '<rect class="sk-sky" x="0" y="0" width="380" height="196" rx="18"/>';
    [[52, 24], [118, 14], [176, 34], [238, 18], [300, 30], [352, 14], [84, 44], [270, 50]].forEach(function (p, k) { h += '<circle class="sk-star" cx="' + p[0] + '" cy="' + p[1] + '" r="' + (k % 3 ? 1.2 : 1.8) + '"/>'; });
    h += '<circle class="sk-moon" cx="346" cy="40" r="13"/><circle class="sk-sky2" cx="352" cy="35" r="11"/>';
    /* 썰매 길(곡선)과 그 아래 넓이: 구간마다 따로 칠한다 */
    for (j = 0; j < N; j++) {
      var a = skX(j, N), b = skX(j + 1, N), d = "M" + a.toFixed(1) + "," + SK.G;
      for (i = 0; i <= 24; i++) { var x = a + (b - a) * i / 24; d += " L" + x.toFixed(1) + "," + skY(x).toFixed(1); }
      h += '<path class="sk-seg' + (j < filled ? " on" : "") + '" data-seg="' + j + '" style="--c:' + STRIP[j % STRIP.length] + '" d="' + d + " L" + b.toFixed(1) + "," + SK.G + 'Z"/>';
    }
    var path = "";
    for (i = 0; i <= 80; i++) { var xx = SK.X0 + (SK.X1 - SK.X0) * i / 80; path += (i ? " L" : "M") + xx.toFixed(1) + "," + skY(xx).toFixed(1); }
    h += '<path class="sk-path" d="' + path + '"/>';
    h += '<path class="sk-snow" d="M0,' + SK.G + " Q95," + (SK.G - 8) + " 190," + SK.G + " T380," + SK.G + ' L380,184 Q380,196 366,196 L14,196 Q0,196 0,184Z"/>';
    /* 출발: 북극 표지 */
    h += '<g class="sk-pole"><rect x="' + (SK.X0 - 2) + '" y="' + (SK.G - 30) + '" width="4" height="30"/><circle cx="' + SK.X0 + '" cy="' + (SK.G - 32) + '" r="3.2"/></g>';
    for (j = 1; j <= N; j++) {
      h += houseSvg(skX(j, N), j - 1, j <= filled, SK.G, list[j - 1]) +
        '<text class="sk-name' + (j <= filled ? " on" : "") + '" data-name="' + (j - 1) + '" x="' + skX(j, N).toFixed(1) + '" y="' + (SK.G + 22) + '">' + CAMPS[list[j - 1]].name + "</text>";
    }
    h += '<text class="sk-end" x="' + SK.X0 + '" y="' + (SK.G + 22) + '">출발</text>';
    var sx = skX(Math.min(at, N), N);
    h += sleighSvg(sx, skY(sx) - 8);
    return '<svg class="sk" viewBox="0 0 380 196" role="img" aria-label="' + ses + '차시: 산타 썰매가 곡선을 따라 날아가며 단계마다 집에 선물을 배달한다. 지금 ' + filled + " / " + N + '단계">' + h + "</svg>";
  }
  /* ====================================================================
     2차시 테마: 수직선(눈길) 위를 왔다 갔다 하는 썰매. 위에는 속도–시간 그래프가 함께 그려진다.
     앞으로 갈 때는 그래프 위쪽(초록), 뒤로 갈 때는 아래쪽(빨강)이 칠해지고, 루돌프가 몸을 돌리는 순간이 v=0 이다.
     단계마다 집을 한 번 지나쳤다가 돌아와 선물을 놓는다. 화면에 위치와 움직인 거리를 함께 보여 준다.
     LEGS[j] = [출발 위치, 가장 멀리 간 위치, 집 위치] (단계 j 의 길, 시간 j → j+1)
     ==================================================================== */
  var RD = { X0: 40, X1: 350, Y: 148, U: 31, GY: 50, GS: 2.2 }, LEGS = [[0, 5, 4], [4, 1, 2], [2, 9, 8], [8, 5, 6]];
  function rdX(x) { return RD.X0 + RD.U * x; }
  function gX(t) { return RD.X0 + (RD.X1 - RD.X0) * t / LEGS.length; }
  function gY(v) { return RD.GY - v * RD.GS; }
  function sm(u) { return u * u * (3 - 2 * u); }
  /* 시각 t 에서 위치·속도·움직인 거리. 한 단계 안에서 처음·되돌아서는 순간·끝에 속도가 0.
     되돌아오는 길에도 시간의 30% 이상을 주어 그래프의 아래쪽 넓이가 눈에 보이게 한다 */
  function legAt(t) {
    var j = Math.max(0, Math.min(LEGS.length - 1, Math.floor(t))), s = Math.max(0, Math.min(1, t - j)), L = LEGS[j];
    var d1 = Math.abs(L[1] - L[0]), d2 = Math.abs(L[2] - L[1]), s0 = Math.min(0.7, d1 / (d1 + d2)), done = 0, x, v, dist;
    for (var k = 0; k < j; k++) done += Math.abs(LEGS[k][1] - LEGS[k][0]) + Math.abs(LEGS[k][2] - LEGS[k][1]);
    if (s <= s0) { var u = s / s0; x = L[0] + (L[1] - L[0]) * sm(u); v = (L[1] - L[0]) / s0 * 6 * u * (1 - u); dist = done + Math.abs(x - L[0]); }
    else { var w = (s - s0) / (1 - s0); x = L[1] + (L[2] - L[1]) * sm(w); v = (L[2] - L[1]) / (1 - s0) * 6 * w * (1 - w); dist = done + d1 + Math.abs(x - L[1]); }
    return { x: x, v: v, d: dist };
  }
  function fmt1(n) { var r = Math.round(n * 10) / 10; return (Math.abs(r) < 1e-9 ? 0 : r).toString(); }
  /* 그래프 색칠(0 부터 t 까지): 위쪽(앞으로)과 아래쪽(뒤로)을 따로 */
  function rdFill(t) {
    if (t <= 1e-6) return "";
    var n = Math.max(2, Math.round(80 * t)), pos = "M" + gX(0) + "," + RD.GY, neg = pos, i;
    for (i = 0; i <= n; i++) { var tt = t * i / n, v = legAt(tt).v; pos += " L" + gX(tt).toFixed(1) + "," + gY(Math.max(0, v)).toFixed(1); neg += " L" + gX(tt).toFixed(1) + "," + gY(Math.min(0, v)).toFixed(1); }
    var e = " L" + gX(t).toFixed(1) + "," + RD.GY + "Z";
    return '<path class="rd-pos" d="' + pos + e + '"/><path class="rd-neg" d="' + neg + e + '"/>';
  }
  function rdSleigh(t) { var a = legAt(t), dir = a.v < -1e-6 ? -1 : a.v > 1e-6 ? 1 : (t > 0 ? legDir(t) : 1); return { x: rdX(a.x), dir: dir }; }
  /* 멈춰 있을 때(단계 끝)는 그 단계에서 마지막으로 움직인 방향을 본다 */
  function legDir(t) { var j = Math.min(LEGS.length - 1, Math.max(0, Math.ceil(t) - 1)), L = LEGS[j]; return L[2] >= L[1] ? 1 : -1; }
  function rdSleighSvg(t) {
    var p = rdSleigh(t);
    return '<g class="rd-sleigh" id="rdSleigh" transform="translate(' + p.x.toFixed(1) + "," + (RD.Y - 7) + ") scale(" + p.dir + ',1)"><g class="sk-bob">' + sleighSvg(0, 0).replace(/^<g class="sk-sleigh" id="skSleigh" style="[^"]*"><g class="sk-bob">/, "").replace(/<\/g><\/g>$/, "") + "</g></g>";
  }
  function rdStat(t) { var a = legAt(t); return "위치 " + fmt1(a.x) + " · 움직인 거리 " + fmt1(a.d); }
  function roadSvg(filled) {
    var list = inSes(2), N = list.length, t = Math.min(filled, N), h = "", i;
    h += '<rect class="sk-sky" x="0" y="0" width="380" height="196" rx="18"/>';
    [[22, 104], [140, 100], [262, 106], [356, 98], [80, 112]].forEach(function (p, k) { h += '<circle class="sk-star" cx="' + p[0] + '" cy="' + p[1] + '" r="' + (k % 2 ? 1.2 : 1.7) + '"/>'; });
    /* 속도–시간 그래프 */
    h += '<rect class="rd-panel" x="' + (RD.X0 - 26) + '" y="8" width="' + (RD.X1 - RD.X0 + 40) + '" height="86" rx="10"/>';
    for (i = 1; i < N; i++) h += '<line class="rd-sep" x1="' + gX(i) + '" y1="14" x2="' + gX(i) + '" y2="88"/>';
    h += '<g id="rdFill">' + rdFill(t) + "</g>";
    var line = "";
    for (i = 0; i <= 320; i++) { var tt = N * i / 320; line += (i ? " L" : "M") + gX(tt).toFixed(1) + "," + gY(legAt(tt).v).toFixed(1); }
    h += '<path class="rd-curve" d="' + line + '"/>' +
      '<line class="rd-axis" x1="' + RD.X0 + '" y1="' + RD.GY + '" x2="' + (RD.X1 + 8) + '" y2="' + RD.GY + '"/><line class="rd-axis" x1="' + RD.X0 + '" y1="88" x2="' + RD.X0 + '" y2="14"/>' +
      '<text class="rd-ax" x="' + (RD.X1 + 9) + '" y="' + (RD.GY - 4) + '">t</text><text class="rd-ax" x="' + (RD.X0 - 18) + '" y="22">v</text>' +
      '<line class="rd-cursor" id="rdCursor" x1="' + gX(t) + '" y1="14" x2="' + gX(t) + '" y2="88"/>' +
      '<text class="rd-stat" id="rdStat" x="' + (RD.X1 + 6) + '" y="88" text-anchor="end">' + rdStat(t) + "</text>";
    /* 눈길(수직선) */
    h += '<path class="sk-snow" d="M0,' + (RD.Y - 2) + " L380," + (RD.Y - 2) + ' L380,184 Q380,196 366,196 L14,196 Q0,196 0,184Z"/>' +
      '<line class="rd-road" x1="' + (RD.X0 - 16) + '" y1="' + RD.Y + '" x2="' + (RD.X1 + 18) + '" y2="' + RD.Y + '"/>';
    for (i = 0; i <= 10; i++) h += '<line class="rd-tick" x1="' + rdX(i) + '" y1="' + (RD.Y - 3) + '" x2="' + rdX(i) + '" y2="' + (RD.Y + 3) + '"/><text class="rd-num" x="' + rdX(i) + '" y="' + (RD.Y + 14) + '">' + i + "</text>";
    h += '<g class="sk-pole"><rect x="' + (rdX(0) - 2) + '" y="' + (RD.Y - 30) + '" width="4" height="30"/><circle cx="' + rdX(0) + '" cy="' + (RD.Y - 32) + '" r="3.2"/></g>';
    LEGS.forEach(function (L, j) {
      h += houseSvg(rdX(L[2]), j, j < filled, RD.Y, list[j]) + '<text class="sk-name' + (j < filled ? " on" : "") + '" data-name="' + j + '" x="' + rdX(L[2]) + '" y="' + (RD.Y + 28) + '">' + CAMPS[list[j]].name + "</text>";
    });
    h += '<text class="sk-end" x="' + rdX(0) + '" y="' + (RD.Y + 28) + '">출발</text>';
    h += rdSleighSvg(t);
    return '<svg class="sk rd" viewBox="0 0 380 196" role="img" aria-label="2차시: 썰매가 수직선 눈길을 왔다 갔다 하며 선물을 배달한다. 위에는 속도 그래프가 함께 그려진다. 지금 ' + filled + " / " + N + '단계">' + h + "</svg>";
  }
  /* 축하 장면에서 단계 from → to 를 움직여 보인다 */
  function roadPlay(svg, from, to, done) {
    var g = svg.querySelector("#rdSleigh"), fill = svg.querySelector("#rdFill"), cur = svg.querySelector("#rdCursor"), stat = svg.querySelector("#rdStat");
    function draw(t) {
      var p = rdSleigh(t);
      if (g) g.setAttribute("transform", "translate(" + p.x.toFixed(1) + "," + (RD.Y - 7) + ") scale(" + p.dir + ",1)");
      if (fill) fill.innerHTML = rdFill(t);
      if (cur) { cur.setAttribute("x1", gX(t)); cur.setAttribute("x2", gX(t)); }
      if (stat) stat.textContent = rdStat(t);
    }
    if (calm) { draw(to); done(); return; }
    var t0 = 0, DUR = 3600;
    function f(now) {
      if (!svg.isConnected) return;
      if (!t0) t0 = now; var u = Math.min(1, (now - t0) / DUR);
      draw(from + (to - from) * u);
      if (u < 1) requestAnimationFrame(f); else done();
    }
    requestAnimationFrame(f);
  }
  function sleighTo(svg, ses, j) {
    var N = inSes(ses).length, x = skX(Math.min(j, N), N), g = svg && svg.querySelector("#skSleigh");
    if (g) g.style.transform = "translate(" + x.toFixed(1) + "px," + (skY(x) - 8).toFixed(1) + "px)";
  }

  function vIntro() {
    var ses = S.ses || 1, done = S.start ? reached(ses) : 0;
    return '<div class="hero"><div class="hero-top"><p class="kick">미적분Ⅰ · 정적분의 활용</p><h1 class="long">산타의<br><span>정적분 배달</span></h1></div>' +
      '<div class="hero-art">' + sceneSvg(ses, done, done) + "</div>" +
      '<div class="hero-form"><div class="row"><label class="who-f" for="idInput">학번<input id="idInput" inputmode="numeric" pattern="[0-9]*" maxlength="5" placeholder="예: 20101" autocomplete="off" value="' + esc(S.sid || "") + '"' + (joining ? " disabled" : "") + "></label>" +
      '<label class="who-f grow" for="nameInput">이름<input id="nameInput" maxlength="12" placeholder="예: 김하늘" autocomplete="off" autocapitalize="off" value="' + esc(S.sname || "") + '"' + (joining ? " disabled" : "") + "></label></div>" +
      '<div class="ses-pick" role="group" aria-label="차시 고르기">' + SES.map(function (k) {
        return '<button class="btn start ses-btn" data-act="start" data-ses="' + k + '"' + (joining ? " disabled" : "") + "><b>" + k + "차시</b><span>" + SES_NAME[k] + "</span>" +
          (joining && joinSes === k ? "<small>불러오는 중…</small>" : joinForce && joinSes === k ? "<small>이대로 입장</small>" : "") + "</button>";
      }).join("") + "</div>" +
      '<div class="hero-foot"><p class="err" role="status">' + esc(joinErr) + '</p><button class="link" data-act="admin">관리자 모드</button></div></div></div>';
  }

  /* ---------- 밝게 비추는 안내 ---------- */
  var MAP_TOUR = [
    { sel: function () { return app.querySelector(".ses-tabs"); }, text: "1차시와 2차시를 여기서 바꿀 수 있습니다. 1차시를 다 끝내지 않아도 2차시를 할 수 있습니다." },
    { sel: function () { return app.querySelector(".camp.open .camp-body"); }, text: "지금 공부할 단계입니다. 단계마다 먼저 ‘개념 배우기’로 설명을 넘겨 보고, 그다음 문제를 하나 골라 풉니다. 한 문제만 풀어도 다음 단계로 갑니다(8단계는 두 묶음에서 하나씩)." },
    { sel: function () { return app.querySelector(".camp.open .learn-btn"); }, text: "여기를 눌러 시작하세요. 단계를 통과할 때마다 썰매가 다음 집으로 가서 선물을 놓습니다." },
    { sel: function () { return app.querySelector(".bar .right"); }, text: function () { return "틀려도 점수는 깎이지 않습니다. 틀리면 어떤 착각인지 안내가 나오고, 힌트는 버튼을 눌러야 보입니다. 한 줄에서 기회를 다 쓰면 그 문제를 처음부터 다시 풉니다. 내 풀이는 ‘학습 기록’에서 봅니다."; } }
  ];
  var PAD_TOUR = [{ sel: function () { return app.querySelector(".pad"); }, text: "값은 이 숫자판으로 입력합니다. 빈칸을 먼저 누르고, 분수는 4/3, 음수는 −4처럼 누른 뒤 ‘확인’을 누르세요." }];
  function startTour(steps, flag) {
    if (document.querySelector(".tour")) return;
    var i = 0, t = document.createElement("div");
    t.className = "tour"; t.setAttribute("role", "dialog"); t.setAttribute("aria-label", "사용 안내");
    t.innerHTML = '<div class="tour-ring"></div><div class="tour-box"><b class="n"></b><p></p><div class="btns"><button class="skip" data-tour="skip">건너뛰기</button><span><button class="prev" data-tour="prev">이전</button><button class="next" data-tour="next"></button></span></div></div>';
    document.body.appendChild(t);
    var ring = t.querySelector(".tour-ring"), box = t.querySelector(".tour-box");
    function place() {
      var el = steps[i].sel(); if (!el) { step(1); return; }
      var r = el.getBoundingClientRect(), W = window.innerWidth, Hh = window.innerHeight, pad = 6;
      ring.style.left = (r.left - pad) + "px"; ring.style.top = (r.top - pad) + "px"; ring.style.width = (r.width + 2 * pad) + "px"; ring.style.height = (r.height + 2 * pad) + "px";
      var bw = Math.min(460, W - 32), bh = box.offsetHeight, left = Math.max(16, Math.min(r.left, W - bw - 16));
      var top = r.bottom + pad + 14;
      if (top + bh > Hh - 12) top = r.top - pad - 14 - bh;
      if (top < 12) top = Hh - bh - 16;
      box.style.width = bw + "px"; box.style.left = left + "px"; box.style.top = top + "px";
    }
    function show() {
      var el = steps[i].sel(); if (!el) { step(1); return; }
      t.querySelector(".n").textContent = steps.length > 1 ? (i + 1) + " / " + steps.length : "안내";
      t.querySelector("p").textContent = typeof steps[i].text === "function" ? steps[i].text() : steps[i].text;
      t.querySelector(".prev").style.visibility = i ? "visible" : "hidden";
      t.querySelector(".skip").style.visibility = steps.length > 1 && i < steps.length - 1 ? "visible" : "hidden";
      t.querySelector(".next").textContent = i === steps.length - 1 ? (steps.length > 1 ? "시작하기" : "알겠습니다") : "다음";
      if (el.scrollIntoView) el.scrollIntoView({ block: "center", behavior: "auto" });
      place(); setTimeout(place, 60);
      var nb = t.querySelector(".next"); if (nb.focus) nb.focus({ preventScroll: true });
    }
    function done() { window.removeEventListener("resize", place); window.removeEventListener("scroll", place, true); t.remove(); S[flag] = Date.now(); save(); if (S.view === "map") checkNote(); }
    function step(dir) { i += dir; if (i < 0) i = 0; if (i >= steps.length) { done(); return; } show(); }
    t.addEventListener("click", function (e) {
      var b = e.target.closest("[data-tour]"); if (!b) return;
      if (b.dataset.tour === "skip") done(); else step(b.dataset.tour === "prev" ? -1 : 1);
    });
    window.addEventListener("resize", place); window.addEventListener("scroll", place, true);
    show();
  }
  function maybeTour() {
    if (document.querySelector(".tour, .cele, .note")) return;
    if (S.view === "map" && !S.tut) { window.scrollTo(0, 0); startTour(MAP_TOUR, "tut"); }
    else if (S.view === "prob" && !S.tutPad && app.querySelector(".pad")) startTour(PAD_TOUR, "tutPad");
  }

  /* ---------- 학습 지도 ---------- */
  function routeBtn(p, locked) {
    var s = S.probs[p.id], d = s && s.done, going = s && !d && (s.step > 0 || s.miss > 0);
    return '<button class="route' + (d ? " done" : going ? " going" : "") + '" data-prob="' + p.id + '"' + (locked ? " disabled" : "") + "><b>" + esc(p.road) + "</b><span>" +
      (d ? "완료 " + s.score + "점" : going ? "푸는 중 · " + p.pts + "점" : p.pts + "점") + "</span></button>";
  }
  function tierHtml(sg, open) {
    var ok = stageDone(sg);
    return '<div class="tier"><div class="tier-head">' + sg.label + (ok ? '<span class="ok">✓ 완료</span>' : "<span>" + (!open ? "앞 문제를 풀면 열립니다" : sg.list.length > 1 ? "하나 골라 풀기" : "꼭 풀기") + "</span>") +
      '</div><div class="routes">' + sg.list.map(function (p) { return routeBtn(p, !open); }).join("") + "</div></div>";
  }
  function vMap() {
    var ses = S.ses, list = inSes(ses), h = "", cur = -1, last = lastOf(ses), fin = finOf(ses);
    list.forEach(function (ci) { if (unlocked(ci) && !passed(ci) && cur < 0) cur = ci; });
    list.forEach(function (ci, k) {
      var c = CAMPS[ci], open = unlocked(ci), ok = passed(ci), lr = learned(c);
      var cls = ok ? "passed" : open ? (ci === cur ? "open" : "") : "locked";
      var status = ok ? "통과" : open ? (ci === last && probsPassed(ci) ? "마지막 확인" : lr ? "문제 푸는 중" : "개념 배우기") : "잠김";
      h += '<div class="camp ' + cls + '"><div class="alt"><div class="peg">' + (ok ? "✓" : ci + 1) + '</div></div><div class="camp-body">' +
        '<div class="camp-head"><span><span class="nm">' + c.name + '</span><span class="tp">' + c.topic + '</span></span><span class="st">' + status + "</span></div>";
      if (open) {
        h += '<p class="tip">' + c.tip + "</p>";
        if (!lr) {
          h += '<div><button class="btn primary learn-btn" data-learn="' + c.key + '">개념 배우기 (' + LEARN[c.key].length + "장)</button></div>" +
            '<p class="tip">개념을 먼저 넘겨 보면 문제가 열립니다.</p>';
        } else {
          h += '<div class="row-btns"><button class="btn small learn-btn" data-learn="' + c.key + '">개념 다시 보기</button>' +
            (exOpen[ci] ? "" : '<button class="btn small peek" data-ex="' + ci + '">막히면 공식 보기</button>') + "</div>" +
            (exOpen[ci] ? '<div class="ex"><b>공식</b>' + M(c.ex) + "</div>" : "") +
            '<div class="tiers">' + stages(c).map(function (sg, k) { return tierHtml(sg, stageOpen(c, k)); }).join("") + "</div>";
          if (ci === last) {
            var ready = probsPassed(ci), nOk = gateOk(ses);
            h += '<div class="tier"><div class="tier-head">마지막 확인' + (fin.done ? '<span class="ok">✓ 완료</span>' : "<span>" + (ready ? "공책에 적은 핵심 정리를 빈칸에 쓰기" : "위 문제를 모두 풀면 열립니다") + "</span>") + '</div><div class="routes">' +
              '<button class="route' + (fin.done ? " done" : ready ? " going" : "") + '" data-act="final"' + (ready ? "" : " disabled") + "><b>핵심 정리 빈칸</b><span>" + (fin.done ? "통과" : nOk + " / " + list.length) + "</span></button></div></div>";
          }
        }
      }
      h += "</div></div>";
    });
    var other = ses === 1 ? 2 : 1;
    var tabs = '<div class="ses-tabs" role="tablist" aria-label="차시">' + SES.map(function (k) {
      return '<button role="tab" aria-selected="' + (k === ses) + '" class="ses-tab' + (k === ses ? " on" : "") + '" data-ses-go="' + k + '"><b>' + k + "차시</b><span>" + SES_NAME[k] + "</span><small>" + reached(k) + " / " + inSes(k).length + "</small></button>";
    }).join("") + "</div>";
    var top = passed(last) ? '<div class="banner"><b>' + ses + "차시 학습 완료!</b>" + '<button class="btn" data-act="replayFinale">축하 다시 보기</button>' + (passed(lastOf(other)) ? '<button class="btn" data-act="record">학습 기록 보기</button>' : '<button class="btn" data-ses-go="' + other + '">' + other + "차시로 가기</button>") + "</div>" : "";
    var ch = "";
    if (passed(last)) {
      var rem = remaining(ses), all = sesProbs(ses).length;
      ch = '<div class="card challenge"><div class="ch-head"><b>🌟 남은 문제 도전</b><span>' + (all - rem.length) + " / " + all + "문제</span></div>" +
        (rem.length ? '<p class="tip">더 풀 때마다 그 단계의 집 위에 금빛 별이 붙고, 단계의 문제를 다 풀면 집이 금빛으로 바뀝니다. ' + ses + "차시의 문제를 모두 풀면 <b>완전 정복</b>!</p>" +
          '<div class="routes">' + rem.map(function (q) { return '<button class="route" data-prob="' + q.id + '"><b>' + CAMPS[q.camp].name + " · " + esc(q.road) + "</b><span>" + esc(q.short || "") + " · " + q.pts + "점</span></button>"; }).join("") + "</div>" :
          '<p class="tip"><b>' + ses + '차시 완전 정복!</b> 모든 문제를 풀었습니다.</p><div><button class="btn small" data-act="replayMaster">완전 정복 축하 다시 보기</button></div>') + "</div>";
    }
    return bar(false) + tabs + '<div class="map-art">' + sceneSvg(ses, reached(ses), reached(ses)) + "</div>" + top + ch + '<div class="trail">' + h + "</div>";
  }

  /* ---------- 개념 설명 ---------- */
  function vLearn() {
    var c = CAMPS[BYKEY[S.cur]], pages = LEARN[S.cur] || [], k = Math.min(ui.page, pages.length - 1), pg = pages[k], last = k === pages.length - 1;
    var dots = pages.map(function (_, i) { return '<i class="' + (i === k ? "on" : i < k ? "seen" : "") + '"></i>'; }).join("");
    return bar(true) + '<div class="card learn"><div class="learn-head"><p class="kicker">' + c.name + " · " + c.topic + '</p><span class="dots" aria-label="' + (k + 1) + " / " + pages.length + '장">' + dots + "</span></div>" +
      "<h2>" + pg.h + '</h2><div class="learn-body">' + pg.body + "</div>" +
      '<div class="learn-nav"><button class="btn" data-act="lprev"' + (k ? "" : " disabled") + '>← 이전</button>' +
      (last ? '<button class="btn primary" data-act="ldone">' + (learned(c) ? "학습 지도로" : "문제 풀러 가기") + "</button>" : '<button class="btn primary" data-act="lnext">다음 →</button>') + "</div></div>";
  }

  /* ---------- 문제 화면 ---------- */
  /* 소문제마다 색을 달리해 ①②③이 서로 다른 문제로 보이게 한다(진행 막대, 문제 카드, 내 풀이에 같은 색) */
  var SC = ["#7B6AF0", "#F2578E", "#1FA67F", "#E89212", "#3E9BE0", "#B565E0"];
  function sc(k) { return "--sc:" + SC[k % SC.length]; }
  function stripMark(t) { return String(t || "").replace(/^[①-⑩]\s*/, ""); }
  function logHtml(s, markNew, p) {
    return s.log.map(function (l, k) {
      var body = l.k === "m" ? MX(l.v) : l.v, cap = p && p.steps[k] ? '<small class="cap">' + stripMark(p.steps[k].p) + "</small>" : "";
      return '<div class="logline' + (markNew && k === s.log.length - 1 ? " new" : "") + '" style="' + sc(k) + '"><i>' + MARK[k] + "</i><div>" + cap + "<div>" + body + "</div></div></div>";
    }).join("");
  }
  /* 소문제 진행 막대: 지난 소문제는 ✓, 지금 소문제는 크게, 남은 소문제는 흐리게 */
  function stepperHtml(p, s) {
    return '<ol class="stepper" aria-label="소문제 ' + (s.step + 1) + " / " + p.steps.length + '">' + p.steps.map(function (_, k) {
      var cls = k < s.step ? "done" : k === s.step ? "cur" : "todo";
      return '<li class="' + cls + '" style="' + sc(k) + '"><span>' + (cls === "done" ? "✓" : k + 1) + "</span></li>";
    }).join("") + "</ol>";
  }
  /* 틀렸을 때 답을 알려 주는 대신, 스스로 확인할 방법을 묻는다 */
  function askOf(p, k) {
    var step = p.steps[k];
    if (step.ask) return step.ask;
    if (step.t === "choice") return "각 선택지를 문제의 그림과 비교해 보세요. 어느 것이 그림과 맞나요?";
    return "계산을 종이에 한 줄씩 다시 써 보세요. 부호를 확인했나요?";
  }
  function nextHtml(p, s) {
    var c = CAMPS[p.camp], sts = stages(c), k = -1, h = '<div class="done-box"><b>완료 +' + s.score + "점</b>";
    sts.forEach(function (sg, i) { if (k < 0 && !stageDone(sg)) k = i; });
    if (k >= 0) {
      var sg = sts[k];
      h += "<p>다음은 <b>" + sg.label + "</b>입니다. " + (sg.list.length > 1 ? "풀 문제를 하나 고르세요." : "이 문제를 풀면 " + (isLast(p.camp) ? "마지막 확인이 열립니다." : c.name + "를 통과합니다.")) + '</p><div class="routes">' +
        sg.list.map(function (q) { return routeBtn(q, false); }).join("") + "</div>";
    } else if (isLast(p.camp) && !finOf(c.ses).done) {
      h += '<p>문제를 모두 풀었습니다. 이제 마지막 확인에서 단계마다 적어 둔 핵심 정리를 다시 씁니다.</p><div><button class="btn primary" data-act="final">마지막 확인 하기</button></div>';
    } else if (finOf(c.ses).done) {
      var rem = remaining(c.ses);
      h += rem.length ? "<p>🌟 완전 정복까지 <b>" + rem.length + "문제</b> 남았습니다.</p>" + '<div class="routes">' + rem.slice(0, 3).map(function (q) { return routeBtn(q, false); }).join("") + "</div>" :
        "<p><b>" + c.ses + "차시 완전 정복!</b> 모든 문제를 풀었습니다.</p>";
    } else h += "<p>이 단계를 통과했습니다. 남은 문제에도 도전해 볼 수 있습니다.</p>";
    return h + '<div><button class="btn small" data-act="map">학습 지도 보기</button></div></div>';
  }
  function vProb() {
    var p = view(BYID[S.cur]), s = st(p.id), c = CAMPS[p.camp];
    var left = '<div class="card"><div class="meta"><span>' + c.name + " · " + c.topic + " · " + esc(p.road) + "</span>" +
      '<span class="miss">' + (s.miss ? "틀린 횟수 " + s.miss + "회" : "") + "</span></div>" + qHtml(p) + revHtml(p, s.done ? p.steps.length : s.step, ui.fresh) +
      (s.log.length ? '<div class="log"><h3>푼 소문제</h3>' + logHtml(s, ui.fresh, p) + "</div>" : "") + "</div>";
    var right;
    if (s.done) {
      right = nextHtml(p, s);
    } else if (s.fail) {
      var fs = p.steps[s.step];
      right = '<div class="fail-box"><b>기회 ' + lim(fs) + "번을 모두 썼습니다</b><p>괜찮습니다. 아래 내용을 다시 읽고, " + "이 문제를" + " 처음부터 다시 풀어 보세요. 점수는 깎이지 않습니다.</p>" +
        '<div class="hintbox"><b>이 단계의 핵심</b><p>' + c.tip + "</p><p>" + M(c.ex) + "</p><p><b class=\"hl\">막힌 줄의 힌트</b>" + fs.h + "</p></div>" +
        '<div class="row"><button class="btn primary" data-act="restart">처음부터 다시 풀기</button><button class="btn" data-learn="' + c.key + '">개념 다시 보기</button></div></div>';
    } else {
      var step = p.steps[s.step], L = lim(step), dots = "";
      for (var di = 0; di < L; di++) dots += '<i class="' + (di < L - s.tries ? "" : "used") + '"></i>';
      var justMoved = ui.moved && s.step > 0 && !(ui.fb && ui.fb[0] === "no");
      right = '<div class="card now" style="' + sc(s.step) + '">' + stepperHtml(p, s) +
        (justMoved ? '<div class="passbar" role="status"><b>✓ ' + MARK[s.step - 1] + "번 정답!</b> 이제 <b>" + MARK[s.step] + "번 문제</b>입니다.</div>" : "") +
        '<div class="subq' + (justMoved && ui.fresh ? " enter" : "") + '"><div class="subq-head"><span class="subq-n">' + MARK[s.step] + '</span><span class="subq-of">소문제 ' + (s.step + 1) + " / " + p.steps.length + "</span>" +
        '<span class="tries" aria-label="남은 기회 ' + (L - s.tries) + '번">남은 기회 ' + dots + '</span></div><p class="prompt">' + stripMark(step.p) + "</p>";
      if (step.t === "choice") {
        if (!ui.order) ui.order = shuffle(step.o.length);
        right += '<div class="opts">' + ui.order.map(function (i) {
          var w = s.wrong.indexOf(i) >= 0;
          return '<button class="opt' + (step.o[i].indexOf("T:") === 0 ? " t" : "") + (w ? " wrong" : "") + '" data-lockable data-opt="' + i + '"' + (w ? ' data-off="1" disabled' : "") + ">" + optHtml(step.o[i]) + "</button>";
        }).join("") + "</div>";
      } else {
        if (step.show) right += '<div class="formula">' + MX(step.show.replace(/\((가|나|다)\)/g, "\\boxed{\\text{($1)}}")) + "</div>";
        right += '<div class="fields' + (step.show ? " few" : "") + '">' + step.f.map(function (f, i) {
          var cls = ui.ok[i] ? " ok" : ui.no[i] ? " no" : i === ui.active ? " active" : "";
          return '<button class="field' + cls + '" data-field="' + i + '"><span>' + M(f[0] + " =") + '</span><span class="val">' + esc(ui.vals[i] || "") + "</span></button>";
        }).join("") + "</div>" +
          '<div class="pad">' + ["7", "8", "9", "⌫", "4", "5", "6", "-", "1", "2", "3", "/"].map(function (k) {
            return '<button class="key" data-key="' + k + '" aria-label="' + (k === "⌫" ? "지우기" : k === "-" ? "음수 부호" : k === "/" ? "분수 기호" : k) + '">' + (k === "-" ? "−" : k) + "</button>";
          }).join("") + '<button class="key" data-key="0">0</button><button class="key go" data-key="go" data-lockable data-label="확인">확인</button></div>' +
          '<p class="hint">분수는 4/3, 음수는 −4처럼 입력합니다.</p>';
      }
      right += '<p class="fb ' + (ui.fb ? ui.fb[0] : "") + '" role="status">' + (ui.fb ? ui.fb[1] : "") + '</p><p class="wait" data-wait role="status"></p>';
      if (s.hint) right += '<div class="hintbox"><b>다시 생각해 보기</b>' + (s.why ? '<p><b class="hl">방금 답</b>' + s.why + "</p>" : "") + "<p>" + askOf(p, s.step) + "</p>" +
        (s.hintOpen ? '<p><b class="hl">힌트</b>' + step.h + "</p>" : '<p><button class="btn small" data-act="hint">그래도 모르겠으면 힌트 보기</button></p>') + "</div>";
      right += "</div></div>";
    }
    return bar(true) + '<div class="prob">' + left + right + "</div>";
  }

  function vRecord() {
    var sm = summary();
    var h = bar(true) + '<div class="card" style="display:flex;flex-direction:column;gap:14px"><h2>' + esc(S.name) + "의 학습 기록</h2>" +
      '<div class="sum"><div><small>통과한 단계</small><b>' + sm.stage + " / " + CAMPS.length + "</b></div><div><small>총점</small><b>" + sm.score + "점</b></div>" +
      "<div><small>푼 문제</small><b>" + sm.done + "개</b></div><div><small>틀린 횟수</small><b>" + sm.miss + "회</b></div></div>";
    if (!sm.done) h += '<p class="empty">아직 푼 문제가 없습니다. 푼 문제의 풀이가 여기에 한 줄씩 기록됩니다.</p>';
    CAMPS.forEach(function (c) {
      c.probs.forEach(function (bp) {
        var s = S.probs[bp.id]; if (!s || !s.done) return;
        var p = view(bp);
        h += '<div class="rec"><div class="rec-head">' + c.name + " · " + c.topic + " · " + esc(p.road) + "<span>" + s.score + "점 · 틀린 횟수 " + s.miss + "회" + (s.hints ? " · 힌트 " + s.hints + "회" : "") +
          (s.resets ? " · 다시 풀기 " + s.resets + "회" : "") + "</span></div>" + '<div class="q text">' + p.text + "</div>" + (p.fig ? figHtml(p.fig) : "") + revHtml(p, p.steps.length, false) + logHtml(s, false, p) + "</div>";
      });
    });
    return h + "</div>";
  }

  /* ---------- 마지막 확인: 핵심 정리 빈칸 ---------- */
  var BL = ["(가)", "(나)"];
  function vFinal() {
    var f = finOf(), list = inSes(S.ses), h = bar(true) + '<div class="gate"><div class="card"><h2>' + S.ses + '차시 마지막 확인</h2><p class="tip" style="margin-top:8px">단계마다 공책에 적어 둔 핵심 정리를 보고 빈칸을 채우세요. 모두 맞히면 이 차시 학습이 끝납니다.</p></div>';
    for (var li = 0; li < list.length; li++) {
      var ci = list[li];
      var c = CAMPS[ci], n = NOTES[c.key], ok = !!f.ok[c.key], fb = gateFb[c.key], tr = f.tries[c.key] || 0, dots = "";
      for (var di = 0; di < CFG.limN; di++) dots += '<i class="' + (di < CFG.limN - tr ? "" : "used") + '"></i>';
      h += '<div class="card gate-item' + (ok ? " ok" : "") + '"><div class="gate-head"><span>' + c.name + " · " + c.topic + "</span>" +
        (ok ? '<span class="ok">✓ 통과</span>' : '<span class="tries">남은 기회 ' + dots + "</span>") + '</div><div class="formula">' +
        (ok ? n.full : n.quiz).map(function (l) { return "<div>" + l + "</div>"; }).join("") + "</div>";
      if (!ok) {
        h += '<div class="blanks">' + n.blanks.map(function (_, i) {
          var v = (f.vals[c.key] || [])[i] || "";
          return '<label for="bl' + c.key + i + '">' + BL[i] + '<input id="bl' + c.key + i + '" data-blank="' + c.key + ":" + i + '" maxlength="12" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" value="' + esc(v) + '"' +
            (fb && fb.bad && fb.bad[i] ? ' class="no"' : "") + "></label>";
        }).join("") + '<button class="btn primary" data-gate="' + c.key + '" data-lockable data-label="확인">확인</button></div>' +
          '<p class="fb no" role="status">' + (fb ? fb.msg : "") + '</p><p class="wait" data-wait role="status"></p>';
      }
      h += "</div>";
    }
    return h + "</div>";
  }
  function normBlank(v) { return String(v || "").trim().toLowerCase().replace(/[−–—ㅡ]/g, "-").replace(/＋/g, "+").replace(/\s/g, ""); }
  function checkGate(key) {
    if (lockLeft()) return;
    var ses = CAMPS[BYKEY[key]].ses, f = finOf(ses), n = NOTES[key], vals = f.vals[key] || [], bad = [], anyBad = false, empty = false;
    n.blanks.forEach(function (acc, i) { var v = normBlank(vals[i]); if (!v) empty = true; bad[i] = acc.indexOf(v) < 0; if (bad[i]) anyBad = true; });
    if (empty) { gateFb[key] = { msg: "빈칸을 모두 채운 뒤 확인을 누르세요.", bad: [] }; render(); return; }
    if (!anyBad) {
      f.ok[key] = true; delete gateFb[key]; dirty = true;
      if (gateOk(ses) >= inSes(ses).length) {
        f.done = true; if (SES.every(function (k) { return finOf(k).done; })) S.end = Date.now();   /* 시트의 '모두 완료' = 모든 차시를 마친 시각 */
        queueSave({ camp: ses + "차시 마지막 확인", id: "핵심 정리", ver: "", result: "통과", score: 0, miss: f.miss, work: "" });
        var mast = mastered(ses) && !S.cele["m:" + ses]; if (mast) S.cele["m:" + ses] = Date.now();
        render(); setTimeout(function () { finale(ses, mast); }, calm ? 0 : 400); return;
      }
      save(); render(); return;
    }
    f.miss++; f.tries[key] = (f.tries[key] || 0) + 1; dirty = true; startLock();
    f.msk = f.msk || {}; f.msk[key] = (f.msk[key] || 0) + 1;
    if (f.tries[key] >= CFG.limN) {
      f.tries[key] = 0; f.vals[key] = []; delete gateFb[key]; save(); render();
      showNote(BYKEY[key], true); return;
    }
    gateFb[key] = { msg: "틀렸습니다. 공책에서 ‘" + CAMPS[BYKEY[key]].name + "’ 정리를 찾아 다시 써 보세요.", bad: bad };
    save(); render();
  }

  /* ---------- 핵심 정리 팝업 ---------- */
  function checkNote() {
    if (document.querySelector(".note, .cele")) return;
    var list = inSes(S.ses);
    for (var i = 0; i < list.length; i++) if (probsPassed(list[i]) && !S.note[list[i]]) { showNote(list[i], false); return; }
  }
  function showNote(ci, review) {
    var old = document.querySelector(".note"); if (old) old.remove();
    var c = CAMPS[ci], n = NOTES[c.key], d = document.createElement("div");
    d.className = "note"; d.setAttribute("role", "dialog"); d.setAttribute("aria-label", c.name + " 핵심 정리");
    d.innerHTML = '<div class="note-in"><p class="kicker">' + c.name + " · " + c.topic + "</p><h2>" + (review ? "다시 읽고 적어 두세요" : "핵심 정리") + '</h2><p class="say">' + n.say + "</p>" +
      '<div class="formula">' + n.full.map(function (l) { return "<div>" + l.replace(/\\boxed\{((?:[^{}]|\{[^{}]*\})*)\}/g, "$1") + "</div>"; }).join("") + "</div>" +
      '<p class="memo">' + (review ? "기회를 모두 썼습니다. 이 내용을 공책에 적은 뒤 닫고, 이 단계의 빈칸을 처음부터 다시 쓰세요." :
        "<b>지금 공책에 그대로 적어 두세요.</b> 마지막 확인에서 이 내용을 다시 묻습니다.") + "</p>" +
      '<label class="chk" for="noteChk"><input type="checkbox" id="noteChk"> 공책에 적었습니다</label>' +
      '<div><button class="btn primary" id="noteClose" disabled>닫기</button></div></div>';
    document.body.appendChild(d);
    var chk = d.querySelector("#noteChk"), btn = d.querySelector("#noteClose");
    chk.addEventListener("change", function () { btn.disabled = !chk.checked; });
    btn.addEventListener("click", function () {
      d.remove();
      if (!review) { S.note[ci] = Date.now(); dirty = true; save(); checkNote(); maybeTour(); }
    });
    typeset(d);
  }

  /* ====================================================================
     관리자 모드: 학급별·단계별 통과율, 학생 명단, 오개념 유형, 문항별 오답률
     ==================================================================== */
  /* 관리자 표의 칸: 차시마다 단계들과 그 차시의 마지막 확인 */
  var STAGES = [];
  SES.forEach(function (k) {
    inSes(k).forEach(function (ci) { STAGES.push({ name: CAMPS[ci].name, sub: CAMPS[ci].topic, ses: k, get: function (s) { return (s.c || [])[ci]; } }); });
    STAGES.push({ name: k + "차시 확인", sub: "핵심 정리 빈칸", ses: k, get: function (s) { return (s.f || {})[k]; } });
    STAGES.push({ name: k + "차시 완전 정복", sub: "모든 문제", ses: k, get: function (s) { return sesProbs(k).every(function (p) { return s.it && s.it[p.id] && s.it[p.id][0]; }) ? 1 : 0; } });
  });
  function classOf(sid) {
    sid = String(sid || "").replace(/\D/g, "");
    if (sid.length >= 5) return { key: sid.slice(0, 3), label: sid.charAt(0) + "학년 " + parseInt(sid.slice(1, 3), 10) + "반" };
    return { key: "zzz", label: "학급 미확인" };
  }
  function sampleData() {
    var out = [], fam = "김이박최정강조윤장임", giv = ["하늘", "바다", "서준", "지우", "도윤", "서연", "민준", "하은", "예준", "수아"], tags = Object.keys(MIS);
    for (var k = 1; k <= 3; k++) for (var n = 1; n <= 9; n++) {
      /* 차시마다 몇 단계까지 갔는지(0~4, 5면 마지막 확인까지) */
      var R = { 1: (n * 7 + k * 3) % 6, 2: (n * 5 + k) % 6 }, c = CAMPS.map(function () { return 0; }), f = {}, it = {}, g = {}, ans = {};
      SES.forEach(function (sk) { var a = inSes(sk); a.forEach(function (ci, j) { if (j < R[sk]) c[ci] = 1; }); f[sk] = R[sk] >= a.length + 1 ? 1 : 0; });
      CAMPS.forEach(function (cp, ci) {
        var j = inSes(cp.ses).indexOf(ci), reach = j < R[cp.ses] ? ci + 1 : ci, fin = f[cp.ses];
        if (j > R[cp.ses]) return;
        cp.probs.forEach(function (q, qi) {
          if ((qi + n) % 2) return;
          var m = (n * (qi + 2) + k + ci * 3) % 4, ms = [], wo = {}, tg = {}, steps = view(q, 0).steps;
          if (m) {
            var sk = (n + ci) % steps.length; ms[sk] = m;
            if (steps[sk].t === "choice") wo[sk + ":" + (1 + (n + ci) % 3)] = m;
            tg[tags[(n + qi + ci * 2) % 6]] = m;
          }
          it[q.id] = [ci < reach ? 1 : 0, m, ms, wo, tg];
          var att = [];
          steps.forEach(function (stp, kk) {
            if (m && kk === ms.indexOf(m)) {
              if (stp.t === "choice") att.push({ k: kk, o: 1 + (n + ci) % 3 });
              else att.push({ k: kk, v: stp.f.map(function (f) { var t = Object.keys(f[2] || {}); return t.length ? t[0] : String((parse(f[1]) || [1])[0] + 1); }) });
            }
            if (ci < reach) att.push(stp.t === "choice" ? { k: kk, o: 0, ok: 1 } : { k: kk, v: stp.f.map(function (f) { return f[1]; }), ok: 1 });
          });
          ans[q.id] = { d: ci < reach ? 1 : 0, v: q.variants ? 0 : null, a: att };
        });
        if (fin) g[cp.key] = [1, (n + ci) % 3];
      });
      out.push({ sid: "2" + ("0" + k).slice(-2) + ("0" + n).slice(-2), name: fam.charAt((n + k) % 10) + giv[(n * k) % 10], c: c, f: f, score: (R[1] + R[2]) * 20 + n, pos: "", it: it, g: g, ans: ans });
    }
    return out;
  }
  function vAdmin() {
    var h = '<div class="bar"><button class="btn small" data-act="adminExit">← 첫 화면</button></div><div class="card admin"><h2>관리자 모드</h2>';
    if (!adm.data) {
      return h + '<p class="note-line">' + (HAS ? "‘설정’ 시트의 관리자 비밀번호를 입력하세요." : "아직 서버 주소(config.js)가 설정되지 않았습니다. 아무 비밀번호나 넣으면 예시 데이터가 나옵니다.") + "</p>" +
        '<div class="row"><input type="password" id="adminPw" autocomplete="off" placeholder="비밀번호"' + (adm.busy ? " disabled" : "") + ">" +
        '<button class="btn primary" data-act="adminLogin"' + (adm.busy ? " disabled" : "") + ">" + (adm.busy ? "확인 중…" : "들어가기") + "</button></div>" +
        '<p class="err" role="status">' + esc(adm.err) + "</p></div>";
    }
    var groups = {}, keys = [];
    adm.data.forEach(function (s) { var g = classOf(s.sid); if (!groups[g.key]) { groups[g.key] = { label: g.label, list: [] }; keys.push(g.key); } groups[g.key].list.push(s); });
    keys.sort();
    function cells(list) {
      return STAGES.map(function (sg) {
        var n = list.filter(function (s) { return sg.get(s); }).length, pct = list.length ? Math.round(n * 100 / list.length) : 0;
        return '<td style="background:color-mix(in srgb, var(--accent) ' + Math.round(pct * 0.5) + '%, transparent)"><b>' + pct + "%</b><small>" + n + " / " + list.length + "</small></td>";
      }).join("");
    }
    h += '<p class="note-line">' + (HAS ? "" : "<b>예시 데이터</b> · ") + "입장한 학생 " + adm.data.length + "명 기준 · 각 칸은 그 단계를 통과한 학생의 비율입니다. 학급 이름을 누르면 그 학급의 명단과 통계만 봅니다.</p>" +
      '<div class="row"><button class="btn small" data-act="adminRefresh"' + (adm.busy ? " disabled" : "") + ">" + (adm.busy ? "불러오는 중…" : "새로 고침") + '</button><button class="btn small danger" data-act="adminDelAll"' + (adm.busy || !adm.data.length ? " disabled" : "") + '>전체 학생 삭제</button>' +
      '<span class="err">' + esc(adm.err) + '</span><span class="okmsg" role="status">' + esc(adm.msg) + "</span></div>" +
      '<div class="tbl-wrap"><table class="rate"><thead><tr><th>학급</th><th>인원</th>' + STAGES.map(function (sg) { return "<th>" + sg.name + "<small>" + sg.sub + "</small></th>"; }).join("") + "</tr></thead><tbody>" +
      keys.map(function (k) { var g = groups[k]; return '<tr' + (adm.open === k ? ' class="sel"' : "") + '><th><button data-cls="' + k + '">' + g.label + "</button></th><td>" + g.list.length + "</td>" + cells(g.list) + "</tr>"; }).join("") +
      '<tr class="tot"><th>전체</th><td>' + adm.data.length + "</td>" + cells(adm.data) + "</tr></tbody></table></div>";
    if (!adm.data.length) h += '<p class="note-line">아직 입장한 학생이 없습니다.</p>';
    var scoped = adm.open && groups[adm.open] ? groups[adm.open] : null, scopeList = scoped ? scoped.list : adm.data, scopeName = scoped ? scoped.label : "전체";
    if (scoped) {
      var list = scoped.list.slice().sort(function (a, b) { return String(a.sid).localeCompare(String(b.sid)); });
      h += "<h2>" + scoped.label + ' 명단</h2><div class="tbl-wrap"><table class="list"><thead><tr><th>선택</th><th>학번</th><th>이름</th><th>통과한 단계</th><th>푼 문제</th><th>총점</th><th>첫 시도 정답률</th><th>자주 보인 오개념</th><th>답안</th></tr></thead><tbody>' +
        list.map(function (s) {
          var last = "아직 없음"; STAGES.forEach(function (sg) { if (sg.get(s)) last = sg.name; });
          var cnt = STAGES.filter(function (sg) { return sg.get(s); }).length, who = s.sid + " " + s.name, tg = tagsOf(s), top = Object.keys(tg).sort(function (a, b) { return tg[b] - tg[a]; }).slice(0, 2);
          return "<tr" + (adm.stu === who ? ' class="sel"' : "") + "><td><input type=\"checkbox\" class=\"pickbox\" id=\"pick" + esc(s.sid) + '" data-sel="' + esc(who) + '" aria-label="' + esc(who) + ' 선택"' + (adm.sel[who] ? " checked" : "") + "></td><td>" + esc(s.sid) + "</td><td>" + esc(s.name) + "</td><td>" + cnt + " / " + STAGES.length + " · " + last + "</td><td>" + Object.keys(s.it || {}).filter(function (id) { return BYID[id] && s.it[id][0]; }).length + " / " + Object.keys(BYID).length + "</td><td>" + (Number(s.score) || 0) + "</td><td>" + ftPct(s) + "</td><td>" +
            (top.length ? top.map(function (t) { return '<span class="tag">' + esc(MIS[t] || t) + " " + tg[t] + "</span>"; }).join(" ") : "—") + "</td>" +
            '<td><button class="btn small" data-stu="' + esc(who) + '">' + (adm.stu === who ? "닫기" : "답안 보기") + "</button></td></tr>";
        }).join("") + "</tbody></table></div>";
      var nSel = list.filter(function (s) { return adm.sel[s.sid + " " + s.name]; }).length;
      h += '<div class="row"><button class="btn small danger" data-act="adminDelSel"' + (nSel && !adm.busy ? "" : " disabled") + ">선택 학생 삭제" + (nSel ? " (" + nSel + "명)" : "") + '</button><span class="note-line">삭제하면 그 학생의 학습기록과 풀이기록이 시트에서 지워지고, 다음에 입장할 때 처음부터 시작합니다.</span></div>';
      var me = adm.stu && list.filter(function (x) { return x.sid + " " + x.name === adm.stu; })[0];
      if (me) h += ansHtml(me);
    }
    return h + misHtml(scopeList, scopeName) + itemsHtml(scopeList, scopeName) + "</div>";
  }
  /* 한 학생의 답안지: 문제마다 소문제별로 낸 답을 순서대로(틀린 답 ✗, 맞은 답 ✓). 틀린 답에는 어떤 착각인지 붙인다. */
  function ansHtml(stu) {
    var A = stu.ans, h = '<div id="ansPanel" class="ans"><h2>' + esc(stu.sid + " " + stu.name) + " · 답안</h2>";
    if (!A) return h + '<p class="note-line">답안을 보려면 앱스크립트(Code.gs)를 새 버전으로 다시 배포하세요.</p></div>';
    var any = false;
    CAMPS.forEach(function (c) {
      c.probs.forEach(function (bp) {
        var a = A[bp.id]; if (!a) return; any = true;
        var ans = a.a || [], p0 = view(bp, ans.length && ans[0].ver != null ? ans[0].ver : a.v), body = "", lastK = -1, lastVer = null;
        ans.forEach(function (e) {
          if (e.r) {
            var nv = bp.variants && e.ver != null && e.ver !== lastVer;
            body += '<div class="ans-reset">기회를 다 써서 처음부터 다시 풀었습니다' + (nv ? " · 숫자가 바뀐 문제:" : "") + "</div>" + (nv ? '<div class="q text">' + view(bp, e.ver).text + "</div>" : "");
            lastK = -1; return;
          }
          var p = view(bp, e.ver != null ? e.ver : a.v), step = p.steps[e.k]; if (!step) return;
          if (e.k !== lastK || e.ver !== lastVer) body += '<div class="ans-q" style="' + sc(e.k) + '"><i>' + MARK[e.k] + "</i><span>" + stripMark(step.p) + "</span></div>";
          lastK = e.k; lastVer = e.ver;
          var line, tag = "";
          if (e.o != null) {
            line = step.o[e.o] != null ? optHtml(step.o[e.o]) : "?";
            if (!e.ok && step.tg && step.tg[e.o]) tag = step.tg[e.o];
          } else {
            line = step.f.map(function (f, i) {
              var v = (e.v || [])[i], good = same(v, f[1]), tr = f[2] || {};
              if (!good && !tag) Object.keys(tr).forEach(function (key) { if (!tag && same(v, key)) tag = tr[key][0]; });
              return '<span class="mpc ' + (good ? "" : "bad") + '">' + M(f[0] + "=" + (parse(v) ? texNum(v) : "\\text{" + esc(v || "?") + "}")) + "</span>";
            }).join(" &nbsp; ");
          }
          body += '<div class="ans-a ' + (e.ok ? "ok" : "no") + '"><b>' + (e.ok ? "✓" : "✗") + "</b><div>" + line + (tag ? ' <span class="tag">' + esc(MIS[tag] || tag) + "</span>" : "") + "</div></div>";
        });
        if (!ans.length && a.l) a.l.forEach(function (v, k) { body += '<div class="ans-a ok"><b>✓</b><div>' + MARK[k] + " " + MX(v) + "</div></div>"; });
        var wrong = ans.filter(function (e) { return !e.ok && !e.r; }).length;
        h += '<details class="ans-card"' + (wrong ? " open" : "") + "><summary><b>" + c.name + " · " + esc(bp.road) + '</b><span class="badge' + (a.d ? " ok" : "") + '">' + (a.d ? "완료" : "푸는 중") + "</span>" +
          (wrong ? '<span class="badge">틀린 답 ' + wrong + "번</span>" : "") + (bp.variants ? "<small>숫자 " + ((a.v || 0) + 1) + "번</small>" : "") + "</summary>" +
          '<div class="q text">' + p0.text + "</div>" + (body || '<p class="note-line">아직 낸 답이 없습니다.</p>') + "</details>";
      });
    });
    if (!any) h += '<p class="note-line">아직 푼 문제가 없습니다.</p>';
    return h + '<p class="note-line">틀린 답이 있는 문제는 펼쳐서 보여 줍니다. 문제 이름을 누르면 접거나 펼칩니다.</p></div>';
  }
  /* 학생 한 명의 소문제별 첫 시도: {문제: [1(맞음)|0(틀림), …]} . 다시 풀기 뒤의 시도는 세지 않는다 */
  function firstTries(stu) {
    var out = {}, A = stu.ans || {};
    Object.keys(A).forEach(function (id) {
      var seen = {}, r = [];
      (A[id].a || []).forEach(function (e) { if (e.r || e.k == null || seen[e.k]) return; seen[e.k] = 1; r[e.k] = e.ok ? 1 : 0; });
      out[id] = r;
    });
    return out;
  }
  function ftPct(stu) {
    var ok = 0, n = 0, ft = firstTries(stu);
    Object.keys(ft).forEach(function (id) { ft[id].forEach(function (v) { if (v != null) { n++; ok += v; } }); });
    return n ? '<span class="pctx"><b>' + Math.round(ok * 100 / n) + "%</b><small>(" + ok + "/" + n + ")</small></span>" : "—";
  }
  function tagsOf(s) {
    var o = {};
    Object.keys(s.it || {}).forEach(function (id) { var tg = s.it[id][4] || {}; Object.keys(tg).forEach(function (t) { o[t] = (o[t] || 0) + (Number(tg[t]) || 0); }); });
    return o;
  }
  /* 오개념 유형: 학생이 고른 오답·입력한 오답을 미리 정해 둔 착각 유형으로 모은다 */
  function misHtml(list, scope) {
    var rows = Object.keys(MIS).map(function (t) {
      var r = { t: t, n: 0, cnt: 0, items: {} };
      list.forEach(function (s) {
        var hit = 0;
        Object.keys(s.it || {}).forEach(function (id) { var v = (s.it[id][4] || {})[t]; if (v) { hit += v; r.items[id] = (r.items[id] || 0) + v; } });
        if (hit) { r.n++; r.cnt += hit; }
      });
      return r;
    }).filter(function (r) { return r.n; }).sort(function (a, b) { return b.n - a.n || b.cnt - a.cnt; });
    var h = "<h2>오개념 유형 <small>" + esc(scope) + "</small></h2>";
    if (!rows.length) return h + '<p class="note-line">아직 기록된 오개념이 없습니다.</p>';
    return h + '<p class="note-line">학생이 고르거나 입력한 오답을 착각의 종류별로 모았습니다. 찍어서 고른 오답도 섞여 있으니 문항별 첫 시도 정답률과 함께 보세요. ‘학생 수’는 그 착각을 한 번이라도 보인 학생 수입니다. 다음 시간 정리할 때 위쪽부터 다루세요.</p>' +
      '<div class="tbl-wrap"><table class="list items"><thead><tr><th>오개념</th><th>학생 수</th><th>횟수</th><th>많이 나온 문제</th></tr></thead><tbody>' +
      rows.map(function (r) {
        var pct = list.length ? Math.round(r.n * 100 / list.length) : 0;
        var top = Object.keys(r.items).sort(function (a, b) { return r.items[b] - r.items[a]; }).slice(0, 3).map(function (id) { var q = BYID[id]; return q ? CAMPS[q.camp].name + " · " + esc(q.road) + " <small>" + r.items[id] + "회</small>" : id; }).join("<br>");
        return "<tr><th>" + esc(MIS[r.t]) + '</th><td><span class="pctx"><span class="meter"><i style="width:' + pct + '%"></i></span><b>' + r.n + "명</b><small>" + pct + "%</small></span></td><td>" + r.cnt + "회</td><td>" + top + "</td></tr>";
      }).join("") + "</tbody></table></div>";
  }
  /* 문항별 오답률: 도전한 학생 가운데 한 번이라도 틀린 학생의 비율. 판본(숫자)은 합쳐서 센다. */
  function itemStats(list) {
    var rows = [];
    CAMPS.forEach(function (c) {
      c.probs.forEach(function (bp) {
        var p = view(bp, 0), r = { label: c.name + " · " + bp.road, q: p, n: 0, done: 0, bad: 0, miss: 0, steps: p.steps.map(function () { return 0; }), opts: {}, ft: p.steps.map(function () { return [0, 0]; }) };
        list.forEach(function (s) {
          var f1 = firstTries(s)[p.id]; if (f1) f1.forEach(function (v, k) { if (v != null && r.ft[k]) { r.ft[k][1]++; r.ft[k][0] += v; } });
          var v = s.it && s.it[p.id]; if (!v) return;
          r.n++; if (v[0]) r.done++; if (v[1] > 0) r.bad++; r.miss += v[1] || 0;
          (v[2] || []).forEach(function (m, k) { if (m && k < r.steps.length) r.steps[k] += m; });
          Object.keys(v[3] || {}).forEach(function (key) { r.opts[key] = (r.opts[key] || 0) + v[3][key]; });
        });
        rows.push(r);
      });
    });
    CAMPS.forEach(function (c) {
      var r = { label: "마지막 확인 · " + c.name, gate: c.key, n: 0, done: 0, bad: 0, miss: 0, steps: [], opts: {} };
      list.forEach(function (s) { var v = s.g && s.g[c.key]; if (!v) return; r.n++; if (v[0]) r.done++; if (v[1] > 0) r.bad++; r.miss += v[1] || 0; });
      rows.push(r);
    });
    return rows;
  }
  /* 소문제별 첫 시도 정답률. 50% 미만은 빨갛게(찍어서 통과했거나 아직 모르는 학생이 많다) */
  function ftCell(r) {
    if (!r.ft || !r.ft.some(function (x) { return x[1]; })) return "—";
    return r.ft.map(function (x, k) { if (!x[1]) return ""; var pc = Math.round(x[0] * 100 / x[1]); return '<span class="ft' + (pc < 50 ? " hot" : "") + '">' + MARK[k] + " " + pc + "%</span>"; }).join("");
  }
  function itemsHtml(list, scope) {
    var rows = itemStats(list).filter(function (r) { return r.n > 0; });
    var h = "<h2>문항별 오답률 <small>" + esc(scope) + "</small></h2>";
    if (!rows.length) return h + '<p class="note-line">아직 문제를 푼 기록이 없습니다.</p>';
    if (adm.byBad) rows.sort(function (a, b) { return b.bad / b.n - a.bad / a.n || b.miss - a.miss; });
    return h + '<div class="row"><p class="note-line">오답률은 그 문제에 도전한 학생 가운데 한 번이라도 틀린 학생의 비율입니다. 첫 시도 정답률은 소문제마다 처음 낸 답이 맞은 비율로, 50% 미만은 빨갛게 표시합니다(찍어서 통과한 학생이 섞여 있을 수 있는 곳). 학생마다 숫자가 다른 문제는 모두 합쳐 셉니다(선택지 내용은 첫 번째 판본 기준).</p>' +
      '<button class="btn small" data-act="adminSort">' + (adm.byBad ? "학습 순서로 보기" : "오답률 높은 순으로 보기") + "</button></div>" +
      '<div class="tbl-wrap"><table class="list items"><thead><tr><th>문항</th><th>문제</th><th>도전</th><th>오답률</th><th>첫 시도 정답률</th><th>평균 오답</th><th>많이 틀린 줄</th><th>가장 많이 고른 오답</th></tr></thead><tbody>' +
      rows.map(function (r) {
        var pct = Math.round(r.bad * 100 / r.n), top = "", maxS = Math.max.apply(null, r.steps.concat([0]));
        var stepTxt = r.q && r.q.steps.length > 1 ? r.steps.map(function (m, k) { return '<span class="ft' + (m && m === maxS ? " hot" : "") + '">' + MARK[k] + " " + m + "</span>"; }).join("") : "";
        var best = null; Object.keys(r.opts).forEach(function (key) { if (!best || r.opts[key] > r.opts[best]) best = key; });
        if (best && r.q) { var kv = best.split(":"), stp = r.q.steps[+kv[0]]; if (stp && stp.o && stp.o[+kv[1]]) top = '<span class="pick">' + MARK[+kv[0]] + " " + optHtml(stp.o[+kv[1]]) + "</span> <small>" + r.opts[best] + "회</small>"; }
        return "<tr><th>" + esc(r.label) + '</th><td class="qcell">' + (r.q ? esc(r.q.short || "") : "핵심 정리 빈칸") + "</td><td>" + r.n + "명</td>" +
          '<td><span class="pctx"><span class="meter"><i style="width:' + pct + '%"></i></span><b>' + pct + "%</b><small>(" + r.bad + "/" + r.n + ")</small></span></td><td>" + ftCell(r) + "</td><td>" + (r.miss / r.n).toFixed(1) + "회</td><td>" + stepTxt + "</td><td>" + top + "</td></tr>";
      }).join("") + "</tbody></table></div>";
  }

  /* 삭제는 되돌릴 수 없으므로 한 번 더 확인받는다 */
  function confirmDelete(names, all) {
    var d = document.createElement("div");
    d.className = "note"; d.setAttribute("role", "dialog"); d.setAttribute("aria-label", "삭제 확인");
    d.innerHTML = '<div class="note-in danger"><p class="kicker">되돌릴 수 없습니다</p><h2>' + (all ? "전체 학생 " + adm.data.length + "명을 삭제할까요?" : "선택한 학생 " + names.length + "명을 삭제할까요?") + "</h2>" +
      '<p class="say">' + (all ? "모든 학생의 학습기록과 풀이기록이 시트에서 지워집니다." : esc(names.join(", "))) + "</p>" +
      '<p class="memo">삭제된 학생은 다음에 입장할 때 처음부터 다시 시작합니다.</p>' +
      '<label class="chk" for="delChk"><input type="checkbox" id="delChk"> 되돌릴 수 없음을 확인했습니다</label>' +
      '<div class="row"><button class="btn danger solid" id="delGo" disabled>삭제</button><button class="btn" id="delNo">취소</button></div></div>';
    document.body.appendChild(d);
    var chk = d.querySelector("#delChk"), btn = d.querySelector("#delGo");
    chk.addEventListener("change", function () { btn.disabled = !chk.checked; });
    d.querySelector("#delNo").addEventListener("click", function () { d.remove(); });
    btn.addEventListener("click", function () { d.remove(); adminDelete(names, all); });
  }
  function adminDelete(names, all) {
    adm.busy = true; adm.err = ""; adm.msg = ""; render();
    var req;
    if (HAS) req = call("apiAdminDelete", { pw: adm.pw, all: !!all, who: names });
    else {                                               /* 서버 연결 전: 예시 데이터에서만 지운다 */
      var keep = all ? [] : adm.data.filter(function (s) { return names.indexOf(s.sid + " " + s.name) < 0; });
      req = Promise.resolve({ ok: true, removed: adm.data.length - keep.length, students: keep });
    }
    req.then(function (r) {
      adm.busy = false;
      if (!r || !r.ok) { adm.err = (r && r.error) || "삭제하지 못했습니다."; render(); return; }
      adm.data = r.students || []; adm.sel = {};
      adm.msg = r.removed + "명을 삭제했습니다."; render();
    }).catch(function () { adm.busy = false; adm.err = "접속하지 못했습니다. 삭제되지 않았을 수 있으니 새로 고침으로 확인하세요."; render(); });
  }
  function adminLoad(pw) {
    adm.busy = true; adm.err = ""; render();
    var req = HAS ? call("apiAdmin", pw) : Promise.resolve({ ok: true, students: sampleData() });
    req.then(function (r) {
      adm.busy = false;
      if (!r || !r.ok) { adm.err = (r && r.error) || "불러오지 못했습니다."; if (!adm.data) adm.pw = ""; render(); return; }
      adm.pw = pw; adm.data = r.students || []; adm.sel = {}; adm.msg = ""; render();
    }).catch(function () { adm.busy = false; adm.err = "접속하지 못했습니다. 인터넷 연결을 확인하세요."; render(); });
  }

  function render() {
    var wide = (S.view === "prob" && BYID[S.cur]) || S.view === "admin";
    app.className = "wrap" + (wide ? " wide" : "");
    app.classList.toggle("intro-view", S.view === "intro");
    if (S.view === "learn" && !LEARN[S.cur]) S.view = "map";
    app.innerHTML = S.view === "admin" ? vAdmin() : S.view === "map" ? vMap() : S.view === "learn" ? vLearn() : S.view === "final" ? vFinal() : S.view === "prob" && BYID[S.cur] ? vProb() : S.view === "record" ? vRecord() : vIntro();
    typeset(); applyLock();
    if (S.view === "prob") ui.fresh = false;                                  /* 들어오는 움직임은 한 번만(숫자를 누를 때마다 다시 움직이지 않게) */
    if (S.view === "prob" && !S.tutPad && app.querySelector(".pad")) setTimeout(maybeTour, 250);
  }

  /* ---------- 축하 장면 ---------- */
  function confetti(canvas, amount) {
    var ctx = canvas.getContext("2d"), dpr = Math.min(window.devicePixelRatio || 1, 2), W, H, t0 = 0, parts = [];
    function size() { W = canvas.clientWidth; H = canvas.clientHeight; canvas.width = W * dpr; canvas.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); }
    size();
    var cols = ["#E8505B", "#2FA36B", "#F2B705", "#FFFFFF", "#5AA9E6", "#FFFFFF"];
    for (var i = 0; i < amount; i++) parts.push({ x: W / 2 + (Math.random() - .5) * W * .5, y: H * .45, vx: (Math.random() - .5) * 13, vy: -6 - Math.random() * 11,
      s: 6 + Math.random() * 7, r: Math.random() * 6, vr: (Math.random() - .5) * .4, c: cols[i % cols.length] });
    function frame(t) {
      if (!canvas.isConnected) return;
      if (!t0) t0 = t; var el = t - t0;
      ctx.clearRect(0, 0, W, H);
      parts.forEach(function (p) {
        p.vy += .32; p.vx *= .99; p.x += p.vx; p.y += p.vy; p.r += p.vr;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.globalAlpha = Math.max(0, 1 - el / 3200);
        ctx.fillStyle = p.c; ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); ctx.restore();
      });
      if (el < 3200) requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }
  /* kind: "start" 또는 통과한 단계 번호 */
  function celebrate(kind) {
    var old = document.querySelector(".cele"); if (old) old.remove();
    var start = kind === "start", ci = start ? -1 : kind, c = start ? null : CAMPS[ci], ses = start ? S.ses : c.ses, list = inSes(ses), N = list.length;
    /* 차시의 마지막 단계는 마지막 확인 뒤 finale() 가 축하하므로 여기서는 출발과 중간 단계만 다룬다 */
    var j = start ? 0 : list.indexOf(ci), from = start ? 0 : j, to = start ? 0 : j + 1;
    var title = start ? ses + "차시 출발!" : c.name + " 배달 완료!";
    var sub = start ? N + "단계를 지나 마지막 집까지 선물을 배달해 봅시다. 단계마다 개념을 먼저 보고 문제를 풉니다." : "다음은 ‘" + CAMPS[list[j + 1]].topic + "’입니다.";
    var d = document.createElement("div");
    d.className = "cele"; d.setAttribute("role", "dialog"); d.setAttribute("aria-label", title);
    d.innerHTML = "<canvas></canvas><div class=\"cele-in\">" + sceneSvg(ses, from, from) +
      '<p class="kicker">' + esc(S.name) + "</p><h2>" + title + '</h2><p class="altnum">' + to + " / " + N + ' 단계</p><p class="sub">' + sub + "</p>" +
      '<button class="btn primary" data-act="celeClose">' + (start ? "출발" : "계속하기") + "</button></div>";
    document.body.appendChild(d);
    d.querySelector("[data-act=celeClose]").addEventListener("click", function () { d.remove(); if (!start) go("map"); else maybeTour(); });
    setTimeout(function () {
      var svg = d.querySelector("svg.sk"); if (!svg) return;
      if (ses === 2) {
        if (to > from) roadPlay(svg, from, to, function () {
          var nm = svg.querySelector('[data-name="' + (to - 1) + '"]'), hs = svg.querySelector('[data-house="' + (to - 1) + '"]');
          if (hs) hs.classList.add("on", "pop"); if (nm) nm.classList.add("on");
          if (!calm && d.isConnected) confetti(d.querySelector("canvas"), 110);
        });
        return;
      }
      sleighTo(svg, ses, to);
      if (to > from) {
        var seg = svg.querySelector('[data-seg="' + (to - 1) + '"]'), nm = svg.querySelector('[data-name="' + (to - 1) + '"]'), hs = svg.querySelector('[data-house="' + (to - 1) + '"]');
        setTimeout(function () { if (seg) seg.classList.add("on"); }, calm ? 0 : 500);
        setTimeout(function () { if (hs) hs.classList.add("on", "pop"); if (nm) nm.classList.add("on"); }, calm ? 0 : 1250);
      }
      if (!start && !calm) setTimeout(function () { if (d.isConnected) confetti(d.querySelector("canvas"), 110); }, 1100);
    }, calm ? 0 : 450);
    var b = d.querySelector(".btn"); if (b && b.focus) b.focus({ preventScroll: true });
  }

  /* ====================================================================
     차시 완주 축하: 밤 마을의 집 네 채에 차례로 불이 켜지고(트리 전구 = 지금까지 통과한 단계 수),
     썰매가 달 앞을 가로질러 반짝이는 자취를 남기며 날아간다. 이어서 선물 상자를 누르면 뚜껑이 열리고
     금메달이 솟아오르며, 이름·배지·기록이 적힌 카드가 나온다. 두 차시를 모두 마치면 트리 꼭대기 별이 켜진다.
     ==================================================================== */
  var BADGE = { 1: { name: "넓이 배달 마스터", say: "정적분으로 넓이를 구해 네 집에 선물을 모두 배달했습니다." },
    2: { name: "썰매 조종 마스터", say: "구간을 나누고 속도로 위치와 거리를 구해 네 집에 선물을 모두 배달했습니다." } };
  function sesStats(ses) {
    var solved = 0, miss = 0;
    inSes(ses).forEach(function (ci) { CAMPS[ci].probs.forEach(function (p) { var s = S.probs[p.id]; if (!s) return; if (s.done) solved++; miss += s.miss || 0; }); });
    miss += finOf(ses).miss || 0;
    var t0 = (S.sesStart || {})[ses] || S.start, mins = t0 ? Math.max(1, Math.round((Date.now() - t0) / 60000)) : 0;
    return { solved: solved, miss: miss, mins: mins, lit: CAMPS.filter(function (_, ci) { return passed(ci); }).length };
  }
  function medalSvg(ses) {
    var mark = ses === 1 ? '<text class="md-int" x="60" y="80">∫</text><path class="md-area" d="M42,86 Q60,62 80,74 L80,92 L42,92Z"/>' :
      '<path class="md-wave" d="M30,70 C40,46 50,46 58,70 S76,94 90,62"/><line class="md-axis" x1="28" y1="70" x2="94" y2="70"/>';
    return '<svg class="fin-medal" viewBox="0 0 120 150" aria-hidden="true"><path class="md-rib1" d="M38,0 L58,0 L52,58 L32,54Z"/><path class="md-rib2" d="M62,0 L82,0 L88,54 L68,58Z"/>' +
      '<circle class="md-out" cx="60" cy="88" r="44"/><circle class="md-in" cx="60" cy="88" r="35"/>' + '<g transform="translate(0,10)">' + mark + "</g>" +
      '<text class="md-ses" x="60" y="128">' + ses + "차시</text></svg>";
  }
  function finSceneSvg(ses, master) {
    var h = '<defs><linearGradient id="finSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0A1830"/><stop offset="1" stop-color="#21426F"/></linearGradient>' +
      '<radialGradient id="finGlow"><stop offset="0" stop-color="#FFF3C4" stop-opacity=".55"/><stop offset="1" stop-color="#FFF3C4" stop-opacity="0"/></radialGradient></defs>' +
      '<rect width="400" height="300" fill="url(#finSky)"/>';
    for (var i = 0; i < 34; i++) { var x = (i * 97 + 31) % 400, y = (i * 53 + 17) % 170; h += '<circle class="fin-star" cx="' + x + '" cy="' + y + '" r="' + (i % 4 ? 1.1 : 1.8) + '" style="animation-delay:' + ((i * 0.37) % 2.4).toFixed(2) + 's"/>'; }
    h += '<circle cx="300" cy="82" r="80" fill="url(#finGlow)"/><circle class="fin-moon" cx="300" cy="82" r="44"/>';
    h += '<g id="finTrail"></g>';
    h += '<path class="sk-snow" d="M0,250 Q100,232 200,246 T400,240 L400,300 L0,300Z"/>';
    /* 트리: 전구 8개 = 통과한 단계, 꼭대기 별 = 두 차시 모두 완료 */
    var lit = CAMPS.map(function (_, ci) { return passed(ci); }), both = passed(lastOf(1)) && passed(lastOf(2));
    var goldTree = mastered(1) && mastered(2);
    h += '<g class="fin-tree' + (goldTree ? " gold" : "") + '"><rect x="196" y="236" width="8" height="12" fill="#7A4B2A"/><path d="M200,150 L232,206 L216,206 L240,240 L160,240 L184,206 L168,206Z" fill="#1F7A4D"/>';
    [[188, 196], [212, 190], [200, 178], [180, 226], [200, 222], [222, 230], [192, 210], [210, 214]].forEach(function (b, k) {
      h += '<circle class="fin-bulb' + (lit[k] ? " on" : "") + '" cx="' + b[0] + '" cy="' + b[1] + '" r="3.4" style="--c:' + STRIP[k % STRIP.length] + ";animation-delay:" + (k * 0.15).toFixed(2) + 's"/>';
    });
    h += '<path class="fin-top" id="finTop" d="' + starPath(200, 146, 9) + '"/></g>';   /* 두 차시를 모두 마쳤으면 썰매가 지나간 뒤 켜진다 */
    var ls = inSes(ses);
    [[48, 0], [118, 1], [282, 2], [352, 3]].forEach(function (q) { h += houseSvg(q[0], q[1], false, 252, master ? ls[q[1]] : null).replace('<g class="sk-house', '<g id="finHouse' + q[1] + '" class="sk-house'); });
    h += '<g id="finSleighG" transform="translate(-80,220) scale(1.4)">' + sleighSvg(0, 0).replace('id="skSleigh"', "") + "</g>";
    return '<svg class="fin-sky" viewBox="0 0 400 300" role="img" aria-label="' + ses + '차시 완주 축하: 집 네 채에 불이 켜지고 산타 썰매가 달 앞을 날아간다">' + h + "</svg>";
  }
  function starPath(x, y, r) {
    var d = "";
    for (var i = 0; i < 10; i++) { var a = -Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? r * .45 : r; d += (i ? "L" : "M") + (x + q * Math.cos(a)).toFixed(1) + "," + (y + q * Math.sin(a)).toFixed(1); }
    return d + "Z";
  }
  var MASTER = { 1: "넓이 배달 완전 정복", 2: "썰매 조종 완전 정복" };
  /* master = 차시의 모든 문제를 푼 완전 정복 축하(트리는 두 차시 모두 완전 정복이면 금빛) */
  function finale(ses, master) {
    var old = document.querySelector(".finale"); if (old) old.remove();
    var st = sesStats(ses), bd = master ? { name: MASTER[ses], say: ses + "차시의 문제 " + sesProbs(ses).length + "개를 모두 풀었습니다. 모든 집에 금빛 별이 달렸어요!" } : BADGE[ses];
    var both = master ? mastered(1) && mastered(2) : passed(lastOf(1)) && passed(lastOf(2));
    var d = document.createElement("div");
    d.className = "finale"; d.setAttribute("role", "dialog"); d.setAttribute("aria-label", ses + "차시 완주 축하");
    d.className += master ? " master" : "";
    d.innerHTML = '<canvas></canvas><div class="fin-in">' + finSceneSvg(ses, master) +
      '<p class="fin-say" aria-live="polite">' + (master ? ses + "차시 완전 정복! 모든 집이 금빛으로 빛나요!" : ses + "차시의 집 네 채에 선물을 모두 배달했어요!") + "</p>" +
      '<button class="fin-gift" type="button" aria-label="선물 상자 열기" hidden><svg viewBox="0 0 120 110" aria-hidden="true"><g class="fin-lid"><rect x="8" y="30" width="104" height="20" rx="4" fill="#D23A46"/><rect x="54" y="30" width="12" height="20" fill="#F2C14E"/>' +
      '<path d="M60,30 C44,8 26,16 40,30 M60,30 C76,8 94,16 80,30" fill="none" stroke="#F2C14E" stroke-width="6" stroke-linecap="round"/></g>' +
      '<rect x="16" y="50" width="88" height="56" rx="4" fill="#E8505B"/><rect x="54" y="50" width="12" height="56" fill="#F2C14E"/></svg>' + medalSvg(ses) + "<span>눌러서 열어 보세요</span></button>" +
      '<div class="fin-card" hidden><p class="kicker">' + esc(S.name) + "</p><h2>" + ses + (master ? "차시 완전 정복!" : "차시 완주!") + " <span>" + bd.name + "</span></h2><p class=\"sub\">" + bd.say + "</p>" +
      '<div class="fin-stats"><div><small>푼 문제</small><b>' + st.solved + "개</b></div><div><small>다시 도전</small><b>" + st.miss + "번</b></div><div><small>트리 불빛</small><b>" + st.lit + " / " + CAMPS.length + "</b></div>" + (st.mins ? "<div><small>함께한 시간</small><b>" + st.mins + "분</b></div>" : "") + "</div>" +
      (master ? (both ? '<p class="fin-both">✨ 두 차시 모두 완전 정복! 트리가 금빛으로 바뀌었어요.</p>' : '<p class="fin-next">' + (ses === 1 ? 2 : 1) + "차시도 완전 정복하면 트리가 금빛으로 바뀝니다.</p>") :
        both ? '<p class="fin-both">🎄 두 차시 모두 완료! 트리 꼭대기 별이 켜졌어요.</p>' : '<p class="fin-next">' + (ses === 1 ? 2 : 1) + "차시까지 마치면 트리 꼭대기 별이 켜집니다.</p>") +
      (!master && remaining(ses).length ? '<p class="fin-next">🌟 남은 문제 ' + remaining(ses).length + "개를 더 풀면 <b>완전 정복</b>에 도전할 수 있어요.</p>" : "") +
      '<div class="row"><button class="btn" data-fin="record">학습 기록 보기</button><button class="btn primary" data-fin="close">계속하기</button></div></div></div>';
    document.body.appendChild(d);
    var svg = d.querySelector(".fin-sky"), gift = d.querySelector(".fin-gift"), card = d.querySelector(".fin-card"), opened = false, timers = [];
    function later(fn, ms) { timers.push(setTimeout(fn, calm ? 0 : ms)); }
    function done() { timers.forEach(clearTimeout); d.remove(); }
    d.addEventListener("click", function (e) {
      var b = e.target.closest("[data-fin]"); if (!b) return;
      done(); if (b.dataset.fin === "record") go("record"); else go("map");
    });
    function open() {
      if (opened) return; opened = true;
      gift.classList.add("open"); gift.setAttribute("aria-label", "열린 선물 상자");
      later(function () { if (d.isConnected && !calm) confetti(d.querySelector("canvas"), 260); }, 350);
      later(function () { card.hidden = false; card.classList.add("in"); if (card.scrollIntoView) card.scrollIntoView({ block: "end", behavior: calm ? "auto" : "smooth" }); var c = card.querySelector("[data-fin=close]"); if (c && c.focus) c.focus({ preventScroll: true }); }, 1100);
    }
    gift.addEventListener("click", open);
    /* 1) 집에 차례로 불, 2) 썰매 비행, 3) 선물 상자 */
    [0, 1, 2, 3].forEach(function (j) { later(function () { var hs = svg.querySelector("#finHouse" + j); if (hs) hs.classList.add("on", "pop"); }, 400 + j * 450); });
    function showGift() { gift.hidden = false; later(function () { gift.classList.add("ready"); }, 30); later(open, 9000); }
    if (calm) { var g0 = svg.querySelector("#finSleighG"); if (g0) g0.setAttribute("transform", "translate(330,60) scale(1.4)"); if (both) svg.querySelector("#finTop").classList.add("on"); showGift(); open(); return; }
    later(function () {
      var g = svg.querySelector("#finSleighG"), trail = svg.querySelector("#finTrail"), t0 = 0, DUR = 3200, last = 0;
      function P(t) { var u = 1 - t; return [u * u * -70 + 2 * t * u * 180 + t * t * 480, u * u * 215 + 2 * t * u * 10 + t * t * 30]; }
      function f(now) {
        if (!d.isConnected) return;
        if (!t0) t0 = now; var t = Math.min(1, (now - t0) / DUR), p = P(t);
        g.setAttribute("transform", "translate(" + p[0].toFixed(1) + "," + p[1].toFixed(1) + ") scale(1.4)");
        if (now - last > 45 && t < 0.98) {
          last = now;
          var c = document.createElementNS("http://www.w3.org/2000/svg", "circle");
          c.setAttribute("cx", (p[0] - 36).toFixed(1)); c.setAttribute("cy", (p[1] + 6 + (Math.random() - .5) * 6).toFixed(1)); c.setAttribute("r", (1 + Math.random() * 1.6).toFixed(1));
          c.setAttribute("class", "fin-spark"); trail.appendChild(c);
          setTimeout(function () { c.remove(); }, 1600);
        }
        if (t < 1) requestAnimationFrame(f);
        else { if (both) svg.querySelector("#finTop").classList.add("on", "pop"); showGift(); }
      }
      requestAnimationFrame(f);
    }, 2200);
  }

  /* ---------- 채점 ---------- */
  function plain(v) { return String(v).replace(/<br>/g, " / ").replace(/\\\(|\\\)|\\displaystyle ?|\\text\{([^}]*)\}|\\tfrac\{([^}]*)\}\{([^}]*)\}/g, function (m0, a, n, dd) { return a != null ? a : n != null ? n + "/" + dd : ""; }); }
  function workText(s) { return s.log.map(function (l, k) { return MARK[k] + " " + plain(l.v); }).join("\n"); }
  function advance(p, s, entry) {
    s.log.push(entry); s.step++; s.tries = 0; s.wrong = []; s.hint = false; s.hintOpen = false; s.why = "";
    ui = freshUi(); ui.fresh = true; ui.moved = true; dirty = true;
    if (s.step >= p.steps.length) {
      s.done = true; s.score = p.pts; ui.fb = null;                 /* 감점 없음: 틀린 횟수는 기록만 한다 */
      var ci = p.camp, ck = "c:" + CAMPS[ci].key, firstPass = probsPassed(ci) && !S.cele[ck];
      if (firstPass) S.cele[ck] = Date.now();
      queueSave({ camp: CAMPS[ci].name, id: p.id, ver: p.variants ? s.ver + 1 : "", result: "완료", score: s.score, miss: s.miss, work: workText(s) });
      render();
      if (firstPass && !isLast(ci)) setTimeout(function () { celebrate(ci); }, calm ? 0 : 500);
      else if (firstPass) setTimeout(checkNote, calm ? 0 : 500);
      else { var ms = CAMPS[ci].ses; if (mastered(ms) && !S.cele["m:" + ms]) { S.cele["m:" + ms] = Date.now(); save(); setTimeout(function () { finale(ms, true); }, calm ? 0 : 600); } }
      return;
    }
    save(); render();
    var pb = app.querySelector(".passbar");                                   /* 새 소문제의 머리가 화면 밖이면 보이게 */
    if (pb && pb.scrollIntoView) pb.scrollIntoView({ block: "nearest", behavior: calm ? "auto" : "smooth" });
  }
  function tagIt(s, tag) { if (!tag) return; s.tg = s.tg || {}; s.tg[tag] = (s.tg[tag] || 0) + 1; }
  function missed(msg) {
    var s = st(S.cur), p = view(BYID[S.cur]);
    s.miss++; s.tries++; s.hint = true; ui.fb = ["no", msg]; ui.fresh = false; dirty = true; startLock();
    s.ms = s.ms || []; s.ms[s.step] = (s.ms[s.step] || 0) + 1;                      /* 줄별 오답 수(관리자 통계용) */
    if (s.tries >= lim(p.steps[s.step])) {
      s.fail = true;
      queueSave({ camp: CAMPS[p.camp].name, id: p.id, ver: p.variants ? s.ver + 1 : "", result: "기회 소진", score: 0, miss: s.miss, work: workText(s) });
    }
    save(); render();
    var el = app.querySelector(".now"); if (el) el.classList.add("shake");
  }
  /* 기회를 다 쓴 뒤 다시 풀기: 숫자가 다른 판본으로 바꿔 답을 외워 통과하지 않게 한다 */
  function restart() {
    var s = st(S.cur), p = BYID[S.cur];
    s.step = 0; s.log = []; s.tries = 0; s.wrong = []; s.hint = false; s.hintOpen = false; s.fail = false; s.why = ""; s.resets = (s.resets || 0) + 1;
    rec(s, { r: 1 });
    ui = freshUi(); dirty = true; save(); render(); window.scrollTo(0, 0);
  }
  /* 학생이 낸 답(맞은 답, 틀린 답 모두)을 차례대로 남긴다. 관리자 화면의 ‘답안 보기’에 쓴다.
     {k: 소문제 번호, o: 고른 선택지 | v: 입력한 값들, ok: 맞음, r: 다시 시작 표시, ver: 숫자 판본} */
  function rec(s, e) { s.att = s.att || []; if (s.att.length >= 80) return; if (s.ver != null) e.ver = s.ver; s.att.push(e); }
  function pickOpt(i) {
    if (lockLeft()) return;
    var p = view(BYID[S.cur]), s = st(p.id), step = p.steps[s.step], o = step.o[0];
    rec(s, i === 0 ? { k: s.step, o: 0, ok: 1 } : { k: s.step, o: i });
    if (i === 0) advance(p, s, o.indexOf("T:") === 0 ? { k: "t", v: o.slice(2) } : { k: "m", v: o });
    else {
      s.wrong.push(i); s.why = (step.w && step.w[i]) || "";
      s.wo = s.wo || {}; s.wo[s.step + ":" + i] = (s.wo[s.step + ":" + i] || 0) + 1;   /* 선택지별 오답 수 */
      tagIt(s, step.tg && step.tg[i]);
      missed("틀렸습니다. 아래 안내를 읽고 다시 골라 보세요.");
    }
  }
  function checkNums() {
    if (lockLeft()) return;
    var p = view(BYID[S.cur]), s = st(p.id), step = p.steps[s.step], empty = false, bad = false, why = "";
    step.f.forEach(function (f, i) { if (!ui.ok[i] && !ui.vals[i]) empty = true; });
    if (empty) { ui.fb = ["no", "빈칸을 모두 채운 뒤 확인을 누르세요."]; render(); return; }
    var badFmt = step.f.some(function (f, i) { return !ui.ok[i] && !parse(ui.vals[i]); });
    if (badFmt) { ui.fb = ["no", "입력 형식을 확인하세요. 예: 4/3, -4"]; render(); return; }   /* 형식이 틀린 입력은 오답으로 세지 않는다 */
    step.f.forEach(function (f, i) {
      if (ui.ok[i]) return;
      if (same(ui.vals[i], f[1])) { ui.ok[i] = true; ui.no[i] = false; return; }
      ui.no[i] = true; bad = true;
      var tr = f[2] || {};
      Object.keys(tr).forEach(function (k) { if (same(ui.vals[i], k) && !why) { why = tr[k][1]; tagIt(s, tr[k][0]); } });
    });
    rec(s, bad ? { k: s.step, v: step.f.map(function (_, i) { return String(ui.vals[i] || ""); }) } : { k: s.step, v: step.f.map(function (_, i) { return String(ui.vals[i] || ""); }), ok: 1 });
    if (bad) {
      ui.active = ui.no.indexOf(true); s.why = why;
      missed(why ? "틀렸습니다. 아래 안내를 읽고 빨간 칸을 다시 계산해 보세요." : "틀렸습니다. 빨간 칸을 다시 계산해 보세요."); return;
    }
    advance(p, s, { k: "m", v: step.full || step.f.map(function (f) { return f[0] + " = " + texNum(f[1]); }).join(",\\quad ") });
  }
  function pressKey(k) {
    var bp = BYID[S.cur]; if (!bp) return; var s = st(bp.id); if (s.done || s.fail) return;
    var p = view(bp), step = p.steps[s.step]; if (step.t !== "nums") return;
    if (k === "go") return checkNums();
    var i = ui.active;
    if (ui.ok[i]) { i = -1; step.f.forEach(function (_, j) { if (i < 0 && !ui.ok[j]) i = j; }); if (i < 0) return; ui.active = i; }
    var v = ui.vals[i] || "";
    if (ui.no[i]) { ui.no[i] = false; if (k !== "⌫") v = ""; }
    if (k === "⌫") v = v.slice(0, -1);
    else if (k === "-") v = v.charAt(0) === "-" ? v.slice(1) : "-" + v;
    else if (k === "/") { if (v && v !== "-" && v.indexOf("/") < 0) v += "/"; }
    else if (v.length < 8) v += k;
    ui.vals[i] = v; ui.fb = null; render();
  }

  /* ---------- 입장 ---------- */
  function join(ses) {
    ses = SES.indexOf(ses) >= 0 ? ses : S.ses || 1; joinSes = ses;
    var sid = document.getElementById("idInput").value.replace(/\D/g, ""), sname = document.getElementById("nameInput").value.replace(/\s+/g, " ").trim();
    S.sid = sid; S.sname = sname;
    if (!/^\d{5}$/.test(sid)) { joinErr = "학번 5자리를 숫자로 입력하세요. (예: 2학년 1반 1번 → 20101)"; joinForce = ""; render(); return; }
    if (sname.length < 2) { joinErr = "이름을 입력하세요."; joinForce = ""; render(); return; }
    var name = sid + " " + sname, force = joinForce === name;
    joining = true; joinErr = ""; if (S.name !== name) { S = fresh(name); S.sid = sid; S.sname = sname; } render();
    var req = HAS ? call("apiJoin", { name: name, force: force }) : Promise.resolve({ ok: true, name: name, demo: true, state: null, cfg: CFG });
    req.then(function (r) {
      if (r && r.dup) {                                   /* 같은 학번에 다른 이름의 기록이 있다: 한 번 더 누르면 입장 */
        joining = false; joinForce = name;
        joinErr = "이 학번으로 다른 이름의 기록이 이미 있습니다. 학번과 이름을 다시 확인하세요. 맞다면 ‘이대로 입장’을 누르세요.";
        render(); return;
      }
      if (!r || !r.ok) throw new Error("join");
      joinForce = "";
      CFG = withDefaults(r.cfg);
      var server = null; try { server = r.state ? JSON.parse(r.state) : null; } catch (e) {}
      var local = S, push = false;
      if (!r.demo) {
        if (server && (server.rev || 0) >= (local.rev || 0)) S = server;          /* 다른 기기에서 이어 하기 */
        else if (!server && local.synced) S = fresh(r.name);                      /* 선생님이 기록을 지운 경우 */
        else push = local.rev > 0;                                                /* 이 기기의 기록이 더 새로움 */
      }
      S.name = r.name; S.sid = sid; S.sname = sname; S.ses = ses; norm(); joining = false;
      if (!S.start) S.start = Date.now();
      S.sesStart = S.sesStart || {};
      var first = !S.sesStart[ses]; if (first) S.sesStart[ses] = Date.now();
      S.view = "map"; save(); ui = freshUi(); render(); window.scrollTo(0, 0);
      if (first) { queueSave(); celebrate("start"); } else if (push || S.outbox.length) queueSave();
      else { var el = app.querySelector(".camp.open"); if (el && el.scrollIntoView) el.scrollIntoView({ block: "center" }); }
      if (!first) { checkNote(); maybeTour(); }            /* 밀린 핵심 정리와 아직 못 본 안내를 차례로 */
    }).catch(function () { joining = false; joinErr = "접속하지 못했습니다. 인터넷 연결을 확인하고 다시 눌러 주세요."; render(); });
  }

  /* ---------- 입력 ---------- */
  app.addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (!b || b.disabled) return;
    var d = b.dataset;
    if (d.act === "start") join(+d.ses || 1);
    else if (d.sesGo) { S.ses = +d.sesGo; exOpen = {}; save(); go("map"); window.scrollTo(0, 0); }
    else if (d.act === "admin") { adm.err = ""; S.view = "admin"; render(); window.scrollTo(0, 0); }
    else if (d.act === "adminExit") { adm = freshAdm(); S.view = "intro"; render(); }
    else if (d.act === "adminLogin") { var pw = document.getElementById("adminPw").value; if (!pw) { adm.err = "비밀번호를 입력하세요."; render(); } else adminLoad(pw); }
    else if (d.act === "adminRefresh") adminLoad(adm.pw);
    else if (d.act === "adminSort") { adm.byBad = !adm.byBad; render(); }
    else if (d.act === "adminDelAll") confirmDelete([], true);
    else if (d.act === "adminDelSel") { var picked = Object.keys(adm.sel).filter(function (k) { return adm.sel[k] && adm.data.some(function (x) { return x.sid + " " + x.name === k; }); }); if (picked.length) confirmDelete(picked, false); }
    else if (d.cls) { adm.open = adm.open === d.cls ? null : d.cls; adm.stu = null; adm.sel = {}; adm.msg = ""; render(); }
    else if (d.stu) { adm.stu = adm.stu === d.stu ? null : d.stu; render(); var ap = document.getElementById("ansPanel"); if (ap && ap.scrollIntoView) ap.scrollIntoView({ block: "start", behavior: calm ? "auto" : "smooth" }); }
    else if (d.learn) { go("learn", d.learn); }
    else if (d.act === "lnext" || d.act === "lprev") { ui.page += d.act === "lnext" ? 1 : -1; render(); window.scrollTo(0, 0); }
    else if (d.act === "ldone") {
      var lc = S.cur, firstL = !S.learn[lc];
      if (firstL) { S.learn[lc] = Date.now(); queueSave({ camp: CAMPS[BYKEY[lc]].name, id: "개념", ver: "", result: "개념 보기 완료", score: 0, miss: 0, work: "" }); }
      go("map");
    }
    else if (d.act === "final") go("final");
    else if (d.gate) checkGate(d.gate);
    else if (d.act === "map") go("map");
    else if (d.act === "replayFinale") finale(S.ses);
    else if (d.act === "replayMaster") finale(S.ses, true);
    else if (d.act === "record") go("record");
    else if (d.act === "restart") restart();
    else if (d.act === "hint") { var hs = st(S.cur); hs.hintOpen = true; hs.hints = (hs.hints || 0) + 1; dirty = true; save(); render(); }
    else if (d.ex != null) { exOpen[d.ex] = true; render(); }
    else if (d.prob) {
      var np = BYID[d.prob]; if (!np || (!probOpen(np) && !isDone(np))) return;
      st(d.prob); go("prob", d.prob);
    }
    else if (d.opt != null) pickOpt(+d.opt);
    else if (d.field != null) { if (!ui.ok[+d.field]) { ui.active = +d.field; render(); } }
    else if (d.key) pressKey(d.key);
  });
  app.addEventListener("input", function (e) {
    var b = e.target.dataset.blank; if (b) { var kv = b.split(":"), fv = finOf(CAMPS[BYKEY[kv[0]]].ses).vals; (fv[kv[0]] = fv[kv[0]] || [])[+kv[1]] = e.target.value; e.target.classList.remove("no"); save(); }
  });
  app.addEventListener("change", function (e) {
    var w = e.target.dataset && e.target.dataset.sel; if (!w) return;
    adm.sel[w] = e.target.checked; adm.msg = ""; render();
  });
  document.addEventListener("keydown", function (e) {
    if (document.querySelector(".cele, .note, .tour")) return;
    if (S.view === "admin") { if (e.key === "Enter" && e.target.id === "adminPw") { var lb = app.querySelector("[data-act=adminLogin]"); if (lb) lb.click(); } return; }
    if (S.view === "final") { if (e.key === "Enter" && e.target.dataset.blank) checkGate(e.target.dataset.blank.split(":")[0]); return; }
    if (S.view === "intro") { if (e.key === "Enter" && !joining) join(); return; }
    if (S.view !== "prob" || e.target.tagName === "INPUT") return;
    if (/^[0-9]$/.test(e.key) || e.key === "-" || e.key === "/") { pressKey(e.key); e.preventDefault(); }
    else if (e.key === "Backspace") { pressKey("⌫"); e.preventDefault(); }
    else if (e.key === "Enter" && !e.target.closest("button")) pressKey("go");
  });
  window.addEventListener("pagehide", function () { if (dirty) queueSave(); });

  render();
})();
