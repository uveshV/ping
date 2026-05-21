const TAGS_KEY = "pingchat-tags";
const PENDING_INTERESTS_KEY = "pingchat-pending-interests";
const PENDING_MODE_KEY = "pingchat-pending-mode";
const MAX_TAGS = 8;

const $ = (selector) => document.querySelector(selector);

const state = {
  tags: [],
  selectedMode: "video"
};

function sanitizeTag(value) {
  return String(value || "")
    .trim()
    .replace(/\s+/g, " ")
    .slice(0, 24);
}

function parseTags(value) {
  return String(value || "")
    .split(/[,\n]/)
    .map((part) => sanitizeTag(part))
    .filter(Boolean);
}

function saveTags() {
  localStorage.setItem(TAGS_KEY, JSON.stringify(state.tags));
}

function loadTags() {
  try {
    const parsed = JSON.parse(localStorage.getItem(TAGS_KEY) || "[]");
    if (!Array.isArray(parsed)) return;
    state.tags = parsed.map((item) => sanitizeTag(item)).filter(Boolean).slice(0, MAX_TAGS);
  } catch {
    state.tags = [];
  }
}

function renderTags() {
  const container = $("#tag-container");
  if (!container) return;
  container.innerHTML = "";

  state.tags.forEach((tag) => {
    const chip = document.createElement("span");
    chip.className = "interest-tag";
    chip.textContent = `#${tag}`;

    const removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.ariaLabel = `Remove ${tag}`;
    removeBtn.textContent = "x";
    removeBtn.addEventListener("click", () => {
      state.tags = state.tags.filter((value) => value !== tag);
      saveTags();
      renderTags();
    });

    chip.appendChild(removeBtn);
    container.appendChild(chip);
  });
}

function addTag(value) {
  const incoming = parseTags(value);
  if (!incoming.length) return;

  incoming.forEach((tag) => {
    if (!state.tags.includes(tag) && state.tags.length < MAX_TAGS) state.tags.push(tag);
  });

  saveTags();
  renderTags();
}

function getSessionId() {
  return localStorage.getItem("sessionId") || sessionStorage.getItem("sessionId");
}

async function persistMatchingPreferences(interests) {
  const sessionId = getSessionId();
  if (!sessionId) return;

  try {
    await fetch("/api/matching-preferences", {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${sessionId}`
      },
      body: JSON.stringify({
        gender: "everyone",
        country: "any",
        interests: interests || []
      })
    });
  } catch (error) {
    console.error("Failed saving matching preferences", error);
  }
}

async function goTo(mode) {
  localStorage.setItem(PENDING_INTERESTS_KEY, JSON.stringify(state.tags));

  if (!getSessionId()) {
    localStorage.setItem(PENDING_MODE_KEY, mode);
    window.location.href = "/login";
    return;
  }

  await persistMatchingPreferences(state.tags);
  window.location.href = mode === "video" ? "/video" : "/chat";
}

function setupInterestInput() {
  const input = $("#interests");
  if (!input) return;

  input.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== ",") return;
    event.preventDefault();
    addTag(input.value);
    input.value = "";
  });

  input.addEventListener("blur", () => {
    if (!input.value.trim()) return;
    addTag(input.value);
    input.value = "";
  });
}

function setHeroMode(mode) {
  state.selectedMode = mode;
  $("#hero-video-tab")?.classList.toggle("is-active", mode === "video");
  $("#hero-text-tab")?.classList.toggle("is-active", mode === "text");
}

function setupActions() {
  $("#start-btn")?.addEventListener("click", () => goTo(state.selectedMode));
  $("#video-btn")?.addEventListener("click", () => goTo("video"));
  $("#text-btn")?.addEventListener("click", () => goTo("text"));
  $("#hero-video-tab")?.addEventListener("click", () => setHeroMode("video"));
  $("#hero-text-tab")?.addEventListener("click", () => setHeroMode("text"));
}

function init() {
  loadTags();
  renderTags();
  setupInterestInput();
  setHeroMode("video");
  setupActions();
}

window.addEventListener("load", init);
