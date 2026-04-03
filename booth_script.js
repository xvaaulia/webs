/**
 * ClickaCam — booth_script.js
 * Studio Photobooth Application
 * Modular Vanilla JavaScript
 *
 * Modules:
 *  1. State
 *  2. Toast / UI Feedback
 *  3. Auth
 *  4. Camera (WebRTC)
 *  5. Upload
 *  6. Sticker Canvas
 *  7. Capture & Countdown
 *  8. Strip Render
 *  9. Filter
 * 10. Download & Gallery
 * 11. Theme
 * 12. Keyboard
 * 13. Init
 */

/* ============================================================
   1. STATE
============================================================ */
const state = {
  mode:           'camera',    // 'camera' | 'upload'
  stream:         null,
  cameraActive:   false,
  facingMode:     'user',
  mirrorMode:     true,
  frameCount:     2,
  currentFilter:  'none',
  frameStyle:     'classic',
  currentTheme:   'classic',
  isCapturing:    false,
  capturedPhotos: [],          // [{ dataURL, filter }]
  stickers:       [],          // active sticker layer on preview canvas
  selectedThumb:  -1,
  stickerCtx:     null,
  dragging:       { active: false, idx: -1, offX: 0, offY: 0 },
};

/* ============================================================
   2. TOAST / UI FEEDBACK
============================================================ */
const Toast = {
  show(msg, type = '') {
    const tc = document.getElementById('toastContainer');
    const el = document.createElement('div');
    el.className = 'toast' + (type ? ' toast-' + type : '');
    // icon prefix by type
    const icons = { success: '[OK] ', error: '[!] ', warning: '[?] ' };
    el.textContent = (icons[type] || '') + msg;
    tc.appendChild(el);
    setTimeout(() => {
      el.classList.add('toast-out');
      setTimeout(() => el.remove(), 350);
    }, 3200);
  },
  success(m) { this.show(m, 'success'); },
  error(m)   { this.show(m, 'error'); },
  warn(m)    { this.show(m, 'warning'); },
  info(m)    { this.show(m, ''); },
};

/* ============================================================
   3. AUTH
============================================================ */
const Auth = {
  getUser() {
    return JSON.parse(localStorage.getItem('cc_current_user') || 'null');
  },
  galleryKey() {
    const u = this.getUser();
    return u ? 'cc_gallery_' + u.id : 'cc_gallery_guest';
  },
  renderNavUser() {
    const u = this.getUser();
    const el = document.getElementById('studioNavUser');
    if (!el) return;
    if (u) {
      el.innerHTML = `
        <div class="nav-user-btn" id="navUserBtn" style="cursor:pointer">
          <div class="nav-avatar">${u.name[0].toUpperCase()}</div>
          <span>${u.name}</span>
        </div>`;
      document.getElementById('navUserBtn').addEventListener('click', () => {
        if (confirm('Logout dari akun ' + u.name + '?')) {
          localStorage.removeItem('cc_current_user');
          location.reload();
        }
      });
    } else {
      el.innerHTML = `<a href="booth_login.html" class="btn btn-secondary btn-sm">Login</a>`;
    }
  },
};

/* ============================================================
   4. CAMERA (WebRTC)
============================================================ */
const Camera = {
  async start() {
    try {
      const constraints = {
        video: { facingMode: state.facingMode, width: { ideal: 1280 }, height: { ideal: 960 } },
        audio: false,
      };
      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      state.stream = stream;
      state.cameraActive = true;

      const video = document.getElementById('videoEl');
      video.srcObject = stream;
      await video.play();
      video.style.filter = state.currentFilter === 'none' ? '' : state.currentFilter;

      document.getElementById('camPlaceholder').style.display = 'none';
      document.getElementById('uploadPreview').classList.add('hidden');
      document.getElementById('btnStartCam').classList.add('hidden');
      document.getElementById('btnStopCam').classList.remove('hidden');
      this._applyMirror();

      UI.updateCaptureBtn();
      Toast.success('Camera started');
    } catch (err) {
      console.error('Camera error:', err);
      Toast.error('Cannot access camera. Check browser permissions.');
    }
  },

  stop() {
    if (state.stream) {
      state.stream.getTracks().forEach(t => t.stop());
      state.stream = null;
    }
    state.cameraActive = false;
    const video = document.getElementById('videoEl');
    video.srcObject = null;
    document.getElementById('camPlaceholder').style.display = 'flex';
    document.getElementById('btnStartCam').classList.remove('hidden');
    document.getElementById('btnStopCam').classList.add('hidden');
    UI.updateCaptureBtn();
  },

  async flip() {
    if (!state.cameraActive) { Toast.warn('Start camera first'); return; }
    state.facingMode = state.facingMode === 'user' ? 'environment' : 'user';
    this.stop();
    await this.start();
  },

  toggleMirror() {
    state.mirrorMode = !state.mirrorMode;
    this._applyMirror();
    document.getElementById('btnMirror').classList.toggle('active', state.mirrorMode);
  },

  _applyMirror() {
    const video = document.getElementById('videoEl');
    video.classList.toggle('no-mirror', !state.mirrorMode);
  },
};

