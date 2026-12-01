/* 함수 그래프 그림(SVG). 문제 그림과 개념 설명 그림에 함께 쓴다.
   PLOT(spec) → svg 문자열
   spec = {
     x: [왼쪽, 오른쪽], y: [아래, 위], w, h(화면 비율, 기본 320×240),
     fills: [{ top, bot, a, b, c: 색 번호 0~3, lab, int: ["아래끝", "위끝"], at: [x, y] }]   top/bot = 함수 | 수 | 점 목록 [[x, y]…]
            int 가 있으면 at 자리에 ∫(아래끝→위끝) 표시를 적는다(적분 구간이 그림에 드러나게)
     fns:   [{ f, a, b, c: 색 번호, lab, at: [x, y], anchor }]        f = 함수 | 점 목록(꺾은선)
     guides: [[x1, y1, x2, y2, 진하게]…]  점선(다섯째 값이 참이면 구간을 나누는 진한 점선)
     xt: [[x, "글"]…], yt: [[y, "글"]…]  눈금 이름(축 위)
     pts: [[x, y, "글", dx, dy]…]  점과 이름
     segs: [[x, y1, y2, 색 번호]…]  굵은 세로 선분(두 그림에서 같은 길이를 짝지어 보일 때)
     hsegs: [[y, x1, x2, 색 번호]…]  굵은 가로 선분(세로 선분을 y=x로 접은 모습)
     xl, yl: 축 이름(기본 x, y), aria: 그림 설명
   } */
