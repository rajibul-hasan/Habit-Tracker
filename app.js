
"use strict";

const $ = id => document.getElementById(id);

const DB_NAME = "HabitFlowDB";
const STORE_NAME = "main";
const DATA_KEY = "appData";

let db;
let data = {
  habits: [],
  records: {}
};

let current = new Date();
let editingId = null;
let currentView = "list";
let installPrompt = null;
let toastTimer;

// ---------------- DATABASE ----------------

function openDB() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);

    request.onupgradeneeded = () => {
      const database = request.result;

      if (!database.objectStoreNames.contains(STORE_NAME)) {
        database.createObjectStore(STORE_NAME);
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function saveData() {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");

    tx.objectStore(STORE_NAME).put(data, DATA_KEY);

    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

function loadData() {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readonly");
    const request = tx.objectStore(STORE_NAME).get(DATA_KEY);

    request.onsuccess = () => {
      if (request.result) {
        data = request.result;
      }

      resolve();
    };

    request.onerror = () => reject(request.error);
  });
}

// ---------------- UTILITIES ----------------

function makeId() {
  if (crypto.randomUUID) {
    return crypto.randomUUID();
  }

  return "habit-" + Date.now() + "-" +
    Math.random().toString(36).slice(2);
}

function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[char]);
}

function pad(number) {
  return String(number).padStart(2, "0");
}

function dateKey(year, month, day) {
  return `${year}-${pad(month + 1)}-${pad(day)}`;
}

function daysInMonth() {
  return new Date(
    current.getFullYear(),
    current.getMonth() + 1,
    0
  ).getDate();
}

function activeHabits() {
  return data.habits.filter(h => h.active !== false);
}

function completed(date, id) {
  return data.records[date]?.[id] === true;
}

function dayPoints(date) {
  return activeHabits().filter(h =>
    completed(date, h.id)
  ).length;
}

function toast(message) {
  $("toast").textContent = message;
  $("toast").classList.add("show");

  clearTimeout(toastTimer);

  toastTimer = setTimeout(() => {
    $("toast").classList.remove("show");
  }, 2200);
}

// ---------------- SUMMARY ----------------

function renderSummary() {
  const habits = activeHabits();
  const days = daysInMonth();

  let total = 0;

  for (let day = 1; day <= days; day++) {
    const date = dateKey(
      current.getFullYear(),
      current.getMonth(),
      day
    );

    total += dayPoints(date);
  }

  const maximum = days * habits.length;

  const percent = maximum
    ? Math.round(total / maximum * 100)
    : 0;

  $("monthPoints").textContent = total;
  $("monthPercent").textContent =
    percent + "% completed";

  $("habitCount").textContent =
    habits.length + " Habits";

  $("daysCount").textContent =
    days + " Days";

  $("monthTitle").textContent =
    current.toLocaleDateString("en-US", {
      month: "long",
      year: "numeric"
    });
}

// ---------------- CHECKLIST ----------------

function renderTable() {
  const table = $("habitTable");
  const habits = activeHabits();
  const days = daysInMonth();

  let html = `
    <thead>
      <tr>
        <th>Date</th>
  `;

  habits.forEach(h => {
    html += `
      <th>
        <div class="habit-title">
          <span title="${escapeHTML(h.name)}">
            ${escapeHTML(h.name)}
          </span>

          <div class="habit-actions">
            <button data-edit="${h.id}"
              aria-label="Rename ${escapeHTML(h.name)}">
              ✎
            </button>

            <button data-delete="${h.id}"
              aria-label="Remove ${escapeHTML(h.name)}">
              ×
            </button>
          </div>
        </div>
      </th>
    `;
  });

  html += `<th>Points</th></tr></thead><tbody>`;

  for (let day = 1; day <= days; day++) {
    const date = dateKey(
      current.getFullYear(),
      current.getMonth(),
      day
    );

    html += `<tr><td>${day}</td>`;

    habits.forEach(h => {
      const yes = completed(date, h.id);

      html += `
        <td>
          <button
            class="check ${yes ? "done" : ""}"
            data-date="${date}"
            data-id="${h.id}"
            aria-label="Toggle ${escapeHTML(h.name)} on day ${day}">
            ${yes ? "✓" : "×"}
          </button>
        </td>
      `;
    });

    html += `
      <td class="points">
        ${dayPoints(date)}
      </td>
    </tr>`;
  }

  html += "</tbody>";

  table.innerHTML = html;

  // Toggle checklist

  table.querySelectorAll(".check").forEach(btn => {
    btn.addEventListener("click", async () => {
      const { date, id } = btn.dataset;

      if (!data.records[date]) {
        data.records[date] = {};
      }

      if (data.records[date][id]) {
        delete data.records[date][id];
      } else {
        data.records[date][id] = true;
      }

      if (Object.keys(data.records[date]).length === 0) {
        delete data.records[date];
      }

      await saveData();
      render();
    });
  });

  // Rename buttons

  table.querySelectorAll("[data-edit]").forEach(btn => {
    btn.addEventListener("click", () => {
      openModal(btn.dataset.edit);
    });
  });

  // Delete buttons

  table.querySelectorAll("[data-delete]").forEach(btn => {
    btn.addEventListener("click", async () => {
      const habit = data.habits.find(
        h => h.id === btn.dataset.delete
      );

      if (!habit) return;

      const answer = confirm(
        `Remove "${habit.name}"? Old history will remain saved.`
      );

      if (!answer) return;

      habit.active = false;

      await saveData();
      render();

      toast("Habit removed");
    });
  });
}

