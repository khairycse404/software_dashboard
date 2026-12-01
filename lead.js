/* ==========================================================
   Team Penguins · MATE ROV 2027 · Lead Workshop Monitor
   Connects directly to your private workshops repo via GitHub API.
   Token is stored ONLY in browser localStorage — never in code.
   ========================================================== */

(() => {
  "use strict";

  const STORAGE_REPO = "penguins_lead_repo";
  const STORAGE_TOKEN = "penguins_lead_pat";
  const STORAGE_SEEN = "penguins_lead_seen_shas";

  const state = {
    repo: "",
    token: "",
    tasksSha: null,
    config: { members: [], tasks: [], grades: {} },
    submissions: {}, // key: `${branch}::${folder}` -> { status, commit, lateHours }
    branchLatest: {}, // key: branch -> commit | null
    filterTrack: "All",
    autoTimer: null,
    activeGradeKey: null
  };

  // ---------- DOM Helpers ----------
  const $ = (id) => document.getElementById(id);

  function showStatus(text, type = "info") {
    const bar = $("statusBar");
    bar.textContent = text;
    bar.className = "status-bar" + (type === "error" ? " is-error" : type === "ok" ? " is-ok" : "");
    bar.hidden = false;
  }

  function hideStatus() {
    $("statusBar").hidden = true;
  }

  function formatDate(iso) {
    if (!iso) return "—";
    try {
      return new Intl.DateTimeFormat(undefined, {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit"
      }).format(new Date(iso));
    } catch {
      return iso;
    }
  }

  function toBase64Utf8(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = "";
    for (const b of bytes) bin += String.fromCharCode(b);
    return btoa(bin);
  }

  function fromBase64Utf8(b64) {
    const bin = atob(b64.replace(/\s/g, ""));
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    return new TextDecoder().decode(bytes);
  }

  // ---------- GitHub REST API ----------
  async function ghFetch(path, options = {}) {
    const res = await fetch(`https://api.github.com${path}`, {
      ...options,
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${state.token}`,
        "X-GitHub-Api-Version": "2022-11-28",
        ...(options.headers || {})
      }
    });

    const rem = res.headers.get("x-ratelimit-remaining");
    const lim = res.headers.get("x-ratelimit-limit");
    if (rem && lim) {
      $("quotaPill").textContent = `API: ${rem}/${lim}`;
    }

    if (!res.ok) {
      let msg = `GitHub API ${res.status}`;
      try {
        const body = await res.json();
        if (body && body.message) msg += ` — ${body.message}`;
      } catch {}
      throw new Error(msg);
    }
    return res.json();
  }

  async function loadTasksJson() {
    const data = await ghFetch(`/repos/${state.repo}/contents/tasks.json?ref=main`);
    state.tasksSha = data.sha;
    const parsed = JSON.parse(fromBase64Utf8(data.content));
    state.config = {
      repo: parsed.repo || state.repo,
      defaultBranch: parsed.defaultBranch || "main",
      members: Array.isArray(parsed.members) ? parsed.members : [],
      tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
      grades: parsed.grades && typeof parsed.grades === "object" ? parsed.grades : {}
    };
  }

  async function saveTasksJson(commitMessage) {
    const body = {
      message: commitMessage,
      content: toBase64Utf8(JSON.stringify(state.config, null, 2) + "\n"),
      sha: state.tasksSha,
      branch: "main"
    };
    const res = await ghFetch(`/repos/${state.repo}/contents/tasks.json`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
    state.tasksSha = res.content.sha;
  }

  // ---------- Sync All Member Branches & Tasks ----------
  async function syncAll(isAuto = false) {
    if (!isAuto) showStatus("Syncing tasks.json and member branches from GitHub...");
    $("btnRefresh").disabled = true;

    try {
      await loadTasksJson();

      const members = state.config.members;
      const tasks = state.config.tasks;

      const jobs = [];
      const newSubs = {};
      const newLatest = {};

      for (const m of members) {
        // Latest commit on member's branch
        jobs.push(
          ghFetch(`/repos/${state.repo}/commits?sha=${encodeURIComponent(m.branch)}&per_page=1`)
            .then((arr) => {
              newLatest[m.branch] = Array.isArray(arr) && arr.length > 0 ? arr[0] : null;
            })
            .catch(() => {
              newLatest[m.branch] = null;
            })
        );

        // Per-task folder check
        for (const t of tasks) {
          const applicable = t.track === "All" || t.track === m.track;
          const key = `${m.branch}::${t.folder}`;
          if (!applicable) {
            newSubs[key] = { status: "na", commit: null };
            continue;
          }

          jobs.push(
            ghFetch(
              `/repos/${state.repo}/commits?sha=${encodeURIComponent(m.branch)}&path=${encodeURIComponent(t.folder)}&per_page=1`
            )
              .then((arr) => {
                if (!Array.isArray(arr) || arr.length === 0) {
                  newSubs[key] = { status: "missing", commit: null };
                  return;
                }
                const c = arr[0];
                const commitTime = new Date(c.commit.committer.date).getTime();
                const deadlineTime = t.deadline ? new Date(t.deadline).getTime() : Infinity;
                if (commitTime <= deadlineTime) {
                  newSubs[key] = { status: "ok", commit: c, lateHours: 0 };
                } else {
                  const hrs = Math.max(1, Math.round((commitTime - deadlineTime) / 3600000));
                  newSubs[key] = { status: "late", commit: c, lateHours: hrs };
                }
              })
              .catch(() => {
                newSubs[key] = { status: "missing", commit: null };
              })
          );
        }
      }

      await Promise.all(jobs);

      checkNewCommitAlerts(newSubs);
      state.submissions = newSubs;
      state.branchLatest = newLatest;

      renderAll();
      $("kpiLastSync").textContent = `Synced ${formatDate(new Date().toISOString())}`;
      if (!isAuto) showStatus("Synced live from GitHub.", "ok");
      setTimeout(() => {
        if ($("statusBar").classList.contains("is-ok")) hideStatus();
      }, 2800);
    } catch (err) {
      showStatus(`Sync failed: ${err.message}`, "error");
    } finally {
      $("btnRefresh").disabled = false;
    }
  }

  function checkNewCommitAlerts(newSubs) {
    let seen = {};
    try {
      seen = JSON.parse(localStorage.getItem(STORAGE_SEEN) || "{}");
    } catch {}
    const hadBaseline = Object.keys(seen).length > 0;
    const alerts = [];

    for (const [key, info] of Object.entries(newSubs)) {
      if (info.commit && info.commit.sha) {
        if (hadBaseline && seen[key] !== info.commit.sha) {
          const [branch, folder] = key.split("::");
          const m = state.config.members.find((x) => x.branch === branch);
          alerts.push(`${m ? m.name : branch} pushed ${folder}`);
        }
        seen[key] = info.commit.sha;
      }
    }

    localStorage.setItem(STORAGE_SEEN, JSON.stringify(seen));

    if (alerts.length > 0) {
      const msg = `New submission: ${alerts.join(" · ")}`;
      showStatus(msg, "ok");
      if ("Notification" in window && Notification.permission === "granted") {
        new Notification("Penguins Workshop Submission", { body: msg });
      }
    }
  }

  // ---------- Rendering ----------
  function renderAll() {
    renderKpis();
    renderTasksStrip();
    renderMatrix();
  }

  function renderKpis() {
    const members = state.config.members;
    const tasks = state.config.tasks;

    $("kpiMembers").textContent = String(members.length);
    const byTrack = { ROS: 0, AI: 0, GUI: 0 };
    members.forEach((m) => {
      if (byTrack[m.track] !== undefined) byTrack[m.track]++;
    });
    $("kpiTracks").textContent = `ROS: ${byTrack.ROS} · AI: ${byTrack.AI} · GUI: ${byTrack.GUI}`;

    $("kpiTasks").textContent = String(tasks.length);
    $("kpiRepoLabel").textContent = state.repo;

    let totalApplicable = 0;
    let onTime = 0;
    let late = 0;
    let missing = 0;

    for (const info of Object.values(state.submissions)) {
      if (info.status === "na") continue;
      totalApplicable++;
      if (info.status === "ok") onTime++;
      else if (info.status === "late") late++;
      else missing++;
    }

    const submitted = onTime + late;
    const pct = totalApplicable > 0 ? Math.round((submitted / totalApplicable) * 100) : 0;
    $("kpiSubmitted").textContent = `${pct}%`;
    $("kpiSubmittedDetail").textContent = `${onTime} on time · ${late} late`;
    $("kpiMissing").textContent = String(missing);
  }

  function renderTasksStrip() {
    const strip = $("tasksStrip");
    strip.innerHTML = "";
    state.config.tasks.forEach((t) => {
      const chip = document.createElement("div");
      chip.className = "task-chip";

      const info = document.createElement("div");
      const title = document.createElement("strong");
      title.textContent = `${t.folder}: ${t.title}`;
      const meta = document.createElement("span");
      meta.textContent = ` · ${t.track} · Due ${formatDate(t.deadline)}`;
      info.append(title, meta);

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "task-del";
      delBtn.title = "Remove task from tasks.json";
      delBtn.textContent = "✕";
      delBtn.addEventListener("click", () => deleteTask(t.id));

      chip.append(info, delBtn);
      strip.append(chip);
    });
  }

  function renderMatrix() {
    const head = $("matrixHead");
    const body = $("matrixBody");
    head.innerHTML = "";
    body.innerHTML = "";

    const tasks = state.config.tasks;
    const members = state.config.members.filter(
      (m) => state.filterTrack === "All" || m.track === state.filterTrack
    );

    // Header Row
    const trHead = document.createElement("tr");
    const thMember = document.createElement("th");
    thMember.textContent = "Member & Branch";
    trHead.append(thMember);

    tasks.forEach((t) => {
      const th = document.createElement("th");
      th.textContent = t.folder;
      const sm = document.createElement("small");
      sm.textContent = `${t.title} · Due ${formatDate(t.deadline)}`;
      th.append(sm);
      trHead.append(th);
    });

    const thLatest = document.createElement("th");
    thLatest.textContent = "Last Branch Push";
    trHead.append(thLatest);
    head.append(trHead);

    // Member Rows
    members.forEach((m) => {
      const tr = document.createElement("tr");

      // Member Info Cell
      const tdMem = document.createElement("td");
      tdMem.className = "member-cell";
      const nm = document.createElement("strong");
      nm.textContent = m.name;

      const meta = document.createElement("div");
      meta.className = "member-meta";
      const badge = document.createElement("span");
      badge.className = `track-badge track-badge--${m.track}`;
      badge.textContent = m.track;

      const brLink = document.createElement("a");
      brLink.href = `https://github.com/${state.repo}/tree/${encodeURIComponent(m.branch)}`;
      brLink.target = "_blank";
      brLink.rel = "noopener";
      brLink.className = "sub-link";
      brLink.textContent = m.branch;

      meta.append(badge, brLink);
      if (m.github) {
        const ghSpan = document.createElement("span");
        ghSpan.textContent = `@${m.github}`;
        meta.append(ghSpan);
      }
      tdMem.append(nm, meta);
      tr.append(tdMem);

      // Task Cells
      tasks.forEach((t) => {
        const td = document.createElement("td");
        const key = `${m.branch}::${t.folder}`;
        const info = state.submissions[key] || { status: "missing", commit: null };
        const grade = state.config.grades[key];

        const wrap = document.createElement("div");
        wrap.className = "sub-cell";

        const pill = document.createElement("span");
        if (info.status === "ok") {
          pill.className = "status-badge status-badge--ok";
          pill.textContent = "✓ On Time";
        } else if (info.status === "late") {
          pill.className = "status-badge status-badge--late";
          pill.textContent = `⚠ Late (+${info.lateHours}h)`;
        } else if (info.status === "na") {
          pill.className = "status-badge status-badge--na";
          pill.textContent = "N/A";
        } else {
          pill.className = "status-badge status-badge--missing";
          pill.textContent = "— Missing";
        }
        wrap.append(pill);

        if (info.commit) {
          const msg = document.createElement("div");
          msg.className = "sub-detail";
          const firstLine = (info.commit.commit.message || "").split("\n")[0];
          msg.textContent = `${formatDate(info.commit.commit.committer.date)} · ${firstLine}`;
          msg.title = firstLine;
          wrap.append(msg);

          const acts = document.createElement("div");
          acts.className = "sub-actions";

          const folderLink = document.createElement("a");
          folderLink.href = `https://github.com/${state.repo}/tree/${encodeURIComponent(m.branch)}/${encodeURIComponent(t.folder)}`;
          folderLink.target = "_blank";
          folderLink.rel = "noopener";
          folderLink.className = "sub-link";
          folderLink.textContent = "Files ↗";

          const diffLink = document.createElement("a");
          diffLink.href = info.commit.html_url;
          diffLink.target = "_blank";
          diffLink.rel = "noopener";
          diffLink.className = "sub-link";
          diffLink.textContent = "Commit ↗";

          const revBtn = document.createElement("button");
          revBtn.type = "button";
          revBtn.className = "sub-link";
          revBtn.textContent = grade && grade.score ? `Grade: ${grade.score}` : "Review";
          revBtn.addEventListener("click", () => openGradeDialog(m, t, info));

          acts.append(folderLink, diffLink, revBtn);
          if (grade && grade.status) {
            const gTag = document.createElement("span");
            gTag.className = "grade-tag";
            gTag.textContent = grade.status;
            acts.append(gTag);
          }
          wrap.append(acts);
        }

        td.append(wrap);
        tr.append(td);
      });

      // Last Branch Push Cell
      const tdLast = document.createElement("td");
      const lastC = state.branchLatest[m.branch];
      if (lastC) {
        const dt = document.createElement("div");
        dt.style.fontSize = "0.82rem";
        dt.style.fontWeight = "700";
        dt.textContent = formatDate(lastC.commit.committer.date);
        const cm = document.createElement("div");
        cm.className = "sub-detail";
        cm.textContent = (lastC.commit.message || "").split("\n")[0];
        tdLast.append(dt, cm);
      } else {
        tdLast.textContent = "No branch / commits";
        tdLast.style.color = "var(--text-faint)";
        tdLast.style.fontSize = "0.8rem";
      }
      tr.append(tdLast);

      body.append(tr);
    });
  }

  // ---------- Add / Delete Task ----------
  async function handleAddTask(ev) {
    ev.preventDefault();
    const folder = $("taskFolder").value.trim().replace(/^\/+|\/+$/g, "");
    const title = $("taskTitle").value.trim();
    const track = $("taskTrack").value;
    const dlRaw = $("taskDeadline").value;
    const description = $("taskDesc").value.trim();

    if (!folder || !title || !dlRaw) return;

    const deadlineIso = new Date(dlRaw).toISOString();
    const existingIdx = state.config.tasks.findIndex((t) => t.folder === folder);
    const taskObj = { id: folder, folder, title, track, deadline: deadlineIso, description };

    if (existingIdx >= 0) state.config.tasks[existingIdx] = taskObj;
    else state.config.tasks.push(taskObj);

    $("btnSaveTask").disabled = true;
    try {
      await saveTasksJson(`Add/update workshop task: ${folder}`);
      $("taskDialog").close();
      $("taskForm").reset();
      await syncAll();
    } catch (err) {
      showStatus(`Could not save task: ${err.message}`, "error");
    } finally {
      $("btnSaveTask").disabled = false;
    }
  }

  async function deleteTask(taskId) {
    if (!confirm(`Remove "${taskId}" from tasks.json? (Member files on GitHub are not deleted.)`)) return;
    state.config.tasks = state.config.tasks.filter((t) => t.id !== taskId);
    try {
      await saveTasksJson(`Remove task from tracker: ${taskId}`);
      await syncAll();
    } catch (err) {
      showStatus(`Could not remove task: ${err.message}`, "error");
    }
  }

  // ---------- Add / Update Member ----------
  async function handleAddMember(ev) {
    ev.preventDefault();
    const name = $("memberName").value.trim();
    const track = $("memberTrack").value;
    const branch = $("memberBranch").value.trim();
    const github = $("memberGithub").value.trim().replace(/^@/, "");
    if (!name || !branch) return;

    const idx = state.config.members.findIndex((m) => m.branch === branch);
    const obj = { name, track, branch, github };
    if (idx >= 0) state.config.members[idx] = obj;
    else state.config.members.push(obj);

    $("btnSaveMember").disabled = true;
    try {
      await saveTasksJson(`Add/update member: ${name} (${branch})`);
      $("memberDialog").close();
      $("memberForm").reset();
      await syncAll();
    } catch (err) {
      showStatus(`Could not save member: ${err.message}`, "error");
    } finally {
      $("btnSaveMember").disabled = false;
    }
  }

  // ---------- Review / Grade ----------
  function openGradeDialog(member, task, info) {
    const key = `${member.branch}::${task.folder}`;
    state.activeGradeKey = key;
    const existing = state.config.grades[key] || {};

    $("gradeDialogTitle").textContent = `${member.name} · ${task.folder}`;
    $("gradeMeta").textContent = `${task.title} — Pushed ${formatDate(info.commit.commit.committer.date)}`;
    $("gradeScore").value = existing.score || "";
    $("gradeStatus").value = existing.status || "";
    $("gradeNote").value = existing.note || "";
    $("gradeGithubLink").href = `https://github.com/${state.repo}/tree/${encodeURIComponent(member.branch)}/${encodeURIComponent(task.folder)}`;
    $("gradeDialog").showModal();
  }

  async function handleSaveGrade(ev) {
    ev.preventDefault();
    if (!state.activeGradeKey) return;
    state.config.grades[state.activeGradeKey] = {
      score: $("gradeScore").value.trim(),
      status: $("gradeStatus").value,
      note: $("gradeNote").value.trim(),
      updatedAt: new Date().toISOString()
    };

    $("btnSaveGrade").disabled = true;
    try {
      await saveTasksJson(`Review ${state.activeGradeKey}`);
      $("gradeDialog").close();
      renderMatrix();
      showStatus("Review saved to tasks.json.", "ok");
    } catch (err) {
      showStatus(`Could not save review: ${err.message}`, "error");
    } finally {
      $("btnSaveGrade").disabled = false;
    }
  }

  // ---------- Auth & Lifecycle ----------
  async function unlock(repo, token) {
    state.repo = repo.trim().replace(/^https?:\/\/github\.com\//i, "").replace(/\.git$/, "").replace(/\/$/, "");
    state.token = token.trim();

    $("btnUnlock").disabled = true;
    $("authError").hidden = true;

    try {
      await loadTasksJson();
      localStorage.setItem(STORAGE_REPO, state.repo);
      localStorage.setItem(STORAGE_TOKEN, state.token);

      $("authGate").hidden = true;
      $("authGate").style.display = "none";
      $("workspace").hidden = false;
      $("workspace").style.display = "";
      $("navActions").hidden = false;
      $("navActions").style.display = "flex";

      await syncAll();
    } catch (err) {
      $("authError").textContent = `Could not connect: ${err.message}. Check repo name, token scope (Contents: Read & Write), and make sure tasks.json exists on main.`;
      $("authError").hidden = false;
    } finally {
      $("btnUnlock").disabled = false;
    }
  }

  function lock() {
    localStorage.removeItem(STORAGE_TOKEN);
    state.token = "";
    if (state.autoTimer) clearInterval(state.autoTimer);
    $("chkAutoRefresh").checked = false;
    $("workspace").hidden = true;
    $("workspace").style.display = "none";
    $("navActions").hidden = true;
    $("navActions").style.display = "none";
    $("authGate").hidden = false;
    $("authGate").style.display = "grid";
    $("inputToken").value = "";
  }

  // ---------- Wire Events ----------
  function init() {
    const savedRepo = localStorage.getItem(STORAGE_REPO);
    const savedToken = localStorage.getItem(STORAGE_TOKEN);
    if (savedRepo) $("inputRepo").value = savedRepo;

    $("authForm").addEventListener("submit", (e) => {
      e.preventDefault();
      unlock($("inputRepo").value, $("inputToken").value);
    });

    $("btnLock").addEventListener("click", lock);
    $("btnRefresh").addEventListener("click", () => syncAll(false));

    $("btnOpenTask").addEventListener("click", () => {
      const nextNum = state.config.tasks.length + 1;
      $("taskFolder").value = `task-${nextNum}`;
      $("taskDialog").showModal();
    });

    $("btnOpenMember").addEventListener("click", () => {
      $("memberDialog").showModal();
    });

    $("taskForm").addEventListener("submit", handleAddTask);
    $("memberForm").addEventListener("submit", handleAddMember);
    $("gradeForm").addEventListener("submit", handleSaveGrade);

    document.querySelectorAll("[data-close]").forEach((btn) => {
      btn.addEventListener("click", () => $(btn.dataset.close).close());
    });

    document.querySelectorAll(".pill[data-track]").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".pill[data-track]").forEach((b) => b.classList.remove("is-active"));
        btn.classList.add("is-active");
        state.filterTrack = btn.dataset.track;
        renderMatrix();
      });
    });

    $("chkAutoRefresh").addEventListener("change", (e) => {
      if (state.autoTimer) clearInterval(state.autoTimer);
      if (e.target.checked) {
        state.autoTimer = setInterval(() => syncAll(true), 60000);
        showStatus("Auto-sync enabled (checking every 60s).", "ok");
      }
    });

    $("btnNotifyPerm").addEventListener("click", async () => {
      if (!("Notification" in window)) {
        showStatus("Browser notifications are not supported here.", "error");
        return;
      }
      const perm = await Notification.requestPermission();
      if (perm === "granted") {
        $("btnNotifyPerm").textContent = "Alerts On ✓";
        showStatus("Browser desktop alerts enabled!", "ok");
      } else {
        showStatus("Browser alerts were blocked.", "error");
      }
    });

    if ("Notification" in window && Notification.permission === "granted") {
      $("btnNotifyPerm").textContent = "Alerts On ✓";
    }

    if (savedRepo && savedToken) {
      unlock(savedRepo, savedToken);
    }
  }

  init();
})();
