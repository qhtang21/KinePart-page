"use strict";

(() => {
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
  const page = document.documentElement;
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const autoplay = !reduceMotion;
  const EASE = "cubic-bezier(.22, .8, .24, 1)";

  function safePlay(video) {
    const promise = video.play();
    if (promise) promise.catch(() => {});
  }

  /* ---------- header, contents list, scroll spy ---------- */
  const hero = $("#top");
  const toc = $("#toc");
  const tocButton = $("#toc-btn");
  const tocLinks = $$("a", toc);
  const sections = $$("[data-nav]");
  const margin = window.matchMedia("(min-width: 1200px)"); // room for the contents list beside the text
  let activeHref = null;
  let reading = false;               // the header is out of the way
  let turn = window.scrollY;         // furthest point reached in the current direction

  function openContents(on) {        // small windows: the button opens the list as a menu
    toc.classList.toggle("is-open", on);
    tocButton.setAttribute("aria-expanded", String(on));
  }

  function onScroll() {
    const y = Math.max(0, window.scrollY);
    const further = y > hero.offsetHeight * 0.55;
    if (margin.matches) {
      reading = further;             // the header goes as the list in the margin comes
    } else if (reading) {
      turn = Math.max(turn, y);
      if (y < 120 || turn - y > 24) { reading = false; turn = y; }
    } else {
      turn = Math.min(turn, y);
      if (y > 160 && y - turn > 12) { reading = true; turn = y; }
    }
    page.classList.toggle("is-reading", reading);
    toc.classList.toggle("is-on", further);
    if (reading) openContents(false);

    let current = null;
    const line = window.innerHeight * 0.38;
    for (const section of sections) {
      if (section.getBoundingClientRect().top <= line) current = section.dataset.nav;
    }
    const max = page.scrollHeight - window.innerHeight;
    if (max - y < 4 && sections.length) current = sections[sections.length - 1].dataset.nav;
    if (current === activeHref) return;
    activeHref = current;
    for (const a of tocLinks) {
      const on = a.getAttribute("href") === current;
      a.classList.toggle("is-active", on);
      if (on) a.setAttribute("aria-current", "location");
      else a.removeAttribute("aria-current");
    }
  }

  let scrollQueued = false;
  window.addEventListener("scroll", () => {
    if (scrollQueued) return;
    scrollQueued = true;
    requestAnimationFrame(() => {
      scrollQueued = false;
      onScroll();
    });
  }, { passive: true });
  window.addEventListener("resize", onScroll);
  onScroll();

  tocButton.addEventListener("click", () => openContents(!toc.classList.contains("is-open")));
  toc.addEventListener("click", (event) => { if (event.target.closest("a")) openContents(false); });
  document.addEventListener("click", (event) => {
    if (!event.target.closest("#toc, #toc-btn")) openContents(false);
  });

  /* ---------- fade in on scroll ---------- */
  const revealObserver = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.add("in");
      revealObserver.unobserve(entry.target);
    }
  }, { threshold: 0.08 });
  for (const el of $$(".reveal")) revealObserver.observe(el);

  /* ---------- selector rows: a pill that slides under the active choice ---------- */
  function selector(root) {
    const row = $(".seg", root);
    const pill = document.createElement("i");
    pill.className = "seg-ind";
    pill.setAttribute("aria-hidden", "true");
    row.prepend(pill);

    const place = () => {
      const button = $(".is-active", row);
      pill.style.width = button.offsetWidth + "px";
      pill.style.height = button.offsetHeight + "px";
      pill.style.transform = "translate(" + button.offsetLeft + "px," + button.offsetTop + "px)";
    };
    // Sizes change when the fonts arrive or the window is resized: follow at once, without sliding.
    const watcher = new ResizeObserver(() => {
      pill.style.transition = "none";
      place();
      void pill.offsetWidth;
      pill.style.transition = "";
    });
    watcher.observe(row);
    for (const button of $$(".seg-btn", row)) watcher.observe(button);

    return place;
  }

  // Between poster and first frame a video can be empty for a moment: the poster stays behind it.
  function keepPoster(video) { video.style.backgroundImage = 'url("' + video.getAttribute("poster") + '")'; }

  // Resolves once a clip that was just given a file has a picture to show, or cannot be loaded.
  const hasPicture = (clip) => new Promise((done) => {
    if (clip.readyState >= 2 || clip.error) { done(); return; }
    for (const type of ["loadeddata", "error"]) clip.addEventListener(type, done, { once: true });
  });

  /* ---------- the strip of Overview ----------
     The chosen clip repeats; another one loads in the layer that is off screen and fades in. */
  class Carousel {
    constructor(root) {
      this.root = root;
      this.stage = $(".carousel-stage", root);
      this.videos = $$(".cv", root);
      this.pills = $$(".c-pill", root);
      this.bars = $$(".c-bar", root);
      this.toggle = $(".stage-toggle", root);
      this.index = 0;
      this.turn = 0;
      this.active = this.videos[0];
      this.playing = autoplay;
      this.visible = false;
      this.started = false;
      this.slide = selector(root);

      this.pills.forEach((pill, i) => pill.addEventListener("click", () => this.go(i)));
      this.toggle.addEventListener("click", (event) => {
        event.stopPropagation();
        this.setPlaying(!this.playing);
      });
      this.stage.addEventListener("click", () => this.setPlaying(!this.playing));
      new IntersectionObserver((entries) => {
        this.visible = entries[entries.length - 1].isIntersecting; // a fast scroll reports "in" and "out" together
        if (this.visible) {
          this.start();
          this.play();
        } else {
          this.active.pause();
        }
      }, { threshold: 0.2 }).observe(this.stage);

      this.updateToggle();
      this.tick = this.tick.bind(this);
      requestAnimationFrame(this.tick);
    }

    play() { if (this.playing && this.visible) safePlay(this.active); }

    fill(video, i) {
      video.preload = "auto";
      video.src = this.pills[i].dataset.src + ".mp4";
    }

    start() {
      if (this.started) return;
      this.started = true;
      this.fill(this.active, this.index);
    }

    go(i) {
      this.start();
      if (!this.playing) {
        this.playing = true;
        this.updateToggle();
      }
      if (i === this.index) {
        this.active.currentTime = 0;
        this.play();
        return;
      }
      this.index = i;
      this.pills.forEach((pill, k) => {
        pill.classList.toggle("is-active", k === i);
        pill.setAttribute("aria-pressed", String(k === i));
      });
      this.slide();
      this.bars.forEach((bar) => { bar.style.transform = "scaleX(0)"; });
      // Load into the layer that is off screen, so a quick second choice keeps the current picture up.
      const previous = this.videos.find((video) => video.classList.contains("is-active"));
      const next = this.videos.find((video) => video !== previous);
      const turn = ++this.turn;
      this.active = next;
      next.removeAttribute("poster"); // it shows the first clip only
      this.fill(next, i);
      this.play(); // phones load a clip only when it is asked to play
      hasPicture(next).then(() => {
        if (turn !== this.turn) return;
        next.classList.add("is-active");
        next.removeAttribute("aria-hidden");
        previous.classList.remove("is-active");
        previous.setAttribute("aria-hidden", "true");
        window.setTimeout(() => { if (this.active !== previous) previous.pause(); }, 750);
        this.play();
      });
    }

    setPlaying(on) {
      this.playing = on;
      this.updateToggle();
      if (on) {
        this.start();
        this.play();
      } else {
        this.active.pause();
      }
    }

    updateToggle() {
      this.toggle.classList.toggle("is-paused", !this.playing);
      this.toggle.setAttribute("aria-label", this.playing ? "Pause featured results" : "Play featured results");
    }

    tick() {
      if (this.visible) {
        const { duration, currentTime } = this.active;
        const p = duration > 0 ? Math.min(1, currentTime / duration) : 0;
        this.bars.forEach((bar, k) => { bar.style.transform = "scaleX(" + (k === this.index ? p : 0) + ")"; });
      }
      requestAnimationFrame(this.tick);
    }
  }

  for (const root of $$("[data-carousel]")) new Carousel(root);

  /* ---------- synced players ----------
     The chosen scene repeats until another one is chosen. Free View switches like Overview: the new scene loads
     in the layer (.cv) that is off screen and fades in, and the button (.c-bar) shows how far the clips are. */
  class SyncGroup {
    constructor(root) {
      this.root = root;
      this.stage = $(".compare-stage", root);
      const layers = $$(".cv", root);
      this.layers = (layers.length ? layers : [this.stage]).map((el) => {
        const cells = $$(".cell", el).map((figure) => ({ figure, track: figure.dataset.track, video: $("video", figure) }));
        const videos = cells.map((cell) => cell.video);
        return { el, cells, videos, lead: $("[data-lead] video", el) || $(".cell-ours video", el) || videos[0] };
      });
      this.layer = this.layers[0]; // the one that plays or loads
      this.shown = this.layer;     // the one on screen
      // Clips live at <base>/<case>/<track>.mp4 with posters at <posters>/<case>/<track>.jpg.
      this.base = root.dataset.base || "assets/scenes";
      this.posterBase = root.dataset.posters || this.base;
      this.pills = $$(".case-pill", root);
      this.playButton = $(".ctl-play", root);
      this.scrub = $(".scrub", root);
      this.time = $(".ctl-time", root);
      this.speedButton = $(".ctl-speed", root);
      this.restartButton = $(".ctl-restart", root);
      this.fullscreenButton = $(".ctl-fs", root);
      this.pill = this.pills.find((pill) => pill.classList.contains("is-active")) || this.pills[0];
      this.loaded = null; // the pill whose scene the clips show
      this.playing = autoplay;
      this.visible = false;
      this.scrubbing = false;
      this.rate = 1;
      this.seconds = 5; // length shown until the clip reports its own
      this.token = 0;
      this.slide = selector(root);

      // Every control is optional: the Free View player has only a play/pause toggle.
      const on = (el, type, fn) => { if (el) el.addEventListener(type, fn); };
      this.pills.forEach((pill) => pill.addEventListener("click", () => this.select(pill)));
      on(this.playButton, "click", () => this.setPlaying(!this.playing));
      on(this.restartButton, "click", () => {
        this.seek(0);
        this.setPlaying(true);
      });
      on(this.speedButton, "click", () => {
        this.rate = this.rate === 1 ? 0.5 : 1;
        this.speedButton.setAttribute("aria-pressed", String(this.rate !== 1));
        this.applyRate();
      });
      on(this.scrub, "input", () => {
        this.scrubbing = true;
        this.pauseVideos();
        this.seek((Number(this.scrub.value) / 1000) * this.duration());
      });
      on(this.scrub, "change", () => {
        this.scrubbing = false;
        if (this.playing && this.visible) this.playVideos();
      });

      if (this.fullscreenButton && document.fullscreenEnabled && this.stage.requestFullscreen) {
        this.fullscreenButton.addEventListener("click", () => {
          const request = document.fullscreenElement === this.stage ? document.exitFullscreen() : this.stage.requestFullscreen();
          if (request) request.catch(() => {});
        });
        this.stage.addEventListener("fullscreenchange", () => {
          const label = document.fullscreenElement === this.stage ? "Exit full screen" : "Full screen";
          this.fullscreenButton.setAttribute("aria-label", label);
          this.fullscreenButton.title = label;
        });
      } else if (this.fullscreenButton) {
        this.fullscreenButton.hidden = true;
      }

      for (const layer of this.layers) {
        for (const { figure, video } of layer.cells) {
          figure.addEventListener("click", () => this.setPlaying(!this.playing));
          video.addEventListener("loadedmetadata", () => this.applyRate());
        }
        layer.lead.addEventListener("ended", () => { if (layer === this.layer) this.onEnded(); });
        layer.lead.addEventListener("timeupdate", () => { if (layer === this.layer) this.resync(); });
      }

      new IntersectionObserver((entries) => {
        this.visible = entries[entries.length - 1].isIntersecting; // a fast scroll reports "in" and "out" together
        if (this.visible) {
          if (this.loaded !== this.pill) this.load(this.pill);
          else if (this.playing) this.playVideos();
        } else {
          this.pauseVideos();
        }
      }, { threshold: 0.2 }).observe(this.stage);

      this.updateButton();
      this.loop = this.loop.bind(this);
      requestAnimationFrame(this.loop);
    }

    get cells() { return this.layer.cells; }
    get videos() { return this.layer.videos; }
    get lead() { return this.layer.lead; }

    duration() {
      const d = this.lead.duration;
      return Number.isFinite(d) && d > 0 ? d : 0;
    }

    // Clips of one scene can hold the same frames at different frame rates (a 12 fps input next to
    // 16 fps renders). Lead time t maps to t * scale in such a clip, which also plays scale times faster.
    scale(video) {
      const a = video.duration, b = this.lead.duration;
      if (video === this.lead || !(a > 0 && b > 0 && Number.isFinite(a) && Number.isFinite(b))) return 1;
      const s = a / b;
      return Math.abs(s - 1) > 0.02 ? s : 1;
    }

    applyRate() {
      for (const video of this.videos) {
        const r = this.rate * this.scale(video);
        video.defaultPlaybackRate = r;
        video.playbackRate = r;
      }
    }

    select(chosen) {
      this.pills.forEach((pill) => {
        const on = pill === chosen;
        pill.classList.toggle("is-active", on);
        pill.setAttribute("aria-pressed", String(on));
      });
      this.slide();
      if (chosen === this.loaded) {
        this.seek(0);
        this.setPlaying(true);
        return;
      }
      this.pill = chosen;
      if (!this.playing && (autoplay || this.layers.length > 1)) {
        this.playing = true;
        this.updateButton();
      }
      this.load(chosen);
    }

    load(pill) {
      const token = ++this.token;
      const first = this.loaded === null; // the right posters are up already
      this.loaded = pill;
      this.render(0); // Clear the previous button and timeline before loading the new scene.
      this.pillBar = $(".c-bar", pill);
      if (this.layers.length === 1) {
        this.root.classList.toggle("is-loading", !first);
        this.pauseVideos();
      } else if (!first) {
        this.layer = this.layers.find((layer) => layer !== this.shown); // the picture stays up until the next scene has one
      }
      // A scene pill may list its own file names, one per cell, when they differ from the cells' defaults.
      const files = pill.dataset.files ? pill.dataset.files.trim().split(/\s+/) : [];
      let waiting = true;
      const ready = this.cells.map(({ video, track }, i) => {
        const clip = pill.dataset.case + "/" + (files[i] || track);
        video.poster = this.posterBase + "/" + clip + ".jpg";
        keepPoster(video);
        video.preload = "auto";
        video.src = this.base + "/" + clip + ".mp4";
        video.defaultPlaybackRate = this.rate;
        video.playbackRate = this.rate;
        if (this.playing && this.visible) safePlay(video); // phones load a clip only when it is asked to play
        return hasPicture(video).then(() => { if (waiting && token === this.token) video.pause(); }); // they start together
      });
      const timeout = new Promise((resolve) => window.setTimeout(resolve, 8000));
      Promise.race([Promise.all(ready), timeout]).then(() => {
        if (token !== this.token) return;
        waiting = false;
        this.root.classList.remove("is-loading");
        this.applyRate();
        this.seek(0);
        this.fadeIn();
        if (this.playing && this.visible) this.playVideos();
      });
    }

    // Brings the layer in use on screen; the one before it fades out and then rests.
    fadeIn() {
      const previous = this.shown;
      if (this.layer === previous) return;
      this.shown = this.layer;
      this.shown.el.classList.add("is-active");
      this.shown.el.removeAttribute("aria-hidden");
      previous.el.classList.remove("is-active");
      previous.el.setAttribute("aria-hidden", "true");
      window.setTimeout(() => { if (previous !== this.shown && previous !== this.layer) previous.videos.forEach((video) => video.pause()); }, 750);
    }

    onEnded() {
      this.seek(0);
      if (this.playing && this.visible) this.playVideos();
    }

    playVideos() {
      const starts = this.videos.map((video) => video.play() || Promise.resolve());
      // Clips start a few ms apart; once all are running, snap followers onto the lead frame.
      Promise.allSettled(starts).then(() => {
        if (!this.playing) return;
        const t = this.lead.currentTime;
        for (const video of this.videos) {
          const target = t * this.scale(video);
          if (video !== this.lead && video.readyState >= 2 && Math.abs(video.currentTime - target) > 0.04) video.currentTime = target;
        }
      });
    }
    pauseVideos() { for (const layer of this.layers) for (const video of layer.videos) video.pause(); }

    seek(t) {
      for (const video of this.videos) {
        if (video.readyState >= 1) video.currentTime = t * this.scale(video);
      }
      this.render(t);
    }

    setPlaying(on) {
      this.playing = on;
      this.updateButton();
      if (!on) {
        this.pauseVideos();
        return;
      }
      if (this.loaded !== this.pill) {
        this.load(this.pill);
      } else if (this.visible) {
        if (this.lead.ended) this.seek(0);
        this.playVideos();
      }
    }

    resync() {
      if (!this.playing || this.scrubbing || this.lead.paused || this.lead.seeking) return;
      // The clips have a single keyframe, so every seek decodes from frame 0 and several seeks at once
      // can fall further behind. Drift is closed with the playback rate; only jump when far off.
      const t = this.lead.currentTime;
      const clips = this.videos.filter((video) => video.readyState >= 1).map((video) => {
        const s = this.scale(video);
        return { video, s, at: video.currentTime / s }; // where the clip is, in lead time
      });
      // A busy computer cannot play a late clip any faster: then the others slow down until it is back.
      const late = clips.filter(({ video, at }) => !video.ended && t - at <= 1).map(({ at }) => at);
      const slowest = Math.min(t, ...late);
      const wait = t - slowest > 0.12;
      for (const { video, s, at } of clips) {
        const behind = t - at;
        let r = 1;
        if (wait) r = 1 - Math.min(0.6, Math.max(0, at - slowest) * 2);
        else if (Math.abs(behind) > 0.04) r = 1 + Math.max(-0.5, Math.min(0.5, behind * 2));
        if (video !== this.lead) {
          if (video.seeking || video.readyState < 2) continue;
          if (Math.abs(behind) > 1) {
            video.currentTime = t * s;
            r = 1;
          }
          if (video.paused && !video.ended) safePlay(video);
        }
        if (video.playbackRate !== r * this.rate * s) video.playbackRate = r * this.rate * s;
      }
    }

    render(t) {
      const d = this.duration();
      const p = d ? Math.min(1, t / d) : 0;
      if (this.pillBar) this.pillBar.style.transform = "scaleX(" + p + ")";
      if (!this.scrub) return;
      this.scrub.value = String(Math.round(p * 1000));
      this.scrub.style.setProperty("--p", (p * 100).toFixed(2) + "%");
      // Whole seconds only: the clips last 5.06 s and should read as 5.
      if (d) this.seconds = Math.round(d);
      const text = Math.min(this.seconds, Math.floor(t)) + " / " + this.seconds + " s";
      if (this.time.value !== text) this.time.value = text;
    }

    loop() {
      if (this.visible && !this.scrubbing) this.render(this.lead.currentTime || 0);
      requestAnimationFrame(this.loop);
    }

    updateButton() {
      if (!this.playButton) return;
      this.playButton.classList.toggle("is-paused", !this.playing);
      this.playButton.setAttribute("aria-label", this.playing ? "Pause comparison" : "Play comparison");
    }
  }

  for (const root of $$("[data-compare]")) new SyncGroup(root);

  /* ---------- clips that play while in view (gallery) ---------- */
  // The source must be set before play(): a load that starts later cancels the pending play.
  function loadClip(video) {
    if (video.getAttribute("src") || !video.dataset.src) return;
    video.preload = "auto";
    video.src = video.dataset.src;
  }

  const loadObserver = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      loadClip(entry.target);
      loadObserver.unobserve(entry.target);
    }
  }, { rootMargin: "500px 0px" });

  const playObserver = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      const video = entry.target;
      if (entry.isIntersecting) {
        if (!autoplay || video.dataset.userPaused) continue;
        loadClip(video);
        safePlay(video);
      } else if (!video.paused) {
        video.pause();
      }
    }
  }, { threshold: 0.3 });

  for (const media of $$(".clip-media")) {
    const video = $("video", media);
    if (!video) continue;
    loadObserver.observe(video);
    playObserver.observe(video);
    const sync = () => media.classList.toggle("is-paused", video.paused);
    video.addEventListener("play", sync);
    video.addEventListener("pause", sync);
    const toggle = () => {
      if (video.paused) {
        delete video.dataset.userPaused;
        loadClip(video);
        safePlay(video);
      } else {
        video.dataset.userPaused = "1";
        video.pause();
      }
    };
    media.addEventListener("click", toggle);
    media.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        toggle();
      }
    });
  }

  /* ---------- supplementary video cover ---------- */
  const demo = $("#demo-video");
  const cover = $("#demo-cover");
  if (demo && cover) {
    const uncover = () => {
      cover.classList.add("is-hidden");
      demo.controls = true;
    };
    cover.addEventListener("click", () => {
      uncover();
      const promise = demo.play();
      if (promise) promise.then(() => demo.focus({ preventScroll: true })).catch(() => demo.focus({ preventScroll: true }));
    });
    demo.addEventListener("play", uncover);
  }

  /* ---------- figure lightbox: the figure grows out of its place on the page ---------- */
  const lightbox = $("#lightbox");
  const lightboxImage = $("img", lightbox);
  const lightboxClose = $(".lb-close", lightbox);
  let lightboxSource = null;

  const deltaTransform = (from, to) =>
    "translate(" + (from.left - to.left) + "px," + (from.top - to.top) + "px) scale(" + (from.width / to.width) + "," + (from.height / to.height) + ")";

  async function openLightbox(button) {
    const image = $("img", button);
    lightboxSource = button;
    lightboxImage.src = image.currentSrc || image.src;
    lightboxImage.alt = image.alt;
    try { await lightboxImage.decode(); } catch { /* show it anyway */ }
    lightbox.hidden = false;
    page.style.overflow = "hidden";
    requestAnimationFrame(() => {
      lightbox.classList.add("is-open");
      if (!reduceMotion && lightboxImage.animate) {
        const target = lightboxImage.getBoundingClientRect();
        if (target.width && target.height) {
          lightboxImage.animate([{ transform: deltaTransform(image.getBoundingClientRect(), target) }, { transform: "none" }], { duration: 560, easing: EASE });
        }
      }
    });
    lightboxClose.focus({ preventScroll: true });
  }

  function closeLightbox() {
    if (lightbox.hidden) return;
    const finish = () => {
      lightbox.hidden = true;
      page.style.overflow = "";
      if (lightboxSource) lightboxSource.focus({ preventScroll: true });
    };
    lightbox.classList.remove("is-open");
    if (reduceMotion || !lightboxSource || !lightboxImage.animate) {
      finish();
      return;
    }
    const target = $("img", lightboxSource).getBoundingClientRect();
    const animation = lightboxImage.animate(
      [{ transform: "none" }, { transform: deltaTransform(target, lightboxImage.getBoundingClientRect()) }],
      { duration: 380, easing: "cubic-bezier(.65, 0, .35, 1)", fill: "forwards" }
    );
    animation.onfinish = () => {
      finish();
      animation.cancel();
    };
  }

  for (const button of $$(".fig-frame")) button.addEventListener("click", () => openLightbox(button));
  lightbox.addEventListener("click", closeLightbox);
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && toc.classList.contains("is-open")) {
      openContents(false);
      tocButton.focus();
    }
    if (lightbox.hidden) return;
    if (event.key === "Escape") closeLightbox();
    if (event.key === "Tab") {
      event.preventDefault();
      lightboxClose.focus();
    }
  });
})();
