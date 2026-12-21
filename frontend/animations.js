/* ColdChain AI — Lightweight Landing Page Motion
 * Pure vanilla JS · Zero external dependencies · Respects prefers-reduced-motion
 */

(() => {
  "use strict";

  const landing = document.getElementById("landing-page");
  if (!landing) return;

  const prefersReducedMotion =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const previewCard = landing.querySelector(".hero-preview-card");

  if (prefersReducedMotion) {
    if (previewCard) previewCard.classList.add("is-drawn");
    return;
  }

  landing.classList.add("motion-ready");

  /* 1. Hero Entrance Choreography */
  function initHeroEntrance() {
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        landing.classList.add("hero-entered");
      });
    });

    window.setTimeout(() => {
      landing.classList.add("hero-tilt-active");
    }, 950);
  }

  /* 2. SVG Temperature Curve Stroke Draw + Stop Dot Pulse */
  function initChartStrokeDraw() {
    if (!previewCard) return;
    const line = previewCard.querySelector(".preview-line");

    if (!line || typeof line.getTotalLength !== "function") {
      previewCard.classList.add("is-drawn");
      return;
    }

    const length = line.getTotalLength();
    line.style.strokeDasharray = `${length}`;
    line.style.strokeDashoffset = `${length}`;
    line.style.transition = "none";

    window.setTimeout(() => {
      void line.getBoundingClientRect();
      line.style.transition = "stroke-dashoffset 1050ms cubic-bezier(0.22, 1, 0.36, 1)";
      line.style.strokeDashoffset = "0";

      window.setTimeout(() => {
        previewCard.classList.add("is-drawn");
      }, 720);
    }, 360);
  }

  /* 3. Smooth -72.4 °C Temperature Counter */
  function initTempCounter() {
    const tempEl = document.getElementById("preview-temp-value");
    if (!tempEl) return;

    const from = -60.0;
    const to = -72.4;
    const duration = 1100;
    const delay = 380;
    const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);

    window.setTimeout(() => {
      let startTime = null;
      const tick = (timestamp) => {
        if (startTime === null) startTime = timestamp;
        const progress = Math.min((timestamp - startTime) / duration, 1);
        const value = from + (to - from) * easeOutCubic(progress);
        tempEl.textContent = `${value.toFixed(1)} \u00b0C`;

        if (progress < 1) {
          window.requestAnimationFrame(tick);
        } else {
          tempEl.textContent = `${to.toFixed(1)} \u00b0C`;
        }
      };

      window.requestAnimationFrame(tick);
    }, delay);
  }

  /* 4. Restrained Micro-Tilt on Hero Preview Frame */
  function initHeroTilt() {
    const isFinePointer =
      typeof window.matchMedia === "function" && window.matchMedia("(pointer: fine)").matches;
    if (!isFinePointer) return;

    const hero = landing.querySelector(".landing-hero");
    const frame = landing.querySelector(".hero-preview-frame");
    if (!hero || !frame) return;

    const maxDeg = 2.8;
    const maxShift = 5;
    let targetX = 0;
    let targetY = 0;
    let currentX = 0;
    let currentY = 0;
    let rafId = null;

    const render = () => {
      currentX += (targetX - currentX) * 0.1;
      currentY += (targetY - currentY) * 0.1;

      frame.style.setProperty("--tilt-x", `${(-currentY * maxDeg).toFixed(2)}deg`);
      frame.style.setProperty("--tilt-y", `${(currentX * maxDeg).toFixed(2)}deg`);
      frame.style.setProperty("--shift-x", `${(currentX * maxShift).toFixed(2)}px`);
      frame.style.setProperty("--shift-y", `${(currentY * maxShift).toFixed(2)}px`);

      if (Math.abs(targetX - currentX) > 0.002 || Math.abs(targetY - currentY) > 0.002) {
        rafId = window.requestAnimationFrame(render);
      } else {
        rafId = null;
      }
    };

    const schedule = () => {
      if (rafId === null) rafId = window.requestAnimationFrame(render);
    };

    hero.addEventListener("pointermove", (event) => {
      if (landing.classList.contains("hidden")) return;
      const rect = hero.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const nx = (event.clientX - rect.left) / rect.width - 0.5;
      const ny = (event.clientY - rect.top) / rect.height - 0.5;
      targetX = Math.max(-1, Math.min(1, nx * 2));
      targetY = Math.max(-1, Math.min(1, ny * 2));
      schedule();
    });

    hero.addEventListener("pointerleave", () => {
      targetX = 0;
      targetY = 0;
      schedule();
    });
  }

  const boot = () => {
    initHeroEntrance();
    initChartStrokeDraw();
    initTempCounter();
    initHeroTilt();
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot, { once: true });
  } else {
    boot();
  }
})();