// ---------------- GRAPH ----------------

function renderGraph() {
  const habits = activeHabits();
  const days = daysInMonth();

  const max = habits.length;

  $("graphMax").textContent =
    "Max: " + max + " points/day";

  const W = 700;
  const H = 230;

  const L = 35;
  const R = 15;
  const T = 15;
  const B = 35;

  const plotW = W - L - R;
  const plotH = H - T - B;

  const safeMax = Math.max(max, 1);

  const points = [];

  for (let day = 1; day <= days; day++) {
    const date = dateKey(
      current.getFullYear(),
      current.getMonth(),
      day
    );

    const value = dayPoints(date);

    const x = L +
      (day - 1) * plotW / Math.max(days - 1, 1);

    const y = T + plotH -
      (value / safeMax) * plotH;

    const ratio = max ? value / max : 0;

    const color = ratio < 0.4
      ? "#e34b56"
      : ratio < 0.8
        ? "#16a36a"
        : "#3978f6";

    points.push({
      x,
      y,
      value,
      day,
      color
    });
  }

  let svg = `
    <svg viewBox="0 0 ${W} ${H}"
      role="img"
      aria-label="Daily progress graph">
  `;

  // Horizontal guide lines

  for (let i = 0; i <= 4; i++) {
    const y = T + i * plotH / 4;

    const value = Math.round(
      safeMax * (1 - i / 4)
    );

    svg += `
      <line
        x1="${L}" y1="${y}"
        x2="${W - R}" y2="${y}"
        stroke="var(--line)"
        stroke-dasharray="3 4"
      />

      <text
        x="3" y="${y + 4}"
        fill="var(--muted)"
        font-size="10">
        ${value}
      </text>
    `;
  }

  // Connecting lines

  points.forEach((point, i) => {
    if (i === 0) return;

    const previous = points[i - 1];

    svg += `
      <line
        x1="${previous.x}"
        y1="${previous.y}"
        x2="${point.x}"
        y2="${point.y}"
        stroke="${point.color}"
        stroke-width="2.5"
        stroke-linecap="round"
      />
    `;
  });

  // Points and day labels

  points.forEach(point => {
    svg += `
      <circle
        cx="${point.x}"
        cy="${point.y}"
        r="3.5"
        fill="${point.color}">
        <title>
          Day ${point.day}: ${point.value} points
        </title>
      </circle>
    `;

    if (
      point.day === 1 ||
      point.day === days ||
      point.day % 5 === 0
    ) {
      svg += `
        <text
          x="${point.x}"
          y="${H - 8}"
          text-anchor="middle"
          fill="var(--muted)"
          font-size="10">
          ${point.day}
        </text>
      `;
    }
  });

  svg += "</svg>";

  $("chart").innerHTML = svg;
}

// ---------------- HABIT OPTIONS ----------------

function renderHabitOptions() {
  $("habitOptions").innerHTML =
    data.habits.map(h => `
      <option value="${escapeHTML(h.name)}"></option>
    `).join("");
}

// ---------------- MAIN RENDER ----------------

function render() {
  renderSummary();
  renderTable();
  renderGraph();
  renderHabitOptions();
}

