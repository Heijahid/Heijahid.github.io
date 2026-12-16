"use strict";

const STORAGE_KEY = "bd-study-planner-v1";
const FOCUS_SECONDS = 25 * 60;
const BREAK_SECONDS = 5 * 60;
const TIMER_CIRCUMFERENCE = 2 * Math.PI * 99;
const notice = document.querySelector("#app-notice");
const taskForm = document.querySelector("#task-form");
const taskList = document.querySelector("#task-list");
const emptyState = document.querySelector("#empty-state");
const focusTaskSelect = document.querySelector("#focus-task");
const timerToggle = document.querySelector("#timer-toggle");
const timerTime = document.querySelector("#timer-time");
const timerCaption = document.querySelector("#timer-caption");
const timerState = document.querySelector("#timer-state");
const timerProgress = document.querySelector("#timer-progress");
const progressTrack = document.querySelector("#progress-track");

function localDateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function makeDefaultState() {
  return { tasks: [], sessions: [] };
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return makeDefaultState();
    const saved = JSON.parse(raw);
    if (!saved || !Array.isArray(saved.tasks) || !Array.isArray(saved.sessions)) {
      throw new Error("Saved planner data has an unexpected format.");
    }
    return {
      tasks: saved.tasks.filter((task) =>
        task && typeof task.id === "string" && typeof task.title === "string" &&
        typeof task.subject === "string" && typeof task.dueDate === "string" &&
        Number.isFinite(task.minutes) && typeof task.done === "boolean"
      ),
      sessions: saved.sessions.filter((session) =>
        session && typeof session.date === "string" && Number.isFinite(session.minutes)
      ),
    };
  } catch (error) {
    showNotice(`Could not load saved plan: ${error.message}`, true);
    return makeDefaultState();
  }
}

let state = loadState();
let timerMode = "focus";
let timerRemaining = FOCUS_SECONDS;
let timerDeadline = 0;
let timerInterval = null;
let timerRunning = false;

function showNotice(message, isError = false) {
  notice.textContent = message;
  notice.classList.toggle("error", isError);
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch (error) {
    showNotice(`Could not save your plan: ${error.message}`, true);
    return false;
  }
}

function dateFromKey(key) {
  const [year, month, day] = key.split("-").map(Number);
  return new Date(year, month - 1, day);
}

function startOfWeek(date = new Date()) {
  const result = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const mondayOffset = (result.getDay() + 6) % 7;
  result.setDate(result.getDate() - mondayOffset);
  return result;
}

function endOfWeek(date = new Date()) {
  const result = startOfWeek(date);
  result.setDate(result.getDate() + 6);
  return result;
}

function formatShortDate(key) {
  return new Intl.DateTimeFormat("en-BD", { day: "numeric", month: "short" }).format(dateFromKey(key));
}

function formatWeekRange() {
  const first = startOfWeek();
  const last = endOfWeek();
  const month = new Intl.DateTimeFormat("en-BD", { month: "short" });
  if (first.getMonth() === last.getMonth()) {
    return `${first.getDate()}–${last.getDate()} ${month.format(last)} · THIS WEEK`;
  }
  return `${month.format(first)} ${first.getDate()}–${month.format(last)} ${last.getDate()}`;
}

function currentWeekTasks() {
  const first = localDateKey(startOfWeek());
  const last = localDateKey(endOfWeek());
  return state.tasks.filter((task) => task.dueDate >= first && task.dueDate <= last);
}

function renderStats() {
  const weekTasks = currentWeekTasks();
  const completeCount = weekTasks.filter((task) => task.done).length;
  const plannedMinutes = weekTasks.reduce((total, task) => total + task.minutes, 0);
  const weekStart = startOfWeek();
  const weekEnd = endOfWeek();
  const focusMinutes = state.sessions.reduce((total, session) => {
    const date = dateFromKey(session.date);
    return date >= weekStart && date <= weekEnd ? total + session.minutes : total;
  }, 0);
  const percent = weekTasks.length ? Math.round((completeCount / weekTasks.length) * 100) : 0;

  document.querySelector("#planned-stat").innerHTML = `${plannedMinutes} <span>min</span>`;
  document.querySelector("#completed-stat").innerHTML = `${completeCount} <span>/ ${weekTasks.length}</span>`;
  document.querySelector("#completed-detail").textContent = weekTasks.length
    ? `${percent}% of this week's tasks`
    : "Your week, one task at a time";
  document.querySelector("#focus-stat").innerHTML = `${focusMinutes} <span>min</span>`;
  document.querySelector("#progress-label").textContent = `${percent}%`;
  document.querySelector("#progress-fill").style.width = `${percent}%`;
  progressTrack.setAttribute("aria-valuenow", String(percent));
  document.querySelector("#week-range").textContent = formatWeekRange();
}

