/* ============================================================
   海拉鲁手绘本 · 手绘引擎
   1. 自动复描（把每条墨线轻轻重描一遍，像铅笔打稿）
   2. 描边自绘动画（线条自己画出来）
   3. 滚动出场
   4. 铅笔笔迹
   ============================================================ */
(() => {
  "use strict";

  const REDUCED = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const SVG_NS = "http://www.w3.org/2000/svg";
  const rand = (a, b) => a + Math.random() * (b - a);

  /* ------------------------------------------------------------
     1. 自动复描：每条墨线旁再画一遍，模拟手抖重描
     ------------------------------------------------------------ */
  const lineEls = (root) =>
    Array.from(
      root.querySelectorAll("path.ln, line.ln, circle.ln, rect.ln, ellipse.ln, polyline.ln, polygon.ln")
    );

  function buildGhosts(scope = document) {
    scope.querySelectorAll("svg.art, .hero-art svg, .fairy, .scroll-hint svg").forEach((art) => {
      if (art.dataset.ghosted === "1") return;
      art.dataset.ghosted = "1";
      if (art.closest("[data-no-ghost]") || art.dataset.noGhost === "1") return;

      lineEls(art).forEach((el) => {
        if (el.classList.contains("ln--ghost")) return;
        const ghost = el.cloneNode(true);
        ghost.classList.add("ln--ghost");
        ghost.removeAttribute("filter");
        ghost.removeAttribute("data-ghosted");
        // 轻微错位 + 抖动，制造“描了两遍”的感觉
        const dx = rand(-1.5, 1.5).toFixed(2);
        const dy = rand(-1.5, 1.5).toFixed(2);
        const rot = rand(-0.5, 0.5).toFixed(2);
        ghost.setAttribute(
          "transform",
          `${el.getAttribute("transform") || ""} translate(${dx} ${dy}) rotate(${rot} 0 0)`
        );
        el.parentNode.insertBefore(ghost, el.nextSibling);
      });
    });
  }

  /* ------------------------------------------------------------
     2. 描边自绘动画
     ------------------------------------------------------------ */
  function prepareDraw(art) {
    if (art.dataset.drawPrepared === "1") return;
    art.dataset.drawPrepared = "1";

    const strokes = lineEls(art).filter((el) => !el.classList.contains("ln--ghost"));
    strokes.forEach((el, i) => {
      // 本来就是虚线的装饰线（批注引线、旅途虚线）不能参与“自绘”动画，
      // 否则 stroke-dasharray 会被覆盖成长度值，画完就变成实线了。
      if (el.hasAttribute("stroke-dasharray")) {
        el.style.setProperty("--o", el.getAttribute("opacity") || "1");
        el.style.setProperty("--delay", (0.3 + i * 0.02).toFixed(3) + "s");
        el.classList.add("line-fade");
        return;
      }

      let len = 0;
      try {
        len = el.getTotalLength();
      } catch (e) {
        len = 0;
      }
      if (!len || !isFinite(len)) return;
      el.style.setProperty("--len", len.toFixed(1));
      el.style.setProperty("--dur", (0.55 + Math.min(len / 900, 1.1)).toFixed(2) + "s");
      el.style.setProperty("--delay", (i * 0.022).toFixed(3) + "s");
      el.classList.add("draw-ready");
      el.dataset.drawIndex = i;
    });

    art.querySelectorAll(".wash").forEach((w, i) => {
      w.classList.add("wash-ready");
      w.style.setProperty("--delay", (0.5 + i * 0.18).toFixed(2) + "s");
    });

    // 复描线也要淡入
    art.querySelectorAll(".ln--ghost").forEach((g, i) => {
      g.style.opacity = "0";
      g.style.transition = `opacity .8s ease ${(0.6 + i * 0.02).toFixed(2)}s`;
    });
  }

  function playDraw(art) {
    if (art.dataset.played === "1" && !art.dataset.replay) return;
    art.dataset.played = "1";
    delete art.dataset.replay;

    const strokes = art.querySelectorAll(".draw-ready");
    // 先归位，再触发，保证可重播
    strokes.forEach((el) => el.classList.remove("draw-go"));
    void art.getBoundingClientRect();
    strokes.forEach((el) => el.classList.add("draw-go"));

    art.querySelectorAll(".wash-ready").forEach((w) => w.classList.add("wash-go"));
    art.querySelectorAll(".line-fade").forEach((el) => el.classList.add("is-on"));
    art.querySelectorAll(".ln--ghost").forEach((g) => (g.style.opacity = ""));
  }

  /* ------------------------------------------------------------
     3. 滚动出场
     ------------------------------------------------------------ */
  function initReveal() {
    const targets = document.querySelectorAll("[data-reveal]");
    const arts = document.querySelectorAll("svg.art, .hero-art svg");

    arts.forEach(prepareDraw);

    if (!("IntersectionObserver" in window) || REDUCED) {
      targets.forEach((t) => t.classList.add("is-in"));
      arts.forEach(playDraw);
      return;
    }

    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          const el = entry.target;
          el.classList.add("is-in");
          el.querySelectorAll("svg.art, .hero-art svg").forEach(playDraw);
          if (el.matches("svg.art, .hero-art svg")) playDraw(el);
          io.unobserve(el);
        });
      },
      { rootMargin: "0px 0px -12% 0px", threshold: 0.12 }
    );

    targets.forEach((t) => io.observe(t));

    // 没有 data-reveal 的插画也要能画出来
    const io2 = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          playDraw(entry.target);
          io2.unobserve(entry.target);
        });
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.08 }
    );
    arts.forEach((a) => {
      if (!a.closest("[data-reveal]")) io2.observe(a);
    });
  }

  /* ------------------------------------------------------------
     4. 重画一遍
     ------------------------------------------------------------ */
  function initRedraw() {
    const btn = document.getElementById("redraw");
    if (!btn) return;
    btn.addEventListener("click", () => {
      const arts = document.querySelectorAll("svg.art, .hero-art svg");
      arts.forEach((art) => {
        art.dataset.replay = "1";
        art.querySelectorAll(".draw-ready").forEach((el) => el.classList.remove("draw-go"));
        art.querySelectorAll(".wash-ready").forEach((w) => w.classList.remove("wash-go"));
        art.querySelectorAll(".line-fade").forEach((el) => el.classList.remove("is-on"));
        art.querySelectorAll(".ln--ghost").forEach((g) => (g.style.opacity = "0"));
      });
      void document.body.offsetWidth;
      arts.forEach((art, i) => {
        window.setTimeout(() => {
          art.querySelectorAll(".draw-ready").forEach((el) => el.classList.add("draw-go"));
          art.querySelectorAll(".wash-ready").forEach((w) => w.classList.add("wash-go"));
          art.querySelectorAll(".line-fade").forEach((el) => el.classList.add("is-on"));
          art.querySelectorAll(".ln--ghost").forEach((g) => (g.style.opacity = ""));
        }, i * 90);
      });
      btn.textContent = "再画一遍 ✎";
    });
  }

  /* ------------------------------------------------------------
     5. 铅笔笔迹：跟随鼠标的淡淡铅笔线
     ------------------------------------------------------------ */
  function initPencil() {
    if (REDUCED || window.matchMedia("(pointer: coarse)").matches) return;
    const canvas = document.getElementById("pencilTrail");
    if (!canvas) return;
    const ctx = canvas.getContext("2d");

    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = window.innerWidth * dpr;
      canvas.height = window.innerHeight * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
    };
    resize();
    window.addEventListener("resize", resize);

    let last = null;
    let idle = 0;

    window.addEventListener("pointermove", (e) => {
      if (e.pointerType !== "mouse") return;
      const p = { x: e.clientX, y: e.clientY };
      if (last) {
        // 轻微抖动，像铅笔在纸上蹭
        const jx = rand(-0.7, 0.7);
        const jy = rand(-0.7, 0.7);
        ctx.strokeStyle = "rgba(72, 62, 52, 0.30)";
        ctx.lineWidth = rand(1, 1.9);
        ctx.beginPath();
        ctx.moveTo(last.x + jx, last.y + jy);
        ctx.quadraticCurveTo((last.x + p.x) / 2 + rand(-2, 2), (last.y + p.y) / 2 + rand(-2, 2), p.x, p.y);
        ctx.stroke();
      }
      last = p;
      idle = 0;
    });

    window.addEventListener("pointerleave", () => (last = null));

    (function tick() {
      idle++;
      // 笔迹慢慢被擦掉
      ctx.globalCompositeOperation = "destination-out";
      ctx.fillStyle = `rgba(0,0,0,${idle > 40 ? 0.06 : 0.012})`;
      ctx.fillRect(0, 0, window.innerWidth, window.innerHeight);
      ctx.globalCompositeOperation = "source-over";
      requestAnimationFrame(tick);
    })();
  }

  /* ------------------------------------------------------------
     6. 封面视差
     ------------------------------------------------------------ */
  function initParallax() {
    if (REDUCED) return;
    const art = document.querySelector(".hero-art");
    const fairies = document.querySelectorAll(".fairy");
    if (!art) return;
    let ticking = false;
    const update = () => {
      const y = window.scrollY;
      if (y < window.innerHeight * 1.2) {
        art.style.transform = `translate3d(0, ${(y * 0.12).toFixed(1)}px, 0)`;
        fairies.forEach((f, i) => {
          f.style.setProperty("--px", (y * (0.05 + i * 0.03)).toFixed(1) + "px");
          f.style.marginTop = (y * (0.04 + i * 0.025)).toFixed(1) + "px";
        });
      }
      ticking = false;
    };
    window.addEventListener(
      "scroll",
      () => {
        if (!ticking) {
          ticking = true;
          requestAnimationFrame(update);
        }
      },
      { passive: true }
    );
  }

  /* ------------------------------------------------------------
     7. 卡片轻微倾斜（每张都不一样，像随手贴上去的）
     ------------------------------------------------------------ */
  function initTilts() {
    document.querySelectorAll(".card").forEach((c) => {
      c.style.setProperty("--tilt", rand(-1.6, 1.6).toFixed(2) + "deg");
    });
    document.querySelectorAll(".virtue").forEach((c) => {
      c.style.setProperty("--tilt", rand(-1.2, 1.2).toFixed(2) + "deg");
    });
  }

  /* ------------------------------------------------------------
     8. 右侧章节索引：按页面里的章节自动生成，并高亮当前所在章
     ------------------------------------------------------------ */
  function initRail() {
    const rail = document.getElementById("rail");
    if (!rail) return;

    const sections = Array.from(document.querySelectorAll("main > section.sheet[id]"));
    if (!sections.length) return;

    const links = new Map();
    sections.forEach((sec) => {
      const num = (sec.querySelector(".sec-num") || {}).textContent || "";
      const title = (sec.querySelector(".sec-title") || {}).textContent || sec.id;
      const a = document.createElement("a");
      a.href = "#" + sec.id;
      a.dataset.target = sec.id;
      const label = document.createElement("i");
      label.textContent = `${num.trim()} ${title.trim()}`.trim();
      const tick = document.createElement("b");
      a.append(label, tick);
      rail.append(a);
      links.set(sec.id, a);
    });

    if (!("IntersectionObserver" in window)) return;

    const setActive = (id) => {
      links.forEach((el, key) => el.classList.toggle("is-active", key === id));
    };

    // 只看视口中间那一条横带，落在带子里的章节就是“当前章节”
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) setActive(entry.target.id);
        });
      },
      { rootMargin: "-45% 0px -45% 0px", threshold: 0 }
    );
    sections.forEach((sec) => io.observe(sec));
    setActive(sections[0].id);
  }

  /* ------------------------------------------------------------
     9. 提灯模式：把纸变成夜里的一张纸，光晕跟着鼠标走
     ------------------------------------------------------------ */
  function initLamp() {
    const btn = document.getElementById("lamp");
    const glow = document.getElementById("lampGlow");
    if (!btn) return;

    const KEY = "hyrule-lamp";
    const root = document.documentElement;

    const setOn = (on) => {
      root.classList.toggle("lamp-on", on);
      btn.setAttribute("aria-pressed", String(on));
      btn.textContent = on ? "吹熄提灯 🌙" : "点亮提灯 🏮";
      try {
        localStorage.setItem(KEY, on ? "1" : "0");
      } catch (e) {
        /* 隐私模式下写不了，忽略 */
      }
    };

    let saved = null;
    try {
      saved = localStorage.getItem(KEY);
    } catch (e) {}
    setOn(saved === "1");

    btn.addEventListener("click", () => setOn(!root.classList.contains("lamp-on")));

    // 光晕跟随鼠标（触屏和「减少动效」下不做）
    if (!glow || REDUCED || window.matchMedia("(pointer: coarse)").matches) return;
    let raf = 0;
    window.addEventListener(
      "pointermove",
      (e) => {
        if (e.pointerType !== "mouse" || raf) return;
        raf = requestAnimationFrame(() => {
          glow.style.setProperty("--lx", e.clientX.toFixed(0) + "px");
          glow.style.setProperty("--ly", e.clientY.toFixed(0) + "px");
          raf = 0;
        });
      },
      { passive: true }
    );
  }

  /* ------------------------------------------------------------
     启动
     ------------------------------------------------------------ */
  function boot() {
    initTilts();
    buildGhosts();
    initReveal();
    initRedraw();
    initPencil();
    initParallax();
    initRail();
    initLamp();
    document.documentElement.classList.add("js-ready");
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
