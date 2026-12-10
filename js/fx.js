/* =========================================================================
 * NEON TD — 结算特效层（独立的 2D Canvas，不碰 Babylon 渲染管线）
 *   TD.FX.play('win')   金色/青色礼花 + 中心闪光
 *   TD.FX.play('lose')  红色碎片爆散 + 暗角脉冲
 * ========================================================================= */
window.TD = window.TD || {};

(function (TD) {
  'use strict';

  var canvas = null, ctx = null, parts = [], raf = 0, running = false;
  var flash = 0, mode = null, elapsed = 0, W = 0, H = 0, dpr = 1;

  function ensure() {
    if (canvas && canvas.isConnected) return true;
    canvas = document.getElementById('fx');
    if (!canvas) return false;
    ctx = canvas.getContext('2d');
    resize();
    return true;
  }

  function resize() {
    if (!canvas) return;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    canvas.style.width = W + 'px';
    canvas.style.height = H + 'px';
    if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  var WIN_COLORS = ['#ffd166', '#ffe9a8', '#35e0ff', '#2ee6a0', '#ffffff'];
  var LOSE_COLORS = ['#ff5a6e', '#c2304a', '#7a1b2c', '#ff9a8a'];

  function rnd(a, b) { return a + Math.random() * (b - a); }
  function pick(arr) { return arr[(Math.random() * arr.length) | 0]; }

  function spawnWin() {
    var n = 160;
    for (var i = 0; i < n; i++) {
      var fromTop = Math.random() < 0.75;
      parts.push({
        kind: Math.random() < 0.55 ? 'rect' : 'dot',
        x: fromTop ? rnd(0, W) : rnd(W * 0.35, W * 0.65),
        y: fromTop ? rnd(-H * 0.45, -20) : H * 0.42,
        vx: fromTop ? rnd(-60, 60) : rnd(-260, 260),
        vy: fromTop ? rnd(90, 260) : rnd(-420, -140),
        g: fromTop ? 260 : 420,
        w: rnd(4, 11), h: rnd(8, 18),
        rot: rnd(0, Math.PI * 2), vr: rnd(-6, 6),
        life: rnd(2.6, 4.6), t: 0,
        color: pick(WIN_COLORS)
      });
    }
    flash = 1;
  }

  function spawnLose() {
    // 从"核心"的位置爆开（画面下方中央），碎片向外上方散，避免糊住中间的结算文字
    var cx = W * 0.5, cy = H * 0.73;
    for (var i = 0; i < 110; i++) {
      var a = rnd(-Math.PI * 0.92, -Math.PI * 0.08), sp = rnd(70, 460);
      parts.push({
        kind: Math.random() < 0.6 ? 'shard' : 'dot',
        x: cx + rnd(-46, 46), y: cy + rnd(-24, 24),
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        g: 380,
        w: rnd(5, 15), h: rnd(2, 6),
        rot: a, vr: rnd(-8, 8),
        life: rnd(0.9, 1.9), t: 0,
        alpha: 0.85,
        color: pick(LOSE_COLORS)
      });
    }
    flash = 1;
  }

  function step(dt) {
    elapsed += dt;
    if (flash > 0) flash = Math.max(0, flash - dt * 1.6);

    // 仪式感：胜利时每隔 0.9s 再补一小撮礼花，持续 3 次
    if (mode === 'win' && elapsed > 0 && Math.floor(elapsed / 0.9) > (step.bursts || 0) && (step.bursts || 0) < 3) {
      step.bursts = (step.bursts || 0) + 1;
      for (var k = 0; k < 40; k++) {
        parts.push({
          kind: Math.random() < 0.5 ? 'rect' : 'dot',
          x: rnd(W * 0.2, W * 0.8), y: rnd(-40, 0),
          vx: rnd(-90, 90), vy: rnd(80, 220), g: 300,
          w: rnd(4, 10), h: rnd(8, 16),
          rot: rnd(0, 6.28), vr: rnd(-7, 7),
          life: rnd(2.2, 3.8), t: 0,
          color: pick(WIN_COLORS)
        });
      }
    }

    for (var i = parts.length - 1; i >= 0; i--) {
      var p = parts[i];
      p.t += dt;
      if (p.t >= p.life) { parts.splice(i, 1); continue; }
      p.vy += p.g * dt;
      p.vx *= (1 - dt * 0.5);
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
    }
  }

  function draw() {
    if (!ctx) return;
    ctx.clearRect(0, 0, W, H);

    // 中心闪光 / 暗角
    if (mode === 'win' && flash > 0) {
      var g = ctx.createRadialGradient(W * 0.5, H * 0.46, 0, W * 0.5, H * 0.46, W * 0.45);
      g.addColorStop(0, 'rgba(140, 240, 255,' + (0.30 * flash).toFixed(3) + ')');
      g.addColorStop(1, 'rgba(140, 240, 255, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    }
    if (mode === 'lose') {
      var pulse = 0.16 + Math.sin(elapsed * 4.2) * 0.05;
      var r = ctx.createRadialGradient(W * 0.5, H * 0.5, H * 0.12, W * 0.5, H * 0.5, H * 0.78);
      r.addColorStop(0, 'rgba(120, 10, 30, 0)');
      r.addColorStop(1, 'rgba(120, 10, 30,' + pulse.toFixed(3) + ')');
      ctx.fillStyle = r;
      ctx.fillRect(0, 0, W, H);
    }

    ctx.globalCompositeOperation = 'lighter';
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i];
      var k = 1 - p.t / p.life;
      ctx.globalAlpha = Math.max(0, Math.min(1, k * 1.4)) * (p.alpha || 1);
      ctx.fillStyle = p.color;
      if (p.kind === 'dot') {
        var rad = p.w * 0.45;
        ctx.beginPath();
        ctx.arc(p.x, p.y, rad, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'shard') {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.beginPath();
        ctx.moveTo(-p.w * 0.5, 0);
        ctx.lineTo(0, -p.h * 0.5);
        ctx.lineTo(p.w * 0.5, 0);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      } else {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillRect(-p.w * 0.5, -p.h * 0.5, p.w, p.h);
        ctx.restore();
      }
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  var last = 0;
  function frame(ts) {
    if (!running) return;
    var dt = last ? Math.min((ts - last) / 1000, 0.05) : 0.016;
    last = ts;
    step(dt);
    draw();
    // 无粒子后再画 0.6s 把暗角/闪光收尾，然后停
    if (parts.length > 0 || flash > 0 || elapsed < 3.2) {
      raf = requestAnimationFrame(frame);
    } else {
      stop();
    }
  }

  function stop() {
    running = false;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    parts.length = 0;
    flash = 0;
    elapsed = 0;
    step.bursts = 0;
    if (ctx) ctx.clearRect(0, 0, W, H);
    if (canvas) canvas.style.display = 'none';
  }

  function play(kind) {
    if (!ensure()) return;
    stop();
    mode = kind;
    elapsed = 0;
    last = 0;
    step.bursts = 0;
    canvas.style.display = 'block';
    if (kind === 'win') spawnWin(); else spawnLose();
    running = true;
    raf = requestAnimationFrame(frame);
  }

  window.addEventListener('resize', function () {
    if (!canvas) return;
    resize();
  });

  TD.FX = { play: play, stop: stop };
})(window.TD);
