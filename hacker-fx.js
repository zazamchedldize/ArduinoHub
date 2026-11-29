/* =====================================================
   ARDUINOHUB — DOOMSDAY FX (hacker-fx.js)
   ჩართე script.js-ის ქვემოთ, </body>-ის წინ
   ===================================================== */
(() => {
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ===== Doomsday ქარიშხალი (ნაპერწკლები, ფერფლი, ელვა) + მაუსის ნათება ===== */
  if (!reduce) {
    const c = document.createElement("canvas");
    c.id = "fx-rain"; // id უცვლელია: winter.css ამით თიშავს
    document.body.prepend(c);
    const ctx = c.getContext("2d");
    let parts = [];
    let bolt = null;
    let nextBolt = performance.now() + 4000;
    let last = 0;

    const rnd = (min, max) => min + Math.random() * (max - min);

    const spawn = (anywhere) => {
      const ember = Math.random() < 0.6;
      return {
        ember,
        x: rnd(0, c.width),
        y: anywhere ? rnd(0, c.height) : ember ? c.height + 10 : -10,
        r: ember ? rnd(0.8, 2.4) : rnd(0.6, 1.8),
        vy: ember ? rnd(-1.4, -0.4) : rnd(0.3, 0.9),
        phase: rnd(0, 6.28),
      };
    };

    const resize = () => {
      c.width = innerWidth;
      c.height = innerHeight;
      const count = Math.min(110, Math.round((c.width * c.height) / 14000));
      parts = Array.from({ length: count }, () => spawn(true));
    };
    resize();
    addEventListener("resize", resize);

    // დატოტვილი ელვა
    const makeBolt = (now) => {
      const paths = [];
      const walk = (x, y, steps, width) => {
        const path = { width, points: [[x, y]] };
        for (let i = 0; i < steps; i++) {
          x += rnd(-34, 34);
          y += rnd(18, 46);
          path.points.push([x, y]);
          if (width > 1.5 && Math.random() < 0.18) walk(x, y, 4, 1);
        }
        paths.push(path);
      };
      walk(rnd(c.width * 0.1, c.width * 0.9), -10, Math.round(rnd(9, 15)), 2.2);
      return { paths, born: now };
    };

    const frame = (now) => {
      requestAnimationFrame(frame);
      if (now - last < 33) return; // ~30 კადრი წამში
      last = now;
      if (document.body.classList.contains("winter-mode")) return;

      ctx.clearRect(0, 0, c.width, c.height);

      if (now > nextBolt) {
        bolt = makeBolt(now);
        nextBolt = now + rnd(8000, 16000);
      }

      if (bolt) {
        const life = 1 - (now - bolt.born) / 700;
        if (life <= 0) {
          bolt = null;
        } else {
          // რბილი, ერთჯერადად ჩამქრალი ნათება (ციმციმის გარეშე)
          ctx.fillStyle = `rgba(47, 224, 140, ${0.07 * life})`;
          ctx.fillRect(0, 0, c.width, c.height);
          ctx.strokeStyle = `rgba(200, 255, 226, ${life})`;
          ctx.shadowColor = "#2fe08c";
          ctx.shadowBlur = 18;
          bolt.paths.forEach((p) => {
            ctx.lineWidth = p.width;
            ctx.beginPath();
            p.points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
            ctx.stroke();
          });
          ctx.shadowBlur = 0;
        }
      }

      parts.forEach((p, i) => {
        p.y += p.vy;
        p.x += Math.sin(now / 900 + p.phase) * 0.5 + 0.25;
        if (p.y < -12 || p.y > c.height + 12 || p.x > c.width + 12) {
          parts[i] = spawn(false);
          return;
        }
        ctx.fillStyle = p.ember
          ? `rgba(92, 240, 168, ${0.55 + 0.35 * Math.sin(now / 300 + p.phase)})`
          : "rgba(185, 199, 193, 0.4)";
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, 6.2832);
        ctx.fill();
      });
    };
    requestAnimationFrame(frame);

    const glow = document.createElement("div");
    glow.id = "fx-cursor";
    document.body.appendChild(glow);
    addEventListener("pointermove", (e) => {
      glow.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`;
    });
  }

  /* ===== მაგია: რუნების წრე, ნამსხვრევები, ენერგიის კვალი =====
     ყველა სიმბოლო აქვე გენერირდება. /winter რეჟიმში CSS ყველაფერს მალავს. */
  (() => {
    const NS = "http://www.w3.org/2000/svg";
    const mobile = matchMedia("(max-width: 700px)").matches;
    const isWinter = () => document.documentElement.classList.contains("winter-mode") ||
      document.body.classList.contains("winter-mode");

    // მუდმივი "შემთხვევითობა", რომ რუნები ყოველ გვერდზე ერთნაირი იყოს
    let seed = 7;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

    // რუნა: ვერტიკალური ღერძი და რამდენიმე დახრილი შტრიხი
    const rune = () => {
      const pick = (a) => a[Math.floor(rand() * a.length)];
      let d = "M0 -9V9";
      for (let i = 0; i < 3; i++) {
        d += `M${pick([-5, 0, 5])} ${pick([-9, -4, 0])}L${pick([-5, 0, 5])} ${pick([0, 4, 9])}`;
      }
      return d;
    };

    const el = (tag, attrs, parent) => {
      const n = document.createElementNS(NS, tag);
      Object.entries(attrs).forEach(([k, v]) => n.setAttribute(k, v));
      if (parent) parent.appendChild(n);
      return n;
    };

    const polygon = (n, r, step = 1) =>
      Array.from({ length: n }, (_, i) => {
        const a = (((i * step) % n) / n) * Math.PI * 2 - Math.PI / 2;
        return `${(Math.cos(a) * r).toFixed(1)},${(Math.sin(a) * r).toFixed(1)}`;
      }).join(" ");

    /* დიდი ჯადოსნური წრე: ფენები სხვადასხვა მიმართულებით ტრიალებს */
    const sigil = el("svg", { viewBox: "-300 -300 600 600", id: "doom-sigil", class: "doom-fx", "aria-hidden": "true" });
    const ring = (cls) => el("g", { class: cls }, sigil);
    const circle = (g, r, extra = {}) => el("circle", { r, ...extra }, g);
    const runeBand = (g, r, count, scale) => {
      for (let i = 0; i < count; i++) {
        el("path", { d: rune(), transform: `rotate(${(i * 360) / count}) translate(0 ${-r}) scale(${scale})` }, g);
      }
    };

    const outer = ring("doom-spin");
    circle(outer, 292); circle(outer, 258);
    runeBand(outer, 275, 40, 1.2);

    const ticks = ring("doom-spin rev");
    circle(ticks, 240, { "stroke-dasharray": "2 10", "stroke-width": 7 });
    circle(ticks, 222);

    const star = ring("doom-spin slow");
    el("polygon", { points: polygon(7, 220, 3) }, star);
    el("polygon", { points: polygon(7, 150) }, star);
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 - Math.PI / 2;
      circle(star, 17, { cx: Math.cos(a) * 220, cy: Math.sin(a) * 220 });
    }

    const inner = ring("doom-spin rev fast");
    circle(inner, 112); circle(inner, 84);
    runeBand(inner, 98, 18, 0.85);

    const core = ring("doom-spin fast");
    el("polygon", { points: polygon(3, 82) }, core);
    el("polygon", { points: polygon(3, 82), transform: "rotate(180)" }, core);
    circle(core, 28, { class: "doom-core" });

    document.body.appendChild(sigil);

    /* მოტივტივე ნამსხვრევები და რუნები */
    const field = document.createElement("div");
    field.id = "doom-field";
    field.className = "doom-fx";
    field.setAttribute("aria-hidden", "true");
    const total = mobile ? 9 : 20;
    for (let i = 0; i < total; i++) {
      const item = document.createElement("span");
      const isRune = i % 2 === 0;
      item.className = isRune ? "doom-rune" : "doom-shard";
      // კიდეებთან მეტი, რომ ტექსტი არ დაიფაროს
      const edge = rand() * 24;
      item.style.cssText =
        `left:${i % 4 < 2 ? edge : 74 + edge}%;--s:${Math.round(14 + rand() * 26)}px;` +
        `--d:${(14 + rand() * 16).toFixed(1)}s;--dl:-${(rand() * 28).toFixed(1)}s;--x:${Math.round(rand() * 120 - 60)}px`;
      if (isRune) {
        const svg = el("svg", { viewBox: "-9 -12 18 24" }, item);
        el("path", { d: rune() }, svg);
      }
      field.appendChild(item);
    }
    document.body.appendChild(field);

    if (reduce) return;

    /* ალისფერი განზომილების წრე: ჩანს მხოლოდ ფონის გახლეჩის შემდეგ */
    const chaos = el("svg", { viewBox: "-300 -300 600 600", id: "chaos-sigil", class: "doom-fx", "aria-hidden": "true" });
    const layer = (cls) => el("g", { class: cls }, chaos);

    const rim = layer("doom-spin rev");
    circle(rim, 294); circle(rim, 286); circle(rim, 246);
    runeBand(rim, 266, 32, 1.35);

    const squares = layer("doom-spin slow");
    for (let i = 0; i < 3; i++) {
      el("polygon", { points: polygon(4, 244), transform: `rotate(${i * 30})` }, squares);
    }

    const web = layer("doom-spin fast");
    el("polygon", { points: polygon(8, 170, 3) }, web);
    circle(web, 170); circle(web, 128, { "stroke-dasharray": "18 8 3 8" });

    const heart = layer("doom-spin rev fast");
    runeBand(heart, 94, 12, 1.2);
    circle(heart, 66);
    for (let i = 0; i < 6; i++) {
      el("ellipse", { rx: 20, ry: 66, transform: `rotate(${i * 30})` }, heart);
    }
    document.body.appendChild(chaos);

    /* ფონის გახლეჩა ყოველ 5-10 წამში */
    const rift = document.createElement("div");
    rift.id = "doom-rift";
    rift.className = "doom-fx";
    rift.setAttribute("aria-hidden", "true");
    rift.innerHTML = "<i></i>";
    document.body.appendChild(rift);

    const root = document.documentElement;
    const nextRift = () => {
      setTimeout(() => {
        if (document.hidden || isWinter()) { nextRift(); return; }
        rift.classList.add("open");
        // ფერი იცვლება მაშინ, როცა ნაპრალი ყველაზე ფართოა
        setTimeout(() => root.classList.toggle("rift-crimson"), 550);
        setTimeout(() => { rift.classList.remove("open"); nextRift(); }, 1200);
      }, 5000 + Math.random() * 5000);
    };
    nextRift();

    /* ენერგიის კვალი მაუსზე და აფეთქება დაჭერისას */
    const canvas = document.createElement("canvas");
    canvas.id = "doom-magic";
    canvas.className = "doom-fx";
    document.body.appendChild(canvas);
    const g = canvas.getContext("2d");
    let sparks = [], waves = [], running = false;

    const size = () => { canvas.width = innerWidth; canvas.height = innerHeight; };
    size();
    addEventListener("resize", size);

    const add = (x, y, speed, life) => {
      const a = Math.random() * Math.PI * 2;
      const v = Math.random() * speed;
      sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 0.3, life, max: life });
    };

    const tick = () => {
      g.clearRect(0, 0, canvas.width, canvas.height);
      g.globalCompositeOperation = "lighter";

      sparks = sparks.filter((p) => --p.life > 0);
      sparks.forEach((p) => {
        p.x += p.vx; p.y += p.vy; p.vx *= 0.95; p.vy *= 0.95;
        const k = p.life / p.max;
        g.strokeStyle = `rgba(125, 255, 190, ${k})`;
        g.lineWidth = 2.4 * k + 0.4;
        g.beginPath();
        g.moveTo(p.x, p.y);
        g.lineTo(p.x - p.vx * 3, p.y - p.vy * 3 + 1);
        g.stroke();
      });

      waves = waves.filter((w) => ++w.t < 34);
      waves.forEach((w) => {
        const k = 1 - w.t / 34;
        const r = 8 + w.t * 3;
        g.save();
        g.translate(w.x, w.y);
        g.rotate(w.t * 0.05);
        g.strokeStyle = `rgba(61, 255, 160, ${k})`;
        g.lineWidth = 2;
        g.beginPath(); g.arc(0, 0, r, 0, 6.2832); g.stroke();
        g.beginPath();
        for (let i = 0; i <= 6; i++) {
          const a = (i * 2 / 6) * Math.PI * 2 + (i > 3 ? Math.PI / 3 : 0);
          g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        g.stroke();
        g.restore();
      });

      if (sparks.length || waves.length) requestAnimationFrame(tick);
      else { running = false; g.clearRect(0, 0, canvas.width, canvas.height); }
    };
    const start = () => { if (!running) { running = true; requestAnimationFrame(tick); } };

    addEventListener("pointermove", (e) => {
      if (isWinter() || e.pointerType !== "mouse" || sparks.length > 160) return;
      add(e.clientX, e.clientY, 1.4, 28);
      add(e.clientX, e.clientY, 0.8, 18);
      start();
    }, { passive: true });

    addEventListener("pointerdown", (e) => {
      if (isWinter()) return;
      for (let i = 0; i < 34; i++) add(e.clientX, e.clientY, 8, 40);
      waves.push({ x: e.clientX, y: e.clientY, t: 0 });
      start();
    }, { passive: true });
  })();

  /* ===== Glitch სათაურები ===== */
  document.querySelectorAll("h1").forEach((h) => {
    h.classList.add("glitch");
    h.setAttribute("data-text", h.textContent.trim());
  });

  /* ===== Scroll reveal ===== */
  const targets = document.querySelectorAll(
    ".team-card, [class*='project-card'], [class*='album-card'], .card, .team-intro, .team-footer-message"
  );
  targets.forEach((el) => el.classList.add("fx-reveal"));

  const io = new IntersectionObserver(
    (entries) => {
      entries.forEach((en) => {
        if (en.isIntersecting) {
          setTimeout(() => en.target.classList.add("fx-in"), Number(en.target.dataset.d || 0));
          io.unobserve(en.target);
        }
      });
    },
    { threshold: 0.12 }
  );
  targets.forEach((el, i) => {
    el.dataset.d = (i % 4) * 90;
    io.observe(el);
  });

  /* ===== ნავიგაციის "decode" ეფექტი (მხოლოდ კომპიუტერზე) ===== */
  if (matchMedia("(hover: hover)").matches) {
    const letters = "01<>/\\{}#$%";
    document.querySelectorAll(".site-header nav a").forEach((a) => {
      const txt = a.textContent.trim();
      if (!/^[\u10A0-\u10FF\s]+$/.test(txt)) return;
      let timer = null;
      a.addEventListener("mouseenter", () => {
        if (a.querySelector("i")) return;
        clearInterval(timer);
        let n = 0;
        timer = setInterval(() => {
          a.textContent = txt
            .split("")
            .map((ch, i) =>
              i < n || ch === " " ? ch : letters[Math.floor(Math.random() * letters.length)]
            )
            .join("");
          if (++n > txt.length) {
            clearInterval(timer);
            a.textContent = txt;
          }
        }, 35);
      });
      a.addEventListener("mouseleave", () => {
        clearInterval(timer);
        a.textContent = txt;
      });
    });
  }

  /* ===== Scroll progress + ზემოთ ასვლის ღილაკი ===== */
  const bar = document.createElement("div");
  bar.id = "fx-progress";
  document.body.appendChild(bar);

  const topBtn = document.createElement("div");
  topBtn.id = "fx-top";
  topBtn.setAttribute("aria-label", "ზემოთ");
  topBtn.textContent = "↑";
  topBtn.addEventListener("click", () => scrollTo({ top: 0, behavior: "smooth" }));
  document.body.appendChild(topBtn);

  addEventListener(
    "scroll",
    () => {
      const h = document.documentElement;
      const p = h.scrollTop / (h.scrollHeight - h.clientHeight || 1);
      bar.style.width = p * 100 + "%";
      topBtn.classList.toggle("show", h.scrollTop > 400);
    },
    { passive: true }
  );

  /* ===== ტერმინალის ლოუდერი (ერთხელ სესიაზე) ===== */
  let seen = false;
  try {
    seen = sessionStorage.getItem("fx-booted") === "1";
  } catch (e) {}

  if (!seen && !reduce) {
    const boot = document.createElement("div");
    boot.id = "fx-boot";
    boot.innerHTML =
      "<pre>> ArduinoHub OS v2.0\n> ვამოწმებ სისტემას... OK\n> ვტვირთავ მოდულებს... OK\n> წვდომა დაშვებულია_<span class='bar'><i></i></span></pre>";
    document.body.appendChild(boot);
    setTimeout(() => boot.classList.add("done"), 1700);
    setTimeout(() => boot.remove(), 2400);
    try {
      sessionStorage.setItem("fx-booted", "1");
    } catch (e) {}
  }

  /* ===== 3D tilt ბარათებზე (მხოლოდ კომპიუტერზე) ===== */
  if (!reduce && matchMedia("(hover: hover)").matches) {
    document.querySelectorAll(".team-card").forEach((card) => {
      card.addEventListener("pointermove", (e) => {
        const r = card.getBoundingClientRect();
        const x = (e.clientX - r.left) / r.width - 0.5;
        const y = (e.clientY - r.top) / r.height - 0.5;
        card.style.transform =
          `perspective(800px) rotateY(${x * 8}deg) rotateX(${-y * 8}deg) translateY(-6px)`;
      });
      card.addEventListener("pointerleave", () => {
        card.style.transform = "";
      });
    });
  }

  /* ===== მენიუ იხურება ბმულზე დაჭერისას (მობილურზე) ===== */
  document.querySelectorAll(".site-header nav a").forEach((a) => {
    a.addEventListener("click", () => {
      const t = document.querySelector(".menu-toggle");
      if (t && t.getAttribute("aria-expanded") === "true") t.click();
    });
  });
})();