(function () {
  var uid = 0;
  function toFn(v) {
    if (typeof v === "function") return v;
    if (typeof v === "number") return function () { return v; };
    if (v && v.length) return function (x) {          /* 꺾은선: 점 사이를 곧게 잇는다 */
      if (x <= v[0][0]) return v[0][1];
      for (var i = 1; i < v.length; i++) if (x <= v[i][0]) { var p = v[i - 1], q = v[i]; return p[1] + (q[1] - p[1]) * (x - p[0]) / (q[0] - p[0]); }
      return v[v.length - 1][1];
    };
    return function () { return 0; };
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  window.PLOT = function (s) {
    var W = s.w || 320, H = s.h || 240, L = 14, R = 16, T = 14, B = 14, id = "pc" + (++uid);
    var x0 = s.x[0], x1 = s.x[1], y0 = s.y[0], y1 = s.y[1];
    var X = function (x) { return L + (W - L - R) * (x - x0) / (x1 - x0); };
    var Y = function (y) { return T + (H - T - B) * (y1 - y) / (y1 - y0); };
    var f1 = function (v) { return (Math.round(v * 10) / 10).toFixed(1); };
    var h = "", ax = Math.max(x0, Math.min(x1, 0)), ay = Math.max(y0, Math.min(y1, 0));
    h += '<defs><clipPath id="' + id + '"><rect x="' + L + '" y="' + T + '" width="' + (W - L - R) + '" height="' + (H - T - B) + '"/></clipPath>' +
      '<marker id="' + id + 'a" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10z" class="pl-arr"/></marker></defs>';
    /* 색칠한 넓이 */
    (s.fills || []).forEach(function (g) {
      var top = toFn(g.top), bot = toFn(g.bot == null ? 0 : g.bot), n = 120, d = "", i, x;
      for (i = 0; i <= n; i++) { x = g.a + (g.b - g.a) * i / n; d += (i ? " L" : "M") + f1(X(x)) + "," + f1(Y(top(x))); }
      for (i = n; i >= 0; i--) { x = g.a + (g.b - g.a) * i / n; d += " L" + f1(X(x)) + "," + f1(Y(bot(x))); }
      h += '<path class="pl-fill f' + (g.c || 0) + '" d="' + d + 'Z" clip-path="url(#' + id + ')"/>';
    });
    /* 축 */
    h += '<line class="pl-axis" x1="' + L + '" y1="' + f1(Y(ay)) + '" x2="' + (W - 4) + '" y2="' + f1(Y(ay)) + '" marker-end="url(#' + id + 'a)"/>' +
      '<line class="pl-axis" x1="' + f1(X(ax)) + '" y1="' + (H - B) + '" x2="' + f1(X(ax)) + '" y2="4" marker-end="url(#' + id + 'a)"/>' +
      '<text class="pl-ax" x="' + (W - 6) + '" y="' + f1(Y(ay) - 8) + '" text-anchor="end">' + esc(s.xl || "x") + "</text>" +
      '<text class="pl-ax" x="' + f1(X(ax) + 8) + '" y="14">' + esc(s.yl || "y") + "</text>";
    if (ax === 0 && ay === 0) h += '<text class="pl-num" x="' + f1(X(0) - 5) + '" y="' + f1(Y(0) + 15) + '" text-anchor="end">O</text>';
    /* 점선 */
    (s.guides || []).forEach(function (q) { h += '<line class="pl-guide' + (q[4] ? " strong" : "") + '" x1="' + f1(X(q[0])) + '" y1="' + f1(Y(q[1])) + '" x2="' + f1(X(q[2])) + '" y2="' + f1(Y(q[3])) + '"/>'; });
    /* 그래프 */
    (s.fns || []).forEach(function (g) {
      var d = "";
      if (typeof g.f !== "function" && g.f && g.f.length) g.f.forEach(function (p, i) { d += (i ? " L" : "M") + f1(X(p[0])) + "," + f1(Y(p[1])); });
      else {
        var fn = toFn(g.f), a = g.a == null ? x0 : g.a, b = g.b == null ? x1 : g.b, n = 240, i;
        for (i = 0; i <= n; i++) { var x = a + (b - a) * i / n, y = fn(x); y = Math.max(y0 - (y1 - y0), Math.min(y1 + (y1 - y0), y)); d += (i ? " L" : "M") + f1(X(x)) + "," + f1(Y(y)); }
      }
      h += '<path class="pl-curve c' + (g.c || 0) + '" d="' + d + '" clip-path="url(#' + id + ')"/>';
    });
    /* 짝지은 세로 선분 */
    (s.hsegs || []).forEach(function (q) { h += '<line class="pl-seg s' + (q[3] || 0) + '" x1="' + f1(X(q[1])) + '" y1="' + f1(Y(q[0])) + '" x2="' + f1(X(q[2])) + '" y2="' + f1(Y(q[0])) + '"/>'; });
    (s.segs || []).forEach(function (q) { h += '<line class="pl-seg s' + (q[3] || 0) + '" x1="' + f1(X(q[0])) + '" y1="' + f1(Y(q[1])) + '" x2="' + f1(X(q[0])) + '" y2="' + f1(Y(q[2])) + '"/>'; });
    /* 눈금 이름 */
    (s.xt || []).forEach(function (t) { h += '<line class="pl-tick" x1="' + f1(X(t[0])) + '" y1="' + f1(Y(ay) - 3) + '" x2="' + f1(X(t[0])) + '" y2="' + f1(Y(ay) + 3) + '"/><text class="pl-num" x="' + f1(X(t[0])) + '" y="' + f1(Y(ay) + (t[2] ? -7 : 16)) + '" text-anchor="middle">' + esc(t[1]) + "</text>"; });
    (s.yt || []).forEach(function (t) { h += '<line class="pl-tick" x1="' + f1(X(ax) - 3) + '" y1="' + f1(Y(t[0])) + '" x2="' + f1(X(ax) + 3) + '" y2="' + f1(Y(t[0])) + '"/><text class="pl-num" x="' + f1(X(ax) - 6) + '" y="' + f1(Y(t[0]) + 4) + '" text-anchor="end">' + esc(t[1]) + "</text>"; });
    (s.pts || []).forEach(function (p) {
      h += '<circle class="pl-pt" cx="' + f1(X(p[0])) + '" cy="' + f1(Y(p[1])) + '" r="3.2"/>' +
        (p[2] ? '<text class="pl-num" x="' + f1(X(p[0]) + (p[3] || 6)) + '" y="' + f1(Y(p[1]) + (p[4] == null ? -6 : p[4])) + '">' + esc(p[2]) + "</text>" : "");
    });
    /* 이름표: 넓이 이름은 굵게, 그래프 이름은 기울여서 */
    (s.fills || []).forEach(function (g) {
      if (g.int) {                                   /* ∫ 기호 오른쪽 위에 위끝, 오른쪽 아래에 아래끝 */
        var ix = X(g.at[0]) - 8, iy = Y(g.at[1]) + 7, lo = String(g.int[0]).replace(/-/g, "−"), hi = String(g.int[1]).replace(/-/g, "−");
        h += '<g class="pl-int"><text x="' + f1(ix) + '" y="' + f1(iy) + '">∫</text><text class="lim" x="' + f1(ix + 9) + '" y="' + f1(iy - 13) + '">' + esc(hi) + '</text><text class="lim" x="' + f1(ix + 6) + '" y="' + f1(iy + 5) + '">' + esc(lo) + "</text></g>";
      } else if (g.lab) h += '<text class="pl-area" x="' + f1(X(g.at[0])) + '" y="' + f1(Y(g.at[1])) + '" text-anchor="middle">' + esc(g.lab) + "</text>";
    });
    (s.fns || []).forEach(function (g) { if (g.lab) h += '<text class="pl-lab c' + (g.c || 0) + '" x="' + f1(X(g.at[0])) + '" y="' + f1(Y(g.at[1])) + '" text-anchor="' + (g.anchor || "start") + '">' + esc(g.lab) + "</text>"; });
    return '<svg class="plot" viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="' + esc(s.aria || "함수의 그래프") + '">' + h + "</svg>";
  };
  /* 두 그림 나란히: 왼쪽 두 곡선 사이 넓이, 오른쪽 y=f(x)−g(x)와 x축 사이 넓이 */
  window.FIGPAIR = function (l, r, capL, capR) {
    return '<div class="fig-pair"><figure><figcaption>' + esc(capL || "두 곡선 사이의 넓이") + "</figcaption>" + window.PLOT(l) + "</figure>" +
      '<figure><figcaption>' + esc(capR || "y=f(x)−g(x)와 x축 사이의 넓이") + "</figcaption>" + window.PLOT(r) + "</figure></div>";
  };
})();