// ---------------- ADD / RENAME HABIT ----------------

function openModal(id = null) {
  editingId = id;

  $("modalTitle").textContent =
    id ? "Rename Habit" : "Add Habit";

  const habit = data.habits.find(h => h.id === id);

  $("habitName").value = habit ? habit.name : "";

  $("modal").classList.remove("hidden");

  $("habitName").focus();
}

function closeModal() {
  $("modal").classList.add("hidden");
  editingId = null;
}

$("addHabit").onclick = () => openModal();

$("cancelModal").onclick = closeModal;

$("modal").addEventListener("click", event => {
  if (event.target === $("modal")) {
    closeModal();
  }
});

$("saveHabit").onclick = async () => {
  const name = $("habitName").value.trim();

  if (!name) {
    toast("Enter a habit name");
    return;
  }

  const duplicate = activeHabits().some(h =>
    h.name.toLowerCase() === name.toLowerCase() &&
    h.id !== editingId
  );

  if (duplicate) {
    toast("This habit already exists");
    return;
  }

  if (editingId) {
    const habit = data.habits.find(
      h => h.id === editingId
    );

    if (habit) {
      habit.name = name;
    }
  } else {
    data.habits.push({
      id: makeId(),
      name,
      active: true,
      created: new Date().toISOString()
    });
  }

  await saveData();

  closeModal();
  render();

  toast("Saved successfully");
};

$("habitName").addEventListener("keydown", event => {
  if (event.key === "Enter") {
    $("saveHabit").click();
  }

  if (event.key === "Escape") {
    closeModal();
  }
});

// ---------------- MONTH NAVIGATION ----------------

$("prevMonth").onclick = () => {
  current.setDate(1);
  current.setMonth(current.getMonth() - 1);
  render();
};

$("nextMonth").onclick = () => {
  current.setDate(1);
  current.setMonth(current.getMonth() + 1);
  render();
};

// ---------------- VIEW SELECTION ----------------

function setView(view) {
  currentView = view;

  $("listView").classList.toggle(
    "hidden",
    view === "graph"
  );

  $("graphView").classList.toggle(
    "hidden",
    view === "list"
  );

  document.querySelectorAll(".tabs button").forEach(btn => {
    btn.classList.toggle(
      "active",
      btn.dataset.view === view
    );
  });
}

document.querySelectorAll(".tabs button").forEach(btn => {
  btn.onclick = () => setView(btn.dataset.view);
});

// ---------------- HISTORY SEARCH ----------------

$("historyPeriod").onchange = () => {
  const custom =
    $("historyPeriod").value === "custom";

  $("fromDate").classList.toggle("hidden", !custom);
  $("toDate").classList.toggle("hidden", !custom);
};

$("searchBtn").onclick = () => {
  const name = $("searchHabit").value.trim().toLowerCase();

  if (!name) {
    toast("Enter a habit name");
    return;
  }

  const habit = data.habits.find(
    h => h.name.toLowerCase() === name
  );

  if (!habit) {
    $("historyResult").textContent = "Habit not found.";
    return;
  }

  const period = $("historyPeriod").value;

  let from = "";
  let to = "9999-12-31";
  let totalDays = null;

  if (period === "month") {
    from = dateKey(
      current.getFullYear(),
      current.getMonth(),
      1
    );

    to = dateKey(
      current.getFullYear(),
      current.getMonth(),
      daysInMonth()
    );

    totalDays = daysInMonth();
  }

  if (period === "year") {
    const year = current.getFullYear();

    from = `${year}-01-01`;
    to = `${year}-12-31`;

    totalDays = new Date(year, 1, 29).getMonth() === 1
      ? 366
      : 365;
  }

  if (period === "custom") {
    from = $("fromDate").value;
    to = $("toDate").value;

    if (!from || !to || from > to) {
      toast("Select a valid date range");
      return;
    }

    totalDays =
      Math.round(
        (new Date(to + "T00:00:00") -
         new Date(from + "T00:00:00")) / 86400000
      ) + 1;
  }

  const entries = Object.entries(data.records)
    .filter(([date, record]) =>
      date >= from &&
      date <= to &&
      record[habit.id] === true
    )
    .sort((a, b) => a[0].localeCompare(b[0]));

  let rate = null;

  if (totalDays !== null) {
    rate = Math.round(
      entries.length / totalDays * 100
    );
  }

  $("historyResult").innerHTML = `
    <div class="history-stat">
      <strong>${escapeHTML(habit.name)}</strong><br>
      Completed: ${entries.length} days<br>
      ${rate === null ? "" :
        `Completion rate: ${rate}%<br>`}
      First record: ${entries[0]?.[0] || "None"}<br>
      Last record: ${entries.at(-1)?.[0] || "None"}
    </div>

    <strong>Completed Dates</strong><br>

    ${
      entries.length
        ? entries.map(entry => entry[0]).join(" · ")
        : "No completed records"
    }
  `;
};