function addMeta(parent, text, className) {
  const element = document.createElement("span");
  element.textContent = text;
  if (className) element.className = className;
  parent.append(element);
}

function renderTask(task) {
  const row = document.createElement("article");
  row.className = `task-row${task.done ? " is-done" : ""}`;
  row.dataset.taskId = task.id;

  const checkbox = document.createElement("input");
  checkbox.type = "checkbox";
  checkbox.className = "task-check";
  checkbox.checked = task.done;
  checkbox.setAttribute("aria-label", `Mark ${task.title} ${task.done ? "incomplete" : "complete"}`);
  checkbox.dataset.action = "toggle";

  const copy = document.createElement("div");
  copy.className = "task-copy";
  const title = document.createElement("span");
  title.className = "task-title";
  title.textContent = task.title;
  const meta = document.createElement("div");
  meta.className = "task-meta";
  addMeta(meta, task.subject, "subject-chip");
  if (task.priority === "high") addMeta(meta, "Important", "priority-chip");
  if (task.priority === "low") addMeta(meta, "Whenever", "priority-chip low");
  copy.append(title, meta);

  const side = document.createElement("div");
  side.className = "task-side";
  const date = document.createElement("span");
  date.className = "task-date";
  date.textContent = formatShortDate(task.dueDate);
  if (!task.done && task.dueDate < localDateKey()) date.classList.add("overdue");
  addMeta(side, `${task.minutes}m`, "task-minutes");
  side.append(date);

  const remove = document.createElement("button");
  remove.type = "button";
  remove.className = "delete-task";
  remove.textContent = "×";
  remove.dataset.action = "delete";
  remove.setAttribute("aria-label", `Delete ${task.title}`);
  side.append(remove);
  row.append(checkbox, copy, side);
  return row;
}

function renderTaskList() {
  const tasks = [...state.tasks].sort((a, b) =>
    Number(a.done) - Number(b.done) ||
    a.dueDate.localeCompare(b.dueDate) ||
    (a.priority === "high" ? -1 : 0) - (b.priority === "high" ? -1 : 0) ||
    a.title.localeCompare(b.title)
  );
  taskList.replaceChildren(...tasks.map(renderTask));
  emptyState.hidden = tasks.length > 0;
  taskList.hidden = tasks.length === 0;
  const availableTasks = state.tasks.filter((task) => !task.done);
  const currentSelection = focusTaskSelect.value;
  const defaultOption = document.createElement("option");
  defaultOption.value = "";
  defaultOption.textContent = "Just a study session";
  focusTaskSelect.replaceChildren(defaultOption);
  for (const task of availableTasks) {
    const option = document.createElement("option");
    option.value = task.id;
    option.textContent = `${task.subject} — ${task.title}`;
    focusTaskSelect.append(option);
  }
  if (availableTasks.some((task) => task.id === currentSelection)) {
    focusTaskSelect.value = currentSelection;
  }
}

function render() {
  renderStats();
  renderTaskList();
}

document.querySelector("#today-label").textContent = new Intl.DateTimeFormat("en-BD", {
  weekday: "long",
  day: "numeric",
  month: "long",
}).format(new Date()).toUpperCase();
document.querySelector("#task-date").value = localDateKey();

taskForm.addEventListener("submit", (event) => {
  event.preventDefault();
  if (!taskForm.reportValidity()) return;
  const formData = new FormData(taskForm);
  const title = String(formData.get("title")).trim();
  const subject = String(formData.get("subject")).trim();
  const dueDate = String(formData.get("date"));
  const minutes = Number(formData.get("minutes"));
  if (!title || !subject || !Number.isFinite(minutes) || minutes < 1) {
    showNotice("Add a task, subject, date, and valid time estimate.", true);
    return;
  }
  state.tasks.push({
    id: crypto.randomUUID(),
    title,
    subject,
    dueDate,
    minutes,
    priority: String(formData.get("priority")),
    done: false,
  });
  if (!saveState()) return;
  taskForm.reset();
  document.querySelector("#task-date").value = localDateKey();
  document.querySelector("#task-minutes").value = "25";
  document.querySelector("#task-priority").value = "normal";
  render();
  showNotice("Task added to your plan.");
  document.querySelector("#task-title").focus();
});

taskList.addEventListener("change", (event) => {
  const checkbox = event.target.closest('[data-action="toggle"]');
  if (!checkbox) return;
  const row = checkbox.closest("[data-task-id]");
  const task = state.tasks.find((item) => item.id === row?.dataset.taskId);
  if (!task) return;
  task.done = checkbox.checked;
  if (!saveState()) {
    task.done = !checkbox.checked;
    render();
    return;
  }
  render();
  showNotice(task.done ? "Nice work. Task completed." : "Task moved back to your plan.");
});