/* ============================================================
   5. UPLOAD
============================================================ */
const Upload = {
  handleFile(file) {
    if (!file || !file.type.startsWith('image/')) { Toast.error('Please select a valid image'); return; }
    const reader = new FileReader();
    reader.onload = e => {
      const img = document.getElementById('uploadPreview');
      img.src = e.target.result;
      img.classList.remove('hidden');
      img.style.display = 'block';
      img.style.filter = state.currentFilter === 'none' ? '' : state.currentFilter;
      document.getElementById('camPlaceholder').style.display = 'none';
      UI.updateCaptureBtn();
      Toast.success('Image loaded');
    };
    reader.readAsDataURL(file);
  },

  initDropZone() {
    const dz = document.getElementById('dropZone');
    dz.addEventListener('dragover', e => { e.preventDefault(); dz.classList.add('over'); });
    dz.addEventListener('dragleave', () => dz.classList.remove('over'));
    dz.addEventListener('drop', e => {
      e.preventDefault(); dz.classList.remove('over');
      const file = e.dataTransfer.files[0];
      if (file) this.handleFile(file);
    });
  },
};

/* ============================================================
   6. STICKER CANVAS
============================================================ */
const Stickers = {
  DEFS: [
    { label: ':)', color: '#F6C85F' },
    { label: '<3', color: '#F77FBE' },
    { label: 'xD', color: '#2D6CDF' },
    { label: ':D', color: '#4FA3A5' },
    { label: 'WOW', color: '#F4A261' },
    { label: 'LOL', color: '#F77FBE' },
    { label: 'YAY', color: '#F6C85F' },
    { label: 'OMG', color: '#2D6CDF' },
    { label: 'hi!', color: '#4FA3A5' },
    { label: '!', color: '#F4A261' },
    { label: '+1', color: '#F6C85F' },
    { label: '?!', color: '#F77FBE' },
  ],

  initCanvas() {
    const canvas = document.getElementById('stickerLayer');
    state.stickerCtx = canvas.getContext('2d');

    const resize = () => {
      const frame = document.getElementById('camFrame');
      canvas.width  = frame.offsetWidth;
      canvas.height = frame.offsetHeight;
      this.draw();
    };
    resize();
    new ResizeObserver(resize).observe(document.getElementById('camFrame'));

    // Mouse events
    canvas.addEventListener('mousedown', e => this._onDown(e));
    canvas.addEventListener('mousemove', e => this._onMove(e));
    canvas.addEventListener('mouseup',   () => this._onUp());
    canvas.addEventListener('dblclick',  e => this._onDblClick(e));
    // Touch events
    canvas.addEventListener('touchstart', e => this._onDown(e.touches[0]), { passive: true });
    canvas.addEventListener('touchmove',  e => { this._onMove(e.touches[0]); e.preventDefault(); }, { passive: false });
    canvas.addEventListener('touchend',   () => this._onUp());
  },

  renderPalette() {
    const grid = document.getElementById('stickerPalette');
    grid.innerHTML = '';
    this.DEFS.forEach(s => {
      const el = document.createElement('div');
      el.className = 'stk-item';
      el.textContent = s.label;
      el.style.color = s.color;
      el.title = 'Add sticker';
      el.addEventListener('click', () => this.add(s.label, s.color));
      grid.appendChild(el);
    });
  },

  add(label, color) {
    const c = document.getElementById('stickerLayer');
    state.stickers.push({
      label, color,
      x: 30 + Math.random() * (c.width  - 80),
      y: 30 + Math.random() * (c.height - 60),
      size: 38,
    });
    this.draw();
  },

  draw() {
    const ctx = state.stickerCtx;
    if (!ctx) return;
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    state.stickers.forEach((s, i) => {
      ctx.save();
      ctx.font = `bold ${s.size}px Poppins, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      // Outline shadow
      ctx.fillStyle = '#1C1C1C';
      ctx.fillText(s.label, s.x + 2, s.y + 2);
      // Fill
      ctx.fillStyle = s.color;
      ctx.fillText(s.label, s.x, s.y);
      // Dashed border when dragging
      if (state.dragging.active && state.dragging.idx === i) {
        ctx.strokeStyle = '#1C1C1C';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 3]);
        const hw = (ctx.measureText(s.label).width / 2) + 6;
        ctx.strokeRect(s.x - hw, s.y - s.size / 2 - 4, hw * 2, s.size + 8);
        ctx.setLineDash([]);
      }
      ctx.restore();
    });
  },

  clearAll() {
    state.stickers = [];
    this.draw();
  },

  _getPos(e) {
    const rect = document.getElementById('stickerLayer').getBoundingClientRect();
    const c    = document.getElementById('stickerLayer');
    return {
      x: (e.clientX - rect.left) * (c.width  / rect.width),
      y: (e.clientY - rect.top)  * (c.height / rect.height),
    };
  },

  _hitTest(x, y) {
    for (let i = state.stickers.length - 1; i >= 0; i--) {
      const s = state.stickers[i];
      const hw = s.size * 0.7;
      if (x >= s.x - hw && x <= s.x + hw && y >= s.y - s.size / 2 && y <= s.y + s.size / 2) return i;
    }
    return -1;
  },

  _onDown(e) {
    const { x, y } = this._getPos(e);
    const idx = this._hitTest(x, y);
    if (idx >= 0) {
      state.dragging = { active: true, idx, offX: x - state.stickers[idx].x, offY: y - state.stickers[idx].y };
    }
  },

  _onMove(e) {
    if (!state.dragging.active) return;
    const { x, y } = this._getPos(e);
    state.stickers[state.dragging.idx].x = x - state.dragging.offX;
    state.stickers[state.dragging.idx].y = y - state.dragging.offY;
    this.draw();
  },

  _onUp() {
    state.dragging = { active: false, idx: -1, offX: 0, offY: 0 };
    this.draw();
  },

  _onDblClick(e) {
    const { x, y } = this._getPos(e);
    const idx = this._hitTest(x, y);
    if (idx >= 0) {
      state.stickers.splice(idx, 1);
      this.draw();
    }
  },
};

/* ============================================================
   7. CAPTURE & COUNTDOWN
============================================================ */
const Capture = {
  async start() {
    if (state.isCapturing) return;
    if (state.capturedPhotos.length >= state.frameCount) return;

    state.isCapturing = true;
    document.getElementById('btnCapture').disabled = true;

    await this._countdown(3);
    this._takePhoto();

    state.isCapturing = false;

    if (state.capturedPhotos.length >= state.frameCount) {
      this._celebrateFlash();
      Strip.render();
      UI.updateDownloadBtn();
      Toast.success('Strip complete! Ready to download.');
    } else {
      document.getElementById('btnCapture').disabled = false;
    }
    UI.renderProgress();
    UI.renderThumbs();
  },

  _countdown(from) {
    return new Promise(resolve => {
      const overlay = document.getElementById('countdownOverlay');
      const numEl   = document.getElementById('countdownNum');
      overlay.classList.remove('hidden');
      let n = from;
      const tick = () => {
        numEl.textContent = n;
        // Re-trigger CSS animation
        numEl.style.animation = 'none';
        void numEl.offsetWidth;
        numEl.style.animation = '';
        if (n === 0) { overlay.classList.add('hidden'); resolve(); return; }
        n--;
        setTimeout(tick, 800);
      };
      tick();
    });
  },

  _takePhoto() {
    const srcEl = state.mode === 'camera'
      ? document.getElementById('videoEl')
      : document.getElementById('uploadPreview');

    const w = srcEl.videoWidth  || srcEl.naturalWidth  || 640;
    const h = srcEl.videoHeight || srcEl.naturalHeight || 480;

    const canvas = document.getElementById('captureCanvas');
    canvas.width  = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');

    // Apply mirror for camera mode
    if (state.mode === 'camera' && state.mirrorMode) {
      ctx.translate(w, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(srcEl, 0, 0, w, h);
    if (state.mode === 'camera' && state.mirrorMode) ctx.setTransform(1, 0, 0, 1, 0, 0);

    // Apply CSS filter to canvas pixels
    if (state.currentFilter !== 'none') {
      const off = document.createElement('canvas');
      off.width = w; off.height = h;
      const offCtx = off.getContext('2d');
      offCtx.drawImage(canvas, 0, 0);
      ctx.clearRect(0, 0, w, h);
      ctx.filter = state.currentFilter;
      ctx.drawImage(off, 0, 0);
      ctx.filter = 'none';
    }

    // Render stickers into photo
    if (state.stickers.length > 0) {
      const sl = document.getElementById('stickerLayer');
      const scaleX = w / sl.width, scaleY = h / sl.height;
      state.stickers.forEach(s => {
        ctx.save();
        const fs = s.size * scaleX;
        ctx.font = `bold ${fs}px Poppins, sans-serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillStyle = '#1C1C1C';
        ctx.fillText(s.label, s.x * scaleX + 2, s.y * scaleY + 2);
        ctx.fillStyle = s.color;
        ctx.fillText(s.label, s.x * scaleX, s.y * scaleY);
        ctx.restore();
      });
    }

    const dataURL = canvas.toDataURL('image/png');
    state.capturedPhotos.push({ dataURL, filter: state.currentFilter });

    this._flash();
    Strip.updateSlot(state.capturedPhotos.length - 1, dataURL);
  },

  _flash() {
    const overlay = document.getElementById('flashOverlay');
    overlay.classList.add('on');
    setTimeout(() => overlay.classList.remove('on'), 120);
  },

  _celebrateFlash() {
    const overlay = document.getElementById('flashOverlay');
    let count = 0;
    const iv = setInterval(() => {
      overlay.classList.toggle('on');
      if (++count >= 6) { clearInterval(iv); overlay.classList.remove('on'); }
    }, 70);
  },
};

