(() => {
  const canvas = document.getElementById("game");
  const ctx = canvas.getContext("2d");
  const scoreEl = document.getElementById("scoreVal");
  const srvEl = document.getElementById("srvVal");
  const hpEl = document.getElementById("hpVal");
  const bestEl = document.getElementById("bestVal");
  const muteBtn = document.getElementById("muteBtn");
  const dishBar = document.getElementById("dishBar");
  const overlay = document.getElementById("overlay");
  const ovTitle = document.getElementById("ovTitle");
  const ovSub = document.getElementById("ovSub");
  const playBtn = document.getElementById("playBtn");
  const adBtn = document.getElementById("adBtn");

  const THUMB_MODE = new URLSearchParams(location.search).get("thumb") === "1";
  const DISHES = [
    { name: "1 SALMON", color: "#fb923c", accent: "#fed7aa" },
    { name: "2 TUNA", color: "#f43f5e", accent: "#fecdd3" },
    { name: "3 MATCHA", color: "#34d399", accent: "#a7f3d0" },
    { name: "4 TAMAGO", color: "#facc15", accent: "#fef08a" }
  ];

  let W = 1280, H = 720, dpr = 1;
  let state = "menu", tips = 0, served = 0, lives = 3, best = 0, muted = false, audioCtx = null, usedAd = false;
  let seats = [null, null, null, null], plates = [], pops = [], spawnTimer = 0, beltOff = 0;

  try { best = parseInt(localStorage.getItem("sushi_belt_best") || "0", 10) || 0; } catch (_) {}
  bestEl.textContent = "$" + best;

  function saveBest() {
    if (tips > best) {
      best = tips;
      bestEl.textContent = "$" + best;
      try { localStorage.setItem("sushi_belt_best", String(best)); } catch (_) {}
    }
  }

  function initAudio() {
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) audioCtx = new AC();
    }
    if (audioCtx && audioCtx.state === "suspended") audioCtx.resume();
  }

  function sfx(type) {
    if (muted || !audioCtx) return;
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    osc.connect(g); g.connect(audioCtx.destination);
    if (type === "serve") {
      osc.type = "triangle";
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.setValueAtTime(780, now + 0.06);
      g.gain.setValueAtTime(0.11, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      osc.start(now); osc.stop(now + 0.17);
    } else if (type === "miss") {
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(180, now);
      osc.frequency.exponentialRampToValueAtTime(70, now + 0.2);
      g.gain.setValueAtTime(0.12, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.21);
      osc.start(now); osc.stop(now + 0.22);
    }
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = canvas.clientWidth || window.innerWidth || 1280;
    H = canvas.clientHeight || window.innerHeight || 720;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function seatX(i) { return W * (0.20 + i * 0.20); }

  function spawnGuest() {
    const empty = [];
    for (let i = 0; i < 4; i++) if (!seats[i]) empty.push(i);
    if (!empty.length) return;
    const idx = empty[Math.floor(Math.random() * empty.length)];
    const maxPat = Math.max(5.5, 11 - served * 0.09);
    seats[idx] = { dish: Math.floor(Math.random() * 4), pat: maxPat, maxPat };
  }

  function sendPlate(dishIdx) {
    if (state !== "playing") return;
    initAudio();
    plates.push({ x: 40, dish: dishIdx, spd: 340 + served * 4 });
  }

  function buildButtons() {
    dishBar.textContent = "";
    DISHES.forEach((d, i) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "dish-btn";
      btn.style.background = d.color;
      btn.style.color = "#0f172a";
      btn.textContent = d.name;
      btn.addEventListener("click", () => sendPlate(i));
      dishBar.appendChild(btn);
    });
  }

  function resetGame() {
    tips = 0; served = 0; lives = 3; usedAd = false;
    seats = [null, null, null, null]; plates = []; pops = []; spawnTimer = 0.4;
    spawnGuest();
    syncHud();
  }

  function syncHud() {
    scoreEl.textContent = "$" + tips;
    srvEl.textContent = String(served);
    hpEl.textContent = String(lives);
  }

  function update(dt) {
    beltOff = (beltOff + 110 * dt) % 48;
    if (state !== "playing") return;

    spawnTimer -= dt;
    if (spawnTimer <= 0) {
      spawnGuest();
      spawnTimer = Math.max(1.2, 2.8 - served * 0.03);
    }

    for (let i = 0; i < 4; i++) {
      const g = seats[i];
      if (!g) continue;
      g.pat -= dt;
      if (g.pat <= 0) {
        seats[i] = null;
        lives--;
        sfx("miss");
        pops.push({ x: seatX(i), y: H * 0.28, text: "LEFT ANGRY!", life: 1, color: "#fb7185" });
        syncHud();
        if (lives <= 0) {
          state = "gameover";
          saveBest();
          ovTitle.textContent = "SHIFT ENDED";
          ovSub.textContent = "Tips Earned: $" + tips + "  |  Served: " + served + "  |  Best: $" + best;
          playBtn.textContent = "NEW SHIFT";
          adBtn.classList.toggle("hidden", usedAd);
          overlay.classList.remove("hidden");
          if (window.PlayDeskAds) window.PlayDeskAds.onNaturalTransition();
          return;
        }
      }
    }

    for (let i = plates.length - 1; i >= 0; i--) {
      const p = plates[i];
      p.x += p.spd * dt;
      let matched = false;
      for (let s = 0; s < 4; s++) {
        const g = seats[s];
        if (g && g.dish === p.dish && Math.abs(p.x - seatX(s)) < 36) {
          const tip = Math.round(15 + (g.pat / g.maxPat) * 25);
          tips += tip;
          served++;
          seats[s] = null;
          sfx("serve");
          pops.push({ x: seatX(s), y: H * 0.30, text: "+$" + tip, life: 0.95, color: "#4ade80" });
          matched = true;
          syncHud();
          break;
        }
      }
      if (matched || p.x > W + 40) plates.splice(i, 1);
    }

    for (let i = pops.length - 1; i >= 0; i--) {
      pops[i].y -= 36 * dt; pops[i].life -= dt;
      if (pops[i].life <= 0) pops.splice(i, 1);
    }
  }

  function render() {
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, "#1c1026");
    bg.addColorStop(1, "#0f0917");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    const beltY = H * 0.56;
    ctx.fillStyle = "#1e293b";
    ctx.fillRect(0, beltY - 38, W, 76);
    ctx.strokeStyle = "#fb7185"; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(0, beltY - 38); ctx.lineTo(W, beltY - 38); ctx.moveTo(0, beltY + 38); ctx.lineTo(W, beltY + 38); ctx.stroke();

    ctx.strokeStyle = "rgba(255,255,255,0.14)";
    ctx.lineWidth = 2;
    for (let x = beltOff - 48; x < W; x += 48) {
      ctx.beginPath(); ctx.moveTo(x, beltY - 36); ctx.lineTo(x, beltY + 36); ctx.stroke();
    }

    for (let i = 0; i < 4; i++) {
      const sx = seatX(i), sy = H * 0.34;
      ctx.fillStyle = "rgba(30, 41, 59, 0.7)";
      ctx.beginPath(); ctx.roundRect(sx - 58, sy - 70, 116, 126, 16); ctx.fill();
      const g = seats[i];
      if (!g) continue;
      const d = DISHES[g.dish];
      ctx.fillStyle = "#f8fafc";
      ctx.beginPath(); ctx.arc(sx, sy - 24, 24, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = d.color;
      ctx.beginPath(); ctx.roundRect(sx - 36, sy + 8, 72, 26, 8); ctx.fill();
      ctx.fillStyle = "#0f172a";
      ctx.font = "800 11px system-ui"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(d.name.slice(2), sx, sy + 21);

      const pct = Math.max(0, g.pat / g.maxPat);
      ctx.fillStyle = "rgba(0,0,0,0.5)";
      ctx.fillRect(sx - 44, sy + 42, 88, 6);
      ctx.fillStyle = pct > 0.35 ? "#4ade80" : "#f43f5e";
      ctx.fillRect(sx - 44, sy + 42, 88 * pct, 6);
    }

    for (const p of plates) {
      const d = DISHES[p.dish];
      ctx.fillStyle = "#f8fafc";
      ctx.beginPath(); ctx.arc(p.x, beltY, 24, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = d.color;
      ctx.beginPath(); ctx.roundRect(p.x - 14, beltY - 9, 28, 18, 6); ctx.fill();
    }

    for (const p of pops) {
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.fillStyle = p.color;
      ctx.font = "800 20px system-ui";
      ctx.textAlign = "center";
      ctx.fillText(p.text, p.x, p.y);
    }
    ctx.globalAlpha = 1;
  }

  window.addEventListener("keydown", (e) => {
    if (e.key === "1") sendPlate(0);
    if (e.key === "2") sendPlate(1);
    if (e.key === "3") sendPlate(2);
    if (e.key === "4") sendPlate(3);
  });

  muteBtn.addEventListener("click", () => { muted = !muted; muteBtn.textContent = muted ? "MUTE" : "SFX"; });
  playBtn.addEventListener("click", () => { initAudio(); resetGame(); state = "playing"; overlay.classList.add("hidden"); });
  adBtn.addEventListener("click", () => {
    if (usedAd) return;
    const go = () => { usedAd = true; lives = 3; seats = [null, null, null, null]; spawnGuest(); state = "playing"; overlay.classList.add("hidden"); syncHud(); };
    if (window.PlayDeskAds) window.PlayDeskAds.requestRewarded(go, go); else go();
  });

  let last = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (!THUMB_MODE) update(dt);
    render();
    requestAnimationFrame(loop);
  }

  window.addEventListener("resize", resize);
  buildButtons();
  resize();

  if (THUMB_MODE) {
    state = "playing";
    overlay.classList.add("hidden");
    tips = 640; served = 21; lives = 3;
    seats = [
      { dish: 0, pat: 7, maxPat: 9 },
      { dish: 1, pat: 5, maxPat: 9 },
      { dish: 2, pat: 8, maxPat: 9 },
      { dish: 3, pat: 6, maxPat: 9 }
    ];
    plates = [
      { x: W * 0.28, dish: 0, spd: 0 },
      { x: W * 0.52, dish: 2, spd: 0 },
      { x: W * 0.74, dish: 3, spd: 0 }
    ];
    pops = [{ x: W * 0.40, y: H * 0.22, text: "+$36", life: 1, color: "#4ade80" }];
    syncHud();
  }

  requestAnimationFrame(loop);
})();
