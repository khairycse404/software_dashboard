/* ==========================================================
   Team Penguins · MATE ROV 2027 · Cross-Team Dependency Gantt
   - Relative-day DAG scheduler (Forward + Backward Pass)
   - Automatic Critical Path & Slack computation
   - Interactive SVG dependency arrows + hover chain highlight
   - Full Add / Edit / Delete / Delay Simulation + GitHub Publish
   ========================================================== */

(() => {
  "use strict";

  const DRAFT_KEY = "penguins_gantt_draft_v1";
  const GH_REPO_KEY = "penguins_gantt_gh_repo";
  const GH_PAT_KEY = "penguins_gantt_gh_pat";
  const DAY_W = 38;
  const ROW_H = 58;

  const TEAM_COLORS = {
    Mechanical: "#16a34a",
    Electrical: "#d97706",
    ROS: "#2563eb",
    AI: "#06b6d4",
    GUI: "#9333ea",
    Integration: "#94a3b8"
  };

  // Built-in fallback so the Gantt works even when opened locally (file:///) or before roadmap.json deploys
  const DEFAULT_ROADMAP = {
    title: "Penguins MATE ROV 2027 — Cross-Team Dependency Roadmap",
    kickoffDate: "",
    tasks: [
      { id: "M-01", name: "Seal Underwater Camera Housing", team: "Mechanical", owner: "Aya (Mech)", duration: 4, dependsOn: [], status: "In Progress", notes: "Waterproof acrylic dome + O-ring pressure test before handing camera to AI team." },
      { id: "AI-01", name: "Collect Pool Dataset (Sealed Camera)", team: "AI", owner: "Habiba Alaaeldin", duration: 5, dependsOn: ["M-01"], status: "Not Started", notes: "Capture underwater props under glare & blue tint once M-01 camera housing is sealed." },
      { id: "AI-02", name: "Train YOLO11-OBB + Color Correction", team: "AI", owner: "Mohamed NourEldeen", duration: 4, dependsOn: ["AI-01"], status: "Not Started", notes: "Gray World + CLAHE preprocessing + ByteTrack IDs exported to ONNX/TensorRT." },
      { id: "M-02", name: "ROV Frame & Thruster Mounts", team: "Mechanical", owner: "Zeyad (Mech)", duration: 7, dependsOn: [], status: "In Progress", notes: "6-thruster vector geometry frame fabrication & buoyancy foam placement." },
      { id: "M-03", name: "Main Electronics Enclosure & Sealing", team: "Mechanical", owner: "Mohamed Hisham", duration: 5, dependsOn: ["M-02"], status: "Not Started", notes: "Watertight tube + penetrators sized for RPi 4, ESP32, and ESCs." },
      { id: "E-01", name: "Power Distribution & ESC Harness", team: "Electrical", owner: "Moaz (Elec)", duration: 5, dependsOn: ["M-02"], status: "Not Started", notes: "48V/12V bus, fuses, current sensor, and 6x ESC PWM wiring." },
      { id: "E-02", name: "ESP32 + IMU & Depth Sensor Bench Setup", team: "Electrical", owner: "Elec SW", duration: 4, dependsOn: [], status: "Done", notes: "I2C depth sensor + IMU streaming cleanly over UART to RPi 4." },
      { id: "ROS-01", name: "Micro-ROS Bridge, 6-DOF Mixer & Failsafe", team: "ROS", owner: "Ahmed Haytham", duration: 5, dependsOn: ["E-02"], status: "In Progress", notes: "100 Hz ESP32 control loop + Two-Pass current mixer + tether-cut watchdog." },
      { id: "GUI-01", name: "React Pilot HUD, Foxglove Bridge & E-Stop", team: "GUI", owner: "Hager & Jana", duration: 6, dependsOn: ["ROS-01"], status: "Not Started", notes: "Low-latency camera grid, live depth/heading telemetry, and always-on E-Stop." },
      { id: "INT-01", name: "Dry Bench Full-Stack Integration", team: "Integration", owner: "All Leads", duration: 4, dependsOn: ["M-03", "E-01", "ROS-01", "GUI-01"], status: "Not Started", notes: "Mount electronics inside sealed housing, verify all 6 thrusters + GUI telemetry." },
      { id: "INT-02", name: "Live ROV Camera + AI Pipeline Integration", team: "Integration", owner: "AI + ROS", duration: 3, dependsOn: ["INT-01", "AI-02"], status: "Not Started", notes: "uStreamer multi-cam feed into topside YOLO overlay + <35ms latency verification." },
      { id: "ROS-02", name: "Pool Trials — Auto-Depth & Heading PID", team: "ROS", owner: "Wateen Walid", duration: 6, dependsOn: ["INT-02"], status: "Not Started", notes: "Real pool PID tuning, rosbag2 recording, and 15-min mission mock runs." },
      { id: "FLT-01", name: "Vertical Profile Float Body & Sealing", team: "Mechanical", owner: "Salma (Mech)", duration: 5, dependsOn: [], status: "Not Started", notes: "Independent vertical profile float piston & waterproof sealing." },
      { id: "FLT-02", name: "Float Comms & Standalone GUI Float Tab", team: "GUI", owner: "Jana & Moaz", duration: 4, dependsOn: ["FLT-01"], status: "Not Started", notes: "Standalone Float tab (outside ROS) plotting depth-vs-time profile & CSV export." }
    ]
  };

  const state = {
    baseData: null,
    data: { title: "", kickoffDate: "", tasks: [] },
    scheduled: [],       // tasks enriched with start, end, slack, isCritical, blockedBy
    totalDays: 1,
    filterTeam: "All",
    showCritical: false,
    editMode: false,
    hasUnsavedDraft: false,
    editingId: null
  };

  const $ = (id) => document.getElementById(id);

  function toast(msg, isErr = false) {
    const el = $("ganttToast");
    if (!el) return;
    el.textContent = msg;
    el.className = "gantt-toast" + (isErr ? " is-err" : "");
    el.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(() => { el.hidden = true; }, 4200);
  }

  // ---------- DAG Topological Scheduler + Critical Path ----------
  function scheduleTasks(tasks) {
    const byId = new Map();
    tasks.forEach((t) => byId.set(t.id, t));

    // Filter out dangling dependency IDs
    const depsMap = new Map();
    const childrenMap = new Map();
    const inDeg = new Map();

    tasks.forEach((t) => {
      const validDeps = (t.dependsOn || []).filter((d) => d !== t.id && byId.has(d));
      depsMap.set(t.id, validDeps);
      childrenMap.set(t.id, []);
      inDeg.set(t.id, validDeps.length);
    });

    tasks.forEach((t) => {
      depsMap.get(t.id).forEach((d) => childrenMap.get(d).push(t.id));
    });

    // Kahn's algorithm for topological order + cycle detection
    const queue = [];
    inDeg.forEach((deg, id) => { if (deg === 0) queue.push(id); });
    const topo = [];
    while (queue.length > 0) {
      const u = queue.shift();
      topo.push(u);
      for (const v of childrenMap.get(u)) {
        inDeg.set(v, inDeg.get(v) - 1);
        if (inDeg.get(v) === 0) queue.push(v);
      }
    }

    if (topo.length !== tasks.length) {
      return { error: "Circular dependency detected! Please check prerequisite links." };
    }

    // Forward pass (1-based days: start = 1, end = start + duration - 1)
    const es = new Map();
    const ef = new Map();
    let projectEnd = 1;

    for (const id of topo) {
      const t = byId.get(id);
      const dur = Math.max(1, Number(t.duration) || 1);
      const preds = depsMap.get(id);
      const start = preds.length === 0 ? 1 : Math.max(...preds.map((p) => ef.get(p) + 1));
      const end = start + dur - 1;
      es.set(id, start);
      ef.set(id, end);
      if (end > projectEnd) projectEnd = end;
    }

    // Backward pass for Latest Start / Latest Finish & Slack
    const ls = new Map();
    const lf = new Map();
    for (let i = topo.length - 1; i >= 0; i--) {
      const id = topo[i];
      const t = byId.get(id);
      const dur = Math.max(1, Number(t.duration) || 1);
      const kids = childrenMap.get(id);
      const latestFinish = kids.length === 0 ? projectEnd : Math.min(...kids.map((k) => ls.get(k) - 1));
      const latestStart = latestFinish - dur + 1;
      lf.set(id, latestFinish);
      ls.set(id, latestStart);
    }

    // Build enriched list preserving user order (cleanly readable)
    const scheduled = tasks.map((t) => {
      const preds = depsMap.get(t.id);
      const blockedBy = preds
        .map((pid) => byId.get(pid))
        .filter((p) => p && p.status !== "Done")
        .map((p) => p.id);
      const slack = ls.get(t.id) - es.get(t.id);
      return {
        ...t,
        duration: Math.max(1, Number(t.duration) || 1),
        dependsOn: preds,
        start: es.get(t.id),
        end: ef.get(t.id),
        slack,
        isCritical: slack === 0,
        blockedBy
      };
    });

    return { scheduled, totalDays: Math.max(projectEnd + 2, 20), childrenMap, depsMap };
  }

  function wouldCreateCycle(tasks, candidateId, newDeps) {
    const testTasks = tasks.map((t) =>
      t.id === candidateId ? { ...t, dependsOn: newDeps } : t
    );
    if (!testTasks.some((t) => t.id === candidateId)) {
      testTasks.push({ id: candidateId, duration: 1, dependsOn: newDeps });
    }
    return Boolean(scheduleTasks(testTasks).error);
  }

  // ---------- Date Formatting ----------
  function formatDayLabel(dayNum) {
    if (!state.data.kickoffDate) return { top: `D${dayNum}`, sub: "" };
    const base = new Date(`${state.data.kickoffDate}T00:00:00`);
    if (Number.isNaN(base.getTime())) return { top: `D${dayNum}`, sub: "" };
    const dt = new Date(base.getTime() + (dayNum - 1) * 86400000);
    const mon = new Intl.DateTimeFormat(undefined, { month: "short" }).format(dt);
    return { top: `${dt.getDate()}`, sub: mon };
  }

  function formatRangeText(start, end) {
    if (!state.data.kickoffDate) return `Day ${start} → Day ${end}`;
    const s = formatDayLabel(start);
    const e = formatDayLabel(end);
    return `${s.sub} ${s.top} → ${e.sub} ${e.top}`;
  }

  // ---------- Render ----------
  function recomputeAndRender() {
    const res = scheduleTasks(state.data.tasks);
    if (res.error) {
      toast(res.error, true);
      return;
    }
    state.scheduled = res.scheduled;
    state.totalDays = res.totalDays;
    state.childrenMap = res.childrenMap;
    state.depsMap = res.depsMap;

    renderSummary();
    renderBoard();
    updateEditBanner();
  }

  function renderSummary() {
    const all = state.scheduled;
    const done = all.filter((t) => t.status === "Done").length;
    const blocked = all.filter((t) => t.status !== "Done" && t.blockedBy.length > 0).length;
    const critTasks = all.filter((t) => t.isCritical);
    const maxEnd = all.reduce((acc, t) => Math.max(acc, t.end), 0);

    $("gKpiDays").textContent = `${maxEnd} Days`;
    $("gKpiDaysSub").textContent = state.data.kickoffDate
      ? `Projected finish: ${formatRangeText(1, maxEnd)}`
      : "Relative timeline (no fixed dates)";

    $("gKpiTasks").textContent = `${done} / ${all.length}`;
    $("gKpiTasksSub").textContent = `${all.length - done} remaining`;

    $("gKpiBlocked").textContent = String(blocked);
    $("gKpiBlockedSub").textContent = blocked === 0 ? "No active blockers" : "Waiting on prerequisite";

    $("gKpiCrit").textContent = `${critTasks.length} Tasks`;
    $("gKpiCritSub").textContent = critTasks.map((t) => t.id).slice(0, 5).join(" → ") + (critTasks.length > 5 ? " → …" : "");
  }

  function renderBoard() {
    const visible = state.scheduled.filter(
      (t) => state.filterTeam === "All" || t.team === state.filterTeam
    );

    const days = state.totalDays;
    const timelineWidth = days * DAY_W;

    // Header
    const head = $("ganttDaysHead");
    head.innerHTML = "";
    head.style.width = `${timelineWidth}px`;
    for (let d = 1; d <= days; d++) {
      const cell = document.createElement("div");
      cell.className = "gantt-day-cell" + ((d - 1) % 7 === 0 ? " is-week" : "");
      const lbl = formatDayLabel(d);
      cell.textContent = lbl.top;
      if (lbl.sub) {
        const sm = document.createElement("small");
        sm.textContent = lbl.sub;
        cell.append(sm);
      }
      head.append(cell);
    }

    // Body rows
    const body = $("ganttBody");
    body.innerHTML = "";

    const rowIdxById = new Map();
    visible.forEach((t, i) => rowIdxById.set(t.id, i));

    // SVG Overlay for dependency arrows
    const svgNS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(svgNS, "svg");
    svg.setAttribute("class", "gantt-svg");
    svg.setAttribute("width", String(timelineWidth));
    svg.setAttribute("height", String(Math.max(visible.length * ROW_H, ROW_H)));

    const defs = document.createElementNS(svgNS, "defs");
    [
      ["arrow-norm", "rgba(213, 219, 253, 0.55)"],
      ["arrow-hi", "#38bdf8"],
      ["arrow-crit", "#fb923c"]
    ].forEach(([id, color]) => {
      const m = document.createElementNS(svgNS, "marker");
      m.setAttribute("id", id);
      m.setAttribute("viewBox", "0 0 10 10");
      m.setAttribute("refX", "8");
      m.setAttribute("refY", "5");
      m.setAttribute("markerWidth", "6");
      m.setAttribute("markerHeight", "6");
      m.setAttribute("orient", "auto-start-reverse");
      const p = document.createElementNS(svgNS, "path");
      p.setAttribute("d", "M 0 1 L 10 5 L 0 9 z");
      p.setAttribute("fill", color);
      m.append(p);
      defs.append(m);
    });
    svg.append(defs);

    const arrowEls = [];
    const rowEls = new Map();

    // Draw rows
    visible.forEach((t) => {
      const row = document.createElement("div");
      row.className = "gantt-row";
      row.dataset.id = t.id;

      // Sticky left info
      const info = document.createElement("div");
      info.className = "gantt-row-info";
      info.title = `${t.name} — Click to inspect or edit`;
      info.addEventListener("click", () => openTaskDialog(t.id));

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
      owner.textContent = `${t.owner || t.team} · ${t.duration}d`;
      sub.append(dot, owner);

      if (t.status === "Done") {
        const doneTag = document.createElement("span");
        doneTag.className = "g-done-tag";
        doneTag.textContent = "✓ Done";
        sub.append(doneTag);
      } else if (t.blockedBy.length > 0) {
        const lock = document.createElement("span");
        lock.className = "g-lock-tag";
        lock.textContent = `🔒 ${t.blockedBy.join(", ")}`;
        sub.append(lock);
      }

      info.append(top, sub);

      // Timeline track
      const track = document.createElement("div");
      track.className = "gantt-track";
      track.style.width = `${timelineWidth}px`;
      track.style.minWidth = `${timelineWidth}px`;

      const bar = document.createElement("div");
      bar.className = `g-bar team-${t.team}` +
        (t.status === "Done" ? " is-done" : "") +
        (state.showCritical && t.isCritical ? " is-critical" : "");
      bar.style.left = `${(t.start - 1) * DAY_W + 2}px`;
      bar.style.width = `${Math.max(t.duration * DAY_W - 4, 28)}px`;
      bar.title = `${t.id}: ${t.name}\n${formatRangeText(t.start, t.end)} (${t.duration}d)\nOwner: ${t.owner || t.team}\nDepends on: ${t.dependsOn.join(", ") || "None"}\nSlack: ${t.slack}d${t.isCritical ? " (Critical Path)" : ""}\nClick to inspect or edit`;

      const bTxt = document.createElement("span");
      bTxt.className = "g-bar__txt";
      bTxt.textContent = t.duration >= 4 ? t.name : t.id;
      const bDur = document.createElement("span");
      bDur.className = "g-bar__dur";
      bDur.textContent = `${t.duration}d`;
      bar.append(bTxt, bDur);

      bar.addEventListener("click", () => openTaskDialog(t.id));

      row.addEventListener("mouseenter", () => highlightChain(t.id, rowEls, arrowEls));
      row.addEventListener("mouseleave", () => clearHighlight(rowEls, arrowEls));

      track.append(bar);
      row.append(info, track);
      body.append(row);
      rowEls.set(t.id, row);
    });

    // Draw SVG elbow arrows between visible tasks
    visible.forEach((t) => {
      const toIdx = rowIdxById.get(t.id);
      const toX = (t.start - 1) * DAY_W + 2;
      const toY = toIdx * ROW_H + ROW_H / 2;

      t.dependsOn.forEach((predId) => {
        if (!rowIdxById.has(predId)) return;
        const pred = visible[rowIdxById.get(predId)];
        const fromIdx = rowIdxById.get(predId);
        const fromX = pred.end * DAY_W - 2;
        const fromY = fromIdx * ROW_H + ROW_H / 2;

        const elbowX = fromX + 12;
        const dropY = toIdx > fromIdx ? toY - 12 : toY + 12;
        let d;
        if (toX >= elbowX + 6) {
          d = `M ${fromX} ${fromY} H ${elbowX} V ${toY} H ${toX - 2}`;
        } else {
          // Clean route around when bars are tight
          const midY = fromIdx < toIdx ? fromY + ROW_H / 2 : fromY - ROW_H / 2;
          d = `M ${fromX} ${fromY} H ${elbowX} V ${midY} H ${toX - 12} V ${toY} H ${toX - 2}`;
        }

        const isCritEdge = state.showCritical && pred.isCritical && t.isCritical && pred.end + 1 === t.start;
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

  function getChainIds(rootId) {
    const connected = new Set([rootId]);
    // Upstream prerequisites
    const up = [rootId];
    while (up.length) {
      const cur = up.pop();
      for (const p of (state.depsMap.get(cur) || [])) {
        if (!connected.has(p)) { connected.add(p); up.push(p); }
      }
    }
    // Downstream dependents
    const down = [rootId];
    while (down.length) {
      const cur = down.pop();
      for (const c of (state.childrenMap.get(cur) || [])) {
        if (!connected.has(c)) { connected.add(c); down.push(c); }
      }
    }
    return connected;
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
    rowEls.forEach((el) => { el.classList.remove("is-hi", "is-dim"); });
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
    const bar = $("ganttEditBar");
    bar.hidden = !(state.editMode || state.hasUnsavedDraft);
    const txt = $("ganttEditMsg");
    if (state.hasUnsavedDraft) {
      txt.textContent = "Unsaved local edits active — test delays/tasks freely, then Export JSON or Publish Live to GitHub.";
    } else {
      txt.textContent = "Edit Mode active — click any task bar to change duration, dependencies, or status, or click + Add Task.";
    }
  }

  // ---------- Add / Edit Task Modal ----------
  function openTaskDialog(taskId = null) {
    state.editingId = taskId;
    const task = taskId ? state.data.tasks.find((t) => t.id === taskId) : null;

    $("gDlgTitle").textContent = task ? `Edit Task · ${task.id}` : "Add New Roadmap Task";
    $("gFieldId").value = task ? task.id : nextTaskId("M");
    $("gFieldId").readOnly = Boolean(task);
    $("gFieldName").value = task ? task.name : "";
    $("gFieldTeam").value = task ? task.team : "Mechanical";
    $("gFieldOwner").value = task ? (task.owner || "") : "";
    $("gFieldDuration").value = task ? task.duration : 4;
    $("gFieldStatus").value = task ? (task.status || "Not Started") : "Not Started";
    $("gFieldNotes").value = task ? (task.notes || "") : "";
    $("gBtnDelete").hidden = !task;

    // Populate "Depends On" checkboxes
    const box = $("gDepsBox");
    box.innerHTML = "";
    const selectedDeps = new Set(task ? (task.dependsOn || []) : []);
    state.data.tasks
      .filter((other) => !task || other.id !== task.id)
      .forEach((other) => {
        const lbl = document.createElement("label");
        lbl.className = "g-dep-opt";
        const cb = document.createElement("input");
        cb.type = "checkbox";
        cb.value = other.id;
        cb.checked = selectedDeps.has(other.id);
        const span = document.createElement("span");
        span.textContent = `[${other.id}] ${other.name} (${other.team} · ${other.duration}d)`;
        lbl.append(cb, span);
        box.append(lbl);
      });

    $("ganttTaskDialog").showModal();
  }

  function nextTaskId(prefix) {
    let n = 1;
    const ids = new Set(state.data.tasks.map((t) => t.id));
    while (ids.has(`${prefix}-${String(n).padStart(2, "0")}`)) n++;
    return `${prefix}-${String(n).padStart(2, "0")}`;
  }

  function handleSaveTask(ev) {
    ev.preventDefault();
    const id = $("gFieldId").value.trim().toUpperCase();
    const name = $("gFieldName").value.trim();
    const team = $("gFieldTeam").value;
    const owner = $("gFieldOwner").value.trim();
    const duration = Math.max(1, parseInt($("gFieldDuration").value, 10) || 1);
    const status = $("gFieldStatus").value;
    const notes = $("gFieldNotes").value.trim();
    const dependsOn = Array.from($("gDepsBox").querySelectorAll("input:checked")).map((c) => c.value);

    if (!id || !name) return;

    if (!state.editingId && state.data.tasks.some((t) => t.id === id)) {
      toast(`Task ID "${id}" already exists — pick a unique ID.`, true);
      return;
    }

    if (wouldCreateCycle(state.data.tasks, id, dependsOn)) {
      toast("Cannot save: that dependency creates a circular loop!", true);
      return;
    }

    const obj = { id, name, team, owner, duration, dependsOn, status, notes };
    if (state.editingId) {
      const idx = state.data.tasks.findIndex((t) => t.id === state.editingId);
      if (idx >= 0) state.data.tasks[idx] = obj;
    } else {
      state.data.tasks.push(obj);
    }

    state.editMode = true;
    saveDraft();
    $("ganttTaskDialog").close();
    recomputeAndRender();
    toast(`Updated ${id} — dependent tasks shifted automatically!`);
  }

  function handleDeleteTask() {
    if (!state.editingId) return;
    if (!confirm(`Delete task "${state.editingId}"? Any tasks depending on it will have that link removed.`)) return;
    const delId = state.editingId;
    state.data.tasks = state.data.tasks
      .filter((t) => t.id !== delId)
      .map((t) => ({ ...t, dependsOn: (t.dependsOn || []).filter((d) => d !== delId) }));
    state.editMode = true;
    saveDraft();
    $("ganttTaskDialog").close();
    recomputeAndRender();
    toast(`Removed ${delId}.`);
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
    toast("Downloaded roadmap.json — drop it in your dashboard folder & git push to publish!");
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

      // Fetch current SHA of roadmap.json (if exists)
      let sha;
      const getRes = await fetch(`https://api.github.com/repos/${repo}/contents/roadmap.json?ref=main`, { headers });
      if (getRes.ok) {
        const cur = await getRes.json();
        sha = cur.sha;
      }

      const putRes = await fetch(`https://api.github.com/repos/${repo}/contents/roadmap.json`, {
        method: "PUT",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({
          message: "Update cross-team dependency roadmap.json via Dashboard",
          content: toBase64Utf8(JSON.stringify(state.data, null, 2) + "\n"),
          branch: "main",
          ...(sha ? { sha } : {})
        })
      });

      if (!putRes.ok) {
        const errBody = await putRes.json().catch(() => ({}));
        throw new Error(errBody.message || `GitHub HTTP ${putRes.status}`);
      }

      localStorage.setItem(GH_REPO_KEY, repo);
      localStorage.setItem(GH_PAT_KEY, token);
      localStorage.removeItem(DRAFT_KEY);
      state.hasUnsavedDraft = false;
      state.baseData = JSON.parse(JSON.stringify(state.data));
      $("ganttPublishDialog").close();
      updateEditBanner();
      toast("Published roadmap.json live to GitHub! Everyone will see updates in ~30s.");
    } catch (err) {
      toast(`Publish failed: ${err.message}`, true);
    } finally {
      $("gBtnConfirmPublish").disabled = false;
    }
  }

  // ---------- Init ----------
  async function init() {
    if (!$("ganttBody")) return;

    try {
      const res = await fetch("./roadmap.json?v=" + Date.now());
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      state.baseData = await res.json();
    } catch {
      // Smoothly fall back to built-in sample data (e.g. when opened locally via file:///)
      state.baseData = JSON.parse(JSON.stringify(DEFAULT_ROADMAP));
    }

    // Load local unsaved draft if present
    const draftRaw = localStorage.getItem(DRAFT_KEY);
    if (draftRaw) {
      try {
        state.data = JSON.parse(draftRaw);
        state.hasUnsavedDraft = true;
      } catch {
        state.data = JSON.parse(JSON.stringify(state.baseData));
      }
    } else {
      state.data = JSON.parse(JSON.stringify(state.baseData));
    }

    if (state.data.kickoffDate) $("gKickoffDate").value = state.data.kickoffDate;

    // Team filter pills
    document.querySelectorAll(".g-pill[data-gteam]").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".g-pill[data-gteam]").forEach((b) => b.classList.remove("is-active"));
        btn.classList.add("is-active");
        state.filterTeam = btn.dataset.gteam;
        renderBoard();
      });
    });

    // Critical path toggle
    $("gBtnCritical").addEventListener("click", () => {
      state.showCritical = !state.showCritical;
      $("gBtnCritical").classList.toggle("is-on", state.showCritical);
      renderBoard();
    });

    // Optional kickoff date projection
    $("gKickoffDate").addEventListener("change", (e) => {
      state.data.kickoffDate = e.target.value;
      saveDraft();
      recomputeAndRender();
    });

    // Edit Mode toggle & actions
    $("gBtnEditMode").addEventListener("click", () => {
      state.editMode = !state.editMode;
      $("gBtnEditMode").textContent = state.editMode ? "Done Editing" : "✏️ Edit Roadmap";
      updateEditBanner();
    });

    $("gBtnAddTask").addEventListener("click", () => openTaskDialog(null));
    $("gBtnExport").addEventListener("click", exportRoadmapJson);

    $("gBtnReset").addEventListener("click", () => {
      if (!confirm("Discard local draft edits and reload the live roadmap.json?")) return;
      localStorage.removeItem(DRAFT_KEY);
      state.hasUnsavedDraft = false;
      state.data = JSON.parse(JSON.stringify(state.baseData));
      $("gKickoffDate").value = state.data.kickoffDate || "";
      recomputeAndRender();
      toast("Reset to live roadmap.json.");
    });

    $("gBtnPublish").addEventListener("click", () => {
      $("gPubRepo").value = localStorage.getItem(GH_REPO_KEY) || "khairycse404/software_dashboard";
      $("gPubToken").value = localStorage.getItem(GH_PAT_KEY) || "";
      $("ganttPublishDialog").showModal();
    });

    // Quick +/-1 day duration buttons inside edit modal
    $("gDelayMinus").addEventListener("click", () => {
      const inp = $("gFieldDuration");
      inp.value = Math.max(1, (parseInt(inp.value, 10) || 1) - 1);
    });
    $("gDelayPlus").addEventListener("click", () => {
      const inp = $("gFieldDuration");
      inp.value = (parseInt(inp.value, 10) || 1) + 1;
    });

    // Team selector auto-suggests prefix for new tasks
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

    recomputeAndRender();
  }

  init();
})();