/* ============================================================
   8. STRIP RENDER
============================================================ */
const Strip = {
  init() {
    const now = new Date();
    document.getElementById('stripDate').textContent =
      now.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: '2-digit' });
    this.renderSlots();
  },

  renderSlots() {
    const container = document.getElementById('stripSlots');
    container.innerHTML = '';
    for (let i = 0; i < state.frameCount; i++) {
      const slot = document.createElement('div');
      slot.className = 'strip-slot';
      slot.id = `sslot-${i}`;
      if (state.capturedPhotos[i]) {
        const img = document.createElement('img');
        img.src = state.capturedPhotos[i].dataURL;
        slot.appendChild(img);
      } else {
        const empty = document.createElement('div');
        empty.className = 'strip-slot-empty';
        empty.textContent = '[ ]';
        slot.appendChild(empty);
      }
      container.appendChild(slot);
    }
  },

  updateSlot(idx, dataURL) {
    const slot = document.getElementById(`sslot-${idx}`);
    if (!slot) return;
    slot.innerHTML = '';
    const img = document.createElement('img');
    img.src = dataURL;
    slot.appendChild(img);
    slot.classList.add('popped');
    setTimeout(() => slot.classList.remove('popped'), 400);
  },

  render() {
    this.renderSlots();
  },

  applyTheme(theme) {
    const strip = document.getElementById('photoStrip');
    strip.className = `photo-strip strip-theme-${theme}`;
  },
};

