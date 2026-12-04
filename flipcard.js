/* =========================================================
   뒤집히는 카드 (첫 화면)
   - 누르거나 Enter/스페이스 키 → 뒤집기
   - 좌우로 끌기 → 손을 따라 돌아가고, 놓으면 앞/뒤 중 가까운 쪽으로 멈춤 (빠르게 밀면 넘어감)
   - 마우스를 올리면 살짝 커지고, 마우스 위치에 따라 기울어지며 빛이 비침
   - "움직임 줄이기" 설정이면 회전 대신 앞/뒤가 서서히 바뀜
   React 컴포넌트(FlipCard)를 설치 없이 쓸 수 있게 일반 자바스크립트로 옮긴 것이에요.
   ========================================================= */
(function () {
  var SLOP = { fine: 4, coarse: 8 };           // 이만큼 움직여야 "끌기"로 봐요 (px)
  var TILT = { k: 240, c: 24, m: 0.6 };        // 기울기 스프링
  var LIFT = { k: 320, c: 26, m: 1 };          // 커지기 스프링
  var TURN = { k: 170, c: 20, m: 1 };          // 뒤집기 스프링
  var FLING = 0.16;
  var HISTORY_MS = 90;
  var OPT = { tiltMax: 12, hoverScale: 1.03, perspective: 1100, shadowOpacity: 0.45 };

  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
  function snap(deg) { return Math.round(deg / 180) * 180; }
  function isBack(deg) { return Math.abs(Math.round(deg / 180)) % 2 === 1; }

  // 아주 작은 스프링 계산기
  function Spring(value, cfg) {
    this.x = value; this.v = 0; this.to = value;
    this.k = cfg.k; this.c = cfg.c; this.m = cfg.m;
    this.active = false;
  }
  Spring.prototype.set = function (to, velocity) {
    this.to = to;
    if (velocity !== undefined) this.v = velocity;
    this.active = true;
  };
  Spring.prototype.jump = function (to) { this.x = this.to = to; this.v = 0; this.active = false; };
  Spring.prototype.step = function (dt) {
    if (!this.active) return false;
    var a = (-this.k * (this.x - this.to) - this.c * this.v) / this.m;
    this.v += a * dt;
    this.x += this.v * dt;
    if (Math.abs(this.v) < 0.05 && Math.abs(this.x - this.to) < 0.05) { this.x = this.to; this.v = 0; this.active = false; }
    return true;
  };

  function initFlipCard(root) {
    var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    var rotor = root.querySelector(".flip-card__rotor");
    var shadow = root.querySelector(".flip-card__shadow");
    var front = root.querySelector(".flip-card__face--front");
    var back = root.querySelector(".flip-card__face--back");

    var shown = false;
    var target = 0;
    var turn = new Spring(0, TURN);
    var tiltX = new Spring(0, TILT);
    var tiltY = new Spring(0, TILT);
    var lift = new Spring(1, LIFT);
    var sheen = new Spring(0, LIFT);
    var grip = null;
    var raf = 0;
    var last = 0;

    if (reduce) root.setAttribute("data-fade", "front");
    else root.setAttribute("data-draggable", "");

    function render() {
      var t = turn.x;
      rotor.style.transform =
        "perspective(" + OPT.perspective + "px) scale(" + lift.x.toFixed(4) + ") rotateX(" + tiltX.x.toFixed(3) +
        "deg) rotateY(" + (t + tiltY.x).toFixed(3) + "deg)";
      rotor.style.setProperty("--fc-sheen", clamp(sheen.x, 0, 1).toFixed(3));
      if (shadow) {
        var f = Math.abs(Math.cos((t * Math.PI) / 180));
        shadow.style.transform = "scaleX(" + (0.08 + 0.92 * f).toFixed(3) + ")";
        shadow.style.opacity = ((0.1 + 0.9 * f * f) * OPT.shadowOpacity / 0.45).toFixed(3);
      }
    }

    function loop(now) {
      var dt = Math.min(0.032, (now - last) / 1000 || 0.016);
      last = now;
      var moving = false;
      [turn, tiltX, tiltY, lift, sheen].forEach(function (s) { if (s.step(dt)) moving = true; });
      render();
      if (moving || grip) raf = requestAnimationFrame(loop);
      else raf = 0;
    }
    function kick() {
      if (reduce) { render(); return; }
      if (!raf) { last = performance.now(); raf = requestAnimationFrame(loop); }
    }

    function setShown(next) {
      if (next === shown) return;
      shown = next;
      root.setAttribute("aria-pressed", String(shown));
      front.setAttribute("aria-hidden", String(shown));
      back.setAttribute("aria-hidden", String(!shown));
      if ("inert" in front) { front.inert = shown; back.inert = !shown; }
      if (reduce) root.setAttribute("data-fade", shown ? "back" : "front");
    }

    function settle(to, velocity, instant) {
      target = to;
      if (instant || reduce) turn.jump(to);
      else turn.set(to, velocity || 0);
      setShown(isBack(to));
      kick();
    }
    function flip(instant) {
      var base = snap(turn.x);
      settle(isBack(base) ? base - 180 : base + 180, 0, instant);
    }
    function rest() {
      tiltX.set(0); tiltY.set(0); sheen.set(0); lift.set(1);
      kick();
    }

    root.addEventListener("pointerdown", function (e) {
      if (e.button !== 0 || grip) return;
      try { root.setPointerCapture(e.pointerId); } catch (err) {}
      turn.active = false;
      grip = {
        id: e.pointerId, x: e.clientX, y: e.clientY, base: turn.x, moved: false,
        slop: e.pointerType === "touch" ? SLOP.coarse : SLOP.fine, hist: []
      };
      if (!reduce) lift.set(OPT.hoverScale);
      kick();
    });

    root.addEventListener("pointermove", function (e) {
      var g = grip;
      if (g && g.id === e.pointerId) {
        var d = e.clientX - g.x;
        if (!g.moved) {
          if (Math.abs(d) < g.slop || reduce) return;
          g.moved = true;
          root.setAttribute("data-dragging", "");
          tiltX.set(0); tiltY.set(0); sheen.set(0);
        }
        var span = root.getBoundingClientRect().width;
        var deg = g.base + (d / span) * 180;
        turn.jump(deg);
        var now = performance.now();
        g.hist.push({ t: now, v: deg });
        while (g.hist.length > 2 && now - g.hist[0].t > HISTORY_MS) g.hist.shift();
        kick();
        return;
      }
      if (reduce || e.pointerType === "touch") return;
      var r = root.getBoundingClientRect();
      var px = clamp((e.clientX - r.left) / r.width, 0, 1);
      var py = clamp((e.clientY - r.top) / r.height, 0, 1);
      tiltX.set((0.5 - py) * 2 * OPT.tiltMax);
      tiltY.set((px - 0.5) * 2 * OPT.tiltMax);
      rotor.style.setProperty("--fc-gx", (px * 100).toFixed(1) + "%");
      rotor.style.setProperty("--fc-gy", (py * 100).toFixed(1) + "%");
      sheen.set(1);
      kick();
    });

    function release(e, cancelled) {
      var g = grip;
      if (!g || g.id !== e.pointerId) return;
      grip = null;
      try { if (root.hasPointerCapture(e.pointerId)) root.releasePointerCapture(e.pointerId); } catch (err) {}
      root.removeAttribute("data-dragging");
      if (e.pointerType === "touch" || !root.matches(":hover")) rest();
      if (!g.moved) {
        if (!cancelled) flip(false);
        else settle(target, 0, false);
        return;
      }
      var here = turn.x;
      var velocity = 0;
      var a = g.hist[0];
      var b = g.hist[g.hist.length - 1];
      if (!cancelled && a && b && b.t > a.t && performance.now() - b.t < 60) {
        velocity = ((b.v - a.v) / (b.t - a.t)) * 1000;
      }
      var to = cancelled ? snap(g.base) : clamp(snap(here + velocity * FLING), snap(here) - 180, snap(here) + 180);
      settle(to, velocity, false);
    }
    root.addEventListener("pointerup", function (e) { release(e, false); });
    root.addEventListener("pointercancel", function (e) { release(e, true); });
    root.addEventListener("lostpointercapture", function (e) { release(e, true); });

    root.addEventListener("pointerenter", function (e) {
      if (!reduce && e.pointerType !== "touch") { lift.set(OPT.hoverScale); kick(); }
    });
    root.addEventListener("pointerleave", function () { if (!grip) rest(); });

    root.addEventListener("keydown", function (e) {
      if (e.key !== "Enter" && e.key !== " ") return;
      e.preventDefault();
      if (!e.repeat) flip(true);
    });
    root.addEventListener("dragstart", function (e) { e.preventDefault(); });

    setShown(false);
    render();
  }

  document.querySelectorAll(".flip-card").forEach(initFlipCard);
})();
