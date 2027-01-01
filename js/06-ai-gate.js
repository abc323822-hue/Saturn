    // =========================================================================
    // 3J. SATURN AI TUTOR (GEMINI API) — FLOATING DRAWER, FULL TAB & SETTINGS
    // =========================================================================
    const AI_API_KEY_STORAGE = 'saturn_gemini_api_key_v1';
    const AI_PREFS_STORAGE = 'saturn_ai_prefs_v1';
    const AI_MODELS = [
      { id: 'gemini-3.8-flash',      label: 'Gemini 3.8 Flash',      desc: 'Latest fast Flash model (recommended)' },
      { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite', desc: 'Ultra-fast & highest free quota' },
      { id: 'gemini-3.6-flash',      label: 'Gemini 3.6 Flash',      desc: 'Stable Flash model for study & tools' },
      { id: 'gemini-flash-latest',   label: 'Gemini Flash Latest',   desc: 'Auto-tracks the newest Flash release' },
      { id: 'gemini-helium',         label: 'Gemini Helium',         desc: 'High-speed frontier intelligence' },
      { id: 'gemini-4-neon',         label: 'Gemini 4 Neon',         desc: 'Strongest reasoning for complex doubts' }
    ];
    const AI_TUTOR_MODES = [
      { id: 'balanced', label: 'Clear Answer',  prompt: 'Give clear, accurate, well-structured explanations tailored to a student.' },
      { id: 'steps',    label: 'Step-by-Step',  prompt: 'Break every solution down into numbered steps, explaining why each step works before giving the final answer.' },
      { id: 'simple',   label: 'Explain Simply', prompt: 'Explain concepts using simple everyday analogies and plain language first, then connect to formal terms.' },
      { id: 'quiz',     label: 'Quiz Me',       prompt: 'Act as an interactive tutor: ask 1-3 focused practice questions, wait for the student to try, or grade their answer with gentle hints.' }
    ];

    let aiDrawerOpen = false;
    let aiBusy = false;
    let aiAbortController = null;
    let aiSelectedSubjectId = 'auto';

    function profileAiChatKey() {
      const p = activeProfile();
      return p && !p.primary ? 'saturn_ai_chat_' + p.id : 'saturn_ai_chat_v1';
    }

    function getGeminiApiKey() {
      try { return (localStorage.getItem(AI_API_KEY_STORAGE) || '').trim(); } catch (e) { return ''; }
    }

    function setGeminiApiKey(key) {
      try {
        const clean = String(key || '').trim();
        if (clean) localStorage.setItem(AI_API_KEY_STORAGE, clean);
        else localStorage.removeItem(AI_API_KEY_STORAGE);
      } catch (e) { /* ignore storage errors */ }
    }

    function getAiPrefs() {
      const def = { model: 'gemini-3.8-flash', shareContext: true, tutorMode: 'balanced' };
      const legacyMap = {
        'gemini-2.5-flash': 'gemini-3.8-flash',
        'gemini-2.5-pro': 'gemini-3.8-flash',
        'gemini-2.5-flash-lite': 'gemini-3.5-flash-lite'
      };
      try {
        const raw = JSON.parse(localStorage.getItem(AI_PREFS_STORAGE));
        if (raw && typeof raw === 'object') {
          let m = typeof raw.model === 'string' ? raw.model.trim() : '';
          if (legacyMap[m]) m = legacyMap[m];
          return {
            model: m || def.model,
            shareContext: raw.shareContext !== false,
            tutorMode: AI_TUTOR_MODES.some(x => x.id === raw.tutorMode) ? raw.tutorMode : def.tutorMode
          };
        }
      } catch (e) { /* ignore */ }
      return def;
    }

    function saveAiPrefs(next) {
      const merged = { ...getAiPrefs(), ...next };
      try { localStorage.setItem(AI_PREFS_STORAGE, JSON.stringify(merged)); } catch (e) { /* ignore */ }
      return merged;
    }

    function getAiModelLabel(modelId) {
      const m = AI_MODELS.find(x => x.id === modelId);
      return m ? m.label : (modelId || 'Gemini 3.8 Flash');
    }

    function loadAiChatHistory() {
      try {
        const arr = JSON.parse(localStorage.getItem(profileAiChatKey()));
        if (Array.isArray(arr)) return arr.filter(m => m && (m.role === 'user' || m.role === 'model') && typeof m.text === 'string');
      } catch (e) { /* ignore */ }
      return [];
    }

    function saveAiChatHistory(messages) {
      try {
        const trimmed = messages.slice(-60);
        localStorage.setItem(profileAiChatKey(), JSON.stringify(trimmed));
      } catch (e) { /* ignore */ }
    }

    function buildSaturnStudyContext() {
      const prefs = getAiPrefs();
      if (!prefs.shareContext || !state) return '';
      const today = getTodayKey();
      const past7 = new Set(getPastDateKeys(7));
      const subjects = (state.studies && Array.isArray(state.studies.subjects)) ? state.studies.subjects : [];
      const logs = (state.studies && Array.isArray(state.studies.logs)) ? state.studies.logs : [];
      const lines = [];

      // 1. Overall Dashboard & Study Progress
      const todaySecs = typeof studySecondsToday === 'function' ? studySecondsToday('all') : 0;
      const weekSecs = typeof studySecondsWeek === 'function' ? studySecondsWeek() : 0;
      const sgoal = typeof getStudyGoalMins === 'function' ? getStudyGoalMins() : { mins: 120 };
      const streaks = typeof getStudyStreaks === 'function' ? getStudyStreaks() : { current: 0, best: 0 };
      const m = typeof computeMetrics === 'function' ? computeMetrics() : { completedToday: 0, totalHabits: 0, habitPct: 0, focusMinutesToday: 0 };
      lines.push(`Today (${today}): Studied ${fmtStudyTime(todaySecs)} / daily goal ${sgoal.mins}m; Last 7 days study total: ${fmtStudyTime(weekSecs)}; Study streak: ${streaks.current}d (best ${streaks.best}d)`);
      lines.push(`Habits today: ${m.completedToday}/${m.totalHabits} (${m.habitPct}%); Focus minutes logged today: ${m.focusMinutesToday}m; Total focus sessions: ${(state.focusSessions || []).length}`);

      // 2. Focus Timer live status
      const link = typeof parseStudyLink === 'function' ? parseStudyLink() : null;
      const timerClock = timerState.mode === 'stopwatch' ? formatTimerClock(timerState.elapsedSeconds) : formatTimerClock(timerState.remainingSeconds);
      lines.push(`Focus Timer: mode=${timerState.mode}, phase=${timerState.phase}, status=${timerState.isRunning ? 'running' : 'paused'}, clock=${timerClock}${link && link.subject ? ', linked=' + studyLabel(link.subject, link.topic ? link.topic.id : '') : ''}`);

      // 3. Subjects, Topics & Per-Subject Study Records
      const targetSubjects = (aiSelectedSubjectId !== 'auto' && aiSelectedSubjectId !== 'none')
        ? subjects.filter(s => s.id === aiSelectedSubjectId)
        : (aiSelectedSubjectId === 'none' ? [] : subjects);

      if (targetSubjects.length) {
        const subLines = targetSubjects.slice(0, 12).map(s => {
          const sToday = logs.reduce((acc, l) => acc + (l.subjectId === s.id && l.date === today ? (l.seconds || 0) : 0), 0);
          const sWeek = logs.reduce((acc, l) => acc + (l.subjectId === s.id && past7.has(l.date) ? (l.seconds || 0) : 0), 0);
          const sTotal = logs.reduce((acc, l) => acc + (l.subjectId === s.id ? (l.seconds || 0) : 0), 0);
          const topics = (s.topics || []).map(t => t.name).join(', ');
          return `${s.name} (today ${fmtStudyTime(sToday)}, 7d ${fmtStudyTime(sWeek)}, total ${fmtStudyTime(sTotal)}${s.dailyGoalMins ? ', goal ' + s.dailyGoalMins + 'm/d' : ''}${topics ? '; topics: ' + topics : ''})`;
        });
        lines.push('Subjects & Study Records: ' + subLines.join(' | '));
      } else if (!subjects.length) {
        lines.push('Subjects: None added yet');
      }

      // 4. Habits summary
      if (Array.isArray(state.habits) && state.habits.length) {
        const habSummary = state.habits.slice(0, 12).map(h => {
          const doneToday = Array.isArray(h.completedDates) && h.completedDates.includes(today);
          const st = typeof getHabitStreak === 'function' ? getHabitStreak(h) : 0;
          return `${h.name} [${doneToday ? 'done today' : 'pending'}, ${st}d streak]`;
        }).join('; ');
        lines.push('Habits: ' + habSummary);
      }

      // 5. Open To-Dos
      const openTodos = (state.todos || []).filter(t => !t.done);
      if (openTodos.length) {
        const todoSummary = openTodos.slice(0, 12).map(t => {
          const sub = t.subjectId ? getStudySubject(t.subjectId) : null;
          return `${t.text}${sub ? ' (' + sub.name + ')' : ''}${t.date ? ' [due ' + t.date + ']' : ''}`;
        }).join('; ');
        lines.push(`Open To-Dos (${openTodos.length}): ${todoSummary}`);
      } else {
        lines.push('Open To-Dos: 0');
      }

      // 6. Active Goals
      const activeGoals = (state.goals || []).filter(g => g.status !== 'completed');
      if (activeGoals.length) {
        const goalSummary = activeGoals.slice(0, 8).map(g => `${g.title} (${g.progress || 0}%${g.targetDate ? ', target ' + g.targetDate : ''})`).join('; ');
        lines.push(`Active Goals (${activeGoals.length}): ${goalSummary}`);
      }

      return '\n\nLive Saturn Dashboard & Study Records (use these exact numbers when the user asks about their progress):\n- ' + lines.join('\n- ');
    }

    function buildAiSystemInstruction() {
      const prefs = getAiPrefs();
      const mode = AI_TUTOR_MODES.find(m => m.id === prefs.tutorMode) || AI_TUTOR_MODES[0];
      return (
        'You are Saturn AI Tutor & Assistant, a calm, encouraging, and accurate study assistant built into the Saturn app. ' +
        'You can (1) answer study doubts in any subject, (2) analyze the student\'s live Saturn dashboard, study logs, streaks, habits, to-dos, and goals, and ' +
        '(3) directly take actions in Saturn using your available tools (adding subjects and topics/categories, setting/starting/pausing/resetting the Focus Timer, adding/completing to-dos, adding/checking habits, creating goals, updating daily targets, and navigating tabs). ' +
        'When the user asks you to perform an action in Saturn, ALWAYS call the appropriate tool(s) immediately rather than telling them how to click manually. After the tool succeeds, confirm clearly what you did. ' +
        mode.prompt + ' ' +
        'Keep formatting clean with short paragraphs, bullet points, or fenced code blocks where helpful.' +
        buildSaturnStudyContext()
      );
    }

    // ---- Gemini Function Calling Tool Declarations & Local Executors ----
    const SATURN_AI_TOOLS = [{
      functionDeclarations: [
        {
          name: 'add_subject',
          description: 'Add a new study subject to Saturn, optionally with topics/categories inside it and a daily study goal in minutes. If the subject already exists, adds any new topics to it.',
          parameters: {
            type: 'OBJECT',
            properties: {
              name: { type: 'STRING', description: 'Subject name, e.g. Physics, Mathematics, Data Structures' },
              topics: { type: 'ARRAY', items: { type: 'STRING' }, description: 'Optional list of topics or categories to add inside this subject' },
              dailyGoalMins: { type: 'INTEGER', description: 'Optional daily study goal in minutes (0-720)' }
            },
            required: ['name']
          }
        },
        {
          name: 'add_topic_to_subject',
          description: 'Add one or more topics/categories inside an existing Saturn subject (or create the subject if it does not exist yet).',
          parameters: {
            type: 'OBJECT',
            properties: {
              subjectName: { type: 'STRING', description: 'Name of the subject' },
              topics: { type: 'ARRAY', items: { type: 'STRING' }, description: 'Topic or category names to add' }
            },
            required: ['subjectName', 'topics']
          }
        },
        {
          name: 'set_focus_timer',
          description: 'Set the Saturn Focus Timer to a specific duration or mode, optionally link it to a subject/topic, and start or pause it.',
          parameters: {
            type: 'OBJECT',
            properties: {
              minutes: { type: 'INTEGER', description: 'Focus duration in minutes (1 to 180). Uses custom timer mode when specified.' },
              breakMinutes: { type: 'INTEGER', description: 'Optional break duration in minutes (1 to 60)' },
              mode: { type: 'STRING', description: 'Timer mode: custom, pomodoro (25m), deep (50m), or stopwatch' },
              subjectName: { type: 'STRING', description: 'Optional Saturn subject name to link and record study time for' },
              topicName: { type: 'STRING', description: 'Optional topic name inside that subject' },
              autoStart: { type: 'BOOLEAN', description: 'Whether to start the timer immediately (default true)' }
            }
          }
        },
        {
          name: 'control_timer',
          description: 'Start, pause, reset, or complete and log the current Saturn Focus Timer.',
          parameters: {
            type: 'OBJECT',
            properties: {
              action: { type: 'STRING', description: 'One of: start, pause, reset, complete_and_log' }
            },
            required: ['action']
          }
        },
        {
          name: 'add_todo',
          description: 'Add a task to the Saturn To-Do list.',
          parameters: {
            type: 'OBJECT',
            properties: {
              text: { type: 'STRING', description: 'Task description' },
              due: { type: 'STRING', description: 'Optional due date: today, tomorrow, none, or YYYY-MM-DD' },
              subjectName: { type: 'STRING', description: 'Optional subject name to link this task to' }
            },
            required: ['text']
          }
        },
        {
          name: 'complete_todo',
          description: 'Mark an existing open Saturn to-do task as completed by matching its text.',
          parameters: {
            type: 'OBJECT',
            properties: {
              textQuery: { type: 'STRING', description: 'Text or keywords of the to-do item to mark done' }
            },
            required: ['textQuery']
          }
        },
        {
          name: 'add_habit',
          description: 'Add a new daily habit to Saturn.',
          parameters: {
            type: 'OBJECT',
            properties: {
              name: { type: 'STRING', description: 'Habit name' },
              timeOfDay: { type: 'STRING', description: 'morning, afternoon, evening, or anytime' },
              pillarId: { type: 'STRING', description: 'health, career, growth, relationships, mindfulness, or creativity' },
              targetDaysPerWeek: { type: 'INTEGER', description: 'Target days per week (1-7, default 5)' }
            },
            required: ['name']
          }
        },
        {
          name: 'check_habit_today',
          description: 'Mark a Saturn habit as completed (or uncompleted) for today.',
          parameters: {
            type: 'OBJECT',
            properties: {
              habitName: { type: 'STRING', description: 'Name of the habit' },
              completed: { type: 'BOOLEAN', description: 'true to mark done today, false to unmark (default true)' }
            },
            required: ['habitName']
          }
        },
        {
          name: 'add_goal',
          description: 'Add a new goal with optional milestones to Saturn.',
          parameters: {
            type: 'OBJECT',
            properties: {
              title: { type: 'STRING', description: 'Goal title' },
              targetDate: { type: 'STRING', description: 'Optional target date in YYYY-MM-DD format' },
              pillarId: { type: 'STRING', description: 'health, career, growth, relationships, mindfulness, or creativity' },
              milestones: { type: 'ARRAY', items: { type: 'STRING' }, description: 'Optional milestone steps' }
            },
            required: ['title']
          }
        },
        {
          name: 'update_daily_targets',
          description: 'Update daily study, focus, or water targets in Saturn Settings.',
          parameters: {
            type: 'OBJECT',
            properties: {
              studyGoalMins: { type: 'INTEGER', description: 'Daily study target in minutes (10-900)' },
              focusGoalMins: { type: 'INTEGER', description: 'Daily focus target in minutes (10-900)' },
              waterGoal: { type: 'INTEGER', description: 'Daily water target in glasses (1-20)' }
            }
          }
        },
        {
          name: 'navigate_to_tab',
          description: 'Switch the visible Saturn screen to a specific tab.',
          parameters: {
            type: 'OBJECT',
            properties: {
              tab: { type: 'STRING', description: 'One of: dashboard, studies, focus, tasks, rooms, habits, goals, journal, wellness, pillars, analytics, ai' }
            },
            required: ['tab']
          }
        }
      ]
    }];

    function findSubjectByNameFuzzy(name) {
      if (!name || !state.studies || !Array.isArray(state.studies.subjects)) return null;
      const q = String(name).trim().toLowerCase();
      return state.studies.subjects.find(s => s.name.toLowerCase() === q)
        || state.studies.subjects.find(s => s.name.toLowerCase().includes(q) || q.includes(s.name.toLowerCase()))
        || null;
    }

    function executeSaturnAiTool(name, args) {
      const a = args && typeof args === 'object' ? args : {};
      ensureExtras(state);

      if (name === 'add_subject') {
        const subName = String(a.name || '').trim().slice(0, 60);
        if (!subName) return { ok: false, error: 'Subject name is required.' };
        const topicList = Array.isArray(a.topics) ? a.topics.map(t => String(t || '').trim().slice(0, 60)).filter(Boolean) : [];
        const goal = a.dailyGoalMins != null ? Math.max(0, Math.min(720, parseInt(a.dailyGoalMins, 10) || 0)) : 0;

        let sub = findSubjectByNameFuzzy(subName);
        if (sub && sub.name.toLowerCase() === subName.toLowerCase()) {
          const added = [];
          topicList.forEach(tn => {
            if (!sub.topics.some(t => t.name.toLowerCase() === tn.toLowerCase())) {
              sub.topics.push({ id: newStudyId('t'), name: tn });
              added.push(tn);
            }
          });
          if (a.dailyGoalMins != null) sub.dailyGoalMins = goal;
          saveState();
          renderCurrentView();
          const summary = added.length
            ? `Added topics (${added.join(', ')}) to "${sub.name}"`
            : `Updated subject "${sub.name}"`;
          showToast(summary);
          return { ok: true, summary, subject: sub.name, addedTopics: added };
        }

        const color = STUDY_COLORS[state.studies.subjects.length % STUDY_COLORS.length];
        sub = {
          id: newStudyId('s'),
          name: subName,
          color,
          dailyGoalMins: goal,
          topics: topicList.map(tn => ({ id: newStudyId('t'), name: tn }))
        };
        state.studies.subjects.push(sub);
        saveState();
        renderCurrentView();
        const summary = topicList.length
          ? `Added subject "${sub.name}" with topics: ${topicList.join(', ')}`
          : `Added subject "${sub.name}"`;
        showToast(summary);
        return { ok: true, summary, subject: sub.name, topics: topicList };
      }

      if (name === 'add_topic_to_subject') {
        const subName = String(a.subjectName || '').trim().slice(0, 60);
        const topicList = Array.isArray(a.topics) ? a.topics.map(t => String(t || '').trim().slice(0, 60)).filter(Boolean) : [];
        if (!subName || !topicList.length) return { ok: false, error: 'Both subjectName and at least one topic are required.' };

        let sub = findSubjectByNameFuzzy(subName);
        let createdSub = false;
        if (!sub) {
          sub = {
            id: newStudyId('s'),
            name: subName,
            color: STUDY_COLORS[state.studies.subjects.length % STUDY_COLORS.length],
            dailyGoalMins: 0,
            topics: []
          };
          state.studies.subjects.push(sub);
          createdSub = true;
        }
        const added = [];
        topicList.forEach(tn => {
          if (!sub.topics.some(t => t.name.toLowerCase() === tn.toLowerCase())) {
            sub.topics.push({ id: newStudyId('t'), name: tn });
            added.push(tn);
          }
        });
        saveState();
        renderCurrentView();
        const summary = createdSub
          ? `Created "${sub.name}" and added: ${added.join(', ')}`
          : (added.length ? `Added ${added.join(', ')} to "${sub.name}"` : `Topics already exist in "${sub.name}"`);
        showToast(summary);
        return { ok: true, summary, subject: sub.name, addedTopics: added };
      }

      if (name === 'set_focus_timer') {
        const mins = a.minutes != null ? Math.max(1, Math.min(180, parseInt(a.minutes, 10) || 25)) : null;
        const brk = a.breakMinutes != null ? Math.max(1, Math.min(60, parseInt(a.breakMinutes, 10) || 5)) : timerState.customBreakMins;
        let mode = String(a.mode || '').toLowerCase();
        if (!['custom', 'pomodoro', 'deep', 'stopwatch'].includes(mode)) {
          mode = mins != null ? 'custom' : 'pomodoro';
        }

        pauseTimer();
        endStudyRun();
        if (mins != null) {
          timerState.customFocusMins = mins;
          timerState.customBreakMins = brk;
          mode = 'custom';
        }
        timerState.mode = mode;
        timerState.phase = 'focus';
        timerState.elapsedSeconds = 0;
        timerState.totalSeconds = getPhaseDurationSeconds();
        timerState.remainingSeconds = timerState.totalSeconds;

        let linkedLabel = '';
        if (a.subjectName) {
          const sub = findSubjectByNameFuzzy(a.subjectName);
          if (sub) {
            let tid = '';
            if (a.topicName) {
              const tq = String(a.topicName).trim().toLowerCase();
              const topic = (sub.topics || []).find(t => t.name.toLowerCase() === tq || t.name.toLowerCase().includes(tq));
              if (topic) tid = topic.id;
            }
            timerState.linkedValue = 'study:' + sub.id + (tid ? ':' + tid : '');
            state.studies.last = { subjectId: sub.id, topicId: tid };
            linkedLabel = studyLabel(sub, tid);
          }
        }

        const shouldStart = a.autoStart !== false;
        if (shouldStart) startTimer();
        roomOnTimerChange();
        saveState();
        updateTimerDOM();
        renderCurrentView();
        const durLabel = mode === 'stopwatch' ? 'Stopwatch' : `${Math.round(timerState.totalSeconds / 60)} min (${mode})`;
        const summary = `Timer set to ${durLabel}${linkedLabel ? ' for ' + linkedLabel : ''}${shouldStart ? ' — started' : ' — ready'}`;
        showToast(summary);
        return { ok: true, summary, mode, durationMinutes: Math.round(timerState.totalSeconds / 60), running: timerState.isRunning, linked: linkedLabel || null };
      }

      if (name === 'control_timer') {
        const act = String(a.action || '').toLowerCase();
        if (act === 'start') {
          startTimer();
          return { ok: true, summary: 'Started Focus Timer' };
        }
        if (act === 'pause') {
          pauseTimer();
          return { ok: true, summary: 'Paused Focus Timer' };
        }
        if (act === 'reset') {
          resetTimer();
          renderCurrentView();
          return { ok: true, summary: 'Reset Focus Timer' };
        }
        if (act === 'complete_and_log') {
          completeFocusSession(true);
          return { ok: true, summary: 'Completed and logged focus session' };
        }
        return { ok: false, error: `Unknown timer action: ${act}` };
      }

      if (name === 'add_todo') {
        const text = String(a.text || '').trim().slice(0, 120);
        if (!text) return { ok: false, error: 'Task text is required.' };
        let due = '';
        const dRaw = String(a.due || 'today').trim().toLowerCase();
        if (dRaw === 'today') due = getTodayKey();
        else if (dRaw === 'tomorrow') due = shiftDateKey(getTodayKey(), 1);
        else if (/^\d{4}-\d{2}-\d{2}$/.test(dRaw)) due = dRaw;
        const sub = a.subjectName ? findSubjectByNameFuzzy(a.subjectName) : null;
        state.todos.unshift({
          id: newStudyId('td'),
          text,
          subjectId: sub ? sub.id : '',
          date: due,
          done: false,
          createdAt: getTodayKey()
        });
        saveState();
        renderCurrentView();
        const summary = `Added to-do: "${text}"${sub ? ' (' + sub.name + ')' : ''}`;
        showToast(summary);
        return { ok: true, summary };
      }

      if (name === 'complete_todo') {
        const q = String(a.textQuery || '').trim().toLowerCase();
        const match = (state.todos || []).find(t => !t.done && t.text.toLowerCase().includes(q));
        if (!match) return { ok: false, error: `Could not find an open to-do matching "${a.textQuery}".` };
        toggleTodo(match.id);
        return { ok: true, summary: `Completed to-do: "${match.text}"` };
      }

      if (name === 'add_habit') {
        const hName = String(a.name || '').trim().slice(0, 60);
        if (!hName) return { ok: false, error: 'Habit name is required.' };
        const pillarId = PILLAR_META[a.pillarId] ? a.pillarId : 'growth';
        const timeOfDay = TIME_SLOTS[a.timeOfDay] ? a.timeOfDay : 'anytime';
        const target = Math.max(1, Math.min(7, parseInt(a.targetDaysPerWeek, 10) || 5));
        state.habits.push({ id: 'h_' + Date.now(), name: hName, pillarId, timeOfDay, target, completedDates: [] });
        saveState();
        renderCurrentView();
        const summary = `Added habit "${hName}" (${target}d/week)`;
        showToast(summary);
        return { ok: true, summary };
      }

      if (name === 'check_habit_today') {
        const q = String(a.habitName || '').trim().toLowerCase();
        const h = (state.habits || []).find(x => x.name.toLowerCase() === q)
          || (state.habits || []).find(x => x.name.toLowerCase().includes(q));
        if (!h) return { ok: false, error: `Could not find habit "${a.habitName}".` };
        const today = getTodayKey();
        const wantDone = a.completed !== false;
        const isDone = h.completedDates.includes(today);
        if (wantDone && !isDone) h.completedDates.push(today);
        else if (!wantDone && isDone) h.completedDates = h.completedDates.filter(d => d !== today);
        saveState();
        renderCurrentView();
        const summary = wantDone ? `Checked off habit "${h.name}" for today` : `Unchecked habit "${h.name}" for today`;
        showToast(summary);
        return { ok: true, summary };
      }

      if (name === 'add_goal') {
        const title = String(a.title || '').trim().slice(0, 100);
        if (!title) return { ok: false, error: 'Goal title is required.' };
        const pillarId = PILLAR_META[a.pillarId] ? a.pillarId : 'growth';
        const targetDate = (a.targetDate && /^\d{4}-\d{2}-\d{2}$/.test(a.targetDate)) ? a.targetDate : shiftDateKey(getTodayKey(), 30);
        const ms = Array.isArray(a.milestones) ? a.milestones.map(t => String(t || '').trim()).filter(Boolean) : [];
        state.goals.unshift({
          id: 'g_' + Date.now(),
          title,
          pillarId,
          targetDate,
          status: 'active',
          progress: 0,
          milestones: ms.map((text, idx) => ({ id: 'm_' + Date.now() + '_' + idx, text, done: false }))
        });
        saveState();
        renderCurrentView();
        const summary = `Created goal "${title}"${ms.length ? ` (${ms.length} milestones)` : ''}`;
        showToast(summary);
        return { ok: true, summary };
      }

      if (name === 'update_daily_targets') {
        const changed = [];
        if (a.studyGoalMins != null) {
          state.settings.studyGoalMins = Math.max(10, Math.min(900, parseInt(a.studyGoalMins, 10) || 120));
          changed.push(`Study: ${state.settings.studyGoalMins}m`);
        }
        if (a.focusGoalMins != null) {
          state.settings.focusGoalMins = Math.max(10, Math.min(900, parseInt(a.focusGoalMins, 10) || 60));
          changed.push(`Focus: ${state.settings.focusGoalMins}m`);
        }
        if (a.waterGoal != null) {
          state.settings.waterGoal = Math.max(1, Math.min(20, parseInt(a.waterGoal, 10) || 8));
          changed.push(`Water: ${state.settings.waterGoal} glasses`);
        }
        if (!changed.length) return { ok: false, error: 'No target values provided.' };
        saveState();
        renderCurrentView();
        const summary = `Updated daily targets (${changed.join(', ')})`;
        showToast(summary);
        return { ok: true, summary };
      }

      if (name === 'navigate_to_tab') {
        const tab = String(a.tab || '').toLowerCase();
        if (!NAV_ITEMS.some(n => n.id === tab)) return { ok: false, error: `Unknown tab "${tab}".` };
        switchTab(tab);
        const label = NAV_ITEMS.find(n => n.id === tab).label;
        return { ok: true, summary: `Opened ${label}` };
      }

      return { ok: false, error: `Unknown tool: ${name}` };
    }

    function renderAiMarkdown(raw) {
      if (!raw) return '';
      const codeBlocks = [];
      let text = String(raw).replace(/\r\n/g, '\n');

      // Extract fenced code blocks before escaping HTML
      text = text.replace(/```([a-zA-Z0-9_+-]*)\n([\s\S]*?)```/g, (_, lang, code) => {
        const idx = codeBlocks.length;
        const safeCode = escapeHtml(code.replace(/\n$/, ''));
        const safeLang = escapeHtml(lang || 'code');
        codeBlocks.push(
          `<pre style="position:relative;"><div style="display:flex;align-items:center;justify-content:space-between;font-size:10px;text-transform:uppercase;letter-spacing:0.06em;color:#9A9389;margin-bottom:8px;padding-bottom:6px;border-bottom:1px solid rgba(255,255,255,0.1);"><span>${safeLang}</span><button type="button" onclick="copyAiCodeBlock(this)" class="btn btn-xs" style="background:rgba(255,255,255,0.1);color:#EAE5DC;text-transform:none;">Copy</button></div><code>${safeCode}</code></pre>`
        );
        return `@@CODEBLOCK_${idx}@@`;
      });

      text = escapeHtml(text);

      // Inline formatting helper
      const inlineFmt = (s) => s
        .replace(/`([^`\n]+)`/g, '<code>$1</code>')
        .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
        .replace(/\*([^*\n]+)\*/g, '<em>$1</em>');

      const lines = text.split('\n');
      const out = [];
      let listType = null;

      const closeList = () => {
        if (listType) { out.push(listType === 'ol' ? '</ol>' : '</ul>'); listType = null; }
      };

      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const trimmed = line.trim();
        if (!trimmed) { closeList(); continue; }

        if (/^@@CODEBLOCK_\d+@@$/.test(trimmed)) {
          closeList();
          out.push(trimmed);
          continue;
        }
        if (/^###\s+/.test(trimmed)) {
          closeList();
          out.push(`<h3>${inlineFmt(trimmed.replace(/^###\s+/, ''))}</h3>`);
          continue;
        }
        if (/^##\s+/.test(trimmed)) {
          closeList();
          out.push(`<h2>${inlineFmt(trimmed.replace(/^##\s+/, ''))}</h2>`);
          continue;
        }
        if (/^#\s+/.test(trimmed)) {
          closeList();
          out.push(`<h1>${inlineFmt(trimmed.replace(/^#\s+/, ''))}</h1>`);
          continue;
        }
        if (/^&gt;\s?/.test(trimmed)) {
          closeList();
          out.push(`<blockquote>${inlineFmt(trimmed.replace(/^&gt;\s?/, ''))}</blockquote>`);
          continue;
        }
        if (/^[-*]\s+/.test(trimmed)) {
          if (listType !== 'ul') { closeList(); out.push('<ul>'); listType = 'ul'; }
          out.push(`<li>${inlineFmt(trimmed.replace(/^[-*]\s+/, ''))}</li>`);
          continue;
        }
        if (/^\d+\.\s+/.test(trimmed)) {
          if (listType !== 'ol') { closeList(); out.push('<ol>'); listType = 'ol'; }
          out.push(`<li>${inlineFmt(trimmed.replace(/^\d+\.\s+/, ''))}</li>`);
          continue;
        }
        closeList();
        out.push(`<p>${inlineFmt(trimmed)}</p>`);
      }
      closeList();

      let htmlOut = out.join('');
      codeBlocks.forEach((block, idx) => {
        htmlOut = htmlOut.replace(`@@CODEBLOCK_${idx}@@`, block);
      });
      return htmlOut;
    }

    function copyAiText(text) {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(() => showToast('Copied to clipboard')).catch(() => fallbackCopyAi(text));
      } else {
        fallbackCopyAi(text);
      }
    }

    function fallbackCopyAi(text) {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
        showToast('Copied to clipboard');
      } catch (e) {
        showToast('Could not copy text');
      }
    }

    function copyAiCodeBlock(btn) {
      const pre = btn.closest('pre');
      const code = pre ? pre.querySelector('code') : null;
      if (code) copyAiText(code.textContent || '');
    }

    function copyAiMessageByIndex(idx) {
      const msgs = loadAiChatHistory();
      if (msgs[idx]) copyAiText(msgs[idx].text);
    }

    function getAiStarterPrompts() {
      const subjects = (state && state.studies && Array.isArray(state.studies.subjects)) ? state.studies.subjects : [];
      const link = typeof parseStudyLink === 'function' ? parseStudyLink() : null;
      const prompts = [];
      if (link && link.subject) {
        const label = link.topic ? `${link.topic.name} (${link.subject.name})` : link.subject.name;
        prompts.push(`Explain ${label} simply with an example`);
        prompts.push(`Give me 3 quick practice questions on ${label}`);
      } else if (subjects.length) {
        const first = subjects[0];
        const topic = first.topics && first.topics[0] ? first.topics[0].name : first.name;
        prompts.push(`Explain ${topic} step by step`);
        prompts.push(`Quiz me with 3 questions on ${first.name}`);
      }
      prompts.push('How is my study progress this week?');
      prompts.push('Add Physics with topics Optics and Mechanics, and set a 45-min timer');
      return prompts.slice(0, 4);
    }

    function aiControlsBarHtml(compact) {
      const prefs = getAiPrefs();
      const subjects = (state && state.studies && Array.isArray(state.studies.subjects)) ? state.studies.subjects : [];
      const subOpts = [
        `<option value="auto" ${aiSelectedSubjectId === 'auto' ? 'selected' : ''}>Context: Auto (${subjects.length} subjects)</option>`,
        ...subjects.map(s => `<option value="${escapeHtml(s.id)}" ${aiSelectedSubjectId === s.id ? 'selected' : ''}>Subject: ${escapeHtml(s.name)}</option>`),
        `<option value="none" ${aiSelectedSubjectId === 'none' ? 'selected' : ''}>Context: General</option>`
      ].join('');
      const modeOpts = AI_TUTOR_MODES.map(m =>
        `<option value="${m.id}" ${prefs.tutorMode === m.id ? 'selected' : ''}>Mode: ${m.label}</option>`
      ).join('');
      return `
        <select onchange="setAiSubjectContext(this.value)" aria-label="Study context" class="field-select field-sm ${compact ? 'flex-1 min-w-0' : 'field-auto'}">${subOpts}</select>
        <select onchange="setAiTutorMode(this.value)" aria-label="Tutor mode" class="field-select field-sm ${compact ? 'flex-1 min-w-0' : 'field-auto'}">${modeOpts}</select>
      `;
    }

    function setAiSubjectContext(val) {
      aiSelectedSubjectId = val || 'auto';
      renderAiAllSurfaces();
    }

    function setAiTutorMode(modeId) {
      saveAiPrefs({ tutorMode: modeId });
      renderAiAllSurfaces();
    }

    function aiMessagesListHtml(surface) {
      const hasKey = !!getGeminiApiKey();
      const msgs = loadAiChatHistory();
      const blocks = [];

      if (!hasKey) {
        blocks.push(`
          <div class="card card-pad-sm stack-sm" style="background:var(--warm-soft);border-color:color-mix(in srgb, var(--warm) 35%, transparent);">
            <div class="stack-xs">
              <div class="card-title" style="font-size:13px;">Connect your free Gemini API key</div>
              <p class="field-hint">Paste a key from Google AI Studio once. It stays privately in this browser and is never exported or synced.</p>
            </div>
            <div class="row-wrap">
              <button type="button" onclick="openAiSettingsModal()" class="btn btn-primary btn-sm">Add API key</button>
              <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener noreferrer" class="btn btn-secondary btn-sm">Get free key &nearr;</a>
            </div>
          </div>
        `);
      }

      if (!msgs.length) {
        const starters = getAiStarterPrompts();
        blocks.push(`
          <div class="empty-state stack-md" style="padding:26px 8px;">
            <div class="brand-mark" style="width:44px;height:44px;border-radius:14px;">
              <svg width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09z"/></svg>
            </div>
            <div class="stack-xs">
              <h3 class="card-title-serif">Ask Saturn AI anything</h3>
              <p class="empty-state-sub">Stuck on a concept, formula, or revision plan? Ask and get a clear, calm explanation.</p>
            </div>
            <div class="${surface === 'tab' ? 'grid-2' : 'stack-xs'} w-full" style="gap:8px;max-width:600px;">
              ${starters.map(q => `
                <button type="button" onclick="useAiStarterPrompt(${JSON.stringify(q).replace(/"/g, '&quot;')}, '${surface}')" class="ai-starter-btn">${escapeHtml(q)}</button>
              `).join('')}
            </div>
          </div>
        `);
      } else {
        msgs.forEach((m, idx) => {
          if (m.role === 'user') {
            blocks.push(`<div class="ai-msg-user">${escapeHtml(m.text)}</div>`);
          } else if (m.error) {
            blocks.push(`
              <div class="ai-msg-model ai-msg-error stack-xs">
                <div style="font-size:12.5px;font-weight:700;">Couldn&rsquo;t reach Gemini</div>
                <p style="font-size:12.5px;line-height:1.5;">${escapeHtml(m.text)}</p>
                <div><button type="button" onclick="openAiSettingsModal()" class="btn btn-danger btn-xs">Check API settings</button></div>
              </div>
            `);
          } else {
            blocks.push(`
              <div class="ai-msg-model stack-xs">
                ${Array.isArray(m.actions) && m.actions.length ? `
                  <div class="row-wrap" style="gap:5px;margin-bottom:4px;">
                    ${m.actions.map(act => `<span class="badge badge-ok">✓ ${escapeHtml(act)}</span>`).join('')}
                  </div>` : ''}
                <div class="ai-md">${renderAiMarkdown(m.text)}</div>
                <div class="row-between" style="padding-top:6px;border-top:1px solid var(--border-subtle);font-size:10.5px;color:var(--text-muted);">
                  <span>${escapeHtml(m.modelLabel || 'Saturn AI')}</span>
                  <button type="button" onclick="copyAiMessageByIndex(${idx})" class="link-btn" style="font-size:10.5px;">Copy</button>
                </div>
              </div>
            `);
          }
        });
      }

      if (aiBusy) {
        blocks.push(`
          <div class="ai-msg-model row-sm" style="color:var(--accent-ink);font-size:12.5px;">
            <span class="ai-dot"></span><span class="ai-dot"></span><span class="ai-dot"></span>
            <span class="text-muted" style="margin-left:4px;">Thinking&hellip;</span>
          </div>
        `);
      }

      return blocks.join('');
    }

    function scrollAiContainerToBottom(el) {
      if (!el) return;
      requestAnimationFrame(() => { el.scrollTop = el.scrollHeight; });
    }

    function updateAiSendButtons() {
      ['drawer', 'tab'].forEach(surface => {
        const btn = document.getElementById(`ai-${surface}-send-btn`);
        if (!btn) return;
        if (aiBusy) {
          btn.type = 'button';
          btn.onclick = stopAiGeneration;
          btn.textContent = 'Stop';
          btn.className = 'btn btn-danger btn-sm';
          btn.style.height = '38px';
        } else {
          btn.type = 'submit';
          btn.onclick = null;
          btn.textContent = 'Send';
          btn.className = 'btn btn-primary btn-sm';
          btn.style.height = '38px';
        }
      });
    }

    function renderAiAllSurfaces() {
      const prefs = getAiPrefs();
      const modelLabel = getAiModelLabel(prefs.model);

      // Update floating drawer
      const drawerModel = document.getElementById('ai-drawer-model-pill');
      if (drawerModel) drawerModel.textContent = modelLabel;
      const drawerControls = document.getElementById('ai-drawer-controls');
      if (drawerControls) drawerControls.innerHTML = aiControlsBarHtml(true);
      const drawerMsgs = document.getElementById('ai-drawer-messages');
      if (drawerMsgs) {
        drawerMsgs.innerHTML = aiMessagesListHtml('drawer');
        scrollAiContainerToBottom(drawerMsgs);
      }

      // Update full tab if active
      const tabModel = document.getElementById('ai-tab-model-pill');
      if (tabModel) tabModel.textContent = modelLabel;
      const tabControls = document.getElementById('ai-tab-controls');
      if (tabControls) tabControls.innerHTML = aiControlsBarHtml(false);
      const tabMsgs = document.getElementById('ai-tab-messages');
      if (tabMsgs) {
        tabMsgs.innerHTML = aiMessagesListHtml('tab');
        scrollAiContainerToBottom(tabMsgs);
      }

      updateAiSendButtons();
      syncAiFloatingUi();
    }

    function syncAiFloatingUi() {
      const fab = document.getElementById('ai-fab');
      const drawer = document.getElementById('ai-drawer');
      const dot = document.getElementById('ai-fab-dot');
      const onAiTab = activeTab === 'ai';
      if (dot) dot.classList.toggle('hidden', !getGeminiApiKey());
      if (onAiTab) {
        aiDrawerOpen = false;
        if (fab) fab.classList.add('hidden');
        if (drawer) drawer.classList.add('hidden');
      } else {
        if (fab) fab.classList.toggle('hidden', aiDrawerOpen);
        if (drawer) drawer.classList.toggle('hidden', !aiDrawerOpen);
      }
    }

    function toggleAiDrawer(force) {
      if (activeTab === 'ai') {
        const ta = document.getElementById('ai-tab-input');
        if (ta) ta.focus();
        return;
      }
      aiDrawerOpen = typeof force === 'boolean' ? force : !aiDrawerOpen;
      syncAiFloatingUi();
      if (aiDrawerOpen) {
        renderAiAllSurfaces();
        const ta = document.getElementById('ai-drawer-input');
        if (ta) setTimeout(() => ta.focus(), 60);
      }
    }

    function openAiFullTab() {
      aiDrawerOpen = false;
      switchTab('ai');
    }

    function renderAiTutorView(container) {
      const prefs = getAiPrefs();
      const hasKey = !!getGeminiApiKey();
      container.innerHTML = `
        <div class="view-section view-ai" style="gap:16px;">
          <div class="page-header shrink-0">
            <div>
              <div class="row-wrap" style="gap:8px;">
                <h1 class="page-title">AI Tutor</h1>
                <span id="ai-tab-model-pill" class="badge badge-accent">${escapeHtml(getAiModelLabel(prefs.model))}</span>
                <span class="badge ${hasKey ? 'badge-ok' : 'badge-warm'}">${hasKey ? 'Ready' : 'Key needed'}</span>
              </div>
              <p class="page-subtitle">Ask questions, walk through solutions step by step, or quiz yourself.</p>
            </div>
            <div class="page-actions">
              <button type="button" onclick="openAiSettingsModal()" class="btn btn-secondary btn-sm">API settings</button>
              <button type="button" onclick="clearAiChat()" class="btn btn-ghost btn-sm">New chat</button>
            </div>
          </div>

          <div class="ai-shell">
            <div id="ai-tab-controls" class="ai-controls"></div>
            <div id="ai-tab-messages" class="ai-messages"></div>
            <form onsubmit="submitAiPrompt(event, 'tab')" class="ai-composer">
              <div class="ai-composer-row">
                <textarea id="ai-tab-input" rows="1" placeholder="Type your question here... (Enter to send, Shift+Enter for new line)"
                  onkeydown="handleAiTextareaKeydown(event, 'tab')" oninput="autoResizeAiTextarea(this)" class="ai-textarea"></textarea>
                <button id="ai-tab-send-btn" type="submit" class="btn btn-primary btn-sm" style="height:38px;">Send</button>
              </div>
            </form>
          </div>
        </div>
      `;
      renderAiAllSurfaces();
    }

    function autoResizeAiTextarea(el) {
      if (!el) return;
      el.style.height = 'auto';
      el.style.height = Math.min(el.scrollHeight, 150) + 'px';
    }

    function handleAiTextareaKeydown(e, surface) {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        if (!aiBusy) submitAiPrompt(e, surface);
      }
    }

    function useAiStarterPrompt(promptText, surface) {
      const input = document.getElementById(`ai-${surface}-input`);
      if (input) {
        input.value = promptText;
        autoResizeAiTextarea(input);
        if (getGeminiApiKey()) {
          sendAiMessage(promptText, surface);
        } else {
          input.focus();
          openAiSettingsModal();
        }
      }
    }

    function submitAiPrompt(e, surface) {
      if (e && e.preventDefault) e.preventDefault();
      if (aiBusy) return;
      const input = document.getElementById(`ai-${surface}-input`);
      if (!input) return;
      const text = input.value.trim();
      if (!text) return;
      input.value = '';
      input.style.height = 'auto';
      sendAiMessage(text, surface);
    }

    function stopAiGeneration() {
      if (aiAbortController) {
        try { aiAbortController.abort(); } catch (e) { /* ignore */ }
      }
    }

    async function sendAiMessage(userText, surface) {
      const apiKey = getGeminiApiKey();
      const msgs = loadAiChatHistory();
      msgs.push({ role: 'user', text: userText, ts: Date.now() });

      if (!apiKey) {
        msgs.push({
          role: 'model',
          error: true,
          text: 'Please add your free Gemini API key in AI Settings first so I can answer your doubt.',
          ts: Date.now()
        });
        saveAiChatHistory(msgs);
        renderAiAllSurfaces();
        return;
      }

      saveAiChatHistory(msgs);
      aiBusy = true;
      renderAiAllSurfaces();

      const prefs = getAiPrefs();
      const model = prefs.model;
      const modelLabel = getAiModelLabel(model);
      aiAbortController = new AbortController();

      // Prepare last 24 non-error messages for multi-turn context
      const apiContents = msgs
        .filter(m => !m.error)
        .slice(-24)
        .map(m => ({ role: m.role, parts: [{ text: m.text }] }));

      const executedActions = [];
      let finalReply = '';
      let apiErrorMsg = '';

      try {
        for (let step = 0; step < 5; step++) {
          const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-goog-api-key': apiKey
            },
            signal: aiAbortController.signal,
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: buildAiSystemInstruction() }] },
              contents: apiContents,
              tools: SATURN_AI_TOOLS,
              generationConfig: {
                maxOutputTokens: 2048
              }
            })
          });

          const data = await res.json().catch(() => ({}));
          if (!res.ok) {
            const rawMsg = data && data.error && data.error.message ? data.error.message : `HTTP ${res.status}`;
            if (res.status === 400 || res.status === 401 || res.status === 403) {
              apiErrorMsg = `API key error (${rawMsg}). Double-check your Gemini API key in Google AI Studio.`;
            } else if (res.status === 429) {
              apiErrorMsg = 'Rate limit reached for this key/model. Wait a few seconds or switch to Gemini 3.5 Flash-Lite in API Settings.';
            } else {
              apiErrorMsg = rawMsg;
            }
            break;
          }

          const candContent = data && data.candidates && data.candidates[0] && data.candidates[0].content;
          const parts = candContent && Array.isArray(candContent.parts) ? candContent.parts : [];
          const fnCalls = parts.filter(p => p && p.functionCall);
          const textReply = parts.map(p => (p && p.text) || '').join('').trim();

          if (fnCalls.length) {
            // Append the model's functionCall turn verbatim
            apiContents.push({ role: 'model', parts });
            const fnResponses = fnCalls.map(p => {
              const call = p.functionCall;
              const result = executeSaturnAiTool(call.name, call.args || {});
              if (result && result.ok && result.summary) executedActions.push(result.summary);
              return {
                functionResponse: {
                  name: call.name,
                  response: result
                }
              };
            });
            apiContents.push({ role: 'user', parts: fnResponses });
            if (textReply) finalReply = textReply;
            continue;
          }

          finalReply = textReply;
          break;
        }

        if (apiErrorMsg) {
          msgs.push({ role: 'model', error: true, text: apiErrorMsg, ts: Date.now() });
        } else if (finalReply || executedActions.length) {
          msgs.push({
            role: 'model',
            text: finalReply || ('Done! ' + executedActions.join('. ') + '.'),
            actions: executedActions,
            modelLabel,
            ts: Date.now()
          });
        } else {
          msgs.push({ role: 'model', error: true, text: 'Gemini returned an empty response. Try rephrasing your request.', ts: Date.now() });
        }
      } catch (err) {
        if (err && err.name === 'AbortError') {
          msgs.push({ role: 'model', text: '_Response stopped._', modelLabel, ts: Date.now() });
        } else {
          msgs.push({
            role: 'model',
            error: true,
            text: 'Network error while contacting Gemini API. Check your internet connection and try again.',
            ts: Date.now()
          });
        }
      } finally {
        aiBusy = false;
        aiAbortController = null;
        saveAiChatHistory(msgs);
        renderAiAllSurfaces();
        const nextInput = document.getElementById(`ai-${surface}-input`);
        if (nextInput) nextInput.focus();
      }
    }

    function clearAiChat() {
      if (aiBusy) stopAiGeneration();
      saveAiChatHistory([]);
      renderAiAllSurfaces();
      showToast('AI chat cleared');
    }

    function openAiSettingsModal() {
      const currentKey = getGeminiApiKey();
      const prefs = getAiPrefs();
      openModal(`
        <div class="modal-body">
          <div>
            <h3 class="modal-title">AI Tutor settings</h3>
            <p class="field-hint" style="margin-top:4px;">Connects directly to the Google Gemini API from your browser.</p>
          </div>
          <form onsubmit="saveAiSettingsForm(event)" class="stack-md">
            <div>
              <div class="row-between" style="margin-bottom:5px;">
                <label for="ai-key-input" class="field-label" style="margin:0;">Gemini API key</label>
                <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener noreferrer" class="link-btn">Get a free key &nearr;</a>
              </div>
              <div class="row-sm">
                <input id="ai-key-input" type="password" autocomplete="off" spellcheck="false" value="${escapeHtml(currentKey)}" placeholder="AIza..." class="field font-mono flex-1" />
                <button type="button" onclick="toggleAiKeyVisibility()" id="ai-key-vis-btn" class="btn btn-secondary btn-sm" style="height:39px;">Show</button>
              </div>
              <p class="field-hint" style="margin-top:5px;">Stored only in this browser. Never exported or synced to the cloud.</p>
            </div>
            <div>
              <div class="row-between" style="margin-bottom:5px;">
                <label for="ai-model-select" class="field-label" style="margin:0;">Model</label>
                <button type="button" id="ai-fetch-models-btn" onclick="fetchAvailableGeminiModels()" class="link-btn">Refresh models</button>
              </div>
              <select id="ai-model-select" class="field-select">
                ${AI_MODELS.map(m => `<option value="${m.id}" ${prefs.model === m.id ? 'selected' : ''}>${m.label} — ${m.desc}</option>`).join('')}
                ${AI_MODELS.some(m => m.id === prefs.model) ? '' : `<option value="${escapeHtml(prefs.model)}" selected>${escapeHtml(prefs.model)} (Saved)</option>`}
              </select>
            </div>
            <label class="checkbox-row">
              <input id="ai-share-ctx" type="checkbox" ${prefs.shareContext ? 'checked' : ''} />
              <span><strong>Share my study stats with AI</strong><br><span class="field-hint">Lets the tutor see your subjects, streaks, tasks, habits, and goals.</span></span>
            </label>
            <div id="ai-test-status" class="hidden inset-box" style="font-size:12px;"></div>
            <div class="row-between" style="flex-wrap:wrap;gap:8px;padding-top:10px;border-top:1px solid var(--border-subtle);">
              <div class="row-sm">
                <button type="button" onclick="testGeminiApiKey()" id="ai-test-btn" class="btn btn-secondary btn-sm">Test key</button>
                ${currentKey ? '<button type="button" onclick="removeGeminiApiKey()" class="btn btn-danger btn-sm">Remove key</button>' : ''}
              </div>
              <div class="row-sm">
                <button type="button" onclick="closeModal()" class="btn btn-ghost">Cancel</button>
                <button type="submit" class="btn btn-primary">Save</button>
              </div>
            </div>
          </form>
        </div>
      `);
    }

    function toggleAiKeyVisibility() {
      const inp = document.getElementById('ai-key-input');
      const btn = document.getElementById('ai-key-vis-btn');
      if (!inp || !btn) return;
      const isPwd = inp.type === 'password';
      inp.type = isPwd ? 'text' : 'password';
      btn.textContent = isPwd ? 'Hide' : 'Show';
    }

    async function fetchAvailableGeminiModels() {
      const inp = document.getElementById('ai-key-input');
      const sel = document.getElementById('ai-model-select');
      const status = document.getElementById('ai-test-status');
      const btn = document.getElementById('ai-fetch-models-btn');
      const key = (inp ? inp.value : getGeminiApiKey()).trim();
      if (!key) {
        if (status) {
          status.className = 'inset-box text-warm'; status.style.background = 'var(--warm-soft)';
          status.textContent = 'Enter your Gemini API key first to load available models.';
        }
        return;
      }
      if (btn) { btn.disabled = true; btn.textContent = 'Loading...'; }
      try {
        const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models', {
          headers: { 'x-goog-api-key': key }
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !Array.isArray(data.models)) {
          throw new Error((data && data.error && data.error.message) || `HTTP ${res.status}`);
        }
        const live = data.models
          .filter(m => m && typeof m.name === 'string' && Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes('generateContent'))
          .map(m => ({ id: m.name.replace(/^models\//, ''), label: m.displayName || m.name.replace(/^models\//, '') }))
          .filter(m => /^gemini-/i.test(m.id) && !/(embedding|tts|image|live|audio|robotics|computer-use)/i.test(m.id));
        if (sel && live.length) {
          const cur = sel.value;
          sel.innerHTML = live.map(m => `<option value="${escapeHtml(m.id)}" ${m.id === cur ? 'selected' : ''}>${escapeHtml(m.label)} (${escapeHtml(m.id)})</option>`).join('');
          if (!live.some(m => m.id === cur)) {
            const preferred = live.find(m => /flash/i.test(m.id)) || live[0];
            if (preferred) sel.value = preferred.id;
          }
          if (status) {
            status.className = 'inset-box text-ok'; status.style.background = 'var(--ok-soft)';
            status.textContent = `Loaded ${live.length} live Gemini models available for your key.`;
          }
        }
      } catch (e) {
        if (status) {
          status.className = 'inset-box text-danger'; status.style.background = 'var(--danger-soft)';
          status.textContent = `Could not load models: ${e.message || 'Network error'}`;
        }
      } finally {
        if (btn) { btn.disabled = false; btn.textContent = 'Refresh available models'; }
      }
    }

    async function testGeminiApiKey() {
      const inp = document.getElementById('ai-key-input');
      const modelSel = document.getElementById('ai-model-select');
      const status = document.getElementById('ai-test-status');
      const btn = document.getElementById('ai-test-btn');
      if (!inp || !status || !btn) return;
      const key = inp.value.trim();
      if (!key) {
        status.className = 'inset-box text-warm'; status.style.background = 'var(--warm-soft)';
        status.textContent = 'Enter a Gemini API key first.';
        return;
      }
      const model = modelSel ? modelSel.value : 'gemini-3.8-flash';
      btn.disabled = true;
      btn.textContent = 'Testing...';
      status.className = 'inset-box text-secondary'; status.style.background = 'var(--bg-subtle)';
      status.textContent = `Testing connection to ${getAiModelLabel(model)}...`;

      try {
        const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: 'Reply with OK' }] }],
            generationConfig: { maxOutputTokens: 16 }
          })
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok) {
          status.className = 'inset-box text-ok'; status.style.background = 'var(--ok-soft)';
          status.textContent = `Connected! ${getAiModelLabel(model)} is ready to answer doubts.`;
        } else {
          const msg = data && data.error && data.error.message ? data.error.message : `HTTP ${res.status}`;
          status.className = 'inset-box text-danger'; status.style.background = 'var(--danger-soft)';
          status.textContent = `Connection failed: ${msg}`;
        }
      } catch (e) {
        status.className = 'inset-box text-danger'; status.style.background = 'var(--danger-soft)';
        status.textContent = 'Network error. Please check your internet connection.';
      } finally {
        btn.disabled = false;
        btn.textContent = 'Test Key';
      }
    }

    function removeGeminiApiKey() {
      setGeminiApiKey('');
      closeModal();
      showToast('Gemini API key removed');
      renderAiAllSurfaces();
      if (activeTab === 'ai') renderCurrentView();
    }

    function saveAiSettingsForm(e) {
      e.preventDefault();
      const key = (document.getElementById('ai-key-input')?.value || '').trim();
      const model = document.getElementById('ai-model-select')?.value || 'gemini-3.8-flash';
      const shareContext = !!document.getElementById('ai-share-ctx')?.checked;
      setGeminiApiKey(key);
      saveAiPrefs({ model, shareContext });
      closeModal();
      showToast(key ? 'Saturn AI Tutor settings saved' : 'AI preferences saved (no API key set)');
      renderAiAllSurfaces();
      if (activeTab === 'ai') renderCurrentView();
    }

    function initAiTutor() {
      renderAiAllSurfaces();
    }

    // =========================================================================
    // 3K. SATURN PASSCODE GATE (UNLOCK ONCE PER DEVICE)
    // =========================================================================
    // To change your passcode: either set SATURN_CUSTOM_PASSCODE below (e.g. 'my-secret'),
    // OR generate a SHA-256 hash inside Settings -> Site Passcode Gate -> Manage and paste it into SATURN_PASSCODE_HASH.
    const SATURN_PASSCODE_HASH = '2f377c252633932827dccc27bf467462a4ea26174cef5bb323f9cfd0f531d9d3'; // Default passcode: saturn2026
    const SATURN_CUSTOM_PASSCODE = '';
    const SATURN_PASSCODE_STORAGE = 'saturn_passcode_auth_v1';

    let passcodeFailCount = 0;
    let passcodeCooldownUntil = 0;
    let passcodeCooldownTimer = null;

    // Pure-JS SHA-256 so passcode hashing works everywhere (https, localhost, file://, sandbox)
    function sha256Hex(str) {
      const utf8 = unescape(encodeURIComponent(String(str)));
      const words = [];
      for (let i = 0; i < utf8.length; i++) {
        words[i >> 2] |= utf8.charCodeAt(i) << ((3 - (i & 3)) * 8);
      }
      const bitLen = utf8.length * 8;
      words[bitLen >> 5] |= 0x80 << (24 - (bitLen % 32));
      words[(((bitLen + 64) >> 9) << 4) + 15] = bitLen;

      const K = [
        0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
        0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
        0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
        0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
        0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
        0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
        0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
        0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2
      ];
      let H = [0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];
      const W = new Array(64);
      const rotr = (x, n) => (x >>> n) | (x << (32 - n));

      for (let i = 0; i < words.length; i += 16) {
        for (let t = 0; t < 16; t++) W[t] = words[i + t] | 0;
        for (let t = 16; t < 64; t++) {
          const s0 = rotr(W[t - 15], 7) ^ rotr(W[t - 15], 18) ^ (W[t - 15] >>> 3);
          const s1 = rotr(W[t - 2], 17) ^ rotr(W[t - 2], 19) ^ (W[t - 2] >>> 10);
          W[t] = (W[t - 16] + s0 + W[t - 7] + s1) | 0;
        }
        let [a, b, c, d, e, f, g, h] = H;
        for (let t = 0; t < 64; t++) {
          const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
          const ch = (e & f) ^ ((~e) & g);
          const t1 = (h + S1 + ch + K[t] + W[t]) | 0;
          const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
          const maj = (a & b) ^ (a & c) ^ (b & c);
          const t2 = (S0 + maj) | 0;
          h = g; g = f; f = e; e = (d + t1) | 0;
          d = c; c = b; b = a; a = (t1 + t2) | 0;
        }
        H[0] = (H[0] + a) | 0; H[1] = (H[1] + b) | 0; H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0;
        H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
      }
      return H.map(v => (v >>> 0).toString(16).padStart(8, '0')).join('');
    }

    function getActivePasscodeHash() {
      return SATURN_CUSTOM_PASSCODE ? sha256Hex(SATURN_CUSTOM_PASSCODE) : SATURN_PASSCODE_HASH;
    }

    function isPasscodeGateLocked() {
      const gate = document.getElementById('passcode-gate');
      return !!(gate && !gate.classList.contains('hidden'));
    }

    function checkStoredPasscodeUnlock() {
      const expected = getActivePasscodeHash();
      try {
        const ls = localStorage.getItem(SATURN_PASSCODE_STORAGE);
        if (ls === expected) return true;
      } catch (e) { /* ignore */ }
      try {
        const ss = sessionStorage.getItem(SATURN_PASSCODE_STORAGE);
        if (ss === expected) return true;
      } catch (e) { /* ignore */ }
      return false;
    }

    function setPasscodeGateVisible(visible) {
      const gate = document.getElementById('passcode-gate');
      if (!gate) return;
      gate.classList.toggle('hidden', !visible);
      if (visible) {
        const inp = document.getElementById('passcode-gate-input');
        if (inp) { inp.value = ''; setTimeout(() => inp.focus(), 50); }
      }
    }

    function initPasscodeGate() {
      if (checkStoredPasscodeUnlock()) {
        setPasscodeGateVisible(false);
      } else {
        setPasscodeGateVisible(true);
      }
    }

    function togglePasscodeGateVis() {
      const inp = document.getElementById('passcode-gate-input');
      const btn = document.getElementById('passcode-vis-btn');
      if (!inp || !btn) return;
      const isPwd = inp.type === 'password';
      inp.type = isPwd ? 'text' : 'password';
      btn.textContent = isPwd ? 'Hide' : 'Show';
    }

    function showPasscodeError(msg) {
      const el = document.getElementById('passcode-gate-error');
      if (!el) return;
      if (!msg) { el.classList.add('hidden'); el.textContent = ''; return; }
      el.classList.remove('hidden');
      el.textContent = msg;
    }

    function submitPasscodeGate(e) {
      if (e && e.preventDefault) e.preventDefault();
      const now = Date.now();
      if (now < passcodeCooldownUntil) {
        const secs = Math.ceil((passcodeCooldownUntil - now) / 1000);
        showPasscodeError(`Too many attempts. Try again in ${secs}s.`);
        return;
      }
      const inp = document.getElementById('passcode-gate-input');
      const remember = !!document.getElementById('passcode-remember')?.checked;
      const entered = (inp ? inp.value : '').trim();
      if (!entered) {
        showPasscodeError('Please enter the passcode.');
        return;
      }

      const enteredHash = sha256Hex(entered);
      const expected = getActivePasscodeHash();
      if (enteredHash === expected) {
        passcodeFailCount = 0;
        showPasscodeError('');
        try {
          if (remember) localStorage.setItem(SATURN_PASSCODE_STORAGE, expected);
          else sessionStorage.setItem(SATURN_PASSCODE_STORAGE, expected);
        } catch (err) { /* ignore */ }
        setPasscodeGateVisible(false);
        showToast('Saturn unlocked');
      } else {
        passcodeFailCount += 1;
        if (passcodeFailCount >= 5) {
          passcodeFailCount = 0;
          passcodeCooldownUntil = Date.now() + 15000;
          clearInterval(passcodeCooldownTimer);
          passcodeCooldownTimer = setInterval(() => {
            const left = Math.ceil((passcodeCooldownUntil - Date.now()) / 1000);
            if (left <= 0) {
              clearInterval(passcodeCooldownTimer);
              showPasscodeError('');
            } else {
              showPasscodeError(`Too many incorrect attempts. Try again in ${left}s.`);
            }
          }, 500);
          showPasscodeError('Too many incorrect attempts. Try again in 15s.');
        } else {
          showPasscodeError(`Incorrect passcode (${5 - passcodeFailCount} attempts left).`);
        }
        if (inp) { inp.select(); inp.focus(); }
      }
    }

    function lockSaturnApp() {
      try { localStorage.removeItem(SATURN_PASSCODE_STORAGE); } catch (e) { /* ignore */ }
      try { sessionStorage.removeItem(SATURN_PASSCODE_STORAGE); } catch (e) { /* ignore */ }
      toggleAiDrawer(false);
      closeModal();
      setPasscodeGateVisible(true);
    }

    function openPasscodeHelperModal() {
      openModal(`
        <div class="modal-body">
          <div>
            <h3 class="modal-title">Passcode lock</h3>
            <p class="field-hint" style="margin-top:4px;">Visitors enter this passcode once per browser before opening Saturn.</p>
          </div>
          <div class="stack-sm">
            <label for="new-passcode-gen-input" class="field-label" style="margin:0;">Generate SHA-256 hash for a new passcode</label>
            <input id="new-passcode-gen-input" type="text" placeholder="Type a new passcode..." oninput="updateGeneratedPasscodeHash()" class="field" />
            <div id="new-passcode-hash-box" class="hidden inset-border stack-xs">
              <div style="font-size:10.5px;text-transform:uppercase;letter-spacing:0.06em;color:var(--text-muted);">Paste into SATURN_PASSCODE_HASH in js/06-ai-gate.js</div>
              <code id="new-passcode-hash-out" class="font-mono text-accent" style="display:block;font-size:11px;word-break:break-all;"></code>
              <div><button type="button" onclick="copyGeneratedPasscodeHash()" class="btn btn-primary btn-xs">Copy hash</button></div>
            </div>
          </div>
          <div class="row-between" style="padding-top:10px;border-top:1px solid var(--border-subtle);">
            <button type="button" onclick="lockSaturnApp()" class="btn btn-soft btn-sm">Lock now</button>
            <button type="button" onclick="closeModal()" class="btn btn-primary">Done</button>
          </div>
        </div>
      `);
    }

    function updateGeneratedPasscodeHash() {
      const inp = document.getElementById('new-passcode-gen-input');
      const box = document.getElementById('new-passcode-hash-box');
      const out = document.getElementById('new-passcode-hash-out');
      if (!inp || !box || !out) return;
      const val = inp.value.trim();
      if (!val) { box.classList.add('hidden'); return; }
      out.textContent = sha256Hex(val);
      box.classList.remove('hidden');
    }

    function copyGeneratedPasscodeHash() {
      const out = document.getElementById('new-passcode-hash-out');
      if (out && out.textContent) copyAiText(out.textContent);
    }

    // =========================================================================
    // 12. INITIALIZE APP
    // =========================================================================
    window.addEventListener('beforeunload', () => { if (timerState.studyUnsaved) saveState(); });
    window.addEventListener('DOMContentLoaded', () => {
      initPasscodeGate();
      applyTheme();
      renderCurrentView();
      initAiTutor();
    });