/* ============================================================
   9. FILTER
============================================================ */
const Filter = {
  apply(btn) {
    const filter = btn.dataset.filter;
    state.currentFilter = filter;

    // Update UI
    document.querySelectorAll('.fchip').forEach(b => b.classList.toggle('active', b === btn));

    // Apply to live source
    const video  = document.getElementById('videoEl');
    const upload = document.getElementById('uploadPreview');
    const val = filter === 'none' ? '' : filter;
    video.style.filter  = val;
    upload.style.filter = val;
  },

  reset() {
    state.currentFilter = 'none';
    document.querySelectorAll('.fchip').forEach(b => b.classList.toggle('active', b.dataset.filter === 'none'));
    document.getElementById('videoEl').style.filter  = '';
    document.getElementById('uploadPreview').style.filter = '';
  },
};

/* ============================================================
   10. DOWNLOAD & GALLERY
============================================================ */
const Export = {
  /** Build final strip PNG using Canvas API */
  async buildStripCanvas() {
    const STRIP_W  = 520;
    const PHOTO_H  = 390; // 4:3 at 520 width
    const HEADER_H = 76;
    const FOOTER_H = 54;
    const GAP      = 12;
    const PAD      = 22;
    const N        = state.capturedPhotos.length;
    const STRIP_H  = HEADER_H + PAD + N * PHOTO_H + (N - 1) * GAP + PAD + FOOTER_H;

    const canvas = document.getElementById('finalCanvas');
    canvas.width  = STRIP_W;
    canvas.height = STRIP_H;
    const ctx = canvas.getContext('2d');

    // Theme config
    const themes = {
      classic: { header: '#F77FBE', footer: '#F6C85F', logo: '#1C1C1C', foot: '#1C1C1C' },
      bold:    { header: '#1C1C1C', footer: '#1C1C1C', logo: '#F6C85F', foot: '#F6C85F' },
      minimal: { header: '#FFFFFF', footer: '#FFFFFF', logo: '#1C1C1C', foot: '#1C1C1C' },
      dark:    { header: '#1a1a2e', footer: '#1a1a2e', logo: '#F6C85F', foot: 'rgba(246,200,95,.7)' },
    };
    const t = themes[state.currentTheme] || themes.classic;

    // Background
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, STRIP_W, STRIP_H);

    // Subtle grid texture
    ctx.strokeStyle = 'rgba(0,0,0,.03)';
    ctx.lineWidth = 1;
    for (let y = 0; y < STRIP_H; y += 16) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(STRIP_W, y); ctx.stroke(); }

    // Header
    ctx.fillStyle = t.header;
    ctx.fillRect(0, 0, STRIP_W, HEADER_H);
    ctx.fillStyle = '#1C1C1C';
    ctx.fillRect(0, HEADER_H - 3, STRIP_W, 3);

    ctx.fillStyle = t.logo;
    ctx.font = 'bold 30px Fredoka, sans-serif';
    ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
    ctx.fillText('ClickaCam', 24, HEADER_H / 2);

    const dateStr = new Date().toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
    ctx.font = '500 13px Poppins, sans-serif';
    ctx.fillStyle = t.header === '#1C1C1C' || t.header === '#1a1a2e' ? 'rgba(255,255,255,.45)' : 'rgba(28,28,28,.45)';
    ctx.textAlign = 'right';
    ctx.fillText(dateStr, STRIP_W - 22, HEADER_H / 2);

    // Photos
    const loadImg = src => new Promise(res => { const i = new Image(); i.onload = () => res(i); i.src = src; });
    let yPos = HEADER_H + PAD;

    for (let i = 0; i < N; i++) {
      const img = await loadImg(state.capturedPhotos[i].dataURL);
      const x = PAD, rw = STRIP_W - PAD * 2, rh = PHOTO_H, r = 10;

      // Rounded clip
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(x + r, yPos); ctx.lineTo(x + rw - r, yPos);
      ctx.quadraticCurveTo(x + rw, yPos, x + rw, yPos + r);
      ctx.lineTo(x + rw, yPos + rh - r); ctx.quadraticCurveTo(x + rw, yPos + rh, x + rw - r, yPos + rh);
      ctx.lineTo(x + r, yPos + rh); ctx.quadraticCurveTo(x, yPos + rh, x, yPos + rh - r);
      ctx.lineTo(x, yPos + r); ctx.quadraticCurveTo(x, yPos, x + r, yPos);
      ctx.closePath(); ctx.clip();
      ctx.drawImage(img, x, yPos, rw, rh);
      ctx.restore();

      // Photo border
      ctx.strokeStyle = '#1C1C1C'; ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(x + r, yPos); ctx.lineTo(x + rw - r, yPos);
      ctx.quadraticCurveTo(x + rw, yPos, x + rw, yPos + r);
      ctx.lineTo(x + rw, yPos + rh - r); ctx.quadraticCurveTo(x + rw, yPos + rh, x + rw - r, yPos + rh);
      ctx.lineTo(x + r, yPos + rh); ctx.quadraticCurveTo(x, yPos + rh, x, yPos + rh - r);
      ctx.lineTo(x, yPos + r); ctx.quadraticCurveTo(x, yPos, x + r, yPos);
      ctx.closePath(); ctx.stroke();

      // Photo number badge
      ctx.fillStyle = 'rgba(0,0,0,.55)';
      ctx.beginPath(); ctx.roundRect(x + 8, yPos + 8, 30, 22, 4); ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 13px Poppins, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('#' + (i + 1), x + 23, yPos + 19);

      yPos += PHOTO_H + GAP;
    }

    // Footer
    const fy = STRIP_H - FOOTER_H;
    ctx.fillStyle = '#1C1C1C'; ctx.fillRect(0, fy - 3, STRIP_W, 3);
    ctx.fillStyle = t.footer;  ctx.fillRect(0, fy, STRIP_W, FOOTER_H);

    ctx.fillStyle = t.foot;
    ctx.font = '600 15px Poppins, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.letterSpacing = '1.5px';
    ctx.fillText('retro photobooth studio', STRIP_W / 2, fy + FOOTER_H / 2 - 8);
    ctx.font = 'bold 11px Poppins, sans-serif';
    ctx.fillStyle = t.footer === '#1C1C1C' || t.footer === '#1a1a2e' ? 'rgba(246,200,95,.45)' : 'rgba(28,28,28,.3)';
    ctx.fillText('clickacam.studio', STRIP_W / 2, fy + FOOTER_H / 2 + 10);

    // Outer border
    ctx.strokeStyle = '#1C1C1C'; ctx.lineWidth = 5;
    ctx.strokeRect(2.5, 2.5, STRIP_W - 5, STRIP_H - 5);

    // Shadow offset (decorative)
    ctx.fillStyle = '#1C1C1C';
    ctx.fillRect(STRIP_W - 2, 12, 12, STRIP_H - 12);
    ctx.fillRect(12, STRIP_H - 2, STRIP_W - 12, 12);

    return canvas;
  },

  async download() {
    if (state.capturedPhotos.length === 0) { Toast.warn('No photos to download'); return; }
    Toast.info('Preparing download...');
    try {
      const canvas = await this.buildStripCanvas();
      const link = document.createElement('a');
      link.download = 'clickacam_' + Date.now() + '.png';
      link.href = canvas.toDataURL('image/png');
      link.click();
      Toast.success('Strip downloaded!');
    } catch (err) {
      console.error(err);
      Toast.error('Download failed. Try again.');
    }
  },

  async saveToGallery() {
    if (state.capturedPhotos.length === 0) { Toast.warn('No photos to save'); return; }
    try {
      const canvas   = await this.buildStripCanvas();
      const dataURL  = canvas.toDataURL('image/png');
      const key      = Auth.galleryKey();
      const entries  = JSON.parse(localStorage.getItem(key) || '[]');
      const entry = {
        id:         'strip_' + Date.now(),
        dataURL,
        createdAt:  new Date().toISOString(),
        theme:      state.currentTheme,
        photoCount: state.capturedPhotos.length,
      };
      entries.push(entry);
      // Limit to 30 entries (localStorage size)
      if (entries.length > 30) entries.splice(0, entries.length - 30);
      localStorage.setItem(key, JSON.stringify(entries));
      Toast.success('Saved to gallery!');
    } catch (err) {
      console.error(err);
      Toast.error('Save failed. Gallery may be full.');
    }
  },

  share() {
    const fakeUrl = window.location.origin + '/clickacam/strip/share_' + Date.now();
    navigator.clipboard.writeText(fakeUrl).then(() => {
      Toast.success('Share link copied to clipboard!');
    }).catch(() => {
      Toast.info('Share link: ' + fakeUrl);
    });
  },
};

