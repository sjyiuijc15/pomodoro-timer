const { ipcRenderer } = require("electron");

// === State ===
const STATE = {
  running: false,
  mode: "focus", // "focus" | "shortBreak" | "longBreak"
  secondsLeft: 25 * 60,
  totalSeconds: 25 * 60,
  session: 1,
  completedToday: 0,
  totalMinutesToday: 0,
  timerId: null,
};

// Settings (defaults)
const SETTINGS = {
  focusDuration: 25,
  shortBreak: 5,
  longBreak: 15,
  longBreakInterval: 4,
};

// === DOM refs ===
const els = {
  modeLabel: document.getElementById("mode-label"),
  timerDisplay: document.getElementById("timer-display"),
  sessionInfo: document.getElementById("session-info"),
  ringFill: document.querySelector(".ring-fill"),
  btnStart: document.getElementById("btn-start"),
  btnPause: document.getElementById("btn-pause"),
  btnReset: document.getElementById("btn-reset"),
  statFocus: document.getElementById("stat-focus"),
  statSessions: document.getElementById("stat-sessions"),
  statTotal: document.getElementById("stat-total"),
  btnSettings: document.getElementById("btn-toggle-settings"),
  settingsPanel: document.getElementById("settings-panel"),
  focusInput: document.getElementById("focus-duration"),
  shortBreakInput: document.getElementById("short-break"),
  longBreakInput: document.getElementById("long-break"),
  longBreakIntervalInput: document.getElementById("long-break-interval"),
  btnSaveSettings: document.getElementById("btn-save-settings"),
};

// === Helpers ===
function fmtTime(sec) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function loadState() {
  try {
    const raw = localStorage.getItem("pomodoro-stats");
    if (raw) {
      const d = JSON.parse(raw);
      if (d.date === today()) {
        STATE.completedToday = d.completedToday || 0;
        STATE.totalMinutesToday = d.totalMinutesToday || 0;
      }
    }
  } catch (_) {}
}

function saveState() {
  localStorage.setItem(
    "pomodoro-stats",
    JSON.stringify({
      date: today(),
      completedToday: STATE.completedToday,
      totalMinutesToday: STATE.totalMinutesToday,
    })
  );
}

function loadSettings() {
  try {
    const raw = localStorage.getItem("pomodoro-settings");
    if (raw) {
      const s = JSON.parse(raw);
      Object.assign(SETTINGS, s);
    }
  } catch (_) {}
  syncSettingsToInputs();
}

function saveSettings() {
  localStorage.setItem("pomodoro-settings", JSON.stringify(SETTINGS));
  syncSettingsToInputs();
}

function syncSettingsToInputs() {
  els.focusInput.value = SETTINGS.focusDuration;
  els.shortBreakInput.value = SETTINGS.shortBreak;
  els.longBreakInput.value = SETTINGS.longBreak;
  els.longBreakIntervalInput.value = SETTINGS.longBreakInterval;
}

function today() {
  return new Date().toISOString().slice(0, 10);
}

// === UI sync ===
function updateDisplay() {
  els.timerDisplay.textContent = fmtTime(STATE.secondsLeft);
  const total = STATE.totalSeconds;
  const left = STATE.secondsLeft;
  const circumference = 553;
  const offset = circumference - (left / total) * circumference;
  els.ringFill.style.strokeDashoffset = offset;

  // title bar countdown
  ipcRenderer.send("set-title", `${fmtTime(STATE.secondsLeft)} - ${STATE.mode === "focus" ? "专注" : "休息"}`);

  // mode-specific styling
  const isBreak = STATE.mode !== "focus";
  els.modeLabel.textContent = isBreak ? "休息" : "专注";
  els.modeLabel.classList.toggle("break-mode", isBreak);
  els.ringFill.classList.toggle("break-mode", isBreak);
}

function updateStats() {
  els.statFocus.textContent = STATE.completedToday;
  els.statSessions.textContent = Math.floor(STATE.totalMinutesToday / SETTINGS.focusDuration);
  els.statTotal.textContent = `${STATE.totalMinutesToday}m`;
}

function setButtonStates(running) {
  els.btnStart.disabled = running;
  els.btnPause.disabled = !running;
}

// === Notifications ===
function notify(title, body) {
  ipcRenderer.send("send-notification", { title, body });
  showToast(body, title.includes("休息"));
}