taskList.addEventListener("click", (event) => {
  const button = event.target.closest('[data-action="delete"]');
  if (!button) return;
  const row = button.closest("[data-task-id]");
  const task = state.tasks.find((item) => item.id === row?.dataset.taskId);
  if (!task) return;
  state.tasks = state.tasks.filter((item) => item.id !== task.id);
  if (!saveState()) {
    state.tasks.push(task);
    render();
    return;
  }
  render();
  showNotice("Task removed.");
});

function durationForMode() {
  return timerMode === "focus" ? FOCUS_SECONDS : BREAK_SECONDS;
}

function formatTimer(seconds) {
  const minutes = Math.floor(seconds / 60).toString().padStart(2, "0");
  const remainder = (seconds % 60).toString().padStart(2, "0");
  return `${minutes}:${remainder}`;
}

function renderTimer() {
  timerTime.textContent = formatTimer(timerRemaining);
  timerTime.dateTime = `PT${Math.floor(timerRemaining / 60)}M${timerRemaining % 60}S`;
  timerCaption.textContent = timerRunning
    ? (timerMode === "focus" ? "FOCUS IN PROGRESS" : "BREAK IN PROGRESS")
    : (timerMode === "focus" ? "READY WHEN YOU ARE" : "TAKE A BREATHER");
  timerState.textContent = timerRunning
    ? (timerMode === "focus" ? "Stay with the task in front of you." : "Step away for a moment.")
    : (timerMode === "focus" ? "A gentle start is still a start." : "A short pause can help.");
  const remainingFraction = timerRemaining / durationForMode();
  timerProgress.style.strokeDasharray = String(TIMER_CIRCUMFERENCE);
  timerProgress.style.strokeDashoffset = String(TIMER_CIRCUMFERENCE * (1 - remainingFraction));
  timerToggle.innerHTML = timerRunning
    ? 'Pause <span aria-hidden="true">Ⅱ</span>'
    : `${timerRemaining < durationForMode() ? "Resume" : timerMode === "focus" ? "Start focus" : "Start break"} <span aria-hidden="true">→</span>`;
  timerToggle.setAttribute("aria-label", timerRunning ? "Pause timer" : "Start timer");
}

function finishTimer() {
  clearInterval(timerInterval);
  timerInterval = null;
  timerRunning = false;
  timerRemaining = 0;
  renderTimer();
  if (timerMode === "focus") {
    state.sessions.push({
      date: localDateKey(),
      minutes: Math.round(FOCUS_SECONDS / 60),
      taskId: focusTaskSelect.value || null,
    });
    const saved = saveState();
    if (!saved) state.sessions.pop();
    renderStats();
    if (saved) showNotice("Focus session complete. Take a well-earned break.");
  } else {
    showNotice("Break finished. Start another focus session when you are ready.");
  }
}

function tickTimer() {
  timerRemaining = Math.max(0, Math.ceil((timerDeadline - Date.now()) / 1000));
  if (timerRemaining === 0) {
    finishTimer();
    return;
  }
  renderTimer();
}

timerToggle.addEventListener("click", () => {
  if (timerRunning) {
    timerRemaining = Math.max(0, Math.ceil((timerDeadline - Date.now()) / 1000));
    timerRunning = false;
    clearInterval(timerInterval);
    timerInterval = null;
    renderTimer();
    showNotice("Timer paused.");
    return;
  }
  if (timerRemaining === 0) timerRemaining = durationForMode();
  timerDeadline = Date.now() + timerRemaining * 1000;
  timerRunning = true;
  showNotice("");
  renderTimer();
  timerInterval = window.setInterval(tickTimer, 250);
});

document.querySelector("#timer-reset").addEventListener("click", () => {
  clearInterval(timerInterval);
  timerInterval = null;
  timerRunning = false;
  timerRemaining = durationForMode();
  renderTimer();
  showNotice("Timer reset.");
});

document.querySelectorAll("[data-mode]").forEach((button) => {
  button.addEventListener("click", () => {
    if (timerRunning) {
      showNotice("Pause the timer before changing modes.", true);
      return;
    }
    timerMode = button.dataset.mode;
    timerRemaining = durationForMode();
    document.querySelectorAll("[data-mode]").forEach((modeButton) => {
      const selected = modeButton === button;
      modeButton.classList.toggle("selected", selected);
      modeButton.setAttribute("aria-pressed", String(selected));
    });
    renderTimer();
    showNotice("");
  });
});

document.querySelector("#print-plan").addEventListener("click", () => window.print());
render();
renderTimer();