/* ============================================================
   11. THEME
============================================================ */
const Theme = {
  set(theme) {
    state.currentTheme = theme;
    Strip.applyTheme(theme);

    // Apply body class for dark/minimal theme
    document.body.classList.remove('theme-dark', 'theme-minimal');
    if (theme === 'dark')    document.body.classList.add('theme-dark');
    if (theme === 'minimal') document.body.classList.add('theme-minimal');
  },
};

/* ============================================================
   12. UI HELPERS
============================================================ */
const UI = {
  switchMode(mode) {
    state.mode = mode;
    document.getElementById('modeTabCam').classList.toggle('active', mode === 'camera');
    document.getElementById('modeTabUp').classList.toggle('active', mode === 'upload');
    document.getElementById('camControlBlock').classList.toggle('hidden', mode !== 'camera');
    document.getElementById('uploadControlBlock').classList.toggle('hidden', mode !== 'upload');

    document.getElementById('camLabel').textContent = mode === 'camera' ? 'Camera Preview' : 'Upload Preview';

    if (mode === 'camera') {
      document.getElementById('uploadPreview').classList.add('hidden');
      if (!state.cameraActive) document.getElementById('camPlaceholder').style.display = 'flex';
    } else {
      if (!state.cameraActive) {
        Camera.stop();
      }
      const up = document.getElementById('uploadPreview');
      const hasImg = up.src && up.src !== window.location.href;
      if (hasImg) {
        up.classList.remove('hidden');
        document.getElementById('camPlaceholder').style.display = 'none';
      } else {
        document.getElementById('camPlaceholder').style.display = 'flex';
        document.getElementById('camPlaceholder').querySelector('p').textContent = 'No image uploaded';
        document.getElementById('camPlaceholder').querySelector('small').textContent = 'Upload an image to continue';
      }
    }
    this.updateCaptureBtn();
  },

  setFrameCount(n) {
    if (state.capturedPhotos.length > 0) {
      if (!confirm('Changing frame count will reset your photos. Continue?')) return;
      state.capturedPhotos = [];
      state.stickers = [];
      Stickers.draw();
    }
    state.frameCount = n;
    document.querySelectorAll('#frameCountSeg .seg-btn').forEach(b => {
      b.classList.toggle('active', parseInt(b.dataset.n) === n);
    });
    this.renderProgress();
    Strip.renderSlots();
    this.renderThumbs();
    this.updateCaptureBtn();
    this.updateDownloadBtn();
  },

  renderProgress() {
    document.getElementById('progCount').textContent = state.capturedPhotos.length + ' / ' + state.frameCount;
    const dots = document.getElementById('progDots');
    dots.innerHTML = '';
    for (let i = 0; i < state.frameCount; i++) {
      const d = document.createElement('div');
      d.className = 'prog-dot';
      if (i < state.capturedPhotos.length) d.classList.add('done');
      else if (i === state.capturedPhotos.length) d.classList.add('current');
      dots.appendChild(d);
    }
  },

  renderThumbs() {
    const row = document.getElementById('thumbsRow');
    row.innerHTML = '';
    state.capturedPhotos.forEach((photo, i) => {
      const wrap = document.createElement('div');
      wrap.className = 'thumb' + (state.selectedThumb === i ? ' selected' : '');
      wrap.dataset.idx = i;
      const img = document.createElement('img');
      img.src = photo.dataURL; img.alt = 'Photo ' + (i + 1);
      const num = document.createElement('span');
      num.className = 'thumb-num'; num.textContent = '#' + (i + 1);
      wrap.appendChild(img); wrap.appendChild(num);
      wrap.addEventListener('click', () => this.selectThumb(i));
      row.appendChild(wrap);
    });
  },

  selectThumb(idx) {
    state.selectedThumb = (state.selectedThumb === idx) ? -1 : idx;
    this.renderThumbs();
    document.getElementById('editControlsBlock').style.display = state.selectedThumb >= 0 ? 'block' : 'none';
  },

  updateCaptureBtn() {
    const ready =
      (state.mode === 'camera' && state.cameraActive) ||
      (state.mode === 'upload' && (() => {
        const up = document.getElementById('uploadPreview');
        return up.src && !up.classList.contains('hidden');
      })());
    document.getElementById('btnCapture').disabled =
      !ready || state.capturedPhotos.length >= state.frameCount;
  },

  updateDownloadBtn() {
    const has = state.capturedPhotos.length > 0;
    document.getElementById('btnDownload').disabled    = !has;
    document.getElementById('btnSaveGallery').disabled = !has;
  },

  deleteSelected() {
    if (state.selectedThumb < 0) return;
    state.capturedPhotos.splice(state.selectedThumb, 1);
    state.selectedThumb = -1;
    document.getElementById('editControlsBlock').style.display = 'none';
    this.renderThumbs();
    this.renderProgress();
    Strip.renderSlots();
    this.updateCaptureBtn();
    this.updateDownloadBtn();
  },

  clearSelectedStickers() {
    // Clears preview sticker layer (stickers burned into past captures can't be un-done)
    Stickers.clearAll();
    Toast.info('Sticker layer cleared');
  },

  resetAll() {
    if (state.capturedPhotos.length > 0 && !confirm('Reset all photos and edits?')) return;
    state.capturedPhotos = [];
    state.stickers       = [];
    state.selectedThumb  = -1;
    state.currentFilter  = 'none';
    Stickers.draw();
    Filter.reset();
    this.renderProgress();
    this.renderThumbs();
    Strip.renderSlots();
    this.updateCaptureBtn();
    this.updateDownloadBtn();
    document.getElementById('editControlsBlock').style.display = 'none';
    Toast.info('Reset complete');
  },

  setFrameStyle(btn, style) {
    state.frameStyle = style;
    document.querySelectorAll('.frame-opt').forEach(b => b.classList.toggle('active', b === btn));
    // Frame style is applied during Canvas export (theme handles visual)
  },
};

