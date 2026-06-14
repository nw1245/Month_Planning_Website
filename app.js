/* ========================================
   Sunny Planner - App Logic
   ======================================== */

(function () {
  'use strict';

  // --- State ---
  let plans = {};
  let currentMonthOffset = 0; // 0 = current month + next month
  let selectedDate = null;

  // --- DOM Refs ---
  const calendarDays1 = document.getElementById('calendar-days-1');
  const calendarDays2 = document.getElementById('calendar-days-2');
  const monthTitle1 = document.getElementById('month-title-1');
  const monthTitle2 = document.getElementById('month-title-2');
  const monthRangeLabel = document.getElementById('month-range-label');
  const prevBtn = document.getElementById('prev-months');
  const nextBtn = document.getElementById('next-months');
  const modalOverlay = document.getElementById('modal-overlay');
  const modalTitle = document.getElementById('modal-title');
  const modalClose = document.getElementById('modal-close');
  const planList = document.getElementById('plan-list');
  const planInput = document.getElementById('plan-input');
  const addPlanBtn = document.getElementById('add-plan-btn');
  const shareBtn = document.getElementById('share-btn');
  const assistantMessage = document.getElementById('assistant-message');
  const assistantBubble = document.getElementById('assistant-bubble');
  const sunAssistant = document.getElementById('sun-assistant');
  const toast = document.getElementById('toast');

  // --- Month Names ---
  const MONTH_NAMES = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ];

  // --- Sun Assistant Messages ---
  const sunMessages = [
    "Click any day to start planning!",
    "A well-planned day is a sunny day!",
    "Don't forget to make time for fun!",
    "You're doing great, keep planning!",
    "Tip: Use the share button to send plans to friends!",
    "Every day is a chance for something wonderful!",
    "Plan it, then own it!",
    "Stay sunny, stay organized!"
  ];

  let sunMessageIndex = 0;
  let sunTimer = null;

  // --- Color assignments for plans ---
  const PLAN_COLORS = [
    'color-0', 'color-1', 'color-2', 'color-3', 'color-4', 'color-5'
  ];

  function getPlanColor(index) {
    return PLAN_COLORS[index % PLAN_COLORS.length];
  }

  function getPlanDotColor(index) {
    return PLAN_COLORS[index % PLAN_COLORS.length];
  }

  // --- Utility ---
  function dateKey(year, month, day) {
    return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }

  function formatDateNice(key) {
    const parts = key.split('-');
    const d = new Date(+parts[0], +parts[1] - 1, +parts[2]);
    const dayName = d.toLocaleDateString('en-US', { weekday: 'long' });
    const monthName = MONTH_NAMES[d.getMonth()];
    return `${dayName}, ${monthName} ${d.getDate()}, ${d.getFullYear()}`;
  }

  function todayKey() {
    const now = new Date();
    return dateKey(now.getFullYear(), now.getMonth(), now.getDate());
  }

  // --- Storage ---
  function loadPlans() {
    try {
      const data = localStorage.getItem('sunny-planner-plans');
      if (data) {
        plans = JSON.parse(data);
      }
    } catch (e) {
      plans = {};
    }
  }

  function savePlans() {
    try {
      localStorage.setItem('sunny-planner-plans', JSON.stringify(plans));
    } catch (e) {
      // storage full or unavailable
    }
  }

  // --- Sharing ---
  function loadFromURL() {
    const hash = window.location.hash;
    if (hash.startsWith('#data=')) {
      try {
        const encoded = hash.substring(6);
        const json = atob(encoded);
        const sharedPlans = JSON.parse(json);
        // Merge shared plans into local plans
        let added = 0;
        for (const key in sharedPlans) {
          if (!plans[key]) {
            plans[key] = sharedPlans[key];
            added++;
          } else {
            // Merge: add plans that don't already exist
            for (const plan of sharedPlans[key]) {
              if (!plans[key].includes(plan)) {
                plans[key].push(plan);
                added++;
              }
            }
          }
        }
        if (added > 0) {
          savePlans();
          showSunMessage(`Loaded ${added} plan${added > 1 ? 's' : ''} from shared link!`);
        }
        // Clean the URL so it doesn't re-merge on refresh
        history.replaceState(null, '', window.location.pathname);
      } catch (e) {
        // Invalid data in URL
      }
    }
  }

  function generateShareURL() {
    try {
      const json = JSON.stringify(plans);
      const encoded = btoa(json);
      return window.location.origin + window.location.pathname + '#data=' + encoded;
    } catch (e) {
      return window.location.href;
    }
  }

  function copyShareLink() {
    const url = generateShareURL();
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(function () {
        showToast('Share link copied!');
        showSunMessage('Link copied! Send it to your friends!');
      }).catch(function () {
        fallbackCopy(url);
      });
    } else {
      fallbackCopy(url);
    }
  }

  function fallbackCopy(text) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
      showToast('Share link copied!');
      showSunMessage('Link copied! Send it to your friends!');
    } catch (e) {
      showToast('Could not copy link');
    }
    document.body.removeChild(ta);
  }

  // --- Calendar Rendering ---
  function getMonths() {
    const now = new Date();
    const base = new Date(now.getFullYear(), now.getMonth() + currentMonthOffset, 1);
    const m1 = { year: base.getFullYear(), month: base.getMonth() };
    const next = new Date(base.getFullYear(), base.getMonth() + 1, 1);
    const m2 = { year: next.getFullYear(), month: next.getMonth() };
    return [m1, m2];
  }

  function renderMonth(container, titleEl, year, month) {
    titleEl.textContent = `${MONTH_NAMES[month]} ${year}`;

    container.innerHTML = '';

    const firstDay = new Date(year, month, 1).getDay(); // 0=Sun
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const today = todayKey();

    // Empty cells before the first day
    for (let i = 0; i < firstDay; i++) {
      const empty = document.createElement('button');
      empty.className = 'day-cell empty';
      empty.disabled = true;
      container.appendChild(empty);
    }

    // Day cells
    for (let d = 1; d <= daysInMonth; d++) {
      const key = dateKey(year, month, d);
      const btn = document.createElement('button');
      btn.className = 'day-cell';
      if (key === today) btn.classList.add('today');

      const numSpan = document.createElement('span');
      numSpan.className = 'day-number';
      numSpan.textContent = d;
      btn.appendChild(numSpan);

      // Plan dots
      const dayPlans = plans[key] || [];
      if (dayPlans.length > 0) {
        const dotsDiv = document.createElement('div');
        dotsDiv.className = 'plan-dots';
        for (let p = 0; p < Math.min(dayPlans.length, 4); p++) {
          const dot = document.createElement('span');
          dot.className = 'plan-dot ' + getPlanDotColor(p);
          dotsDiv.appendChild(dot);
        }
        if (dayPlans.length > 4) {
          const more = document.createElement('span');
          more.style.fontSize = '0.55rem';
          more.style.fontWeight = '700';
          more.style.color = 'var(--warm-brown)';
          more.textContent = '+';
          dotsDiv.appendChild(more);
        }
        btn.appendChild(dotsDiv);
      }

      btn.addEventListener('click', function () {
        openModal(key);
      });

      container.appendChild(btn);
    }

    // Fill remaining cells to complete the grid
    const totalCells = firstDay + daysInMonth;
    const remainder = totalCells % 7;
    if (remainder > 0) {
      for (let i = 0; i < 7 - remainder; i++) {
        const empty = document.createElement('button');
        empty.className = 'day-cell empty';
        empty.disabled = true;
        container.appendChild(empty);
      }
    }
  }

  function renderCalendars() {
    const [m1, m2] = getMonths();
    renderMonth(calendarDays1, monthTitle1, m1.year, m1.month);
    renderMonth(calendarDays2, monthTitle2, m2.year, m2.month);
    updateMonthRangeLabel(m1, m2);
  }

  function updateMonthRangeLabel(m1, m2) {
    monthRangeLabel.textContent = `${MONTH_NAMES[m1.month]} - ${MONTH_NAMES[m2.month]} ${m2.year}`;
  }

  // --- Modal ---
  function openModal(key) {
    selectedDate = key;
    modalTitle.textContent = formatDateNice(key);
    renderPlanList();
    modalOverlay.classList.add('active');
    planInput.value = '';
    setTimeout(function () { planInput.focus(); }, 100);
  }

  function closeModal() {
    modalOverlay.classList.remove('active');
    selectedDate = null;
  }

  function renderPlanList() {
    planList.innerHTML = '';
    const dayPlans = plans[selectedDate] || [];

    if (dayPlans.length === 0) {
      const li = document.createElement('li');
      li.className = 'plan-item';
      li.style.background = 'rgba(135, 206, 235, 0.15)';
      li.style.borderLeftColor = 'var(--sky-blue)';
      li.innerHTML = '<span class="plan-text" style="font-style:italic;opacity:0.6;">No plans yet - add one below!</span>';
      planList.appendChild(li);
      return;
    }

    dayPlans.forEach(function (text, idx) {
      const li = document.createElement('li');
      li.className = 'plan-item';

      const colorDot = document.createElement('span');
      colorDot.className = 'plan-color ' + getPlanColor(idx);

      const textSpan = document.createElement('span');
      textSpan.className = 'plan-text';
      textSpan.textContent = text;

      const delBtn = document.createElement('button');
      delBtn.className = 'plan-delete';
      delBtn.innerHTML = '&times;';
      delBtn.title = 'Delete plan';
      delBtn.addEventListener('click', function () {
        deletePlan(selectedDate, idx);
      });

      li.appendChild(colorDot);
      li.appendChild(textSpan);
      li.appendChild(delBtn);
      planList.appendChild(li);
    });
  }

  function addPlan(key, text) {
    text = text.trim();
    if (!text) return;
    if (!plans[key]) plans[key] = [];
    plans[key].push(text);
    savePlans();
    renderPlanList();
    renderCalendars();

    // Sun assistant reacts to busy days
    const count = plans[key].length;
    if (count === 1) {
      showSunMessage("First plan of the day! Nice start!");
    } else if (count === 3) {
      showSunMessage("Looks like a busy day! You got this!");
    } else if (count >= 5) {
      showSunMessage("Whoa, super packed day! Remember to breathe!");
    }
  }

  function deletePlan(key, index) {
    if (plans[key]) {
      plans[key].splice(index, 1);
      if (plans[key].length === 0) {
        delete plans[key];
      }
      savePlans();
      renderPlanList();
      renderCalendars();
    }
  }

  // --- Sun Assistant ---
  function showSunMessage(msg) {
    assistantMessage.textContent = msg;
    assistantBubble.classList.add('visible');

    // Clear any existing auto-hide timer
    clearTimeout(sunTimer);
    sunTimer = setTimeout(function () {
      assistantBubble.classList.remove('visible');
    }, 5000);
  }

  function startSunAssistant() {
    // Show initial message
    setTimeout(function () {
      showSunMessage(sunMessages[0]);
    }, 1200);

    // Rotate messages every 15 seconds
    setInterval(function () {
      sunMessageIndex = (sunMessageIndex + 1) % sunMessages.length;
      showSunMessage(sunMessages[sunMessageIndex]);
    }, 15000);

    // Click on sun assistant to get a random tip
    sunAssistant.querySelector('.assistant-sun').addEventListener('click', function () {
      const randomIndex = Math.floor(Math.random() * sunMessages.length);
      showSunMessage(sunMessages[randomIndex]);
    });
  }

  // --- Toast ---
  function showToast(msg) {
    toast.textContent = msg;
    toast.classList.add('visible');
    setTimeout(function () {
      toast.classList.remove('visible');
    }, 2500);
  }

  // --- Event Listeners ---
  prevBtn.addEventListener('click', function () {
    currentMonthOffset--;
    renderCalendars();
  });

  nextBtn.addEventListener('click', function () {
    currentMonthOffset++;
    renderCalendars();
  });

  modalClose.addEventListener('click', closeModal);

  modalOverlay.addEventListener('click', function (e) {
    if (e.target === modalOverlay) closeModal();
  });

  addPlanBtn.addEventListener('click', function () {
    if (selectedDate) {
      addPlan(selectedDate, planInput.value);
      planInput.value = '';
      planInput.focus();
    }
  });

  planInput.addEventListener('keydown', function (e) {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (selectedDate) {
        addPlan(selectedDate, planInput.value);
        planInput.value = '';
      }
    }
  });

  shareBtn.addEventListener('click', copyShareLink);

  // Escape key closes modal
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && modalOverlay.classList.contains('active')) {
      closeModal();
    }
  });

  // --- Init ---
  loadPlans();
  loadFromURL();
  renderCalendars();
  startSunAssistant();

})();
