    // =========================================================================
    // 3D. STUDIES: SUBJECTS, TOPICS, AUTO-RECORDED STUDY TIME & HABIT LINKING
    // =========================================================================
    const STUDY_COLORS = ['#2D7A5E', '#3B6D8C', '#C06440', '#6C5B7B', '#2E7D7B', '#C27B38', '#B85C62', '#5C7C47'];
    const studyUI = { topicSel: {} };


    function newStudyId(prefix) {
      return prefix + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    }

    function fmtStudyTime(secs) {
      secs = Math.max(0, Math.floor(secs));
      const h = Math.floor(secs / 3600);
      const m = Math.floor((secs % 3600) / 60);
      if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m`;
      if (m > 0) return `${m}m`;
      return `${secs}s`;
    }

    function getStudySubject(id) {
      return state.studies.subjects.find(s => s.id === id) || null;
    }

    function studyLabel(subject, topicId) {
      if (!subject) return 'Removed subject';
      const t = topicId ? subject.topics.find(x => x.id === topicId) : null;
      return t ? `${subject.name} › ${t.name}` : subject.name;
    }

    // Reads the subject/topic currently linked to the timer (value like "study:<subjectId>[:<topicId>]")
    function parseStudyLink() {
      const v = timerState.linkedValue || '';
      if (!v.startsWith('study:')) return null;
      const parts = v.split(':');
      const subject = getStudySubject(parts[1]);
      if (!subject) return null;
      const topic = parts[2] ? (subject.topics.find(t => t.id === parts[2]) || null) : null;
      return { subject, topic };
    }

    function studySecondsSum(filterFn) {
      return state.studies.logs.reduce((sum, l) => (filterFn(l) ? sum + (l.seconds || 0) : sum), 0);
    }

    function studySecondsToday(subjectId) {
      const today = getTodayKey();
      return studySecondsSum(l => l.date === today && (!subjectId || subjectId === 'all' || l.subjectId === subjectId));
    }

    function studySecondsWeek() {
      const keys = new Set(getPastDateKeys(7));
      return studySecondsSum(l => keys.has(l.date));
    }

    function isStudyFocusPhase() {
      return timerState.mode === 'stopwatch' || timerState.phase === 'focus';
    }

    // Called by the timer on every tick. Adds the elapsed seconds to the linked subject/topic automatically.
    function recordStudyTick(delta = 1) {
      const link = parseStudyLink();
      if (!link || !isStudyFocusPhase() || delta < 1) return;
      const today = getTodayKey();
      const topicId = link.topic ? link.topic.id : '';
      let log = timerState.studyRunLogId ? state.studies.logs.find(l => l.id === timerState.studyRunLogId) : null;
      if (!log || log.date !== today || log.subjectId !== link.subject.id || (log.topicId || '') !== topicId) {
        log = {
          id: newStudyId('sl'),
          date: today,
          startTime: new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }),
          hour: new Date().getHours(),
          subjectId: link.subject.id,
          topicId,
          seconds: 0
        };
        state.studies.logs.unshift(log);
        timerState.studyRunLogId = log.id;
      }
      log.seconds += delta;
      timerState.studyUnsaved = (timerState.studyUnsaved || 0) + delta;
      const goal = link.subject.dailyGoalMins;
      if (goal) {
        const after = studySecondsToday(link.subject.id);
        if (after - delta < goal * 60 && after >= goal * 60) {
          celebrate(true);
          showToast(`🎯 ${link.subject.name}: daily goal reached!`);
        }
      }
      if (timerState.studyUnsaved >= 10) flushStudySave();
      syncStudyHabits();
    }

    function flushStudySave() {
      timerState.studyUnsaved = 0;
      saveState();
      checkAchievements();
    }

    function endStudyRun() {
      timerState.studyRunLogId = null;
    }

    // Habits linked to study time complete themselves once today's target minutes are reached.
    function syncStudyHabits() {
      const today = getTodayKey();
      let changed = false;
      state.habits.forEach(h => {
        if (!h.studyLink) return;
        const mins = Math.floor(studySecondsToday(h.studyLink.subjectId) / 60);
        if (mins >= (h.studyLink.minutes || 1) && !h.completedDates.includes(today)) {
          h.completedDates.push(today);
          changed = true;
          showToast(`✅ Habit done: ${h.name}`);
        }
      });
      if (changed) {
        saveState();
        renderSidebar();
        AudioEngine.playUiSound('check');
      }
    }

    function startStudy(subjectId, topicId, openFocus) {
      const subject = getStudySubject(subjectId);
      if (!subject) return;
      const tid = topicId && subject.topics.some(t => t.id === topicId) ? topicId : '';
      timerState.linkedValue = 'study:' + subject.id + (tid ? ':' + tid : '');
      state.studies.last = { subjectId: subject.id, topicId: tid };
      if (timerState.mode !== 'stopwatch' && timerState.phase === 'break') {
        setTimerPhase('focus');
      }
      if (!timerState.isRunning) startTimer();
      roomOnTimerChange();
      renderCurrentView();
      if (openFocus) toggleFocusMode(true);
      showToast(`Studying ${studyLabel(subject, tid)} — time is being recorded`);
    }

    function finishStudySession() {
      if (timerState.elapsedSeconds < 5) {
        resetTimer();
        showToast('Nothing to log yet');
        renderCurrentView();
        return;
      }
      completeFocusSession(true);
    }

    function setStudyTimerMode(mode) {
      setTimerMode(mode);
    }

    // ---- Subjects ----
    function openSubjectModal(subjectId) {
      const s = subjectId ? getStudySubject(subjectId) : null;
      const color = s ? s.color : STUDY_COLORS[state.studies.subjects.length % STUDY_COLORS.length];
      openModal(`
        <div class="modal-body">
          <h3 class="modal-title">${s ? 'Edit subject' : 'New subject'}</h3>
          <form onsubmit="handleSaveSubject(event, '${s ? s.id : ''}')" class="stack-md">
            <div>
              <label class="field-label" for="subject-name">Subject name</label>
              <input id="subject-name" type="text" required maxlength="60" value="${s ? escapeHtml(s.name) : ''}" placeholder="e.g., Physics" class="field" />
            </div>
            <div>
              <label class="field-label">Color</label>
              <div class="row-wrap">
                ${STUDY_COLORS.map(c => `
                  <label style="cursor:pointer;display:inline-flex;">
                    <input type="radio" name="subject-color" value="${c}" ${c === color ? 'checked' : ''} class="sr-only" onchange="this.parentElement.parentElement.querySelectorAll('span').forEach(sp=>sp.style.outline='none'); this.nextElementSibling.style.outline='2px solid var(--text)'; this.nextElementSibling.style.outlineOffset='2px';" />
                    <span style="display:block;width:28px;height:28px;border-radius:50%;background:${c};${c === color ? 'outline:2px solid var(--text);outline-offset:2px;' : ''}"></span>
                  </label>
                `).join('')}
              </div>
            </div>
            <div>
              <label class="field-label" for="subject-goal">Daily goal (minutes, optional)</label>
              <input id="subject-goal" type="number" min="0" max="720" value="${s && s.dailyGoalMins ? s.dailyGoalMins : ''}" placeholder="e.g., 60" class="field" />
            </div>
            ${s ? '' : `
            <div>
              <label class="field-label" for="subject-topics">Topics (optional, comma separated)</label>
              <input id="subject-topics" type="text" placeholder="e.g., Optics, Thermodynamics" class="field" />
            </div>`}
            <div class="modal-actions">
              <button type="button" onclick="closeModal()" class="btn btn-ghost">Cancel</button>
              <button type="submit" class="btn btn-primary">${s ? 'Save changes' : 'Add subject'}</button>
            </div>
          </form>
        </div>
      `);
    }

    function handleSaveSubject(e, subjectId) {
      e.preventDefault();
      const name = document.getElementById('subject-name').value.trim();
      if (!name) return;
      const colorEl = document.querySelector('input[name="subject-color"]:checked');
      const color = colorEl ? colorEl.value : STUDY_COLORS[0];
      const goal = Math.max(0, Math.min(720, parseInt(document.getElementById('subject-goal').value, 10) || 0));
      if (subjectId) {
        const s = getStudySubject(subjectId);
        if (!s) return;
        s.name = name; s.color = color; s.dailyGoalMins = goal;
      } else {
        const topicsRaw = (document.getElementById('subject-topics')?.value || '').split(',').map(t => t.trim()).filter(Boolean);
        state.studies.subjects.push({
          id: newStudyId('s'),
          name, color, dailyGoalMins: goal,
          topics: topicsRaw.map(t => ({ id: newStudyId('t'), name: t.slice(0, 60) }))
        });
      }
      saveState();
      closeModal();
      showToast(subjectId ? 'Subject updated' : 'Subject added');
      renderCurrentView();
    }

    function confirmDeleteSubject(subjectId) {
      const s = getStudySubject(subjectId);
      if (!s) return;
      openModal(`
        <div class="modal-body">
          <h3 class="modal-title">Delete &ldquo;${escapeHtml(s.name)}&rdquo;?</h3>
          <p class="field-hint">This removes the subject, its topics, and all recorded study time for it. Any linked habits will be unlinked.</p>
          <div class="modal-actions">
            <button type="button" onclick="closeModal()" class="btn btn-ghost">Cancel</button>
            <button type="button" onclick="executeDeleteSubject('${s.id}')" class="btn btn-danger">Delete subject</button>
          </div>
        </div>
      `);
    }

    function executeDeleteSubject(subjectId) {
      const linked = parseStudyLink();
      if (linked && linked.subject.id === subjectId) {
        pauseTimer();
        endStudyRun();
        timerState.linkedValue = 'none';
      }
      state.studies.subjects = state.studies.subjects.filter(s => s.id !== subjectId);
      state.studies.logs = state.studies.logs.filter(l => l.subjectId !== subjectId);
      state.habits.forEach(h => { if (h.studyLink && h.studyLink.subjectId === subjectId) delete h.studyLink; });
      delete studyUI.topicSel[subjectId];
      cleanupSubjectRefs(subjectId);
      saveState();
      closeModal();
      showToast('Subject deleted');
      renderCurrentView();
    }

    // ---- Topics ----
    function addStudyTopic(e, subjectId) {
      e.preventDefault();
      const input = document.getElementById('topic-input-' + subjectId);
      const name = input ? input.value.trim().slice(0, 60) : '';
      const s = getStudySubject(subjectId);
      if (!s || !name) return;
      if (s.topics.some(t => t.name.toLowerCase() === name.toLowerCase())) {
        showToast('That topic already exists');
        return;
      }
      const topic = { id: newStudyId('t'), name };
      s.topics.push(topic);
      studyUI.topicSel[subjectId] = topic.id;
      saveState();
      renderCurrentView();
    }

    function deleteStudyTopic(subjectId, topicId) {
      const s = getStudySubject(subjectId);
      if (!s) return;
      s.topics = s.topics.filter(t => t.id !== topicId);
      if (studyUI.topicSel[subjectId] === topicId) studyUI.topicSel[subjectId] = '';
      saveState();
      renderCurrentView();
    }

    function deleteStudyLog(logId) {
      state.studies.logs = state.studies.logs.filter(l => l.id !== logId);
      if (timerState.studyRunLogId === logId) endStudyRun();
      saveState();
      renderCurrentView();
    }

    // ---- Daily habit linking ----
    function openStudyHabitModal(subjectId) {
      const subjects = state.studies.subjects;
      const defaultSubject = subjectId || 'all';
      const defGoal = (getStudySubject(subjectId) || {}).dailyGoalMins || 30;
      const defName = subjectId ? `Study ${getStudySubject(subjectId).name}` : 'Study';
      openModal(`
        <div class="modal-body">
          <h3 class="modal-title">Link a daily habit</h3>
          <p class="modal-sub">Checks itself off automatically once you hit your daily study minutes.</p>
          <form onsubmit="handleStudyHabit(event)" class="stack-md">
            <div>
              <label class="field-label" for="sh-habit">Habit</label>
              <select id="sh-habit" onchange="document.getElementById('sh-new-wrap').classList.toggle('hidden', this.value !== '__new__')" class="field-select">
                <option value="__new__">+ Create a new habit</option>
                ${state.habits.map(h => `<option value="${h.id}">${escapeHtml(h.name)}${h.studyLink ? ' (already linked)' : ''}</option>`).join('')}
              </select>
            </div>
            <div id="sh-new-wrap">
              <label class="field-label" for="sh-name">New habit name</label>
              <input id="sh-name" type="text" value="${escapeHtml(defName)}" maxlength="80" class="field" />
            </div>
            <div class="grid-2">
              <div>
                <label class="field-label" for="sh-subject">Counts time from</label>
                <select id="sh-subject" class="field-select">
                  <option value="all" ${defaultSubject === 'all' ? 'selected' : ''}>All subjects</option>
                  ${subjects.map(s => `<option value="${s.id}" ${defaultSubject === s.id ? 'selected' : ''}>${escapeHtml(s.name)}</option>`).join('')}
                </select>
              </div>
              <div>
                <label class="field-label" for="sh-mins">Minutes per day</label>
                <input id="sh-mins" type="number" min="1" max="720" value="${defGoal}" class="field" />
              </div>
            </div>
            <div class="modal-actions">
              <button type="button" onclick="closeModal()" class="btn btn-ghost">Cancel</button>
              <button type="submit" class="btn btn-primary">Link habit</button>
            </div>
          </form>
        </div>
      `);
    }

    function handleStudyHabit(e) {
      e.preventDefault();
      const habitId = document.getElementById('sh-habit').value;
      const subjectId = document.getElementById('sh-subject').value;
      const minutes = Math.max(1, Math.min(720, parseInt(document.getElementById('sh-mins').value, 10) || 30));
      const studyLink = { subjectId, minutes };
      if (habitId === '__new__') {
        const name = document.getElementById('sh-name').value.trim() || 'Study';
        state.habits.push({ id: 'h_' + Date.now(), name, pillarId: 'growth', timeOfDay: 'anytime', target: 5, completedDates: [], studyLink });
      } else {
        const h = state.habits.find(x => x.id === habitId);
        if (!h) return;
        h.studyLink = studyLink;
      }
      saveState();
      closeModal();
      syncStudyHabits();
      showToast('Habit linked to study time');
      renderCurrentView();
    }

    function unlinkStudyHabit(habitId) {
      const h = state.habits.find(x => x.id === habitId);
      if (h) delete h.studyLink;
      saveState();
      renderCurrentView();
    }

    // ---- Live DOM updates (called every second by updateTimerDOM) ----
    function updateStudyLiveDOM() {
      if (activeTab !== 'studies') return;
      const setText = (sel, txt) => document.querySelectorAll(sel).forEach(el => { if (el.textContent !== txt) el.textContent = txt; });
      const link = parseStudyLink();
      const recording = !!(timerState.isRunning && link && isStudyFocusPhase());

      setText('[data-study-live="clock"]', timerState.mode === 'stopwatch'
        ? formatTimerClock(timerState.elapsedSeconds)
        : formatTimerClock(timerState.remainingSeconds));
      setText('[data-study-live="btn"]', timerState.isRunning ? 'Pause' : (link ? 'Resume' : 'Start'));
      const lastS = state.studies.last && getStudySubject(state.studies.last.subjectId) ? state.studies.last : null;
      setText('[data-study-live="subject"]', link ? studyLabel(link.subject, link.topic ? link.topic.id : '') : (lastS ? 'Up next: ' + studyLabel(getStudySubject(lastS.subjectId), lastS.topicId) : 'No subject selected'));
      setText('[data-study-live="status"]', recording
        ? 'Recording study time…'
        : (link ? (timerState.isRunning ? 'Break — not recording' : 'Paused') : 'Press Start, or pick a subject below'));
      document.querySelectorAll('[data-study-live="dot"]').forEach(el => {
        el.classList.toggle('running', recording);
        el.classList.toggle('paused', !!link && !recording);
      });

      setText('[data-study-total="today"]', fmtStudyTime(studySecondsToday('all')));
      setText('[data-study-total="week"]', fmtStudyTime(studySecondsWeek()));
      setText('[data-study-total="all"]', fmtStudyTime(studySecondsSum(() => true)));

      state.studies.subjects.forEach(s => {
        const secs = studySecondsToday(s.id);
        setText(`[data-study-subj-today="${s.id}"]`, fmtStudyTime(secs));
        setText(`[data-study-subj-total="${s.id}"]`, fmtStudyTime(studySecondsSum(l => l.subjectId === s.id)));
        const bar = document.querySelector(`[data-study-bar="${s.id}"]`);
        if (bar && s.dailyGoalMins) bar.style.width = Math.min(100, (secs / (s.dailyGoalMins * 60)) * 100) + '%';
        s.topics.forEach(t => {
          setText(`[data-study-topic="${s.id}|${t.id}"]`, fmtStudyTime(studySecondsSum(l => l.subjectId === s.id && l.topicId === t.id)));
        });
      });

      state.habits.forEach(h => {
        if (!h.studyLink) return;
        const mins = Math.floor(studySecondsToday(h.studyLink.subjectId) / 60);
        const done = mins >= h.studyLink.minutes;
        setText(`[data-study-habit="${h.id}"]`, done ? '✓ Done' : `${mins}/${h.studyLink.minutes} min`);
        const bar = document.querySelector(`[data-study-habit-bar="${h.id}"]`);
        if (bar) bar.style.width = Math.min(100, (mins / h.studyLink.minutes) * 100) + '%';
      });
    }

    // =========================================================================
    // 7C. VIEW: STUDIES
    // =========================================================================
    function renderStudies(container) {
      const subjects = state.studies.subjects;
      const link = parseStudyLink();
      const week = getPastDateKeys(7);
      const dayTotals = week.map(d => ({ d, secs: studySecondsSum(l => l.date === d) }));
      const maxDay = Math.max(1, ...dayTotals.map(x => x.secs));
      const linkedHabits = state.habits.filter(h => h.studyLink);
      const recentLogs = state.studies.logs.slice(0, 8);
      const modes = [
        { id: 'stopwatch', label: 'Stopwatch' },
        { id: 'pomodoro',  label: 'Pomodoro 25/5' },
        { id: 'deep',      label: 'Deep 50/10' },
        { id: 'custom',    label: 'Custom' }
      ];

      container.innerHTML = `
        <div class="view-section">
          <div class="page-header">
            <div>
              <h1 class="page-title">Studies</h1>
              <p class="page-subtitle">Pick a subject and press Start — every focused minute is logged automatically.</p>
            </div>
            <button type="button" onclick="openSubjectModal()" class="btn btn-primary">
              <svg fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M12 4.5v15m7.5-7.5h-15"/></svg>
              New subject
            </button>
          </div>

          <div class="grid-3">
            ${[
              { k: 'today', label: 'Studied today', tag: 'Today' },
              { k: 'week',  label: 'Last 7 days',   tag: '7 days' },
              { k: 'all',   label: 'All time',      tag: 'Total' }
            ].map(c => `
              <div class="stat-card">
                <div class="stat-label">${c.label}</div>
                <div class="stat-main">
                  <span data-study-total="${c.k}" class="stat-value">0s</span>
                  <span class="badge badge-accent">${c.tag}</span>
                </div>
              </div>
            `).join('')}
          </div>

          <div class="card card-pad stack-md">
            <div class="row-between" style="flex-wrap:wrap;gap:16px;">
              <div class="min-w-0 stack-xs">
                <div class="row-sm">
                  <span data-study-live="dot" class="status-dot"></span>
                  <span data-study-live="status" style="font-size:11.5px;font-weight:600;text-transform:uppercase;letter-spacing:0.06em;color:var(--text-muted);"></span>
                </div>
                <div data-study-live="subject" class="card-title-serif truncate"></div>
              </div>
              <div class="row-wrap" style="gap:12px;">
                <span data-study-live="clock" class="font-display tabular-nums" style="font-size:38px;line-height:1;letter-spacing:-0.03em;">00:00</span>
                <div class="row-wrap">
                  <button type="button" onclick="${link ? 'toggleTimerStartPause()' : 'quickStartStudy()'}" data-study-live="btn" class="btn btn-primary">Start</button>
                  <button type="button" onclick="finishStudySession()" class="btn btn-ok">Finish</button>
                  <button type="button" onclick="${link ? 'toggleFocusMode(true)' : `showToast('Pick a subject below first')`}" class="btn btn-secondary">Focus mode</button>
                  ${pipButtonHtml('btn btn-ghost btn-sm')}
                </div>
              </div>
            </div>
            <div class="row-wrap" style="padding-top:12px;border-top:1px solid var(--border-subtle);">
              <span style="font-size:12px;color:var(--text-muted);margin-right:4px;">Timer style:</span>
              <div class="segmented">
                ${modes.map(p => `
                  <button type="button" onclick="setStudyTimerMode('${p.id}')" class="segmented-btn ${timerState.mode === p.id ? 'active' : ''}">${p.label}</button>
                `).join('')}
              </div>
            </div>
          </div>

          ${studyPlanCardHtml()}

          <div class="grid-studies">
            <div class="stack-md">
              ${subjects.length === 0 ? `
                <div class="card-dashed empty-state">
                  ${emptyArt()}
                  <div class="empty-state-title">No subjects yet</div>
                  <p class="empty-state-sub">Add a subject like Mathematics or Literature. You can break it into topics whenever you like.</p>
                  <button type="button" onclick="openSubjectModal()" class="btn btn-primary btn-sm" style="margin-top:6px;">Add your first subject</button>
                </div>
              ` : `
                <div class="grid-2">
                  ${subjects.map(s => {
                    const isActive = !!(link && link.subject.id === s.id);
                    const sel = studyUI.topicSel[s.id] && s.topics.some(t => t.id === studyUI.topicSel[s.id]) ? studyUI.topicSel[s.id] : '';
                    const todaySecs = studySecondsToday(s.id);
                    const goalPct = s.dailyGoalMins ? Math.min(100, (todaySecs / (s.dailyGoalMins * 60)) * 100) : 0;
                    return `
                      <div class="card card-pad lift stack-sm ${isActive ? 'card-active' : ''}">
                        <div class="row-between">
                          <div class="row min-w-0">
                            <span class="dot dot-lg" style="background:${s.color}"></span>
                            <h3 class="card-title truncate">${escapeHtml(s.name)}</h3>
                          </div>
                          <div class="row-sm shrink-0">
                            <button type="button" onclick="openStudyHabitModal('${s.id}')" title="Link to a daily habit" class="btn-icon-sm">
                              <svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M13.19 8.688a4.5 4.5 0 011.242 7.244l-4.5 4.5a4.5 4.5 0 01-6.364-6.364l1.757-1.757m13.35-.622l1.757-1.757a4.5 4.5 0 00-6.364-6.364l-4.5 4.5a4.5 4.5 0 001.242 7.244"/></svg>
                            </button>
                            <button type="button" onclick="openSubjectModal('${s.id}')" title="Edit subject" class="btn-icon-sm">
                              <svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M16.862 4.487l1.687-1.688a1.875 1.875 0 112.652 2.652L6.832 19.82a4.5 4.5 0 01-1.897 1.13l-2.685.8.8-2.685a4.5 4.5 0 011.13-1.897L16.863 4.487z"/></svg>
                            </button>
                            <button type="button" onclick="confirmDeleteSubject('${s.id}')" title="Delete subject" class="btn-icon-sm btn-icon-danger">
                              <svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>
                            </button>
                          </div>
                        </div>

                        <div class="row-between" style="font-size:12px;color:var(--text-muted);">
                          <span>Today <strong data-study-subj-today="${s.id}" class="tabular-nums" style="color:var(--text);">0s</strong>${s.dailyGoalMins ? ` / ${s.dailyGoalMins}m` : ''}</span>
                          <span>Total <strong data-study-subj-total="${s.id}" class="tabular-nums" style="color:var(--text);">0s</strong></span>
                        </div>
                        ${s.dailyGoalMins ? `
                          <div class="progress progress-sm">
                            <div data-study-bar="${s.id}" class="progress-fill" style="width:${goalPct}%;background:${s.color}"></div>
                          </div>` : ''}

                        <div class="row-sm">
                          <select onchange="studyUI.topicSel['${s.id}'] = this.value" class="field-select field-sm flex-1 min-w-0">
                            <option value="">Any topic</option>
                            ${s.topics.map(t => `<option value="${t.id}" ${sel === t.id ? 'selected' : ''}>${escapeHtml(t.name)}</option>`).join('')}
                          </select>
                          <button type="button" onclick="startStudy('${s.id}', studyUI.topicSel['${s.id}'] || '', false)" class="btn btn-primary btn-sm">Start</button>
                          <button type="button" onclick="startStudy('${s.id}', studyUI.topicSel['${s.id}'] || '', true)" title="Start in Focus Mode" class="btn btn-secondary btn-sm" aria-label="Start in Focus Mode">
                            <svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M3.75 3.75v4.5m0-4.5h4.5m-4.5 0L9 9M3.75 20.25v-4.5m0 4.5h4.5m-4.5 0L9 15M20.25 3.75h-4.5m4.5 0v4.5m0-4.5L15 9m5.25 11.25h-4.5m4.5 0v-4.5m0 4.5L15 15"/></svg>
                          </button>
                        </div>

                        ${s.topics.length ? `
                          <div class="stack-xs">
                            ${s.topics.map(t => `
                              <div class="inset-box row-between" style="padding:6px 10px;font-size:12px;">
                                <button type="button" onclick="startStudy('${s.id}', '${t.id}', false)" class="truncate text-left" style="color:var(--text-secondary);" title="Start this topic">▸ ${escapeHtml(t.name)}</button>
                                <span class="row-sm shrink-0">
                                  <span data-study-topic="${s.id}|${t.id}" class="tabular-nums text-muted">0s</span>
                                  <button type="button" onclick="deleteStudyTopic('${s.id}', '${t.id}')" title="Remove topic" class="btn-icon-sm btn-icon-danger" style="width:20px;height:20px;font-size:11px;">✕</button>
                                </span>
                              </div>
                            `).join('')}
                          </div>` : ''}

                        <form onsubmit="addStudyTopic(event, '${s.id}')" class="row-sm">
                          <input id="topic-input-${s.id}" type="text" maxlength="60" placeholder="Add a topic (optional)" class="field field-sm flex-1 min-w-0" />
                          <button type="submit" class="btn btn-soft btn-sm">+ Add</button>
                        </form>
                      </div>
                    `;
                  }).join('')}
                </div>
              `}
            </div>

            <div class="stack-md">
              <div class="card card-pad stack-sm">
                <div class="row-between">
                  <div>
                    <h2 class="card-title">Linked habits</h2>
                    <p class="card-sub">Auto-checked by study time</p>
                  </div>
                  <button type="button" onclick="openStudyHabitModal()" class="btn btn-soft btn-xs">+ Link</button>
                </div>
                ${linkedHabits.length === 0 ? `
                  <p class="field-hint">Connect a daily habit and it ticks itself off once you reach your study target.</p>
                ` : linkedHabits.map(h => {
                  const sub = h.studyLink.subjectId === 'all' ? 'All subjects' : (getStudySubject(h.studyLink.subjectId) || {}).name || 'Subject';
                  return `
                    <div class="stack-xs">
                      <div class="row-between" style="font-size:12.5px;">
                        <span class="truncate" style="font-weight:500;">${escapeHtml(h.name)} <span class="text-muted">· ${escapeHtml(sub)}</span></span>
                        <span class="row-sm shrink-0">
                          <span data-study-habit="${h.id}" class="text-accent tabular-nums" style="font-weight:600;"></span>
                          <button type="button" onclick="unlinkStudyHabit('${h.id}')" title="Unlink" class="btn-icon-sm btn-icon-danger" style="width:20px;height:20px;font-size:11px;">✕</button>
                        </span>
                      </div>
                      <div class="progress progress-sm"><div data-study-habit-bar="${h.id}" class="progress-fill" style="width:0%"></div></div>
                    </div>`;
                }).join('')}
              </div>

              <div class="card card-pad">
                <h2 class="card-title" style="margin-bottom:14px;">Last 7 days</h2>
                <div class="mini-bars">
                  ${dayTotals.map(x => `
                    <div class="mini-bar-col" title="${formatReadableDate(x.d)}: ${fmtStudyTime(x.secs)}">
                      <div class="mini-bar-fill ${x.secs ? 'active' : ''}" style="height:${Math.max(5, Math.round((x.secs / maxDay) * 100))}%"></div>
                      <span class="mini-bar-lbl">${new Date(x.d + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'narrow' })}</span>
                    </div>
                  `).join('')}
                </div>
              </div>

              <div class="card card-pad stack-sm">
                <h2 class="card-title">Recent sessions</h2>
                ${recentLogs.length === 0 ? `<p class="field-hint">No sessions recorded yet.</p>` : `
                  <div class="stack-sm">
                    ${recentLogs.map(l => {
                      const s = getStudySubject(l.subjectId);
                      return `
                        <div class="row-between" style="font-size:12.5px;">
                          <div class="min-w-0">
                            <div class="row-sm" style="font-weight:500;">
                              <span class="dot dot-sm" style="background:${s ? s.color : 'var(--border-strong)'}"></span>
                              <span class="truncate">${escapeHtml(studyLabel(s, l.topicId))}</span>
                            </div>
                            <div class="text-muted" style="font-size:11px;">${formatReadableDate(l.date)} · ${escapeHtml(l.startTime || '')}</div>
                          </div>
                          <div class="row-sm shrink-0">
                            <span class="text-accent tabular-nums" style="font-weight:600;">${fmtStudyTime(l.seconds)}</span>
                            <button type="button" onclick="deleteStudyLog('${l.id}')" title="Delete entry" class="btn-icon-sm btn-icon-danger" style="width:20px;height:20px;font-size:11px;">✕</button>
                          </div>
                        </div>`;
                    }).join('')}
                  </div>`}
              </div>
            </div>
          </div>

          ${studyInsightsHtml()}
        </div>
      `;
    }

    // =========================================================================
    // 3E. EXTRAS CORE: SETTINGS, CELEBRATIONS, ACHIEVEMENTS, LEVELS, NOTIFICATIONS
    // =========================================================================
    const CARD = 'card';


    function shiftDateKey(key, n) {
      const d = new Date(key + 'T12:00:00');
      d.setDate(d.getDate() + n);
      return formatDateKey(d);
    }

    function emptyArt() {
      return `<svg viewBox="0 0 120 76" style="height:60px;color:var(--accent);opacity:0.82;margin:0 auto;" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <circle cx="60" cy="38" r="15" fill="currentColor" fill-opacity="0.1"/>
        <ellipse cx="60" cy="39" rx="34" ry="9" transform="rotate(-16 60 39)"/>
        <circle cx="96" cy="16" r="1.8" fill="currentColor" stroke="none" opacity="0.5"/>
        <circle cx="24" cy="24" r="1.5" fill="currentColor" stroke="none" opacity="0.4"/>
      </svg>`;
    }

    // ---- Celebrations (confetti) ----
    let lastPointer = null;
    document.addEventListener('pointerdown', e => { lastPointer = { x: e.clientX, y: e.clientY, t: Date.now() }; }, true);

    function celebrate(big) {
      if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      const fresh = lastPointer && Date.now() - lastPointer.t < 4000;
      const x = fresh ? lastPointer.x : window.innerWidth / 2;
      const y = fresh ? lastPointer.y : window.innerHeight * 0.3;
      const colors = ['#245848', '#6EB39B', '#C06440', '#3B6D8C', '#C27B38', '#E2DBD0', '#66B98F'];
      const n = big ? 46 : 18;
      for (let i = 0; i < n; i++) {
        const el = document.createElement('i');
        el.className = 'confetti-bit';
        const ang = Math.random() * Math.PI * 2;
        const dist = (big ? 150 : 80) + Math.random() * (big ? 200 : 100);
        el.style.cssText = `left:${x}px;top:${y}px;background:${colors[i % colors.length]};--dx:${Math.cos(ang) * dist}px;--dy:${Math.sin(ang) * dist - 40}px;--rot:${Math.random() * 720 - 360}deg;animation-duration:${800 + Math.random() * 600}ms`;
        document.body.appendChild(el);
        setTimeout(() => el.remove(), 1600);
      }
    }

    function habitCelebrate(dateKey) {
      const all = state.habits.length > 0 && state.habits.every(h => h.completedDates.includes(dateKey));
      celebrate(all);
      if (all) showToast('🌟 Every habit done — beautiful day!');
    }

    function celebrateGoal(g) {
      celebrate(true);
      showToast(`🎯 Goal completed: ${g.title}`);
    }

    // ---- Daily targets, rings ----
    function getStudyGoalMins() {
      const planned = getPlan(getTodayKey()).reduce((a, p) => a + p.mins, 0);
      if (planned > 0) return { mins: planned, source: 'from today\u2019s plan' };
      const sum = state.studies.subjects.reduce((a, s) => a + (s.dailyGoalMins || 0), 0);
      if (sum > 0) return { mins: sum, source: 'from subject goals' };
      return { mins: state.settings.studyGoalMins, source: 'daily target' };
    }

    function openTargetsModal() {
      const st = state.settings;
      const notifySupported = 'Notification' in window;
      openModal(`
        <div class="modal-body">
          <h3 class="modal-title">Daily targets &amp; preferences</h3>
          <form onsubmit="saveTargets(event)" class="stack-md">
            <div class="grid-3" style="gap:10px;">
              ${[
                { id: 'tg-study', label: 'Study (min)', v: st.studyGoalMins, max: 900 },
                { id: 'tg-focus', label: 'Focus (min)', v: st.focusGoalMins, max: 900 },
                { id: 'tg-water', label: 'Water (glasses)', v: st.waterGoal, max: 20 }
              ].map(f => `
                <div>
                  <label class="field-label" for="${f.id}">${f.label}</label>
                  <input id="${f.id}" type="number" min="1" max="${f.max}" value="${f.v}" class="field tabular-nums" />
                </div>`).join('')}
            </div>
            <p class="field-hint">Your study ring follows today&rsquo;s plan first, then subject goals, then this default target.</p>
            <label class="checkbox-row" style="${notifySupported ? '' : 'opacity:0.55;'}">
              <input id="tg-notify" type="checkbox" ${st.notify && notifySupported ? 'checked' : ''} ${notifySupported ? '' : 'disabled'} onchange="toggleNotifyPref(this)" />
              <span><strong>Notify me when a timer ends</strong><br><span class="field-hint">${notifySupported ? 'Your browser will ask permission once.' : 'Not supported in this browser.'}</span></span>
            </label>
            <label class="checkbox-row">
              <input id="tg-autopip" type="checkbox" ${st.autoPip !== false ? 'checked' : ''} />
              <span><strong>Pop out mini timer when switching tabs</strong><br><span class="field-hint">Active only while a timer is running. The Mini timer button always works.</span></span>
            </label>
            <div class="inset-border row-between">
              <div class="min-w-0">
                <div class="card-title" style="font-size:13px;">AI Tutor (Gemini API)</div>
                <div class="field-hint">${getGeminiApiKey() ? 'Key saved · ' + escapeHtml(getAiModelLabel(getAiPrefs().model)) : 'Add a free Gemini API key to ask doubts'}</div>
              </div>
              <button type="button" onclick="openAiSettingsModal()" class="btn btn-primary btn-sm shrink-0">Configure</button>
            </div>
            <div class="modal-actions">
              <button type="button" onclick="closeModal()" class="btn btn-ghost">Cancel</button>
              <button type="submit" class="btn btn-primary">Save</button>
            </div>
          </form>
        </div>
      `);
    }

    async function toggleNotifyPref(box) {
      if (!box.checked) return;
      try {
        const res = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
        if (res !== 'granted') {
          box.checked = false;
          showToast('Notifications are blocked — the in-app chime will still play');
        }
      } catch (e) {
        box.checked = false;
        showToast('Notifications are not available here');
      }
    }

    function saveTargets(e) {
      e.preventDefault();
      const num = (id, min, max, def) => Math.max(min, Math.min(max, parseInt(document.getElementById(id).value, 10) || def));
      state.settings.studyGoalMins = num('tg-study', 10, 900, 120);
      state.settings.focusGoalMins = num('tg-focus', 10, 900, 60);
      state.settings.waterGoal = num('tg-water', 1, 20, 8);
      state.settings.notify = !!document.getElementById('tg-notify')?.checked;
      state.settings.autoPip = !!document.getElementById('tg-autopip')?.checked;
      pipSyncSession();
      saveState();
      closeModal();
      showToast('Targets saved');
      renderCurrentView();
    }

    // ---- Notifications ----
    let titleFlashTimer = null;
    function flashTitle(msg) {
      if (!document.hidden) return;
      const original = document.title.replace(/^🔔 /, '');
      document.title = '🔔 ' + msg;
      clearTimeout(titleFlashTimer);
      const restore = () => { if (!document.hidden) { document.title = original; document.removeEventListener('visibilitychange', restore); } };
      document.addEventListener('visibilitychange', restore);
    }

    function notifyUser(title, body) {
      flashTitle(title);
      if (!state.settings.notify || !('Notification' in window) || Notification.permission !== 'granted') return;
      try {
        if (navigator.serviceWorker && navigator.serviceWorker.controller) {
          navigator.serviceWorker.ready.then(r => r.showNotification(title, { body, icon: 'icon-192.png', tag: 'saturn-timer' }));
        } else {
          new Notification(title, { body, tag: 'saturn-timer' });
        }
      } catch (e) { /* ignore */ }
    }

    // ---- Install (PWA) ----
    let deferredInstall = null;
    window.addEventListener('beforeinstallprompt', e => {
      e.preventDefault();
      deferredInstall = e;
      document.getElementById('install-btn')?.classList.remove('hidden');
    });
    window.addEventListener('appinstalled', () => {
      deferredInstall = null;
      document.getElementById('install-btn')?.classList.add('hidden');
      showToast('Installed — find it on your home screen');
    });
    function installApp() {
      if (!deferredInstall) return;
      deferredInstall.prompt();
      deferredInstall.userChoice.finally(() => {
        deferredInstall = null;
        document.getElementById('install-btn')?.classList.add('hidden');
      });
    }

    // ---- Level & XP ----
    const LEVEL_NAMES = ['Stardust', 'Comet', 'Asteroid', 'Moon', 'Planet', 'Gas Giant', 'Ringed Giant', 'Star', 'Nebula', 'Galaxy'];

    function computeXP() {
      const studyMin = Math.floor(studySecondsSum(() => true) / 60);
      const otherFocus = (state.focusSessions || []).filter(s => s.linkedType !== 'subject').reduce((a, s) => a + (s.durationMinutes || 0), 0);
      const habitDone = state.habits.reduce((a, h) => a + h.completedDates.length, 0);
      const goalsDone = state.goals.filter(g => g.status === 'completed').length;
      const tasksDone = state.todos.filter(t => t.done).length;
      return studyMin + otherFocus + habitDone * 2 + goalsDone * 50 + tasksDone * 3 + state.wellness.workouts.length * 5;
    }

    function computeLevel() {
      const xp = computeXP();
      const level = Math.floor(Math.sqrt(xp / 40)) + 1;
      const base = 40 * Math.pow(level - 1, 2);
      const next = 40 * Math.pow(level, 2);
      return {
        xp, level,
        name: LEVEL_NAMES[Math.min(level - 1, LEVEL_NAMES.length - 1)],
        pct: Math.max(0, Math.min(100, Math.round(((xp - base) / (next - base)) * 100))),
        toNext: next - xp
      };
    }

    function sidebarLevelHtml() {
      const lv = computeLevel();
      return `
        <div class="sidebar-xp-wrap">
          <div class="row-between" style="font-size:10.5px;color:var(--text-muted);">
            <span>Lv ${lv.level} · ${lv.name}</span>
            <span class="tabular-nums">${lv.xp} XP</span>
          </div>
          <div class="sidebar-xp"><div class="sidebar-xp-fill" style="width:${lv.pct}%"></div></div>
        </div>`;
    }

    // ---- Streaks ----
    function getStudyStreaks() {
      const byDay = {};
      state.studies.logs.forEach(l => { byDay[l.date] = (byDay[l.date] || 0) + (l.seconds || 0); });
      const has = k => (byDay[k] || 0) >= 60;
      let cur = 0;
      const c = new Date();
      if (!has(formatDateKey(c))) c.setDate(c.getDate() - 1);
      while (has(formatDateKey(c))) { cur++; c.setDate(c.getDate() - 1); }
      const days = Object.keys(byDay).filter(has).sort();
      let best = 0, run = 0, prev = null;
      days.forEach(d => {
        run = prev && shiftDateKey(prev, 1) === d ? run + 1 : 1;
        best = Math.max(best, run);
        prev = d;
      });
      return { current: cur, best: Math.max(best, cur), byDay };
    }

    // ---- Achievements ----
    function achievementStats() {
      const m = computeMetrics();
      const totalStudy = studySecondsSum(() => true);
      let longest = 0;
      state.studies.logs.forEach(l => { longest = Math.max(longest, l.seconds || 0); });
      (state.focusSessions || []).forEach(s => { longest = Math.max(longest, (s.durationMinutes || 0) * 60); });
      let perfect = false;
      if (state.habits.length >= 3) {
        const dates = new Set();
        state.habits.forEach(h => h.completedDates.forEach(d => dates.add(d)));
        perfect = [...dates].some(d => state.habits.every(h => h.completedDates.includes(d)));
      }
      return {
        habitStreak: m.overallStreak,
        totalStudy,
        weekStudy: studySecondsWeek(),
        longest,
        studyStreak: getStudyStreaks().best,
        perfect,
        goalsDone: state.goals.filter(g => g.status === 'completed').length,
        journal: state.journal.length,
        tasksDone: state.todos.filter(t => t.done).length,
        workouts: state.wellness.workouts.length,
        waterHit: Object.keys(state.wellness.water).some(d => state.wellness.water[d] >= state.settings.waterGoal)
      };
    }

    const ACHIEVEMENTS = [
      { id: 'study1h',   icon: '📖', name: 'First Hour',    desc: 'Study 1 hour in total',         test: s => s.totalStudy >= 3600 },
      { id: 'study10h',  icon: '📚', name: 'Bookworm',      desc: 'Study 10 hours in total',       test: s => s.totalStudy >= 36000 },
      { id: 'study50h',  icon: '🎓', name: 'Scholar',       desc: 'Study 50 hours in total',       test: s => s.totalStudy >= 180000 },
      { id: 'study100h', icon: '🧠', name: 'Master',        desc: 'Study 100 hours in total',      test: s => s.totalStudy >= 360000 },
      { id: 'week10h',   icon: '⚡', name: 'Power Week',    desc: '10 hours of study in 7 days',   test: s => s.weekStudy >= 36000 },
      { id: 'session50', icon: '⏱️', name: 'Deep Diver',    desc: 'A single 50-minute session',    test: s => s.longest >= 3000 },
      { id: 'sstreak7',  icon: '🌠', name: 'Study Streak',  desc: 'Study 7 days in a row',         test: s => s.studyStreak >= 7 },
      { id: 'tasks10',   icon: '✅', name: 'Doer',          desc: 'Finish 10 to-dos',              test: s => s.tasksDone >= 10 },
      { id: 'goal1',     icon: '🎯', name: 'Goal Getter',   desc: 'Complete a goal',               test: s => s.goalsDone >= 1 },
      { id: 'streak3',   icon: '🔥', name: 'Warming Up',    desc: '3-day habit streak',            test: s => s.habitStreak >= 3 },
      { id: 'streak7',   icon: '🏅', name: 'Week Warrior',  desc: '7-day habit streak',            test: s => s.habitStreak >= 7 },
      { id: 'streak30',  icon: '🏆', name: 'Unstoppable',   desc: '30-day habit streak',           test: s => s.habitStreak >= 30 },
      { id: 'perfect',   icon: '🌟', name: 'Perfect Day',   desc: 'Complete every habit in a day', test: s => s.perfect },
      { id: 'journal7',  icon: '📝', name: 'Reflective',    desc: 'Write 7 journal entries',       test: s => s.journal >= 7 },
      { id: 'move5',     icon: '💪', name: 'On the Move',   desc: 'Log 5 workouts',                test: s => s.workouts >= 5 },
      { id: 'water',     icon: '💧', name: 'Hydrated',      desc: 'Reach your water goal',         test: s => s.waterHit }
    ];

    function checkAchievements() {
      const stats = achievementStats();
      const first = !state.achievements;
      if (first) state.achievements = { unlocked: {} };
      const fresh = [];
      ACHIEVEMENTS.forEach(a => {
        if (!state.achievements.unlocked[a.id] && a.test(stats)) {
          state.achievements.unlocked[a.id] = getTodayKey();
          fresh.push(a);
        }
      });
      if (fresh.length || first) saveState();
      if (fresh.length && !first) {
        celebrate(true);
        showToast(`🏆 Achievement unlocked: ${fresh.map(a => a.name).join(', ')}`);
      }
    }

    // ---- After-render animations (rings + count-up numbers) ----
    function afterViewRender() {
      updatePipButtons();
      const reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
      document.querySelectorAll('[data-ring]').forEach(el => {
        const c = parseFloat(el.dataset.circ);
        const target = c * (1 - parseFloat(el.dataset.ring) / 100);
        if (reduce) { el.style.strokeDashoffset = target; return; }
        requestAnimationFrame(() => requestAnimationFrame(() => { el.style.strokeDashoffset = target; }));
      });
      document.querySelectorAll('[data-countup]').forEach(el => {
        const end = parseFloat(el.dataset.countup);
        const suffix = el.dataset.suffix || '';
        if (reduce || !isFinite(end) || end <= 0) { el.textContent = Math.round(end || 0) + suffix; return; }
        const t0 = performance.now();
        const step = now => {
          const p = Math.min(1, (now - t0) / 900);
          el.textContent = Math.round(end * (1 - Math.pow(1 - p, 3))) + suffix;
          if (p < 1) requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      });
    }

    // ---- Timer: timestamp-based ticking (robust in background tabs) ----
    function timerTick() {
      if (!timerState.isRunning) return;
      const now = Date.now();
      if (!timerState.lastTickTs) timerState.lastTickTs = now - 1000;
      let delta = Math.floor((now - timerState.lastTickTs + 150) / 1000);
      if (delta < 1) return;
      if (delta > 300) { delta = 300; timerState.lastTickTs = now; }
      else timerState.lastTickTs += delta * 1000;

      if (timerState.mode === 'stopwatch') {
        recordStudyTick(delta);
        timerState.elapsedSeconds += delta;
      } else {
        const eff = Math.min(delta, Math.max(0, timerState.remainingSeconds));
        recordStudyTick(eff);
        timerState.remainingSeconds -= delta;
        timerState.elapsedSeconds += eff;
        if (timerState.remainingSeconds <= 0) {
          timerState.remainingSeconds = 0;
          completeFocusSession(false);
          return;
        }
      }
      updateTimerDOM();
    }
    document.addEventListener('visibilitychange', () => { if (!document.hidden && timerState.isRunning) timerTick(); });

    // ---- Keyboard shortcuts ----
    function quickStartStudy() {
      if (timerState.isRunning) { showToast('Already running — press P to pause'); return; }
      const last = state.studies.last;
      let sid = last && getStudySubject(last.subjectId) ? last.subjectId : (state.studies.subjects[0] || {}).id;
      if (!sid) { switchTab('studies'); showToast('Add a subject first, then press S to start'); return; }
      if (activeTab !== 'studies') switchTab('studies');
      startStudy(sid, last && last.subjectId === sid ? last.topicId : '', false);
    }

    function openShortcutsModal() {
      const rows = [
        ['S', 'Start studying (last subject)'],
        ['P', 'Pause or resume the timer'],
        ['F', 'Open distraction-free Focus Mode'],
        ['M', 'Open floating mini timer'],
        ['A', 'Toggle AI Tutor drawer'],
        ['1 – 0', 'Jump between tabs in sidebar order'],
        ['?', 'Show keyboard shortcuts'],
        ['Esc', 'Close Focus Mode, drawer, or dialog']
      ];
      openModal(`
        <div class="modal-body">
          <h3 class="modal-title">Keyboard shortcuts</h3>
          <div>
            ${rows.map(r => `<div class="shortcut-row"><span style="color:var(--text-secondary);">${r[1]}</span><kbd class="kbd">${r[0]}</kbd></div>`).join('')}
          </div>
          <div class="modal-actions">
            <button type="button" onclick="closeModal()" class="btn btn-primary">Got it</button>
          </div>
        </div>
      `);
    }

    document.addEventListener('keydown', (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : '';
      if (isPasscodeGateLocked() || document.getElementById('welcome-overlay')) return;
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || (e.target && e.target.isContentEditable)) return;
      const overlay = document.getElementById('modal-overlay');
      const modalOpen = overlay && !overlay.classList.contains('hidden');
      if (e.key === 'Escape') { if (modalOpen && !timerState.focusModeOpen) closeModal(); else if (aiDrawerOpen) toggleAiDrawer(false); return; }
      if (modalOpen) return;
      const k = e.key.toLowerCase();
      if (e.key === '?') { e.preventDefault(); openShortcutsModal(); }
      else if (k === 's') { e.preventDefault(); quickStartStudy(); }
      else if (k === 'p') { e.preventDefault(); toggleTimerStartPause(); }
      else if (k === 'm') { e.preventDefault(); togglePip(); }
      else if (k === 'a') { e.preventDefault(); toggleAiDrawer(); }
      else if (/^[0-9]$/.test(e.key)) {
        const item = NAV_ITEMS[e.key === '0' ? 9 : Number(e.key) - 1];
        if (item) switchTab(item.id);
      }
    });

    function cleanupSubjectRefs(subjectId) {
      Object.keys(state.studyPlan).forEach(d => {
        state.studyPlan[d] = state.studyPlan[d].filter(p => p.subjectId !== subjectId);
        if (!state.studyPlan[d].length) delete state.studyPlan[d];
      });
      state.todos.forEach(t => { if (t.subjectId === subjectId) t.subjectId = ''; });
      if (state.studies.last && state.studies.last.subjectId === subjectId) delete state.studies.last;
    }

    if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
      window.addEventListener('load', () => { navigator.serviceWorker.register('sw.js').catch(() => {}); });
    }

    // =========================================================================
    // 7D. EXTRA VIEWS: DASHBOARD ADD-ONS, TO-DO, MOVE & NOURISH, STUDY INSIGHTS
    // =========================================================================
    const elById = id => document.getElementById(id);

    // ------------------------------ Dashboard ------------------------------
    function dashboardBannerHtml() {
      const lv = computeLevel();
      const st = getStudyStreaks();
      return `
        <div class="card calm-strip">
          <div class="calm-left">
            <div class="breathe-wrap" aria-hidden="true">
              <div class="breathe-orb"></div>
              <div class="breathe-core"></div>
            </div>
            <div class="min-w-0 flex-1">
              <div class="row-sm">
                <div class="breathe-words" style="min-width:96px;"><span class="bw bw1">Breathe in</span><span class="bw bw2">then begin</span></div>
                <button type="button" onclick="rotateIntention()" class="btn-icon-sm" title="Show another note" aria-label="Show another daily note" style="width:22px;height:22px;">
                  <svg width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0l3.181 3.183a8.25 8.25 0 0013.803-3.7M4.031 9.865a8.25 8.25 0 0113.803-3.7l3.181 3.182m0-4.991v4.99"/></svg>
                </button>
              </div>
              <p id="dash-intention-text" class="calm-quote">${escapeHtml(DAILY_INTENTIONS[intentionIndex])}</p>
            </div>
          </div>
          <div class="calm-right">
            <div class="calm-chip">
              <div class="calm-chip-val">Level ${lv.level} · ${lv.name}</div>
              <div class="calm-chip-sub">${lv.toNext} XP to next</div>
            </div>
            <div class="calm-chip">
              <div class="calm-chip-val">${st.current} day${st.current === 1 ? '' : 's'}</div>
              <div class="calm-chip-sub">Study streak</div>
            </div>
            ${roomChipHtml()}
          </div>
        </div>`;
    }

    function ringHtml(label, pct, sub, color) {
      const r = 34, c = 2 * Math.PI * r;
      const shown = Math.min(100, pct);
      return `
        <div class="ring-item">
          <div class="ring-box ${pct >= 100 ? 'ring-closed' : ''}" style="--ring:${color}">
            <svg viewBox="0 0 80 80" class="ring-svg">
              <circle cx="40" cy="40" r="${r}" fill="none" stroke-width="6.5" class="ring-track" />
              <circle data-ring="${shown}" data-circ="${c}" cx="40" cy="40" r="${r}" fill="none" stroke="${color}" stroke-width="6.5" stroke-linecap="round"
                stroke-dasharray="${c}" stroke-dashoffset="${c}" style="transition: stroke-dashoffset 1s cubic-bezier(.2,.8,.2,1)" />
            </svg>
            <div class="ring-center">
              <span class="ring-pct" data-countup="${Math.round(pct)}" data-suffix="%">${Math.round(pct)}%</span>
            </div>
          </div>
          <div>
            <div style="font-size:12.5px;font-weight:600;">${label}</div>
            <div style="font-size:11px;color:var(--text-muted);">${sub}</div>
          </div>
        </div>`;
    }

    function dashboardRingsHtml() {
      const m = computeMetrics();
      const goal = getStudyGoalMins();
      const studyMins = Math.floor(studySecondsToday('all') / 60);
      const focusGoal = state.settings.focusGoalMins;
      const focusMins = m.focusMinutesToday;
      const habitPct = m.totalHabits ? (m.completedToday / m.totalHabits) * 100 : 0;
      const sourceText = goal.source === 'daily target' ? 'Using your default daily target' : `Target ${goal.source}`;
      return `
        <div class="card card-pad stack-md">
          <div class="row-between">
            <div>
              <h2 class="card-title">Today&rsquo;s progress</h2>
              <p class="card-sub">${sourceText}</p>
            </div>
            <button type="button" onclick="openTargetsModal()" class="btn btn-subtle btn-xs">Edit targets</button>
          </div>
          <div class="grid-3" style="gap:10px;padding:6px 0;">
            ${ringHtml('Study', (studyMins / goal.mins) * 100, `${fmtStudyTime(studyMins * 60)} / ${fmtStudyTime(goal.mins * 60)}`, 'var(--accent)')}
            ${ringHtml('Focus', (focusMins / focusGoal) * 100, `${focusMins}m / ${focusGoal}m`, 'var(--calm)')}
            ${ringHtml('Habits', habitPct, `${m.completedToday} / ${m.totalHabits} done`, 'var(--warm)')}
          </div>
        </div>`;
    }

    function dashboardTasksHtml() {
      const g = todoGroups();
      const list = g.overdue.concat(g.today).concat(g.anytime).slice(0, 5);
      return `
        <div class="card card-pad stack-sm">
          <div class="row-between">
            <h2 class="card-title">Quick to-do</h2>
            <button type="button" onclick="switchTab('tasks')" class="link-btn">View all &rarr;</button>
          </div>
          <form onsubmit="handleAddTodo(event, 'dash')" class="row-sm">
            <input id="dash-todo-text" type="text" maxlength="120" placeholder="Add a quick task&hellip;" class="field field-sm flex-1 min-w-0" />
            <button type="submit" class="btn btn-primary btn-sm">Add</button>
          </form>
          ${list.length === 0 ? `<p class="field-hint text-center" style="padding:18px 0;">Nothing due right now. Enjoy the quiet.</p>` : `<div class="stack-xs">${list.map(t => todoRowHtml(t, true)).join('')}</div>`}
        </div>`;
    }

    function dashboardAchievementsHtml() {
      const lv = computeLevel();
      const unlocked = (state.achievements && state.achievements.unlocked) || {};
      const count = ACHIEVEMENTS.filter(a => unlocked[a.id]).length;
      return `
        <div class="card card-pad stack-md">
          <div class="row-between" style="flex-wrap:wrap;gap:12px;">
            <div>
              <h2 class="card-title">Milestones &amp; badges <span class="text-muted" style="font-weight:400;">· ${count}/${ACHIEVEMENTS.length}</span></h2>
              <p class="card-sub">Level ${lv.level} (${lv.name}) — ${lv.toNext} XP to the next level</p>
            </div>
            <div style="width:100%;max-width:220px;">
              <div class="progress"><div class="progress-fill" style="width:${lv.pct}%"></div></div>
            </div>
          </div>
          <div class="grid-achievements">
            ${ACHIEVEMENTS.map(a => {
              const on = !!unlocked[a.id];
              return `<div title="${a.name} — ${a.desc}${on ? ' (unlocked ' + unlocked[a.id] + ')' : ''}" class="ach-tile ${on ? 'unlocked' : ''}">
                <span class="ach-icon">${a.icon}</span>
                <span class="ach-name">${a.name}</span>
              </div>`;
            }).join('')}
          </div>
        </div>`;
    }

    function dashboardExtrasHtml() {
      return `
        <div class="grid-dash-top">
          ${dashboardRingsHtml()}
          ${dashboardTasksHtml()}
        </div>`;
    }

    // -------------------------------- To-Do --------------------------------
    function todoGroups() {
      const today = getTodayKey();
      const open = state.todos.filter(t => !t.done);
      return {
        overdue: open.filter(t => t.date && t.date < today),
        today: open.filter(t => t.date === today),
        upcoming: open.filter(t => t.date && t.date > today).sort((a, b) => a.date.localeCompare(b.date)),
        anytime: open.filter(t => !t.date),
        done: state.todos.filter(t => t.done).sort((a, b) => (b.doneAt || '').localeCompare(a.doneAt || ''))
      };
    }

    function openTodoCount() {
      const g = todoGroups();
      return g.overdue.length + g.today.length;
    }

    function todoRowHtml(t, compact) {
      const s = t.subjectId ? getStudySubject(t.subjectId) : null;
      const today = getTodayKey();
      const overdue = !t.done && t.date && t.date < today;
      return `
        <div class="todo-row ${compact ? '' : 'todo-row-pad'}">
          <button type="button" onclick="toggleTodo('${t.id}')" aria-label="Toggle task" class="todo-check ${t.done ? 'checked' : ''}">
            ${t.done ? '<svg fill="none" stroke="currentColor" stroke-width="3" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7"/></svg>' : ''}
          </button>
          <div class="flex-1 min-w-0">
            <div class="truncate ${t.done ? 'strike' : ''}" style="font-size:${compact ? '13px' : '13.5px'};">${escapeHtml(t.text)}</div>
            ${compact ? '' : `<div class="row-wrap" style="gap:6px;margin-top:2px;">
              ${s ? `<span class="badge" style="background:${s.color}1C;color:${s.color};">${escapeHtml(s.name)}</span>` : ''}
              ${t.date ? `<span style="font-size:11px;${overdue ? 'color:var(--danger);font-weight:600;' : 'color:var(--text-muted);'}">${overdue ? 'Overdue · ' : ''}${t.date === today ? 'Today' : formatReadableDate(t.date)}</span>` : ''}
            </div>`}
          </div>
          ${compact && s ? `<span class="dot dot-sm" style="background:${s.color}" title="${escapeHtml(s.name)}"></span>` : ''}
          <div class="todo-actions row-sm shrink-0">
            ${s && !t.done ? `<button type="button" onclick="startStudy('${s.id}', '', false)" title="Start studying ${escapeHtml(s.name)}" class="btn btn-soft btn-xs">Study</button>` : ''}
            <button type="button" onclick="deleteTodo('${t.id}')" title="Delete task" class="btn-icon-sm btn-icon-danger" style="width:24px;height:24px;font-size:11px;">✕</button>
          </div>
        </div>`;
    }

    function handleAddTodo(e, src) {
      e.preventDefault();
      const p = src === 'dash' ? 'dash-' : 'task-';
      const text = (elById(p + 'todo-text').value || '').trim();
      if (!text) return;
      const sid = elById(p + 'todo-subj') ? elById(p + 'todo-subj').value : '';
      const dueSel = elById(p + 'todo-due') ? elById(p + 'todo-due').value : 'today';
      const due = dueSel === 'today' ? getTodayKey() : dueSel === 'tomorrow' ? shiftDateKey(getTodayKey(), 1) : '';
      state.todos.unshift({ id: newStudyId('td'), text: text.slice(0, 120), subjectId: sid || '', date: due, done: false, createdAt: getTodayKey() });
      saveState();
      renderCurrentView();
    }

    function toggleTodo(id) {
      const t = state.todos.find(x => x.id === id);
      if (!t) return;
      t.done = !t.done;
      t.doneAt = t.done ? new Date().toISOString() : '';
      if (t.done) {
        AudioEngine.playUiSound('check');
        const g = todoGroups();
        const clear = g.overdue.length + g.today.length === 0;
        celebrate(clear);
        if (clear) showToast('✅ Today\u2019s list is clear!');
      }
      saveState();
      renderCurrentView();
    }

    function deleteTodo(id) {
      state.todos = state.todos.filter(t => t.id !== id);
      saveState();
      renderCurrentView();
    }

    function clearDoneTodos() {
      state.todos = state.todos.filter(t => !t.done);
      saveState();
      renderCurrentView();
    }

    function renderTasks(container) {
      const g = todoGroups();
      const subjects = state.studies.subjects;
      const section = (title, items, dangerTone) => items.length === 0 ? '' : `
        <div class="card card-pad-sm stack-xs">
          <div class="row-between" style="padding:2px 8px 4px;">
            <h2 style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:${dangerTone ? 'var(--danger)' : 'var(--text-muted)'};">${title}</h2>
            <span class="badge badge-muted">${items.length}</span>
          </div>
          ${items.map(t => todoRowHtml(t, false)).join('')}
        </div>`;
      const hasAny = state.todos.length > 0;
      container.innerHTML = `
        <div class="view-section view-narrow">
          <div class="page-header">
            <div>
              <h1 class="page-title">To-Do</h1>
              <p class="page-subtitle">Keep tasks simple. Link one to a subject to jump straight into studying.</p>
            </div>
          </div>

          <form onsubmit="handleAddTodo(event, 'task')" class="card card-pad-sm row-wrap" style="gap:8px;">
            <input id="task-todo-text" type="text" maxlength="120" placeholder="What needs to get done?" class="field flex-1" style="min-width:190px;" />
            <select id="task-todo-subj" class="field-select field-auto field-sm" style="height:39px;">
              <option value="">No subject</option>
              ${subjects.map(s => `<option value="${s.id}">${escapeHtml(s.name)}</option>`).join('')}
            </select>
            <select id="task-todo-due" class="field-select field-auto field-sm" style="height:39px;">
              <option value="today">Today</option>
              <option value="tomorrow">Tomorrow</option>
              <option value="anytime">Anytime</option>
            </select>
            <button type="submit" class="btn btn-primary">Add task</button>
          </form>

          ${!hasAny ? `
            <div class="card-dashed empty-state">
              ${emptyArt()}
              <div class="empty-state-title">Your list is clear</div>
              <p class="empty-state-sub">Jot down one small thing to tackle today.</p>
            </div>` : ''}

          ${section('Overdue', g.overdue, true)}
          ${section('Today', g.today)}
          ${section('Anytime', g.anytime)}
          ${section('Upcoming', g.upcoming)}
          ${g.done.length ? `
            <div class="card card-pad-sm stack-xs">
              <div class="row-between" style="padding:2px 8px 4px;">
                <h2 style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:var(--text-muted);">Completed</h2>
                <button type="button" onclick="clearDoneTodos()" class="btn btn-ghost btn-xs text-danger">Clear</button>
              </div>
              ${g.done.slice(0, 8).map(t => todoRowHtml(t, false)).join('')}
            </div>` : ''}
        </div>`;
    }

    // ---------------------------- Move & Nourish ----------------------------
    const WORKOUT_TYPES = [['🚶', 'Walk'], ['🏃', 'Run'], ['🏋️', 'Gym'], ['🧘', 'Yoga'], ['🚴', 'Cycling'], ['⚽', 'Sports'], ['🤸', 'Stretching'], ['✨', 'Other']];
    const MEAL_TYPES = [['🍳', 'Breakfast'], ['🍛', 'Lunch'], ['🍎', 'Snack'], ['🍲', 'Dinner']];

    function waterToday() { return state.wellness.water[getTodayKey()] || 0; }

    function setWater(n) {
      const goal = state.settings.waterGoal;
      const cur = waterToday();
      const next = Math.max(0, Math.min(20, n === cur ? n - 1 : n));
      state.wellness.water[getTodayKey()] = next;
      if (cur < goal && next >= goal) { celebrate(true); showToast('💧 Water goal reached!'); }
      else if (next > cur) AudioEngine.playUiSound('check');
      saveState();
      renderCurrentView();
    }

    function handleAddWorkout(e) {
      e.preventDefault();
      const mins = Math.max(1, Math.min(600, parseInt(elById('wk-mins').value, 10) || 0));
      if (!mins) return;
      state.wellness.workouts.unshift({ id: newStudyId('wk'), date: getTodayKey(), type: elById('wk-type').value, mins, note: (elById('wk-note').value || '').trim().slice(0, 80) });
      saveState();
      celebrate(false);
      renderCurrentView();
    }

    function handleAddMeal(e) {
      e.preventDefault();
      const desc = (elById('ml-desc').value || '').trim();
      if (!desc) return;
      const kcal = Math.max(0, Math.min(5000, parseInt(elById('ml-kcal').value, 10) || 0));
      state.wellness.meals.unshift({ id: newStudyId('ml'), date: getTodayKey(), meal: elById('ml-type').value, desc: desc.slice(0, 100), kcal });
      saveState();
      renderCurrentView();
    }

    function deleteWellness(kind, id) {
      state.wellness[kind] = state.wellness[kind].filter(x => x.id !== id);
      saveState();
      renderCurrentView();
    }

    function renderWellness(container) {
      const today = getTodayKey();
      const goal = state.settings.waterGoal;
      const water = waterToday();
      const wks = state.wellness.workouts.filter(w => w.date === today);
      const meals = state.wellness.meals.filter(m => m.date === today);
      const wkMins = wks.reduce((a, w) => a + w.mins, 0);
      const kcal = meals.reduce((a, m) => a + (m.kcal || 0), 0);
      const week = getPastDateKeys(7);
      const maxMin = Math.max(30, ...week.map(d => state.wellness.workouts.filter(w => w.date === d).reduce((a, w) => a + w.mins, 0)));
      container.innerHTML = `
        <div class="view-section">
          <div class="page-header">
            <div>
              <h1 class="page-title">Move &amp; Nourish</h1>
              <p class="page-subtitle">Water, movement, and meals — taking care of your body makes studying easier.</p>
            </div>
            <button type="button" onclick="openTargetsModal()" class="btn btn-secondary btn-sm">Water goal: ${goal} glasses</button>
          </div>

          <div class="grid-3">
            <div class="stat-card"><div class="stat-label">Water today</div><div class="stat-main"><span class="stat-value">${water} <span class="stat-unit">/ ${goal}</span></span></div></div>
            <div class="stat-card"><div class="stat-label">Movement today</div><div class="stat-main"><span class="stat-value">${wkMins} <span class="stat-unit">min</span></span></div></div>
            <div class="stat-card"><div class="stat-label">Meals logged</div><div class="stat-main"><span class="stat-value">${meals.length}${kcal ? ` <span class="stat-unit">· ${kcal} kcal</span>` : ''}</span></div></div>
          </div>

          <div class="grid-2">
            <div class="card card-pad stack-md">
              <h2 class="card-title">Water intake</h2>
              <div class="row-wrap" style="gap:8px;">
                ${Array.from({ length: Math.max(goal, water) }, (_, i) => `
                  <button type="button" onclick="setWater(${i + 1})" aria-label="Glass ${i + 1}" class="water-glass ${i < water ? 'filled' : ''}">
                    <span class="water-fill"></span>
                  </button>`).join('')}
              </div>
              <p class="field-hint">Tap a glass to fill up to it. Tap the last filled glass to undo.</p>
            </div>

            <div class="card card-pad stack-md">
              <h2 class="card-title">Movement</h2>
              <form onsubmit="handleAddWorkout(event)" class="row-wrap" style="gap:8px;">
                <select id="wk-type" class="field-select field-sm" style="width:130px;">${WORKOUT_TYPES.map(t => `<option value="${t[1]}">${t[0]} ${t[1]}</option>`).join('')}</select>
                <input id="wk-mins" type="number" min="1" max="600" placeholder="Min" required class="field field-sm" style="width:78px;" />
                <input id="wk-note" type="text" maxlength="80" placeholder="Short note" class="field field-sm flex-1" style="min-width:110px;" />
                <button type="submit" class="btn btn-primary btn-sm">Log</button>
              </form>
              ${wks.length === 0 ? '<p class="field-hint">Nothing logged yet today. Even a 10-minute walk counts.</p>' : `<div class="stack-xs">${wks.map(w => {
                const em = (WORKOUT_TYPES.find(t => t[1] === w.type) || ['✨'])[0];
                return `<div class="inset-box row-between" style="font-size:13px;"><span>${em} ${escapeHtml(w.type)}${w.note ? `<span class="text-muted"> · ${escapeHtml(w.note)}</span>` : ''}</span><span class="row-sm"><strong class="tabular-nums">${w.mins}m</strong><button type="button" onclick="deleteWellness('workouts','${w.id}')" class="btn-icon-sm btn-icon-danger" style="width:22px;height:22px;font-size:11px;">✕</button></span></div>`;
              }).join('')}</div>`}
            </div>

            <div class="card card-pad stack-md">
              <h2 class="card-title">Meals</h2>
              <form onsubmit="handleAddMeal(event)" class="row-wrap" style="gap:8px;">
                <select id="ml-type" class="field-select field-sm" style="width:126px;">${MEAL_TYPES.map(t => `<option value="${t[1]}">${t[0]} ${t[1]}</option>`).join('')}</select>
                <input id="ml-desc" type="text" maxlength="100" placeholder="What did you eat?" required class="field field-sm flex-1" style="min-width:120px;" />
                <input id="ml-kcal" type="number" min="0" max="5000" placeholder="kcal" class="field field-sm" style="width:76px;" />
                <button type="submit" class="btn btn-primary btn-sm">Log</button>
              </form>
              ${meals.length === 0 ? '<p class="field-hint">No meals logged yet today.</p>' : `<div class="stack-xs">${meals.map(m => {
                const em = (MEAL_TYPES.find(t => t[1] === m.meal) || ['🍽️'])[0];
                return `<div class="inset-box row-between" style="font-size:13px;"><span class="truncate">${em} <strong>${escapeHtml(m.meal)}</strong><span class="text-muted"> · ${escapeHtml(m.desc)}</span></span><span class="row-sm shrink-0">${m.kcal ? `<span class="text-muted tabular-nums" style="font-size:12px;">${m.kcal} kcal</span>` : ''}<button type="button" onclick="deleteWellness('meals','${m.id}')" class="btn-icon-sm btn-icon-danger" style="width:22px;height:22px;font-size:11px;">✕</button></span></div>`;
              }).join('')}</div>`}
            </div>

            <div class="card card-pad stack-md">
              <h2 class="card-title">Last 7 days</h2>
              <div class="mini-bars">
                ${week.map(d => {
                  const mins = state.wellness.workouts.filter(w => w.date === d).reduce((a, w) => a + w.mins, 0);
                  const wat = state.wellness.water[d] || 0;
                  return `<div class="mini-bar-col" title="${formatReadableDate(d)} · ${mins} min · ${wat} glasses">
                    <div class="mini-bar-pair">
                      <div class="mini-bar-fill ${mins ? 'active' : ''}" style="height:${Math.max(4, Math.round((mins / maxMin) * 100))}%"></div>
                      <div class="mini-bar-fill ${wat ? 'calm' : ''}" style="height:${Math.max(4, Math.round((wat / Math.max(goal, 1)) * 100))}%"></div>
                    </div>
                    <span class="mini-bar-lbl">${new Date(d + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'narrow' })}</span>
                  </div>`;
                }).join('')}
              </div>
              <div class="row" style="font-size:11.5px;color:var(--text-muted);gap:16px;">
                <span class="row-sm"><span class="dot dot-sm" style="background:var(--accent);"></span>Movement</span>
                <span class="row-sm"><span class="dot dot-sm" style="background:var(--calm);"></span>Water</span>
              </div>
            </div>
          </div>
        </div>`;
    }

    // ------------------------ Studies: plan, heatmap, report ------------------------
    studyUI.planOffset = 0;

    function studySecondsOn(dateKey, subjectId) {
      return studySecondsSum(l => l.date === dateKey && (!subjectId || subjectId === 'all' || l.subjectId === subjectId));
    }

    function getPlan(dateKey) { return state.studyPlan[dateKey] || []; }

    function shiftPlanDate(delta) {
      studyUI.planOffset = Math.max(-7, Math.min(14, (studyUI.planOffset || 0) + delta));
      renderCurrentView();
    }

    function studyPlanDate() { return shiftDateKey(getTodayKey(), studyUI.planOffset || 0); }

    function openPlanModal() {
      const subjects = state.studies.subjects;
      if (!subjects.length) { showToast('Add a subject first'); return; }
      const date = studyPlanDate();
      openModal(`
        <div class="modal-body">
          <h3 class="modal-title">Plan a study block</h3>
          <p class="modal-sub">${formatReadableDate(date)} · adding the same subject updates it.</p>
          <form onsubmit="savePlanItem(event)" class="stack-md">
            <div>
              <label class="field-label" for="pl-subject">Subject</label>
              <select id="pl-subject" class="field-select">
                ${subjects.map(s => `<option value="${s.id}">${escapeHtml(s.name)}</option>`).join('')}
              </select>
            </div>
            <div class="grid-2">
              <div>
                <label class="field-label" for="pl-mins">Minutes</label>
                <input id="pl-mins" type="number" min="5" max="720" value="45" required class="field tabular-nums" />
              </div>
              <div>
                <label class="field-label" for="pl-time">Start time (optional)</label>
                <input id="pl-time" type="time" class="field" />
              </div>
            </div>
            <div class="modal-actions">
              <button type="button" onclick="closeModal()" class="btn btn-ghost">Cancel</button>
              <button type="submit" class="btn btn-primary">Add block</button>
            </div>
          </form>
        </div>
      `);
    }

    function savePlanItem(e) {
      e.preventDefault();
      const date = studyPlanDate();
      const subjectId = elById('pl-subject').value;
      const mins = Math.max(5, Math.min(720, parseInt(elById('pl-mins').value, 10) || 45));
      const time = elById('pl-time').value || '';
      const list = (state.studyPlan[date] = state.studyPlan[date] || []);
      const existing = list.find(p => p.subjectId === subjectId);
      if (existing) { existing.mins = mins; existing.time = time; }
      else list.push({ id: newStudyId('pl'), subjectId, mins, time });
      saveState();
      closeModal();
      renderCurrentView();
    }

    function deletePlanItem(date, id) {
      state.studyPlan[date] = getPlan(date).filter(p => p.id !== id);
      if (!state.studyPlan[date].length) delete state.studyPlan[date];
      saveState();
      renderCurrentView();
    }

    function copyPlanFromPrev() {
      const date = studyPlanDate();
      const prev = getPlan(shiftDateKey(date, -1));
      if (!prev.length) { showToast('Nothing planned on the previous day'); return; }
      const list = (state.studyPlan[date] = state.studyPlan[date] || []);
      prev.forEach(p => { if (getStudySubject(p.subjectId) && !list.some(x => x.subjectId === p.subjectId)) list.push({ id: newStudyId('pl'), subjectId: p.subjectId, mins: p.mins, time: p.time || '' }); });
      saveState();
      renderCurrentView();
    }

    function fmtClock(t) {
      if (!t) return 'Anytime';
      const [h, m] = t.split(':').map(Number);
      return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
    }

    function studyPlanCardHtml() {
      const off = studyUI.planOffset || 0;
      const today = getTodayKey();
      const date = studyPlanDate();
      const items = getPlan(date).filter(p => getStudySubject(p.subjectId)).slice().sort((a, b) => (a.time || '99:99').localeCompare(b.time || '99:99'));
      const planned = items.reduce((a, p) => a + p.mins, 0);
      const actual = items.reduce((a, p) => a + studySecondsOn(date, p.subjectId), 0);
      const label = off === 0 ? 'Today' : off === 1 ? 'Tomorrow' : off === -1 ? 'Yesterday' : formatReadableDate(date);
      return `
        <div class="card card-pad stack-md">
          <div class="row-between" style="flex-wrap:wrap;gap:12px;">
            <div class="row-sm">
              <button type="button" onclick="shiftPlanDate(-1)" class="btn-icon-sm" aria-label="Previous day">&lsaquo;</button>
              <div class="text-center" style="min-width:116px;">
                <h2 class="card-title">Study plan</h2>
                <div style="font-size:11.5px;color:var(--text-muted);">${label}</div>
              </div>
              <button type="button" onclick="shiftPlanDate(1)" class="btn-icon-sm" aria-label="Next day">&rsaquo;</button>
            </div>
            <div class="row-sm">
              <button type="button" onclick="copyPlanFromPrev()" class="btn btn-secondary btn-sm">Copy previous day</button>
              <button type="button" onclick="openPlanModal()" class="btn btn-primary btn-sm">+ Add block</button>
            </div>
          </div>
          ${items.length === 0 ? `<p class="field-hint text-center" style="padding:10px 0;">Nothing planned for ${label.toLowerCase()}. Add a block to compare planned vs actual time.</p>` : `
            <div data-plan-total="${date}|${planned}" class="stack-xs">
              <div class="row-between" style="font-size:12px;">
                <span class="text-muted">Planned ${fmtStudyTime(planned * 60)}</span>
                <span class="tabular-nums" style="font-weight:600;"><span class="t-actual">${fmtStudyTime(actual)}</span> studied</span>
              </div>
              <div class="progress progress-lg"><div class="t-bar progress-fill" style="width:${Math.min(100, (actual / (planned * 60)) * 100)}%"></div></div>
            </div>
            <div class="stack-xs">
              ${items.map(p => {
                const s = getStudySubject(p.subjectId);
                const act = studySecondsOn(date, p.subjectId);
                return `
                  <div data-plan-row="${date}|${p.subjectId}|${p.mins}" class="inset-box row" style="gap:12px;">
                    <div class="text-muted tabular-nums shrink-0" style="width:68px;font-size:11.5px;font-weight:600;">${fmtClock(p.time)}</div>
                    <div class="flex-1 min-w-0 stack-xs">
                      <div class="row-between" style="font-size:12.5px;">
                        <span class="row-sm min-w-0" style="font-weight:500;"><span class="dot dot-sm" style="background:${s.color}"></span><span class="truncate">${escapeHtml(s.name)}</span></span>
                        <span class="tabular-nums text-muted shrink-0"><strong class="p-actual" style="color:var(--text);">${fmtStudyTime(act)}</strong> / ${p.mins}m</span>
                      </div>
                      <div class="progress progress-sm"><div class="p-bar progress-fill" style="width:${Math.min(100, (act / (p.mins * 60)) * 100)}%;background:${s.color}"></div></div>
                    </div>
                    ${date === today ? `<button type="button" onclick="startStudy('${s.id}', '', false)" class="btn btn-soft btn-xs">Start</button>` : ''}
                    <button type="button" onclick="deletePlanItem('${date}', '${p.id}')" title="Remove" class="btn-icon-sm btn-icon-danger" style="width:22px;height:22px;font-size:11px;">✕</button>
                  </div>`;
              }).join('')}
            </div>`}
        </div>`;
    }

    function updatePlanLiveDOM() {
      if (activeTab !== 'studies') return;
      document.querySelectorAll('[data-plan-row]').forEach(row => {
        const [date, sid, mins] = row.dataset.planRow.split('|');
        const act = studySecondsOn(date, sid);
        const a = row.querySelector('.p-actual'); const b = row.querySelector('.p-bar');
        if (a) a.textContent = fmtStudyTime(act);
        if (b) b.style.width = Math.min(100, (act / (Number(mins) * 60)) * 100) + '%';
      });
      document.querySelectorAll('[data-plan-total]').forEach(box => {
        const [date, planned] = box.dataset.planTotal.split('|');
        const actual = getPlan(date).reduce((a, p) => a + studySecondsOn(date, p.subjectId), 0);
        const a = box.querySelector('.t-actual'); const b = box.querySelector('.t-bar');
        if (a) a.textContent = fmtStudyTime(actual);
        if (b) b.style.width = Math.min(100, (actual / (Number(planned) * 60)) * 100) + '%';
      });
    }

    function studyHeatmapHtml() {
      const st = getStudyStreaks();
      const weeks = 20;
      const end = new Date(); end.setHours(12, 0, 0, 0);
      const start = new Date(end);
      start.setDate(start.getDate() - ((weeks - 1) * 7 + end.getDay()));
      const todayKey = formatDateKey(end);
      const cells = [];
      for (const d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
        const key = formatDateKey(d);
        const mins = (st.byDay[key] || 0) / 60;
        const lvl = mins <= 0 ? 0 : mins < 30 ? 1 : mins < 60 ? 2 : mins < 120 ? 3 : 4;
        cells.push(`<i class="hm hm-${lvl} ${key === todayKey ? 'hm-today' : ''}" title="${d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}: ${mins > 0 ? fmtStudyTime(mins * 60) : 'no study'}"></i>`);
      }
      return `
        <div class="card card-pad stack-md">
          <div class="row-between" style="flex-wrap:wrap;gap:10px;">
            <div>
              <h2 class="card-title">Study heatmap</h2>
              <p class="card-sub">Last ${weeks} weeks — darker squares mean more study time</p>
            </div>
            <div class="row-sm">
              <span class="badge badge-warm">${st.current}-day streak</span>
              <span class="badge badge-muted">Best ${st.best}</span>
            </div>
          </div>
          <div class="hm-scroll"><div class="hm-grid">${cells.join('')}</div></div>
          <div class="row-sm" style="font-size:11px;color:var(--text-muted);">Less <i class="hm hm-0"></i><i class="hm hm-1"></i><i class="hm hm-2"></i><i class="hm hm-3"></i><i class="hm hm-4"></i> More</div>
        </div>`;
    }

    function logHour(l) {
      if (Number.isInteger(l.hour)) return l.hour;
      const m = /(\d{1,2}):(\d{2})\s*(AM|PM)?/i.exec(l.startTime || '');
      if (!m) return null;
      let h = parseInt(m[1], 10);
      if (m[3]) { h = h % 12; if (m[3].toUpperCase() === 'PM') h += 12; }
      return h % 24;
    }

    function hourLabel(h) {
      const f = x => `${(x % 24) % 12 || 12}${(x % 24) < 12 ? 'am' : 'pm'}`;
      return `${f(h)}–${f(h + 1)}`;
    }

    function getFocusStreakDays() {
      const days = new Set(state.focusSessions.map(s => s.date));
      let n = 0;
      const c = new Date();
      if (!days.has(formatDateKey(c))) c.setDate(c.getDate() - 1);
      while (days.has(formatDateKey(c))) { n++; c.setDate(c.getDate() - 1); }
      return n;
    }

    function weeklyReportHtml() {
      const days = getPastDateKeys(7);
      const prevDays = getPastDateKeys(14).slice(0, 7);
      const set = new Set(days), pset = new Set(prevDays);
      const logs = state.studies.logs.filter(l => set.has(l.date));
      const total = logs.reduce((a, l) => a + l.seconds, 0);
      const prevTotal = state.studies.logs.filter(l => pset.has(l.date)).reduce((a, l) => a + l.seconds, 0);
      const bySubj = {};
      logs.forEach(l => { bySubj[l.subjectId] = (bySubj[l.subjectId] || 0) + l.seconds; });
      const entries = Object.entries(bySubj).filter(([id]) => getStudySubject(id)).sort((a, b) => b[1] - a[1]);
      const r = 38, C = 2 * Math.PI * r;
      let acc = 0;
      const segs = entries.map(([id, secs]) => {
        const len = (secs / total) * C;
        const seg = `<circle cx="50" cy="50" r="${r}" fill="none" stroke="${getStudySubject(id).color}" stroke-width="12" stroke-dasharray="${Math.max(0, len - 1.5)} ${C - Math.max(0, len - 1.5)}" stroke-dashoffset="${-acc}" />`;
        acc += len;
        return seg;
      }).join('');
      const dayTotals = days.map(d => ({ d, s: studySecondsSum(l => l.date === d) }));
      const bestDay = dayTotals.reduce((a, b) => (b.s > a.s ? b : a), { d: '', s: 0 });
      const hours = {};
      logs.forEach(l => { const h = logHour(l); if (h !== null) hours[h] = (hours[h] || 0) + l.seconds; });
      const bestHourEntry = Object.entries(hours).sort((a, b) => b[1] - a[1])[0];
      const diff = prevTotal > 0 ? Math.round(((total - prevTotal) / prevTotal) * 100) : null;
      const stat = (label, value) => `<div class="inset-box"><div style="font-size:10.5px;text-transform:uppercase;letter-spacing:0.05em;color:var(--text-muted);">${label}</div><div style="font-size:13.5px;font-weight:600;margin-top:2px;">${value}</div></div>`;
      return `
        <div class="card card-pad stack-md">
          <div>
            <h2 class="card-title">Weekly summary</h2>
            <p class="card-sub">Last 7 days${diff !== null ? ` · <span style="color:${diff >= 0 ? 'var(--ok-ink)' : 'var(--danger)'};font-weight:600;">${diff >= 0 ? '▲' : '▼'} ${Math.abs(diff)}% vs week before</span>` : ''}</p>
          </div>
          <div class="row-lg">
            <div class="ring-box-lg" style="position:relative;">
              <svg viewBox="0 0 100 100" class="ring-svg"><circle cx="50" cy="50" r="${r}" fill="none" stroke-width="12" class="ring-track" />${segs}</svg>
              <div class="ring-center"><span class="tabular-nums" style="font-size:15px;font-weight:700;">${fmtStudyTime(total)}</span><span style="font-size:10px;color:var(--text-muted);">studied</span></div>
            </div>
            <div class="flex-1 min-w-0 stack-xs">
              ${entries.length === 0 ? '<p class="field-hint">Study this week to see your subject breakdown.</p>' : entries.slice(0, 5).map(([id, secs]) => `
                <div class="row-between" style="font-size:12px;"><span class="row-sm min-w-0"><span class="dot dot-sm" style="background:${getStudySubject(id).color}"></span><span class="truncate">${escapeHtml(getStudySubject(id).name)}</span></span><span class="tabular-nums text-muted shrink-0">${fmtStudyTime(secs)}</span></div>`).join('')}
            </div>
          </div>
          <div class="grid-2" style="gap:8px;">
            ${stat('Best day', bestDay.s > 0 ? `${new Date(bestDay.d + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'long' })} · ${fmtStudyTime(bestDay.s)}` : '—')}
            ${stat('Best hour', bestHourEntry ? hourLabel(Number(bestHourEntry[0])) : '—')}
            ${stat('Daily avg', fmtStudyTime(total / 7))}
            ${stat('Focus streak', `${getFocusStreakDays()} day${getFocusStreakDays() === 1 ? '' : 's'}`)}
          </div>
        </div>`;
    }

    function studyInsightsHtml() {
      return `<div class="grid-insights">${studyHeatmapHtml()}${weeklyReportHtml()}</div>`;
    }

    // ------------------------------ Backup import ------------------------------
    function normalizeExtras(raw, base) {
      if (raw.settings && typeof raw.settings === 'object' && !Array.isArray(raw.settings)) base.settings = { ...base.settings, ...raw.settings };
      const subjectIds = new Set(base.studies.subjects.map(s => s.id));
      if (raw.studyPlan && typeof raw.studyPlan === 'object' && !Array.isArray(raw.studyPlan)) {
        Object.keys(raw.studyPlan).forEach(d => {
          if (!Array.isArray(raw.studyPlan[d])) return;
          const items = raw.studyPlan[d].filter(p => p && subjectIds.has(String(p.subjectId))).map((p, i) => ({
            id: String(p.id || `pl_imp_${i}`), subjectId: String(p.subjectId),
            mins: Math.max(1, Math.min(720, parseInt(p.mins, 10) || 30)), time: typeof p.time === 'string' ? p.time : ''
          }));
          if (items.length) base.studyPlan[d] = items;
        });
      }
      if (Array.isArray(raw.todos)) {
        base.todos = raw.todos.filter(t => t && t.text).map((t, i) => ({
          id: String(t.id || `td_imp_${i}`), text: String(t.text).slice(0, 120),
          subjectId: subjectIds.has(String(t.subjectId)) ? String(t.subjectId) : '',
          date: typeof t.date === 'string' ? t.date : '', done: !!t.done,
          doneAt: typeof t.doneAt === 'string' ? t.doneAt : '', createdAt: typeof t.createdAt === 'string' ? t.createdAt : ''
        }));
      }
      if (raw.wellness && typeof raw.wellness === 'object') {
        const w = raw.wellness;
        base.wellness.workouts = (Array.isArray(w.workouts) ? w.workouts : []).filter(x => x && x.date).map((x, i) => ({
          id: String(x.id || `wk_imp_${i}`), date: String(x.date), type: String(x.type || 'Other'),
          mins: Math.max(1, parseInt(x.mins, 10) || 1), note: typeof x.note === 'string' ? x.note : ''
        }));
        base.wellness.meals = (Array.isArray(w.meals) ? w.meals : []).filter(x => x && x.date).map((x, i) => ({
          id: String(x.id || `ml_imp_${i}`), date: String(x.date), meal: String(x.meal || 'Snack'),
          desc: String(x.desc || ''), kcal: Math.max(0, parseInt(x.kcal, 10) || 0)
        }));
        if (w.water && typeof w.water === 'object' && !Array.isArray(w.water)) {
          Object.keys(w.water).forEach(d => { base.wellness.water[d] = Math.max(0, Math.min(20, parseInt(w.water[d], 10) || 0)); });
        }
      }
      if (raw.achievements && raw.achievements.unlocked && typeof raw.achievements.unlocked === 'object') {
        base.achievements = { unlocked: { ...raw.achievements.unlocked } };
      }
      ensureExtras(base);
    }

    // =========================================================================
    // 3F. PICTURE-IN-PICTURE MINI TIMER (only while a timer / focus session is active)
    // =========================================================================
    const pipState = { win: null, video: null, canvas: null, kind: null, tickId: null, auto: false };

    function pipSupported() {
      if (window.documentPictureInPicture) return true;
      const canStream = typeof HTMLCanvasElement !== 'undefined' && !!HTMLCanvasElement.prototype.captureStream;
      const videoPip = !!document.pictureInPictureEnabled && typeof HTMLVideoElement !== 'undefined' && !!HTMLVideoElement.prototype.requestPictureInPicture;
      const safariPip = typeof HTMLVideoElement !== 'undefined' && 'webkitSetPresentationMode' in HTMLVideoElement.prototype;
      return canStream && (videoPip || safariPip);
    }

    function pipIsOpen() { return !!pipState.kind; }

    // The mini timer is only for a real session: timer running, paused with progress, or Focus Mode open.
    function pipTimerActive() {
      return timerState.isRunning || timerState.elapsedSeconds > 0 || timerState.focusModeOpen;
    }

    function pipButtonHtml(cls) {
      if (!pipSupported()) return '';
      return `<button type="button" data-pip-btn onclick="togglePip()" title="Floating mini timer (M)" class="${cls}">⧉ <span data-pip-label>Mini timer</span></button>`;
    }

    function pipSnapshot() {
      const stopwatch = timerState.mode === 'stopwatch';
      const onBreak = !stopwatch && timerState.phase === 'break';
      const secs = stopwatch ? timerState.elapsedSeconds : timerState.remainingSeconds;
      const link = getLinkedInfo();
      const pct = stopwatch || !timerState.totalSeconds ? 0 : 1 - timerState.remainingSeconds / timerState.totalSeconds;
      return {
        clock: formatTimerClock(secs),
        label: stopwatch ? 'Stopwatch' : onBreak ? 'Break' : 'Focus',
        sub: (timerState.taskNote || '').trim() || link.linkedName || 'Deep focus',
        running: timerState.isRunning,
        onBreak,
        pct: Math.max(0, Math.min(1, pct)),
        recording: !!(timerState.isRunning && parseStudyLink() && isStudyFocusPhase())
      };
    }

    async function openDocPip() {
      const win = await window.documentPictureInPicture.requestWindow({ width: 320, height: 214 });
      pipState.win = win;
      pipState.kind = 'doc';
      const doc = win.document;
      doc.title = 'Saturn · Timer';
      doc.head.innerHTML = `<meta name="viewport" content="width=device-width, initial-scale=1" /><style>
        * { box-sizing: border-box; margin: 0; }
        html, body { height: 100%; }
        body { background: #131311; color: #F2EDE4; font-family: 'DM Sans', system-ui, -apple-system, 'Segoe UI', sans-serif;
          display: flex; align-items: center; justify-content: center;
          background-image: radial-gradient(260px 150px at 70% -10%, rgba(110,179,155,.22), transparent 70%); }
        .wrap { width: 100%; padding: 14px 16px; display: flex; flex-direction: column; gap: 9px; text-align: center; }
        .label { font-size: 10px; letter-spacing: .22em; text-transform: uppercase; font-weight: 600; color: #8CCAB4; display: flex; align-items: center; justify-content: center; gap: 7px; }
        .label.break { color: #9ABED6; }
        .dot { width: 7px; height: 7px; border-radius: 9px; background: #6EB39B; animation: pulse 1.6s ease-in-out infinite; display: none; }
        .dot.on { display: inline-block; }
        @keyframes pulse { 50% { opacity: .35; } }
        .clock { font-family: 'Newsreader', Georgia, serif; font-size: 54px; font-weight: 500; letter-spacing: -.02em; font-variant-numeric: tabular-nums; line-height: 1.05; }
        .sub { font-size: 12px; color: #9A9389; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .bar { height: 4px; border-radius: 9px; background: rgba(255,255,255,.09); overflow: hidden; }
        .bar > i { display: block; height: 100%; width: 0; background: #6EB39B; border-radius: 9px; transition: width .6s ease; }
        .bar.break > i { background: #7BA5C2; }
        .row { display: flex; gap: 8px; justify-content: center; margin-top: 2px; }
        button { font: inherit; font-size: 12px; font-weight: 600; padding: 8px 16px; border-radius: 11px; border: 1px solid rgba(255,255,255,.12); background: rgba(255,255,255,.07); color: #f3ead8; cursor: pointer; }
        button:hover { background: rgba(255,255,255,.13); }
        button.primary { background: #6EB39B; border-color: #6EB39B; color: #0E1B16; min-width: 96px; }
        button.primary:hover { background: #83C2AC; }
      </style>`;
      doc.body.innerHTML = `
        <div class="wrap">
          <div class="label" id="pp-label-wrap"><span class="dot" id="pp-dot"></span><span id="pp-label">Focus</span></div>
          <div class="clock" id="pp-clock">00:00</div>
          <div class="sub" id="pp-sub"></div>
          <div class="bar" id="pp-bar"><i id="pp-fill"></i></div>
          <div class="row">
            <button class="primary" id="pp-toggle" type="button">Pause</button>
            <button id="pp-finish" type="button">Finish</button>
          </div>
        </div>`;
      doc.getElementById('pp-toggle').addEventListener('click', () => toggleTimerStartPause());
      doc.getElementById('pp-finish').addEventListener('click', () => pipFinish());
      win.addEventListener('pagehide', pipCleanup);
      // The PiP window is always visible, so its timers aren't throttled like the background tab's.
      pipState.tickId = win.setInterval(() => { if (timerState.isRunning) timerTick(); updatePipUI(); }, 1000);
    }

    function pipFinish() {
      if (timerState.elapsedSeconds < 5) resetTimer();
      else completeFocusSession(true);
    }

    function drawPipCanvas(s) {
      const c = pipState.canvas;
      if (!c) return;
      const ctx = c.getContext && c.getContext('2d');
      if (!ctx) return;
      s = s || pipSnapshot();
      const W = c.width, H = c.height;
      const g = ctx.createLinearGradient(0, 0, W, H);
      g.addColorStop(0, '#131311'); g.addColorStop(1, '#1B2D26');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      ctx.textAlign = 'center';
      ctx.fillStyle = s.onBreak ? '#9ABED6' : '#8CCAB4';
      ctx.font = '600 20px Inter, system-ui, sans-serif';
      ctx.fillText((s.label + (s.running ? '' : ' · paused')).toUpperCase(), W / 2, 52);
      ctx.fillStyle = '#F2EDE4';
      ctx.font = '500 110px Georgia, serif';
      ctx.fillText(s.clock, W / 2, 158);
      ctx.fillStyle = '#9A9389';
      ctx.font = '400 22px Inter, system-ui, sans-serif';
      ctx.fillText(String(s.sub).slice(0, 34), W / 2, 204);
      ctx.fillStyle = 'rgba(255,255,255,0.1)'; ctx.fillRect(40, 236, W - 80, 8);
      ctx.fillStyle = s.onBreak ? '#7BA5C2' : '#6EB39B'; ctx.fillRect(40, 236, (W - 80) * s.pct, 8);
    }

    async function openVideoPip() {
      const canvas = document.createElement('canvas');
      canvas.width = 480; canvas.height = 270;
      const video = document.createElement('video');
      video.muted = true;
      video.setAttribute('playsinline', '');
      video.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;opacity:0;pointer-events:none;';
      document.body.appendChild(video);
      pipState.canvas = canvas; pipState.video = video;
      drawPipCanvas();
      video.srcObject = canvas.captureStream(5);
      await video.play();
      if (video.requestPictureInPicture) await video.requestPictureInPicture();
      else video.webkitSetPresentationMode('picture-in-picture');
      pipState.kind = 'video';
      video.addEventListener('leavepictureinpicture', pipCleanup);
      video.addEventListener('webkitpresentationmodechanged', () => { if (video.webkitPresentationMode !== 'picture-in-picture') pipCleanup(); });
      try {
        navigator.mediaSession.setActionHandler('play', () => { if (!timerState.isRunning) startTimer(); });
        navigator.mediaSession.setActionHandler('pause', () => { if (timerState.isRunning) pauseTimer(); });
      } catch (e) { /* not supported */ }
    }

    async function openPip(auto) {
      if (pipIsOpen()) return true;
      if (!pipSupported()) {
        if (!auto) showToast('Picture-in-Picture isn\u2019t supported in this browser');
        return false;
      }
      if (!pipTimerActive()) {
        if (!auto) showToast('Start the timer first — the mini timer is for focus sessions');
        return false;
      }
      try {
        if (window.documentPictureInPicture) {
          try { await openDocPip(); }
          catch (err) {
            pipCleanup();
            if (auto) throw err;
            await openVideoPip();
          }
        } else {
          await openVideoPip();
        }
        pipState.auto = !!auto;
        updatePipUI();
        return true;
      } catch (e) {
        pipCleanup();
        if (!auto) showToast('Couldn\u2019t open the mini timer — your browser blocked it');
        return false;
      }
    }

    function pipCleanup() {
      const had = pipState.kind || pipState.win || pipState.video;
      if (pipState.tickId && pipState.win) { try { pipState.win.clearInterval(pipState.tickId); } catch (e) { /* ignore */ } }
      pipState.tickId = null;
      if (pipState.video) {
        try { if (document.pictureInPictureElement === pipState.video) document.exitPictureInPicture(); } catch (e) { /* ignore */ }
        try { pipState.video.srcObject = null; pipState.video.remove(); } catch (e) { /* ignore */ }
        try { navigator.mediaSession.setActionHandler('play', null); navigator.mediaSession.setActionHandler('pause', null); } catch (e) { /* ignore */ }
      }
      pipState.win = null; pipState.video = null; pipState.canvas = null; pipState.kind = null; pipState.auto = false;
      if (had) updatePipButtons();
    }

    function closePip() {
      const w = pipState.win;
      if (w) { try { w.close(); } catch (e) { /* ignore */ } }
      pipCleanup();
    }

    function togglePip() {
      if (pipIsOpen()) closePip();
      else openPip(false);
    }

    function updatePipButtons() {
      const supported = pipSupported();
      document.querySelectorAll('[data-pip-btn]').forEach(btn => {
        if (btn.id === 'pip-overlay-btn') btn.classList.toggle('hidden', !supported);
        const lab = btn.querySelector('[data-pip-label]');
        const txt = pipIsOpen() ? 'Close mini timer' : 'Mini timer';
        if (lab && lab.textContent !== txt) lab.textContent = txt;
      });
    }

    function updatePipUI() {
      updatePipButtons();
      if (!pipIsOpen()) return;
      const s = pipSnapshot();
      if (pipState.kind === 'doc') {
        const win = pipState.win;
        if (!win || win.closed) { pipCleanup(); return; }
        const d = win.document;
        const set = (id, txt) => { const el = d.getElementById(id); if (el && el.textContent !== txt) el.textContent = txt; };
        set('pp-clock', s.clock);
        set('pp-label', s.label + (s.running ? '' : ' · paused'));
        set('pp-sub', s.sub);
        set('pp-toggle', s.running ? 'Pause' : 'Resume');
        const lw = d.getElementById('pp-label-wrap'); if (lw) lw.classList.toggle('break', s.onBreak);
        const dot = d.getElementById('pp-dot'); if (dot) dot.classList.toggle('on', s.recording);
        const bar = d.getElementById('pp-bar'); if (bar) bar.classList.toggle('break', s.onBreak);
        const fill = d.getElementById('pp-fill'); if (fill) fill.style.width = (s.pct * 100).toFixed(1) + '%';
      } else if (pipState.kind === 'video') {
        drawPipCanvas(s);
      }
    }

    // Automatic pop-out when you leave the tab. Browsers only allow this through the
    // "enterpictureinpicture" media-session action, and only while a timer is running.
    function pipSyncSession() {
      roomOnTimerChange();
      if (!('mediaSession' in navigator)) return;
      const running = timerState.isRunning;
      try { navigator.mediaSession.playbackState = running ? 'playing' : 'paused'; } catch (e) { /* ignore */ }
      try {
        if (running && typeof MediaMetadata !== 'undefined') {
          const s = pipSnapshot();
          navigator.mediaSession.metadata = new MediaMetadata({ title: `${s.label} · ${s.sub}`, artist: 'Saturn', artwork: [{ src: 'icon-192.png', sizes: '192x192', type: 'image/png' }] });
        }
      } catch (e) { /* ignore */ }
      try {
        const wantAuto = running && state.settings.autoPip !== false && pipSupported();
        navigator.mediaSession.setActionHandler('enterpictureinpicture', wantAuto ? () => openPip(true) : null);
      } catch (e) { /* action not supported in this browser */ }
    }

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        if (timerState.isRunning && state.settings.autoPip !== false && !pipIsOpen()) openPip(true);
      } else if (pipIsOpen() && pipState.auto) {
        closePip();   // auto-opened for the time you were away: put it away when you're back
      }
    });

    // =========================================================================
    // 7E. STUDY-FIRST HOME & STUDY ANALYTICS
    // =========================================================================
    // ---- First-run welcome (new visitors start with a clean, private profile) ----
    function isBlankProfile() {
      return state.habits.length === 0 && state.goals.length === 0 && state.journal.length === 0 &&
        state.studies.subjects.length === 0 && state.todos.length === 0 && state.focusSessions.length === 0 &&
        state.wellness.workouts.length === 0;
    }

    function loadDemoData() {
      state = ensureExtras(generateSampleData());
      saveState();
      showToast('Demo data loaded — clear it any time under Analytics → Data');
      renderCurrentView();
    }

    function welcomeCardHtml() {
      if (!isBlankProfile()) return '';
      return `
        <div class="card card-pad row-between" style="flex-wrap:wrap;gap:18px;">
          <div class="row" style="gap:16px;flex:1 1 280px;min-width:0;">
            <div class="shrink-0">${emptyArt()}</div>
            <div class="stack-xs min-w-0">
              <h2 class="card-title-serif">Welcome to your new study desk</h2>
              <p class="field-hint">Everything you add stays private in this browser unless you turn on cloud sync. Add a subject to begin, or load sample data to explore.</p>
            </div>
          </div>
          <div class="row-wrap">
            <button type="button" onclick="goAddSubject()" class="btn btn-primary btn-sm">+ Add a subject</button>
            <button type="button" onclick="openAddHabitModal()" class="btn btn-secondary btn-sm">+ Add a habit</button>
            <button type="button" onclick="loadDemoData()" class="btn btn-ghost btn-sm">Try sample data</button>
          </div>
        </div>`;
    }

    function resumeStudyFromHome() {
      const last = state.studies.last;
      if (!last || !getStudySubject(last.subjectId)) { switchTab('studies'); return; }
      switchTab('studies');
      startStudy(last.subjectId, last.topicId || '', false);
    }

    function startStudyFromHome(subjectId) {
      switchTab('studies');
      startStudy(subjectId, '', false);
    }

    function goAddSubject() {
      switchTab('studies');
      openSubjectModal();
    }

    function dashboardStudyHeroHtml() {
      const subjects = state.studies.subjects;
      const goal = getStudyGoalMins();
      const todaySecs = studySecondsToday('all');
      const pct = Math.min(100, (todaySecs / (goal.mins * 60)) * 100);
      const st = getStudyStreaks();
      const link = parseStudyLink();
      const last = state.studies.last && getStudySubject(state.studies.last.subjectId) ? state.studies.last : null;
      const plan = getPlan(getTodayKey()).filter(p => getStudySubject(p.subjectId))
        .sort((a, b) => (a.time || '99:99').localeCompare(b.time || '99:99')).slice(0, 3);
      let cta;
      if (link && timerState.isRunning) {
        cta = `<button type="button" onclick="switchTab('studies')" class="btn btn-hero"><span class="status-dot running" style="background:#2B7A57;"></span><span class="truncate">Studying ${escapeHtml(studyLabel(link.subject, link.topic ? link.topic.id : ''))} &rarr;</span></button>`;
      } else if (last) {
        cta = `<button type="button" onclick="resumeStudyFromHome()" class="btn btn-hero"><span class="truncate">Continue ${escapeHtml(studyLabel(getStudySubject(last.subjectId), last.topicId))}</span></button>`;
      } else if (subjects.length) {
        cta = `<button type="button" onclick="switchTab('studies')" class="btn btn-hero">Pick a subject to start &rarr;</button>`;
      } else {
        cta = `<button type="button" onclick="goAddSubject()" class="btn btn-hero">+ Add your first subject</button>`;
      }
      return `
        <div class="hero-card">
          <div class="hero-layout">
            <div class="min-w-0">
              <div class="hero-eyebrow">Today&rsquo;s study</div>
              <div class="hero-metric">
                <span class="hero-number">${fmtStudyTime(todaySecs)}</span>
                <span class="hero-goal">of ${fmtStudyTime(goal.mins * 60)} ${goal.source === 'daily target' ? 'daily goal' : goal.source}</span>
              </div>
              <div class="hero-bar"><div class="hero-bar-fill" style="width:${pct}%"></div></div>
              <div class="hero-stats">
                <span>Streak <strong>${st.current}d</strong></span>
                <span>This week <strong>${fmtStudyTime(studySecondsWeek())}</strong></span>
                <span>Best <strong>${st.best}d</strong></span>
              </div>
              ${cta}
            </div>
            <div class="hero-side">
              ${subjects.length ? `
                <div>
                  <div class="hero-side-label">Quick start</div>
                  <div class="hero-quick-grid">
                    ${subjects.slice(0, 6).map(s => `
                      <button type="button" onclick="startStudyFromHome('${s.id}')" class="hero-subj-btn">
                        <span class="dot" style="background:${s.color};box-shadow:0 0 0 2px rgba(255,255,255,0.28);"></span>
                        <span class="min-w-0">
                          <span class="hero-subj-name truncate">${escapeHtml(s.name)}</span>
                          <span class="hero-subj-meta">${fmtStudyTime(studySecondsToday(s.id))} today</span>
                        </span>
                      </button>`).join('')}
                  </div>
                </div>` : `
                <div class="hero-empty-note">
                  <strong>Your desk is ready</strong>
                  Add the subjects you&rsquo;re studying this week to track daily minutes, topics, and streaks here.
                </div>`}
              ${plan.length ? `
                <div>
                  <div class="hero-side-label">Planned today</div>
                  <div class="stack-xs">
                    ${plan.map(p => {
                      const s = getStudySubject(p.subjectId);
                      const act = studySecondsToday(p.subjectId);
                      return `<div class="hero-plan-row">
                        <div class="hero-plan-meta"><span class="truncate">${fmtClock(p.time)} · ${escapeHtml(s.name)}</span><span class="tabular-nums" style="color:var(--hero-muted);">${fmtStudyTime(act)} / ${p.mins}m</span></div>
                        <div class="hero-plan-bar"><div class="hero-plan-bar-fill" style="width:${Math.min(100, (act / (p.mins * 60)) * 100)}%"></div></div>
                      </div>`;
                    }).join('')}
                  </div>
                </div>` : ''}
            </div>
          </div>
        </div>`;
    }

    function lifeDividerHtml() {
      return `
        <div class="stack-xs">
          <div class="section-divider">
            <h2 class="section-title">Life &amp; routine</h2>
            <div class="section-divider-line"></div>
            <button type="button" onclick="switchTab('habits')" class="link-btn">Open habits &rarr;</button>
          </div>
          <p class="field-hint">Everyday habits, mood, and goals that support your focus and count toward your level.</p>
        </div>`;
    }

    function studyAnalyticsHtml() {
      const days = getPastDateKeys(30);
      const totals = days.map(d => ({ d, s: studySecondsOn(d, 'all') }));
      const max = Math.max(1, ...totals.map(x => x.s));
      const total30 = totals.reduce((a, x) => a + x.s, 0);
      const activeDays = totals.filter(x => x.s >= 60).length;
      const allSecs = studySecondsSum(() => true);
      const subj = state.studies.subjects
        .map(s => ({ s, secs: studySecondsSum(l => l.subjectId === s.id) }))
        .filter(x => x.secs > 0).sort((a, b) => b.secs - a.secs);
      const topics = [];
      state.studies.subjects.forEach(s => s.topics.forEach(t => {
        const secs = studySecondsSum(l => l.subjectId === s.id && l.topicId === t.id);
        if (secs > 0) topics.push({ label: `${s.name} › ${t.name}`, color: s.color, secs });
      }));
      topics.sort((a, b) => b.secs - a.secs);
      const stat = (label, value) => `<div class="stat-card"><div class="stat-label">${label}</div><div class="stat-main"><span class="stat-value">${value}</span></div></div>`;
      const topSubj = subj[0] ? subj[0].secs : 1;
      const topTopic = topics[0] ? topics[0].secs : 1;
      return `
        <div class="stack-md">
          <h2 class="section-title">Study overview</h2>
          <div class="grid-4">
            ${stat('Total studied', fmtStudyTime(allSecs))}
            ${stat('Last 30 days', fmtStudyTime(total30))}
            ${stat('Active days', `${activeDays} <span class="stat-unit">/ 30</span>`)}
            ${stat('Avg active day', fmtStudyTime(activeDays ? total30 / activeDays : 0))}
          </div>
          ${allSecs === 0 ? `<div class="card-dashed empty-state">${emptyArt()}<p class="empty-state-sub">Your study trends appear here once you log a session.</p></div>` : `
          <div class="grid-insights">
            <div class="card card-pad stack-md">
              <h3 class="card-title">Study time · last 30 days</h3>
              <div class="mini-bars mini-bars-lg">
                ${totals.map(x => `<div class="mini-bar-col"><div class="mini-bar-fill ${x.s ? 'active' : ''}" style="height:${Math.max(3, Math.round((x.s / max) * 100))}%" title="${formatReadableDate(x.d)}: ${x.s ? fmtStudyTime(x.s) : 'no study'}"></div></div>`).join('')}
              </div>
              <div class="row-between" style="font-size:11px;color:var(--text-muted);"><span>${formatReadableDate(days[0])}</span><span>Today</span></div>
            </div>
            <div class="card card-pad stack-md">
              <div class="stack-sm">
                <h3 class="card-title">By subject</h3>
                <div class="stack-sm">
                  ${subj.slice(0, 6).map(x => `<div class="stack-xs">
                    <div class="row-between" style="font-size:12px;"><span class="row-sm min-w-0"><span class="dot dot-sm" style="background:${x.s.color}"></span><span class="truncate">${escapeHtml(x.s.name)}</span></span><span class="tabular-nums text-muted shrink-0">${fmtStudyTime(x.secs)}</span></div>
                    <div class="progress progress-sm"><div class="progress-fill" style="width:${(x.secs / topSubj) * 100}%;background:${x.s.color}"></div></div>
                  </div>`).join('')}
                </div>
              </div>
              ${topics.length ? `<div class="stack-sm">
                <h3 class="card-title">Top topics</h3>
                <div class="stack-sm">
                  ${topics.slice(0, 5).map(t => `<div class="stack-xs">
                    <div class="row-between" style="font-size:12px;"><span class="truncate">${escapeHtml(t.label)}</span><span class="tabular-nums text-muted shrink-0">${fmtStudyTime(t.secs)}</span></div>
                    <div class="progress progress-sm"><div class="progress-fill" style="width:${(t.secs / topTopic) * 100}%;background:${t.color}"></div></div>
                  </div>`).join('')}
                </div>
              </div>` : ''}
            </div>
          </div>`}
          <h2 class="section-title" style="padding-top:8px;">Habits, focus &amp; balance</h2>
        </div>`;
    }

