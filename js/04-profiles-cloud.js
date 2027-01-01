    // =========================================================================
    // 3H. PROFILES & WELCOME SCREEN
    // Name-based profiles that keep people on the same device separate.
    // Everything stays in this browser. This is not a password login.
    // =========================================================================
    const welcomeUI = { mode: null, importState: null, importLabel: '', tab: 'new', signedUser: null };

    function profileReload() { location.reload(); }
    function profileNewId() { return 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5); }
    function profileGreetName() { const p = activeProfile(); return p && p.name ? ', ' + escapeHtml(p.name) : ''; }

    function profileChipHtml() {
      const p = activeProfile();
      if (!p) return '';
      const lv = typeof computeLevel === 'function' ? computeLevel() : null;
      return `
        <button type="button" onclick="openProfileModal()" title="Profile & cloud sync" class="sidebar-profile">
          <span class="sidebar-profile-avatar">${p.emoji || '🪐'}</span>
          <span class="sb-hide sidebar-profile-meta">
            <span class="sidebar-profile-name truncate" style="display:block;">${escapeHtml(p.name || 'You')}</span>
            <span class="sidebar-profile-sub truncate" style="display:block;">${lv ? `Lv ${lv.level} · ${lv.xp} XP` : (typeof cloudChipLine === 'function' ? cloudChipLine() : 'Profile')}</span>
            ${lv ? `<span class="sidebar-xp" style="display:block;"><span class="sidebar-xp-fill" style="display:block;width:${lv.pct}%"></span></span>` : ''}
          </span>
          <span class="sb-hide text-muted" style="font-size:12px;">⇅</span>
        </button>`;
    }

    // Keeps the study-room identity in step with the profile name and avatar.
    function profileSyncRoom(p) {
      try {
        const me = roomMe();
        me.name = p.name;
        if (ROOM_EMOJIS.includes(p.emoji)) me.emoji = p.emoji;
        roomSave();
        if (roomStore.current && roomRt.status === 'connected') roomPublishAll();
      } catch (e) { /* ignore */ }
    }

    // ---- Welcome overlay ----
    function welcomeOpen(mode) {
      welcomeUI.mode = mode; welcomeUI.importState = null; welcomeUI.importLabel = ''; welcomeUI.tab = 'new'; welcomeUI.signedUser = null;
      let el = document.getElementById('welcome-overlay');
      if (!el) {
        el = document.createElement('div');
        el.id = 'welcome-overlay';
        el.className = 'welcome-overlay';
        document.body.appendChild(el);
      }
      welcomeRender();
    }

    function welcomeClose() {
      const el = document.getElementById('welcome-overlay');
      if (el) el.remove();
    }

    function welcomeEmojiPicker(selected) {
      return `<div class="welcome-emoji-grid">${ROOM_EMOJIS.map(em => `
        <label class="emoji-choice">
          <input type="radio" name="wl-emoji" value="${em}" ${em === selected ? 'checked' : ''} class="sr-only" />
          <span>${em}</span>
        </label>`).join('')}</div>`;
    }

    function welcomeRender() {
      const el = document.getElementById('welcome-overlay');
      if (!el) return;
      const mode = welcomeUI.mode;
      let card;

      if (mode === 'pick') {
        card = `
          <div class="welcome-card welcome-card-wide">
            <button type="button" onclick="welcomeClose()" aria-label="Close" class="btn-icon-sm" style="position:absolute;right:16px;top:16px;">✕</button>
            <div class="text-center stack-xs">
              <div style="font-size:32px;line-height:1.1;">🪐</div>
              <h1 class="font-display" style="font-size:28px;font-weight:500;">Who&rsquo;s studying?</h1>
              <p class="field-hint">Choose your profile to continue.</p>
            </div>
            <div class="grid-profiles">
              ${profileReg.list.map(p => `
                <button type="button" onclick="profileSwitch('${p.id}')" class="profile-pick-btn ${p.id === profileReg.active ? 'current' : ''}">
                  <span style="font-size:30px;line-height:1.1;">${p.emoji || '🪐'}</span>
                  <span class="truncate" style="font-size:13px;font-weight:600;max-width:100%;">${escapeHtml(p.name || 'You')}</span>
                  ${p.id === profileReg.active ? '<span class="badge badge-accent" style="font-size:10px;">Active</span>' : ''}
                </button>`).join('')}
              <button type="button" onclick="welcomeOpen('add')" class="profile-pick-btn profile-pick-add">
                <span style="font-size:26px;line-height:1;">＋</span>
                <span style="font-size:12.5px;font-weight:600;">Add profile</span>
              </button>
            </div>
          </div>`;
      } else if (mode === 'new' && welcomeUI.tab === 'signin') {
        card = welcomeSigninCard();
      } else {
        const isMigrate = mode === 'migrate', isAdd = mode === 'add';
        const title = isMigrate ? 'Welcome back' : isAdd ? 'Add a profile' : 'Welcome to Saturn';
        const sub = isMigrate
          ? 'We found your existing notes on this device. Add your name to continue — nothing is lost.'
          : isAdd ? 'Each profile keeps its own subjects, timers, habits, and settings.'
          : 'A calm space for studying, habits, and steady progress. Takes ten seconds to set up.';
        const dataOptions = isMigrate ? `
          <div class="stack-xs">
            <label class="welcome-option"><input type="radio" name="wl-data" value="keep" checked /><span><strong style="font-size:13px;">Keep my existing data</strong><br><span class="field-hint">Recommended on your own device.</span></span></label>
            <label class="welcome-option"><input type="radio" name="wl-data" value="fresh" /><span><strong style="font-size:13px;">Start fresh</strong><br><span class="field-hint">Clears the workspace currently stored here.</span></span></label>
          </div>` : `
          <div class="stack-xs">
            <label class="welcome-option"><input type="radio" name="wl-data" value="fresh" checked /><span><strong style="font-size:13px;">Start fresh</strong><br><span class="field-hint">A clean, empty study desk.</span></span></label>
            <label class="welcome-option"><input type="radio" name="wl-data" value="demo" /><span><strong style="font-size:13px;">Explore with sample data</strong><br><span class="field-hint">Pre-filled habits, goals, and notes you can clear later.</span></span></label>
            <label class="welcome-option"><input type="radio" name="wl-data" value="backup" /><span class="flex-1 min-w-0"><strong style="font-size:13px;">Restore from a backup file</strong><br><span class="field-hint">Import a .json file exported earlier.</span>
              <input type="file" accept=".json,application/json" onchange="welcomeImportFile(this)" style="display:block;width:100%;font-size:11.5px;margin-top:8px;color:var(--text-secondary);" />
              <span id="wl-import-status" class="text-accent" style="display:block;margin-top:4px;font-size:11.5px;font-weight:600;"></span></span></label>
          </div>`;
        card = `
          <form onsubmit="welcomeSubmit(event)" class="welcome-card">
            ${mode === 'new' ? welcomeTabsHtml() : ''}
            <div class="text-center stack-xs">
              <div style="font-size:32px;line-height:1.1;">🪐</div>
              <h1 class="font-display" style="font-size:28px;font-weight:500;">${title}</h1>
              <p class="field-hint">${sub}</p>
            </div>
            <div>
              <label class="field-label" for="wl-name">What should we call you?</label>
              <input id="wl-name" type="text" required maxlength="24" autocomplete="off" placeholder="Your name" value="${escapeHtml(isMigrate && roomStore.me && !/^Student \d+$/.test(roomStore.me.name || '') ? roomStore.me.name : '')}" class="field" />
            </div>
            <div>
              <label class="field-label text-center">Pick an avatar</label>
              ${welcomeEmojiPicker(ROOM_EMOJIS[Math.floor(Math.random() * ROOM_EMOJIS.length)])}
            </div>
            ${dataOptions}
            ${mode === 'new' ? welcomeAccountHtml() : ''}
            <button type="submit" class="btn btn-primary btn-lg w-full">${isMigrate ? 'Continue' : isAdd ? 'Create profile' : 'Start studying'}</button>
            ${isAdd ? `<button type="button" onclick="welcomeOpen('pick')" class="btn btn-ghost btn-sm w-full">&larr; Back</button>` : ''}
            <p class="field-hint text-center">Your data stays in this browser unless you enable cloud sync. Profiles keep shared devices tidy, but are not password-locked.</p>
          </form>`;
      }
      el.innerHTML = `<div class="welcome-wrap">${card}</div>`;
      const nameEl = document.getElementById('wl-name');
      if (nameEl) setTimeout(() => nameEl.focus(), 50);
    }

    function welcomeImportFile(input) {
      const file = input.files && input.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => welcomeApplyBackupText(String(reader.result || ''), file.name);
      reader.onerror = () => showToast('Could not read that file');
      reader.readAsText(file);
    }

    function welcomeApplyBackupText(text, label) {
      const status = document.getElementById('wl-import-status');
      try {
        const norm = validateAndNormalizeBackup(JSON.parse(text));
        welcomeUI.importState = ensureExtras(norm);
        welcomeUI.importLabel = label || 'backup';
        if (status) status.textContent = `✓ ${label || 'Backup'} is ready to restore`;
        const radio = document.querySelector('input[name="wl-data"][value="backup"]');
        if (radio) radio.checked = true;
      } catch (err) {
        welcomeUI.importState = null;
        if (status) status.textContent = '✕ That file isn\u2019t a valid Saturn backup';
      }
    }

    async function welcomeSubmit(e) {
      e.preventDefault();
      const name = roomClean(document.getElementById('wl-name').value, 24).trim();
      if (!name) { showToast('Please enter your name'); return; }
      const emEl = document.querySelector('input[name="wl-emoji"]:checked');
      const emoji = emEl ? emEl.value : '🪐';
      const mode = welcomeUI.mode;
      const choice = (document.querySelector('input[name="wl-data"]:checked') || {}).value || 'fresh';
      if (choice === 'backup' && !welcomeUI.importState) { showToast('Choose a backup file first'); return; }
      let user = null;
      if (mode === 'new') {
        user = welcomeUI.signedUser || null;
        const wants = !user && !!(document.getElementById('wl-account') || {}).checked;
        if (wants) {
          const email = (document.getElementById('wl-acc-email').value || '').trim();
          const pw = document.getElementById('wl-acc-pw').value || '', pw2 = document.getElementById('wl-acc-pw2').value || '';
          const msgEl = document.getElementById('wl-acc-msg');
          if (!email || pw.length < 6) { msgEl.textContent = 'Enter your email and a password of at least 6 characters.'; return; }
          if (pw !== pw2) { msgEl.textContent = 'The two passwords don\u2019t match.'; return; }
          const btn = document.querySelector('#welcome-overlay button[type="submit"]');
          if (btn) { btn.disabled = true; btn.textContent = 'Creating account…'; }
          try { user = await cloudAuth('signup', email, pw, name); }
          catch (err) { msgEl.textContent = err.message; if (btn) { btn.disabled = false; btn.textContent = 'Start studying'; } return; }
        }
      }
      const makeData = () => choice === 'demo' ? ensureExtras(generateSampleData())
        : choice === 'backup' ? welcomeUI.importState : ensureExtras(generateEmptyData('light'));

      if (mode === 'new' || mode === 'migrate') {
        const p = { id: 'p1', name, emoji, primary: true };
        profileReg = { active: 'p1', list: [p] };
        profilesSave(profileReg);
        profileReady = true;
        STORAGE_KEY = dataKeyFor(p);
        if (mode === 'new' || choice === 'fresh') { resetWorkspaceRuntimeState(); state = makeData(); }
        saveState(state);
        profileSyncRoom(p);
        if (user) cloudLinkNewProfile(user);
        welcomeClose();
        applyTheme();
        updateTimerDOM();
        showToast(`Welcome, ${name}!`);
        renderCurrentView();
      } else if (mode === 'add') {
        const p = { id: profileNewId(), name, emoji };
        saveState();
        try {
          localStorage.setItem(dataKeyFor(p), JSON.stringify(makeData()));
          localStorage.setItem('saturn_room_' + p.id, JSON.stringify({ me: { id: roomRandom(10), name, emoji, hideSubject: false } }));
        } catch (err) { showToast('Could not save \u2014 browser storage may be full or blocked'); return; }
        profileReg.list.push(p); profileReg.active = p.id; profilesSave(profileReg);
        profileReload();
      }
    }

    function profileSwitch(id) {
      if (id === profileReg.active) { welcomeClose(); return; }
      saveState();
      profileReg.active = id; profilesSave(profileReg);
      profileReload();
    }

    function openProfileModal() {
      const p = activeProfile();
      if (!p) return;
      openModal(`
        <div class="modal-body">
          <h3 class="modal-title">Your profile</h3>
          <form onsubmit="saveProfile(event)" class="stack-md">
            <div>
              <label class="field-label" for="pf-name">Name</label>
              <input id="pf-name" type="text" required maxlength="24" value="${escapeHtml(p.name)}" class="field" />
            </div>
            <div>
              <label class="field-label">Avatar</label>
              <div class="welcome-emoji-grid">${ROOM_EMOJIS.map(em => `<label class="emoji-choice"><input type="radio" name="pf-emoji" value="${em}" ${em === p.emoji ? 'checked' : ''} class="sr-only" /><span>${em}</span></label>`).join('')}</div>
            </div>
            <div class="modal-actions"><button type="submit" class="btn btn-primary">Save</button></div>
          </form>
          <div>${typeof cloudSectionHtml === 'function' ? cloudSectionHtml() : ''}</div>
          <div class="stack-xs" style="padding-top:12px;border-top:1px solid var(--border-subtle);">
            <button type="button" onclick="closeModal(); welcomeOpen('pick')" class="btn btn-ghost" style="justify-content:flex-start;">⇅ Switch profile <span class="text-muted">(${profileReg.list.length})</span></button>
            <button type="button" onclick="closeModal(); welcomeOpen('add')" class="btn btn-ghost" style="justify-content:flex-start;">＋ Add another profile</button>
            <button type="button" onclick="confirmDeleteProfile()" class="btn btn-ghost text-danger" style="justify-content:flex-start;">Delete this profile&hellip;</button>
          </div>
          <p class="field-hint">Your data lives locally unless you sign in. Use Analytics &amp; data &rarr; Export JSON anytime for backups.</p>
        </div>`);
    }

    function saveProfile(e) {
      e.preventDefault();
      const p = activeProfile();
      const nm = roomClean(document.getElementById('pf-name').value, 24).trim();
      if (!nm) return;
      const em = document.querySelector('input[name="pf-emoji"]:checked');
      p.name = nm;
      if (em) p.emoji = em.value;
      profilesSave(profileReg);
      profileSyncRoom(p);
      closeModal();
      showToast('Profile updated');
      renderCurrentView();
    }

    function confirmDeleteProfile() {
      const p = activeProfile();
      openModal(`
        <div class="modal-body">
          <h3 class="modal-title">Delete &ldquo;${escapeHtml(p.name || 'this profile')}&rdquo;?</h3>
          <p class="field-hint">This permanently removes this profile&rsquo;s study logs, habits, goals, and settings from this browser. Export a backup first if needed.</p>
          <div class="modal-actions">
            <button type="button" onclick="closeModal()" class="btn btn-ghost">Cancel</button>
            <button type="button" onclick="profileDelete('${p.id}')" class="btn btn-danger">Delete profile</button>
          </div>
        </div>`);
    }

    function profileDelete(id) {
      const p = profileReg.list.find(x => x.id === id);
      if (!p) return;
      profileReady = false;   // stop anything from re-saving the data we are removing
      try {
        localStorage.removeItem(dataKeyFor(p));
        localStorage.removeItem(p.primary ? 'saturn_room_v1' : 'saturn_room_' + p.id);
        localStorage.removeItem('saturn_sync_' + p.id);
      } catch (e) { /* ignore */ }
      profileReg.list = profileReg.list.filter(x => x.id !== id);
      try {
        if (!profileReg.list.length) localStorage.removeItem(PROFILES_KEY);
        else { profileReg.active = profileReg.list[0].id; profilesSave(profileReg); }
      } catch (e) { /* ignore */ }
      profileReload();
    }

    function welcomeTab(t) { welcomeUI.tab = t; welcomeRender(); }

    function welcomeTabsHtml() {
      return `<div class="segmented" style="display:grid;grid-template-columns:1fr 1fr;">
        <button type="button" onclick="welcomeTab('new')" class="segmented-btn ${welcomeUI.tab === 'new' ? 'active' : ''}">New here</button>
        <button type="button" onclick="welcomeTab('signin')" class="segmented-btn ${welcomeUI.tab === 'signin' ? 'active' : ''}">I have an account</button>
      </div>`;
    }

    function welcomeSigninCard() {
      const online = typeof cloudAvailable === 'function' && cloudAvailable();
      return `
        <form onsubmit="welcomeSignIn(event)" class="welcome-card">
          ${welcomeTabsHtml()}
          <div class="text-center stack-xs">
            <div style="font-size:32px;line-height:1.1;">🪐</div>
            <h1 class="font-display" style="font-size:28px;font-weight:500;">Welcome back</h1>
            <p class="field-hint">Sign in to sync your study desk on this device.</p>
          </div>
          ${online ? `
            <div><label class="field-label" for="wl-email">Email</label><input id="wl-email" type="email" required autocomplete="email" class="field" /></div>
            <div><label class="field-label" for="wl-pw">Password</label><input id="wl-pw" type="password" required autocomplete="current-password" class="field" /></div>
            <button type="button" onclick="cloudForgotPassword('wl-')" class="link-btn text-left">Forgot password?</button>
            <p id="wl-auth-msg" class="text-danger" style="font-size:12px;min-height:16px;"></p>
            <button type="submit" id="wl-auth-go" class="btn btn-primary btn-lg w-full">Sign in</button>`
          : `<p class="inset-box field-hint text-center">Accounts require the hosted online version of Saturn and aren&rsquo;t available from a local file.</p>`}
        </form>`;
    }

    function welcomeAccountHtml() {
      if (welcomeUI.signedUser) {
        return `<div class="inset-border" style="border-color:var(--accent);background:var(--accent-soft);font-size:12.5px;">Signed in as <strong>${escapeHtml(welcomeUI.signedUser.email || '')}</strong> — your workspace will sync automatically.</div>`;
      }
      if (typeof cloudAvailable !== 'function' || !cloudAvailable()) return '';
      return `
        <div class="stack-sm">
          <label class="welcome-option">
            <input id="wl-account" type="checkbox" onchange="welcomeToggleAccount(this)" />
            <span><strong style="font-size:13px;">Create an account to sync across devices</strong><br><span class="field-hint">Sign in anywhere with email and password.</span></span>
          </label>
          <div id="wl-account-fields" class="hidden stack-xs">
            <input id="wl-acc-email" type="email" autocomplete="email" placeholder="Email" class="field" />
            <input id="wl-acc-pw" type="password" autocomplete="new-password" placeholder="Password (6+ characters)" class="field" />
            <input id="wl-acc-pw2" type="password" autocomplete="new-password" placeholder="Confirm password" class="field" />
            <p id="wl-acc-msg" class="text-danger" style="font-size:12px;min-height:14px;"></p>
          </div>
        </div>`;
    }

    function welcomeToggleAccount(box) {
      const f = document.getElementById('wl-account-fields');
      if (f) f.classList.toggle('hidden', !box.checked);
    }

    window.addEventListener('DOMContentLoaded', () => { if (welcomeMode) welcomeOpen(welcomeMode); });

    // =========================================================================
    // 3I. ACCOUNTS & CLOUD SYNC (Firebase Auth + Firestore)
    // Sign in on any device and your profile follows you. Local-only use needs no account.
    // =========================================================================
    const FIREBASE_VERSION = '13.4.0';
    const FIREBASE_CONFIG = {
      apiKey: 'AIzaSyBvl1Pis4zeB0W7VyMlXUb_6x3DcJjm61s',
      authDomain: 'saturn34.firebaseapp.com',
      projectId: 'saturn34',
      storageBucket: 'saturn34.firebasestorage.app',
      messagingSenderId: '194187732663',
      appId: '1:194187732663:web:79047acfa0c4eb8c694f32'
    };

    const cloud = {
      adapter: null, user: null, link: null, status: 'off', err: '', busy: false, again: false,
      timer: null, retry: null, retryN: 0, unwatch: null, unAuth: null, seq: 0, applying: false, rf: null, pending: null,
      device: (() => { try { let d = localStorage.getItem('saturn_device_v1'); if (!d) { d = Math.random().toString(36).slice(2, 10); localStorage.setItem('saturn_device_v1', d); } return d; } catch (e) { return 'dev'; } })()
    };

    function cloudAvailable() { return !!window.__SATURN_CLOUD_ADAPTER || /^https?:$/.test(location.protocol); }
    function cloudLinkKey(id) { return 'saturn_sync_' + id; }
    function cloudLoadLink() {
      const p = activeProfile();
      if (!p) return null;
      try { const l = JSON.parse(localStorage.getItem(cloudLinkKey(p.id))); return l && l.uid ? l : null; } catch (e) { return null; }
    }
    function cloudSaveLink() {
      const p = activeProfile();
      if (!p) return;
      try { if (cloud.link) localStorage.setItem(cloudLinkKey(p.id), JSON.stringify(cloud.link)); else localStorage.removeItem(cloudLinkKey(p.id)); } catch (e) { /* ignore */ }
    }
    function cloudRefreshUI() {
      clearTimeout(cloud.rf);
      cloud.rf = setTimeout(() => { try { renderSidebar(); } catch (e) { /* ignore */ } }, 150);
    }

    // ---- The real Firebase adapter (loaded only when an account is used) ----
    async function cloudRealAdapter() {
      const base = `https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}/`;
      const [appM, authM, fsM] = await Promise.all([import(base + 'firebase-app.js'), import(base + 'firebase-auth.js'), import(base + 'firebase-firestore.js')]);
      const app = appM.initializeApp(FIREBASE_CONFIG);
      const auth = authM.getAuth(app);
      const db = fsM.getFirestore(app);
      const metaRef = uid => fsM.doc(db, 'users', uid, 'saturn', 'meta');
      const chunkRef = (uid, i) => fsM.doc(db, 'users', uid, 'saturn', 'c' + i);
      const shape = u => (u ? { uid: u.uid, email: u.email || '', name: u.displayName || '' } : null);
      return {
        onAuth: cb => authM.onAuthStateChanged(auth, u => cb(shape(u))),
        async signUp(email, pw, name) {
          const cred = await authM.createUserWithEmailAndPassword(auth, email, pw);
          if (name) { try { await authM.updateProfile(cred.user, { displayName: name }); } catch (e) { /* not critical */ } }
          return { uid: cred.user.uid, email: cred.user.email || email, name: name || '' };
        },
        async signIn(email, pw) { const cred = await authM.signInWithEmailAndPassword(auth, email, pw); return shape(cred.user); },
        signOut: () => authM.signOut(auth),
        resetPassword: email => authM.sendPasswordResetEmail(auth, email),
        async pull(uid) {
          const m = await fsM.getDoc(metaRef(uid));
          if (!m.exists()) return null;
          const meta = m.data();
          const chunks = [];
          for (let i = 0; i < meta.chunks; i++) {
            const c = await fsM.getDoc(chunkRef(uid, i));
            if (!c.exists() || c.data().rev !== meta.rev) return { torn: true };
            chunks.push(c.data().d);
          }
          return { meta, chunks };
        },
        async push(uid, expectedRev, meta, chunks) {
          try {
            await fsM.runTransaction(db, async tx => {
              const cur = await tx.get(metaRef(uid));
              const curRev = cur.exists() ? cur.data().rev : 0;
              if (curRev !== expectedRev) throw new Error('REV_CONFLICT');
              const oldCount = cur.exists() ? cur.data().chunks || 0 : 0;
              chunks.forEach((d, i) => tx.set(chunkRef(uid, i), { rev: meta.rev, d }));
              for (let i = chunks.length; i < oldCount; i++) tx.delete(chunkRef(uid, i));
              tx.set(metaRef(uid), meta);
            });
            return { ok: true };
          } catch (e) {
            if (e && e.message === 'REV_CONFLICT') return { conflict: true };
            throw e;
          }
        },
        watch: (uid, cb) => fsM.onSnapshot(metaRef(uid), snap => cb(snap.exists() ? snap.data() : null), () => { /* ignore */ })
      };
    }

    async function cloudGetAdapter() {
      if (cloud.adapter) return cloud.adapter;
      cloud.adapter = window.__SATURN_CLOUD_ADAPTER || await cloudRealAdapter();
      return cloud.adapter;
    }

    // ---- Encoding: gzip + base64, split into chunks that fit a Firestore document ----
    function cloudB64(bytes) {
      let s = '';
      for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
      return btoa(s);
    }
    function cloudUnB64(str) {
      const s = atob(str);
      const out = new Uint8Array(s.length);
      for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
      return out;
    }
    async function cloudStream(Ctor, bytes) {
      const t = new Ctor('gzip');
      const w = t.writable.getWriter();
      w.write(bytes).catch(() => {});
      w.close().catch(() => {});
      const r = t.readable.getReader();
      const parts = []; let n = 0;
      for (;;) { const { done, value } = await r.read(); if (done) break; parts.push(value); n += value.length; }
      const out = new Uint8Array(n); let o = 0;
      parts.forEach(p => { out.set(p, o); o += p.length; });
      return out;
    }
    async function cloudEncode(obj) {
      const bytes = new TextEncoder().encode(JSON.stringify(obj));
      let enc = 'b64', str = null;
      if (typeof CompressionStream !== 'undefined') {
        try { str = cloudB64(await cloudStream(CompressionStream, bytes)); enc = 'gzip-b64'; } catch (e) { str = null; }
      }
      if (str === null) { str = cloudB64(bytes); enc = 'b64'; }
      const chunks = [];
      for (let i = 0; i < str.length; i += 300000) chunks.push(str.slice(i, i + 300000));
      if (!chunks.length) chunks.push('');
      return { enc, chunks };
    }
    async function cloudDecode(meta, chunks) {
      const bytes = cloudUnB64(chunks.join(''));
      let raw = bytes;
      if (meta.enc === 'gzip-b64') {
        if (typeof DecompressionStream === 'undefined') throw new Error('Your browser is too old to read the cloud copy — please update it.');
        raw = await cloudStream(DecompressionStream, bytes);
      }
      return JSON.parse(new TextDecoder().decode(raw));
    }

    // ---- Merge two copies of a workspace (used when both sides changed) ----
    function cloudUnionById(a, b, combine) {
      const out = [], seen = new Map();
      const key = (x, i) => (x && x.id != null ? 'i:' + x.id : 'j:' + JSON.stringify(x));
      (a || []).forEach((x, i) => { seen.set(key(x), out.length); out.push(x); });
      (b || []).forEach((x, i) => {
        const k = key(x);
        if (seen.has(k)) { const idx = seen.get(k); out[idx] = combine ? combine(out[idx], x) : out[idx]; }
        else { seen.set(k, out.length); out.push(x); }
      });
      return out;
    }
    function cloudUnionStr(a, b) { return Array.from(new Set([...(a || []), ...(b || [])])).sort(); }
    function cloudMerge(local, remote) {
      const L = local || {}, R = remote || {};
      const m = { ...R, ...L };   // scalars and unknown fields: this device wins
      m.habits = cloudUnionById(L.habits, R.habits, (a, b) => ({ ...b, ...a, completedDates: cloudUnionStr(a.completedDates, b.completedDates), ...(a.studyLink || b.studyLink ? { studyLink: a.studyLink || b.studyLink } : {}) }));
      m.goals = cloudUnionById(L.goals, R.goals);
      m.journal = cloudUnionById(L.journal, R.journal);
      m.focusSessions = cloudUnionById(L.focusSessions, R.focusSessions);
      m.todos = cloudUnionById(L.todos, R.todos, (a, b) => ({ ...b, ...a, done: !!(a.done || b.done) }));
      const LS = L.studies || {}, RS = R.studies || {};
      m.studies = {
        ...RS, ...LS,
        subjects: cloudUnionById(LS.subjects, RS.subjects, (a, b) => ({ ...b, ...a, topics: cloudUnionById(a.topics, b.topics) })),
        logs: cloudUnionById(LS.logs, RS.logs, (a, b) => ({ ...b, ...a, seconds: Math.max(a.seconds || 0, b.seconds || 0) }))
      };
      m.studies.logs.sort((x, y) => String(y.date).localeCompare(String(x.date)));
      const plan = {};
      new Set([...Object.keys(L.studyPlan || {}), ...Object.keys(R.studyPlan || {})]).forEach(d => {
        const u = (L.studyPlan || {})[d] || [], v = (R.studyPlan || {})[d] || [];
        const by = new Map(); v.concat(u).forEach(p => by.set(p.subjectId, p));
        plan[d] = Array.from(by.values());
      });
      m.studyPlan = plan;
      const LW = L.wellness || {}, RW = R.wellness || {};
      const water = { ...(RW.water || {}) };
      Object.keys(LW.water || {}).forEach(d => { water[d] = Math.max(water[d] || 0, LW.water[d] || 0); });
      m.wellness = { workouts: cloudUnionById(LW.workouts, RW.workouts), meals: cloudUnionById(LW.meals, RW.meals), water };
      const ua = (L.achievements && L.achievements.unlocked) || {}, ub = (R.achievements && R.achievements.unlocked) || {};
      const unlocked = { ...ub };
      Object.keys(ua).forEach(k => { unlocked[k] = unlocked[k] && unlocked[k] < ua[k] ? unlocked[k] : ua[k]; });
      m.achievements = L.achievements || R.achievements ? { unlocked } : null;
      m.settings = { ...(R.settings || {}), ...(L.settings || {}) };
      return ensureExtras(m);
    }
    function cloudIsEmptyState(s) {
      return !s.habits.length && !s.goals.length && !s.journal.length && !s.focusSessions.length && !s.studies.subjects.length &&
        !s.studies.logs.length && !s.todos.length && !s.wellness.workouts.length && !s.wellness.meals.length;
    }

    // ---- Friendly errors ----
    function cloudErr(e) {
      const code = (e && e.code) || '';
      const map = {
        'auth/email-already-in-use': 'That email already has an account — try signing in instead.',
        'auth/invalid-email': 'That email address doesn\u2019t look right.',
        'auth/weak-password': 'Choose a stronger password (at least 6 characters).',
        'auth/invalid-credential': 'Wrong email or password.',
        'auth/wrong-password': 'Wrong email or password.',
        'auth/user-not-found': 'Wrong email or password.',
        'auth/too-many-requests': 'Too many attempts — wait a few minutes and try again.',
        'auth/network-request-failed': 'No internet connection — please try again when you\u2019re online.',
        'auth/operation-not-allowed': 'Email sign-in isn\u2019t switched on yet. In Firebase: Authentication → Sign-in method → Email/Password → Enable.',
        'auth/unauthorized-domain': 'This website address isn\u2019t allowed yet. In Firebase: Authentication → Settings → Authorized domains → add it.',
        'auth/invalid-api-key': 'The Firebase API key in the app isn\u2019t valid. Please re-copy it from Firebase.',
        'auth/api-key-not-valid.-please-pass-a-valid-api-key.': 'The Firebase API key in the app isn\u2019t valid. Please re-copy it from Firebase.',
        'permission-denied': 'The cloud database refused access. In Firebase: Firestore → Rules → publish the rules from the setup guide.',
        'unavailable': 'Can\u2019t reach the cloud right now — your data is safe here and will sync later.',
        'failed-precondition': 'The cloud database isn\u2019t created yet. In Firebase: Build → Firestore Database → Create database.'
      };
      return map[code] || (e && e.message ? e.message : 'Something went wrong. Please try again.');
    }

    async function cloudAuth(kind, email, pw, name) {
      if (!cloudAvailable()) throw new Error('Accounts need the online version of Saturn (your hosted link). They don\u2019t work from a local file.');
      let a;
      try { a = await cloudGetAdapter(); } catch (e) { throw new Error('Couldn\u2019t load the sign-in service \u2014 check your internet connection.'); }
      try { return kind === 'signup' ? await a.signUp(email, pw, name) : await a.signIn(email, pw); } catch (e) { throw new Error(cloudErr(e)); }
    }

    async function cloudForgotPassword(prefix) {
      const email = ((document.getElementById(prefix + 'email') || {}).value || '').trim();
      if (!email) { showToast('Type your email first, then tap “Forgot password?”'); return; }
      try {
        const a = await cloudGetAdapter();
        await a.resetPassword(email);
        showToast('If that email has an account, a reset link is on its way. Check spam too.');
      } catch (e) { showToast(cloudErr(e)); }
    }

    // ---- Pull / apply / push ----
    async function cloudPullDecoded(uid) {
      for (let i = 0; i < 3; i++) {
        const r = await cloud.adapter.pull(uid);
        if (!r) return null;
        if (r.torn) { await new Promise(res => setTimeout(res, 400)); continue; }
        return { rev: r.meta.rev, meta: r.meta, data: await cloudDecode(r.meta, r.chunks) };
      }
      throw new Error('Your cloud copy is being updated \u2014 trying again shortly.');
    }

    function cloudAdoptIdentity(meta) {
      try {
        if (meta && meta.roomId && roomStore.me && !roomStore.current && roomStore.me.id !== meta.roomId) { roomStore.me.id = meta.roomId; roomSave(); }
      } catch (e) { /* ignore */ }
    }

    function cloudApplyRemote(data, meta) {
      cloud.applying = true;
      try {
        const theme = state.theme;
        state = ensureExtras(data);
        if (theme) state.theme = theme;
        saveState(state);
      } finally { cloud.applying = false; }
      cloudAdoptIdentity(meta);
      try { applyTheme(); } catch (e) { /* ignore */ }
      try { renderCurrentView(); } catch (e) { /* ignore */ }
    }

    function cloudNoteChange() {
      if (cloud.applying || !cloud.link) return;
      cloud.seq++;
      cloud.link.dirty = true;
      cloudSaveLink();
      cloudSchedule(false);
    }

    function cloudSchedule(immediate) {
      if (!cloud.link || !cloud.user) return;
      clearTimeout(cloud.timer);
      const wait = immediate ? 200 : Math.max(4000, 30000 - (Date.now() - (cloud.link.lastSync || 0)));
      cloud.timer = setTimeout(() => cloudSyncNow(false), wait);
    }

    async function cloudSyncNow(force) {
      const link = cloud.link;
      if (!link || !cloud.user || !cloud.adapter) return;
      if (cloud.busy) { cloud.again = true; return; }
      cloud.busy = true; cloud.status = 'syncing'; cloud.err = ''; cloudRefreshUI();
      try {
        for (let attempt = 0; attempt < 4; attempt++) {
          const remote = await cloudPullDecoded(link.uid);
          const remoteRev = remote ? remote.rev : 0;
          if (remote && remoteRev !== link.rev) {
            if (!link.dirty && !force) {
              cloudApplyRemote(remote.data, remote.meta);
              link.rev = remoteRev; link.lastSync = Date.now(); cloudSaveLink();
              cloud.status = 'synced'; cloud.retryN = 0;
              if (!cloud.initialPulled) { cloud.initialPulled = true; }
              break;
            }
            const merged = cloudMerge(state, remote.data);
            cloud.applying = true;
            try { state = merged; saveState(state); } finally { cloud.applying = false; }
            cloudAdoptIdentity(remote.meta);
            link.rev = remoteRev; link.dirty = true; cloudSaveLink();
            try { renderCurrentView(); } catch (e) { /* ignore */ }
          } else if (!link.dirty && !force) {
            link.lastSync = Date.now(); cloudSaveLink();
            cloud.status = 'synced'; cloud.retryN = 0;
            break;
          }
          const seqAtEncode = cloud.seq;
          const { enc, chunks } = await cloudEncode(state);
          const p = activeProfile() || {};
          const meta = { rev: link.rev + 1, chunks: chunks.length, enc, updatedAt: Date.now(), device: cloud.device, profile: { name: p.name || '', emoji: p.emoji || '🪐' }, roomId: roomMe().id };
          const res = await cloud.adapter.push(link.uid, link.rev, meta, chunks);
          if (res && res.conflict) continue;
          link.rev = meta.rev; link.lastSync = Date.now(); link.dirty = cloud.seq !== seqAtEncode;
          cloudSaveLink();
          cloud.status = 'synced'; cloud.retryN = 0;
          if (link.dirty) cloud.again = true;
          break;
        }
        if (cloud.status === 'syncing') { cloud.status = 'error'; cloud.err = 'Your account is busy on another device. Will retry shortly.'; cloudScheduleRetry(); }
      } catch (e) {
        const offlineish = navigator.onLine === false || /^(unavailable|deadline-exceeded|auth\/network-request-failed)$/.test((e && e.code) || '');
        cloud.status = offlineish ? 'offline' : 'error';
        cloud.err = cloudErr(e);
        cloudScheduleRetry();
      } finally {
        cloud.busy = false;
        cloudRefreshUI();
        if (cloud.again) { cloud.again = false; cloudSchedule(true); }
      }
    }

    function cloudScheduleRetry() {
      clearTimeout(cloud.retry);
      cloud.retryN++;
      cloud.retry = setTimeout(() => cloudSyncNow(false), Math.min(120000, 5000 * Math.pow(2, Math.min(cloud.retryN, 5))));
    }

    function cloudWatch() {
      try { if (cloud.unwatch) cloud.unwatch(); } catch (e) { /* ignore */ }
      if (!cloud.link) return;
      cloud.unwatch = cloud.adapter.watch(cloud.link.uid, meta => {
        if (meta && cloud.link && meta.rev !== cloud.link.rev && !cloud.busy) cloudSchedule(true);
      });
    }

    // ---- Start / stop ----
    async function cloudInit() {
      cloud.link = cloudLoadLink();
      if (!cloud.link) { cloud.status = 'off'; return; }
      if (!cloudAvailable()) { cloud.status = 'unavailable'; return; }
      cloud.status = 'connecting'; cloudRefreshUI();
      try { await cloudGetAdapter(); } catch (e) { cloud.status = 'offline'; cloud.err = 'Couldn\u2019t reach the sign-in service. Will retry.'; cloudRefreshUI(); cloudScheduleRetry(); return; }
      if (cloud.unAuth) { try { cloud.unAuth(); } catch (e) { /* ignore */ } }
      cloud.unAuth = cloud.adapter.onAuth(user => {
        if (!cloud.link) return;
        if (!user || user.uid !== cloud.link.uid) { cloud.user = null; cloud.status = 'signedout'; cloudRefreshUI(); return; }
        cloud.user = user;
        cloudWatch();
        cloudSyncNow(false);
      });
    }

    function cloudAttach(user, rev, dirty) {
      cloud.user = user;
      cloud.link = { uid: user.uid, email: user.email || '', rev: rev || 0, dirty: !!dirty, lastSync: 0 };
      cloudSaveLink();
      cloudWatch();
    }

    // Used by the welcome screen right after a profile is created with a signed-in account.
    function cloudLinkNewProfile(user) {
      cloudAttach(user, 0, true);
      cloud.status = 'connecting';
      cloudInit().then(() => {});
    }

    async function cloudSignOut() {
      try { if (cloud.adapter) await cloud.adapter.signOut(); } catch (e) { /* ignore */ }
      try { if (cloud.unwatch) cloud.unwatch(); } catch (e) { /* ignore */ }
      try { if (cloud.unAuth) cloud.unAuth(); } catch (e) { /* ignore */ }
      clearTimeout(cloud.timer); clearTimeout(cloud.retry);
      cloud.unwatch = null; cloud.unAuth = null; cloud.link = null; cloud.user = null; cloud.status = 'off';
      cloudSaveLink();
      closeModal();
      cloudRefreshUI();
      showToast('Signed out \u2014 your data stays on this device');
    }

    // ---- UI: profile menu section + sign-in modal ----
    function cloudChipLine() {
      if (!cloud.link) return 'Profile · switch user';
      const map = { synced: '☁ Synced', syncing: '☁ Syncing…', connecting: '☁ Connecting…', offline: '☁ Offline — will sync later', error: '☁ Sync problem — tap for details', signedout: '☁ Sign in to resume sync', unavailable: '☁ Needs the online version' };
      return map[cloud.status] || '☁ Cloud sync';
    }

    function cloudAgo(ts) {
      if (!ts) return 'not yet';
      const s = Math.max(0, Math.floor((Date.now() - ts) / 1000));
      return s < 60 ? 'just now' : s < 3600 ? `${Math.floor(s / 60)} min ago` : s < 86400 ? `${Math.floor(s / 3600)} h ago` : `${Math.floor(s / 86400)} d ago`;
    }

    function cloudSectionHtml() {
      const link = cloud.link;
      if (!cloudAvailable()) {
        return `<div class="inset-box field-hint"><strong>Sync across devices</strong> requires the hosted version of Saturn and isn&rsquo;t available from a local file.</div>`;
      }
      if (!link) {
        return `<div class="inset-border stack-sm" style="background:var(--accent-soft);border-color:var(--accent-soft-strong);">
          <div class="card-title" style="font-size:13.5px;">Sync across devices</div>
          <p class="field-hint">Create a free account and your study workspace follows you everywhere.</p>
          <div class="row-sm">
            <button type="button" onclick="openCloudAuthModal('signup')" class="btn btn-primary btn-sm">Create account</button>
            <button type="button" onclick="openCloudAuthModal('signin')" class="btn btn-secondary btn-sm">Sign in</button>
          </div>
        </div>`;
      }
      const problem = cloud.err && (cloud.status === 'error' || cloud.status === 'offline') ? `<p class="inset-box" style="background:var(--warm-soft);color:var(--warm-ink);font-size:12px;">${escapeHtml(cloud.err)}</p>` : '';
      return `<div class="inset-border stack-sm" style="background:var(--accent-soft);border-color:var(--accent-soft-strong);">
        <div class="row-between"><div class="card-title" style="font-size:13.5px;">${cloudChipLine()}</div><span class="field-hint">Last sync: ${cloudAgo(link.lastSync)}</span></div>
        <div class="field-hint truncate">${escapeHtml(link.email || 'Signed in')}</div>${problem}
        <div class="row-sm">
          ${cloud.status === 'signedout' ? `<button type="button" onclick="openCloudAuthModal('signin')" class="btn btn-primary btn-sm">Sign in again</button>` : `<button type="button" onclick="closeModal(); cloudSyncNow(true)" class="btn btn-primary btn-sm">Sync now</button>`}
          <button type="button" onclick="cloudSignOut()" class="btn btn-secondary btn-sm">Sign out</button>
        </div>
      </div>`;
    }

    function openCloudAuthModal(tab) {
      tab = tab === 'signin' ? 'signin' : 'signup';
      const p = activeProfile() || {};
      const signup = tab === 'signup';
      openModal(`
        <div class="modal-body">
          <div class="segmented" style="display:grid;grid-template-columns:1fr 1fr;">
            <button type="button" onclick="openCloudAuthModal('signup')" class="segmented-btn ${signup ? 'active' : ''}">Create account</button>
            <button type="button" onclick="openCloudAuthModal('signin')" class="segmented-btn ${!signup ? 'active' : ''}">Sign in</button>
          </div>
          <form onsubmit="cloudModalSubmit(event, '${tab}')" class="stack-md">
            <div><label class="field-label" for="cm-email">Email</label><input id="cm-email" type="email" required autocomplete="email" value="${escapeHtml((cloud.link && cloud.link.email) || '')}" class="field" /></div>
            <div><label class="field-label" for="cm-pw">Password</label><input id="cm-pw" type="password" required minlength="6" autocomplete="${signup ? 'new-password' : 'current-password'}" class="field" /></div>
            ${signup ? `<div><label class="field-label" for="cm-pw2">Confirm password</label><input id="cm-pw2" type="password" required minlength="6" autocomplete="new-password" class="field" /></div>` : `<button type="button" onclick="cloudForgotPassword('cm-')" class="link-btn text-left">Forgot password?</button>`}
            <p id="cm-msg" class="text-danger" style="font-size:12px;min-height:14px;"></p>
            <p class="field-hint">${signup ? 'Your data will be saved to this account so you can open it on any device.' : `Your cloud data will be combined with this profile (${escapeHtml(p.name || 'you')}).`}</p>
            <div class="modal-actions">
              <button type="button" onclick="closeModal()" class="btn btn-ghost">Cancel</button>
              <button type="submit" id="cm-go" class="btn btn-primary">${signup ? 'Create account' : 'Sign in'}</button>
            </div>
          </form>
        </div>`);
    }

    async function cloudModalSubmit(e, tab) {
      e.preventDefault();
      const msg = document.getElementById('cm-msg'), go = document.getElementById('cm-go');
      const email = document.getElementById('cm-email').value.trim(), pw = document.getElementById('cm-pw').value;
      if (tab === 'signup' && pw !== document.getElementById('cm-pw2').value) { msg.textContent = 'The two passwords don\u2019t match.'; return; }
      go.disabled = true; go.textContent = 'Please wait…'; msg.textContent = '';
      try {
        const user = await cloudAuth(tab === 'signup' ? 'signup' : 'signin', email, pw, (activeProfile() || {}).name || '');
        await cloudLinkExisting(user);
      } catch (err) {
        msg.textContent = err.message; go.disabled = false; go.textContent = tab === 'signup' ? 'Create account' : 'Sign in';
      }
    }

    // After signing in from the profile menu: combine this device's data with the account's data.
    async function cloudLinkExisting(user) {
      cloud.user = user;
      let remote;
      try { remote = await cloudPullDecoded(user.uid); }
      catch (e) { closeModal(); cloud.user = null; showToast(cloudErr(e)); return; }
      cloudAttach(user, remote ? remote.rev : 0, false);
      cloud.status = 'connecting';
      if (!remote) {
        cloud.link.dirty = true; cloudSaveLink(); closeModal();
        showToast('Account linked \u2014 uploading your data');
        await cloudSyncNow(true); return;
      }
      if (cloudIsEmptyState(state)) {
        cloudApplyRemote(remote.data, remote.meta);
        cloud.link.lastSync = Date.now(); cloudSaveLink(); cloud.status = 'synced';
        closeModal(); showToast('Loaded your data from the cloud'); cloudRefreshUI(); return;
      }
      cloud.pending = remote;
      openModal(`
        <div class="modal-body">
          <h3 class="modal-title">Your account already has data</h3>
          <p class="field-hint">This device has its own data too. Choose how to combine them:</p>
          <div class="stack-xs">
            <button type="button" onclick="cloudResolveLink('merge')" class="welcome-option text-left w-full" style="border-color:var(--accent);background:var(--accent-soft);"><span><strong style="font-size:13.5px;">Merge both (recommended)</strong><br><span class="field-hint">Keeps study time, habits, and tasks from both copies.</span></span></button>
            <button type="button" onclick="cloudResolveLink('cloud')" class="welcome-option text-left w-full"><span><strong style="font-size:13.5px;">Use the cloud copy</strong><br><span class="field-hint">Replaces what&rsquo;s on this device.</span></span></button>
            <button type="button" onclick="cloudResolveLink('device')" class="welcome-option text-left w-full"><span><strong style="font-size:13.5px;">Use this device&rsquo;s copy</strong><br><span class="field-hint">Replaces what&rsquo;s in the cloud.</span></span></button>
          </div>
        </div>`);
    }

    async function cloudResolveLink(choice) {
      const remote = cloud.pending; cloud.pending = null;
      if (!remote || !cloud.link) { closeModal(); return; }
      closeModal();
      if (choice === 'cloud') {
        cloudApplyRemote(remote.data, remote.meta);
        cloud.link.dirty = false; cloud.link.lastSync = Date.now(); cloud.status = 'synced';
        showToast('Loaded your cloud data');
      } else if (choice === 'merge') {
        const merged = cloudMerge(state, remote.data);
        cloud.applying = true; try { state = merged; saveState(state); } finally { cloud.applying = false; }
        cloud.link.dirty = true; showToast('Merged \u2014 syncing');
      } else {
        cloud.link.dirty = true; showToast('Keeping this device\u2019s data \u2014 syncing');
      }
      cloudSaveLink();
      try { renderCurrentView(); } catch (e) { /* ignore */ }
      if (choice !== 'cloud') await cloudSyncNow(true);
      cloudRefreshUI();
    }

    // ---- Welcome screen helpers ----
    async function welcomeSignIn(e) {
      e.preventDefault();
      const msg = document.getElementById('wl-auth-msg'), go = document.getElementById('wl-auth-go');
      const email = document.getElementById('wl-email').value.trim(), pw = document.getElementById('wl-pw').value;
      go.disabled = true; go.textContent = 'Signing in…'; msg.textContent = '';
      try {
        const user = await cloudAuth('signin', email, pw, '');
        let remote = null;
        try { remote = await cloudPullDecoded(user.uid); } catch (err) { throw new Error(cloudErr(err)); }
        if (!remote) {
          welcomeUI.signedUser = user; welcomeUI.tab = 'new';
          welcomeRender();
          showToast('Signed in \u2014 no saved data yet. Set up your profile.');
          return;
        }
        const meta = remote.meta || {};
        const pr = meta.profile || {};
        const p = { id: 'p1', name: roomClean(pr.name || user.name || email.split('@')[0], 24) || 'Me', emoji: ROOM_EMOJIS.includes(pr.emoji) ? pr.emoji : '🪐', primary: true };
        profileReg = { active: 'p1', list: [p] }; profilesSave(profileReg); profileReady = true; STORAGE_KEY = dataKeyFor(p);
        resetWorkspaceRuntimeState();
        state = ensureExtras(remote.data);
        saveState(state);
        cloudAdoptIdentity(meta);
        profileSyncRoom(p);
        cloudAttach(user, remote.rev, false);
        cloud.link.lastSync = Date.now(); cloudSaveLink(); cloud.status = 'connecting';
        cloudInit();
        welcomeClose(); applyTheme(); updateTimerDOM();
        showToast(`Welcome back, ${p.name}! Your data is here.`);
        renderCurrentView();
      } catch (err) {
        msg.textContent = err.message; go.disabled = false; go.textContent = 'Sign in';
      }
    }

    function cloudBoot() {
      if (profileReady) cloudInit();
      window.addEventListener('online', () => { if (cloud.link && cloud.user) cloudSyncNow(false); });
      document.addEventListener('visibilitychange', () => {
        if (!cloud.link || !cloud.user) return;
        if (document.hidden) { if (cloud.link.dirty) cloudSyncNow(false); } else cloudSyncNow(false);
      });
    }
    window.addEventListener('DOMContentLoaded', cloudBoot);