/* ============================================================
   13. PUBLIC API (BoothApp) — called from HTML onclick
============================================================ */
window.BoothApp = {
  switchMode:        m    => UI.switchMode(m),
  startCamera:       ()   => Camera.start(),
  stopCamera:        ()   => Camera.stop(),
  flipCamera:        ()   => Camera.flip(),
  toggleMirror:      ()   => Camera.toggleMirror(),
  handleFileUpload:  e    => Upload.handleFile(e.target.files[0]),
  setFrameCount:     n    => UI.setFrameCount(n),
  startCountdown:    ()   => Capture.start(),
  applyFilter:       btn  => Filter.apply(btn),
  setFrameStyle:     (btn, style) => UI.setFrameStyle(btn, style),
  setTheme:          t    => Theme.set(t),
  downloadStrip:     ()   => Export.download(),
  saveToGallery:     ()   => Export.saveToGallery(),
  shareStrip:        ()   => Export.share(),
  deleteSelected:    ()   => UI.deleteSelected(),
  clearSelectedStickers: () => UI.clearSelectedStickers(),
  clearAllStickers:  ()   => Stickers.clearAll(),
  resetAll:          ()   => UI.resetAll(),
};

/* ============================================================
   KEYBOARD SHORTCUTS
============================================================ */
document.addEventListener('keydown', e => {
  const tag = document.activeElement.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

  if (e.code === 'Space' && !state.isCapturing && !document.getElementById('btnCapture').disabled) {
    e.preventDefault();
    Capture.start();
  }
  if (e.code === 'KeyR' && !state.isCapturing) {
    UI.resetAll();
  }
});

/* ============================================================
   INIT — runs on DOMContentLoaded
============================================================ */
document.addEventListener('DOMContentLoaded', () => {
  // Auth
  Auth.renderNavUser();

  // Strip init
  Strip.init();
  UI.renderProgress();
  UI.updateCaptureBtn();
  UI.updateDownloadBtn();

  // Stickers
  Stickers.initCanvas();
  Stickers.renderPalette();

  // Upload drop zone
  Upload.initDropZone();

  // Navbar scroll (studio bar is sticky, not needed)

  // IntersectionObserver polyfill safety already built into modern browsers

  console.log('[ClickaCam Studio] Initialized successfully');
});