function showToast(msg, isBreak) {
  const el = document.createElement("div");
  el.className = "toast" + (isBreak ? " break" : "");
  el.textContent = msg;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 2600);
}

// === Timer logic ===
function startTimer() {
  if (STATE.running) return;
  STATE.running = true;
  setButtonStates(true);

  STATE.timerId = setInterval(() => {
    STATE.secondsLeft--;

    if (STATE.secondsLeft <= 0) {
      clearInterval(STATE.timerId);
      STATE.running = false;
      onTimerEnd();
    }

    updateDisplay();
  }, 1000);
}

function pauseTimer() {
  if (!STATE.running) return;
  STATE.running = false;
  clearInterval(STATE.timerId);
  STATE.timerId = null;
  setButtonStates(false);
  updateDisplay();
}

function resetTimer() {
  pauseTimer();
  STATE.mode = "focus";
  STATE.totalSeconds = SETTINGS.focusDuration * 60;
  STATE.secondsLeft = STATE.totalSeconds;
  STATE.session = 1;
  els.sessionInfo.textContent = "第 1 轮";
  setButtonStates(false);
  updateDisplay();
}

function onTimerEnd() {
  if (STATE.mode === "focus") {
    // Focus session completed
    STATE.completedToday++;
    STATE.totalMinutesToday += SETTINGS.focusDuration;
    saveState();
    updateStats();
    notify("🍅 专注结束！", "太棒了，休息一下吧~");

    // Determine next break type
    if (STATE.session % SETTINGS.longBreakInterval === 0) {
      STATE.mode = "longBreak";
      STATE.totalSeconds = SETTINGS.longBreak * 60;
    } else {
      STATE.mode = "shortBreak";
      STATE.totalSeconds = SETTINGS.shortBreak * 60;
    }
  } else {
    // Break ended
    STATE.session++;
    STATE.mode = "focus";
    STATE.totalSeconds = SETTINGS.focusDuration * 60;
    notify("🔔 休息结束", "开始新一轮专注吧！");
  }

  STATE.secondsLeft = STATE.totalSeconds;
  els.sessionInfo.textContent = `第 ${STATE.session} 轮`;
  setButtonStates(false);
  updateDisplay();
  // auto-start next session
  startTimer();
}

// === Event handlers ===
els.btnStart.addEventListener("click", startTimer);
els.btnPause.addEventListener("click", pauseTimer);

els.btnReset.addEventListener("click", () => {
  if (STATE.running) {
    if (STATE.secondsLeft === STATE.totalSeconds) return;
    if (!confirm("确定要放弃当前番茄钟吗？")) return;
  }
  resetTimer();
});

els.btnSettings.addEventListener("click", () => {
  els.settingsPanel.classList.toggle("hidden");
});

els.btnSaveSettings.addEventListener("click", () => {
  const focus = parseInt(els.focusInput.value, 10);
  const sBreak = parseInt(els.shortBreakInput.value, 10);
  const lBreak = parseInt(els.longBreakInput.value, 10);
  const interval = parseInt(els.longBreakIntervalInput.value, 10);

  if (
    focus < 1 ||
    focus > 120 ||
    sBreak < 1 ||
    sBreak > 30 ||
    lBreak < 1 ||
    lBreak > 60 ||
    interval < 2 ||
    interval > 10
  ) {
    alert("请检查输入范围。");
    return;
  }

  SETTINGS.focusDuration = focus;
  SETTINGS.shortBreak = sBreak;
  SETTINGS.longBreak = lBreak;
  SETTINGS.longBreakInterval = interval;
  saveSettings();

  // Reset to focus with new duration if not running
  if (!STATE.running) {
    STATE.mode = "focus";
    STATE.totalSeconds = focus * 60;
    STATE.secondsLeft = STATE.totalSeconds;
    STATE.session = 1;
    els.sessionInfo.textContent = "第 1 轮";
    updateDisplay();
  }

  els.settingsPanel.classList.add("hidden");
  showToast("设置已保存", false);
});

// === Init ===
function init() {
  loadSettings();
  loadState();
  STATE.totalSeconds = SETTINGS.focusDuration * 60;
  STATE.secondsLeft = STATE.totalSeconds;
  updateDisplay();
  updateStats();
  els.sessionInfo.textContent = "第 1 轮";
}

init();