// ---------------- THEME ----------------

function applyTheme(dark) {
  document.body.classList.toggle("dark", dark);

  $("themeBtn").textContent = dark ? "☾" : "☀";

  localStorage.setItem(
    "habitTheme",
    dark ? "dark" : "light"
  );
}

applyTheme(
  localStorage.getItem("habitTheme") === "dark"
);

$("themeBtn").onclick = () => {
  const dark = !document.body.classList.contains("dark");
  applyTheme(dark);
};

// ---------------- EXPORT BACKUP ----------------

$("exportBtn").onclick = () => {
  const backup = {
    version: 1,
    exported: new Date().toISOString(),
    data
  };

  const blob = new Blob(
    [JSON.stringify(backup, null, 2)],
    { type: "application/json" }
  );

  const url = URL.createObjectURL(blob);

  const link = document.createElement("a");

  link.href = url;
  link.download = "HabitFlow-Backup.json";

  document.body.appendChild(link);
  link.click();
  link.remove();

  URL.revokeObjectURL(url);

  toast("Backup downloaded");
};

// ---------------- IMPORT BACKUP ----------------

$("importBtn").onclick = () => {
  $("importFile").click();
};

$("importFile").onchange = async event => {
  const file = event.target.files[0];

  if (!file) return;

  try {
    const backup = JSON.parse(await file.text());
    const restored = backup.data;

    if (
      !restored ||
      !Array.isArray(restored.habits) ||
      typeof restored.records !== "object" ||
      restored.records === null ||
      Array.isArray(restored.records)
    ) {
      throw new Error("Invalid backup");
    }

    if (
      !restored.habits.every(h =>
        h &&
        typeof h.id === "string" &&
        typeof h.name === "string"
      )
    ) {
      throw new Error("Invalid habits");
    }

    for (const [date, record] of Object.entries(restored.records)) {
      if (
        !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
        !record ||
        typeof record !== "object" ||
        Array.isArray(record)
      ) {
        throw new Error("Invalid records");
      }

      for (const [id, value] of Object.entries(record)) {
        if (
          !restored.habits.some(h => h.id === id) ||
          value !== true
        ) {
          throw new Error("Invalid record");
        }
      }
    }

    if (!confirm(
      "Replace current data with this backup?"
    )) {
      return;
    }

    const previous = data;

    data = restored;

    try {
      await saveData();
    } catch (error) {
      data = previous;
      throw error;
    }

    render();

    $("historyResult").textContent =
      "Select a habit to view its history.";

    toast("Backup restored successfully");

  } catch (error) {
    console.error(error);
    toast("Invalid backup file");
  }

  event.target.value = "";
};

// ---------------- PWA INSTALL ----------------

window.addEventListener("beforeinstallprompt", event => {
  event.preventDefault();

  installPrompt = event;

  $("installBtn").classList.remove("hidden");
});

$("installBtn").onclick = async () => {
  if (!installPrompt) return;

  installPrompt.prompt();

  await installPrompt.userChoice;

  installPrompt = null;

  $("installBtn").classList.add("hidden");
};

window.addEventListener("appinstalled", () => {
  toast("HabitFlow installed");
});

// ---------------- OFFLINE SERVICE WORKER ----------------

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js")
      .catch(error => {
        console.error("Service Worker:", error);
      });
  });
}

// ---------------- START APP ----------------

async function start() {
  try {
    db = await openDB();

    if (navigator.storage?.persist) {
      try {
        await navigator.storage.persist();
      } catch (error) {
        console.warn("Persistent storage unavailable", error);
      }
    }

    await loadData();

    render();

  } catch (error) {
    console.error(error);

    alert(
      "Database could not be opened. Please reload the app."
    );
  }
}

start();
