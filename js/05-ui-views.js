    // =========================================================================
    // 4. THEME & UI UTILITIES
    // =========================================================================
    function applyTheme() {
      const root = document.documentElement;
      const isDark = state.theme === 'dark';
      root.classList.toggle('dark', isDark);
      root.classList.toggle('light', !isDark);

      const meta = document.getElementById('meta-theme-color');
      if (meta) meta.setAttribute('content', isDark ? '#131311' : '#F5F2EC');

      const lightBtn = document.getElementById('theme-btn-light');
      const darkBtn = document.getElementById('theme-btn-dark');
      if (lightBtn) lightBtn.classList.toggle('active', !isDark);
      if (darkBtn) darkBtn.classList.toggle('active', isDark);
    }

    function toggleTheme(forcedTheme) {
      state.theme = (forcedTheme === 'light' || forcedTheme === 'dark')
        ? forcedTheme
        : (state.theme === 'dark' ? 'light' : 'dark');
      saveState();
      applyTheme();
      renderCurrentView();
    }

    const SIDEBAR_COLLAPSE_KEY = 'saturn_sidebar_collapsed';
    function applyDesktopSidebar(collapsed) {
      const sb = document.getElementById('sidebar');
      const btn = document.getElementById('sidebar-collapse-btn');
      if (!sb) return;
      sb.classList.toggle('sidebar-collapsed', !!collapsed);
      if (btn) btn.title = collapsed ? 'Expand sidebar' : 'Shrink sidebar';
    }
    function toggleDesktopSidebar() {
      const sb = document.getElementById('sidebar');
      if (!sb) return;
      const next = !sb.classList.contains('sidebar-collapsed');
      applyDesktopSidebar(next);
      try { localStorage.setItem(SIDEBAR_COLLAPSE_KEY, next ? '1' : '0'); } catch (e) { /* ignore */ }
    }
    window.addEventListener('DOMContentLoaded', () => {
      try {
        if (localStorage.getItem(SIDEBAR_COLLAPSE_KEY) === '1') applyDesktopSidebar(true);
      } catch (e) { /* ignore */ }
    });

    function toggleSidebar(open) {
      const sidebar = document.getElementById('sidebar');
      const backdrop = document.getElementById('mobile-backdrop');
      if (!sidebar || !backdrop) return;
      sidebar.classList.toggle('open', !!open);
      backdrop.classList.toggle('hidden', !open);
    }

    function rotateIntention() {
      intentionIndex = (intentionIndex + 1) % DAILY_INTENTIONS.length;
      const el = document.getElementById('dash-intention-text') || document.getElementById('sidebar-intention-text');
      if (el) el.textContent = DAILY_INTENTIONS[intentionIndex];
    }

    function showToast(message) {
      const container = document.getElementById('toast-container');
      if (!container) return;
      const el = document.createElement('div');
      el.className = 'toast';
      el.textContent = message;
      container.appendChild(el);
      setTimeout(() => {
        el.style.opacity = '0';
        el.style.transform = 'translateY(6px)';
        setTimeout(() => el.remove(), 280);
      }, 2500);
    }

    function openModal(html) {
      const overlay = document.getElementById('modal-overlay');
      const box = document.getElementById('modal-box');
      if (!overlay || !box) return;
      box.innerHTML = html;
      overlay.classList.remove('hidden');
    }

    function closeModal() {
      const overlay = document.getElementById('modal-overlay');
      if (!overlay) return;
      overlay.classList.add('hidden');
    }

    document.getElementById('modal-overlay').addEventListener('click', (e) => {
      if (e.target.id === 'modal-overlay') closeModal();
    });

    function destroyCharts() {
      activeCharts.forEach(c => c.destroy());
      activeCharts = [];
      if (typeof SaturnLibrary3D !== 'undefined' && activeTab !== 'rooms') {
        SaturnLibrary3D.dispose();
      }
    }

    // =========================================================================
    // 5. NAVIGATION, SIDEBAR & VIEW ROUTER
    // =========================================================================
    function renderSidebar() {
      const m = computeMetrics();

      const activeNav = NAV_ITEMS.find(item => item.id === activeTab);
      const mobileTitleEl = document.getElementById('mobile-header-title');
      if (mobileTitleEl && activeNav) mobileTitleEl.textContent = activeNav.label;

      const profileSlot = document.getElementById('sidebar-profile-slot');
      if (profileSlot) {
        profileSlot.innerHTML = profileChipHtml();
      }

      const navEl = document.getElementById('sidebar-nav');
      if (!navEl) return;

      const groups = ['STUDY', 'LIFE', 'INSIGHTS'];
      const liveClock = timerState.mode === 'stopwatch'
        ? formatTimerClock(timerState.elapsedSeconds)
        : formatTimerClock(timerState.remainingSeconds);

      navEl.innerHTML = groups.map(group => {
        const items = NAV_ITEMS.filter(item => item.group === group);
        return `
          <div class="nav-group">
            <div class="nav-group-label">${group}</div>
            ${items.map(item => {
              const isActive = item.id === activeTab;
              let badgeHtml = '';

              if (item.id === 'habits') {
                badgeHtml = `<span class="nav-badge ${m.completedToday === m.totalHabits && m.totalHabits > 0 ? 'nav-badge-ok' : ''}">${m.completedToday}/${m.totalHabits}</span>`;
              } else if (item.id === 'studies') {
                const stuSecs = studySecondsToday('all');
                badgeHtml = stuSecs >= 60 ? `<span class="nav-badge">${fmtStudyTime(stuSecs)}</span>` : '';
              } else if (item.id === 'rooms') {
                const hereN = typeof roomHereCount === 'function' ? roomHereCount() : 0;
                badgeHtml = hereN > 0 ? `<span class="nav-badge nav-badge-ok">${hereN}</span>` : '';
              } else if (item.id === 'tasks') {
                const openN = openTodoCount();
                badgeHtml = openN > 0 ? `<span class="nav-badge">${openN}</span>` : '';
              } else if (item.id === 'goals') {
                badgeHtml = `<span class="nav-badge">${m.activeGoalsCount}</span>`;
              } else if (item.id === 'focus') {
                badgeHtml = `<span id="sidebar-timer-badge" class="nav-badge nav-badge-live ${timerState.isRunning ? '' : 'hidden'}">${liveClock}</span>`;
              }

              return `
                <button type="button" onclick="switchTab('${item.id}')" title="${item.label}" class="nav-item ${isActive ? 'active' : ''}">
                  <span class="nav-item-main">
                    <svg class="nav-item-icon" fill="none" stroke="currentColor" stroke-width="1.85" viewBox="0 0 24 24">
                      ${item.icon}
                    </svg>
                    <span class="sb-hide truncate">${item.label}</span>
                  </span>
                  ${badgeHtml}
                </button>
              `;
            }).join('')}
          </div>
        `;
      }).join('');
    }

    function switchTab(tabId) {
      activeTab = tabId;
      toggleSidebar(false);
      renderCurrentView();
      const mainEl = document.getElementById('main-content');
      if (mainEl) mainEl.scrollTop = 0;
    }

    function renderCurrentView() {
      destroyCharts();
      checkAchievements();
      renderSidebar();
      const container = document.getElementById('main-content');
      if (!container) return;

      if (activeTab === 'dashboard') renderDashboard(container);
      else if (activeTab === 'habits') renderHabits(container);
      else if (activeTab === 'focus') renderFocus(container);
      else if (activeTab === 'studies') renderStudies(container);
      else if (activeTab === 'pillars') renderPillars(container);
      else if (activeTab === 'goals') renderGoals(container);
      else if (activeTab === 'journal') renderJournal(container);
      else if (activeTab === 'analytics') renderAnalytics(container);
      else if (activeTab === 'tasks') renderTasks(container);
      else if (activeTab === 'wellness') renderWellness(container);
      else if (activeTab === 'rooms') renderRooms(container);
      else if (activeTab === 'ai') renderAiTutorView(container);

      afterViewRender();
      updateTimerDOM();
      syncAiFloatingUi();
    }

    // =========================================================================
    // 6. VIEW 1: DASHBOARD
    // =========================================================================
    let dashboardDraftMood = 4;

    function renderDashboard(container) {
      const m = computeMetrics();
      const hour = new Date().getHours();
      const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';

      const ringRadius = 42;
      const ringCirc = 2 * Math.PI * ringRadius;
      const ringOffset = ringCirc * (1 - m.idealLifeScore / 100);

      const activeGoals = state.goals.filter(g => g.status === 'active').slice(0, 4);
      const todayHabits = state.habits;

      container.innerHTML = `
        <div class="view-section">
          <div class="page-header">
            <div>
              <h1 class="page-title">${greeting}${profileGreetName()}</h1>
              <p class="page-subtitle">${formatReadableDate(m.today)} — settle into one calm block at a time.</p>
            </div>
            <div class="page-actions">
              <button type="button" onclick="quickStartStudy()" class="btn btn-primary">
                <svg fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M5.25 5.653c0-.856.917-1.398 1.667-.986l11.54 6.348a1.125 1.125 0 010 1.971l-11.54 6.347a1.125 1.125 0 01-1.667-.985V5.653z"/></svg>
                Start studying
              </button>
              <button type="button" onclick="switchTab('focus')" class="btn btn-secondary">
                <svg fill="none" stroke="currentColor" stroke-width="1.9" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M12 6v6h4.5m4.5 0a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
                Focus timer
              </button>
            </div>
          </div>

          ${welcomeCardHtml()}

          ${dashboardStudyHeroHtml()}

          ${dashboardBannerHtml()}

          ${dashboardExtrasHtml()}

          ${lifeDividerHtml()}

          <div class="card balance-card">
            <div class="balance-main">
              <div class="ring-box-lg" style="position:relative;">
                <svg class="ring-svg" viewBox="0 0 100 100">
                  <circle cx="50" cy="50" r="${ringRadius}" fill="none" stroke-width="7" class="ring-track" />
                  <circle cx="50" cy="50" r="${ringRadius}" fill="none" stroke="var(--accent)" stroke-width="7" stroke-linecap="round"
                    stroke-dasharray="${ringCirc}" stroke-dashoffset="${ringOffset}" style="transition: stroke-dashoffset 700ms ease;" />
                </svg>
                <div class="ring-center">
                  <span class="font-display tabular-nums" style="font-size:26px;font-weight:500;line-height:1;">${m.idealLifeScore}%</span>
                  <span style="font-size:10px;text-transform:uppercase;letter-spacing:0.06em;color:var(--text-muted);margin-top:3px;">Balance</span>
                </div>
              </div>
              <div class="stack-xs min-w-0">
                <h2 class="card-title-serif">
                  ${m.idealLifeScore >= 80 ? 'Steady and well-balanced' : m.idealLifeScore >= 50 ? 'Good rhythm today' : 'A fresh page for today'}
                </h2>
                <p class="field-hint" style="max-width:440px;">
                  Blends today&rsquo;s habits (40%), active goal progress (30%), and your six life areas (30%).
                </p>
              </div>
            </div>
            <div class="balance-metrics">
              <div class="balance-pill">
                <div class="balance-pill-val">${m.habitPct}%</div>
                <div class="balance-pill-label">Habits</div>
              </div>
              <div class="balance-pill">
                <div class="balance-pill-val">${m.goalPct}%</div>
                <div class="balance-pill-label">Goals</div>
              </div>
              <div class="balance-pill">
                <div class="balance-pill-val">${m.pillarBalancePct}%</div>
                <div class="balance-pill-label">Balance</div>
              </div>
            </div>
          </div>

          <div class="grid-4">
            <div class="stat-card">
              <div class="stat-label">Habits today</div>
              <div class="stat-main">
                <span class="stat-value">${m.completedToday}/${m.totalHabits}</span>
                <span class="badge badge-accent">${m.habitPct}%</span>
              </div>
              <div class="progress progress-sm" style="margin-top:10px;"><div class="progress-fill" style="width:${m.habitPct}%"></div></div>
            </div>

            <div class="stat-card clickable" onclick="switchTab('focus')">
              <div class="stat-label">Focus today</div>
              <div class="stat-main">
                <span class="stat-value">${m.focusMinutesToday} <span class="stat-unit">min</span></span>
                <span class="badge badge-ok">${m.focusSessionsTodayCount} block${m.focusSessionsTodayCount === 1 ? '' : 's'}</span>
              </div>
              <div class="stat-foot">Open Focus Timer &rarr;</div>
            </div>

            <div class="stat-card">
              <div class="stat-label">Active goals</div>
              <div class="stat-main">
                <span class="stat-value">${m.activeGoalsCount}</span>
                <span class="badge badge-calm">${m.goalPct}% avg</span>
              </div>
              <div class="progress progress-sm" style="margin-top:10px;"><div class="progress-fill progress-fill-calm" style="width:${m.goalPct}%"></div></div>
            </div>

            <div class="stat-card">
              <div class="stat-label">Life balance</div>
              <div class="stat-main">
                <span class="stat-value">${m.pillarAvg} <span class="stat-unit">/ 10</span></span>
                <span class="badge badge-warm">${m.overallStreak}d streak</span>
              </div>
              <div class="stat-foot">Across 6 life areas</div>
            </div>
          </div>

          <div class="grid-dash-main">
            <div class="stack-md">
              <div class="card card-pad stack-md">
                <div class="row-between">
                  <div>
                    <h2 class="card-title">Today&rsquo;s habits</h2>
                    <p class="card-sub">Tap to mark done for today</p>
                  </div>
                  <button type="button" onclick="switchTab('habits')" class="link-btn">View all &rarr;</button>
                </div>
                <div class="stack-xs">
                  ${todayHabits.length === 0 ? `
                    <div class="empty-state" style="padding:20px 10px;">
                      <p class="empty-state-sub">No habits yet. <button type="button" onclick="openAddHabitModal()" class="link-btn">Add your first habit</button></p>
                    </div>
                  ` : todayHabits.map(h => {
                    const done = h.completedDates.includes(m.today);
                    const p = PILLAR_META[h.pillarId] || PILLAR_META.health;
                    const streak = getHabitStreak(h);
                    return `
                      <div class="habit-row ${done ? 'done' : ''}">
                        <button type="button" onclick="toggleHabitDate('${h.id}', '${m.today}')" class="row flex-1 min-w-0 text-left">
                          <span class="habit-check ${done ? 'checked' : ''}">
                            <svg fill="none" stroke="currentColor" stroke-width="3" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M4.5 12.75l6 6 9-13.5"/></svg>
                          </span>
                          <div class="min-w-0">
                            <div class="truncate ${done ? 'strike' : ''}" style="font-size:13.5px;font-weight:500;">${escapeHtml(h.name)}</div>
                            <span class="badge ${p.bg}" style="margin-top:2px;font-size:10.5px;">${p.name}</span>
                          </div>
                        </button>
                        <span class="badge badge-warm shrink-0">${streak}d</span>
                      </div>
                    `;
                  }).join('')}
                </div>
              </div>

              <form onsubmit="handleDashboardCheckIn(event)" class="card card-pad stack-md">
                <div class="row-between">
                  <div>
                    <h2 class="card-title">Quick check-in</h2>
                    <p class="card-sub">Log your mood straight to your journal</p>
                  </div>
                  <button type="button" onclick="switchTab('journal')" class="link-btn">Journal &rarr;</button>
                </div>

                <div id="dash-mood-picker" class="grid-moods">
                  ${MOODS.map(mood => `
                    <button type="button" data-mood="${mood.value}" onclick="selectDashboardMood(${mood.value})" class="mood-btn ${dashboardDraftMood === mood.value ? 'selected' : ''}">
                      <span class="mood-emoji">${mood.emoji}</span>
                      <span class="mood-label">${mood.label}</span>
                    </button>
                  `).join('')}
                </div>

                <div>
                  <div class="row-between" style="font-size:12px;margin-bottom:4px;">
                    <span class="text-muted">Energy level</span>
                    <span id="dash-energy-val" class="text-accent tabular-nums" style="font-weight:600;">7/10</span>
                  </div>
                  <input id="dash-energy-input" type="range" min="1" max="10" value="7"
                    oninput="document.getElementById('dash-energy-val').textContent = this.value + '/10'"
                    class="range-input" />
                </div>

                <div class="row-wrap" style="gap:8px;">
                  <input id="dash-win-input" type="text" required placeholder="One small win so far today&hellip;" class="field flex-1" style="min-width:180px;" />
                  <button type="submit" class="btn btn-primary">Save check-in</button>
                </div>
              </form>
            </div>

            <div class="stack-md">
              <div class="card card-pad stack-sm">
                <div class="row-between">
                  <div>
                    <h2 class="card-title">Life balance</h2>
                    <p class="card-sub">Where you are vs your target</p>
                  </div>
                  <button type="button" onclick="switchTab('pillars')" class="link-btn">Adjust &rarr;</button>
                </div>
                <div style="height:236px;position:relative;">
                  <canvas id="dashboard-radar-chart"></canvas>
                </div>
              </div>

              <div class="card card-pad stack-md">
                <div class="row-between">
                  <h2 class="card-title">Active goals</h2>
                  <button type="button" onclick="switchTab('goals')" class="link-btn">All goals &rarr;</button>
                </div>
                <div class="stack-sm">
                  ${activeGoals.length === 0 ? `
                    <p class="field-hint text-center" style="padding:12px 0;">No active goals yet.</p>
                  ` : activeGoals.map(g => {
                    const p = PILLAR_META[g.pillarId] || PILLAR_META.growth;
                    return `
                      <div class="stack-xs">
                        <div class="row-between" style="font-size:12.5px;">
                          <span class="truncate" style="font-weight:500;">${escapeHtml(g.title)}</span>
                          <span class="text-accent tabular-nums shrink-0" style="font-weight:700;">${g.progress}%</span>
                        </div>
                        <div class="progress progress-sm">
                          <div class="progress-fill" style="width:${g.progress}%;background:${p.color};"></div>
                        </div>
                      </div>
                    `;
                  }).join('')}
                </div>
              </div>
            </div>
          </div>

          ${dashboardAchievementsHtml()}
        </div>
      `;

      renderRadarChart('dashboard-radar-chart', true);
    }

    function selectDashboardMood(val) {
      dashboardDraftMood = val;
      document.querySelectorAll('#dash-mood-picker button').forEach(btn => {
        btn.classList.toggle('selected', parseInt(btn.dataset.mood, 10) === val);
      });
    }

    function handleDashboardCheckIn(e) {
      e.preventDefault();
      const winInput = document.getElementById('dash-win-input');
      const energyInput = document.getElementById('dash-energy-input');
      const topWin = winInput ? winInput.value.trim() : '';
      if (!topWin) return;

      state.journal.unshift({
        id: 'j_' + Date.now(),
        date: getTodayKey(),
        mood: dashboardDraftMood,
        energy: parseInt(energyInput ? energyInput.value : 7, 10) || 7,
        topWin,
        gratitude: '',
        reflection: ''
      });
      saveState();
      showToast('Check-in saved to Journal!');
      renderCurrentView();
    }

    // =========================================================================
    // 7. VIEW 2: DAILY HABITS TRACKER (CARD-FIRST + DATE STRIP + OPTIONAL GRID)
    // =========================================================================
    function renderHabits(container) {
      const todayKey = getTodayKey();
      const past7 = getPastDateKeys(7);
      const past30 = getPastDateKeys(30);

      if (!past7.includes(uiFilters.habitDate)) {
        uiFilters.habitDate = todayKey;
      }
      const selectedDate = uiFilters.habitDate;
      const isViewingToday = selectedDate === todayKey;

      const filteredHabits = state.habits.filter(h => {
        const matchPillar = uiFilters.habitPillar === 'all' || h.pillarId === uiFilters.habitPillar;
        const slot = TIME_SLOTS[h.timeOfDay] ? h.timeOfDay : 'anytime';
        const matchTime = uiFilters.habitTime === 'all' || slot === uiFilters.habitTime;
        return matchPillar && matchTime;
      });

      const totalForSelected = state.habits.length;
      const doneForSelected = state.habits.filter(h => h.completedDates.includes(selectedDate)).length;
      const selectedPct = totalForSelected ? Math.round((doneForSelected / totalForSelected) * 100) : 0;

      const slotOrder = ['morning', 'afternoon', 'evening', 'anytime'];
      const groupedByTime = slotOrder
        .map(slotKey => ({
          slot: TIME_SLOTS[slotKey],
          items: filteredHabits.filter(h => (TIME_SLOTS[h.timeOfDay] ? h.timeOfDay : 'anytime') === slotKey)
        }))
        .filter(g => g.items.length > 0);

      container.innerHTML = `
        <div class="view-section">
          <div class="page-header">
            <div>
              <h1 class="page-title">Daily habits</h1>
              <p class="page-subtitle">Simple one-tap check-ins grouped by the rhythm of your day.</p>
            </div>
            <div class="page-actions">
              <div class="segmented">
                <button type="button" onclick="uiFilters.habitView='cards'; renderCurrentView()" class="segmented-btn ${uiFilters.habitView === 'cards' ? 'active' : ''}">Daily cards</button>
                <button type="button" onclick="uiFilters.habitView='grid'; renderCurrentView()" class="segmented-btn ${uiFilters.habitView === 'grid' ? 'active' : ''}">Weekly grid</button>
              </div>
              <button type="button" onclick="openAddHabitModal()" class="btn btn-primary">
                <svg fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M12 4.5v15m7.5-7.5h-15"/></svg>
                New habit
              </button>
            </div>
          </div>

          <div class="card card-pad stack-md">
            <div class="row-between" style="flex-wrap:wrap;gap:8px;">
              <div class="row-sm">
                <span class="card-title">${isViewingToday ? 'Today' : formatReadableDate(selectedDate)}</span>
                ${!isViewingToday ? `<button type="button" onclick="setSelectedHabitDate('${todayKey}')" class="btn btn-soft btn-xs">Back to today</button>` : ''}
              </div>
              <div class="row-sm" style="font-size:12.5px;">
                <span style="font-weight:600;">${doneForSelected} of ${totalForSelected} done</span>
                <span class="badge ${selectedPct === 100 && totalForSelected > 0 ? 'badge-ok' : 'badge-accent'}">${selectedPct === 100 && totalForSelected > 0 ? 'All done' : selectedPct + '%'}</span>
              </div>
            </div>
            <div class="progress progress-lg"><div class="progress-fill ${selectedPct === 100 && totalForSelected > 0 ? 'progress-fill-ok' : ''}" style="width:${selectedPct}%"></div></div>
            <div class="grid-week">
              ${past7.map(d => {
                const dateObj = new Date(d + 'T12:00:00');
                const dayShort = dateObj.toLocaleDateString('en-US', { weekday: 'short' });
                const dayNum = dateObj.getDate();
                const isSelected = d === selectedDate;
                const isToday = d === todayKey;
                const doneCnt = state.habits.filter(h => h.completedDates.includes(d)).length;
                const ratio = totalForSelected ? doneCnt / totalForSelected : 0;
                const dotCls = ratio >= 1 ? 'full' : ratio > 0 ? 'some' : '';
                return `
                  <button type="button" onclick="setSelectedHabitDate('${d}')" class="day-pill ${isSelected ? 'selected' : ''}">
                    <span class="day-pill-name">${dayShort}</span>
                    <span class="day-pill-num">${dayNum}</span>
                    <span class="day-pill-dot ${dotCls}"></span>
                    ${isToday && !isSelected ? '<span class="day-pill-today">Today</span>' : ''}
                  </button>
                `;
              }).join('')}
            </div>
          </div>

          <form onsubmit="quickAddHabit(event)" class="card card-pad-sm row-wrap" style="gap:8px;">
            <input id="quick-habit-name" type="text" required placeholder="Quick add a habit (e.g., 15m evening walk)&hellip;" class="field flex-1" style="min-width:200px;" />
            <select id="quick-habit-time" class="field-select field-auto field-sm" style="height:39px;">
              ${Object.values(TIME_SLOTS).map(t => `<option value="${t.id}">${t.icon} ${t.label}</option>`).join('')}
            </select>
            <select id="quick-habit-pillar" class="field-select field-auto field-sm" style="height:39px;">
              ${Object.values(PILLAR_META).map(p => `<option value="${p.id}">${p.name}</option>`).join('')}
            </select>
            <button type="submit" class="btn btn-primary">+ Add</button>
          </form>

          <div class="row-between" style="flex-wrap:wrap;gap:10px;">
            <div class="row-wrap" style="gap:6px;">
              <button type="button" onclick="uiFilters.habitTime='all'; renderCurrentView()" class="btn-pill ${uiFilters.habitTime === 'all' ? 'active' : ''}">All times</button>
              ${Object.values(TIME_SLOTS).map(t => `
                <button type="button" onclick="uiFilters.habitTime='${t.id}'; renderCurrentView()" class="btn-pill ${uiFilters.habitTime === t.id ? 'active' : ''}">${t.icon} ${t.label}</button>
              `).join('')}
            </div>
            <select onchange="uiFilters.habitPillar = this.value; renderCurrentView()" class="field-select field-auto field-sm">
              <option value="all" ${uiFilters.habitPillar === 'all' ? 'selected' : ''}>All life areas</option>
              ${Object.values(PILLAR_META).map(p => `<option value="${p.id}" ${uiFilters.habitPillar === p.id ? 'selected' : ''}>${p.name}</option>`).join('')}
            </select>
          </div>

          ${uiFilters.habitView === 'cards' ? `
            ${groupedByTime.length === 0 ? `
              <div class="card-dashed empty-state">
                ${emptyArt()}
                <div class="empty-state-title">No habits match these filters</div>
                <p class="empty-state-sub">Use the bar above to add a daily habit.</p>
              </div>
            ` : `
              <div class="stack-lg">
                ${groupedByTime.map(group => {
                  const groupDone = group.items.filter(h => h.completedDates.includes(selectedDate)).length;
                  return `
                    <section class="stack-sm">
                      <div class="row-between" style="padding:0 2px;">
                        <h2 style="font-size:11.5px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:var(--text-muted);">${group.slot.icon} ${group.slot.label}</h2>
                        <span style="font-size:11.5px;color:var(--text-muted);font-weight:600;">${groupDone}/${group.items.length} done</span>
                      </div>
                      <div class="grid-2">
                        ${group.items.map(h => {
                          const p = PILLAR_META[h.pillarId] || PILLAR_META.health;
                          const done = h.completedDates.includes(selectedDate);
                          const streak = getHabitStreak(h);
                          const weeklyDone = past7.filter(d => h.completedDates.includes(d)).length;
                          const weeklyTarget = h.target || 5;
                          const weeklyPct = Math.min(100, Math.round((weeklyDone / weeklyTarget) * 100));
                          return `
                            <div class="card card-pad-sm stack-sm ${done ? 'card-done' : ''}">
                              <div class="row-start">
                                <button type="button" onclick="toggleHabitDate('${h.id}', '${selectedDate}')" aria-label="Toggle ${escapeHtml(h.name)} on ${selectedDate}" class="habit-check-lg ${done ? 'checked' : ''}">
                                  <svg fill="none" stroke="currentColor" stroke-width="3" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M4.5 12.75l6 6 9-13.5"/></svg>
                                </button>
                                <div class="flex-1 min-w-0 stack-xs">
                                  <div class="row-between" style="align-items:flex-start;">
                                    <button type="button" onclick="toggleHabitDate('${h.id}', '${selectedDate}')" class="text-left min-w-0">
                                      <h3 class="truncate ${done ? 'strike' : ''}" style="font-size:14px;font-weight:600;">${escapeHtml(h.name)}</h3>
                                    </button>
                                    <div class="row-sm shrink-0" style="gap:2px;">
                                      <button type="button" onclick="startFocusForHabit('${h.id}')" title="Start focus timer" class="btn-icon-sm">
                                        <svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M12 6v6h4.5m4.5 0a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
                                      </button>
                                      <button type="button" onclick="openEditHabitModal('${h.id}')" title="Edit habit" class="btn-icon-sm">
                                        <svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M16.862 4.487l1.687-1.688a1.875 1.875 0 112.652 2.652L6.832 19.82a4.5 4.5 0 01-1.897 1.13l-2.685.8.8-2.685a4.5 4.5 0 011.13-1.897L16.863 4.487z"/></svg>
                                      </button>
                                      <button type="button" onclick="deleteHabit('${h.id}')" title="Delete habit" class="btn-icon-sm btn-icon-danger">
                                        <svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M14.74 9l-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 01-2.244 2.077H8.084a2.25 2.25 0 01-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 00-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 013.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 00-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 00-7.5 0"/></svg>
                                      </button>
                                    </div>
                                  </div>
                                  <div class="row-wrap" style="gap:6px;">
                                    <span class="badge ${p.bg}">${p.name}</span>
                                    <span class="badge badge-warm">${streak}d streak</span>
                                    ${h.studyLink ? `<span class="badge badge-accent" title="Auto-checked by study time">${Math.floor(studySecondsToday(h.studyLink.subjectId) / 60)}/${h.studyLink.minutes} min</span>` : ''}
                                  </div>
                                </div>
                              </div>
                              <div class="row-between" style="padding-top:8px;border-top:1px solid var(--border-subtle);">
                                <div class="row-sm" style="gap:5px;">
                                  ${past7.map(d => {
                                    const isDoneDay = h.completedDates.includes(d);
                                    const isActiveDay = d === selectedDate;
                                    const dayLetter = new Date(d + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'narrow' });
                                    return `<button type="button" onclick="toggleHabitDate('${h.id}', '${d}')" title="${formatReadableDate(d)}" class="day-dot ${isDoneDay ? 'done' : ''} ${isActiveDay ? 'selected' : ''}">${dayLetter}</button>`;
                                  }).join('')}
                                </div>
                                <div class="text-right shrink-0" style="min-width:54px;">
                                  <div style="font-size:11px;font-weight:600;color:${weeklyDone >= weeklyTarget ? 'var(--ok-ink)' : 'var(--text-muted)'};">${weeklyDone}/${weeklyTarget} wk</div>
                                  <div class="progress progress-sm" style="margin-top:3px;"><div class="progress-fill ${weeklyDone >= weeklyTarget ? 'progress-fill-ok' : ''}" style="width:${weeklyPct}%"></div></div>
                                </div>
                              </div>
                            </div>
                          `;
                        }).join('')}
                      </div>
                    </section>
                  `;
                }).join('')}
              </div>
            `}
          ` : `
            <div class="card data-table-wrap">
              <table class="data-table">
                <thead>
                  <tr>
                    <th style="min-width:200px;">Habit</th>
                    ${past7.map((d, i) => {
                      const dateObj = new Date(d + 'T12:00:00');
                      const isToday = i === past7.length - 1;
                      return `<th class="text-center" style="${isToday ? 'color:var(--accent-ink);' : ''}"><div>${dateObj.toLocaleDateString('en-US', { weekday: 'short' })}</div><div style="font-size:10px;opacity:0.75;">${dateObj.getDate()}</div></th>`;
                    }).join('')}
                    <th class="text-center">Streak</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  ${filteredHabits.length === 0 ? `<tr><td colspan="10" class="text-center text-muted" style="padding:28px;">No habits match these filters.</td></tr>` : filteredHabits.map(h => {
                    const p = PILLAR_META[h.pillarId] || PILLAR_META.health;
                    const streak = getHabitStreak(h);
                    return `
                      <tr>
                        <td><div style="font-weight:600;">${escapeHtml(h.name)}</div><span class="badge ${p.bg}" style="margin-top:4px;font-size:10px;">${p.name}</span></td>
                        ${past7.map(d => {
                          const done = h.completedDates.includes(d);
                          return `<td class="text-center"><button type="button" onclick="toggleHabitDate('${h.id}', '${d}')" class="habit-check ${done ? 'checked' : ''}" style="margin:0 auto;width:28px;height:28px;" aria-label="Toggle ${escapeHtml(h.name)} on ${d}"><svg fill="none" stroke="currentColor" stroke-width="2.8" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M4.5 12.75l6 6 9-13.5"/></svg></button></td>`;
                        }).join('')}
                        <td class="text-center"><span class="badge badge-warm">${streak}d</span></td>
                        <td class="text-right" style="white-space:nowrap;">
                          <button type="button" onclick="openEditHabitModal('${h.id}')" class="btn-icon-sm" title="Edit habit"><svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M16.862 4.487l1.687-1.688a1.875 1.875 0 112.652 2.652L6.832 19.82a4.5 4.5 0 01-1.897 1.13l-2.685.8.8-2.685a4.5 4.5 0 011.13-1.897L16.863 4.487z"/></svg></button>
                          <button type="button" onclick="deleteHabit('${h.id}')" class="btn-icon-sm btn-icon-danger" title="Delete habit"><svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M14.74 9l-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 01-2.244 2.077H8.084a2.25 2.25 0 01-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 00-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 013.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 00-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 00-7.5 0"/></svg></button>
                        </td>
                      </tr>`;
                  }).join('')}
                </tbody>
              </table>
            </div>
          `}

          <div class="card card-pad stack-md">
            <div class="row-between" style="flex-wrap:wrap;gap:8px;">
              <div>
                <h2 class="card-title">30-day consistency</h2>
                <p class="card-sub">Daily completion across all habits</p>
              </div>
              <div class="row-sm" style="font-size:11px;color:var(--text-muted);">Less <i class="hm hm-0"></i><i class="hm hm-1"></i><i class="hm hm-2"></i><i class="hm hm-4"></i> More</div>
            </div>
            <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(32px,1fr));gap:6px;">
              ${past30.map(d => {
                const total = state.habits.length || 1;
                const done = state.habits.filter(h => h.completedDates.includes(d)).length;
                const ratio = done / total;
                let bgStyle = 'background:var(--hm-0);color:var(--text-muted);';
                if (ratio > 0 && ratio < 0.4) bgStyle = 'background:var(--hm-1);color:var(--text);';
                else if (ratio >= 0.4 && ratio < 0.75) bgStyle = 'background:var(--hm-2);color:var(--text);';
                else if (ratio >= 0.75) bgStyle = 'background:var(--hm-4);color:#F5F2EC;';
                const dayNum = new Date(d + 'T12:00:00').getDate();
                return `<div title="${formatReadableDate(d)}: ${done}/${state.habits.length} (${Math.round(ratio*100)}%)" style="aspect-ratio:1;border-radius:8px;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:600;${bgStyle}">${dayNum}</div>`;
              }).join('')}
            </div>
          </div>
        </div>
      `;
    }

    function setSelectedHabitDate(dateKey) {
      uiFilters.habitDate = dateKey;
      renderCurrentView();
    }

    function quickAddHabit(e) {
      e.preventDefault();
      const input = document.getElementById('quick-habit-name');
      const name = input ? input.value.trim() : '';
      const timeOfDay = document.getElementById('quick-habit-time')?.value || 'anytime';
      const pillarId = document.getElementById('quick-habit-pillar')?.value || 'health';
      if (!name) return;
      state.habits.push({ id: 'h_' + Date.now(), name, pillarId, timeOfDay, target: 5, completedDates: [] });
      saveState();
      showToast('Habit added!');
      renderCurrentView();
    }

    function startFocusForHabit(habitId) {
      timerState.linkedValue = 'habit:' + habitId;
      switchTab('focus');
      showToast('Linked habit to Focus Timer');
    }

    function toggleHabitDate(habitId, dateKey) {
      const h = state.habits.find(item => item.id === habitId);
      if (!h) return;
      const idx = h.completedDates.indexOf(dateKey);
      if (idx > -1) {
        h.completedDates.splice(idx, 1);
      } else {
        h.completedDates.push(dateKey);
        AudioEngine.playUiSound('check');
        habitCelebrate(dateKey);
      }
      saveState();
      renderCurrentView();
    }

    function deleteHabit(habitId) {
      state.habits = state.habits.filter(h => h.id !== habitId);
      saveState();
      showToast('Habit deleted');
      renderCurrentView();
    }

    function openAddHabitModal() {
      openModal(`
        <div class="modal-body">
          <h3 class="modal-title">New habit</h3>
          <form onsubmit="handleAddHabit(event)" class="stack-md">
            <div>
              <label class="field-label" for="new-habit-name">Habit name</label>
              <input id="new-habit-name" type="text" required placeholder="e.g., 20m evening walk" class="field" />
            </div>
            <div class="grid-2">
              <div>
                <label class="field-label" for="new-habit-time">Time of day</label>
                <select id="new-habit-time" class="field-select">
                  ${Object.values(TIME_SLOTS).map(t => `<option value="${t.id}">${t.icon} ${t.label}</option>`).join('')}
                </select>
              </div>
              <div>
                <label class="field-label" for="new-habit-pillar">Life area</label>
                <select id="new-habit-pillar" class="field-select">
                  ${Object.values(PILLAR_META).map(p => `<option value="${p.id}">${p.name}</option>`).join('')}
                </select>
              </div>
            </div>
            <div>
              <label class="field-label" for="new-habit-target">Weekly target (days per week)</label>
              <input id="new-habit-target" type="number" min="1" max="7" value="5" class="field tabular-nums" />
            </div>
            <div class="modal-actions">
              <button type="button" onclick="closeModal()" class="btn btn-ghost">Cancel</button>
              <button type="submit" class="btn btn-primary">Create habit</button>
            </div>
          </form>
        </div>
      `);
    }

    function handleAddHabit(e) {
      e.preventDefault();
      const name = document.getElementById('new-habit-name').value.trim();
      const timeOfDay = document.getElementById('new-habit-time').value;
      const pillarId = document.getElementById('new-habit-pillar').value;
      const target = Math.max(1, Math.min(7, parseInt(document.getElementById('new-habit-target').value) || 5));
      if (!name) return;
      state.habits.push({ id: 'h_' + Date.now(), name, pillarId, timeOfDay, target, completedDates: [] });
      saveState();
      closeModal();
      showToast('Habit added!');
      renderCurrentView();
    }

    function openEditHabitModal(habitId) {
      const h = state.habits.find(item => item.id === habitId);
      if (!h) return;
      const currentSlot = TIME_SLOTS[h.timeOfDay] ? h.timeOfDay : 'anytime';
      openModal(`
        <div class="modal-body">
          <h3 class="modal-title">Edit habit</h3>
          <form onsubmit="handleEditHabit(event, '${h.id}')" class="stack-md">
            <div>
              <label class="field-label" for="edit-habit-name">Habit name</label>
              <input id="edit-habit-name" type="text" required value="${escapeHtml(h.name)}" class="field" />
            </div>
            <div class="grid-2">
              <div>
                <label class="field-label" for="edit-habit-time">Time of day</label>
                <select id="edit-habit-time" class="field-select">
                  ${Object.values(TIME_SLOTS).map(t => `<option value="${t.id}" ${currentSlot === t.id ? 'selected' : ''}>${t.icon} ${t.label}</option>`).join('')}
                </select>
              </div>
              <div>
                <label class="field-label" for="edit-habit-pillar">Life area</label>
                <select id="edit-habit-pillar" class="field-select">
                  ${Object.values(PILLAR_META).map(p => `<option value="${p.id}" ${h.pillarId === p.id ? 'selected' : ''}>${p.name}</option>`).join('')}
                </select>
              </div>
            </div>
            <div>
              <label class="field-label" for="edit-habit-target">Weekly target (days per week)</label>
              <input id="edit-habit-target" type="number" min="1" max="7" value="${h.target || 5}" class="field tabular-nums" />
            </div>
            <div class="modal-actions">
              <button type="button" onclick="closeModal()" class="btn btn-ghost">Cancel</button>
              <button type="submit" class="btn btn-primary">Save changes</button>
            </div>
          </form>
        </div>
      `);
    }

    function handleEditHabit(e, habitId) {
      e.preventDefault();
      const h = state.habits.find(item => item.id === habitId);
      if (!h) return;
      const name = document.getElementById('edit-habit-name').value.trim();
      if (!name) return;
      h.name = name;
      h.timeOfDay = document.getElementById('edit-habit-time').value;
      h.pillarId = document.getElementById('edit-habit-pillar').value;
      h.target = Math.max(1, Math.min(7, parseInt(document.getElementById('edit-habit-target').value) || 5));
      saveState();
      closeModal();
      showToast('Habit updated!');
      renderCurrentView();
    }

    // =========================================================================
    // 7B. VIEW 2B: FOCUS TIMER & DISTRACTION-FREE FOCUS MODE
    // =========================================================================
    function renderFocus(container) {
      const m = computeMetrics();
      const focusStreak = getFocusStreak();
      const displayClock = timerState.mode === 'stopwatch'
        ? formatTimerClock(timerState.elapsedSeconds)
        : formatTimerClock(timerState.remainingSeconds);

      const radius = 92;
      const circumference = 2 * Math.PI * radius;
      const progress = timerState.mode === 'stopwatch'
        ? (timerState.elapsedSeconds % 3600) / 3600
        : 1 - (timerState.remainingSeconds / Math.max(1, timerState.totalSeconds));
      const dashOffset = circumference * (1 - progress);

      const recentSessions = (state.focusSessions || []).slice(0, 12);

      container.innerHTML = `
        <div class="view-section">
          <div class="page-header">
            <div>
              <h1 class="page-title">Focus timer</h1>
              <p class="page-subtitle">Uninterrupted study blocks connected to your subjects, habits, and ambient sounds.</p>
            </div>
            <div class="page-actions">
              ${pipButtonHtml('btn btn-secondary')}
              <button type="button" onclick="toggleFocusMode(true)" class="btn btn-primary">
                <svg fill="none" stroke="currentColor" stroke-width="1.9" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M3.75 3.75v4.5m0-4.5h4.5m-4.5 0L9 9M3.75 20.25v-4.5m0 4.5h4.5m-4.5 0L9 15M20.25 3.75h-4.5m4.5 0v4.5m0-4.5L15 9m5.25 11.25h-4.5m4.5 0v-4.5m0 4.5L15 15"/></svg>
                Enter Focus Mode
              </button>
            </div>
          </div>

          <div class="grid-3">
            <div class="stat-card">
              <div class="stat-label">Focus today</div>
              <div class="stat-main"><span class="stat-value">${m.focusMinutesToday} <span class="stat-unit">min</span></span><span class="badge badge-accent">Today</span></div>
            </div>
            <div class="stat-card">
              <div class="stat-label">Completed blocks</div>
              <div class="stat-main"><span class="stat-value">${m.focusSessionsTodayCount}</span><span class="text-muted" style="font-size:12px;">${(state.focusSessions || []).length} total logged</span></div>
            </div>
            <div class="stat-card">
              <div class="stat-label">Focus streak</div>
              <div class="stat-main"><span class="stat-value">${focusStreak} <span class="stat-unit">days</span></span><span class="badge badge-warm">Active</span></div>
            </div>
          </div>

          <div class="grid-focus">
            <div class="card card-pad-lg" style="display:flex;flex-direction:column;align-items:center;gap:22px;">
              <div class="segmented" style="flex-wrap:wrap;justify-content:center;">
                ${[
                  { id: 'pomodoro',  label: 'Pomodoro 25/5' },
                  { id: 'deep',      label: 'Deep Work 50/10' },
                  { id: 'custom',    label: 'Custom' },
                  { id: 'stopwatch', label: 'Stopwatch' }
                ].map(p => `
                  <button type="button" onclick="setTimerMode('${p.id}')" class="segmented-btn ${timerState.mode === p.id ? 'active' : ''}">${p.label}</button>
                `).join('')}
              </div>

              ${timerState.mode !== 'stopwatch' ? `
                <div class="row-wrap" style="justify-content:center;gap:12px;">
                  <div class="segmented">
                    <button type="button" onclick="setTimerPhase('focus')" class="segmented-btn ${timerState.phase === 'focus' ? 'active' : ''}">Focus</button>
                    <button type="button" onclick="setTimerPhase('break')" class="segmented-btn ${timerState.phase === 'break' ? 'active' : ''}">Break</button>
                  </div>
                  ${timerState.mode === 'custom' ? `
                    <div class="row-sm" style="font-size:12.5px;">
                      <label class="text-muted">Focus:</label>
                      <input type="number" min="1" max="180" value="${timerState.customFocusMins}" onchange="updateCustomDurations(this.value, ${timerState.customBreakMins})" class="field field-sm tabular-nums text-center" style="width:62px;" />
                      <label class="text-muted">Break:</label>
                      <input type="number" min="1" max="60" value="${timerState.customBreakMins}" onchange="updateCustomDurations(${timerState.customFocusMins}, this.value)" class="field field-sm tabular-nums text-center" style="width:56px;" />
                    </div>` : ''}
                </div>` : ''}

              <div class="timer-ring-wrap">
                <svg class="ring-svg" viewBox="0 0 210 210">
                  <circle cx="105" cy="105" r="${radius}" fill="none" stroke-width="6.5" class="ring-track" />
                  <circle id="timer-ring-progress" cx="105" cy="105" r="${radius}" fill="none" stroke="${timerState.phase === 'break' ? 'var(--calm)' : 'var(--accent)'}" stroke-width="6.5" stroke-linecap="round"
                    stroke-dasharray="${circumference}" stroke-dashoffset="${dashOffset}" style="transition: stroke-dashoffset 450ms ease;" />
                </svg>
                <div class="ring-center">
                  <span id="timer-display" class="timer-digits">${displayClock}</span>
                  <span class="timer-phase-label">${timerState.mode === 'stopwatch' ? 'Elapsed' : (timerState.phase === 'break' ? 'Break' : 'Focus')}</span>
                </div>
              </div>

              <div class="row-wrap" style="justify-content:center;">
                <button type="button" onclick="resetTimer()" class="btn btn-secondary">Reset</button>
                <button type="button" id="timer-toggle-btn" onclick="toggleTimerStartPause()" class="btn btn-primary btn-lg" style="min-width:120px;">${timerState.isRunning ? 'Pause' : 'Start'}</button>
                <button type="button" onclick="completeFocusSession(true)" class="btn btn-ok">Complete &amp; log</button>
              </div>
            </div>

            <div class="stack-md">
              <div class="card card-pad stack-md">
                <div>
                  <h2 class="card-title">Link this session</h2>
                  <p class="card-sub">Connect time to a subject, habit, or goal</p>
                </div>
                <div>
                  <label class="field-label">What are you working on?</label>
                  <select onchange="timerState.linkedValue = this.value; updateTimerDOM();" class="field-select">
                    <option value="none" ${timerState.linkedValue === 'none' ? 'selected' : ''}>General focus (unlinked)</option>
                    <optgroup label="Studies (time is recorded)">
                      ${state.studies.subjects.map(s => [`<option value="study:${s.id}" ${timerState.linkedValue === 'study:' + s.id ? 'selected' : ''}>${escapeHtml(s.name)}</option>`].concat(s.topics.map(t => `<option value="study:${s.id}:${t.id}" ${timerState.linkedValue === 'study:' + s.id + ':' + t.id ? 'selected' : ''}>&nbsp;&nbsp;↳ ${escapeHtml(s.name)} › ${escapeHtml(t.name)}</option>`)).join('')).join('')}
                    </optgroup>
                    <optgroup label="Daily habits">
                      ${state.habits.map(h => `<option value="habit:${h.id}" ${timerState.linkedValue === 'habit:' + h.id ? 'selected' : ''}>${escapeHtml(h.name)}</option>`).join('')}
                    </optgroup>
                    <optgroup label="Active goals">
                      ${state.goals.filter(g => g.status === 'active').map(g => `<option value="goal:${g.id}" ${timerState.linkedValue === 'goal:' + g.id ? 'selected' : ''}>${escapeHtml(g.title)}</option>`).join('')}
                    </optgroup>
                  </select>
                </div>
                <div>
                  <label class="field-label">Session note</label>
                  <input type="text" value="${escapeHtml(timerState.taskNote)}" oninput="timerState.taskNote = this.value; updateTimerDOM();" placeholder="e.g., Finish chapter 4 summary" class="field" />
                </div>
                <label class="checkbox-row">
                  <input type="checkbox" ${timerState.autoCheckHabit ? 'checked' : ''} onchange="timerState.autoCheckHabit = this.checked" />
                  <span>Check off the linked habit automatically when finished</span>
                </label>
              </div>

              <div class="card card-pad stack-md">
                <div class="row-between">
                  <div>
                    <h2 class="card-title">Ambient sound mixer</h2>
                    <p class="card-sub">Mix calm sounds locally (works offline)</p>
                  </div>
                  ${timerState.activeAmbients.length > 0 ? `<button type="button" onclick="clearAllAmbients()" class="btn btn-danger btn-xs">Mute all</button>` : ''}
                </div>

                <div class="grid-ambient">
                  ${AMBIENT_CATALOG.map(s => {
                    const active = timerState.activeAmbients.includes(s.id);
                    return `
                      <button type="button" onclick="toggleAmbientLayer('${s.id}')" class="ambient-tile ${active ? 'active' : ''}">
                        <span class="ambient-icon">${s.icon}</span>
                        <div class="min-w-0 flex-1">
                          <div class="row-between"><span class="ambient-name truncate">${s.label}</span>${active ? '<span class="status-dot running"></span>' : ''}</div>
                          <div class="ambient-desc truncate">${s.desc}</div>
                        </div>
                      </button>
                    `;
                  }).join('')}
                </div>

                <div>
                  <div class="row-between" style="font-size:12px;margin-bottom:4px;">
                    <span class="text-muted">Volume</span>
                    <span id="ambient-volume-val" class="text-accent tabular-nums" style="font-weight:600;">${Math.round(timerState.ambientVolume * 100)}%</span>
                  </div>
                  <input type="range" min="0" max="1" step="0.05" value="${timerState.ambientVolume}" oninput="setAmbientVolume(this.value)" class="range-input" />
                </div>

                <div class="stack-sm" style="padding-top:10px;border-top:1px solid var(--border-subtle);">
                  <div>
                    <label class="field-label">Completion chime</label>
                    <div class="row-sm">
                      <select onchange="timerState.chimeStyle = this.value" class="field-select field-sm flex-1">
                        ${CHIME_STYLES.map(c => `<option value="${c.id}" ${timerState.chimeStyle === c.id ? 'selected' : ''}>${c.label}</option>`).join('')}
                      </select>
                      <button type="button" onclick="previewChime()" class="btn btn-secondary btn-sm">Preview</button>
                    </div>
                  </div>
                  <div class="row-between" style="gap:10px;">
                    <label class="checkbox-row"><input type="checkbox" ${timerState.soundChime ? 'checked' : ''} onchange="timerState.soundChime = this.checked" /><span>Timer chime</span></label>
                    <label class="checkbox-row"><input type="checkbox" ${timerState.uiSounds ? 'checked' : ''} onchange="timerState.uiSounds = this.checked" /><span>UI cues</span></label>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div class="card card-pad stack-md">
            <h2 class="card-title">Recent focus sessions</h2>
            ${recentSessions.length === 0 ? `<p class="field-hint text-center" style="padding:18px 0;">No focus sessions logged yet. Start your first block above.</p>` : `
              <div class="stack-xs">
                ${recentSessions.map(s => `
                  <div class="inset-box row-between" style="flex-wrap:wrap;gap:8px;">
                    <div>
                      <div class="row-wrap" style="gap:6px;">
                        <span style="font-size:13.5px;font-weight:600;">${escapeHtml(s.taskNote || s.linkedName || s.mode)}</span>
                        <span class="badge badge-accent">${escapeHtml(s.mode)}</span>
                        ${s.linkedName ? `<span class="badge badge-ok">${escapeHtml(s.linkedName)}</span>` : ''}
                      </div>
                      <div style="font-size:11.5px;color:var(--text-muted);margin-top:2px;">${formatReadableDate(s.date)} · ${escapeHtml(s.timestamp || '')}</div>
                    </div>
                    <span class="text-accent tabular-nums" style="font-size:13.5px;font-weight:700;">${s.durationMinutes} min</span>
                  </div>
                `).join('')}
              </div>`}
          </div>
        </div>
      `;
    }

    // =========================================================================
    // 8. VIEW 3: LIFE PILLARS (WHEEL OF LIFE)
    // =========================================================================
    function renderPillars(container) {
      const keys = Object.keys(PILLAR_META);
      container.innerHTML = `
        <div class="view-section">
          <div class="page-header">
            <div>
              <h1 class="page-title">Life balance</h1>
              <p class="page-subtitle">Check in across six areas of your life and see where you want a bit more care.</p>
            </div>
          </div>

          <div class="card card-pad stack-md">
            <div class="row-between" style="flex-wrap:wrap;gap:8px;">
              <div>
                <h2 class="card-title">Balance radar</h2>
                <p class="card-sub">Drag any slider below to update your snapshot live</p>
              </div>
              <div class="row" style="font-size:12px;">
                <span class="row-sm"><span class="dot dot-sm" style="background:var(--accent);"></span>Current</span>
                <span class="row-sm"><span class="dot dot-sm" style="background:var(--warm);"></span>Target</span>
              </div>
            </div>
            <div style="height:310px;max-width:560px;width:100%;margin:0 auto;position:relative;">
              <canvas id="pillars-radar-chart"></canvas>
            </div>
          </div>

          <div class="grid-2">
            ${keys.map(k => {
              const meta = PILLAR_META[k];
              const p = state.pillars[k] || { current: 5, ideal: 8, focusNote: '' };
              return `
                <div class="card card-pad stack-md">
                  <div class="row-between">
                    <div class="row-sm"><span class="dot dot-lg ${meta.dot}"></span><h3 class="card-title">${meta.name}</h3></div>
                    <span class="badge ${meta.bg}">${p.current} / ${p.ideal}</span>
                  </div>
                  <div class="stack-sm">
                    <div>
                      <div class="row-between" style="font-size:12px;margin-bottom:3px;">
                        <span class="text-muted">Where you are now</span>
                        <span id="pillar-cur-val-${k}" class="text-accent tabular-nums" style="font-weight:600;">${p.current}/10</span>
                      </div>
                      <input type="range" min="0" max="10" value="${p.current}" oninput="updatePillarScore('${k}', 'current', parseInt(this.value))" class="range-input" />
                    </div>
                    <div>
                      <div class="row-between" style="font-size:12px;margin-bottom:3px;">
                        <span class="text-muted">Where you&rsquo;d like to be</span>
                        <span id="pillar-ideal-val-${k}" class="text-warm tabular-nums" style="font-weight:600;">${p.ideal}/10</span>
                      </div>
                      <input type="range" min="0" max="10" value="${p.ideal}" oninput="updatePillarScore('${k}', 'ideal', parseInt(this.value))" class="range-input" />
                    </div>
                  </div>
                  <div>
                    <label class="field-label">Intention</label>
                    <input type="text" value="${escapeHtml(p.focusNote)}" onchange="updatePillarNote('${k}', this.value)" placeholder="What does a calm, strong 10 look like here?" class="field field-sm" />
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      `;
      renderRadarChart('pillars-radar-chart', false);
    }

    function renderRadarChart(canvasId, compact = false) {
      const ctx = document.getElementById(canvasId);
      if (!ctx) return;

      const isDark = state.theme === 'dark';
      const gridColor = isDark ? 'rgba(242,237,228,0.12)' : 'rgba(30,27,24,0.10)';
      const labelColor = isDark ? '#B4ACA0' : '#564F46';
      const accent = isDark ? '#6EB39B' : '#245848';
      const accentFill = isDark ? 'rgba(110,179,155,0.22)' : 'rgba(36,88,72,0.15)';
      const warm = isDark ? '#DD8A65' : '#C06440';
      const warmFill = isDark ? 'rgba(221,138,101,0.12)' : 'rgba(192,100,64,0.09)';
      const keys = Object.keys(PILLAR_META);

      activeCharts.push(new Chart(ctx, {
        type: 'radar',
        data: {
          labels: keys.map(k => compact ? PILLAR_META[k].name.split(' ')[0] : PILLAR_META[k].name),
          datasets: [
            { label: 'Current', data: keys.map(k => state.pillars[k]?.current || 0), fill: true, backgroundColor: accentFill, borderColor: accent, pointBackgroundColor: accent, borderWidth: 2 },
            { label: 'Target',  data: keys.map(k => state.pillars[k]?.ideal || 0),   fill: true, backgroundColor: warmFill,   borderColor: warm,   borderDash: [4, 4], pointBackgroundColor: warm, borderWidth: 1.8 }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          animation: { duration: 240 },
          plugins: { legend: { display: false } },
          scales: {
            r: {
              min: 0, max: 10,
              ticks: { display: !compact, stepSize: 2, backdropColor: 'transparent', color: labelColor, font: { size: 10, family: 'DM Sans, sans-serif' } },
              grid: { color: gridColor },
              angleLines: { color: gridColor },
              pointLabels: { color: labelColor, font: { size: compact ? 11 : 12, weight: '500', family: 'DM Sans, sans-serif' } }
            }
          }
        }
      }));
    }

    function updatePillarScore(pillarId, field, value) {
      if (!state.pillars[pillarId]) return;
      state.pillars[pillarId][field] = value;
      saveState();
      const labelEl = document.getElementById(field === 'current' ? `pillar-cur-val-${pillarId}` : `pillar-ideal-val-${pillarId}`);
      if (labelEl) labelEl.textContent = `${value}/10`;
      destroyCharts();
      renderRadarChart('pillars-radar-chart', false);
      renderSidebar();
    }

    function updatePillarNote(pillarId, note) {
      if (!state.pillars[pillarId]) return;
      state.pillars[pillarId].focusNote = note.trim();
      saveState();
      showToast('Pillar intention saved');
    }

    // =========================================================================
    // 9. VIEW 4: GOALS & MILESTONES
    // =========================================================================
    function renderGoals(container) {
      const filteredGoals = state.goals.filter(g => {
        const matchPillar = uiFilters.goalPillar === 'all' || g.pillarId === uiFilters.goalPillar;
        const matchStatus = uiFilters.goalStatus === 'all' || g.status === uiFilters.goalStatus;
        return matchPillar && matchStatus;
      });
      container.innerHTML = `
        <div class="view-section">
          <div class="page-header">
            <div>
              <h1 class="page-title">Goals</h1>
              <p class="page-subtitle">Break longer ambitions into small, manageable milestones.</p>
            </div>
            <button type="button" onclick="openAddGoalModal()" class="btn btn-primary">
              <svg fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M12 4.5v15m7.5-7.5h-15"/></svg>
              Add goal
            </button>
          </div>

          <div class="row-between" style="flex-wrap:wrap;gap:10px;">
            <div class="row-wrap" style="gap:6px;">
              <button type="button" onclick="uiFilters.goalPillar='all'; renderCurrentView()" class="btn-pill ${uiFilters.goalPillar === 'all' ? 'active' : ''}">All areas</button>
              ${Object.values(PILLAR_META).map(p => `
                <button type="button" onclick="uiFilters.goalPillar='${p.id}'; renderCurrentView()" class="btn-pill ${uiFilters.goalPillar === p.id ? 'active' : ''}">${p.name}</button>
              `).join('')}
            </div>
            <div class="segmented">
              ${['all', 'active', 'completed'].map(st => `
                <button type="button" onclick="uiFilters.goalStatus='${st}'; renderCurrentView()" class="segmented-btn ${uiFilters.goalStatus === st ? 'active' : ''}" style="text-transform:capitalize;">${st}</button>
              `).join('')}
            </div>
          </div>

          <div class="grid-2">
            ${filteredGoals.length === 0 ? `
              <div class="card-dashed empty-state" style="grid-column:1 / -1;">
                ${emptyArt()}
                <div class="empty-state-title">No goals match these filters</div>
                <p class="empty-state-sub">Add a new goal whenever you&rsquo;re ready to aim for something.</p>
              </div>
            ` : filteredGoals.map(g => {
              const p = PILLAR_META[g.pillarId] || PILLAR_META.growth;
              return `
                <div class="card card-pad stack-md">
                  <div class="row-between" style="align-items:flex-start;">
                    <div class="stack-xs min-w-0">
                      <div class="row-wrap" style="gap:6px;">
                        <span class="badge ${p.bg}">${p.name}</span>
                        <span class="badge ${g.status === 'completed' ? 'badge-ok' : 'badge-accent'}">${g.status === 'completed' ? 'Completed' : 'Active'}</span>
                      </div>
                      <h3 class="card-title-serif">${escapeHtml(g.title)}</h3>
                      <p class="field-hint">Target: ${escapeHtml(g.targetDate || 'No date set')}</p>
                    </div>
                    <button type="button" onclick="deleteGoal('${g.id}')" class="btn-icon-sm btn-icon-danger" title="Delete goal">
                      <svg width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M14.74 9l-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 01-2.244 2.077H8.084a2.25 2.25 0 01-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 00-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 013.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 00-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 00-7.5 0"/></svg>
                    </button>
                  </div>

                  <div class="stack-xs">
                    <div class="row-between" style="font-size:12px;">
                      <span class="text-muted">Progress</span>
                      <div class="row-sm">
                        <button type="button" onclick="adjustGoalProgress('${g.id}', -10)" class="btn btn-subtle btn-xs">-10%</button>
                        <span class="text-accent tabular-nums" style="font-weight:700;min-width:36px;text-align:center;">${g.progress}%</span>
                        <button type="button" onclick="adjustGoalProgress('${g.id}', 10)" class="btn btn-subtle btn-xs">+10%</button>
                      </div>
                    </div>
                    <div class="progress progress-lg"><div class="progress-fill ${g.progress === 100 ? 'progress-fill-ok' : ''}" style="width:${g.progress}%"></div></div>
                  </div>

                  ${g.milestones && g.milestones.length ? `
                    <div class="stack-xs" style="padding-top:4px;border-top:1px solid var(--border-subtle);">
                      ${g.milestones.map(ms => `
                        <label class="checkbox-row" style="padding-top:4px;">
                          <input type="checkbox" ${ms.done ? 'checked' : ''} onchange="toggleMilestone('${g.id}', '${ms.id}')" />
                          <span class="${ms.done ? 'strike' : ''}">${escapeHtml(ms.text)}</span>
                        </label>
                      `).join('')}
                    </div>` : ''}
                </div>
              `;
            }).join('')}
          </div>
        </div>
      `;
    }

    function adjustGoalProgress(goalId, delta) {
      const g = state.goals.find(item => item.id === goalId);
      if (!g) return;
      g.progress = Math.max(0, Math.min(100, g.progress + delta));
      const _was = g.status;
      g.status = g.progress === 100 ? 'completed' : 'active';
      if (_was !== 'completed' && g.status === 'completed') celebrateGoal(g);
      saveState();
      renderCurrentView();
    }

    function toggleMilestone(goalId, milestoneId) {
      const g = state.goals.find(item => item.id === goalId);
      if (!g || !g.milestones) return;
      const ms = g.milestones.find(m => m.id === milestoneId);
      if (!ms) return;
      ms.done = !ms.done;
      const doneCount = g.milestones.filter(m => m.done).length;
      g.progress = Math.round((doneCount / g.milestones.length) * 100);
      const _was = g.status;
      g.status = g.progress === 100 ? 'completed' : 'active';
      if (_was !== 'completed' && g.status === 'completed') celebrateGoal(g);
      saveState();
      renderCurrentView();
    }

    function deleteGoal(goalId) {
      state.goals = state.goals.filter(g => g.id !== goalId);
      saveState();
      showToast('Goal deleted');
      renderCurrentView();
    }

    function openAddGoalModal() {
      openModal(`
        <div class="modal-body">
          <h3 class="modal-title">Create a goal</h3>
          <form onsubmit="handleAddGoal(event)" class="stack-md">
            <div>
              <label class="field-label" for="new-goal-title">Goal title</label>
              <input id="new-goal-title" type="text" required placeholder="e.g., Read 12 books this year" class="field" />
            </div>
            <div class="grid-2">
              <div>
                <label class="field-label" for="new-goal-pillar">Life area</label>
                <select id="new-goal-pillar" class="field-select">
                  ${Object.values(PILLAR_META).map(p => `<option value="${p.id}">${p.name}</option>`).join('')}
                </select>
              </div>
              <div>
                <label class="field-label" for="new-goal-date">Target date</label>
                <input id="new-goal-date" type="date" value="${getTodayKey()}" class="field" />
              </div>
            </div>
            <div>
              <label class="field-label" for="new-goal-milestones">Milestones (one per line)</label>
              <textarea id="new-goal-milestones" rows="3" placeholder="Pick first 3 books&#10;Read 20 pages daily&#10;Write short notes" class="field-area"></textarea>
            </div>
            <div class="modal-actions">
              <button type="button" onclick="closeModal()" class="btn btn-ghost">Cancel</button>
              <button type="submit" class="btn btn-primary">Create goal</button>
            </div>
          </form>
        </div>
      `);
    }

    function handleAddGoal(e) {
      e.preventDefault();
      const title = document.getElementById('new-goal-title').value.trim();
      const pillarId = document.getElementById('new-goal-pillar').value;
      const targetDate = document.getElementById('new-goal-date').value;
      const rawMilestones = document.getElementById('new-goal-milestones').value
        .split('\n')
        .map(s => s.trim())
        .filter(Boolean);
      if (!title) return;

      state.goals.unshift({
        id: 'g_' + Date.now(),
        title,
        pillarId,
        targetDate,
        status: 'active',
        progress: 0,
        milestones: rawMilestones.map((text, idx) => ({ id: 'm_' + Date.now() + '_' + idx, text, done: false }))
      });
      saveState();
      closeModal();
      showToast('Goal created!');
      renderCurrentView();
    }

    // =========================================================================
    // 10. VIEW 5: JOURNAL & MOOD
    // =========================================================================
    let draftJournalMood = 4;

    function renderJournal(container) {
      const searchQ = uiFilters.journalSearch.toLowerCase();
      const filteredEntries = state.journal.filter(j => {
        const matchMood = uiFilters.journalMood === 'all' || String(j.mood) === String(uiFilters.journalMood);
        const matchSearch = !searchQ ||
          (j.topWin && j.topWin.toLowerCase().includes(searchQ)) ||
          (j.gratitude && j.gratitude.toLowerCase().includes(searchQ)) ||
          (j.reflection && j.reflection.toLowerCase().includes(searchQ));
        return matchMood && matchSearch;
      });
      container.innerHTML = `
        <div class="view-section">
          <div class="page-header">
            <div>
              <h1 class="page-title">Journal</h1>
              <p class="page-subtitle">A quiet notebook for daily wins, gratitude, and honest check-ins.</p>
            </div>
          </div>

          <div class="grid-journal">
            <form onsubmit="handleSaveJournal(event)" class="card card-pad stack-md">
              <h2 class="card-title-serif">New entry</h2>
              <div>
                <label class="field-label">How are you feeling?</label>
                <div id="journal-mood-picker" class="grid-moods">
                  ${MOODS.map(mood => `
                    <button type="button" data-mood="${mood.value}" onclick="selectDraftMood(${mood.value})" class="mood-btn ${draftJournalMood === mood.value ? 'selected' : ''}">
                      <span class="mood-emoji">${mood.emoji}</span>
                      <span class="mood-label">${mood.label}</span>
                    </button>
                  `).join('')}
                </div>
              </div>
              <div>
                <div class="row-between" style="font-size:12px;margin-bottom:3px;">
                  <span class="text-muted">Energy level</span>
                  <span id="journal-energy-val" class="text-accent tabular-nums" style="font-weight:600;">7/10</span>
                </div>
                <input id="journal-energy" type="range" min="1" max="10" value="7" oninput="document.getElementById('journal-energy-val').textContent = this.value + '/10'" class="range-input" />
              </div>
              <div>
                <label class="field-label" for="journal-win">Top win today</label>
                <input id="journal-win" type="text" required placeholder="What went well today?" class="field" />
              </div>
              <div>
                <label class="field-label" for="journal-gratitude">Grateful for</label>
                <input id="journal-gratitude" type="text" placeholder="One good thing from today&hellip;" class="field" />
              </div>
              <div>
                <label class="field-label" for="journal-reflection">Notes &amp; reflections</label>
                <textarea id="journal-reflection" rows="4" placeholder="Any thoughts, lessons, or plans for tomorrow?" class="field-area"></textarea>
              </div>
              <button type="submit" class="btn btn-primary w-full">Save entry</button>
            </form>

            <div class="stack-md">
              <div class="row-wrap" style="gap:8px;">
                <input type="text" value="${escapeHtml(uiFilters.journalSearch)}" placeholder="Search past entries&hellip;"
                  oninput="uiFilters.journalSearch = this.value; renderCurrentView()" class="field flex-1" style="min-width:180px;" />
                <select onchange="uiFilters.journalMood = this.value; renderCurrentView()" class="field-select field-auto">
                  <option value="all" ${uiFilters.journalMood === 'all' ? 'selected' : ''}>All moods</option>
                  ${MOODS.map(m => `<option value="${m.value}" ${String(uiFilters.journalMood) === String(m.value) ? 'selected' : ''}>${m.emoji} ${m.label}</option>`).join('')}
                </select>
              </div>

              <div class="stack-sm">
                ${filteredEntries.length === 0 ? `
                  <div class="card-dashed empty-state">
                    ${emptyArt()}
                    <p class="empty-state-sub">No journal entries match your search yet.</p>
                  </div>
                ` : filteredEntries.map(entry => {
                  const moodObj = MOODS.find(m => m.value === entry.mood) || MOODS[3];
                  return `
                    <div class="card card-pad stack-sm">
                      <div class="row-between">
                        <div class="row">
                          <span style="font-size:24px;line-height:1;">${moodObj.emoji}</span>
                          <div>
                            <div style="font-size:13.5px;font-weight:600;">${formatReadableDate(entry.date)}</div>
                            <div style="font-size:11.5px;color:var(--text-muted);">${moodObj.label} · Energy ${entry.energy}/10</div>
                          </div>
                        </div>
                        <button type="button" onclick="deleteJournal('${entry.id}')" class="btn-icon-sm btn-icon-danger" title="Delete entry">
                          <svg width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M14.74 9l-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 01-2.244 2.077H8.084a2.25 2.25 0 01-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 00-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 013.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 00-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 00-7.5 0"/></svg>
                        </button>
                      </div>
                      ${entry.topWin ? `<div style="font-size:13.5px;"><strong class="text-ok">Win:</strong> ${escapeHtml(entry.topWin)}</div>` : ''}
                      ${entry.gratitude ? `<div style="font-size:13.5px;"><strong class="text-accent">Grateful for:</strong> ${escapeHtml(entry.gratitude)}</div>` : ''}
                      ${entry.reflection ? `<p class="inset-box" style="font-size:13px;line-height:1.55;color:var(--text-secondary);">${escapeHtml(entry.reflection)}</p>` : ''}
                    </div>
                  `;
                }).join('')}
              </div>
            </div>
          </div>
        </div>
      `;
    }

    function selectDraftMood(val) {
      draftJournalMood = val;
      document.querySelectorAll('#journal-mood-picker button').forEach(btn => {
        btn.classList.toggle('selected', parseInt(btn.dataset.mood, 10) === val);
      });
    }

    function handleSaveJournal(e) {
      e.preventDefault();
      const entry = {
        id: 'j_' + Date.now(),
        date: getTodayKey(),
        mood: draftJournalMood,
        energy: parseInt(document.getElementById('journal-energy').value) || 7,
        topWin: document.getElementById('journal-win').value.trim(),
        gratitude: document.getElementById('journal-gratitude').value.trim(),
        reflection: document.getElementById('journal-reflection').value.trim()
      };
      state.journal.unshift(entry);
      saveState();
      showToast('Journal entry saved!');
      renderCurrentView();
    }

    function deleteJournal(id) {
      state.journal = state.journal.filter(j => j.id !== id);
      saveState();
      showToast('Entry deleted');
      renderCurrentView();
    }

    // =========================================================================
    // 11. VIEW 6: ANALYTICS & DATA CONTROLS
    // =========================================================================
    function renderAnalytics(container) {
      const sortedStreaks = [...state.habits]
        .map(h => ({ ...h, streak: getHabitStreak(h) }))
        .sort((a, b) => b.streak - a.streak);
      const allFocus = state.focusSessions || [];
      const totalFocusMins = allFocus.reduce((sum, s) => sum + (s.durationMinutes || 0), 0);
      const avgSessionMins = allFocus.length ? Math.round(totalFocusMins / allFocus.length) : 0;

      container.innerHTML = `
        <div class="view-section">
          <div class="page-header">
            <div>
              <h1 class="page-title">Analytics &amp; data</h1>
              <p class="page-subtitle">See how your study time, habits, and focus add up — and manage local backups.</p>
            </div>
            <div class="page-actions">
              <button type="button" onclick="exportData()" class="btn btn-secondary btn-sm">Export JSON</button>
              <button type="button" onclick="triggerImportData()" class="btn btn-secondary btn-sm">Import JSON</button>
              <input type="file" id="import-json-input" accept="application/json,.json" class="hidden" onchange="handleImportFile(event)" />
              <button type="button" onclick="confirmResetData()" class="btn btn-soft btn-sm">Load demo data</button>
              <button type="button" onclick="confirmClearAllData()" class="btn btn-danger btn-sm">Clear all</button>
            </div>
          </div>

          ${studyAnalyticsHtml()}

          <div class="grid-3">
            <div class="stat-card"><div class="stat-label">Total focus time</div><div class="stat-main"><span class="stat-value text-accent">${totalFocusMins} <span class="stat-unit">min</span></span></div></div>
            <div class="stat-card"><div class="stat-label">Focus sessions</div><div class="stat-main"><span class="stat-value">${allFocus.length}</span></div></div>
            <div class="stat-card"><div class="stat-label">Avg session length</div><div class="stat-main"><span class="stat-value">${avgSessionMins} <span class="stat-unit">min</span></span></div></div>
          </div>

          <div class="grid-2">
            <div class="card card-pad stack-sm">
              <h2 class="card-title">Weekly habits completed</h2>
              <p class="card-sub">Check-ins per day across the last 7 days</p>
              <div style="height:240px;position:relative;"><canvas id="analytics-weekly-chart"></canvas></div>
            </div>
            <div class="card card-pad stack-sm">
              <h2 class="card-title">Check-ins by life area</h2>
              <p class="card-sub">Total completed habits grouped by area</p>
              <div style="height:240px;position:relative;"><canvas id="analytics-pillar-chart"></canvas></div>
            </div>
          </div>

          <div class="card card-pad stack-md">
            <h2 class="card-title">Top habit streaks</h2>
            <div class="stack-xs">
              ${sortedStreaks.length === 0 ? '<p class="field-hint">No habits tracked yet.</p>' : sortedStreaks.map((h, i) => {
                const p = PILLAR_META[h.pillarId] || PILLAR_META.health;
                return `
                  <div class="inset-box row-between">
                    <div class="row">
                      <span class="badge badge-muted tabular-nums" style="width:24px;justify-content:center;">${i + 1}</span>
                      <div>
                        <div style="font-size:13.5px;font-weight:600;">${escapeHtml(h.name)}</div>
                        <span style="font-size:11.5px;color:var(--text-muted);">${p.name}</span>
                      </div>
                    </div>
                    <span class="badge badge-warm">${h.streak} days</span>
                  </div>
                `;
              }).join('')}
            </div>
          </div>
        </div>
      `;
      renderAnalyticsCharts();
    }

    function renderAnalyticsCharts() {
      const isDark = state.theme === 'dark';
      const textColor = isDark ? '#B4ACA0' : '#564F46';
      const gridColor = isDark ? 'rgba(242,237,228,0.08)' : 'rgba(30,27,24,0.08)';
      const barColor = isDark ? '#6EB39B' : '#245848';

      const past7 = getPastDateKeys(7);
      const labels7 = past7.map(d => new Date(d + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short' }));
      const counts7 = past7.map(d => state.habits.filter(h => h.completedDates.includes(d)).length);

      const ctx1 = document.getElementById('analytics-weekly-chart');
      if (ctx1) {
        activeCharts.push(new Chart(ctx1, {
          type: 'bar',
          data: { labels: labels7, datasets: [{ label: 'Habits Completed', data: counts7, backgroundColor: barColor, borderRadius: 7, maxBarThickness: 34 }] },
          options: {
            responsive: true, maintainAspectRatio: false,
            plugins: { legend: { display: false } },
            scales: {
              y: { beginAtZero: true, ticks: { stepSize: 1, color: textColor, font: { family: 'DM Sans, sans-serif' } }, grid: { color: gridColor } },
              x: { ticks: { color: textColor, font: { family: 'DM Sans, sans-serif' } }, grid: { display: false } }
            }
          }
        }));
      }

      const keys = Object.keys(PILLAR_META);
      const pillarCounts = keys.map(k => state.habits.filter(h => h.pillarId === k).reduce((sum, h) => sum + h.completedDates.length, 0));
      const ctx2 = document.getElementById('analytics-pillar-chart');
      if (ctx2) {
        activeCharts.push(new Chart(ctx2, {
          type: 'doughnut',
          data: { labels: keys.map(k => PILLAR_META[k].name), datasets: [{ data: pillarCounts, backgroundColor: keys.map(k => PILLAR_META[k].color), borderWidth: 0, hoverOffset: 6 }] },
          options: {
            responsive: true, maintainAspectRatio: false, cutout: '68%',
            plugins: { legend: { position: 'right', labels: { color: textColor, usePointStyle: true, boxWidth: 8, padding: 12, font: { size: 12, family: 'DM Sans, sans-serif' } } } }
          }
        }));
      }
    }

    function exportData() {
      try {
        const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `saturn-backup-${getTodayKey()}.json`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
        showToast('Backup JSON exported!');
      } catch (e) {
        console.error('Export failed:', e);
        showToast('Could not export JSON backup');
      }
    }

    let pendingImportState = null;

    function triggerImportData() {
      const input = document.getElementById('import-json-input');
      if (input) {
        input.value = '';
        input.click();
      }
    }

    function validateAndNormalizeBackup(raw) {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        throw new Error('Invalid JSON structure.');
      }

      const hasKnownSection =
        (raw.pillars && typeof raw.pillars === 'object') ||
        Array.isArray(raw.habits) ||
        Array.isArray(raw.goals) ||
        Array.isArray(raw.journal) ||
        Array.isArray(raw.focusSessions) ||
        (raw.studies && typeof raw.studies === 'object') ||
        Array.isArray(raw.todos) ||
        (raw.wellness && typeof raw.wellness === 'object');

      if (!hasKnownSection) {
        throw new Error('This file does not look like a Saturn backup.');
      }

      const base = generateEmptyData(raw.theme === 'dark' || raw.theme === 'light' ? raw.theme : state.theme);

      // Normalize Life Pillars
      if (raw.pillars && typeof raw.pillars === 'object') {
        Object.keys(PILLAR_META).forEach(k => {
          const src = raw.pillars[k];
          if (src && typeof src === 'object') {
            base.pillars[k] = {
              current: Math.max(0, Math.min(10, Number(src.current) || 0)),
              ideal: Math.max(0, Math.min(10, Number(src.ideal) || 0)),
              focusNote: typeof src.focusNote === 'string' ? src.focusNote : ''
            };
          }
        });
      }

      // Normalize Habits
      if (Array.isArray(raw.habits)) {
        base.habits = raw.habits
          .filter(h => h && typeof h === 'object' && h.name)
          .map((h, idx) => ({
            id: String(h.id || `h_imp_${Date.now()}_${idx}`),
            name: String(h.name),
            pillarId: PILLAR_META[h.pillarId] ? h.pillarId : 'health',
            timeOfDay: TIME_SLOTS[h.timeOfDay] ? h.timeOfDay : 'anytime',
            target: Math.max(1, Math.min(7, parseInt(h.target, 10) || 5)),
            completedDates: Array.isArray(h.completedDates) ? h.completedDates.map(String) : [],
            ...(h.studyLink && typeof h.studyLink === 'object' ? { studyLink: {
              subjectId: String(h.studyLink.subjectId || 'all'),
              minutes: Math.max(1, Math.min(720, parseInt(h.studyLink.minutes, 10) || 30))
            } } : {})
          }));
      }

      // Normalize Goals
      if (Array.isArray(raw.goals)) {
        base.goals = raw.goals
          .filter(g => g && typeof g === 'object' && g.title)
          .map((g, idx) => {
            const progress = Math.max(0, Math.min(100, parseInt(g.progress, 10) || 0));
            return {
              id: String(g.id || `g_imp_${Date.now()}_${idx}`),
              title: String(g.title),
              pillarId: PILLAR_META[g.pillarId] ? g.pillarId : 'growth',
              targetDate: typeof g.targetDate === 'string' ? g.targetDate : '',
              status: g.status === 'completed' || progress === 100 ? 'completed' : 'active',
              progress,
              milestones: Array.isArray(g.milestones)
                ? g.milestones
                    .filter(m => m && typeof m === 'object' && m.text)
                    .map((m, mIdx) => ({
                      id: String(m.id || `m_imp_${Date.now()}_${idx}_${mIdx}`),
                      text: String(m.text),
                      done: Boolean(m.done)
                    }))
                : []
            };
          });
      }

      // Normalize Journal Entries
      if (Array.isArray(raw.journal)) {
        base.journal = raw.journal
          .filter(j => j && typeof j === 'object')
          .map((j, idx) => ({
            id: String(j.id || `j_imp_${Date.now()}_${idx}`),
            date: typeof j.date === 'string' ? j.date : getTodayKey(),
            mood: Math.max(1, Math.min(5, parseInt(j.mood, 10) || 3)),
            energy: Math.max(1, Math.min(10, parseInt(j.energy, 10) || 5)),
            topWin: typeof j.topWin === 'string' ? j.topWin : '',
            gratitude: typeof j.gratitude === 'string' ? j.gratitude : '',
            reflection: typeof j.reflection === 'string' ? j.reflection : ''
          }));
      }

      // Normalize Focus Sessions
      if (Array.isArray(raw.focusSessions)) {
        base.focusSessions = raw.focusSessions
          .filter(s => s && typeof s === 'object')
          .map((s, idx) => ({
            id: String(s.id || `f_imp_${Date.now()}_${idx}`),
            date: typeof s.date === 'string' ? s.date : getTodayKey(),
            timestamp: typeof s.timestamp === 'string' ? s.timestamp : '',
            durationMinutes: Math.max(1, parseInt(s.durationMinutes, 10) || 25),
            mode: typeof s.mode === 'string' ? s.mode : 'Focus',
            linkedType: typeof s.linkedType === 'string' ? s.linkedType : 'none',
            linkedId: typeof s.linkedId === 'string' ? s.linkedId : '',
            linkedName: typeof s.linkedName === 'string' ? s.linkedName : '',
            taskNote: typeof s.taskNote === 'string' ? s.taskNote : ''
          }));
      }

      // Normalize Studies
      if (raw.studies && typeof raw.studies === 'object') {
        const subs = Array.isArray(raw.studies.subjects) ? raw.studies.subjects : [];
        base.studies.subjects = subs
          .filter(s => s && typeof s === 'object' && s.name)
          .map((s, idx) => ({
            id: String(s.id || `s_imp_${Date.now()}_${idx}`),
            name: String(s.name),
            color: typeof s.color === 'string' ? s.color : STUDY_COLORS[idx % STUDY_COLORS.length],
            dailyGoalMins: Math.max(0, Math.min(720, parseInt(s.dailyGoalMins, 10) || 0)),
            topics: Array.isArray(s.topics)
              ? s.topics.filter(t => t && typeof t === 'object' && t.name)
                  .map((t, tIdx) => ({ id: String(t.id || `t_imp_${Date.now()}_${idx}_${tIdx}`), name: String(t.name) }))
              : []
          }));
        const subjectIds = new Set(base.studies.subjects.map(s => s.id));
        const logs = Array.isArray(raw.studies.logs) ? raw.studies.logs : [];
        base.studies.logs = logs
          .filter(l => l && typeof l === 'object' && subjectIds.has(String(l.subjectId)))
          .map((l, idx) => ({
            id: String(l.id || `sl_imp_${Date.now()}_${idx}`),
            date: typeof l.date === 'string' ? l.date : getTodayKey(),
            startTime: typeof l.startTime === 'string' ? l.startTime : '',
            ...(Number.isInteger(l.hour) ? { hour: l.hour } : {}),
            subjectId: String(l.subjectId),
            topicId: typeof l.topicId === 'string' ? l.topicId : '',
            seconds: Math.max(0, parseInt(l.seconds, 10) || 0)
          }));
        base.habits.forEach(h => {
          if (h.studyLink && h.studyLink.subjectId !== 'all' && !subjectIds.has(h.studyLink.subjectId)) delete h.studyLink;
        });
      }

      normalizeExtras(raw, base);
      return base;
    }

    function handleImportFile(event) {
      const file = event.target && event.target.files && event.target.files[0];
      if (!file) return;

      const reader = new FileReader();
      reader.onload = (e) => {
        try {
          const parsed = JSON.parse(e.target.result);
          const normalized = validateAndNormalizeBackup(parsed);
          pendingImportState = normalized;
          confirmImportData(file.name, normalized);
        } catch (err) {
          console.error('Import failed:', err);
          showToast(err.message || 'Could not import JSON file');
        }
      };
      reader.onerror = () => {
        showToast('Failed to read the selected file');
      };
      reader.readAsText(file);
    }

    function confirmImportData(fileName, data) {
      openModal(`
        <div class="modal-body">
          <h3 class="modal-title">Import backup?</h3>
          <p class="field-hint">Restore <strong>${escapeHtml(fileName)}</strong> and replace your current local data with:</p>
          <div class="inset-border grid-2" style="gap:8px;font-size:12.5px;">
            <div class="row-between"><span class="text-muted">Habits</span><strong>${data.habits.length}</strong></div>
            <div class="row-between"><span class="text-muted">Goals</span><strong>${data.goals.length}</strong></div>
            <div class="row-between"><span class="text-muted">Journal</span><strong>${data.journal.length}</strong></div>
            <div class="row-between"><span class="text-muted">Focus logs</span><strong>${data.focusSessions.length}</strong></div>
          </div>
          <div class="modal-actions">
            <button type="button" onclick="pendingImportState = null; closeModal()" class="btn btn-ghost">Cancel</button>
            <button type="button" onclick="executeImportData()" class="btn btn-primary">Restore backup</button>
          </div>
        </div>
      `);
    }

    function executeImportData() {
      if (!pendingImportState) return;
      resetWorkspaceRuntimeState();
      state = pendingImportState;
      pendingImportState = null;
      saveState(state);
      applyTheme();
      closeModal();
      updateTimerDOM();
      showToast('Backup restored successfully!');
      renderCurrentView();
    }

    function resetWorkspaceRuntimeState() {
      pauseTimer();
      timerState.linkedValue = 'none';
      endStudyRun();
      studyUI.topicSel = {};
      timerState.taskNote = '';
      timerState.elapsedSeconds = 0;
      timerState.remainingSeconds = timerState.totalSeconds;
      uiFilters = {
        habitPillar: 'all',
        habitTime: 'all',
        habitView: 'cards',
        habitDate: getTodayKey(),
        goalPillar: 'all',
        goalStatus: 'all',
        journalSearch: '',
        journalMood: 'all'
      };
    }

    function confirmClearAllData() {
      openModal(`
        <div class="modal-body">
          <h3 class="modal-title">Clear all local data?</h3>
          <p class="field-hint">This permanently removes your habits, goals, journal entries, and focus sessions on this device and resets life balance scores to 0.</p>
          <div class="modal-actions">
            <button type="button" onclick="closeModal()" class="btn btn-ghost">Cancel</button>
            <button type="button" onclick="executeClearAllData()" class="btn btn-danger">Clear everything</button>
          </div>
        </div>
      `);
    }

    function executeClearAllData() {
      const currentTheme = state.theme;
      resetWorkspaceRuntimeState();
      state = generateEmptyData(currentTheme);
      saveState(state);
      closeModal();
      updateTimerDOM();
      showToast('All data cleared — ready for a fresh start!');
      renderCurrentView();
    }

    function confirmResetData() {
      openModal(`
        <div class="modal-body">
          <h3 class="modal-title">Load demo data?</h3>
          <p class="field-hint">This replaces your current workspace with a sample set of habits, goals, balance scores, focus blocks, and journal notes.</p>
          <div class="modal-actions">
            <button type="button" onclick="closeModal()" class="btn btn-ghost">Cancel</button>
            <button type="button" onclick="executeResetData()" class="btn btn-primary">Load demo data</button>
          </div>
        </div>
      `);
    }

    function executeResetData() {
      const currentTheme = state.theme;
      resetWorkspaceRuntimeState();
      state = ensureExtras(generateSampleData());
      state.theme = currentTheme;
      saveState(state);
      closeModal();
      updateTimerDOM();
      showToast('Demo data restored');
      renderCurrentView();
    }

