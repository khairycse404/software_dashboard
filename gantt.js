/* ==========================================================
   Team Penguins · MATE ROV 2027 · Full-Season Dependency Gantt
   - Full 142-day season (Dec 1 -> Apr 21) + Finals Hold (Dec 13 -> Jan 17)
   - Blackout-aware DAG scheduler & exact Critical Path
   - 3 Zoom levels (Season fits 100% cleanly with zero scrollbar)
   - Collapsible Phases + Drag-to-Resize + 1-Click Status + Tooltip
   ========================================================== */

(() => {
  "use strict";

  const DRAFT_KEY = "penguins_gantt_draft_v4";
  const GH_REPO_KEY = "penguins_gantt_gh_repo";
  const GH_PAT_KEY = "penguins_gantt_gh_pat";

  const ROW_H = 48;
  const PHASE_H = 36;
  const TARGET_SEASON_DAYS = 142; // Dec 1 -> Apr 21

  const TEAM_COLORS = {
    Mechanical: "#16a34a",
    Electrical: "#d97706",
    ROS: "#2563eb",
    AI: "#06b6d4",
    GUI: "#9333ea",
    Integration: "#94a3b8"
  };

  const DEFAULT_PHASES = [
    { id: "P1", name: "Phase 1 · Workshops" },
    { id: "P2", name: "Phase 2 · Fab & R&D" },
    { id: "P3", name: "Phase 3 · Integration" },
    { id: "P4", name: "Phase 4 · Pool Trials" }
  ];

  const DEFAULT_BLACKOUTS = [
    { id: "FINALS", label: "Finals Hold", startDate: "2026-12-13", endDate: "2027-01-17" }
  ];

  const DEFAULT_ROADMAP = {
    title: "Penguins MATE ROV 2027 — Full Season Dependency Roadmap",
    kickoffDate: "2026-12-01",
    targetDays: 142,
    useDates: true,
    blackouts: DEFAULT_BLACKOUTS,
    phases: DEFAULT_PHASES,
    tasks: [
      { id: "W-01", phase: "P1", name: "Workshops & Roster Filtration", team: "Integration", owner: "All Leads", duration: 12, dependsOn: [], status: "In Progress", notes: "4 workshop sessions, Task 1 & 2, and final roster lock before Finals Hold (Dec 13)." },
      { id: "M-01", phase: "P2", name: "Seal Underwater Camera", team: "Mechanical", owner: "Aya", duration: 5, dependsOn: ["W-01"], status: "Not Started", notes: "Waterproof acrylic dome + O-ring pressure test before handing camera to AI." },
      { id: "AI-01", phase: "P2", name: "Collect Pool Dataset", team: "AI", owner: "Habiba", duration: 8, dependsOn: ["M-01"], status: "Not Started", notes: "Capture underwater mission props once M-01 camera is sealed." },
      { id: "AI-02", phase: "P2", name: "Train YOLO11-OBB & Track", team: "AI", owner: "M. NourEldeen", duration: 12, dependsOn: ["AI-01"], status: "Not Started", notes: "Gray World + CLAHE color fix + ByteTrack exported to ONNX/TensorRT." },
      { id: "M-02", phase: "P2", name: "ROV Frame & Thruster Mounts", team: "Mechanical", owner: "Zeyad", duration: 14, dependsOn: ["W-01"], status: "Not Started", notes: "6-thruster vectored frame fabrication and buoyancy foam placement." },
      { id: "M-03", phase: "P2", name: "Electronics Enclosure Seal", team: "Mechanical", owner: "M. Hisham", duration: 12, dependsOn: ["M-02"], status: "Not Started", notes: "Watertight tube + penetrators for RPi 4, ESP32, and 6 ESCs." },
      { id: "E-01", phase: "P2", name: "Power Bus & ESC Harness", team: "Electrical", owner: "Moaz", duration: 13, dependsOn: ["M-02"], status: "Not Started", notes: "Main power bus, fuses, kill-switch relay, and 6x ESC PWM wiring." },
      { id: "E-02", phase: "P2", name: "ESP32 + IMU & Depth Bench", team: "Electrical", owner: "Elec SW", duration: 8, dependsOn: ["W-01"], status: "Done", notes: "I2C depth sensor + IMU streaming cleanly over UART to RPi 4." },
      { id: "ROS-01", phase: "P2", name: "Micro-ROS & 6-DOF Mixer", team: "ROS", owner: "Ahmed Haytham", duration: 14, dependsOn: ["E-02"], status: "In Progress", notes: "100 Hz ESP32 control loop + Two-Pass current limiter + watchdog." },
      { id: "GUI-01", phase: "P2", name: "React Pilot HUD & E-Stop", team: "GUI", owner: "Hager & Jana", duration: 14, dependsOn: ["ROS-01"], status: "Not Started", notes: "Low-latency camera grid, live telemetry, Foxglove bridge & E-Stop." },
      { id: "FLT-01", phase: "P2", name: "Vertical Float Fabrication", team: "Mechanical", owner: "Salma", duration: 14, dependsOn: ["W-01"], status: "Not Started", notes: "Independent vertical profile float piston & waterproof sealing." },
      { id: "FLT-02", phase: "P2", name: "Float Comms & GUI Tab", team: "GUI", owner: "Jana & Moaz", duration: 10, dependsOn: ["FLT-01"], status: "Not Started", notes: "Standalone Float tab (outside ROS) plotting depth-vs-time profile." },
      { id: "INT-01", phase: "P3", name: "Dry Bench Full Integration", team: "Integration", owner: "All Leads", duration: 10, dependsOn: ["M-03", "E-01", "ROS-01", "GUI-01"], status: "Not Started", notes: "Mount electronics inside sealed housing; verify 6 thrusters + HUD." },
      { id: "INT-02", phase: "P3", name: "Live Camera + AI + Sim", team: "Integration", owner: "AI + ROS", duration: 8, dependsOn: ["INT-01", "AI-02"], status: "Not Started", notes: "uStreamer multi-cam into topside YOLO overlay + Gazebo rehearsal." },
      { id: "ROS-02", phase: "P4", name: "Pool Trials & PID Tuning", team: "ROS", owner: "Wateen", duration: 16, dependsOn: ["INT-02"], status: "Not Started", notes: "Pool auto-depth/heading PID tuning, rosbag2 recording, Float tests." },
      { id: "INT-03", phase: "P4", name: "Mock Runs & Tech Docs", team: "Integration", owner: "All Teams", duration: 12, dependsOn: ["ROS-02", "FLT-02"], status: "Not Started", notes: "15-min timed mission drills, Pre-Dive checklist, and SID freeze." }
    ]
  };

  const state = {
    baseData: null,
    data: null,
    scheduled: [],
    blackoutRanges: [],
    totalDays: TARGET_SEASON_DAYS,
    maxEnd: 0,
    filterTeam: "All",
    zoom: "season", // "season" | "week" | "day"
    useDates: true,
    showCritical: false,
    editBarOpen: false,
    hasUnsavedDraft: false,
    collapsedPhases: new Set(),
    editingId: null,
    depsMap: new Map(),
    childrenMap: new Map()
  };

  const $ = (id) => document.getElementById(id);

  function toast(msg, isErr = false) {
    const el = $("ganttToast");
    if (!el) return;
    el.textContent = msg;
    el.className = "gantt-toast" + (isErr ? " is-err" : "");
    el.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(() => { el.hidden = true; }, 3400);
  }

  // ---------- Date & Blackout Math ----------
  function parseIsoLocal(str) {
    const [y, m, d] = (str || "2026-12-01").split("-").map(Number);
    return new Date(y, (m || 1) - 1, d || 1);
  }

  function dateToDayNum(dateStr) {
    const base = parseIsoLocal(state.data.kickoffDate || "2026-12-01");
    const target = parseIsoLocal(dateStr);
    return Math.round((target - base) / 86400000) + 1;
  }

  function dayToDate(dayNum) {
    const base = parseIsoLocal(state.data.kickoffDate || "2026-12-01");
    return new Date(base.getTime() + (dayNum - 1) * 86400000);
  }

  function formatShortDay(dayNum) {
    if (!state.useDates) return `D${dayNum}`;
    return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" }).format(dayToDate(dayNum));
  }

  function formatRange(start, end) {
    return `${formatShortDay(start)} – ${formatShortDay(end)}`;
  }

  function getBlackoutRanges() {
    const list = state.data.blackouts || [];
    return list
      .filter((b) => b.startDate && b.endDate)
      .map((b) => {
        const s = dateToDayNum(b.startDate);
        const e = dateToDayNum(b.endDate);
        return { ...b, startDay: Math.min(s, e), endDay: Math.max(s, e) };
      })
      .filter((b) => b.endDay >= 1);
  }

  function isBlackoutDay(day, ranges) {
    for (const r of ranges) {
      if (day >= r.startDay && day <= r.endDay) return true;
    }
    return false;
  }

  function nextWorkingDay(day, ranges) {
    let d = day;
    let guard = 0;
    while (isBlackoutDay(d, ranges) && guard < 365) {
      d++;
      guard++;
    }
    return d;
  }

  function prevWorkingDay(day, ranges) {
    let d = day;
    let guard = 0;
    while (d > 1 && isBlackoutDay(d, ranges) && guard < 365) {
      d--;
      guard++;
    }
    return d;
  }

  function addWorkingDays(startDay, workingDur, ranges) {
    let d = nextWorkingDay(startDay, ranges);
    let left = Math.max(1, workingDur) - 1;
    let guard = 0;
    while (left > 0 && guard < 600) {
      d++;
      if (!isBlackoutDay(d, ranges)) left--;
      guard++;
    }
    return d;
  }

  function subWorkingDays(endDay, workingDur, ranges) {
    let d = prevWorkingDay(endDay, ranges);
    let left = Math.max(1, workingDur) - 1;
    let guard = 0;
    while (left > 0 && d > 1 && guard < 600) {
      d--;
      if (!isBlackoutDay(d, ranges)) left--;
      guard++;
    }
    return d;
  }

  function countWorkingDaysBetween(startDay, endDay, ranges) {
    if (endDay < startDay) return 0;
    let c = 0;
    for (let d = startDay; d <= endDay; d++) {
      if (!isBlackoutDay(d, ranges)) c++;
    }
    return c;
  }

  // ---------- Blackout-Aware DAG Scheduler ----------
  function scheduleTasks(tasks, ranges) {
    const byId = new Map();
    tasks.forEach((t) => byId.set(t.id, t));

    const depsMap = new Map();
    const childrenMap = new Map();
    const inDeg = new Map();

    tasks.forEach((t) => {
      const valid = (t.dependsOn || []).filter((d) => d !== t.id && byId.has(d));
      depsMap.set(t.id, valid);
      childrenMap.set(t.id, []);
      inDeg.set(t.id, valid.length);
    });

    tasks.forEach((t) => {
      depsMap.get(t.id).forEach((d) => childrenMap.get(d).push(t.id));
    });

    const q = [];
    inDeg.forEach((deg, id) => { if (deg === 0) q.push(id); });
    const topo = [];
    while (q.length) {
      const u = q.shift();
      topo.push(u);
      for (const v of childrenMap.get(u)) {
        inDeg.set(v, inDeg.get(v) - 1);
        if (inDeg.get(v) === 0) q.push(v);
      }
    }

    if (topo.length !== tasks.length) {
      return { error: "Circular dependency detected! Check prerequisite links." };
    }

    const es = new Map();
    const ef = new Map();
    let maxEnd = 1;

    for (const id of topo) {
      const t = byId.get(id);
      const dur = Math.max(1, Number(t.duration) || 1);
      const preds = depsMap.get(id);
      const rawStart = preds.length === 0 ? 1 : Math.max(...preds.map((p) => ef.get(p) + 1));
      const start = nextWorkingDay(rawStart, ranges);
      const end = addWorkingDays(start, dur, ranges);
      es.set(id, start);
      ef.set(id, end);
      if (end > maxEnd) maxEnd = end;
    }

    const ls = new Map();
    const lf = new Map();
    for (let i = topo.length - 1; i >= 0; i--) {
      const id = topo[i];
      const t = byId.get(id);
      const dur = Math.max(1, Number(t.duration) || 1);
      const kids = childrenMap.get(id);
      const rawLF = kids.length === 0 ? maxEnd : Math.min(...kids.map((k) => ls.get(k) - 1));
      const latestFinish = prevWorkingDay(rawLF, ranges);
      const latestStart = subWorkingDays(latestFinish, dur, ranges);
      lf.set(id, latestFinish);
      ls.set(id, latestStart);
    }

    const scheduled = tasks.map((t) => {
      const preds = depsMap.get(t.id);
      const blockedBy = preds
        .map((pid) => byId.get(pid))
        .filter((p) => p && p.status !== "Done")
        .map((p) => p.id);
      const start = es.get(t.id);
      const end = ef.get(t.id);
      const dur = Math.max(1, Number(t.duration) || 1);
      const calSpan = end - start + 1;
      const slack = countWorkingDaysBetween(start, ls.get(t.id) - 1, ranges);
      return {
        ...t,
        phase: t.phase || "P2",
        duration: dur,
        dependsOn: preds,
        start,
        end,
        calSpan,
        pausedDays: Math.max(0, calSpan - dur),
        slack,
        isCritical: slack === 0,
        blockedBy
      };
    });

    const target = Number(state.data.targetDays) || TARGET_SEASON_DAYS;
    const totalDays = Math.max(target + 4, maxEnd + 6);
    return { scheduled, totalDays, maxEnd, depsMap, childrenMap };
  }

  function wouldCreateCycle(tasks, id, deps) {
    const copy = tasks.map((t) => (t.id === id ? { ...t, dependsOn: deps } : t));
    if (!copy.some((t) => t.id === id)) copy.push({ id, duration: 1, dependsOn: deps });
    return Boolean(scheduleTasks(copy, state.blackoutRanges).error);
  }

  // ---------- Zoom Width (Season fits 100% cleanly -> ZERO scrollbar!) ----------
  function getLayoutMetrics() {
    const wrap = $("ganttBoardWrap");
    const labelW = window.innerWidth <= 900 ? 225 : 288;
    const wrapW = wrap ? wrap.clientWidth : 1200;
    const avail = Math.max(420, wrapW - labelW - 2);

    if (state.zoom === "season") {
      const dayW = avail / state.totalDays;
      const timelineW = Math.floor(avail);
      return { labelW, dayW, timelineW };
    }
    const dayW = state.zoom === "week" ? 15 : 34;
    return { labelW, dayW, timelineW: Math.ceil(state.totalDays * dayW) };
  }

  // ---------- Render ----------
  function recomputeAndRender() {
    state.blackoutRanges = getBlackoutRanges();
    const res = scheduleTasks(state.data.tasks, state.blackoutRanges);
    if (res.error) {
      toast(res.error, true);
      return;
    }
    state.scheduled = res.scheduled;
    state.totalDays = res.totalDays;
    state.maxEnd = res.maxEnd;
    state.depsMap = res.depsMap;
    state.childrenMap = res.childrenMap;

    renderSummary();
    renderBoard();
    updateEditBanner();
  }

  function renderSummary() {
    const all = state.scheduled;
    const done = all.filter((t) => t.status === "Done").length;
    const blocked = all.filter((t) => t.status !== "Done" && t.blockedBy.length > 0).length;
    const crit = all.filter((t) => t.isCritical);
    const target = Number(state.data.targetDays) || TARGET_SEASON_DAYS;
    const buffer = target - state.maxEnd;
    const holdDays = state.blackoutRanges.reduce((acc, b) => acc + (b.endDay - b.startDay + 1), 0);

    $("gKpiDays").textContent = formatShortDay(state.maxEnd);
    $("gKpiDaysSub").textContent = `Day ${state.maxEnd}/${target} · ${holdDays}d Finals hold`;

    const bufCard = $("gKpiBuffer").closest(".gantt-kpi");
    bufCard.classList.toggle("gantt-kpi--over", buffer < 0);
    bufCard.classList.toggle("gantt-kpi--safe", buffer >= 0);
    $("gKpiBuffer").textContent = buffer >= 0 ? `+${buffer} Days` : `${buffer} Days Over`;
    $("gKpiBufferSub").textContent = buffer >= 0 ? "Spare margin vs Apr 21" : "Exceeds Apr 21 deadline!";

    $("gKpiTasks").textContent = `${done} / ${all.length} Done`;
    $("gKpiBlockedSub").textContent = `${blocked} waiting on prereq`;

    $("gKpiCrit").textContent = `${crit.length} Tasks`;
    $("gKpiCritSub").textContent = crit.map((t) => t.id).join(" → ");
  }

  function renderTimelineHeader(dayW, timelineW) {
    const head = $("ganttTimelineHead");
    head.innerHTML = "";
    head.style.width = `${timelineW}px`;

    if (state.zoom === "season") {
      if (state.useDates) {
        let curMonth = -1;
        for (let d = 1; d <= state.totalDays; d++) {
          const dt = dayToDate(d);
          if (dt.getMonth() !== curMonth || d === 1) {
            curMonth = dt.getMonth();
            const tick = document.createElement("div");
            tick.className = "g-tick";
            tick.style.left = `${(d - 1) * dayW}px`;
            tick.textContent = new Intl.DateTimeFormat(undefined, { month: "short", year: "2-digit" }).format(dt);
            const sm = document.createElement("small");
            sm.textContent = `D${d}`;
            tick.append(sm);
            head.append(tick);
          }
        }
      } else {
        for (let d = 1; d <= state.totalDays; d += 14) {
          const tick = document.createElement("div");
          tick.className = "g-tick";
          tick.style.left = `${(d - 1) * dayW}px`;
          tick.textContent = `W${Math.floor((d - 1) / 7) + 1}`;
          const sm = document.createElement("small");
          sm.textContent = `D${d}`;
          tick.append(sm);
          head.append(tick);
        }
      }
    } else if (state.zoom === "week") {
      for (let d = 1; d <= state.totalDays; d += 7) {
        const tick = document.createElement("div");
        tick.className = "g-tick";
        tick.style.left = `${(d - 1) * dayW}px`;
        tick.textContent = `W${Math.floor((d - 1) / 7) + 1}`;
        const sm = document.createElement("small");
        sm.textContent = formatShortDay(d);
        tick.append(sm);
        head.append(tick);
      }
    } else {
      for (let d = 1; d <= state.totalDays; d++) {
        const tick = document.createElement("div");
        tick.className = "g-tick" + ((d - 1) % 7 === 0 ? "" : " g-tick--sub");
        tick.style.left = `${(d - 1) * dayW}px`;
        tick.style.width = `${dayW}px`;
        tick.style.textAlign = "center";
        tick.style.padding = "5px 0 0";
        tick.textContent = state.useDates ? String(dayToDate(d).getDate()) : `D${d}`;
        if (state.useDates && (d === 1 || dayToDate(d).getDate() === 1)) {
          const sm = document.createElement("small");
          sm.textContent = new Intl.DateTimeFormat(undefined, { month: "short" }).format(dayToDate(d));
          tick.append(sm);
        }
        head.append(tick);
      }
    }
  }

  function renderBoard() {
    const { labelW, dayW, timelineW } = getLayoutMetrics();
    $("ganttBoard").style.width = `${labelW + timelineW}px`;
    renderTimelineHeader(dayW, timelineW);

    const body = $("ganttBody");
    body.innerHTML = "";

    const phases = state.data.phases && state.data.phases.length ? state.data.phases : DEFAULT_PHASES;
    const filtered = state.scheduled.filter(
      (t) => state.filterTeam === "All" || t.team === state.filterTeam
    );

    const yCenterById = new Map();
    const rowEls = new Map();
    const visibleTasks = [];
    let curY = 0;

    const gridStepPx = state.zoom === "day" ? dayW : state.zoom === "week" ? dayW * 7 : dayW * 14;

    phases.forEach((ph) => {
      const pTasks = filtered.filter((t) => t.phase === ph.id);
      if (pTasks.length === 0) return;

      const isCollapsed = state.collapsedPhases.has(ph.id);
      const phStart = Math.min(...pTasks.map((t) => t.start));
      const phEnd = Math.max(...pTasks.map((t) => t.end));
      const phDone = pTasks.filter((t) => t.status === "Done").length;

      // Phase Header Row
      const phRow = document.createElement("div");
      phRow.className = "g-phase-row";

      const phInfo = document.createElement("div");
      phInfo.className = "g-phase-info";
      phInfo.addEventListener("click", () => {
        if (state.collapsedPhases.has(ph.id)) state.collapsedPhases.delete(ph.id);
        else state.collapsedPhases.add(ph.id);
        renderBoard();
      });

      const phTitle = document.createElement("span");
      phTitle.textContent = `${isCollapsed ? "▸" : "▾"} ${ph.name}`;
      const phMeta = document.createElement("span");
      phMeta.style.fontSize = "0.69rem";
      phMeta.style.color = "var(--text-dim)";
      phMeta.textContent = `${phDone}/${pTasks.length}`;
      phInfo.append(phTitle, phMeta);

      const phTrack = document.createElement("div");
      phTrack.className = "g-phase-track";
      phTrack.style.width = `${timelineW}px`;
      phTrack.style.backgroundImage = `linear-gradient(to right, rgba(213, 219, 253, 0.05) 1px, transparent 1px)`;
      phTrack.style.backgroundSize = `${gridStepPx}px 100%`;

      const phBar = document.createElement("div");
      phBar.className = "g-phase-bar";
      phBar.style.left = `${(phStart - 1) * dayW}px`;
      phBar.style.width = `${Math.max((phEnd - phStart + 1) * dayW, 12)}px`;
      const phLbl = document.createElement("span");
      phLbl.className = "g-phase-bar__lbl";
      phLbl.textContent = formatRange(phStart, phEnd);
      phBar.append(phLbl);
      phTrack.append(phBar);

      phRow.append(phInfo, phTrack);
      body.append(phRow);
      curY += PHASE_H;

      if (isCollapsed) return;

      // Task Rows
      pTasks.forEach((t) => {
        visibleTasks.push(t);
        yCenterById.set(t.id, curY + ROW_H / 2);

        const row = document.createElement("div");
        row.className = "gantt-row";
        row.dataset.id = t.id;

        const info = document.createElement("div");
        info.className = "gantt-row-info";

        const main = document.createElement("div");
        main.className = "gantt-row-main";
        main.addEventListener("click", () => openTaskDialog(t.id));

        const top = document.createElement("div");
        top.className = "gantt-row-top";
        const idTag = document.createElement("span");
        idTag.className = "g-id";
        idTag.textContent = t.id;
        const nm = document.createElement("span");
        nm.className = "g-name";
        nm.textContent = t.name;
        top.append(idTag, nm);

        const sub = document.createElement("div");
        sub.className = "gantt-row-sub";
        const dot = document.createElement("span");
        dot.className = "g-team-dot";
        dot.style.background = TEAM_COLORS[t.team] || "#94a3b8";
        const owner = document.createElement("span");
        owner.className = "g-owner-txt";
        owner.textContent = `${t.owner || t.team} · ${t.duration}d`;
        sub.append(dot, owner);

        if (t.status !== "Done" && t.blockedBy.length > 0) {
          const lock = document.createElement("span");
          lock.className = "g-lock-pill";
          lock.textContent = `🔒 ${t.blockedBy.length}`;
          lock.title = `Waiting on: ${t.blockedBy.join(", ")}`;
          sub.append(lock);
        }
        main.append(top, sub);

        const stBtn = document.createElement("button");
        stBtn.type = "button";
        const stKey = (t.status || "Not Started").replace(/\s+/g, "");
        stBtn.className = `g-status-btn g-status-btn--${stKey}`;
        stBtn.textContent = t.status === "Done" ? "✓ Done" : t.status === "In Progress" ? "Active" : "Todo";
        stBtn.title = "Click to cycle status";
        stBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          cycleTaskStatus(t.id);
        });

        info.append(main, stBtn);

        // Timeline Track
        const track = document.createElement("div");
        track.className = "gantt-track";
        track.style.width = `${timelineW}px`;
        track.style.backgroundImage = `linear-gradient(to right, rgba(213, 219, 253, 0.05) 1px, transparent 1px)`;
        track.style.backgroundSize = `${gridStepPx}px 100%`;

        const barPxW = Math.max(t.calSpan * dayW - 2, 24);
        const bar = document.createElement("div");
        bar.className = `g-bar team-${t.team}` +
          (t.status === "Done" ? " is-done" : "") +
          (state.showCritical && t.isCritical ? " is-critical" : "");
        bar.style.left = `${(t.start - 1) * dayW + 1}px`;
        bar.style.width = `${barPxW}px`;

        // Minimal, crisp bar label — zero overflowing text clutter
        const bTxt = document.createElement("span");
        bTxt.className = "g-bar__txt";
        if (barPxW >= 95) {
          bTxt.textContent = `${t.id} · ${t.duration}d`;
        } else if (barPxW >= 44) {
          bTxt.textContent = t.id;
        } else {
          bTxt.textContent = `${t.duration}d`;
        }
        bar.append(bTxt);

        const handle = document.createElement("span");
        handle.className = "g-bar-resize";
        handle.title = "Drag to resize active days";
        handle.addEventListener("mousedown", (ev) => startBarResize(ev, t, bar, dayW));
        bar.append(handle);

        bar.addEventListener("click", () => {
          if (bar.dataset.justResized === "1") {
            bar.dataset.justResized = "0";
            return;
          }
          openTaskDialog(t.id);
        });

        row.addEventListener("mouseenter", (ev) => {
          highlightChain(t.id, rowEls, arrowEls);
          showTooltip(ev, t);
        });
        row.addEventListener("mousemove", moveTooltip);
        row.addEventListener("mouseleave", () => {
          clearHighlight(rowEls, arrowEls);
          hideTooltip();
        });

        track.append(bar);
        row.append(info, track);
        body.append(row);
        rowEls.set(t.id, row);
        curY += ROW_H;
      });
    });

    // Finals Hold Blackout Bands
    state.blackoutRanges.forEach((b) => {
      const sClamped = Math.max(1, b.startDay);
      const eClamped = Math.min(state.totalDays, b.endDay);
      if (eClamped < sClamped) return;
      const band = document.createElement("div");
      band.className = "g-blackout-band";
      band.style.left = `${labelW + (sClamped - 1) * dayW}px`;
      band.style.width = `${(eClamped - sClamped + 1) * dayW}px`;

      const tag = document.createElement("span");
      tag.className = "g-blackout-tag";
      tag.textContent = `📚 ${b.label || "Finals Hold"} · ${formatRange(b.startDay, b.endDay)}`;
      band.append(tag);

      const wm = document.createElement("span");
      wm.className = "g-blackout-watermark";
      wm.textContent = `${b.label || "FINALS HOLD"} · ${b.endDay - b.startDay + 1} DAYS`;
      band.append(wm);

      body.append(band);
    });

    // MATE Target Finish Line (Day 142 / Apr 21)
    const targetDay = Number(state.data.targetDays) || TARGET_SEASON_DAYS;
    const tLine = document.createElement("div");
    tLine.className = "g-target-line";
    tLine.style.left = `${labelW + targetDay * dayW}px`;
    const tTag = document.createElement("span");
    tTag.className = "g-target-tag";
    tTag.textContent = `🏁 ${formatShortDay(targetDay)}`;
    tLine.append(tTag);
    body.append(tLine);

    // SVG Dependency Arrows
    const svgNS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(svgNS, "svg");
    svg.setAttribute("class", "gantt-svg");
    svg.setAttribute("width", String(timelineW));
    svg.setAttribute("height", String(Math.max(curY, ROW_H)));

    const defs = document.createElementNS(svgNS, "defs");
    [
      ["arrow-norm", "rgba(213, 219, 253, 0.5)"],
      ["arrow-hi", "#38bdf8"],
      ["arrow-crit", "#fb923c"]
    ].forEach(([id, color]) => {
      const m = document.createElementNS(svgNS, "marker");
      m.setAttribute("id", id);
      m.setAttribute("viewBox", "0 0 10 10");
      m.setAttribute("refX", "8");
      m.setAttribute("refY", "5");
      m.setAttribute("markerWidth", "5.5");
      m.setAttribute("markerHeight", "5.5");
      m.setAttribute("orient", "auto-start-reverse");
      const p = document.createElementNS(svgNS, "path");
      p.setAttribute("d", "M 0 1 L 10 5 L 0 9 z");
      p.setAttribute("fill", color);
      m.append(p);
      defs.append(m);
    });
    svg.append(defs);

    const arrowEls = [];
    const byIdVis = new Map(visibleTasks.map((t) => [t.id, t]));

    visibleTasks.forEach((t) => {
      const toX = (t.start - 1) * dayW + 1;
      const toY = yCenterById.get(t.id);

      t.dependsOn.forEach((predId) => {
        const pred = byIdVis.get(predId);
        if (!pred) return;
        const fromX = pred.end * dayW - 1;
        const fromY = yCenterById.get(predId);

        const gap = Math.max(7, Math.min(13, dayW));
        let d;
        if (toX >= fromX + gap + 4) {
          d = `M ${fromX} ${fromY} H ${fromX + gap} V ${toY} H ${toX - 2}`;
        } else {
          const midY = fromY < toY ? fromY + ROW_H / 2 : fromY - ROW_H / 2;
          d = `M ${fromX} ${fromY} H ${fromX + gap} V ${midY} H ${toX - gap} V ${toY} H ${toX - 2}`;
        }

        const expectedNext = nextWorkingDay(pred.end + 1, state.blackoutRanges);
        const isCritEdge = state.showCritical && pred.isCritical && t.isCritical && expectedNext === t.start;
        const path = document.createElementNS(svgNS, "path");
        path.setAttribute("d", d);
        path.setAttribute("class", "g-arrow" + (isCritEdge ? " is-critical" : ""));
        path.setAttribute("marker-end", isCritEdge ? "url(#arrow-crit)" : "url(#arrow-norm)");
        path.dataset.from = predId;
        path.dataset.to = t.id;
        path.dataset.crit = isCritEdge ? "1" : "0";
        svg.append(path);
        arrowEls.push(path);
      });
    });

    body.append(svg);
  }

  // ---------- Drag-to-Resize Bar ----------
  function startBarResize(ev, task, barEl, dayW) {
    ev.stopPropagation();
    ev.preventDefault();
    const startX = ev.clientX;
    const origDur = task.duration;
    let newDur = origDur;
    barEl.classList.add("is-resizing");

    const onMove = (e) => {
      const deltaDays = Math.round((e.clientX - startX) / dayW);
      newDur = Math.max(1, Math.min(120, origDur + deltaDays));
      barEl.style.width = `${Math.max((newDur + task.pausedDays) * dayW - 2, 24)}px`;
    };

    const onUp = () => {
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseup", onUp);
      barEl.classList.remove("is-resizing");
      if (newDur !== origDur) {
        barEl.dataset.justResized = "1";
        const item = state.data.tasks.find((x) => x.id === task.id);
        if (item) {
          item.duration = newDur;
          saveDraft();
          recomputeAndRender();
          toast(`${task.id} → ${newDur} active days (dependents shifted).`);
        }
      }
    };

    document.addEventListener("mousemove", onMove);
    document.addEventListener("mouseup", onUp);
  }

  // ---------- 1-Click Status Cycle ----------
  function cycleTaskStatus(taskId) {
    const order = ["Not Started", "In Progress", "Done"];
    const t = state.data.tasks.find((x) => x.id === taskId);
    if (!t) return;
    t.status = order[(order.indexOf(t.status || "Not Started") + 1) % order.length];
    saveDraft();
    recomputeAndRender();
  }

  // ---------- Rich Hover Tooltip & Chain Highlight ----------
  function showTooltip(ev, t) {
    const tt = $("gTooltip");
    tt.innerHTML = "";
    const title = document.createElement("strong");
    title.textContent = `[${t.id}] ${t.name}`;
    tt.append(title);

    const durInfo = t.pausedDays > 0
      ? `${t.duration} active days (+${t.pausedDays}d Finals pause)`
      : `${t.duration} active days`;

    const lines = [
      `${formatRange(t.start, t.end)} · ${durInfo}`,
      `${t.team} · Owner: ${t.owner || "—"}`,
      `Status: ${t.status}${t.blockedBy.length && t.status !== "Done" ? ` (Waiting on ${t.blockedBy.join(", ")})` : ""}`,
      `Prereqs: ${t.dependsOn.length ? t.dependsOn.join(", ") : "None"} · Slack: ${t.slack}d${t.isCritical ? " 🔥" : ""}`
    ];
    lines.forEach((l) => {
      const div = document.createElement("div");
      div.className = "g-tt-row";
      div.textContent = l;
      tt.append(div);
    });
    if (t.notes) {
      const note = document.createElement("div");
      note.className = "g-tt-note";
      note.textContent = t.notes;
      tt.append(note);
    }
    tt.hidden = false;
    moveTooltip(ev);
  }

  function moveTooltip(ev) {
    const tt = $("gTooltip");
    if (tt.hidden) return;
    const pad = 14;
    let x = ev.clientX + pad;
    let y = ev.clientY + pad;
    if (x + tt.offsetWidth > window.innerWidth - 10) x = ev.clientX - tt.offsetWidth - pad;
    if (y + tt.offsetHeight > window.innerHeight - 10) y = ev.clientY - tt.offsetHeight - pad;
    tt.style.left = `${Math.max(8, x)}px`;
    tt.style.top = `${Math.max(8, y)}px`;
  }

  function hideTooltip() {
    $("gTooltip").hidden = true;
  }

  function getChainIds(rootId) {
    const set = new Set([rootId]);
    const up = [rootId];
    while (up.length) {
      const cur = up.pop();
      for (const p of (state.depsMap.get(cur) || [])) {
        if (!set.has(p)) { set.add(p); up.push(p); }
      }
    }
    const down = [rootId];
    while (down.length) {
      const cur = down.pop();
      for (const c of (state.childrenMap.get(cur) || [])) {
        if (!set.has(c)) { set.add(c); down.push(c); }
      }
    }
    return set;
  }

  function highlightChain(id, rowEls, arrowEls) {
    const chain = getChainIds(id);
    rowEls.forEach((el, rid) => {
      el.classList.toggle("is-hi", chain.has(rid));
      el.classList.toggle("is-dim", !chain.has(rid));
    });
    arrowEls.forEach((a) => {
      const hit = chain.has(a.dataset.from) && chain.has(a.dataset.to);
      a.classList.toggle("is-hi", hit);
      a.classList.toggle("is-dim", !hit);
      if (hit) a.setAttribute("marker-end", "url(#arrow-hi)");
    });
  }

  function clearHighlight(rowEls, arrowEls) {
    rowEls.forEach((el) => el.classList.remove("is-hi", "is-dim"));
    arrowEls.forEach((a) => {
      a.classList.remove("is-hi", "is-dim");
      a.setAttribute("marker-end", a.dataset.crit === "1" ? "url(#arrow-crit)" : "url(#arrow-norm)");
    });
  }

  // ---------- Local Draft Storage ----------
  function saveDraft() {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(state.data));
    state.hasUnsavedDraft = true;
    updateEditBanner();
  }

  function updateEditBanner() {
    $("ganttEditBar").hidden = !(state.editBarOpen || state.hasUnsavedDraft);
  }

  // ---------- Add / Edit Task Modal ----------
  function nextTaskId(prefix) {
    let n = 1;
    const ids = new Set(state.data.tasks.map((t) => t.id));
    while (ids.has(`${prefix}-${String(n).padStart(2, "0")}`)) n++;
    return `${prefix}-${String(n).padStart(2, "0")}`;
  }

  function openTaskDialog(taskId = null) {
    hideTooltip();
    state.editingId = taskId;
    const task = taskId ? state.data.tasks.find((t) => t.id === taskId) : null;

    $("gDlgTitle").textContent = task ? `Edit · ${task.id}` : "Add Task";
    $("gFieldId").value = task ? task.id : nextTaskId("M");
    $("gFieldId").readOnly = Boolean(task);
    $("gFieldPhase").value = task ? (task.phase || "P2") : "P2";
    $("gFieldTeam").value = task ? task.team : "Mechanical";
    $("gFieldName").value = task ? task.name : "";
    $("gFieldOwner").value = task ? (task.owner || "") : "";
    $("gFieldDuration").value = task ? task.duration : 5;
    $("gFieldStatus").value = task ? (task.status || "Not Started") : "Not Started";
    $("gFieldNotes").value = task ? (task.notes || "") : "";
    $("gBtnDelete").hidden = !task;

    const box = $("gDepsBox");
    box.innerHTML = "";
    const selected = new Set(task ? (task.dependsOn || []) : []);
    state.data.tasks
      .filter((o) => !task || o.id !== task.id)
      .forEach((o) => {
        const lbl = document.createElement("label");
        lbl.className = "g-dep-opt";
        const cb = document.createElement("input");
        cb.type = "checkbox";
        cb.value = o.id;
        cb.checked = selected.has(o.id);
        const sp = document.createElement("span");
        sp.textContent = `[${o.id}] ${o.name} (${o.duration}d)`;
        lbl.append(cb, sp);
        box.append(lbl);
      });

    $("ganttTaskDialog").showModal();
  }

  function handleSaveTask(ev) {
    ev.preventDefault();
    const id = $("gFieldId").value.trim().toUpperCase();
    const phase = $("gFieldPhase").value;
    const team = $("gFieldTeam").value;
    const name = $("gFieldName").value.trim();
    const owner = $("gFieldOwner").value.trim();
    const duration = Math.max(1, parseInt($("gFieldDuration").value, 10) || 1);
    const status = $("gFieldStatus").value;
    const notes = $("gFieldNotes").value.trim();
    const dependsOn = Array.from($("gDepsBox").querySelectorAll("input:checked")).map((c) => c.value);

    if (!id || !name) return;
    if (!state.editingId && state.data.tasks.some((t) => t.id === id)) {
      toast(`ID "${id}" already exists.`, true);
      return;
    }
    if (wouldCreateCycle(state.data.tasks, id, dependsOn)) {
      toast("Circular dependency detected!", true);
      return;
    }

    const obj = { id, phase, name, team, owner, duration, dependsOn, status, notes };
    if (state.editingId) {
      const idx = state.data.tasks.findIndex((t) => t.id === state.editingId);
      if (idx >= 0) state.data.tasks[idx] = obj;
    } else {
      state.data.tasks.push(obj);
    }

    state.collapsedPhases.delete(phase);
    if (state.filterTeam !== "All" && state.filterTeam !== team) {
      state.filterTeam = "All";
      document.querySelectorAll(".g-pill[data-gteam]").forEach((b) => {
        b.classList.toggle("is-active", b.dataset.gteam === "All");
      });
    }

    saveDraft();
    $("ganttTaskDialog").close();
    recomputeAndRender();
    toast(`Saved ${id}.`);
  }

  function handleDeleteTask() {
    if (!state.editingId) return;
    if (!confirm(`Delete "${state.editingId}"?`)) return;
    const delId = state.editingId;
    state.data.tasks = state.data.tasks
      .filter((t) => t.id !== delId)
      .map((t) => ({ ...t, dependsOn: (t.dependsOn || []).filter((d) => d !== delId) }));
    saveDraft();
    $("ganttTaskDialog").close();
    recomputeAndRender();
    toast(`Deleted ${delId}.`);
  }

  // ---------- Export & GitHub Publish ----------
  function exportRoadmapJson() {
    const blob = new Blob([JSON.stringify(state.data, null, 2) + "\n"], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "roadmap.json";
    a.click();
    URL.revokeObjectURL(url);
    toast("Downloaded roadmap.json.");
  }

  function toBase64Utf8(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = "";
    for (const b of bytes) bin += String.fromCharCode(b);
    return btoa(bin);
  }

  async function handlePublishGithub(ev) {
    ev.preventDefault();
    const repo = $("gPubRepo").value.trim().replace(/^https?:\/\/github\.com\//i, "").replace(/\.git$/, "");
    const token = $("gPubToken").value.trim();
    if (!repo || !token) return;

    $("gBtnConfirmPublish").disabled = true;
    try {
      const headers = {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${token}`,
        "X-GitHub-Api-Version": "2022-11-28"
      };
      let sha;
      const getRes = await fetch(`https://api.github.com/repos/${repo}/contents/roadmap.json?ref=main`, { headers });
      if (getRes.ok) sha = (await getRes.json()).sha;

      const putRes = await fetch(`https://api.github.com/repos/${repo}/contents/roadmap.json`, {
        method: "PUT",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({
          message: "Update roadmap.json via Dependency Gantt",
          content: toBase64Utf8(JSON.stringify(state.data, null, 2) + "\n"),
          branch: "main",
          ...(sha ? { sha } : {})
        })
      });
      if (!putRes.ok) {
        const e = await putRes.json().catch(() => ({}));
        throw new Error(e.message || `HTTP ${putRes.status}`);
      }

      localStorage.setItem(GH_REPO_KEY, repo);
      localStorage.setItem(GH_PAT_KEY, token);
      localStorage.removeItem(DRAFT_KEY);
      state.hasUnsavedDraft = false;
      state.baseData = JSON.parse(JSON.stringify(state.data));
      $("ganttPublishDialog").close();
      updateEditBanner();
      toast("Published roadmap.json live to GitHub!");
    } catch (err) {
      toast(`Publish failed: ${err.message}`, true);
    } finally {
      $("gBtnConfirmPublish").disabled = false;
    }
  }

  function syncHoldInputs() {
    const hold = (state.data.blackouts && state.data.blackouts[0]) || DEFAULT_BLACKOUTS[0];
    $("gHoldStart").value = hold.startDate || "2026-12-13";
    $("gHoldEnd").value = hold.endDate || "2027-01-17";
  }

  function handleHoldChange() {
    const s = $("gHoldStart").value;
    const e = $("gHoldEnd").value;
    if (!s || !e) return;
    if (!state.data.blackouts || !state.data.blackouts.length) {
      state.data.blackouts = [{ id: "FINALS", label: "Finals Hold", startDate: s, endDate: e }];
    } else {
      state.data.blackouts[0].startDate = s;
      state.data.blackouts[0].endDate = e;
    }
    saveDraft();
    recomputeAndRender();
  }

  // ---------- Init ----------
  async function init() {
    if (!$("ganttBody")) return;

    try {
      const res = await fetch("./roadmap.json?v=" + Date.now());
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      state.baseData = await res.json();
    } catch {
      state.baseData = JSON.parse(JSON.stringify(DEFAULT_ROADMAP));
    }
    if (!state.baseData.phases) state.baseData.phases = DEFAULT_PHASES;
    if (!state.baseData.blackouts) state.baseData.blackouts = JSON.parse(JSON.stringify(DEFAULT_BLACKOUTS));

    const draftRaw = localStorage.getItem(DRAFT_KEY);
    if (draftRaw) {
      try {
        const p = JSON.parse(draftRaw);
        if (p && Array.isArray(p.tasks) && p.tasks.length > 0) {
          state.data = p;
          if (!state.data.blackouts) state.data.blackouts = JSON.parse(JSON.stringify(DEFAULT_BLACKOUTS));
          state.hasUnsavedDraft = true;
        }
      } catch {}
    }
    if (!state.data) state.data = JSON.parse(JSON.stringify(state.baseData));

    state.useDates = state.data.useDates !== false;
    $("gKickoffDate").value = state.data.kickoffDate || "2026-12-01";
    syncHoldInputs();
    $("gBtnDateMode").classList.toggle("is-active", state.useDates);

    document.querySelectorAll(".g-zoom[data-zoom]").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".g-zoom[data-zoom]").forEach((b) => b.classList.remove("is-active"));
        btn.classList.add("is-active");
        state.zoom = btn.dataset.zoom;
        renderBoard();
      });
    });

    $("gBtnDateMode").addEventListener("click", () => {
      state.useDates = !state.useDates;
      state.data.useDates = state.useDates;
      $("gBtnDateMode").classList.toggle("is-active", state.useDates);
      $("gBtnDateMode").textContent = state.useDates ? "📅 Dates" : "# Days";
      recomputeAndRender();
    });

    document.querySelectorAll(".g-pill[data-gteam]").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".g-pill[data-gteam]").forEach((b) => b.classList.remove("is-active"));
        btn.classList.add("is-active");
        state.filterTeam = btn.dataset.gteam;
        renderBoard();
      });
    });

    $("gBtnTogglePhases").addEventListener("click", () => {
      const phases = state.data.phases || DEFAULT_PHASES;
      if (state.collapsedPhases.size === 0) {
        phases.forEach((p) => state.collapsedPhases.add(p.id));
        $("gBtnTogglePhases").textContent = "⊞ Phases";
      } else {
        state.collapsedPhases.clear();
        $("gBtnTogglePhases").textContent = "⊟ Phases";
      }
      renderBoard();
    });

    $("gBtnCritical").addEventListener("click", () => {
      state.showCritical = !state.showCritical;
      $("gBtnCritical").classList.toggle("is-on", state.showCritical);
      renderBoard();
    });

    $("gBtnEditMode").addEventListener("click", () => {
      state.editBarOpen = !state.editBarOpen;
      updateEditBanner();
    });

    $("gKickoffDate").addEventListener("change", (e) => {
      state.data.kickoffDate = e.target.value || "2026-12-01";
      saveDraft();
      recomputeAndRender();
    });

    $("gHoldStart").addEventListener("change", handleHoldChange);
    $("gHoldEnd").addEventListener("change", handleHoldChange);

    $("gBtnAddTask").addEventListener("click", () => openTaskDialog(null));
    $("gBtnExport").addEventListener("click", exportRoadmapJson);
    $("gBtnReset").addEventListener("click", () => {
      if (!confirm("Discard local edits and reload roadmap.json?")) return;
      localStorage.removeItem(DRAFT_KEY);
      state.hasUnsavedDraft = false;
      state.data = JSON.parse(JSON.stringify(state.baseData));
      $("gKickoffDate").value = state.data.kickoffDate || "2026-12-01";
      syncHoldInputs();
      recomputeAndRender();
      toast("Reset to live roadmap.json.");
    });

    $("gBtnPublish").addEventListener("click", () => {
      $("gPubRepo").value = localStorage.getItem(GH_REPO_KEY) || "khairycse404/software_dashboard";
      $("gPubToken").value = localStorage.getItem(GH_PAT_KEY) || "";
      $("ganttPublishDialog").showModal();
    });

    $("gDelayMinus").addEventListener("click", () => {
      const inp = $("gFieldDuration");
      inp.value = Math.max(1, (parseInt(inp.value, 10) || 1) - 1);
    });
    $("gDelayPlus").addEventListener("click", () => {
      const inp = $("gFieldDuration");
      inp.value = Math.min(120, (parseInt(inp.value, 10) || 1) + 1);
    });

    $("gFieldTeam").addEventListener("change", () => {
      if (state.editingId) return;
      const map = { Mechanical: "M", Electrical: "E", ROS: "ROS", AI: "AI", GUI: "GUI", Integration: "INT" };
      $("gFieldId").value = nextTaskId(map[$("gFieldTeam").value] || "T");
    });

    $("gTaskForm").addEventListener("submit", handleSaveTask);
    $("gBtnDelete").addEventListener("click", handleDeleteTask);
    $("gPublishForm").addEventListener("submit", handlePublishGithub);

    document.querySelectorAll("[data-gclose]").forEach((btn) => {
      btn.addEventListener("click", () => $(btn.dataset.gclose).close());
    });

    window.addEventListener("resize", () => {
      if (state.zoom === "season") renderBoard();
    });

    recomputeAndRender();
  }

  init();
})();
