    // =========================================================================
    // 3G. INTEGRATED STUDY ROOMS & 3D SATURN LIBRARY
    // Public/Private rooms (MQTT relay, E2E encrypted rooms + live public directory)
    // =========================================================================
    const ROOM_BROKERS = ['wss://broker.hivemq.com:8884/mqtt', 'wss://broker.emqx.io:8084/mqtt', 'wss://test.mosquitto.org:8081'];
    const ROOM_KEY = profileRoomKey();
    const PUBLIC_DIR_KEY = 'saturn_public_rooms_cache_v1';
    const PUBLIC_DIR_PREFIX = 'saturn/v1/public-directory/';
    const ROOM_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
    const ROOM_EMOJIS = ['🪐', '🌙', '⭐', '🚀', '☄️', '🌍', '☀️', '👾', '🛰️', '🌌'];
    const LIB_SKIN_TONES = ['#f7d5b8', '#e8b892', '#d49a6a', '#b57a4c', '#8a5632', '#5c3820'];
    const LIB_HAIR_STYLES = [
      { id: 'short', label: 'Short' },
      { id: 'bob', label: 'Bob' },
      { id: 'curly', label: 'Curly' },
      { id: 'bun', label: 'Bun' },
      { id: 'long', label: 'Long' }
    ];
    const LIB_HAIR_COLORS = ['#1c1917', '#4a3020', '#8b5a2b', '#d4a855', '#9e3b2b', '#64748b'];
    const LIB_OUTFIT_COLORS = ['#d4a24c', '#4b6399', '#9e5872', '#3b7a62', '#c76f52', '#e5e0d8'];
    const LIB_HATS = [
      { id: 'none', label: 'None' },
      { id: 'beret', label: 'Beret' },
      { id: 'beanie', label: 'Beanie' },
      { id: 'cap', label: 'Cap' },
      { id: 'headband', label: 'Headband' }
    ];
    const roomUI = { board: 'today', zone: 'main', createVis: 'public', selectedMemberId: null, rightTab: 'chat' };

    // ---- Minimal MQTT 3.1.1 client over WebSocket (QoS 0, retained messages, last-will) ----
    class MiniMqtt {
      constructor(opts) {
        this.url = ''; this.clientId = ''; this.keepAlive = 60; this.will = null;
        this.onOpen = () => {}; this.onMessage = () => {}; this.onClose = () => {};
        Object.assign(this, opts);
        this.ws = null; this.buf = new Uint8Array(0); this.connected = false; this._done = false;
        this.pingTimer = null; this.connackTimer = null; this.lastRx = 0; this.pid = 0;
      }
      static str(s) { const b = new TextEncoder().encode(s); const o = new Uint8Array(2 + b.length); o[0] = b.length >> 8; o[1] = b.length & 255; o.set(b, 2); return o; }
      static bin(b) { const o = new Uint8Array(2 + b.length); o[0] = b.length >> 8; o[1] = b.length & 255; o.set(b, 2); return o; }
      static varint(n) { const a = []; do { let d = n % 128; n = Math.floor(n / 128); if (n > 0) d |= 128; a.push(d); } while (n > 0); return Uint8Array.from(a); }
      static concat(...parts) {
        const arrs = parts.map(p => (p instanceof Uint8Array ? p : Uint8Array.from(p)));
        const o = new Uint8Array(arrs.reduce((a, p) => a + p.length, 0));
        let off = 0; arrs.forEach(p => { o.set(p, off); off += p.length; });
        return o;
      }
      _send(bytes) {
        if (this.ws && this.ws.readyState === 1) this.ws.send(ArrayBuffer.isView(bytes) ? bytes : Uint8Array.from(bytes));
      }
      connect() {
        let ws;
        try { ws = new WebSocket(this.url, 'mqtt'); } catch (e) { setTimeout(() => this._closed('bad url'), 0); return; }
        ws.binaryType = 'arraybuffer';
        this.ws = ws;
        ws.onopen = () => {
          this._sendConnect();
          this.connackTimer = setTimeout(() => this._fail('connack timeout'), 10000);
        };
        ws.onmessage = ev => { if (typeof ev.data === 'string') return; this.lastRx = Date.now(); this._onData(new Uint8Array(ev.data)); };
        ws.onerror = () => {};
        ws.onclose = () => this._closed('closed');
      }
      _sendConnect() {
        const M = MiniMqtt;
        const flags = 0x02 | (this.will ? 0x04 | 0x20 : 0);
        let payload = M.str(this.clientId);
        if (this.will) payload = M.concat(payload, M.str(this.will.topic), M.bin(this.will.payload));
        const body = M.concat(M.str('MQTT'), [4, flags, this.keepAlive >> 8, this.keepAlive & 255], payload);
        this._send(M.concat([0x10], M.varint(body.length), body));
      }
      _onData(chunk) {
        this.buf = MiniMqtt.concat(this.buf, chunk);
        while (this.buf.length >= 2) {
          let mult = 1, len = 0, i = 1, b;
          do {
            if (i >= this.buf.length) return;
            b = this.buf[i++]; len += (b & 127) * mult; mult *= 128;
            if (mult > 2097152 * 128) { this._fail('bad length'); return; }
          } while (b & 128);
          if (this.buf.length < i + len) return;
          const type = this.buf[0] >> 4, flags = this.buf[0] & 15;
          const body = this.buf.slice(i, i + len);
          this.buf = this.buf.slice(i + len);
          this._packet(type, flags, body);
        }
      }
      _packet(type, flags, body) {
        if (type === 2) {
          clearTimeout(this.connackTimer);
          if (body[1] === 0) {
            this.connected = true;
            this.lastRx = Date.now();
            this.pingTimer = setInterval(() => {
              if (Date.now() - this.lastRx > this.keepAlive * 1500) { this._fail('keepalive'); return; }
              this._send([0xC0, 0]);
            }, this.keepAlive * 500);
            this.onOpen();
          } else this._fail('refused ' + body[1]);
        } else if (type === 3) {
          const qos = (flags >> 1) & 3, retain = !!(flags & 1);
          const tlen = (body[0] << 8) | body[1];
          const topic = new TextDecoder().decode(body.subarray(2, 2 + tlen));
          let pos = 2 + tlen;
          if (qos > 0) { const pid = (body[pos] << 8) | body[pos + 1]; pos += 2; if (qos === 1) this._send([0x40, 2, pid >> 8, pid & 255]); }
          this.onMessage(topic, body.slice(pos), retain);
        }
      }
      subscribe(filters) {
        const M = MiniMqtt;
        this.pid = (this.pid % 65535) + 1;
        const body = M.concat([this.pid >> 8, this.pid & 255], ...filters.map(f => M.concat(M.str(f), [0])));
        this._send(M.concat([0x82], M.varint(body.length), body));
      }
      publish(topic, payload, retain) {
        const M = MiniMqtt;
        const bytes = typeof payload === 'string' ? new TextEncoder().encode(payload) : payload;
        const body = M.concat(M.str(topic), bytes);
        this._send(M.concat([0x30 | (retain ? 1 : 0)], M.varint(body.length), body));
      }
      close(clean) {
        if (clean && this.connected) this._send([0xE0, 0]);
        try { this.ws && this.ws.close(); } catch (e) { /* ignore */ }
        this._closed('closed');
      }
      _fail(reason) { try { this.ws && this.ws.close(); } catch (e) { /* ignore */ } this._closed(reason); }
      _closed(reason) {
        if (this._done) return;
        this._done = true; this.connected = false;
        clearInterval(this.pingTimer); clearTimeout(this.connackTimer);
        this.onClose(reason);
      }
    }

    // ---- End-to-end encryption: key and topic names are derived from the room code ----
    function roomCryptoOk() { return !!(window.crypto && window.crypto.subtle && typeof TextEncoder !== 'undefined'); }
    function roomHex(buf) { return Array.from(new Uint8Array(buf), b => b.toString(16).padStart(2, '0')).join(''); }
    async function roomRid(code) {
      return roomHex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('saturn-rid-v1:' + code))).slice(0, 24);
    }
    async function roomDeriveKey(code) {
      const enc = new TextEncoder();
      const base = await crypto.subtle.importKey('raw', enc.encode(code), 'PBKDF2', false, ['deriveKey']);
      return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: enc.encode('saturn-room-v1'), iterations: 100000, hash: 'SHA-256' },
        base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    }
    async function roomEncrypt(obj) {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, roomRt.key, new TextEncoder().encode(JSON.stringify(obj))));
      return MiniMqtt.concat(iv, ct);
    }
    async function roomDecrypt(bytes) {
      if (!bytes || bytes.length < 29) return null;
      try {
        const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(0, 12) }, roomRt.key, bytes.slice(12));
        return JSON.parse(new TextDecoder().decode(pt));
      } catch (e) { return null; }
    }

    // ---- Local profile / saved room / avatar look / seat ----
    function roomLoadStore() { try { const s = JSON.parse(localStorage.getItem(ROOM_KEY)); if (s && typeof s === 'object') return s; } catch (e) { /* ignore */ } return {}; }
    let roomStore = roomLoadStore();
    function roomSave() { try { localStorage.setItem(ROOM_KEY, JSON.stringify(roomStore)); } catch (e) { /* ignore */ } }
    function roomRandom(n) { return Array.from(crypto.getRandomValues(new Uint8Array(n)), b => ROOM_ALPHABET[b % ROOM_ALPHABET.length]).join(''); }
    function defaultAvatarLook() {
      return { skin: '#e8b892', hair: 'short', hairColor: '#4a3020', outfit: '#d4a24c', hat: 'beret' };
    }
    function roomMe() {
      if (!roomStore.me || !roomStore.me.id) {
        roomStore.me = {
          id: roomRandom(10),
          name: 'Student ' + (100 + Math.floor(Math.random() * 900)),
          emoji: ROOM_EMOJIS[Math.floor(Math.random() * ROOM_EMOJIS.length)],
          hideSubject: false,
          prop: 'book',
          look: defaultAvatarLook(),
          seat: { zone: 'main', tableId: 'pair-3', seatIdx: 0 },
          shareTimer: false
        };
        roomSave();
      }
      if (!roomStore.me.prop) roomStore.me.prop = 'book';
      if (!roomStore.me.look) roomStore.me.look = defaultAvatarLook();
      if (!roomStore.me.seat) roomStore.me.seat = { zone: 'main', tableId: 'pair-3', seatIdx: 0 };
      return roomStore.me;
    }

    function loadPublicCache() {
      try {
        const raw = JSON.parse(localStorage.getItem(PUBLIC_DIR_KEY));
        if (raw && typeof raw === 'object') return raw;
      } catch (e) { /* ignore */ }
      return {};
    }
    function savePublicCache(map) {
      try { localStorage.setItem(PUBLIC_DIR_KEY, JSON.stringify(map)); } catch (e) { /* ignore */ }
    }

    const roomRt = {
      status: 'offline', clients: {}, rid: '', key: null, code: '', connectedBrokers: [], members: {}, meta: null, goal: null,
      feed: [], chat: [], seenChat: {}, unreadChat: 0, lastChatSend: 0, hb: null, tick: null, retries: {}, attempts: {}, seenCheers: {}, lastCheer: {}, rf: null, pubT: null, error: '', createMeta: null,
      // Public room directory live state (also multi-broker!)
      pubClients: {}, pubStatus: 'offline', pubAttempts: {}, pubRetries: {}, publicRooms: loadPublicCache()
    };

    function roomNormCode(input) { return String(input || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }
    function roomFmtCode(c) { return c.length === 10 ? c.slice(0, 5) + '-' + c.slice(5) : c; }
    function roomTopic(suffix) { return 'saturn/v1/' + roomRt.rid + '/' + suffix; }
    function roomHost(url) { try { return new URL(url.replace(/^ws/, 'http')).host; } catch (e) { return url; } }
    function roomBrokerList() {
      if (roomStore.broker) return [roomStore.broker];
      return ROOM_BROKERS.slice();
    }
    function roomConnectedClients() {
      return Object.values(roomRt.clients).filter(c => c && c.connected);
    }
    function roomConnectedPubClients() {
      return Object.values(roomRt.pubClients).filter(c => c && c.connected);
    }
    function roomUpdateConnStatus() {
      const connUrls = Object.keys(roomRt.clients).filter(u => roomRt.clients[u] && roomRt.clients[u].connected);
      roomRt.connectedBrokers = connUrls;
      if (!roomStore.current) {
        roomRt.status = 'offline';
        return;
      }
      if (connUrls.length > 0) {
        roomRt.status = 'connected';
        roomRt.error = '';
      } else {
        const totalAttempts = Object.values(roomRt.attempts).reduce((a, b) => a + b, 0);
        roomRt.status = totalAttempts > 0 ? 'reconnecting' : 'connecting';
        if (totalAttempts > 0) roomRt.error = 'Can\u2019t reach the free servers yet. Retrying…';
      }
    }
    function roomClean(str, max) { return String(str == null ? '' : str).replace(/[\u0000-\u001f<>]/g, '').slice(0, max); }
    function roomNum(n) { n = Number(n); return Number.isFinite(n) && n >= 0 ? Math.min(n, 1e9) : 0; }
    function roomTs(n) { n = Number(n); return Number.isFinite(n) && n > 0 ? Math.min(n, 4102444800000) : 0; }

    function roomSharedTimerObj() {
      const me = roomMe();
      if (!me.shareTimer) return null;
      const rem = timerState.mode === 'stopwatch' ? 0 : timerState.remainingSeconds;
      return {
        goal: roomClean(timerState.taskNote || '', 60) || 'Focus session',
        mins: Math.max(1, Math.round((timerState.totalSeconds || 1500) / 60)),
        remSecs: rem,
        running: !!timerState.isRunning,
        endAt: timerState.isRunning && rem > 0 ? Date.now() + rem * 1000 : 0,
        at: Date.now()
      };
    }

    function roomPresenceObj() {
      const me = roomMe();
      const link = parseStudyLink();
      let st = 'idle';
      if (timerState.isRunning) st = isStudyFocusPhase() ? (link ? 'studying' : 'focusing') : 'break';
      const showSubject = st === 'studying' && link && !me.hideSubject;
      return {
        v: 1, id: me.id, name: me.name, emoji: me.emoji, state: st,
        subject: showSubject ? link.subject.name : null, topic: showSubject && link.topic ? link.topic.name : null,
        goal: roomClean(timerState.taskNote || '', 60) || null,
        prop: ['book', 'tablet', 'laptop'].includes(me.prop) ? me.prop : 'book',
        look: me.look || defaultAvatarLook(),
        seat: me.seat || { zone: 'main', tableId: 'pair-3', seatIdx: 0 },
        sharedTimer: roomSharedTimerObj(),
        live: st === 'studying' || st === 'focusing' ? timerState.elapsedSeconds : 0,
        at: Date.now(), ts: Date.now()
      };
    }
    function roomStatsObj() {
      const me = roomMe();
      return { v: 1, id: me.id, name: me.name, emoji: me.emoji, day: getTodayKey(), today: studySecondsToday('all'), week: studySecondsWeek(), ts: Date.now() };
    }

    // Fan-out publish to ALL connected brokers so friends on any reachable server always stay in sync
    async function roomPublish(suffix, obj, retain, onlyClient) {
      if (!roomRt.key) return;
      const targets = onlyClient ? (onlyClient.connected ? [onlyClient] : []) : roomConnectedClients();
      if (!targets.length) return;
      const payload = await roomEncrypt(obj);
      const topic = roomTopic(suffix);
      targets.forEach(c => {
        if (c && c.connected) c.publish(topic, payload, !!retain);
      });
    }

    function roomIsPublicCurrent() {
      const cur = roomStore.current;
      if (!cur) return false;
      if (roomRt.meta && typeof roomRt.meta.isPublic === 'boolean') return roomRt.meta.isPublic;
      return !!cur.isPublic;
    }

    // Publishes ONLY public rooms to the shared public directory topic across ALL connected brokers.
    // Private rooms are NEVER published to the public directory.
    function roomPublishPublicDir(forceRemove) {
      const cur = roomStore.current;
      if (!cur || !roomIsPublicCurrent() || !roomRt.rid) return;
      const topic = PUBLIC_DIR_PREFIX + roomRt.rid;
      const allClients = [...roomConnectedPubClients(), ...roomConnectedClients()];
      if (forceRemove) {
        delete roomRt.publicRooms[roomRt.rid];
        savePublicCache(roomRt.publicRooms);
        allClients.forEach(c => { if (c && c.connected) c.publish(topic, new Uint8Array(0), true); });
        return;
      }
      const list = roomMembersList().filter(m => m.state !== 'offline');
      const studying = list.filter(m => m.state === 'studying' || m.state === 'focusing').length;
      const entry = {
        v: 1,
        rid: roomRt.rid,
        code: cur.code,
        name: (roomRt.meta && roomRt.meta.name) || cur.name || 'Saturn Library',
        host: roomMe().name,
        count: Math.max(1, list.length),
        studying,
        ts: Date.now()
      };
      roomRt.publicRooms[roomRt.rid] = entry;
      savePublicCache(roomRt.publicRooms);
      const raw = JSON.stringify(entry);
      allClients.forEach(c => { if (c && c.connected) c.publish(topic, raw, true); });
    }

    async function roomPublishAll(onlyClient) {
      const me = roomMe();
      await roomPublish('s/' + me.id, roomStatsObj(), true, onlyClient);
      await roomPublish('p/' + me.id, roomPresenceObj(), true, onlyClient);
      if (!onlyClient && roomIsPublicCurrent()) roomPublishPublicDir(false);
    }

    function roomOnTimerChange() {
      if (roomRt.status === 'connected') {
        clearTimeout(roomRt.pubT);
        roomRt.pubT = setTimeout(() => roomPublishAll(), 250);
      }
      if (activeTab === 'rooms' && roomStore.current) {
        roomSyncLibraryUI();
      }
    }

    function roomPushFeed(text) {
      roomRt.feed.unshift({ t: Date.now(), text });
      if (roomRt.feed.length > 20) roomRt.feed.length = 20;
    }

    function roomRefreshUI() {
      clearTimeout(roomRt.rf);
      roomRt.rf = setTimeout(() => {
        try { renderSidebar(); } catch (e) { /* ignore */ }
        if (activeTab === 'rooms') {
          if (roomStore.current && document.getElementById('saturn-lib-viewport')) {
            roomSyncLibraryUI();
          } else {
            renderCurrentView();
          }
        }
      }, 120);
    }

    // ---- Public Rooms Directory Listener (multi-broker so public rooms appear from every server) ----
    function roomPublicList() {
      const now = Date.now();
      const maxAge = 6 * 3600 * 1000;
      const curCode = roomStore.current ? roomStore.current.code : '';
      return Object.values(roomRt.publicRooms || {})
        .filter(r => r && r.code && r.code.length === 10 && (!r.ts || now - r.ts < maxAge))
        .sort((a, b) => (b.count - a.count) || (b.ts - a.ts))
        .map(r => Object.assign({}, r, { isCurrent: r.code === curCode }));
    }

    function roomPublicConnectUrl(url) {
      const existing = roomRt.pubClients[url];
      if (existing && (existing.connected || (existing.ws && existing.ws.readyState === 0))) return;
      clearTimeout(roomRt.pubRetries[url]);
      const client = new MiniMqtt({
        url,
        clientId: 'saturn-pub-' + roomMe().id + '-' + Math.random().toString(36).slice(2, 6),
        keepAlive: 60,
        onOpen: () => {
          if (roomRt.pubClients[url] !== client) return;
          roomRt.pubAttempts[url] = 0;
          roomRt.pubStatus = 'connected';
          client.subscribe([PUBLIC_DIR_PREFIX + '#']);
          if (roomIsPublicCurrent() && roomRt.rid) roomPublishPublicDir(false);
          roomRefreshPublicDom();
        },
        onMessage: (topic, payload) => {
          if (!topic.startsWith(PUBLIC_DIR_PREFIX)) return;
          const rid = topic.slice(PUBLIC_DIR_PREFIX.length);
          if (!rid) return;
          if (!payload || !payload.length) {
            if (roomRt.publicRooms[rid]) {
              delete roomRt.publicRooms[rid];
              savePublicCache(roomRt.publicRooms);
              roomRefreshPublicDom();
            }
            return;
          }
          try {
            const obj = JSON.parse(new TextDecoder().decode(payload));
            if (!obj || obj.v !== 1 || !obj.code) return;
            const code = roomNormCode(obj.code);
            if (code.length !== 10) return;
            const ts = roomTs(obj.ts) || Date.now();
            const prev = roomRt.publicRooms[rid];
            if (prev && prev.ts && ts < prev.ts) return;
            roomRt.publicRooms[rid] = {
              v: 1,
              rid,
              code,
              name: roomClean(obj.name, 40) || 'Public Library',
              host: roomClean(obj.host, 24) || 'Student',
              count: Math.max(1, roomNum(obj.count)),
              studying: roomNum(obj.studying),
              ts
            };
            savePublicCache(roomRt.publicRooms);
            roomRefreshPublicDom();
          } catch (e) { /* ignore malformed */ }
        },
        onClose: () => {
          if (roomRt.pubClients[url] !== client) return;
          delete roomRt.pubClients[url];
          roomRt.pubStatus = roomConnectedPubClients().length > 0 ? 'connected' : 'offline';
          const att = (roomRt.pubAttempts[url] || 0) + 1;
          roomRt.pubAttempts[url] = att;
          roomRt.pubRetries[url] = setTimeout(() => roomPublicConnectUrl(url), Math.min(45000, 3000 * Math.pow(2, Math.min(att - 1, 3))));
          roomRefreshPublicDom();
        }
      });
      roomRt.pubClients[url] = client;
      client.connect();
    }

    function roomPublicConnect() {
      const urls = roomBrokerList();
      if (roomConnectedPubClients().length === 0) roomRt.pubStatus = 'connecting';
      urls.forEach(url => roomPublicConnectUrl(url));
    }

    function roomRefreshPublicDom() {
      const el = document.getElementById('public-rooms-section');
      if (el) el.innerHTML = renderPublicRoomsInnerHtml();
    }

    // ---- Room Multi-Broker Connection Lifecycle ----
    function roomCloseAllClients(clean) {
      Object.values(roomRt.retries).forEach(t => clearTimeout(t));
      roomRt.retries = {};
      Object.values(roomRt.clients).forEach(c => {
        if (!c) return;
        c.onClose = () => {};
        try { c.close(!!clean); } catch (e) { /* ignore */ }
      });
      roomRt.clients = {};
      roomRt.connectedBrokers = [];
    }

    async function roomConnectBroker(url, cur, willPayload) {
      if (roomStore.current !== cur) return;
      clearTimeout(roomRt.retries[url]);
      const me = roomMe();
      const will = { topic: roomTopic('p/' + me.id), payload: willPayload };
      const client = new MiniMqtt({
        url,
        clientId: 'saturn-' + me.id + '-' + Math.random().toString(36).slice(2, 6),
        keepAlive: 60,
        will,
        onOpen: () => {
          if (roomRt.clients[url] !== client || roomStore.current !== cur) return;
          roomRt.attempts[url] = 0;
          roomUpdateConnStatus();
          client.subscribe([roomTopic('#')]);
          roomPublishAll(client);
          roomPublish('ping', { v: 1, from: me.id, ts: Date.now() }, false, client);
          if (roomRt.createMeta) {
            roomPublish('meta', { v: 1, name: roomRt.createMeta.name, isPublic: !!roomRt.createMeta.isPublic, by: me.id, ts: Date.now() }, true, client);
          }
          if (roomIsPublicCurrent()) roomPublishPublicDir(false);
          if (!roomRt.hb) roomRt.hb = setInterval(() => roomPublishAll(), 30000);
          if (!roomRt.tick) roomRt.tick = setInterval(updateRoomLiveDOM, 1000);
          roomRefreshUI();
        },
        onMessage: (topic, payload, retain) => {
          if (roomRt.clients[url] === client) roomOnMessage(topic, payload, url, retain);
        },
        onClose: () => {
          if (roomRt.clients[url] !== client) return;
          delete roomRt.clients[url];
          if (!roomStore.current || roomStore.current !== cur) {
            roomUpdateConnStatus();
            return;
          }
          const att = (roomRt.attempts[url] || 0) + 1;
          roomRt.attempts[url] = att;
          roomUpdateConnStatus();
          roomRt.retries[url] = setTimeout(() => {
            if (roomStore.current === cur && roomRt.key) roomConnectBroker(url, cur, willPayload);
          }, Math.min(30000, 2000 * Math.pow(2, Math.min(att - 1, 4))));
          roomRefreshUI();
        }
      });
      if (roomRt.clients[url]) {
        const old = roomRt.clients[url];
        old.onClose = () => {};
        try { old.close(false); } catch (e) { /* ignore */ }
      }
      roomRt.clients[url] = client;
      client.connect();
    }

    async function roomConnect() {
      const cur = roomStore.current;
      if (!cur) return;
      roomCloseAllClients(false);
      if (!roomCryptoOk()) {
        roomRt.status = 'unsupported';
        roomRt.error = 'Study rooms need a secure browser context (https, localhost or a local file).';
        roomRefreshUI();
        return;
      }
      roomRt.status = 'connecting';
      roomRt.attempts = {};
      roomRefreshUI();
      if (roomRt.code !== cur.code || !roomRt.key) {
        roomRt.key = await roomDeriveKey(cur.code);
        roomRt.rid = await roomRid(cur.code);
        roomRt.code = cur.code;
        roomRt.members = {}; roomRt.meta = null; roomRt.goal = null; roomRt.feed = []; roomRt.chat = roomLoadChatCache(cur.code); roomRt.seenChat = {}; roomRt.chat.forEach(x => { if (x.id) roomRt.seenChat[x.id] = 1; }); roomRt.unreadChat = 0;
      }
      if (roomStore.current !== cur) return;
      const me = roomMe();
      const willPayload = await roomEncrypt({ v: 1, id: me.id, state: 'offline', ts: Date.now() });
      if (roomStore.current !== cur) return;
      const urls = roomBrokerList();
      urls.forEach(url => roomConnectBroker(url, cur, willPayload));
    }

    function roomMemberState(m) {
      if (!m.pres || m.pres.state === 'offline') return 'offline';
      const refTs = m.pres.rxAt || m.pres.ts;
      if (Date.now() - refTs > 180000) return 'offline';
      return m.pres.state;
    }

    async function roomOnMessage(topic, payload, brokerUrl, retain) {
      const prefix = 'saturn/v1/' + roomRt.rid + '/';
      if (!topic.startsWith(prefix) || !payload.length) return;
      const rest = topic.slice(prefix.length);
      const obj = await roomDecrypt(payload);
      if (!obj || obj.v !== 1) return;
      const me = roomMe();
      const [kind] = rest.split('/');
      const bKey = brokerUrl || 'default';

      if (kind === 's' || kind === 'p') {
        const id = roomClean(obj.id, 24);
        if (!id) return;
        const m = roomRt.members[id] || (roomRt.members[id] = { id, brokerTs: {} });
        if (!m.brokerTs) m.brokerTs = {};
        if (obj.name) m.name = roomClean(obj.name, 24);
        if (obj.emoji && ROOM_EMOJIS.includes(obj.emoji)) m.emoji = obj.emoji;
        const msgTs = roomTs(obj.ts) || Date.now();

        if (kind === 's') {
          if (m.stats && msgTs <= m.stats.ts) return;
          m.stats = { day: roomClean(obj.day, 10), today: roomNum(obj.today), week: roomNum(obj.week), ts: msgTs };
        } else {
          const incomingState = ['studying', 'focusing', 'break', 'idle', 'offline'].includes(obj.state) ? obj.state : 'idle';
          if (incomingState === 'offline') {
            delete m.brokerTs[bKey];
            // Stay online if another broker saw this member active within the last 45 seconds
            const stillFreshElsewhere = Object.values(m.brokerTs).some(t => Date.now() - t < 45000);
            if (stillFreshElsewhere) return;
            if (m.pres && m.pres.state === 'offline') return;
          } else {
            m.brokerTs[bKey] = Date.now();
            if (m.pres && m.pres.state !== 'offline' && msgTs < m.pres.ts) return;
            if (m.pres && m.pres.state === incomingState && msgTs === m.pres.ts) return;
          }
          const prev = roomMemberState(m);
          m.pres = {
            state: incomingState,
            subject: obj.subject ? roomClean(obj.subject, 40) : null,
            topic: obj.topic ? roomClean(obj.topic, 40) : null,
            goal: obj.goal ? roomClean(obj.goal, 60) : null,
            prop: ['book', 'tablet', 'laptop'].includes(obj.prop) ? obj.prop : 'book',
            look: obj.look && typeof obj.look === 'object' ? obj.look : (m.pres && m.pres.look ? m.pres.look : defaultAvatarLook()),
            seat: obj.seat && obj.seat.tableId ? obj.seat : (m.pres && m.pres.seat ? m.pres.seat : { zone: 'main', tableId: 'pair-1', seatIdx: 0 }),
            sharedTimer: obj.sharedTimer || null,
            live: roomNum(obj.live), at: retain ? (roomTs(obj.at) || Date.now()) : Date.now(), ts: msgTs, rxAt: retain ? msgTs : Date.now()
          };
          if (id !== me.id && Date.now() - m.pres.ts < 60000) {
            const now = roomMemberState(m);
            if (now === 'studying' && prev !== 'studying') roomPushFeed(`${m.name || 'A friend'} started studying${m.pres.subject ? ' ' + m.pres.subject : ''}`);
            else if (prev === 'offline' && now !== 'offline') roomPushFeed(`${m.name || 'A friend'} entered the library`);
          }
        }
        roomRefreshUI();
      } else if (kind === 'c') {
        if (obj.from === me.id || (obj.to !== me.id && obj.to !== 'all')) return;
        if (!obj.id || roomRt.seenCheers[obj.id] || Date.now() - roomTs(obj.ts) > 30000) return;
        roomRt.seenCheers[obj.id] = 1;
        const who = roomClean(obj.name, 24) || 'A friend';
        const msg = obj.kind === 'come' ? `📣 ${who} says: come study with us!` : `👏 ${who} is cheering you on!`;
        roomPushFeed(msg);
        showToast(msg);
        celebrate(false);
        roomRefreshUI();
      } else if (rest === 'meta') {
        const ts = roomTs(obj.ts);
        if (!roomRt.meta || ts > roomRt.meta.ts) {
          roomRt.meta = { name: roomClean(obj.name, 40), isPublic: !!obj.isPublic, ts };
          if (roomStore.current && roomRt.meta.name) {
            roomStore.current.name = roomRt.meta.name;
            roomStore.current.isPublic = !!roomRt.meta.isPublic;
            roomRemember(roomStore.current.code, roomRt.meta.name, !!roomRt.meta.isPublic);
            roomSave();
          }
          roomRefreshUI();
        }
      } else if (kind === 'm') {
        if (!obj.id || roomRt.seenChat[obj.id]) return;
        const text = roomClean(obj.text, 300).trim();
        if (!text) return;
        roomPushChatMsg({
          id: roomClean(obj.id, 20),
          from: roomClean(obj.from, 24),
          name: roomClean(obj.name, 24) || 'Friend',
          look: obj.look && typeof obj.look === 'object' ? obj.look : defaultAvatarLook(),
          text,
          ts: roomTs(obj.ts) || Date.now()
        }, obj.from !== me.id);
      } else if (rest === 'chatsync') {
        if (Array.isArray(obj.items)) {
          let added = false;
          obj.items.slice(-20).forEach(it => {
            if (!it || !it.id || roomRt.seenChat[it.id]) return;
            const text = roomClean(it.text, 300).trim();
            if (!text) return;
            roomPushChatMsg({
              id: roomClean(it.id, 20),
              from: roomClean(it.from, 24),
              name: roomClean(it.name, 24) || 'Friend',
              look: it.look && typeof it.look === 'object' ? it.look : defaultAvatarLook(),
              text,
              ts: roomTs(it.ts) || Date.now()
            }, false, true);
            added = true;
          });
          if (added) roomSyncChatDOM();
        }
      } else if (rest === 'ping') {
        if (obj.from && obj.from !== me.id) {
          clearTimeout(roomRt.pubT);
          roomRt.pubT = setTimeout(() => {
            roomPublishAll();
            if (roomRt.chat.length) {
              roomPublish('chatsync', { v: 1, items: roomRt.chat.slice(-15), ts: Date.now() }, false);
            }
          }, 200);
        }
      } else if (rest === 'goal') {
        const ts = roomTs(obj.ts);
        if (!roomRt.goal || ts > roomRt.goal.ts) {
          roomRt.goal = { hours: roomNum(obj.hours), name: roomClean(obj.name, 24), ts };
          roomRefreshUI();
        }
      }
    }

    function roomRemember(code, name, isPublic) {
      const list = (roomStore.recent || []).filter(r => r.code !== code);
      list.unshift({ code, name: name || '', isPublic: !!isPublic, ts: Date.now() });
      roomStore.recent = list.slice(0, 6);
    }

    // ---- Room Actions ----
    function roomApplyProfileFrom(prefix) {
      const nm = roomClean((document.getElementById(prefix + 'name') || {}).value, 24).trim();
      const me = roomMe();
      if (nm) me.name = nm;
    }

    function roomSetCreateVis(vis) {
      roomUI.createVis = vis === 'private' ? 'private' : 'public';
      const pubBtn = document.getElementById('rc-vis-public');
      const prvBtn = document.getElementById('rc-vis-private');
      const hint = document.getElementById('rc-vis-hint');
      if (pubBtn && prvBtn) {
        pubBtn.className = 'btn btn-sm flex-1 ' + (roomUI.createVis === 'public' ? 'btn-primary' : 'btn-secondary');
        prvBtn.className = 'btn btn-sm flex-1 ' + (roomUI.createVis === 'private' ? 'btn-primary' : 'btn-secondary');
      }
      if (hint) {
        hint.textContent = roomUI.createVis === 'public'
          ? 'Shown in Public Rooms below — anybody can see and join your library.'
          : 'Hidden from Public Rooms — only people with the room code can enter.';
      }
    }

    async function roomCreate(e) {
      e.preventDefault();
      if (!roomCryptoOk()) { showToast('Study rooms need a secure browser context'); return; }
      roomApplyProfileFrom('rc-');
      const name = roomClean((document.getElementById('rc-room') || {}).value, 40).trim() || 'Saturn Library';
      const isPublic = roomUI.createVis === 'public';
      const code = roomRandom(10);
      roomUI.zone = 'main';
      roomUI.selectedMemberId = null;
      roomStore.current = { code, name, isPublic };
      roomRemember(code, name, isPublic);
      roomSave();
      roomRt.createMeta = { name, isPublic };
      roomRt.attempts = {}; roomRt.code = '';
      // Immediately cache locally if public so it appears in Public Rooms right away
      if (isPublic) {
        const rid = await roomRid(code);
        roomRt.rid = rid;
        roomRt.publicRooms[rid] = { v: 1, rid, code, name, host: roomMe().name, count: 1, studying: timerState.isRunning ? 1 : 0, ts: Date.now() };
        savePublicCache(roomRt.publicRooms);
      }
      roomConnect();
      showToast(isPublic ? 'Public library created — anyone can see and join!' : 'Private library created — share the room code to invite friends');
      renderCurrentView();
    }

    async function roomJoinFromForm(e) {
      e.preventDefault();
      roomApplyProfileFrom('rj-');
      roomJoinCode((document.getElementById('rj-code') || {}).value, false);
    }

    function roomJoinPublic(code, name) {
      roomJoinCode(code, true, name);
    }

    function roomJoinCode(input, isPublicHint, knownName) {
      const code = roomNormCode(input);
      if (code.length !== 10 || [...code].some(c => !ROOM_ALPHABET.includes(c))) {
        showToast('That code doesn\u2019t look right — it has 10 letters/numbers, like ABCDE-FGHJK');
        return;
      }
      if (!roomCryptoOk()) { showToast('Study rooms need a secure browser context'); return; }
      const known = (roomStore.recent || []).find(r => r.code === code);
      const isPublic = typeof isPublicHint === 'boolean' ? isPublicHint : !!(known && known.isPublic);
      const name = knownName || (known ? known.name : '');
      roomUI.zone = 'main';
      roomUI.selectedMemberId = null;
      roomStore.current = { code, name, isPublic };
      roomRemember(code, name, isPublic);
      roomSave();
      roomRt.attempts = {}; roomRt.code = '';
      if (typeof SaturnLibrary3D !== 'undefined') SaturnLibrary3D.dispose();
      roomConnect();
      showToast('Entering library…');
      renderCurrentView();
    }

    async function roomLeave(erase) {
      const me = roomMe();
      const onlineOthers = roomMembersList().filter(m => !m.isMe && m.state !== 'offline').length;
      if (roomIsPublicCurrent() && onlineOthers === 0) {
        roomPublishPublicDir(true);
      }
      const activeClients = roomConnectedClients();
      if (activeClients.length && roomRt.key) {
        if (erase) {
          activeClients.forEach(c => {
            c.publish(roomTopic('s/' + me.id), new Uint8Array(0), true);
            c.publish(roomTopic('p/' + me.id), new Uint8Array(0), true);
          });
        } else {
          await roomPublish('p/' + me.id, { v: 1, id: me.id, name: me.name, emoji: me.emoji, state: 'offline', ts: Date.now() }, true);
          await roomPublish('s/' + me.id, roomStatsObj(), true);
        }
      }
      const oldClients = Object.values(roomRt.clients);
      roomStore.current = null; roomSave();
      clearInterval(roomRt.hb); clearInterval(roomRt.tick); roomRt.hb = null; roomRt.tick = null;
      Object.values(roomRt.retries).forEach(t => clearTimeout(t));
      roomRt.retries = {}; roomRt.clients = {}; roomRt.connectedBrokers = [];
      roomRt.status = 'offline'; roomRt.members = {}; roomRt.feed = []; roomRt.chat = []; roomRt.seenChat = {}; roomRt.unreadChat = 0; roomRt.meta = null; roomRt.goal = null; roomRt.code = ''; roomRt.key = null; roomRt.createMeta = null;
      if (typeof SaturnLibrary3D !== 'undefined') SaturnLibrary3D.dispose();
      oldClients.forEach(c => { if (c) { c.onClose = () => {}; setTimeout(() => { try { c.close(true); } catch (e) {} }, 150); } });
      showToast(erase ? 'Left the library and erased your stats' : 'Left the library');
      closeModal();
      renderCurrentView();
    }

    function roomSendCheer(toId, kind) {
      if (roomRt.status !== 'connected') { showToast('Connecting to room…'); return; }
      const now = Date.now();
      if (now - (roomRt.lastCheer[toId] || 0) < 4000) { showToast('Easy there — one cheer at a time'); return; }
      roomRt.lastCheer[toId] = now;
      const me = roomMe();
      roomPublish('c/' + me.id, { v: 1, id: roomRandom(8), from: me.id, name: me.name, to: toId, kind, ts: now }, false);
      const target = toId === 'all' ? 'everyone' : ((roomRt.members[toId] || {}).name || 'your friend');
      showToast(kind === 'come' ? `📣 Nudged ${target}` : `👏 Cheered ${target}`);
    }

    function roomCopy(text, okMsg) {
      const done = () => showToast(okMsg || 'Copied');
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, () => showToast('Copy failed — select and copy manually'));
      else {
        const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select();
        try { document.execCommand('copy'); done(); } catch (e) { showToast('Copy failed'); }
        ta.remove();
      }
    }
    function roomCopyCode() { if (roomStore.current) roomCopy(roomFmtCode(roomStore.current.code), 'Room code copied'); }
    function roomCopyInvite() {
      if (!roomStore.current) return;
      const code = roomFmtCode(roomStore.current.code);
      const vis = roomIsPublicCurrent() ? 'public' : 'private';
      let text = `Join my ${vis} Saturn Library 🪐\nRoom code: ${code}`;
      if (/^https?:$/.test(location.protocol)) text += `\n${location.origin}${location.pathname}#join=${code}`;
      roomCopy(text, 'Invite copied');
    }

    // ---- Library Seat, Prop, Look, Timer & Zone Controls ----
    function libTableList(zone) {
      if (zone === 'group') {
        return [
          { id: 'cabin-1', label: 'Cabin 1', max: 8, kind: 'cabin' },
          { id: 'cabin-2', label: 'Cabin 2', max: 8, kind: 'cabin' },
          { id: 'cabin-3', label: 'Cabin 3', max: 8, kind: 'cabin' },
          { id: 'cabin-4', label: 'Cabin 4', max: 8, kind: 'cabin' },
          { id: 'cabin-5', label: 'Cabin 5', max: 8, kind: 'cabin' }
        ];
      }
      return [
        { id: 'pair-1', label: 'Table 1', max: 2, expandable: true, kind: 'pair' },
        { id: 'pair-2', label: 'Table 2', max: 2, expandable: true, kind: 'pair' },
        { id: 'pair-3', label: 'Table 3', max: 2, expandable: true, kind: 'pair' },
        { id: 'pair-4', label: 'Table 4', max: 2, expandable: true, kind: 'pair' },
        { id: 'pair-5', label: 'Table 5', max: 2, expandable: true, kind: 'pair' },
        { id: 'main-1', label: 'Hall Table A', max: 4, kind: 'rect' },
        { id: 'main-2', label: 'Hall Table B', max: 4, kind: 'rect' },
        { id: 'main-3', label: 'Hall Table C', max: 4, kind: 'rect' },
        { id: 'main-4', label: 'Hall Table D', max: 4, kind: 'rect' },
        { id: 'main-5', label: 'Hall Table E', max: 4, kind: 'rect' },
        { id: 'main-6', label: 'Hall Table F', max: 4, kind: 'rect' }
      ];
    }

    function libOccupantsByTable() {
      const map = {};
      roomMembersList().forEach(m => {
        if (m.state === 'offline') return;
        const s = m.seat || { zone: 'main', tableId: 'pair-3', seatIdx: 0 };
        if (!map[s.tableId]) map[s.tableId] = [];
        map[s.tableId].push(m);
      });
      return map;
    }

    function libSetZone(zone) {
      const next = zone === 'group' ? 'group' : 'main';
      if (roomUI.zone === next) return;
      roomUI.zone = next;
      roomUI.selectedMemberId = null;
      const me = roomMe();
      // If user isn't seated in the new zone, auto-seat them at an open spot there
      if (!me.seat || me.seat.zone !== next) {
        const occ = libOccupantsByTable();
        const targetTable = next === 'group' ? 'cabin-2' : 'pair-3';
        const taken = (occ[targetTable] || []).map(m => (m.seat ? m.seat.seatIdx : 0));
        let idx = 0;
        while (taken.includes(idx) && idx < 7) idx++;
        me.seat = { zone: next, tableId: targetTable, seatIdx: idx };
        roomSave();
        if (roomRt.status === 'connected') roomPublishAll();
      }
      if (typeof SaturnLibrary3D !== 'undefined') SaturnLibrary3D.setZone(next);
      roomSyncLibraryUI();
    }

    function libSitAt(zone, tableId, seatIdx) {
      const me = roomMe();
      const occ = libOccupantsByTable()[tableId] || [];
      const others = occ.filter(m => !m.isMe);
      const isPair = tableId.startsWith('pair-');
      const cap = tableId.startsWith('cabin-') ? 8 : isPair ? 3 : 4;
      let idx = typeof seatIdx === 'number' ? seatIdx : 0;
      const taken = others.map(m => (m.seat ? m.seat.seatIdx : 0));
      if (taken.includes(idx)) {
        idx = -1;
        for (let i = 0; i < cap; i++) { if (!taken.includes(i)) { idx = i; break; } }
        if (idx === -1) { showToast('That table is full — try another one!'); return; }
      }
      me.seat = { zone, tableId, seatIdx: idx };
      roomUI.zone = zone;
      roomUI.selectedMemberId = null;
      roomSave();
      if (roomRt.status === 'connected') roomPublishAll();
      if (typeof SaturnLibrary3D !== 'undefined') {
        if (SaturnLibrary3D.zone !== zone) SaturnLibrary3D.setZone(zone);
        SaturnLibrary3D.syncMembers();
        SaturnLibrary3D.focusMe();
      }
      roomSyncLibraryUI();
    }

    function libChangeSeatRandom() {
      const me = roomMe();
      const tables = libTableList(roomUI.zone);
      const occ = libOccupantsByTable();
      const candidates = [];
      tables.forEach(t => {
        const others = (occ[t.id] || []).filter(m => !m.isMe);
        const cap = t.expandable ? (others.length >= 2 ? 3 : 2) : t.max;
        const taken = others.map(m => (m.seat ? m.seat.seatIdx : 0));
        for (let i = 0; i < cap; i++) {
          if (!taken.includes(i) && !(me.seat && me.seat.tableId === t.id && me.seat.seatIdx === i)) {
            candidates.push({ zone: roomUI.zone, tableId: t.id, seatIdx: i });
          }
        }
      });
      if (!candidates.length) { showToast('No other open seats in this zone'); return; }
      const pick = candidates[Math.floor(Math.random() * candidates.length)];
      libSitAt(pick.zone, pick.tableId, pick.seatIdx);
      showToast('Moved to a new seat');
    }

    function libSetProp(prop) {
      if (!['book', 'tablet', 'laptop'].includes(prop)) return;
      roomMe().prop = prop;
      roomSave();
      if (roomRt.status === 'connected') roomPublishAll();
      if (typeof SaturnLibrary3D !== 'undefined') SaturnLibrary3D.syncMembers();
      roomSyncLibraryUI();
    }

    function libToggleTimer() {
      if (timerState.isRunning) pauseTimer();
      else startTimer();
      updateTimerDOM();
      roomSyncLibraryUI();
    }

    function libSetGoal(val) {
      timerState.taskNote = String(val || '').slice(0, 80);
      updateTimerDOM();
      roomOnTimerChange();
    }

    function libSetMinutes(val) {
      const mins = Math.max(1, Math.min(180, parseInt(val, 10) || 25));
      timerState.mode = 'custom';
      setCustomDurations(mins, timerState.customBreakMins || 5);
      if (!timerState.isRunning) {
        timerState.totalSeconds = mins * 60;
        timerState.remainingSeconds = mins * 60;
        timerState.elapsedSeconds = 0;
      }
      updateTimerDOM();
      roomOnTimerChange();
    }

    function libSetSubject(val) {
      timerState.linkedValue = val || 'none';
      updateTimerDOM();
      roomOnTimerChange();
    }

    function libToggleShareTimer() {
      const me = roomMe();
      me.shareTimer = !me.shareTimer;
      roomSave();
      if (roomRt.status === 'connected') roomPublishAll();
      showToast(me.shareTimer ? 'Sharing your timer & goal with your table' : 'Stopped sharing timer');
      roomSyncLibraryUI();
    }

    function libJoinSharedTimer(memberId) {
      const m = roomMembersList().find(x => x.id === memberId);
      if (!m || !m.sharedTimer) return;
      const st = m.sharedTimer;
      let remSecs = st.remSecs || (st.mins * 60);
      if (st.running && st.endAt > Date.now()) {
        remSecs = Math.max(60, Math.round((st.endAt - Date.now()) / 1000));
      }
      const mins = Math.max(1, Math.round(remSecs / 60));
      timerState.mode = 'custom';
      timerState.phase = 'focus';
      timerState.customFocusMins = mins;
      timerState.totalSeconds = mins * 60;
      timerState.remainingSeconds = remSecs;
      timerState.elapsedSeconds = 0;
      if (st.goal) timerState.taskNote = st.goal;
      if (st.running && !timerState.isRunning) startTimer();
      updateTimerDOM();
      roomOnTimerChange();
      showToast(`Joined ${m.name}'s focus session (${mins} min)`);
      roomSyncLibraryUI();
    }

    // ---- Avatar Look SVG Thumbnail & Customizer Modal ----
    function libAvatarThumbSvg(look, size) {
      const l = Object.assign(defaultAvatarLook(), look || {});
      const s = size || 40;
      const hatSvg = l.hat === 'beret'
        ? `<ellipse cx="24" cy="12" rx="13" ry="5.5" fill="${l.outfit}" stroke="#1e1b2e" stroke-width="1.2"/>`
        : l.hat === 'beanie'
        ? `<path d="M12 18 C12 8, 36 8, 36 18 Z" fill="${l.outfit}" /><circle cx="24" cy="8" r="2.8" fill="${l.outfit}" />`
        : l.hat === 'cap'
        ? `<path d="M12 17 C12 9, 36 9, 36 17 Z" fill="${l.outfit}" /><rect x="18" y="15" width="18" height="3" rx="1.5" fill="${l.outfit}" />`
        : l.hat === 'headband'
        ? `<path d="M12 18 C14 11, 34 11, 36 18" fill="none" stroke="${l.outfit}" stroke-width="3.5" stroke-linecap="round"/>`
        : '';
      return `<svg width="${s}" height="${s}" viewBox="0 0 48 48" class="shrink-0" style="border-radius:50%;background:var(--hero-bg);border:1.5px solid var(--border-strong);">
        <rect width="48" height="48" rx="24" fill="#1E352D"/>
        <path d="M10 48 C10 34, 38 34, 38 48 Z" fill="${l.outfit}"/>
        ${l.hair === 'long' || l.hair === 'bob' ? `<rect x="12" y="14" width="24" height="${l.hair === 'long' ? 22 : 15}" rx="8" fill="${l.hairColor}"/>` : ''}
        ${l.hair === 'bun' ? `<circle cx="24" cy="8" r="5" fill="${l.hairColor}"/>` : ''}
        <circle cx="24" cy="22" r="10.5" fill="${l.skin}"/>
        <path d="M13.5 20 C14 11, 34 11, 34.5 20 C31 16, 17 16, 13.5 20 Z" fill="${l.hairColor}"/>
        <circle cx="20.5" cy="23" r="1.4" fill="#1e1b2e"/>
        <circle cx="27.5" cy="23" r="1.4" fill="#1e1b2e"/>
        <path d="M21.5 27 Q24 29 26.5 27" fill="none" stroke="#1e1b2e" stroke-width="1.3" stroke-linecap="round"/>
        ${hatSvg}
      </svg>`;
    }

    let _draftLook = null;
    function openAvatarLookModal() {
      _draftLook = Object.assign(defaultAvatarLook(), roomMe().look || {});
      renderAvatarLookModal();
    }
    function _setDraftLook(key, val) {
      if (!_draftLook) _draftLook = Object.assign(defaultAvatarLook(), roomMe().look || {});
      _draftLook[key] = val;
      renderAvatarLookModal();
    }
    function renderAvatarLookModal() {
      const l = _draftLook || defaultAvatarLook();
      const swatch = (key, colors) => `<div class="row-wrap" style="gap:8px;">${colors.map(c =>
        `<button type="button" onclick="_setDraftLook('${key}','${c}')" style="width:28px;height:28px;border-radius:50%;background:${c};border:2px solid var(--border);${l[key] === c ? 'outline:2px solid var(--accent);outline-offset:2px;transform:scale(1.06);' : ''}"></button>`
      ).join('')}</div>`;
      const chips = (key, items) => `<div class="row-wrap" style="gap:6px;">${items.map(it =>
        `<button type="button" onclick="_setDraftLook('${key}','${it.id}')" class="btn btn-xs ${l[key] === it.id ? 'btn-primary' : 'btn-secondary'}">${it.label}</button>`
      ).join('')}</div>`;
      openModal(`
        <div class="modal-body">
          <div class="row" style="gap:14px;">
            ${libAvatarThumbSvg(l, 58)}
            <div>
              <h3 class="modal-title">Customize your look</h3>
              <p class="field-hint">Your 3D avatar updates live for everyone in the library.</p>
            </div>
          </div>
          <div class="stack-sm">
            <div><label class="field-label">Skin tone</label>${swatch('skin', LIB_SKIN_TONES)}</div>
            <div><label class="field-label">Hair style</label>${chips('hair', LIB_HAIR_STYLES)}</div>
            <div><label class="field-label">Hair color</label>${swatch('hairColor', LIB_HAIR_COLORS)}</div>
            <div><label class="field-label">Clothes</label>${swatch('outfit', LIB_OUTFIT_COLORS)}</div>
            <div><label class="field-label">Headwear</label>${chips('hat', LIB_HATS)}</div>
          </div>
          <div class="modal-actions">
            <button type="button" onclick="closeModal()" class="btn btn-ghost">Cancel</button>
            <button type="button" onclick="saveAvatarLook()" class="btn btn-primary">Save look</button>
          </div>
        </div>`);
    }
    function saveAvatarLook() {
      roomMe().look = Object.assign(defaultAvatarLook(), _draftLook || {});
      roomSave();
      closeModal();
      if (roomRt.status === 'connected') roomPublishAll();
      if (typeof SaturnLibrary3D !== 'undefined') SaturnLibrary3D.syncMembers();
      roomSyncLibraryUI();
      showToast('Avatar look updated');
    }

    function openRoomProfileModal() {
      const me = roomMe();
      openModal(`
        <div class="modal-body">
          <h3 class="modal-title">Room profile</h3>
          <form onsubmit="saveRoomProfile(event)" class="stack-md">
            <div>
              <label class="field-label" for="rp-name">Display name</label>
              <input id="rp-name" type="text" maxlength="24" value="${escapeHtml(me.name)}" class="field" />
            </div>
            <label class="checkbox-row">
              <input id="rp-hide" type="checkbox" ${me.hideSubject ? 'checked' : ''} />
              <span><strong>Hide what I&rsquo;m studying</strong><br><span class="field-hint">Friends see that you&rsquo;re studying and for how long, not the subject or topic.</span></span>
            </label>
            <details style="font-size:12px;color:var(--text-secondary);">
              <summary style="cursor:pointer;font-weight:600;">Advanced: custom server</summary>
              <input id="rp-broker" type="text" value="${escapeHtml(roomStore.broker || '')}" placeholder="wss://your-server:port/mqtt (leave empty for default)" class="field field-sm" style="margin-top:8px;" />
              <span class="field-hint" style="display:block;margin-top:4px;">Everyone in the room must use the same server.</span>
            </details>
            <div class="modal-actions">
              <button type="button" onclick="closeModal()" class="btn btn-ghost">Cancel</button>
              <button type="submit" class="btn btn-primary">Save</button>
            </div>
          </form>
        </div>`);
    }

    function saveRoomProfile(e) {
      e.preventDefault();
      roomApplyProfileFrom('rp-');
      roomMe().hideSubject = !!document.getElementById('rp-hide').checked;
      const broker = (document.getElementById('rp-broker').value || '').trim();
      const brokerChanged = broker !== (roomStore.broker || '');
      if (broker && !/^wss?:\/\//i.test(broker)) { showToast('The server address must start with wss:// or ws://'); return; }
      roomStore.broker = broker;
      roomSave();
      closeModal();
      if (roomStore.current) {
        if (brokerChanged) { roomCloseAllClients(true); roomConnect(); }
        else roomPublishAll();
      }
      showToast('Profile saved');
      roomRefreshUI();
    }

    function openRoomGoalModal() {
      openModal(`
        <div class="modal-body">
          <h3 class="modal-title">Group goal</h3>
          <p class="modal-sub">Everyone&rsquo;s study hours over the last 7 days add up toward it.</p>
          <form onsubmit="saveRoomGoal(event)" class="stack-md">
            <div>
              <label class="field-label" for="rg-hours">Hours together</label>
              <input id="rg-hours" type="number" min="1" max="999" value="${roomRt.goal && roomRt.goal.hours ? roomRt.goal.hours : 20}" required class="field tabular-nums" />
            </div>
            <div class="modal-actions">
              <button type="button" onclick="closeModal()" class="btn btn-ghost">Cancel</button>
              <button type="submit" class="btn btn-primary">Set goal</button>
            </div>
          </form>
        </div>`);
    }
    function saveRoomGoal(e) {
      e.preventDefault();
      const hours = Math.max(1, Math.min(999, parseInt(document.getElementById('rg-hours').value, 10) || 20));
      const me = roomMe();
      roomRt.goal = { hours, name: me.name, ts: Date.now() };
      roomPublish('goal', { v: 1, hours, name: me.name, ts: Date.now() }, true);
      closeModal();
      roomRefreshUI();
    }

    function confirmLeaveRoom() {
      openModal(`
        <div class="modal-body">
          <h3 class="modal-title">Leave this library?</h3>
          <p class="field-hint">You can rejoin anytime with the room code${roomIsPublicCurrent() ? ' or from Public Rooms' : ''}. Your stats stay on the leaderboard unless you erase them.</p>
          <div class="modal-actions" style="flex-wrap:wrap;">
            <button type="button" onclick="closeModal()" class="btn btn-ghost">Stay</button>
            <button type="button" onclick="roomLeave(true)" class="btn btn-danger">Leave &amp; erase stats</button>
            <button type="button" onclick="roomLeave(false)" class="btn btn-primary">Leave</button>
          </div>
        </div>`);
    }

    // ---- Member Data Helpers ----
    function roomMembersList() {
      const me = roomMe();
      const now = roomPresenceObj();
      const link = parseStudyLink();
      const list = [{
        id: me.id, name: me.name, emoji: me.emoji, isMe: true, state: now.state,
        subject: link && now.state === 'studying' ? link.subject.name : null,
        topic: link && link.topic && now.state === 'studying' ? link.topic.name : null,
        goal: now.goal, prop: now.prop, look: now.look, seat: now.seat, sharedTimer: now.sharedTimer,
        hidden: !!me.hideSubject, live: now.live, at: Date.now(), today: studySecondsToday('all'), week: studySecondsWeek()
      }];
      Object.values(roomRt.members).forEach(m => {
        if (m.id === me.id) return;
        const fresh = m.stats && Date.now() - m.stats.ts < 8 * 86400000;
        list.push({
          id: m.id, name: m.name || 'Friend', emoji: m.emoji || '🪐', isMe: false, state: roomMemberState(m),
          subject: m.pres ? m.pres.subject : null, topic: m.pres ? m.pres.topic : null,
          goal: m.pres ? m.pres.goal : null, prop: m.pres ? m.pres.prop : 'book',
          look: m.pres && m.pres.look ? m.pres.look : defaultAvatarLook(),
          seat: m.pres && m.pres.seat ? m.pres.seat : { zone: 'main', tableId: 'pair-2', seatIdx: 0 },
          sharedTimer: m.pres ? m.pres.sharedTimer : null,
          live: m.pres ? m.pres.live : 0, at: m.pres ? m.pres.at : 0,
          today: m.stats && m.stats.day === getTodayKey() ? m.stats.today : 0, week: fresh ? m.stats.week : 0
        });
      });
      const order = { studying: 0, focusing: 1, break: 2, idle: 3, offline: 4 };
      return list.sort((a, b) => (order[a.state] - order[b.state]) || (a.isMe ? -1 : b.isMe ? 1 : a.name.localeCompare(b.name)));
    }

    function roomLiveSecs(m) {
      return m.state === 'studying' || m.state === 'focusing' ? Math.floor(m.live + (m.isMe ? 0 : Math.max(0, (Date.now() - m.at) / 1000))) : 0;
    }

    function roomHereCount() {
      if (!roomStore.current) return 0;
      return roomMembersList().filter(m => m.state !== 'offline').length;
    }

    function roomOthersStudying() {
      if (!roomStore.current) return 0;
      return Object.values(roomRt.members).filter(m => m.id !== roomMe().id && (roomMemberState(m) === 'studying' || roomMemberState(m) === 'focusing')).length;
    }

    function roomStatusChip() {
      const map = {
        connected: ['var(--ok)', `Live (${Math.max(1, roomRt.connectedBrokers.length)}/${roomBrokerList().length})`, 'badge-ok'],
        connecting: ['var(--warm)', 'Connecting…', 'badge-warm'],
        reconnecting: ['var(--warm)', 'Reconnecting…', 'badge-warm'],
        offline: ['var(--text-muted)', 'Local', 'badge-muted'],
        unsupported: ['var(--danger)', 'Unavailable', 'badge-danger']
      };
      const [dot, label, cls] = map[roomRt.status] || map.offline;
      return `<span class="badge ${cls}"><span class="dot dot-sm" style="background:${dot};"></span>${label}</span>`;
    }

    function roomStateText(m) {
      const hid = m.isMe && m.hidden ? ' <span class="text-muted">(hidden)</span>' : '';
      if (m.state === 'studying') return `Studying ${m.subject ? escapeHtml(m.subject + (m.topic ? ' › ' + m.topic : '')) : ''}${hid}`.trim();
      if (m.state === 'focusing') return m.goal ? `Focusing · ${escapeHtml(m.goal)}` : 'In a focus session';
      if (m.state === 'break') return 'On a break';
      if (m.state === 'idle') return 'At a desk · ready';
      return 'Offline';
    }

    function roomAgo(ts) {
      const s = Math.max(0, Math.floor((Date.now() - ts) / 1000));
      return s < 60 ? 'just now' : s < 3600 ? `${Math.floor(s / 60)}m ago` : `${Math.floor(s / 3600)}h ago`;
    }

    // =========================================================================
    // 3G-2. SATURN 3D LIBRARY ENGINE (Three.js r128)
    // =========================================================================
    const SaturnLibrary3D = {
      renderer: null, scene: null, camera: null, raf: null, container: null, overlay: null,
      zone: 'main', roomTitle: 'SATURN LIBRARY',
      worldGroup: null, dynamicGroup: null,
      chairMeshes: [], avatarHitMeshes: [], doorHitMeshes: [],
      seatPositions: {}, avatarRecords: [],
      camTarget: null, camPos: null, desiredPos: null, desiredTarget: null,
      orbitYaw: 0, orbitPitch: 0.72, orbitDist: 24,
      isDragging: false, dragMoved: false, lastPtr: { x: 0, y: 0 },
      raycaster: null, mouse: null, hoveredChair: null, resizeObs: null, clock: null,

      _makeTextTex(title, sub, w, h, bg, fg) {
        const c = document.createElement('canvas'); c.width = w; c.height = h;
        const ctx = c.getContext('2d');
        ctx.fillStyle = bg || '#13162b'; ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = '#d4a24c'; ctx.lineWidth = 4; ctx.strokeRect(6, 6, w - 12, h - 12);
        ctx.fillStyle = fg || '#f1d493';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.font = `600 ${Math.floor(h * (sub ? 0.34 : 0.42))}px Georgia, serif`;
        ctx.fillText(title, w / 2, sub ? h * 0.4 : h * 0.52);
        if (sub) {
          ctx.fillStyle = '#a89f91';
          ctx.font = `500 ${Math.floor(h * 0.19)}px Inter, sans-serif`;
          ctx.fillText(sub, w / 2, h * 0.73);
        }
        const tex = new THREE.CanvasTexture(c);
        tex.anisotropy = 4;
        return tex;
      },

      _makeStarTex() {
        const c = document.createElement('canvas'); c.width = 256; c.height = 512;
        const ctx = c.getContext('2d');
        const g = ctx.createLinearGradient(0, 0, 0, 512);
        g.addColorStop(0, '#070b1e'); g.addColorStop(1, '#151c42');
        ctx.fillStyle = g; ctx.fillRect(0, 0, 256, 512);
        for (let i = 0; i < 65; i++) {
          const x = Math.random() * 256, y = Math.random() * 512, r = 0.6 + Math.random() * 1.6;
          ctx.fillStyle = i % 5 === 0 ? '#fce3a8' : '#dbeafe';
          ctx.globalAlpha = 0.35 + Math.random() * 0.65;
          ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
        }
        ctx.globalAlpha = 1;
        return new THREE.CanvasTexture(c);
      },

      mount(container, overlay, zone, roomTitle) {
        if (typeof THREE === 'undefined') {
          container.innerHTML = '<div class="empty-state" style="height:100%;justify-content:center;color:#B4ACA0;">3D library needs Three.js (loading from CDN)…</div>';
          return;
        }
        this.dispose();
        this.container = container;
        this.overlay = overlay;
        this.zone = zone || 'main';
        this.roomTitle = (roomTitle || 'SATURN LIBRARY').toUpperCase().slice(0, 26);

        const w = Math.max(300, container.clientWidth || 720);
        const h = Math.max(300, container.clientHeight || 520);

        this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
        this.renderer.setSize(w, h);
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        this.renderer.shadowMap.enabled = true;
        this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
        this.renderer.toneMappingExposure = 1.15;
        this.renderer.domElement.style.display = 'block';
        this.renderer.domElement.style.width = '100%';
        this.renderer.domElement.style.height = '100%';
        container.innerHTML = '';
        container.appendChild(this.renderer.domElement);

        this.scene = new THREE.Scene();
        this.scene.background = new THREE.Color(0x121916);

        this.camera = new THREE.PerspectiveCamera(36, w / h, 0.5, 140);
        this.raycaster = new THREE.Raycaster();
        this.mouse = new THREE.Vector2();
        this.clock = new THREE.Clock();

        // Warm library lighting
        const hemi = new THREE.HemisphereLight(0x9ab3f5, 0x261a14, 0.78);
        this.scene.add(hemi);

        const dir = new THREE.DirectionalLight(0xffe9c7, 0.85);
        dir.position.set(10, 22, 14);
        dir.castShadow = true;
        dir.shadow.mapSize.width = 1024;
        dir.shadow.mapSize.height = 1024;
        dir.shadow.camera.near = 2;
        dir.shadow.camera.far = 55;
        dir.shadow.camera.left = -18; dir.shadow.camera.right = 18;
        dir.shadow.camera.top = 15; dir.shadow.camera.bottom = -15;
        this.scene.add(dir);

        const warmCenter = new THREE.PointLight(0xffcb78, 0.9, 32);
        warmCenter.position.set(0, 7.5, 1);
        this.scene.add(warmCenter);

        const warmFront = new THREE.PointLight(0xffd699, 0.55, 24);
        warmFront.position.set(0, 5.5, 8);
        this.scene.add(warmFront);

        this.worldGroup = new THREE.Group();
        this.dynamicGroup = new THREE.Group();
        this.scene.add(this.worldGroup);
        this.scene.add(this.dynamicGroup);

        this.camPos = new THREE.Vector3(0, 18, 21);
        this.camTarget = new THREE.Vector3(0, 0.6, 0.8);
        this.desiredPos = this.camPos.clone();
        this.desiredTarget = this.camTarget.clone();

        this._buildZone();
        this.syncMembers();
        this.wholeHall(true);
        this._bindEvents();

        this.resizeObs = new ResizeObserver(() => this._onResize());
        this.resizeObs.observe(container);

        const loop = () => {
          this.raf = requestAnimationFrame(loop);
          this._animate();
        };
        loop();
      },

      setZone(zone) {
        this.zone = zone === 'group' ? 'group' : 'main';
        if (!this.scene) return;
        this._buildZone();
        this.syncMembers();
        this.wholeHall(false);
      },

      _clearGroup(g) {
        while (g && g.children.length) {
          const ch = g.children[0];
          g.remove(ch);
        }
      },

      _buildZone() {
        this._clearGroup(this.worldGroup);
        this.chairMeshes = [];
        this.doorHitMeshes = [];
        this.seatPositions = {};
        if (this.zone === 'group') this._buildGroupStudy();
        else this._buildMainHall();
      },

      _addSaturnLamp(parent, x, y, z, scale) {
        const s = scale || 1;
        const g = new THREE.Group();
        g.position.set(x, y, z);
        const brass = new THREE.MeshStandardMaterial({ color: 0xd9a84e, metalness: 0.65, roughness: 0.3 });
        const glow = new THREE.MeshStandardMaterial({ color: 0xfff1c9, emissive: 0xffc864, emissiveIntensity: 1.15, roughness: 0.2 });

        const base = new THREE.Mesh(new THREE.CylinderGeometry(0.14 * s, 0.2 * s, 0.08 * s, 16), brass);
        base.position.y = 0.04 * s;
        const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.035 * s, 0.045 * s, 0.34 * s, 10), brass);
        stem.position.y = 0.22 * s;
        const orb = new THREE.Mesh(new THREE.SphereGeometry(0.18 * s, 16, 14), glow);
        orb.position.y = 0.45 * s;
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.28 * s, 0.025 * s, 8, 28), brass);
        ring.position.y = 0.45 * s;
        ring.rotation.x = Math.PI * 0.42;
        ring.rotation.y = 0.3;
        g.add(base, stem, orb, ring);
        parent.add(g);
      },

      _addTubChair(parent, x, z, faceAngle, meta) {
        const g = new THREE.Group();
        g.position.set(x, 0, z);
        g.rotation.y = faceAngle;

        const cream = new THREE.MeshStandardMaterial({ color: 0xf0eadf, roughness: 0.72, metalness: 0.05 });
        const gold = new THREE.MeshStandardMaterial({ color: 0xcfa049, metalness: 0.65, roughness: 0.32 });

        const base = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.14, 18), gold);
        base.position.y = 0.07; base.castShadow = true; base.receiveShadow = true;
        const cushion = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.38, 0.34, 18), cream);
        cushion.position.y = 0.31; cushion.castShadow = true; cushion.receiveShadow = true;

        // Curved tub backrest
        const back = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.42, 0.46, 18, 1, true, Math.PI * 0.65, Math.PI * 1.7), cream);
        back.material.side = THREE.DoubleSide;
        back.position.y = 0.56; back.castShadow = true;

        // Invisible hit cylinder for easy clicking
        const hit = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.54, 1.0, 12), new THREE.MeshBasicMaterial({ visible: false }));
        hit.position.y = 0.5;
        hit.userData = { type: 'chair', zone: meta.zone, tableId: meta.tableId, seatIdx: meta.seatIdx, chairGroup: g, baseMat: gold };

        g.add(base, cushion, back, hit);
        parent.add(g);
        this.chairMeshes.push(hit);
        this.seatPositions[`${meta.tableId}:${meta.seatIdx}`] = { x, z, angle: faceAngle, tableX: meta.tableX, tableZ: meta.tableZ };
        return g;
      },

      _addBookshelfWall(parent, x, y, z, width, height, rotY) {
        const g = new THREE.Group();
        g.position.set(x, y, z);
        g.rotation.y = rotY || 0;
        const wood = new THREE.MeshStandardMaterial({ color: 0x3b2316, roughness: 0.8 });
        const back = new THREE.Mesh(new THREE.BoxGeometry(width, height, 0.35), wood);
        back.receiveShadow = true;
        g.add(back);

        const shelfCount = Math.max(3, Math.floor(height / 1.05));
        const bookPalette = [0xd4a24c, 0x2a3b68, 0xe8dfc8, 0x8f4f28, 0x45587c, 0x6e2e38, 0xb88635, 0x1e2948];
        for (let r = 0; r <= shelfCount; r++) {
          const sy = -height / 2 + (r / shelfCount) * height;
          const plank = new THREE.Mesh(new THREE.BoxGeometry(width + 0.08, 0.1, 0.62), wood);
          plank.position.set(0, sy, 0.14);
          g.add(plank);
          if (r < shelfCount) {
            let bx = -width / 2 + 0.22;
            let idx = (r * 13 + Math.abs(Math.floor(x * 7))) % bookPalette.length;
            while (bx < width / 2 - 0.28) {
              const bw = 0.16 + ((idx * 17) % 10) * 0.014;
              const bh = 0.55 + ((idx * 23) % 10) * 0.025;
              const bmat = new THREE.MeshStandardMaterial({ color: bookPalette[idx % bookPalette.length], roughness: 0.72 });
              const bk = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, 0.38), bmat);
              bk.position.set(bx + bw / 2, sy + 0.05 + bh / 2, 0.18);
              g.add(bk);
              bx += bw + 0.03;
              idx++;
            }
          }
        }
        parent.add(g);
      },

      _addArchedWindow(parent, x, y, z, rotY, starTex) {
        const g = new THREE.Group();
        g.position.set(x, y, z);
        g.rotation.y = rotY || 0;
        const gold = new THREE.MeshStandardMaterial({ color: 0xcfa049, metalness: 0.6, roughness: 0.35 });
        const sky = new THREE.MeshBasicMaterial({ map: starTex });

        const pane = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 3.3), sky);
        const arch = new THREE.Mesh(new THREE.CircleGeometry(0.75, 20, 0, Math.PI), sky);
        arch.position.y = 1.65;

        const leftF = new THREE.Mesh(new THREE.BoxGeometry(0.11, 3.35, 0.14), gold); leftF.position.set(-0.78, 0, 0.04);
        const rightF = new THREE.Mesh(new THREE.BoxGeometry(0.11, 3.35, 0.14), gold); rightF.position.set(0.78, 0, 0.04);
        const botF = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.14, 0.18), gold); botF.position.set(0, -1.68, 0.05);
        const topArch = new THREE.Mesh(new THREE.TorusGeometry(0.78, 0.06, 8, 24, Math.PI), gold); topArch.position.set(0, 1.65, 0.04);

        g.add(pane, arch, leftF, rightF, botF, topArch);
        parent.add(g);
      },

      _buildMainHall() {
        const wg = this.worldGroup;
        const floorMat = new THREE.MeshStandardMaterial({ color: 0x131932, roughness: 0.85, metalness: 0.08 });
        const wallMat = new THREE.MeshStandardMaterial({ color: 0x0e1328, roughness: 0.9 });
        const woodDark = new THREE.MeshStandardMaterial({ color: 0x3b2316, roughness: 0.72 });
        const walnut = new THREE.MeshStandardMaterial({ color: 0x6b4227, roughness: 0.55, metalness: 0.06 });
        const gold = new THREE.MeshStandardMaterial({ color: 0xd4a24c, metalness: 0.65, roughness: 0.3 });
        const starTex = this._makeStarTex();

        // Floor & mahogany outer diorama frame
        const floor = new THREE.Mesh(new THREE.BoxGeometry(24.4, 0.4, 18.6), floorMat);
        floor.position.set(0, -0.2, 0.4); floor.receiveShadow = true;
        wg.add(floor);

        const frontFrame = new THREE.Mesh(new THREE.BoxGeometry(25.0, 0.75, 0.65), woodDark);
        frontFrame.position.set(0, -0.15, 9.8);
        wg.add(frontFrame);

        const frontTrim = new THREE.Mesh(new THREE.BoxGeometry(25.0, 0.07, 0.7), gold);
        frontTrim.position.set(0, 0.24, 9.8);
        wg.add(frontTrim);

        // Front "SATURN LIBRARY" plaque
        const plaqueTex = this._makeTextTex(this.roomTitle, '', 512, 80, '#101428', '#f0d38c');
        const plaque = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 0.62), new THREE.MeshBasicMaterial({ map: plaqueTex }));
        plaque.position.set(0, -0.14, 10.14);
        wg.add(plaque);

        // Walls (back, left, right)
        const backWall = new THREE.Mesh(new THREE.BoxGeometry(25.0, 7.6, 0.45), wallMat);
        backWall.position.set(0, 3.6, -9.0);
        wg.add(backWall);

        const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.45, 7.6, 19.2), wallMat);
        leftWall.position.set(-12.3, 3.6, 0.4);
        wg.add(leftWall);

        const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.45, 7.6, 19.2), wallMat);
        rightWall.position.set(12.3, 3.6, 0.4);
        wg.add(rightWall);

        // Top wood cornice trim
        const topBack = new THREE.Mesh(new THREE.BoxGeometry(25.2, 0.28, 0.6), woodDark);
        topBack.position.set(0, 7.4, -9.0);
        const topLeft = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.28, 19.2), woodDark);
        topLeft.position.set(-12.3, 7.4, 0.4);
        const topRight = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.28, 19.2), woodDark);
        topRight.position.set(12.3, 7.4, 0.4);
        wg.add(topBack, topLeft, topRight);

        // Back wall 2-story mezzanine bookshelves (left & right of center stairs)
        this._addBookshelfWall(wg, -7.2, 3.4, -8.55, 8.8, 6.6, 0);
        this._addBookshelfWall(wg, 7.2, 3.4, -8.55, 8.8, 6.6, 0);

        // Mezzanine walkway ledge & brass railing
        [-7.2, 7.2].forEach(bx => {
          const ledge = new THREE.Mesh(new THREE.BoxGeometry(9.0, 0.18, 0.9), woodDark);
          ledge.position.set(bx, 3.55, -8.1);
          const rail = new THREE.Mesh(new THREE.BoxGeometry(9.0, 0.06, 0.06), gold);
          rail.position.set(bx, 4.3, -7.7);
          wg.add(ledge, rail);
          for (let px = -4.2; px <= 4.2; px += 1.4) {
            const post = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.72, 6), gold);
            post.position.set(bx + px, 3.94, -7.7);
            wg.add(post);
          }
        });

        // Left wall bookcase + windows; Right wall 5 arched starry windows
        this._addBookshelfWall(wg, -11.85, 2.7, -3.0, 5.4, 5.2, Math.PI / 2);
        [-5.6, -2.5, 0.6, 3.7, 6.8].forEach(wz => {
          this._addArchedWindow(wg, 12.02, 3.3, wz, -Math.PI / 2, starTex);
        });
        [2.8, 6.2].forEach(wz => {
          this._addArchedWindow(wg, -12.02, 3.3, wz, Math.PI / 2, starTex);
        });

        // Center Back: Elevated Stairs + Group Study Door + Glowing Saturn Emblem
        const doorGroup = new THREE.Group();
        for (let st = 0; st < 5; st++) {
          const step = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.22, 0.42), walnut);
          step.position.set(0, 0.11 + st * 0.22, -6.2 - st * 0.38);
          step.receiveShadow = true; step.castShadow = true;
          doorGroup.add(step);
        }
        const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(3.6, 6.9, 0.5), new THREE.MeshStandardMaterial({ color: 0x1e2b26, roughness: 0.75 }));
        doorFrame.position.set(0, 3.5, -8.55);
        const doorPanel = new THREE.Mesh(new THREE.BoxGeometry(2.3, 3.1, 0.16), woodDark);
        doorPanel.position.set(0, 2.65, -8.28);
        const doorRim = new THREE.Mesh(new THREE.BoxGeometry(2.48, 3.24, 0.1), gold);
        doorRim.position.set(0, 2.65, -8.32);

        // "Group Study" sign above door
        const signTex = this._makeTextTex('Group Study', 'CABINS FOR 4–8', 320, 100, '#12162b', '#f2d38a');
        const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 0.85), new THREE.MeshBasicMaterial({ map: signTex }));
        sign.position.set(0, 4.75, -8.25);

        // Sculpted Glowing Saturn emblem above the sign
        const satOrb = new THREE.Mesh(new THREE.SphereGeometry(0.62, 22, 18), new THREE.MeshStandardMaterial({ color: 0xf4dc9c, emissive: 0xd99b38, emissiveIntensity: 0.55, roughness: 0.35 }));
        satOrb.position.set(0, 6.05, -8.05);
        const satRing = new THREE.Mesh(new THREE.TorusGeometry(1.1, 0.09, 10, 36), gold);
        satRing.position.set(0, 6.05, -8.05);
        satRing.rotation.x = Math.PI * 0.38; satRing.rotation.y = -0.25;
        doorGroup.add(doorFrame, doorRim, doorPanel, sign, satOrb, satRing);

        // Clickable invisible hit box for Group Study door & stairs
        const doorHit = new THREE.Mesh(new THREE.BoxGeometry(3.8, 6.5, 2.8), new THREE.MeshBasicMaterial({ visible: false }));
        doorHit.position.set(0, 3.2, -7.5);
        doorHit.userData = { type: 'door' };
        doorGroup.add(doorHit);
        this.doorHitMeshes.push(doorHit);
        wg.add(doorGroup);

        // Two potted plants flanking the stairs
        [-2.4, 2.4].forEach(px => {
          const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.25, 0.55, 14), new THREE.MeshStandardMaterial({ color: 0xeae4d8, roughness: 0.6 }));
          pot.position.set(px, 0.28, -7.2);
          const bush = new THREE.Mesh(new THREE.DodecahedronGeometry(0.55, 1), new THREE.MeshStandardMaterial({ color: 0x3b6e4c, roughness: 0.85 }));
          bush.position.set(px, 0.85, -7.2);
          wg.add(pot, bush);
        });

        // Golden orbital rings on the floor
        const ringMat = new THREE.MeshBasicMaterial({ color: 0xc99a45, transparent: true, opacity: 0.38, side: THREE.DoubleSide });
        [4.2, 7.6, 10.6].forEach(rad => {
          const r = new THREE.Mesh(new THREE.RingGeometry(rad - 0.045, rad + 0.045, 72), ringMat);
          r.rotation.x = -Math.PI / 2;
          r.scale.set(1.08, 0.62, 1);
          r.position.set(0, 0.015, -0.5);
          wg.add(r);
        });

        // 6 Rectangular Main Hall Tables (2 rows x 3 cols)
        const rectRows = [-3.0, 1.3];
        const rectCols = [-6.4, 0, 6.4];
        let rIdx = 1;
        rectRows.forEach(rz => {
          rectCols.forEach(rx => {
            const tid = `main-${rIdx++}`;
            const top = new THREE.Mesh(new THREE.BoxGeometry(3.1, 0.14, 1.85), walnut);
            top.position.set(rx, 0.88, rz); top.castShadow = true; top.receiveShadow = true;
            const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.42, 0.84, 14), gold);
            leg.position.set(rx, 0.42, rz); leg.castShadow = true;
            wg.add(top, leg);
            this._addSaturnLamp(wg, rx, 0.95, rz, 0.95);

            // 4 tub chairs (2 left, 2 right)
            const chairOffsets = [
              [-2.05, -0.45, Math.PI / 2],
              [-2.05, 0.45, Math.PI / 2],
              [2.05, -0.45, -Math.PI / 2],
              [2.05, 0.45, -Math.PI / 2]
            ];
            chairOffsets.forEach(([ox, oz, ang], si) => {
              this._addTubChair(wg, rx + ox, rz + oz, ang, { zone: 'main', tableId: tid, seatIdx: si, tableX: rx, tableZ: rz });
            });
          });
        });

        // 5 Front Round "Tables for two" (with dynamic 3rd chair when both seats are taken!)
        const pairXs = [-8.4, -4.2, 0, 4.2, 8.4];
        const occ = libOccupantsByTable();
        pairXs.forEach((px, i) => {
          const tid = `pair-${i + 1}`;
          const pz = 6.2;
          const top = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.05, 0.14, 28), walnut);
          top.position.set(px, 0.88, pz); top.castShadow = true; top.receiveShadow = true;
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.4, 0.84, 16), gold);
          leg.position.set(px, 0.42, pz); leg.castShadow = true;
          wg.add(top, leg);
          this._addSaturnLamp(wg, px, 0.95, pz, 0.88);

          // Floor gold ring around each Table for two
          const pr = new THREE.Mesh(new THREE.RingGeometry(1.88, 1.94, 48), ringMat);
          pr.rotation.x = -Math.PI / 2; pr.position.set(px, 0.016, pz);
          wg.add(pr);

          // 2 base chairs + 3rd chair appears when 2+ people are at this table
          const seats = [
            [-1.55, 0.15, Math.PI / 2],
            [1.55, 0.15, -Math.PI / 2]
          ];
          const count = (occ[tid] || []).length;
          if (count >= 2) seats.push([0, -1.55, 0]);
          seats.forEach(([ox, oz, ang], si) => {
            this._addTubChair(wg, px + ox, pz + oz, ang, { zone: 'main', tableId: tid, seatIdx: si, tableX: px, tableZ: pz });
          });
        });
      },

      _buildGroupStudy() {
        const wg = this.worldGroup;
        const floorMat = new THREE.MeshStandardMaterial({ color: 0x131932, roughness: 0.85 });
        const wallMat = new THREE.MeshStandardMaterial({ color: 0x0e1328, roughness: 0.9 });
        const woodDark = new THREE.MeshStandardMaterial({ color: 0x3b2316, roughness: 0.72 });
        const walnut = new THREE.MeshStandardMaterial({ color: 0x6b4227, roughness: 0.55 });
        const gold = new THREE.MeshStandardMaterial({ color: 0xd4a24c, metalness: 0.65, roughness: 0.3 });
        const glass = new THREE.MeshPhysicalMaterial({ color: 0x9bb7f0, transparent: true, opacity: 0.14, roughness: 0.1, metalness: 0.1 });
        const starTex = this._makeStarTex();

        const floor = new THREE.Mesh(new THREE.BoxGeometry(32.0, 0.4, 11.4), floorMat);
        floor.position.set(0, -0.2, 0.5); floor.receiveShadow = true;
        wg.add(floor);

        const backWall = new THREE.Mesh(new THREE.BoxGeometry(32.4, 6.8, 0.45), wallMat);
        backWall.position.set(0, 3.2, -5.2);
        wg.add(backWall);

        // Tall arched starry windows along the back wall
        for (let wx = -13.2; wx <= 13.2; wx += 3.3) {
          this._addArchedWindow(wg, wx, 3.0, -4.94, 0, starTex);
        }

        // Front brass & glass railing
        const frontRail = new THREE.Mesh(new THREE.BoxGeometry(32.0, 0.08, 0.08), gold);
        frontRail.position.set(0, 1.5, 6.0);
        const frontGlass = new THREE.Mesh(new THREE.BoxGeometry(32.0, 1.4, 0.05), glass);
        frontGlass.position.set(0, 0.75, 6.0);
        wg.add(frontRail, frontGlass);

        const ringMat = new THREE.MeshBasicMaterial({ color: 0xc99a45, transparent: true, opacity: 0.4, side: THREE.DoubleSide });
        const cabinXs = [-12.4, -6.2, 0, 6.2, 12.4];

        cabinXs.forEach((cx, i) => {
          const tid = `cabin-${i + 1}`;
          const cz = 0.8;

          // Glass divider walls between cabins
          if (i < cabinXs.length - 1) {
            const dx = cx + 3.1;
            const divGlass = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2.8, 10.6), glass);
            divGlass.position.set(dx, 1.4, 0.6);
            const divTop = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, 10.7), gold);
            divTop.position.set(dx, 2.82, 0.6);
            const divPost = new THREE.Mesh(new THREE.BoxGeometry(0.11, 2.85, 0.11), gold);
            divPost.position.set(dx, 1.42, 5.95);
            wg.add(divGlass, divTop, divPost);
          }

          // Large round walnut group table
          const top = new THREE.Mesh(new THREE.CylinderGeometry(1.65, 1.65, 0.15, 32), walnut);
          top.position.set(cx, 0.88, cz); top.castShadow = true; top.receiveShadow = true;
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.55, 0.84, 18), gold);
          leg.position.set(cx, 0.42, cz); leg.castShadow = true;
          wg.add(top, leg);
          this._addSaturnLamp(wg, cx, 0.96, cz, 1.15);

          const cr = new THREE.Mesh(new THREE.RingGeometry(2.58, 2.65, 56), ringMat);
          cr.rotation.x = -Math.PI / 2; cr.position.set(cx, 0.016, cz);
          wg.add(cr);

          // 8 tub chairs around each cabin table
          for (let s = 0; s < 8; s++) {
            const a = (s / 8) * Math.PI * 2 + Math.PI / 8;
            const chX = cx + Math.cos(a) * 2.28;
            const chZ = cz + Math.sin(a) * 2.28;
            const face = Math.atan2(cx - chX, cz - chZ);
            this._addTubChair(wg, chX, chZ, face, { zone: 'group', tableId: tid, seatIdx: s, tableX: cx, tableZ: cz });
          }
        });
      },

      _createAvatarMesh(member) {
        const l = Object.assign(defaultAvatarLook(), member.look || {});
        const g = new THREE.Group();
        const skinM = new THREE.MeshStandardMaterial({ color: l.skin, roughness: 0.65 });
        const hairM = new THREE.MeshStandardMaterial({ color: l.hairColor, roughness: 0.8 });
        const outM = new THREE.MeshStandardMaterial({ color: l.outfit, roughness: 0.72 });
        const pantsM = new THREE.MeshStandardMaterial({ color: 0x262b40, roughness: 0.85 });

        // Seated legs
        const legL = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.36, 0.24), pantsM); legL.position.set(-0.11, 0.32, 0.16);
        const legR = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.36, 0.24), pantsM); legR.position.set(0.11, 0.32, 0.16);
        // Torso
        const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.25, 0.56, 14), outM);
        torso.position.set(0, 0.72, 0); torso.castShadow = true;
        // Arms angled toward desk
        const armL = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.42, 8), outM);
        armL.position.set(-0.24, 0.78, 0.16); armL.rotation.x = Math.PI * 0.36; armL.rotation.z = 0.15;
        const armR = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.42, 8), outM);
        armR.position.set(0.24, 0.78, 0.16); armR.rotation.x = Math.PI * 0.36; armR.rotation.z = -0.15;
        // Head
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 18, 16), skinM);
        head.position.set(0, 1.22, 0.02); head.castShadow = true;
        // Hair cap
        const hairCap = new THREE.Mesh(new THREE.SphereGeometry(0.255, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.58), hairM);
        hairCap.position.set(0, 1.25, 0.0);
        g.add(legL, legR, torso, armL, armR, head, hairCap);

        if (l.hair === 'long' || l.hair === 'bob') {
          const backHair = new THREE.Mesh(new THREE.BoxGeometry(0.42, l.hair === 'long' ? 0.44 : 0.26, 0.16), hairM);
          backHair.position.set(0, l.hair === 'long' ? 1.02 : 1.12, -0.15);
          g.add(backHair);
        } else if (l.hair === 'bun') {
          const bun = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 10), hairM);
          bun.position.set(0, 1.48, -0.1);
          g.add(bun);
        } else if (l.hair === 'curly') {
          const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(0.28, 1), hairM);
          puff.position.set(0, 1.32, -0.02);
          g.add(puff);
        }

        if (l.hat === 'beret') {
          const beret = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.22, 0.09, 16), outM);
          beret.position.set(0.03, 1.46, 0); beret.rotation.z = -0.14;
          g.add(beret);
        } else if (l.hat === 'beanie') {
          const bean = new THREE.Mesh(new THREE.SphereGeometry(0.26, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), outM);
          bean.position.set(0, 1.28, 0);
          g.add(bean);
        } else if (l.hat === 'cap') {
          const cap = new THREE.Mesh(new THREE.SphereGeometry(0.26, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.48), outM);
          cap.position.set(0, 1.28, 0);
          const brim = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.035, 0.2), outM);
          brim.position.set(0, 1.32, 0.22);
          g.add(cap, brim);
        }

        // Desk Study Prop (Book / Tablet / Laptop)
        const propG = new THREE.Group();
        propG.position.set(0, 0.96, 0.62);
        const prop = member.prop || 'book';
        if (prop === 'laptop') {
          const base = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.03, 0.32), new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.5, roughness: 0.4 }));
          const lid = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.30, 0.03), new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.5 }));
          lid.position.set(0, 0.15, 0.15); lid.rotation.x = 0.25;
          const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.38, 0.24), new THREE.MeshBasicMaterial({ color: 0xbae6fd }));
          scr.position.set(0, 0.15, 0.13); scr.rotation.x = 0.25; scr.rotation.y = Math.PI;
          propG.add(base, lid, scr);
        } else if (prop === 'tablet') {
          const tab = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.03, 0.26), new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4 }));
          tab.rotation.x = -0.18;
          const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.30, 0.20), new THREE.MeshBasicMaterial({ color: 0x93c5fd }));
          scr.rotation.x = -Math.PI / 2 - 0.18; scr.position.y = 0.02;
          propG.add(tab, scr);
        } else {
          // Open Book
          const cover = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.025, 0.32), new THREE.MeshStandardMaterial({ color: 0x5c341f, roughness: 0.8 }));
          const pageL = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.03, 0.28), new THREE.MeshStandardMaterial({ color: 0xfaf3e0, roughness: 0.9 }));
          pageL.position.set(-0.11, 0.02, 0); pageL.rotation.z = -0.08;
          const pageR = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.03, 0.28), new THREE.MeshStandardMaterial({ color: 0xfaf3e0, roughness: 0.9 }));
          pageR.position.set(0.11, 0.02, 0); pageR.rotation.z = 0.08;
          propG.add(cover, pageL, pageR);
        }
        g.add(propG);

        // Hit collider for clicking a person
        const hit = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 1.5, 10), new THREE.MeshBasicMaterial({ visible: false }));
        hit.position.y = 0.8;
        hit.userData = { type: 'avatar', memberId: member.id };
        g.add(hit);
        this.avatarHitMeshes.push(hit);

        return g;
      },

      syncMembers() {
        if (!this.scene || !this.dynamicGroup) return;
        // Rebuild main hall chairs if a Table-for-two crossed the 2-person threshold
        if (this.zone === 'main') {
          const occ = libOccupantsByTable();
          for (let i = 1; i <= 5; i++) {
            const tid = `pair-${i}`;
            const has3rd = !!this.seatPositions[`${tid}:2`];
            const needs3rd = (occ[tid] || []).length >= 2;
            if (has3rd !== needs3rd) { this._buildZone(); break; }
          }
        }
        this._clearGroup(this.dynamicGroup);
        this.avatarHitMeshes = [];
        this.avatarRecords = [];
        if (this.overlay) this.overlay.innerHTML = '';

        const list = roomMembersList().filter(m => m.state !== 'offline');
        list.forEach(m => {
          const s = m.seat || { zone: 'main', tableId: 'pair-3', seatIdx: 0 };
          if (s.zone !== this.zone) return;
          const pos = this.seatPositions[`${s.tableId}:${s.seatIdx}`] || this.seatPositions[`${s.tableId}:0`];
          if (!pos) return;
          const mesh = this._createAvatarMesh(m);
          mesh.position.set(pos.x, 0, pos.z);
          mesh.rotation.y = pos.angle;
          this.dynamicGroup.add(mesh);

          // Create floating HTML nameplate pill
          let pill = null;
          if (this.overlay) {
            pill = document.createElement('button');
            pill.type = 'button';
            pill.className = 'lib-nameplate ' + (m.isMe ? 'lib-nameplate-me' : 'lib-nameplate-other');
            const dotColor = m.state === 'studying' || m.state === 'focusing' ? '#34d399' : m.state === 'break' ? '#60a5fa' : '#94a3b8';
            pill.innerHTML = `<span class="lib-dot" style="background:${dotColor}"></span><span>${escapeHtml(m.name)}</span>`;
            pill.onclick = (ev) => { ev.stopPropagation(); libInspectMember(m.id); };
            this.overlay.appendChild(pill);
          }
          this.avatarRecords.push({ member: m, mesh, pill, anchor: new THREE.Vector3(pos.x, 1.88, pos.z), studying: m.state === 'studying' || m.state === 'focusing' });
        });
      },

      wholeHall(instant) {
        if (!this.camera) return;
        this.orbitYaw = 0;
        if (this.zone === 'group') {
          this.orbitPitch = 0.68; this.orbitDist = 17.5;
          this.desiredTarget.set(0, 0.7, 0.8);
        } else {
          this.orbitPitch = 0.72; this.orbitDist = 25.5;
          this.desiredTarget.set(0, 0.4, 0.8);
        }
        this._updateDesiredFromOrbit();
        if (instant) { this.camPos.copy(this.desiredPos); this.camTarget.copy(this.desiredTarget); }
      },

      focusMe() {
        const me = roomMe();
        const s = me.seat || { zone: this.zone, tableId: this.zone === 'group' ? 'cabin-2' : 'pair-3', seatIdx: 0 };
        if (s.zone !== this.zone) { libSetZone(s.zone); return; }
        const pos = this.seatPositions[`${s.tableId}:${s.seatIdx}`] || this.seatPositions[`${s.tableId}:0`];
        if (!pos) { this.wholeHall(false); return; }
        this.desiredTarget.set(pos.tableX, 0.9, pos.tableZ);
        this.orbitYaw = 0.24;
        this.orbitPitch = 0.54;
        this.orbitDist = 8.4;
        this._updateDesiredFromOrbit();
      },

      zoom(delta) {
        this.orbitDist = Math.max(5.5, Math.min(34, this.orbitDist + delta));
        this._updateDesiredFromOrbit();
      },

      _updateDesiredFromOrbit() {
        const h = Math.sin(this.orbitPitch) * this.orbitDist;
        const r = Math.cos(this.orbitPitch) * this.orbitDist;
        this.desiredPos.set(
          this.desiredTarget.x + Math.sin(this.orbitYaw) * r,
          this.desiredTarget.y + h,
          this.desiredTarget.z + Math.cos(this.orbitYaw) * r
        );
      },

      _bindEvents() {
        const dom = this.renderer.domElement;
        dom.addEventListener('pointerdown', (e) => {
          this.isDragging = true; this.dragMoved = false;
          this.lastPtr = { x: e.clientX, y: e.clientY };
        });
        dom.addEventListener('pointermove', (e) => {
          if (this.isDragging) {
            const dx = e.clientX - this.lastPtr.x, dy = e.clientY - this.lastPtr.y;
            if (Math.abs(dx) + Math.abs(dy) > 3) this.dragMoved = true;
            this.lastPtr = { x: e.clientX, y: e.clientY };
            this.orbitYaw = Math.max(-0.85, Math.min(0.85, this.orbitYaw - dx * 0.005));
            this.orbitPitch = Math.max(0.32, Math.min(1.12, this.orbitPitch + dy * 0.004));
            this._updateDesiredFromOrbit();
            return;
          }
          // Hover cursor feedback
          const hit = this._pick(e);
          dom.style.cursor = hit ? 'pointer' : 'grab';
        });
        const onUp = (e) => {
          if (this.isDragging && !this.dragMoved) {
            const hit = this._pick(e);
            if (hit) {
              const ud = hit.object.userData;
              if (ud.type === 'chair') libSitAt(ud.zone, ud.tableId, ud.seatIdx);
              else if (ud.type === 'avatar') libInspectMember(ud.memberId);
              else if (ud.type === 'door') libSetZone('group');
            }
          }
          this.isDragging = false;
        };
        dom.addEventListener('pointerup', onUp);
        dom.addEventListener('pointerleave', () => { this.isDragging = false; });
        dom.addEventListener('wheel', (e) => {
          e.preventDefault();
          this.zoom(e.deltaY > 0 ? 1.8 : -1.8);
        }, { passive: false });
      },

      _pick(e) {
        if (!this.renderer || !this.camera) return null;
        const rect = this.renderer.domElement.getBoundingClientRect();
        this.mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        this.mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        this.raycaster.setFromCamera(this.mouse, this.camera);
        const targets = [...this.avatarHitMeshes, ...this.chairMeshes, ...this.doorHitMeshes];
        const hits = this.raycaster.intersectObjects(targets, false);
        return hits.length ? hits[0] : null;
      },

      _onResize() {
        if (!this.renderer || !this.camera || !this.container) return;
        const w = Math.max(260, this.container.clientWidth);
        const h = Math.max(260, this.container.clientHeight);
        this.camera.aspect = w / h;
        this.camera.updateProjectionMatrix();
        this.renderer.setSize(w, h);
      },

      _animate() {
        if (!this.renderer || !this.scene || !this.camera) return;
        const t = this.clock ? this.clock.getElapsedTime() : 0;
        this.camPos.lerp(this.desiredPos, 0.1);
        this.camTarget.lerp(this.desiredTarget, 0.1);
        this.camera.position.copy(this.camPos);
        this.camera.lookAt(this.camTarget);

        // Subtle avatar study breathing + project 2D nameplates
        const w = this.container ? this.container.clientWidth : 1;
        const h = this.container ? this.container.clientHeight : 1;
        this.avatarRecords.forEach((rec, i) => {
          if (rec.studying) rec.mesh.position.y = Math.sin(t * 2.1 + i) * 0.018;
          else rec.mesh.position.y = 0;
          if (rec.pill) {
            const v = rec.anchor.clone().project(this.camera);
            if (v.z < 1 && v.x >= -1.05 && v.x <= 1.05 && v.y >= -1.05 && v.y <= 1.05) {
              rec.pill.style.display = 'inline-flex';
              rec.pill.style.left = ((v.x * 0.5 + 0.5) * w) + 'px';
              rec.pill.style.top = ((-v.y * 0.5 + 0.5) * h) + 'px';
            } else {
              rec.pill.style.display = 'none';
            }
          }
        });

        this.renderer.render(this.scene, this.camera);
      },

      dispose() {
        if (this.raf) { cancelAnimationFrame(this.raf); this.raf = null; }
        if (this.resizeObs) { try { this.resizeObs.disconnect(); } catch (e) {} this.resizeObs = null; }
        if (this.renderer) { try { this.renderer.dispose(); } catch (e) {} this.renderer = null; }
        this.scene = null; this.camera = null; this.container = null; this.overlay = null;
        this.chairMeshes = []; this.avatarHitMeshes = []; this.doorHitMeshes = []; this.avatarRecords = [];
      }
    };

    function libInspectMember(memberId) {
      roomUI.selectedMemberId = roomUI.selectedMemberId === memberId ? null : memberId;
      const pop = document.getElementById('lib-member-popover');
      if (pop) pop.innerHTML = renderMemberPopoverHtml();
      roomSyncChatDOM(false);
    }

    function renderMemberPopoverHtml() {
      if (!roomUI.selectedMemberId) return '';
      const m = roomMembersList().find(x => x.id === roomUI.selectedMemberId);
      if (!m) return '';
      const live = roomLiveSecs(m);
      return `
        <div class="member-popover stack-sm">
          <div class="row-between" style="align-items:flex-start;">
            <div class="row min-w-0">
              ${libAvatarThumbSvg(m.look, 36)}
              <div class="min-w-0">
                <div style="font-size:13.5px;font-weight:600;" class="truncate">${escapeHtml(m.name)}${m.isMe ? ' <span class="text-muted" style="font-weight:400;font-size:11.5px;">(you)</span>' : ''}</div>
                <div style="font-size:11px;color:var(--text-muted);" class="truncate">${roomStateText(m)}</div>
              </div>
            </div>
            <button type="button" onclick="libInspectMember(null)" class="btn-icon-sm" style="width:24px;height:24px;">✕</button>
          </div>
          ${m.goal ? `<div class="inset-box" style="font-size:12px;color:var(--accent-ink);background:var(--accent-soft);">🎯 ${escapeHtml(m.goal)}</div>` : ''}
          <div class="row-between" style="font-size:11.5px;color:var(--text-muted);">
            <span>Today: <strong style="color:var(--text);">${fmtStudyTime(m.today)}</strong></span>
            ${live > 0 ? `<span class="text-ok tabular-nums" style="font-weight:600;">Live ${formatTimerClock(live)}</span>` : ''}
          </div>
          ${m.isMe ? '' : `<div class="row-wrap" style="gap:6px;">
            <button type="button" onclick="roomSendCheer('${m.id}','clap')" class="btn btn-soft btn-xs flex-1">👏 Cheer</button>
            ${m.state === 'idle' ? `<button type="button" onclick="roomSendCheer('${m.id}','come')" class="btn btn-secondary btn-xs flex-1">Nudge</button>` : ''}
            ${m.sharedTimer ? `<button type="button" onclick="libJoinSharedTimer('${m.id}')" class="btn btn-primary btn-xs w-full">Join timer (${m.sharedTimer.mins}m)</button>` : ''}
          </div>`}
        </div>`;
    }

    // ---- Shared UI Blocks ----
    function renderPublicRoomsInnerHtml() {
      const rooms = roomPublicList();
      const statusDot = roomRt.pubStatus === 'connected'
        ? '<span class="badge badge-ok"><span class="dot dot-sm" style="background:var(--ok);"></span>Live directory</span>'
        : '<span class="field-hint">Syncing rooms…</span>';
      return `
        <div class="row-between" style="flex-wrap:wrap;gap:10px;margin-bottom:14px;">
          <div>
            <h2 class="card-title-serif">Public study rooms</h2>
            <p class="card-sub">Open libraries anyone can join. Private rooms never appear here.</p>
          </div>
          <div class="row-sm">
            ${statusDot}
            <button type="button" onclick="roomPublicConnect(); roomRefreshPublicDom()" class="btn btn-secondary btn-xs">Refresh</button>
          </div>
        </div>
        ${rooms.length === 0 ? `
          <div class="card-dashed empty-state" style="padding:26px 16px;">
            <div class="empty-state-title">No public rooms open right now</div>
            <p class="empty-state-sub">Create a room above with Public selected and it will appear here.</p>
          </div>` : `
          <div class="grid-3">
            ${rooms.map(r => `
              <div class="inset-border stack-sm ${r.isCurrent ? 'card-active' : ''}">
                <div class="min-w-0">
                  <div class="row-between">
                    <span class="truncate" style="font-size:13.5px;font-weight:600;">${escapeHtml(r.name)}</span>
                    <span class="badge badge-ok shrink-0">Public</span>
                  </div>
                  <div style="font-size:11.5px;color:var(--text-muted);margin-top:3px;">${r.count} here · ${r.studying} studying · Host: ${escapeHtml(r.host)}</div>
                </div>
                <div class="row-between" style="padding-top:8px;border-top:1px solid var(--border-subtle);">
                  <span class="font-mono text-muted" style="font-size:11px;">${roomFmtCode(r.code)}</span>
                  ${r.isCurrent
                    ? '<span class="text-accent" style="font-size:12px;font-weight:600;">You&rsquo;re here</span>'
                    : `<button type="button" onclick="roomJoinPublic('${r.code}', '${escapeHtml(r.name).replace(/'/g, "\'")}')" class="btn btn-primary btn-xs">Join room</button>`}
                </div>
              </div>`).join('')}
          </div>`}`;
    }

    function renderZoneSeatingStripHtml() {
      const occ = libOccupantsByTable();
      const me = roomMe();
      const isGroup = roomUI.zone === 'group';
      const items = isGroup
        ? libTableList('group')
        : libTableList('main').filter(t => t.kind === 'pair');
      const title = isGroup ? 'Group cabins' : 'Tables for two';
      const sub = isGroup
        ? 'Room for 4 to 8 students per cabin.'
        : 'Quiet pair tables — a third seat opens when both chairs fill up.';
      return `
        <div class="card card-pad stack-md">
          <div>
            <h2 class="card-title-serif">${title}</h2>
            <p class="card-sub">${sub}</p>
          </div>
          <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:10px;">
            ${items.map(t => {
              const people = occ[t.id] || [];
              const cap = t.expandable ? (people.length >= 2 ? 3 : 2) : t.max;
              const isMine = me.seat && me.seat.tableId === t.id;
              const names = people.length ? people.map(p => p.isMe ? 'You' : p.name).join(', ') : 'Empty';
              return `
                <button type="button" onclick="libSitAt('${roomUI.zone}','${t.id}')" class="inset-border text-left stack-xs ${isMine ? 'card-active' : 'lift'}" style="cursor:pointer;">
                  <div class="row-between">
                    <span style="font-size:12.5px;font-weight:600;">${t.label}</span>
                    <span class="tabular-nums ${people.length ? 'text-accent' : 'text-muted'}" style="font-size:11px;font-weight:600;">${people.length}/${cap}</span>
                  </div>
                  <div class="truncate" style="font-size:11.5px;color:var(--text-muted);">${escapeHtml(names)}</div>
                </button>`;
            }).join('')}
          </div>
        </div>`;
    }

    function renderStudyTogetherBlockHtml() {
      const me = roomMe();
      const myTable = me.seat ? me.seat.tableId : null;
      const peers = roomMembersList().filter(m => !m.isMe && m.state !== 'offline' && m.sharedTimer && (!myTable || (m.seat && m.seat.tableId === myTable)));
      const anyPeer = peers[0] || roomMembersList().find(m => !m.isMe && m.state !== 'offline' && m.sharedTimer);
      return `
        <div class="stack-sm" style="padding-top:12px;border-top:1px solid var(--border-subtle);">
          <div style="font-size:12.5px;font-weight:600;">Study together <span class="text-muted" style="font-weight:400;">(optional)</span></div>
          ${anyPeer ? `
            <div class="inset-box row-between">
              <div class="min-w-0">
                <div class="truncate" style="font-size:12px;font-weight:600;">${escapeHtml(anyPeer.name)}&rsquo;s session</div>
                <div class="truncate" style="font-size:11px;color:var(--text-muted);">${escapeHtml(anyPeer.sharedTimer.goal || 'Focus')}, ~${Math.max(1, Math.round((anyPeer.sharedTimer.remSecs || anyPeer.sharedTimer.mins * 60) / 60))}m</div>
              </div>
              <button type="button" onclick="libJoinSharedTimer('${anyPeer.id}')" class="btn btn-primary btn-xs shrink-0">Join</button>
            </div>` : ''}
          <p class="field-hint">Everyone keeps their own timer unless they choose to sync up.</p>
          <button type="button" onclick="libToggleShareTimer()" class="btn btn-sm w-full ${me.shareTimer ? 'btn-soft' : 'btn-secondary'}">
            ${me.shareTimer ? '✓ Sharing my timer & goal' : 'Share my timer & goal'}
          </button>
          <div class="grid-2" style="gap:8px;">
            <button type="button" onclick="libChangeSeatRandom()" class="btn btn-secondary btn-sm">Change seat</button>
            <button type="button" onclick="confirmLeaveRoom()" class="btn btn-ghost btn-sm text-danger">Leave room</button>
          </div>
          <p class="field-hint" style="font-size:11px;">Click an empty chair to sit there, or any person to see their goal.</p>
        </div>`;
    }

    function libSeatLabel(seat) {
      if (!seat || !seat.tableId) return 'Main hall';
      const z = seat.zone === 'group' ? 'Group Study' : 'Main hall';
      const t = libTableList(seat.zone || 'main').find(x => x.id === seat.tableId);
      return `${z} · ${t ? t.label : seat.tableId}`;
    }

    function libLocateMember(memberId) {
      const m = roomMembersList().find(x => x.id === memberId);
      if (!m || !m.seat) return;
      const zone = m.seat.zone === 'group' ? 'group' : 'main';
      if (roomUI.zone !== zone) {
        roomUI.zone = zone;
        if (typeof SaturnLibrary3D !== 'undefined') SaturnLibrary3D.setZone(zone);
      }
      roomUI.selectedMemberId = m.id;
      roomSyncLibraryUI();
      if (typeof SaturnLibrary3D !== 'undefined' && SaturnLibrary3D.seatPositions) {
        const pos = SaturnLibrary3D.seatPositions[`${m.seat.tableId}:${m.seat.seatIdx}`] || SaturnLibrary3D.seatPositions[`${m.seat.tableId}:0`];
        if (pos) {
          SaturnLibrary3D.desiredTarget.set(pos.tableX, 0.9, pos.tableZ);
          SaturnLibrary3D.orbitYaw = 0.24;
          SaturnLibrary3D.orbitPitch = 0.54;
          SaturnLibrary3D.orbitDist = 8.4;
          SaturnLibrary3D._updateDesiredFromOrbit();
        }
      }
      const vp = document.getElementById('saturn-lib-viewport');
      if (vp) vp.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }

    function roomChatCacheKey(code) { return 'saturn_room_chat_' + (code || 'none'); }
    function roomLoadChatCache(code) {
      try {
        const arr = JSON.parse(sessionStorage.getItem(roomChatCacheKey(code)));
        if (Array.isArray(arr)) return arr.slice(-80);
      } catch (e) { /* ignore */ }
      return [];
    }
    function roomSaveChatCache() {
      if (!roomStore.current || !roomStore.current.code) return;
      try { sessionStorage.setItem(roomChatCacheKey(roomStore.current.code), JSON.stringify(roomRt.chat.slice(-80))); } catch (e) { /* ignore */ }
    }

    function roomPushChatMsg(msg, notify, silent) {
      if (!msg || !msg.id || roomRt.seenChat[msg.id]) return;
      roomRt.seenChat[msg.id] = 1;
      roomRt.chat.push(msg);
      roomRt.chat.sort((a, b) => (a.ts || 0) - (b.ts || 0));
      if (roomRt.chat.length > 80) roomRt.chat = roomRt.chat.slice(-80);
      roomSaveChatCache();
      if (notify && activeTab !== 'rooms') {
        roomRt.unreadChat += 1;
        showToast(`💬 ${msg.name}: ${msg.text.slice(0, 60)}`);
        try { renderSidebar(); } catch (e) { /* ignore */ }
      } else if (notify && !silent) {
        if (roomUI.rightTab !== 'chat') {
          roomRt.unreadChat += 1;
        }
      }
      if (!silent) roomSyncChatDOM(true);
    }

    function roomSendChat(e, presetText) {
      if (e && e.preventDefault) e.preventDefault();
      const input = document.getElementById('lib-chat-input');
      const raw = typeof presetText === 'string' ? presetText : (input ? input.value : '');
      const text = roomClean(raw, 300).trim();
      if (!text) return;
      const now = Date.now();
      if (now - roomRt.lastChatSend < 350) return;
      roomRt.lastChatSend = now;
      const me = roomMe();
      const msg = {
        v: 1,
        id: roomRandom(8),
        from: me.id,
        name: me.name,
        look: me.look || defaultAvatarLook(),
        text,
        ts: now
      };
      if (input && typeof presetText !== 'string') input.value = '';
      roomPushChatMsg(msg, false, false);
      if (roomRt.status === 'connected') {
        roomPublish('m/' + me.id, msg, false);
      } else {
        showToast('Saved locally — connecting to room servers…');
      }
    }

    function libSetRightTab(tab) {
      roomUI.rightTab = tab === 'chat' ? 'chat' : 'focus';
      const fPane = document.getElementById('lib-pane-focus');
      const cPane = document.getElementById('lib-pane-chat');
      const fBtn = document.getElementById('lib-rtab-focus');
      const cBtn = document.getElementById('lib-rtab-chat');
      if (fPane && cPane) {
        fPane.classList.toggle('hidden', roomUI.rightTab !== 'focus');
        cPane.classList.toggle('hidden', roomUI.rightTab !== 'chat');
      }
      if (fBtn && cBtn) {
        fBtn.className = 'segmented-btn flex-1 ' + (roomUI.rightTab === 'focus' ? 'active' : '');
        cBtn.className = 'segmented-btn flex-1 ' + (roomUI.rightTab === 'chat' ? 'active' : '');
      }
      if (roomUI.rightTab === 'chat') {
        roomRt.unreadChat = 0;
        roomSyncChatDOM(true);
        const inp = document.getElementById('lib-chat-input');
        if (inp) setTimeout(() => inp.focus(), 80);
      }
    }

    function roomScrollToChat() {
      libSetRightTab('chat');
      const panel = document.getElementById('lib-right-panel');
      if (panel) panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }

    function roomFmtChatTime(ts) {
      try { return new Date(ts).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); } catch (e) { return ''; }
    }

    function renderRoomChatMessagesHtml() {
      const meId = roomMe().id;
      if (!roomRt.chat.length) {
        return `<div class="empty-state" style="padding:36px 12px;margin:auto 0;">
          <div class="empty-state-title">Say hello to the room</div>
          <p class="empty-state-sub" style="font-size:11.5px;">Messages are end-to-end encrypted with the room code.</p>
        </div>`;
      }
      return roomRt.chat.map(m => {
        const mine = m.from === meId;
        if (mine) {
          return `
            <div style="display:flex;flex-direction:column;align-items:flex-end;gap:2px;">
              <div style="max-width:85%;border-radius:14px 14px 4px 14px;background:var(--accent);color:var(--accent-text);padding:7px 11px;font-size:12.5px;line-height:1.45;word-break:break-word;">${escapeHtml(m.text)}</div>
              <span style="font-size:10px;color:var(--text-muted);padding-right:2px;">${roomFmtChatTime(m.ts)}</span>
            </div>`;
        }
        return `
          <div style="display:flex;align-items:flex-end;gap:7px;">
            ${libAvatarThumbSvg(m.look, 24)}
            <div style="min-width:0;max-width:82%;">
              <div style="font-size:10px;font-weight:600;color:var(--text-muted);padding-left:2px;margin-bottom:2px;">${escapeHtml(m.name)} · ${roomFmtChatTime(m.ts)}</div>
              <div style="border-radius:14px 14px 14px 4px;background:var(--bg-surface);border:1px solid var(--border);padding:7px 11px;font-size:12.5px;line-height:1.45;word-break:break-word;">${escapeHtml(m.text)}</div>
            </div>
          </div>`;
      }).join('');
    }

    function roomSyncChatDOM(autoScroll) {
      const box = document.getElementById('lib-chat-messages');
      if (box) {
        const nearBottom = autoScroll || (box.scrollHeight - box.scrollTop - box.clientHeight < 60);
        box.innerHTML = renderRoomChatMessagesHtml();
        if (nearBottom) box.scrollTop = box.scrollHeight;
      }
      ['lib-chat-unread-badge', 'lib-rtab-chat-badge'].forEach(bid => {
        const badge = document.getElementById(bid);
        if (!badge) return;
        if (roomRt.unreadChat > 0) {
          badge.textContent = String(roomRt.unreadChat);
          badge.classList.remove('hidden');
        } else {
          badge.classList.add('hidden');
        }
      });
    }

    function renderRoomChatPaneHtml() {
      const quicks = ['👋 Hi!', 'Let’s focus', '☕ Break time', '🎉 Done!'];
      return `
        <div id="lib-chat-card" class="stack-sm" style="height:400px;display:flex;flex-direction:column;">
          <div class="row-between">
            <span style="font-size:12.5px;font-weight:600;">Room chat</span>
            <span class="badge badge-accent">Encrypted</span>
          </div>
          <div id="lib-chat-messages" class="lib-chat-messages flex-1">
            ${renderRoomChatMessagesHtml()}
          </div>
          <div class="stack-xs">
            <div class="row-wrap" style="gap:4px;">
              ${quicks.map(q => `<button type="button" onclick="roomSendChat(null, '${q.replace(/'/g, "\'")}')" class="btn-pill" style="padding:3px 9px;font-size:10.5px;">${q}</button>`).join('')}
            </div>
            <form onsubmit="roomSendChat(event)" class="row-sm">
              <input id="lib-chat-input" type="text" maxlength="300" autocomplete="off" placeholder="Write a message…"
                onfocus="roomRt.unreadChat=0; roomSyncChatDOM(false);" class="field field-sm flex-1 min-w-0" />
              <button type="submit" class="btn btn-primary btn-sm">Send</button>
            </form>
          </div>
        </div>`;
    }

    function renderRoomMembersSectionHtml(list) {
      const online = list.filter(m => m.state !== 'offline');
      const studying = online.filter(m => m.state === 'studying' || m.state === 'focusing').length;
      const offlineCount = list.length - online.length;
      const dotColor = { studying: 'var(--ok)', focusing: 'var(--accent)', break: 'var(--calm)', idle: 'var(--warm)', offline: 'var(--text-muted)' };
      const statusBadge = {
        studying: '<span class="badge badge-ok">Studying</span>',
        focusing: '<span class="badge badge-accent">Focusing</span>',
        break:    '<span class="badge badge-calm">On break</span>',
        idle:     '<span class="badge badge-warm">Online</span>',
        offline:  '<span class="badge badge-muted">Offline</span>'
      };
      const cards = list.map(m => {
        const live = roomLiveSecs(m);
        const showClock = m.state === 'studying' || m.state === 'focusing';
        const isOff = m.state === 'offline';
        return `
          <div class="inset-border row-start" style="${isOff ? 'opacity:0.62;' : ''}">
            <div style="position:relative;flex-shrink:0;">
              ${libAvatarThumbSvg(m.look, 40)}
              <span class="dot" style="position:absolute;right:-1px;bottom:-1px;width:11px;height:11px;background:${dotColor[m.state] || dotColor.offline};border:2px solid var(--bg-surface);"></span>
            </div>
            <div class="flex-1 min-w-0 stack-xs">
              <div class="row-between">
                <div class="row-sm min-w-0">
                  <span class="truncate" style="font-size:13.5px;font-weight:600;">${escapeHtml(m.name)}${m.isMe ? ' <span class="text-muted" style="font-weight:400;font-size:11.5px;">(you)</span>' : ''}</span>
                  ${statusBadge[m.state] || statusBadge.offline}
                </div>
                ${showClock ? `<span data-room-live="${m.id}" class="text-accent tabular-nums shrink-0" style="font-size:12px;font-weight:600;">${formatTimerClock(live)}</span>` : ''}
              </div>
              <div class="truncate" style="font-size:12px;color:var(--text-muted);">${roomStateText(m)}</div>
              ${m.goal && !isOff ? `<div class="truncate text-accent" style="font-size:11.5px;">🎯 ${escapeHtml(m.goal)}</div>` : ''}
              <div class="row-between" style="flex-wrap:wrap;gap:6px;padding-top:4px;">
                <span style="font-size:11px;color:var(--text-muted);">
                  ${!isOff ? `<button type="button" onclick="libLocateMember('${m.id}')" class="link-btn" style="font-size:11px;font-weight:500;">${escapeHtml(libSeatLabel(m.seat))}</button> · ` : ''}
                  Today <strong class="tabular-nums" style="color:var(--text);">${fmtStudyTime(m.today)}</strong>
                </span>
                ${m.isMe ? '' : `<span class="row-sm">
                  ${m.state === 'idle' || isOff ? `<button type="button" onclick="roomSendCheer('${m.id}', 'come')" class="btn btn-secondary btn-xs">Nudge</button>` : ''}
                  <button type="button" onclick="roomSendCheer('${m.id}', 'clap')" class="btn btn-soft btn-xs">Cheer</button>
                  ${m.sharedTimer && !isOff ? `<button type="button" onclick="libJoinSharedTimer('${m.id}')" class="btn btn-primary btn-xs">Join</button>` : ''}
                </span>`}
              </div>
            </div>
          </div>`;
      }).join('');
      return `
        <div class="card card-pad stack-md">
          <div class="row-between" style="flex-wrap:wrap;gap:10px;">
            <div class="row-wrap" style="gap:8px;">
              <h2 class="card-title-serif">In the room</h2>
              <span class="badge badge-ok">${online.length} online</span>
              <span class="badge badge-accent">${studying} studying</span>
              ${offlineCount > 0 ? `<span class="badge badge-muted">${offlineCount} offline</span>` : ''}
            </div>
            <div class="row-sm">
              <button type="button" onclick="roomSendCheer('all', 'clap')" class="btn btn-soft btn-sm">👏 Cheer everyone</button>
              <button type="button" onclick="roomCopyInvite()" class="btn btn-secondary btn-sm">Invite friends</button>
            </div>
          </div>
          <div class="grid-3">${cards}</div>
          ${list.length === 1 ? '<p class="field-hint">Share the room code or invite link and friends will appear right here when they join.</p>' : ''}
        </div>`;
    }

    function roomLeaderboardHtml(list) {
      const key = roomUI.board === 'week' ? 'week' : 'today';
      const rows = list.slice().sort((a, b) => b[key] - a[key]);
      const max = Math.max(1, ...rows.map(r => r[key]));
      const medals = ['🥇', '🥈', '🥉'];
      return `
        <div class="card card-pad stack-md">
          <div class="row-between">
            <h2 class="card-title">Leaderboard</h2>
            <div class="segmented">
              ${[['today', 'Today'], ['week', '7 days']].map(([k, l]) => `<button type="button" onclick="roomUI.board='${k}'; roomSyncLibraryUI()" class="segmented-btn ${(roomUI.board || 'today') === k ? 'active' : ''}" style="padding:4px 9px;font-size:11px;">${l}</button>`).join('')}
            </div>
          </div>
          <div class="stack-sm">
            ${rows.map((r, i) => `
              <div class="stack-xs">
                <div class="row-between" style="font-size:12.5px;">
                  <span class="truncate" style="font-weight:500;">${r[key] > 0 && i < 3 ? medals[i] : `<span class="text-muted" style="display:inline-block;width:16px;text-align:center;">${i + 1}</span>`} ${escapeHtml(r.name)}${r.isMe ? ' <span class="text-muted">(you)</span>' : ''}</span>
                  <span class="tabular-nums" style="font-weight:600;">${fmtStudyTime(r[key])}</span>
                </div>
                <div class="progress progress-sm"><div class="progress-fill" style="width:${(r[key] / max) * 100}%"></div></div>
              </div>`).join('')}
          </div>
        </div>`;
    }

    function roomGoalHtml(list) {
      const total = list.reduce((a, m) => a + m.week, 0);
      const g = roomRt.goal;
      const pct = g && g.hours ? Math.min(100, (total / (g.hours * 3600)) * 100) : 0;
      return `
        <div class="card card-pad stack-sm">
          <div class="row-between">
            <h2 class="card-title">Group goal <span class="text-muted" style="font-weight:400;">· 7 days</span></h2>
            <button type="button" onclick="openRoomGoalModal()" class="btn btn-soft btn-xs">${g ? 'Change' : 'Set goal'}</button>
          </div>
          ${g ? `
            <div class="row-between" style="align-items:baseline;"><span class="font-display tabular-nums" style="font-size:28px;">${fmtStudyTime(total)}</span><span class="field-hint">of ${g.hours}h together</span></div>
            <div class="progress progress-lg"><div class="progress-fill ${pct >= 100 ? 'progress-fill-ok' : ''}" style="width:${pct}%"></div></div>
            <p class="field-hint">${pct >= 100 ? 'Goal reached — great teamwork!' : `Set by ${escapeHtml(g.name || 'a friend')}`}</p>`
          : '<p class="field-hint">Pick a shared weekly target and watch everyone&rsquo;s hours add up together.</p>'}
        </div>`;
    }

    function roomActivityHtml() {
      return `
        <div class="card card-pad stack-sm">
          <div class="row-between">
            <h2 class="card-title">Activity &amp; cheers</h2>
            <button type="button" onclick="roomSendCheer('all', 'clap')" class="btn btn-soft btn-xs">Cheer all</button>
          </div>
          ${roomRt.feed.length === 0
            ? '<p class="field-hint">Joins, cheers, and study blocks appear here live.</p>'
            : `<div class="stack-xs">${roomRt.feed.slice(0, 6).map(f => `<div class="row-between" style="align-items:flex-start;font-size:12px;"><span>${escapeHtml(f.text)}</span><span class="text-muted shrink-0">${roomAgo(f.t)}</span></div>`).join('')}</div>`}
        </div>`;
    }

    // Lightweight in-place sync so the 3D WebGL canvas NEVER flickers on MQTT/timer updates
    function roomSyncLibraryUI() {
      if (!roomStore.current) return;
      const list = roomMembersList();
      const online = list.filter(m => m.state !== 'offline');
      const studying = online.filter(m => m.state === 'studying' || m.state === 'focusing').length;
      const me = roomMe();

      const subEl = document.getElementById('lib-header-sub');
      if (subEl) subEl.textContent = `${online.length} here · ${studying} studying`;

      const chipEl = document.getElementById('lib-status-chip');
      if (chipEl) chipEl.innerHTML = roomStatusChip();

      const mainTab = document.getElementById('lib-tab-main');
      const grpTab = document.getElementById('lib-tab-group');
      if (mainTab && grpTab) {
        mainTab.className = 'segmented-btn ' + (roomUI.zone === 'main' ? 'active' : '');
        grpTab.className = 'segmented-btn ' + (roomUI.zone === 'group' ? 'active' : '');
      }

      ['book', 'tablet', 'laptop'].forEach(p => {
        const b = document.getElementById('lib-prop-' + p);
        if (!b) return;
        b.className = 'prop-card ' + (me.prop === p ? 'active' : '');
      });

      const lookThumb = document.getElementById('lib-look-thumb');
      if (lookThumb) lookThumb.innerHTML = libAvatarThumbSvg(me.look, 38);

      const stWrap = document.getElementById('lib-study-together');
      if (stWrap) stWrap.innerHTML = renderStudyTogetherBlockHtml();

      const seatsWrap = document.getElementById('lib-seating-strip');
      if (seatsWrap) seatsWrap.innerHTML = renderZoneSeatingStripHtml();

      const memWrap = document.getElementById('lib-members-strip');
      if (memWrap) memWrap.innerHTML = renderRoomMembersSectionHtml(list);

      const commWrap = document.getElementById('lib-community-strip');
      if (commWrap) commWrap.innerHTML = roomLeaderboardHtml(list) + roomGoalHtml(list) + roomActivityHtml();

      const pop = document.getElementById('lib-member-popover');
      if (pop) pop.innerHTML = renderMemberPopoverHtml();

      roomRefreshPublicDom();
      if (typeof SaturnLibrary3D !== 'undefined' && SaturnLibrary3D.scene) {
        SaturnLibrary3D.syncMembers();
      }
      updateTimerDOM();
    }

    function renderRooms(container) {
      roomPublicConnect();
      const me = roomMe();
      const cur = roomStore.current;

      if (!cur) {
        if (typeof SaturnLibrary3D !== 'undefined') SaturnLibrary3D.dispose();
        const recent = (roomStore.recent || []).slice(0, 5);
        const prefill = roomStore.prefillCode ? roomFmtCode(roomStore.prefillCode) : '';
        const isPub = roomUI.createVis === 'public';

        container.innerHTML = `
          <div class="view-section">
            <div class="page-header">
              <div>
                <h1 class="page-title">Study rooms</h1>
                <p class="page-subtitle">Open a quiet 3D library, join friends with a room code, or drop into a public hall.</p>
              </div>
            </div>
            ${roomCryptoOk() ? '' : `<div class="card card-pad text-danger" style="font-size:13px;">Study rooms require a secure browser context (https or localhost).</div>`}
            <div class="grid-2">
              <form onsubmit="roomCreate(event)" class="card card-pad stack-md">
                <div>
                  <h2 class="card-title-serif">Create a study room</h2>
                  <p class="card-sub">Launches the interactive 3D library with Main Hall tables and Group Study cabins.</p>
                </div>
                <div>
                  <label class="field-label" for="rc-room">Room name</label>
                  <input id="rc-room" type="text" maxlength="40" placeholder="e.g., Quiet Library · Finals" class="field" />
                </div>
                <div>
                  <label class="field-label">Visibility</label>
                  <div class="row-sm">
                    <button type="button" id="rc-vis-public" onclick="roomSetCreateVis('public')" class="btn btn-sm flex-1 ${isPub ? 'btn-primary' : 'btn-secondary'}">Public room</button>
                    <button type="button" id="rc-vis-private" onclick="roomSetCreateVis('private')" class="btn btn-sm flex-1 ${!isPub ? 'btn-primary' : 'btn-secondary'}">Private room</button>
                  </div>
                  <p id="rc-vis-hint" class="field-hint" style="margin-top:5px;">${isPub ? 'Shown in Public Rooms below — anybody can see and join your library.' : 'Hidden from Public Rooms — only people with the room code can enter.'}</p>
                </div>
                <div>
                  <label class="field-label" for="rc-name">Your name</label>
                  <input id="rc-name" type="text" maxlength="24" value="${escapeHtml(me.name)}" class="field" />
                </div>
                <div class="inset-border row-between">
                  <div class="row">
                    ${libAvatarThumbSvg(me.look, 36)}
                    <div>
                      <div style="font-size:12.5px;font-weight:600;">Your 3D look</div>
                      <div style="font-size:11px;color:var(--text-muted);">Skin, hair, and clothes</div>
                    </div>
                  </div>
                  <button type="button" onclick="openAvatarLookModal()" class="btn btn-secondary btn-xs">Change</button>
                </div>
                <button type="submit" class="btn btn-primary w-full">Create room &amp; enter</button>
              </form>

              <form onsubmit="roomJoinFromForm(event)" class="card card-pad stack-md">
                <div>
                  <h2 class="card-title-serif">Join with a code</h2>
                  <p class="card-sub">Enter the 10-character code for any private or public study room.</p>
                </div>
                <div>
                  <label class="field-label" for="rj-code">Room code</label>
                  <input id="rj-code" type="text" maxlength="12" value="${prefill}" placeholder="ABCDE-FGHJK" autocomplete="off" class="field font-mono" style="text-transform:uppercase;letter-spacing:0.1em;font-weight:600;" />
                </div>
                <div>
                  <label class="field-label" for="rj-name">Your name</label>
                  <input id="rj-name" type="text" maxlength="24" value="${escapeHtml(me.name)}" class="field" />
                </div>
                <button type="submit" class="btn btn-primary w-full">Join room</button>
                ${recent.length ? `<div class="stack-xs" style="padding-top:10px;border-top:1px solid var(--border-subtle);">
                  <div style="font-size:10.5px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:var(--text-muted);">Recent libraries</div>
                  ${recent.map(r => `<button type="button" onclick="roomJoinCode('${r.code}', ${r.isPublic ? 'true' : 'false'}, '${escapeHtml(r.name || '').replace(/'/g, "\'")}')" class="inset-box row-between" style="font-size:12.5px;cursor:pointer;">
                    <span class="truncate" style="font-weight:500;">${r.isPublic ? '🌐 ' : '🔒 '}${escapeHtml(r.name || 'Saturn Library')}</span>
                    <span class="font-mono text-muted" style="font-size:11px;">${roomFmtCode(r.code)}</span>
                  </button>`).join('')}
                </div>` : ''}
              </form>
            </div>

            <div id="public-rooms-section" class="card card-pad">
              ${renderPublicRoomsInnerHtml()}
            </div>
          </div>`;
        if (roomStore.prefillCode) { delete roomStore.prefillCode; roomSave(); }
        return;
      }

      const list = roomMembersList();
      const online = list.filter(m => m.state !== 'offline');
      const studyingNow = online.filter(m => m.state === 'studying' || m.state === 'focusing').length;
      const roomName = (roomRt.meta && roomRt.meta.name) || cur.name || 'Saturn Library';
      const isPublic = roomIsPublicCurrent();
      const displayClock = timerState.mode === 'stopwatch' ? formatTimerClock(timerState.elapsedSeconds) : formatTimerClock(timerState.remainingSeconds);
      const focusMins = Math.max(1, Math.round((timerState.totalSeconds || 1500) / 60));

      const propCard = (id, label, iconSvg) => `
        <button type="button" id="lib-prop-${id}" onclick="libSetProp('${id}')" class="prop-card ${me.prop === id ? 'active' : ''}">
          ${iconSvg}<span>${label}</span>
        </button>`;

      container.innerHTML = `
        <div class="view-section">
          <div class="page-header">
            <div class="min-w-0">
              <div class="row-wrap" style="gap:8px;">
                <h1 class="page-title truncate">${escapeHtml(roomName)}</h1>
                <span class="badge ${isPublic ? 'badge-ok' : 'badge-muted'}">${isPublic ? 'Public' : 'Private'}</span>
                <button type="button" onclick="roomCopyCode()" title="Copy room code" class="btn btn-soft btn-xs font-mono">${roomFmtCode(cur.code)} ⧉</button>
                <button type="button" onclick="roomCopyInvite()" class="btn btn-secondary btn-xs">Invite</button>
                <button type="button" onclick="roomScrollToChat()" class="btn btn-secondary btn-xs">Chat <span id="lib-chat-unread-badge" class="badge badge-accent ${roomRt.unreadChat > 0 ? '' : 'hidden'}" style="padding:0 5px;">${roomRt.unreadChat}</span></button>
                <button type="button" onclick="openRoomProfileModal()" class="btn btn-secondary btn-xs">Settings</button>
              </div>
              <p id="lib-header-sub" class="page-subtitle">${online.length} here · ${studyingNow} studying</p>
            </div>
            <div class="row-wrap" style="gap:8px;">
              <div class="segmented">
                <button type="button" id="lib-tab-main" onclick="libSetZone('main')" class="segmented-btn ${roomUI.zone === 'main' ? 'active' : ''}">Main hall</button>
                <button type="button" id="lib-tab-group" onclick="libSetZone('group')" class="segmented-btn ${roomUI.zone === 'group' ? 'active' : ''}">Group study</button>
              </div>
              <span id="lib-status-chip">${roomStatusChip()}</span>
            </div>
          </div>

          ${roomRt.error && roomRt.status !== 'connected' ? `<div class="inset-box text-warm" style="background:var(--warm-soft);font-size:12px;">${escapeHtml(roomRt.error)}</div>` : ''}

          <div class="grid-rooms">
            <div id="saturn-lib-viewport" class="lib-viewport">
              <div id="saturn-lib-canvas" style="width:100%;height:100%;"></div>
              <div id="saturn-lib-overlay" style="position:absolute;inset:0;pointer-events:none;overflow:hidden;z-index:10;"></div>
              <div id="lib-member-popover"></div>
              <div class="lib-cam-controls">
                <button type="button" onclick="SaturnLibrary3D.focusMe()" class="lib-cam-btn">Find me</button>
                <button type="button" onclick="SaturnLibrary3D.wholeHall(false)" class="lib-cam-btn">Whole hall</button>
                <button type="button" onclick="SaturnLibrary3D.zoom(-2.5)" title="Zoom in" class="lib-cam-btn" style="padding:6px 10px;">+</button>
                <button type="button" onclick="SaturnLibrary3D.zoom(2.5)" title="Zoom out" class="lib-cam-btn" style="padding:6px 10px;">&minus;</button>
              </div>
            </div>

            <div id="lib-right-panel" class="card card-pad stack-sm">
              <div class="row-between">
                <div>
                  <div id="lib-timer-display" class="font-display tabular-nums" style="font-size:32px;line-height:1;">${displayClock}</div>
                  <div id="lib-timer-status" style="font-size:11.5px;color:var(--text-muted);margin-top:2px;">${timerState.isRunning ? (timerState.phase === 'break' ? 'On a short break' : 'In a focus session') : 'Ready to focus'}</div>
                </div>
                <button type="button" id="lib-timer-btn" onclick="libToggleTimer()" class="btn btn-primary btn-sm">${timerState.isRunning ? 'Pause' : 'Start'}</button>
              </div>

              <div class="segmented" style="display:grid;grid-template-columns:1fr 1fr;">
                <button type="button" id="lib-rtab-chat" onclick="libSetRightTab('chat')" class="segmented-btn flex-1 ${roomUI.rightTab === 'chat' ? 'active' : ''}">Room chat <span id="lib-rtab-chat-badge" class="badge badge-accent ${roomRt.unreadChat > 0 ? '' : 'hidden'}" style="padding:0 5px;">${roomRt.unreadChat}</span></button>
                <button type="button" id="lib-rtab-focus" onclick="libSetRightTab('focus')" class="segmented-btn flex-1 ${roomUI.rightTab !== 'chat' ? 'active' : ''}">Desk &amp; focus</button>
              </div>

              <div id="lib-pane-focus" class="stack-sm ${roomUI.rightTab === 'chat' ? 'hidden' : ''}">
                <div style="display:grid;grid-template-columns:1fr 78px;gap:8px;">
                  <div>
                    <label class="field-label">My goal</label>
                    <input type="text" maxlength="60" value="${escapeHtml(timerState.taskNote || '')}" placeholder="Read 10 pages" oninput="libSetGoal(this.value)" class="field field-sm" />
                  </div>
                  <div>
                    <label class="field-label">Min</label>
                    <input type="number" min="1" max="180" value="${focusMins}" onchange="libSetMinutes(this.value)" class="field field-sm tabular-nums" />
                  </div>
                </div>
                <div>
                  <label class="field-label">Subject</label>
                  <select onchange="libSetSubject(this.value)" class="field-select field-sm">
                    <option value="none" ${timerState.linkedValue === 'none' ? 'selected' : ''}>General focus (no subject)</option>
                    ${state.studies.subjects.map(s =>
                      [`<option value="study:${s.id}" ${timerState.linkedValue === 'study:' + s.id ? 'selected' : ''}>${escapeHtml(s.name)}</option>`]
                        .concat(s.topics.map(t => `<option value="study:${s.id}:${t.id}" ${timerState.linkedValue === 'study:' + s.id + ':' + t.id ? 'selected' : ''}>&nbsp;&nbsp;↳ ${escapeHtml(s.name)} › ${escapeHtml(t.name)}</option>`)).join('')
                    ).join('')}
                  </select>
                </div>
                <div>
                  <label class="field-label">Studying with</label>
                  <div class="grid-props">
                    ${propCard('book', 'Book', '<svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M12 6.042A8.967 8.967 0 006 3.75c-1.052 0-2.062.18-3 .512v14.25A8.987 8.987 0 016 18c2.305 0 4.408.867 6 2.292m0-14.25a8.966 8.966 0 016-2.292c1.052 0 2.062.18 3 .512v14.25A8.987 8.987 0 0018 18a8.967 8.967 0 00-6 2.292m0-14.25v14.25"/></svg>')}
                    ${propCard('tablet', 'Tablet', '<svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><rect x="5" y="3" width="14" height="18" rx="2"/><circle cx="12" cy="18" r="0.8" fill="currentColor"/></svg>')}
                    ${propCard('laptop', 'Laptop', '<svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M4 6a2 2 0 012-2h12a2 2 0 012 2v9H4V6zM2 18h20"/></svg>')}
                  </div>
                </div>
                <div class="inset-border row-between">
                  <div class="row min-w-0">
                    <div id="lib-look-thumb">${libAvatarThumbSvg(me.look, 36)}</div>
                    <div class="min-w-0">
                      <div style="font-size:12.5px;font-weight:600;">Your look</div>
                      <div class="truncate" style="font-size:11px;color:var(--text-muted);">Skin, hair &amp; clothes</div>
                    </div>
                  </div>
                  <button type="button" onclick="openAvatarLookModal()" class="btn btn-soft btn-xs shrink-0">Change</button>
                </div>
                <div id="lib-study-together">${renderStudyTogetherBlockHtml()}</div>
              </div>

              <div id="lib-pane-chat" class="${roomUI.rightTab === 'chat' ? '' : 'hidden'}">
                ${renderRoomChatPaneHtml()}
              </div>
            </div>
          </div>

          <div id="lib-members-strip">${renderRoomMembersSectionHtml(list)}</div>
          <div id="lib-seating-strip">${renderZoneSeatingStripHtml()}</div>
          <div id="lib-community-strip" class="grid-3">
            ${roomLeaderboardHtml(list)}
            ${roomGoalHtml(list)}
            ${roomActivityHtml()}
          </div>
          <div id="public-rooms-section" class="card card-pad">
            ${renderPublicRoomsInnerHtml()}
          </div>
        </div>`;

      const canvasEl = document.getElementById('saturn-lib-canvas');
      const overlayEl = document.getElementById('saturn-lib-overlay');
      if (canvasEl) {
        requestAnimationFrame(() => SaturnLibrary3D.mount(canvasEl, overlayEl, roomUI.zone, roomName));
      }
      roomRt.unreadChat = 0;
      const chatBoxInit = document.getElementById('lib-chat-messages');
      if (chatBoxInit) chatBoxInit.scrollTop = chatBoxInit.scrollHeight;
    }

    function updateRoomLiveDOM() {
      if (activeTab !== 'rooms' || !roomStore.current) return;
      const byId = {};
      roomMembersList().forEach(m => { byId[m.id] = m; });
      document.querySelectorAll('[data-room-live]').forEach(el => {
        const m = byId[el.dataset.roomLive];
        if (!m) return;
        const t = formatTimerClock(roomLiveSecs(m));
        if (el.textContent !== t) el.textContent = t;
      });
    }

    function roomChipHtml() {
      if (!roomStore.current) return '';
      const n = roomHereCount();
      const name = (roomRt.meta && roomRt.meta.name) || roomStore.current.name || 'Saturn Library';
      return `<button type="button" onclick="switchTab('rooms')" class="calm-chip" style="border-color:var(--ok-border);background:var(--ok-soft);cursor:pointer;">
        <div class="calm-chip-val" style="color:var(--ok-ink);">${n} in library</div>
        <div class="calm-chip-sub truncate" style="max-width:128px;">${escapeHtml(name)}</div>
      </button>`;
    }

    function roomInit() {
      roomMe();
      const m = /[#&?]join=([A-Za-z0-9-]+)/.exec(location.hash || '');
      if (m && !roomStore.current) {
        const code = roomNormCode(m[1]);
        if (code.length === 10) { roomStore.prefillCode = code; roomSave(); try { switchTab('rooms'); } catch (e) { /* ignore */ } }
      }
      if (roomStore.current) roomConnect();
    }
    window.addEventListener('DOMContentLoaded', roomInit);

