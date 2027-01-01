    // =========================================================================
    // 1. CONSTANTS, PILLARS & HELPER UTILITIES
    // =========================================================================
    // ---- Profiles: each person on a device keeps separate data (kept in this browser only) ----
    const PROFILES_KEY = 'saturn_profiles_v1';
    const LEGACY_DATA_KEY = 'ideal_life_tracker_v1';
    function profilesLoad() {
      try {
        const r = JSON.parse(localStorage.getItem(PROFILES_KEY));
        if (r && Array.isArray(r.list) && r.list.length) {
          if (!r.list.some(p => p.id === r.active)) r.active = r.list[0].id;
          return r;
        }
      } catch (e) { /* ignore */ }
      return null;
    }
    function profilesSave(reg) { try { localStorage.setItem(PROFILES_KEY, JSON.stringify(reg)); } catch (e) { /* ignore */ } }
    let profileReg = profilesLoad();
    let welcomeMode = null;   // 'new' = first visit, 'migrate' = data from an older version found on this device
    if (!profileReg) {
      let legacy = false;
      try { legacy = !!localStorage.getItem(LEGACY_DATA_KEY); } catch (e) { /* ignore */ }
      if (legacy) { profileReg = { active: 'p1', list: [{ id: 'p1', name: '', emoji: '🪐', primary: true }] }; welcomeMode = 'migrate'; }
      else welcomeMode = 'new';
    }
    let profileReady = !!profileReg;   // nothing is written to storage until a profile exists
    function activeProfile() { return profileReg ? (profileReg.list.find(p => p.id === profileReg.active) || profileReg.list[0]) : null; }
    function dataKeyFor(p) { return p && !p.primary ? 'saturn_data_' + p.id : LEGACY_DATA_KEY; }
    function profileRoomKey() { const p = activeProfile(); return p && !p.primary ? 'saturn_room_' + p.id : 'saturn_room_v1'; }
    let STORAGE_KEY = dataKeyFor(activeProfile());

    const PILLAR_META = {
      health:        { id: 'health',        name: 'Health & Fitness',  color: '#2D7A5E', bg: 'pillar-health',        dot: 'dot-health' },
      career:        { id: 'career',        name: 'Career & Finance',  color: '#3B6D8C', bg: 'pillar-career',        dot: 'dot-career' },
      growth:        { id: 'growth',        name: 'Personal Growth',   color: '#6C5B7B', bg: 'pillar-growth',        dot: 'dot-growth' },
      relationships: { id: 'relationships', name: 'Relationships',     color: '#B85C62', bg: 'pillar-relationships', dot: 'dot-relationships' },
      mindfulness:   { id: 'mindfulness',   name: 'Mindfulness',       color: '#2E7D7B', bg: 'pillar-mindfulness',   dot: 'dot-mindfulness' },
      creativity:    { id: 'creativity',    name: 'Fun & Creativity',  color: '#C27B38', bg: 'pillar-creativity',    dot: 'dot-creativity' }
    };

    const MOODS = [
      { value: 1, emoji: '😔', label: 'Low' },
      { value: 2, emoji: '😕', label: 'Meh' },
      { value: 3, emoji: '🙂', label: 'Okay' },
      { value: 4, emoji: '😊', label: 'Good' },
      { value: 5, emoji: '🤩', label: 'Great' }
    ];

    const TIME_SLOTS = {
      morning:   { id: 'morning',   label: 'Morning',   icon: '🌅', badge: 'slot-morning' },
      afternoon: { id: 'afternoon', label: 'Afternoon', icon: '☀️', badge: 'slot-afternoon' },
      evening:   { id: 'evening',   label: 'Evening',   icon: '🌙', badge: 'slot-evening' },
      anytime:   { id: 'anytime',   label: 'Anytime',   icon: '✨', badge: 'slot-anytime' }
    };

    const NAV_ITEMS = [
      { id: 'dashboard', group: 'STUDY',    label: 'Home',            icon: '<path stroke-linecap="round" stroke-linejoin="round" d="M2.25 12l8.954-8.955a1.126 1.126 0 011.591 0L21.75 12M4.5 9.75v10.125c0 .621.504 1.125 1.125 1.125H9.75v-4.875c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125V21h4.125c.621 0 1.125-.504 1.125-1.125V9.75"/>' },
      { id: 'studies',   group: 'STUDY',    label: 'Studies',         icon: '<path stroke-linecap="round" stroke-linejoin="round" d="M12 6.042A8.967 8.967 0 006 3.75c-1.052 0-2.062.18-3 .512v14.25A8.987 8.987 0 016 18c2.305 0 4.408.867 6 2.292m0-14.25a8.966 8.966 0 016-2.292c1.052 0 2.062.18 3 .512v14.25A8.987 8.987 0 0018 18a8.967 8.967 0 00-6 2.292m0-14.25v14.25"/>' },
      { id: 'focus',     group: 'STUDY',    label: 'Focus Timer',     icon: '<path stroke-linecap="round" stroke-linejoin="round" d="M12 6v6h4.5m4.5 0a9 9 0 11-18 0 9 9 0 0118 0z"/>' },
      { id: 'tasks',     group: 'STUDY',    label: 'To-Do',           icon: '<path stroke-linecap="round" stroke-linejoin="round" d="M9 12.75L11.25 15 15 9.75M8.25 4.5h7.5A2.25 2.25 0 0118 6.75v12A2.25 2.25 0 0115.75 21h-7.5A2.25 2.25 0 016 18.75v-12A2.25 2.25 0 018.25 4.5z"/>' },
      { id: 'rooms',     group: 'STUDY',    label: 'Study Rooms',     icon: '<path stroke-linecap="round" stroke-linejoin="round" d="M15 19.128a9.38 9.38 0 002.625.372 9.337 9.337 0 004.121-.952 4.125 4.125 0 00-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 018.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0111.964-3.07M12 6.375a3.375 3.375 0 11-6.75 0 3.375 3.375 0 016.75 0zm8.25 2.25a2.625 2.625 0 11-5.25 0 2.625 2.625 0 015.25 0z"/>' },
      { id: 'ai',        group: 'STUDY',    label: 'AI Tutor',        icon: '<path stroke-linecap="round" stroke-linejoin="round" d="M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09z"/>' },
      { id: 'habits',    group: 'LIFE',     label: 'Daily Habits',    icon: '<path stroke-linecap="round" stroke-linejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/>' },
      { id: 'goals',     group: 'LIFE',     label: 'Goals',           icon: '<path stroke-linecap="round" stroke-linejoin="round" d="M3 3v1.5M3 21v-6m0 0l2.77-.693a9 9 0 016.208.682l.108.054a9 9 0 006.086.71l3.114-.732a48.524 48.524 0 01-.005-10.499l-3.11.732a9 9 0 01-6.085-.711l-.108-.054a9 9 0 00-6.208-.682L3 4.5M3 15V4.5"/>' },
      { id: 'journal',   group: 'LIFE',     label: 'Journal',         icon: '<path stroke-linecap="round" stroke-linejoin="round" d="M16.862 4.487l1.687-1.688a1.875 1.875 0 112.652 2.652L10.582 16.07a4.5 4.5 0 01-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 011.13-1.897l8.932-8.931zm0 0L19.5 7.125M18 14v4.75A2.25 2.25 0 0115.75 21H5.25A2.25 2.25 0 013 18.75V8.25A2.25 2.25 0 015.25 6H10"/>' },
      { id: 'wellness',  group: 'LIFE',     label: 'Move & Nourish',  icon: '<path stroke-linecap="round" stroke-linejoin="round" d="M21 8.25c0-2.485-2.099-4.5-4.688-4.5-1.935 0-3.597 1.126-4.312 2.733-.715-1.607-2.377-2.733-4.313-2.733C5.1 3.75 3 5.765 3 8.25c0 7.22 9 12 9 12s9-4.78 9-12z"/>' },
      { id: 'pillars',   group: 'LIFE',     label: 'Life Balance',    icon: '<path stroke-linecap="round" stroke-linejoin="round" d="M12 21a9.004 9.004 0 008.716-6.747M12 21a9.004 9.004 0 01-8.716-6.747M12 21c2.485 0 4.5-4.03 4.5-9S14.485 3 12 3m0 18c-2.485 0-4.5-4.03-4.5-9S9.515 3 12 3m0 0a8.997 8.997 0 017.843 4.582M12 3a8.997 8.997 0 00-7.843 4.582m15.686 0A11.953 11.953 0 0112 10.5c-2.998 0-5.74-1.1-7.843-2.918m15.686 0A8.959 8.959 0 0121 12c0 .778-.099 1.533-.284 2.253m0 0A17.919 17.919 0 0112 16.5c-3.162 0-6.133-.815-8.716-2.247m0 0A9.015 9.015 0 013 12c0-1.605.42-3.113 1.157-4.418"/>' },
      { id: 'analytics', group: 'INSIGHTS', label: 'Analytics & Data', icon: '<path stroke-linecap="round" stroke-linejoin="round" d="M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 013 19.875v-6.75zM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V8.625zM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V4.125z"/>' }
    ];

    const DAILY_INTENTIONS = [
      'One calm, focused session beats a frantic marathon.',
      'Start with twenty quiet minutes — momentum follows.',
      'Learn it once properly, and revision feels lighter.',
      'Protect your attention: one subject, one page, one timer.',
      'Breaks are part of the work. Rest well, then return.'
    ];
    let intentionIndex = new Date().getDate() % DAILY_INTENTIONS.length;

    // Date helpers
    function formatDateKey(date) {
      const d = new Date(date);
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${y}-${m}-${day}`;
    }

    function getTodayKey() {
      return formatDateKey(new Date());
    }

    function getPastDateKeys(days) {
      const arr = [];
      const today = new Date();
      for (let i = days - 1; i >= 0; i--) {
        const d = new Date(today);
        d.setDate(today.getDate() - i);
        arr.push(formatDateKey(d));
      }
      return arr;
    }

    function formatReadableDate(dateStr) {
      const d = new Date(dateStr + 'T12:00:00');
      return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
    }

    function escapeHtml(str) {
      if (!str) return '';
      return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
    }

    // =========================================================================
    // 2. SAMPLE DATA GENERATOR & STATE MANAGEMENT
    // =========================================================================
    function generateSampleData() {
      const past30 = getPastDateKeys(30);
      // Helper to pick realistic completion dates
      const makeHistory = (rate, includeToday) => {
        return past30.filter((d, idx) => {
          if (idx === past30.length - 1) return includeToday;
          if (idx >= past30.length - 6) return Math.random() < Math.min(0.95, rate + 0.12);
          return Math.random() < rate;
        });
      };

      return {
        theme: 'light',
        pillars: {
          health:        { current: 8, ideal: 9, focusNote: 'Consistent 4x weekly strength training and 7.5h sleep.' },
          career:        { current: 7, ideal: 9, focusNote: 'Ship Q2 product roadmap and automate monthly index investing.' },
          growth:        { current: 8, ideal: 9, focusNote: 'Read 20 pages daily and finish system design course.' },
          relationships: { current: 7, ideal: 9, focusNote: 'Weekly date night and call parents every Sunday.' },
          mindfulness:   { current: 6, ideal: 8, focusNote: '10 minutes of morning breathwork before checking phone.' },
          creativity:    { current: 6, ideal: 8, focusNote: 'Dedicate Saturday mornings to photography and sketching.' }
        },
        habits: [
          { id: 'h1', name: 'Morning 30m Workout',          pillarId: 'health',        timeOfDay: 'morning',   target: 6, completedDates: makeHistory(0.82, true) },
          { id: 'h2', name: 'Deep Work Block (90 mins)',    pillarId: 'career',        timeOfDay: 'morning',   target: 5, completedDates: makeHistory(0.78, true) },
          { id: 'h3', name: 'Read 20 Pages Non-Fiction',    pillarId: 'growth',        timeOfDay: 'evening',   target: 7, completedDates: makeHistory(0.85, true) },
          { id: 'h4', name: '10m Mindful Meditation',       pillarId: 'mindfulness',   timeOfDay: 'morning',   target: 7, completedDates: makeHistory(0.68, false) },
          { id: 'h5', name: 'Hydrate 2.5L Water',           pillarId: 'health',        timeOfDay: 'anytime',   target: 7, completedDates: makeHistory(0.90, true) },
          { id: 'h6', name: 'Connect with a Friend/Family', pillarId: 'relationships', timeOfDay: 'afternoon', target: 4, completedDates: makeHistory(0.65, false) },
          { id: 'h7', name: 'Creative Sketch or Journal',   pillarId: 'creativity',    timeOfDay: 'evening',   target: 5, completedDates: makeHistory(0.60, false) }
        ],
        goals: [
          {
            id: 'g1',
            title: 'Run a Half Marathon (21.1 km)',
            pillarId: 'health',
            targetDate: '2026-06-15',
            status: 'active',
            progress: 75,
            milestones: [
              { id: 'm1', text: 'Complete 10k under 55 mins', done: true },
              { id: 'm2', text: 'Build weekly mileage to 35 km', done: true },
              { id: 'm3', text: 'Complete 16k tempo run', done: true },
              { id: 'm4', text: 'Race day finish!', done: false }
            ]
          },
          {
            id: 'g2',
            title: 'Build 6-Month Emergency Fund',
            pillarId: 'career',
            targetDate: '2026-09-01',
            status: 'active',
            progress: 60,
            milestones: [
              { id: 'm5', text: 'Audit & trim recurring subscriptions', done: true },
              { id: 'm6', text: 'Automate 20% paycheck transfer', done: true },
              { id: 'm7', text: 'Reach 50% milestone', done: true },
              { id: 'm8', text: 'Reach 100% target balance', done: false },
              { id: 'm9', text: 'Move to high-yield account', done: false }
            ]
          },
          {
            id: 'g3',
            title: 'Read 24 Books This Year',
            pillarId: 'growth',
            targetDate: '2026-12-31',
            status: 'active',
            progress: 50,
            milestones: [
              { id: 'm10', text: 'Finish first 6 books', done: true },
              { id: 'm11', text: 'Finish 12 books (halfway)', done: true },
              { id: 'm12', text: 'Finish 18 books', done: false },
              { id: 'm13', text: 'Finish 24 books & write summary notes', done: false }
            ]
          },
          {
            id: 'g4',
            title: 'Launch Personal Photography Portfolio',
            pillarId: 'creativity',
            targetDate: '2026-05-20',
            status: 'completed',
            progress: 100,
            milestones: [
              { id: 'm14', text: 'Curate top 25 street photos', done: true },
              { id: 'm15', text: 'Design minimal gallery site', done: true },
              { id: 'm16', text: 'Publish & share with community', done: true }
            ]
          }
        ],
        journal: [
          {
            id: 'j1',
            date: past30[past30.length - 1],
            mood: 4,
            energy: 8,
            topWin: 'Finished my 90-minute deep work session before 10 AM with zero distractions.',
            gratitude: 'Grateful for a sunny morning walk and a great cup of pour-over coffee.',
            reflection: 'Feeling balanced today. Keeping my phone in another room during the morning routine makes a huge difference in mental clarity.'
          },
          {
            id: 'j2',
            date: past30[past30.length - 2],
            mood: 5,
            energy: 9,
            topWin: 'Hit a new personal best on my 12km run and cooked a healthy dinner.',
            gratitude: 'Supportive friends who checked in and shared laughs over lunch.',
            reflection: 'High energy all day. Sleep quality was 8 hours straight, which clearly fuels everything else.'
          },
          {
            id: 'j3',
            date: past30[past30.length - 3],
            mood: 3,
            energy: 6,
            topWin: 'Cleared my inbox and planned the entire week ahead.',
            gratitude: 'Quiet evening to read and recharge.',
            reflection: 'Felt a bit scattered in the afternoon, so I took a 15-minute walk without headphones. Helped reset my focus.'
          }
        ],
        focusSessions: [
          {
            id: 'f1',
            date: past30[past30.length - 1],
            timestamp: '09:30 AM',
            durationMinutes: 50,
            mode: 'Deep Work',
            linkedType: 'habit',
            linkedId: 'h2',
            linkedName: 'Deep Work Block (90 mins)',
            taskNote: 'Architecture spec & roadmap review'
          },
          {
            id: 'f2',
            date: past30[past30.length - 1],
            timestamp: '11:15 AM',
            durationMinutes: 25,
            mode: 'Pomodoro',
            linkedType: 'habit',
            linkedId: 'h3',
            linkedName: 'Read 20 Pages Non-Fiction',
            taskNote: 'Chapter 4 notes'
          },
          {
            id: 'f3',
            date: past30[past30.length - 2],
            timestamp: '02:00 PM',
            durationMinutes: 50,
            mode: 'Deep Work',
            linkedType: 'goal',
            linkedId: 'g2',
            linkedName: 'Build 6-Month Emergency Fund',
            taskNote: 'Automated savings & budget audit'
          }
        ]
      };
    }

    function generateEmptyData(currentTheme = 'light') {
      return {
        theme: currentTheme,
        pillars: {
          health:        { current: 0, ideal: 10, focusNote: '' },
          career:        { current: 0, ideal: 10, focusNote: '' },
          growth:        { current: 0, ideal: 10, focusNote: '' },
          relationships: { current: 0, ideal: 10, focusNote: '' },
          mindfulness:   { current: 0, ideal: 10, focusNote: '' },
          creativity:    { current: 0, ideal: 10, focusNote: '' }
        },
        habits: [],
        goals: [],
        journal: [],
        focusSessions: [],
        studies: { subjects: [], logs: [] },
        settings: { studyGoalMins: 120, focusGoalMins: 60, waterGoal: 8, notify: false, autoPip: true },
        studyPlan: {},
        todos: [],
        wellness: { workouts: [], meals: [], water: {} },
        achievements: null
      };
    }

    function ensureStudies(s) {
      if (!s.studies || typeof s.studies !== 'object') s.studies = { subjects: [], logs: [] };
      if (!Array.isArray(s.studies.subjects)) s.studies.subjects = [];
      if (!Array.isArray(s.studies.logs)) s.studies.logs = [];
      return s;
    }

    function ensureExtras(s) {
      ensureStudies(s);
      if (!s.settings || typeof s.settings !== 'object' || Array.isArray(s.settings)) s.settings = {};
      s.settings.studyGoalMins = Math.max(10, parseInt(s.settings.studyGoalMins, 10) || 120);
      s.settings.focusGoalMins = Math.max(10, parseInt(s.settings.focusGoalMins, 10) || 60);
      s.settings.waterGoal = Math.max(1, Math.min(20, parseInt(s.settings.waterGoal, 10) || 8));
      s.settings.notify = !!s.settings.notify;
      s.settings.autoPip = s.settings.autoPip !== false;
      if (!s.studyPlan || typeof s.studyPlan !== 'object' || Array.isArray(s.studyPlan)) s.studyPlan = {};
      if (!Array.isArray(s.todos)) s.todos = [];
      if (!s.wellness || typeof s.wellness !== 'object') s.wellness = {};
      if (!Array.isArray(s.wellness.workouts)) s.wellness.workouts = [];
      if (!Array.isArray(s.wellness.meals)) s.wellness.meals = [];
      if (!s.wellness.water || typeof s.wellness.water !== 'object' || Array.isArray(s.wellness.water)) s.wellness.water = {};
      if (!s.achievements || typeof s.achievements !== 'object' || typeof s.achievements.unlocked !== 'object') s.achievements = null;
      return s;
    }

    let state = loadState();
    let activeTab = 'dashboard';
    let activeCharts = [];
    let uiFilters = {
      habitPillar: 'all',
      habitTime: 'all',
      habitView: 'cards', // 'cards' | 'grid'
      habitDate: getTodayKey(),
      goalPillar: 'all',
      goalStatus: 'all',
      journalSearch: '',
      journalMood: 'all'
    };

    function loadState() {
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (!Array.isArray(parsed.focusSessions)) parsed.focusSessions = [];
          ensureExtras(parsed);
          return parsed;
        }
      } catch (e) {
        console.warn('Could not load state from localStorage:', e);
      }
      const fresh = ensureExtras(generateEmptyData('light'));
      if (profileReady) saveState(fresh);
      return fresh;
    }

    function saveState(newState = state) {
      if (!profileReady) return;
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(newState));
      } catch (e) {
        console.warn('Could not save state:', e);
      }
      try { cloudNoteChange(); } catch (e) { /* cloud sync not ready or not in use */ }
    }

    // =========================================================================
    // 3. METRICS & STREAK COMPUTATION
    // =========================================================================
    function getHabitStreak(habit) {
      if (!habit || !Array.isArray(habit.completedDates) || habit.completedDates.length === 0) return 0;
      const dateSet = new Set(habit.completedDates);
      let streak = 0;
      const cursor = new Date();
      // If not completed today yet, start checking from yesterday
      if (!dateSet.has(formatDateKey(cursor))) {
        cursor.setDate(cursor.getDate() - 1);
      }
      while (dateSet.has(formatDateKey(cursor))) {
        streak++;
        cursor.setDate(cursor.getDate() - 1);
      }
      return streak;
    }

    function getFocusStreak() {
      const sessions = state.focusSessions || [];
      if (sessions.length === 0) return 0;
      const dateSet = new Set(sessions.map(s => s.date));
      let streak = 0;
      const cursor = new Date();
      if (!dateSet.has(formatDateKey(cursor))) {
        cursor.setDate(cursor.getDate() - 1);
      }
      while (dateSet.has(formatDateKey(cursor))) {
        streak++;
        cursor.setDate(cursor.getDate() - 1);
      }
      return streak;
    }

    function computeMetrics() {
      const today = getTodayKey();
      const totalHabits = state.habits.length;
      const completedToday = state.habits.filter(h => h.completedDates.includes(today)).length;
      const habitPct = totalHabits ? Math.round((completedToday / totalHabits) * 100) : 0;

      // Overall habit streak: consecutive days with at least 1 habit completed
      let overallStreak = 0;
      if (totalHabits > 0) {
        const cursor = new Date();
        const hasAnyOn = (key) => state.habits.some(h => h.completedDates.includes(key));
        if (!hasAnyOn(formatDateKey(cursor))) {
          cursor.setDate(cursor.getDate() - 1);
        }
        while (hasAnyOn(formatDateKey(cursor))) {
          overallStreak++;
          cursor.setDate(cursor.getDate() - 1);
        }
      }

      // Active goals progress
      const activeGoals = state.goals.filter(g => g.status === 'active');
      const activeGoalsCount = activeGoals.length;
      const goalPct = activeGoalsCount
        ? Math.round(activeGoals.reduce((sum, g) => sum + (g.progress || 0), 0) / activeGoalsCount)
        : (state.goals.length > 0 ? 100 : 0);

      // Life pillar balance
      const pillarKeys = Object.keys(PILLAR_META);
      let currentSum = 0;
      let idealSum = 0;
      pillarKeys.forEach(k => {
        const p = state.pillars[k] || { current: 0, ideal: 10 };
        currentSum += Number(p.current) || 0;
        idealSum += Number(p.ideal) || 0;
      });
      const pillarAvg = pillarKeys.length ? (currentSum / pillarKeys.length).toFixed(1) : '0.0';
      const pillarBalancePct = idealSum > 0 ? Math.min(100, Math.round((currentSum / idealSum) * 100)) : 0;

      // Weighted Ideal Life Score
      const hasAnyData = totalHabits > 0 || state.goals.length > 0 || currentSum > 0;
      const idealLifeScore = hasAnyData
        ? Math.round(habitPct * 0.4 + goalPct * 0.3 + pillarBalancePct * 0.3)
        : 0;

      // Focus sessions today
      const todayFocus = (state.focusSessions || []).filter(s => s.date === today);
      const focusMinutesToday = todayFocus.reduce((sum, s) => sum + (s.durationMinutes || 0), 0);
      const focusSessionsTodayCount = todayFocus.length;

      return {
        today,
        totalHabits,
        completedToday,
        habitPct,
        overallStreak,
        activeGoalsCount,
        goalPct,
        pillarAvg,
        pillarBalancePct,
        idealLifeScore,
        focusMinutesToday,
        focusSessionsTodayCount
      };
    }

    // =========================================================================
    // 3B. SELF-CONTAINED WEB AUDIO ENGINE (AMBIENCE & CHIMES)
    // =========================================================================
    const AMBIENT_CATALOG = [
      { id: 'rain',  icon: '🌧️', label: 'Soft Rain',   desc: 'Gentle rainfall' },
      { id: 'ocean', icon: '🌊', label: 'Ocean Waves', desc: 'Rhythmic surf' },
      { id: 'fire',  icon: '🔥', label: 'Fireplace',   desc: 'Warm crackle' },
      { id: 'wind',  icon: '🌲', label: 'Forest Wind', desc: 'Breeze in pines' },
      { id: 'brown', icon: '🎧', label: 'Brown Noise', desc: 'Deep focus hum' },
      { id: 'zen',   icon: '🧘', label: 'Zen Pad',     desc: 'Breathing drone' }
    ];

    const CHIME_STYLES = [
      { id: 'bright',    label: 'Bright Chime' },
      { id: 'bowl',      label: 'Singing Bowl' },
      { id: 'marimba',   label: 'Soft Marimba' },
      { id: 'windchime', label: 'Wind Chimes' }
    ];

    const FOCUS_AMBIENT_PRESETS = [
      { label: 'Off',               layers: [] },
      { label: 'Soft Rain',         layers: ['rain'] },
      { label: 'Rain + Fireplace',  layers: ['rain', 'fire'] },
      { label: 'Forest + Zen',      layers: ['wind', 'zen'] },
      { label: 'Ocean Waves',       layers: ['ocean'] },
      { label: 'Brown Noise',       layers: ['brown'] }
    ];
    let focusPresetIdx = 0;

    const AudioEngine = {
      ctx: null,
      masterGain: null,
      layers: {},

      ensureContext() {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return null;
        if (!this.ctx) {
          this.ctx = new AudioCtx();
          this.masterGain = this.ctx.createGain();
          this.masterGain.gain.value = timerState.ambientVolume;
          this.masterGain.connect(this.ctx.destination);
        }
        if (this.ctx.state === 'suspended') {
          this.ctx.resume().catch(() => {});
        }
        return this.ctx;
      },

      createNoiseBuffer(ctx, type = 'white', seconds = 3) {
        const length = ctx.sampleRate * seconds;
        const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
        const data = buffer.getChannelData(0);
        let lastOut = 0;
        let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;

        for (let i = 0; i < length; i++) {
          const white = Math.random() * 2 - 1;
          if (type === 'brown') {
            lastOut = (lastOut + 0.02 * white) / 1.02;
            data[i] = lastOut * 3.2;
          } else if (type === 'pink') {
            b0 = 0.99886 * b0 + white * 0.0555179;
            b1 = 0.99332 * b1 + white * 0.0750759;
            b2 = 0.96900 * b2 + white * 0.1538520;
            b3 = 0.86650 * b3 + white * 0.3104856;
            b4 = 0.55000 * b4 + white * 0.5329522;
            b5 = -0.7616 * b5 - white * 0.0168980;
            data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
            b6 = white * 0.115926;
          } else {
            data[i] = white * 0.5;
          }
        }
        return buffer;
      },

      startLayer(id) {
        if (this.layers[id]) return;
        const ctx = this.ensureContext();
        if (!ctx) return;

        const now = ctx.currentTime;
        const layerGain = ctx.createGain();
        layerGain.gain.setValueAtTime(0.0001, now);
        layerGain.connect(this.masterGain);

        const nodes = [];
        let targetGain = 0.35;

        if (id === 'rain') {
          const src = ctx.createBufferSource();
          src.buffer = this.createNoiseBuffer(ctx, 'pink', 3);
          src.loop = true;
          const filter = ctx.createBiquadFilter();
          filter.type = 'bandpass';
          filter.frequency.value = 1100;
          filter.Q.value = 0.6;
          src.connect(filter);
          filter.connect(layerGain);
          src.start();
          nodes.push(src);
          targetGain = 0.45;
        } else if (id === 'ocean') {
          const src = ctx.createBufferSource();
          src.buffer = this.createNoiseBuffer(ctx, 'brown', 4);
          src.loop = true;
          const filter = ctx.createBiquadFilter();
          filter.type = 'lowpass';
          filter.frequency.value = 520;
          const lfo = ctx.createOscillator();
          const lfoGain = ctx.createGain();
          lfo.frequency.value = 0.12;
          lfoGain.gain.value = 320;
          lfo.connect(lfoGain);
          lfoGain.connect(filter.frequency);
          src.connect(filter);
          filter.connect(layerGain);
          src.start();
          lfo.start();
          nodes.push(src, lfo);
          targetGain = 0.5;
        } else if (id === 'fire') {
          const src = ctx.createBufferSource();
          src.buffer = this.createNoiseBuffer(ctx, 'brown', 3);
          src.loop = true;
          const rumbleFilter = ctx.createBiquadFilter();
          rumbleFilter.type = 'lowpass';
          rumbleFilter.frequency.value = 260;
          src.connect(rumbleFilter);
          rumbleFilter.connect(layerGain);
          src.start();

          // Subtle crackle buffer
          const crackleLen = ctx.sampleRate * 4;
          const crackleBuf = ctx.createBuffer(1, crackleLen, ctx.sampleRate);
          const cd = crackleBuf.getChannelData(0);
          for (let i = 0; i < crackleLen; i++) {
            cd[i] = Math.random() > 0.9985 ? (Math.random() * 2 - 1) * 0.9 : 0;
          }
          const cSrc = ctx.createBufferSource();
          cSrc.buffer = crackleBuf;
          cSrc.loop = true;
          const cFilter = ctx.createBiquadFilter();
          cFilter.type = 'highpass';
          cFilter.frequency.value = 1400;
          cSrc.connect(cFilter);
          cFilter.connect(layerGain);
          cSrc.start();

          nodes.push(src, cSrc);
          targetGain = 0.45;
        } else if (id === 'wind') {
          const src = ctx.createBufferSource();
          src.buffer = this.createNoiseBuffer(ctx, 'pink', 4);
          src.loop = true;
          const filter = ctx.createBiquadFilter();
          filter.type = 'bandpass';
          filter.frequency.value = 480;
          filter.Q.value = 2.4;
          const lfo = ctx.createOscillator();
          const lfoGain = ctx.createGain();
          lfo.frequency.value = 0.08;
          lfoGain.gain.value = 220;
          lfo.connect(lfoGain);
          lfoGain.connect(filter.frequency);
          src.connect(filter);
          filter.connect(layerGain);
          src.start();
          lfo.start();
          nodes.push(src, lfo);
          targetGain = 0.45;
        } else if (id === 'brown') {
          const src = ctx.createBufferSource();
          src.buffer = this.createNoiseBuffer(ctx, 'brown', 4);
          src.loop = true;
          const filter = ctx.createBiquadFilter();
          filter.type = 'lowpass';
          filter.frequency.value = 340;
          src.connect(filter);
          filter.connect(layerGain);
          src.start();
          nodes.push(src);
          targetGain = 0.45;
        } else if (id === 'zen') {
          const freqs = [174, 261.63, 348];
          freqs.forEach((f, idx) => {
            const osc = ctx.createOscillator();
            osc.type = 'sine';
            osc.frequency.value = f;
            const g = ctx.createGain();
            g.gain.value = idx === 0 ? 0.14 : 0.07;
            osc.connect(g);
            g.connect(layerGain);
            osc.start();
            nodes.push(osc);
          });
          targetGain = 0.3;
        }

        layerGain.gain.linearRampToValueAtTime(targetGain, now + 0.6);
        this.layers[id] = { gain: layerGain, nodes };
      },

      stopLayer(id) {
        const layer = this.layers[id];
        if (!layer || !this.ctx) return;
        const now = this.ctx.currentTime;
        try {
          layer.gain.gain.cancelScheduledValues(now);
          layer.gain.gain.setValueAtTime(layer.gain.gain.value, now);
          layer.gain.gain.linearRampToValueAtTime(0.0001, now + 0.35);
        } catch (e) {}
        const nodesToStop = layer.nodes;
        const gainNode = layer.gain;
        delete this.layers[id];
        setTimeout(() => {
          nodesToStop.forEach(n => { try { n.stop(); n.disconnect(); } catch (e) {} });
          try { gainNode.disconnect(); } catch (e) {}
        }, 420);
      },

      stopAll() {
        Object.keys(this.layers).forEach(id => this.stopLayer(id));
      },

      setMasterVolume(vol) {
        if (!this.masterGain || !this.ctx) return;
        this.masterGain.gain.setTargetAtTime(Math.max(0, Math.min(1, vol)), this.ctx.currentTime, 0.05);
      },

      playChime(style = 'bright') {
        const ctx = this.ensureContext();
        if (!ctx) return;
        const now = ctx.currentTime;

        const playTone = (freq, startOffset, duration, type = 'sine', peak = 0.18) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = type;
          osc.frequency.setValueAtTime(freq, now + startOffset);
          gain.gain.setValueAtTime(0.0001, now + startOffset);
          gain.gain.linearRampToValueAtTime(peak, now + startOffset + 0.03);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + duration);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(now + startOffset);
          osc.stop(now + startOffset + duration + 0.05);
        };

        if (style === 'bowl') {
          playTone(220, 0, 2.8, 'sine', 0.22);
          playTone(442, 0.02, 2.3, 'sine', 0.09);
          playTone(659, 0.04, 1.8, 'triangle', 0.04);
        } else if (style === 'marimba') {
          playTone(523.25, 0, 0.35, 'triangle', 0.2);
          playTone(659.25, 0.14, 0.35, 'triangle', 0.2);
          playTone(783.99, 0.28, 0.55, 'triangle', 0.22);
        } else if (style === 'windchime') {
          [880, 1046.5, 1318.5, 1567.98, 1760].forEach((f, i) => {
            playTone(f, i * 0.09, 1.2, 'sine', 0.1);
          });
        } else {
          // Bright chime
          playTone(587.33, 0, 0.8, 'sine', 0.18);
          playTone(880, 0.16, 1.1, 'sine', 0.16);
        }
      },

      playUiSound(type) {
        if (!timerState.uiSounds) return;
        const ctx = this.ensureContext();
        if (!ctx) return;
        const now = ctx.currentTime;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        if (type === 'check') {
          osc.frequency.setValueAtTime(520, now);
          osc.frequency.exponentialRampToValueAtTime(780, now + 0.08);
          gain.gain.setValueAtTime(0.0001, now);
          gain.gain.linearRampToValueAtTime(0.08, now + 0.015);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(now);
          osc.stop(now + 0.16);
        } else if (type === 'start') {
          osc.frequency.setValueAtTime(440, now);
          osc.frequency.exponentialRampToValueAtTime(660, now + 0.1);
          gain.gain.setValueAtTime(0.0001, now);
          gain.gain.linearRampToValueAtTime(0.07, now + 0.02);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(now);
          osc.stop(now + 0.2);
        }
      }
    };

    // =========================================================================
    // 3C. FOCUS TIMER STATE & DISTRACTION-FREE FOCUS MODE
    // =========================================================================
    const timerState = {
      mode: 'pomodoro', // 'pomodoro' | 'deep' | 'custom' | 'stopwatch'
      phase: 'focus',   // 'focus' | 'break'
      customFocusMins: 30,
      customBreakMins: 5,
      totalSeconds: 25 * 60,
      remainingSeconds: 25 * 60,
      elapsedSeconds: 0,
      isRunning: false,
      intervalId: null,
      linkedValue: 'none',
      taskNote: '',
      autoCheckHabit: true,
      activeAmbients: [],
      ambientVolume: 0.45,
      chimeStyle: 'bright',
      soundChime: true,
      uiSounds: true,
      focusModeOpen: false,
      studyRunLogId: null,
      studyUnsaved: 0,
      lastTickTs: 0
    };

    function formatTimerClock(totalSecs) {
      const s = Math.max(0, Math.floor(totalSecs));
      const hrs = Math.floor(s / 3600);
      const mins = Math.floor((s % 3600) / 60);
      const secs = s % 60;
      if (hrs > 0) {
        return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
      }
      return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    }

    function getPhaseDurationSeconds() {
      if (timerState.mode === 'pomodoro') return (timerState.phase === 'break' ? 5 : 25) * 60;
      if (timerState.mode === 'deep') return (timerState.phase === 'break' ? 10 : 50) * 60;
      if (timerState.mode === 'custom') {
        const mins = timerState.phase === 'break' ? timerState.customBreakMins : timerState.customFocusMins;
        return Math.max(1, mins) * 60;
      }
      return 0;
    }

    function getLinkedInfo() {
      const val = timerState.linkedValue || 'none';
      if (val.startsWith('habit:')) {
        const id = val.slice(6);
        const h = state.habits.find(item => item.id === id);
        if (h) return { linkedType: 'habit', linkedId: h.id, linkedName: h.name };
      } else if (val.startsWith('goal:')) {
        const id = val.slice(5);
        const g = state.goals.find(item => item.id === id);
        if (g) return { linkedType: 'goal', linkedId: g.id, linkedName: g.title };
      }
      if (val.startsWith('study:')) {
        const sl = parseStudyLink();
        if (sl) return { linkedType: 'subject', linkedId: sl.subject.id, linkedName: studyLabel(sl.subject, sl.topic ? sl.topic.id : '') };
      }
      return { linkedType: 'none', linkedId: '', linkedName: '' };
    }

    function setTimerMode(mode) {
      pauseTimer();
      endStudyRun();
      timerState.mode = mode;
      timerState.phase = 'focus';
      timerState.elapsedSeconds = 0;
      timerState.totalSeconds = getPhaseDurationSeconds();
      timerState.remainingSeconds = timerState.totalSeconds;
      renderCurrentView();
      updateTimerDOM();
    }

    function setTimerPhase(phase) {
      pauseTimer();
      endStudyRun();
      timerState.phase = phase;
      timerState.elapsedSeconds = 0;
      timerState.totalSeconds = getPhaseDurationSeconds();
      timerState.remainingSeconds = timerState.totalSeconds;
      renderCurrentView();
      updateTimerDOM();
    }

    function updateCustomDurations(focusMins, breakMins) {
      timerState.customFocusMins = Math.max(1, Math.min(180, parseInt(focusMins, 10) || 25));
      timerState.customBreakMins = Math.max(1, Math.min(60, parseInt(breakMins, 10) || 5));
      if (!timerState.isRunning && timerState.mode === 'custom') {
        timerState.totalSeconds = getPhaseDurationSeconds();
        timerState.remainingSeconds = timerState.totalSeconds;
        updateTimerDOM();
      }
    }

    function startTimer() {
      if (timerState.isRunning) return;
      timerState.isRunning = true;
      AudioEngine.playUiSound('start');
      timerState.lastTickTs = Date.now();
      timerState.intervalId = setInterval(timerTick, 1000);
      updateTimerDOM();
      pipSyncSession();
    }

    function pauseTimer() {
      timerState.isRunning = false;
      if (timerState.studyUnsaved) flushStudySave();
      if (timerState.intervalId) {
        clearInterval(timerState.intervalId);
        timerState.intervalId = null;
      }
      updateTimerDOM();
      pipSyncSession();
    }

    function toggleTimerStartPause() {
      if (timerState.isRunning) pauseTimer();
      else startTimer();
    }

    function resetTimer() {
      pauseTimer();
      endStudyRun();
      closePip();
      timerState.elapsedSeconds = 0;
      timerState.totalSeconds = getPhaseDurationSeconds();
      timerState.remainingSeconds = timerState.totalSeconds;
      updateTimerDOM();
    }

    function completeFocusSession(isManual = false) {
      pauseTimer();
      endStudyRun();
      closePip();
      if (timerState.soundChime) {
        AudioEngine.playChime(timerState.chimeStyle);
      }

      const isFocusPhase = timerState.mode === 'stopwatch' || timerState.phase === 'focus';
      if (!isManual) notifyUser(isFocusPhase ? 'Focus session complete 🌿' : 'Break is over', isFocusPhase ? (getLinkedInfo().linkedName || 'Nice work — take a short break.') : 'Ready for the next focus block?');
      if (isFocusPhase) {
        let mins = 0;
        if (timerState.mode === 'stopwatch') {
          mins = Math.max(1, Math.round(timerState.elapsedSeconds / 60));
        } else if (isManual && timerState.elapsedSeconds > 0) {
          mins = Math.max(1, Math.round(timerState.elapsedSeconds / 60));
        } else {
          mins = Math.max(1, Math.round(timerState.totalSeconds / 60));
        }

        const linked = getLinkedInfo();
        const modeNames = { pomodoro: 'Pomodoro', deep: 'Deep Work', custom: 'Custom Focus', stopwatch: 'Stopwatch' };
        const session = {
          id: 'f_' + Date.now(),
          date: getTodayKey(),
          timestamp: new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }),
          durationMinutes: mins,
          mode: modeNames[timerState.mode] || 'Focus',
          linkedType: linked.linkedType,
          linkedId: linked.linkedId,
          linkedName: linked.linkedName,
          taskNote: timerState.taskNote.trim()
        };

        if (!Array.isArray(state.focusSessions)) state.focusSessions = [];
        state.focusSessions.unshift(session);

        // Auto-check linked habit for today if enabled
        if (timerState.autoCheckHabit && linked.linkedType === 'habit' && linked.linkedId) {
          const habit = state.habits.find(h => h.id === linked.linkedId);
          const todayKey = getTodayKey();
          if (habit && !habit.completedDates.includes(todayKey)) {
            habit.completedDates.push(todayKey);
          }
        }

        saveState();
        showToast(`Logged ${mins}m focus session!`);

        // Flip to break if countdown finished automatically
        if (!isManual && timerState.mode !== 'stopwatch') {
          timerState.phase = 'break';
        }
      } else {
        showToast('Break complete — ready to focus!');
        timerState.phase = 'focus';
      }

      timerState.elapsedSeconds = 0;
      timerState.totalSeconds = getPhaseDurationSeconds();
      timerState.remainingSeconds = timerState.totalSeconds;
      renderCurrentView();
      updateTimerDOM();
    }

    function toggleAmbientLayer(id) {
      const idx = timerState.activeAmbients.indexOf(id);
      if (idx > -1) {
        timerState.activeAmbients.splice(idx, 1);
        AudioEngine.stopLayer(id);
      } else {
        timerState.activeAmbients.push(id);
        AudioEngine.startLayer(id);
      }
      if (activeTab === 'focus') renderCurrentView();
      updateTimerDOM();
    }

    function clearAllAmbients() {
      timerState.activeAmbients = [];
      AudioEngine.stopAll();
      if (activeTab === 'focus') renderCurrentView();
      updateTimerDOM();
    }

    function setAmbientVolume(val) {
      timerState.ambientVolume = parseFloat(val);
      AudioEngine.setMasterVolume(timerState.ambientVolume);
      const label = document.getElementById('ambient-volume-val');
      if (label) label.textContent = `${Math.round(timerState.ambientVolume * 100)}%`;
    }

    function previewChime() {
      AudioEngine.playChime(timerState.chimeStyle);
    }

    function cycleAmbientSound() {
      focusPresetIdx = (focusPresetIdx + 1) % FOCUS_AMBIENT_PRESETS.length;
      const preset = FOCUS_AMBIENT_PRESETS[focusPresetIdx];
      AudioEngine.stopAll();
      timerState.activeAmbients = [...preset.layers];
      timerState.activeAmbients.forEach(id => AudioEngine.startLayer(id));
      if (activeTab === 'focus') renderCurrentView();
      updateTimerDOM();
      showToast(`Ambient: ${preset.label}`);
    }

    function toggleFocusMode(open) {
      timerState.focusModeOpen = open;
      const overlay = document.getElementById('focus-mode-overlay');
      if (!overlay) return;
      overlay.classList.toggle('hidden', !open);
      updateTimerDOM();
    }

    function updateTimerDOM() {
      const displayClock = timerState.mode === 'stopwatch'
        ? formatTimerClock(timerState.elapsedSeconds)
        : formatTimerClock(timerState.remainingSeconds);

      const progress = timerState.mode === 'stopwatch'
        ? (timerState.elapsedSeconds % 3600) / 3600
        : 1 - (timerState.remainingSeconds / Math.max(1, timerState.totalSeconds));

      // Focus tab elements
      const displayEl = document.getElementById('timer-display');
      if (displayEl) displayEl.textContent = displayClock;

      const ringEl = document.getElementById('timer-ring-progress');
      if (ringEl) {
        const circ = 2 * Math.PI * 92;
        ringEl.setAttribute('stroke-dashoffset', String(circ * (1 - progress)));
        ringEl.setAttribute('stroke', timerState.phase === 'break' ? 'var(--calm)' : 'var(--accent)');
      }

      const toggleBtn = document.getElementById('timer-toggle-btn');
      if (toggleBtn) toggleBtn.textContent = timerState.isRunning ? 'Pause' : 'Start';

      // Sidebar live countdown badge
      const badgeEl = document.getElementById('sidebar-timer-badge');
      if (badgeEl) {
        badgeEl.textContent = displayClock;
        if (timerState.isRunning) badgeEl.classList.remove('hidden');
        else badgeEl.classList.add('hidden');
      }

      // Distraction-Free Focus Mode overlay elements
      const ovDisplay = document.getElementById('focus-overlay-display');
      if (ovDisplay) ovDisplay.textContent = displayClock;

      const ovRing = document.getElementById('focus-overlay-ring');
      if (ovRing) {
        const circOv = 2 * Math.PI * 98;
        ovRing.setAttribute('stroke-dashoffset', String(circOv * (1 - progress)));
        ovRing.setAttribute('stroke', timerState.phase === 'break' ? '#9ABED6' : '#8CCAB4');
      }

      const ovBtn = document.getElementById('focus-overlay-toggle-btn');
      if (ovBtn) ovBtn.textContent = timerState.isRunning ? 'Pause' : 'Start';

      const ovPhase = document.getElementById('focus-overlay-phase');
      if (ovPhase) {
        ovPhase.textContent = timerState.mode === 'stopwatch'
          ? 'Stopwatch Session'
          : (timerState.phase === 'break' ? 'Rest & Recharge' : 'Focus Session');
      }

      const ovModeLabel = document.getElementById('focus-overlay-mode-label');
      if (ovModeLabel) {
        const labels = { pomodoro: 'Pomodoro', deep: 'Deep Work', custom: 'Custom Timer', stopwatch: 'Stopwatch' };
        ovModeLabel.textContent = labels[timerState.mode] || 'Focus';
      }

      // Integrated Library right-panel timer
      const libDisp = document.getElementById('lib-timer-display');
      if (libDisp) libDisp.textContent = displayClock;
      const libBtn = document.getElementById('lib-timer-btn');
      if (libBtn) libBtn.textContent = timerState.isRunning ? 'Pause' : 'Start';
      const libSub = document.getElementById('lib-timer-status');
      if (libSub) {
        libSub.textContent = timerState.isRunning
          ? (timerState.phase === 'break' ? 'On a short break' : 'In a focus session')
          : 'Ready to focus';
      }

      const ovTask = document.getElementById('focus-overlay-task');
      if (ovTask) {
        const linked = getLinkedInfo();
        ovTask.textContent = timerState.taskNote.trim() || linked.linkedName || 'Deep Focus Session';
      }

      const ovSoundLabel = document.getElementById('focus-overlay-sound-label');
      if (ovSoundLabel) {
        if (timerState.activeAmbients.length === 0) {
          ovSoundLabel.textContent = 'Ambient: Off';
        } else {
          const names = timerState.activeAmbients
            .map(id => (AMBIENT_CATALOG.find(a => a.id === id) || {}).label)
            .filter(Boolean);
          ovSoundLabel.textContent = `Ambient: ${names.join(' + ')}`;
        }
      }
      updateStudyLiveDOM();
      updatePlanLiveDOM();
      updatePipUI();
    }

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && timerState.focusModeOpen) {
        toggleFocusMode(false);
        return;
      }
      const tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : '';
      if (isPasscodeGateLocked() || document.getElementById('welcome-overlay')) return;
      const isTyping = tag === 'input' || tag === 'textarea' || tag === 'select';
      if (!isTyping && (e.key === 'f' || e.key === 'F') && !timerState.focusModeOpen) {
        e.preventDefault();
        toggleFocusMode(true);
      }
    });

