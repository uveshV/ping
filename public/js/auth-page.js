const PENDING_INTERESTS_KEY = "pingchat-pending-interests";
const PENDING_MODE_KEY = "pingchat-pending-mode";

const $ = (selector) => document.querySelector(selector);

function showMessage(type, message) {
  const errorEl = $("#errorMessage");
  const successEl = $("#successMessage");
  if (!errorEl || !successEl) return;

  errorEl.style.display = type === "error" ? "block" : "none";
  successEl.style.display = type === "success" ? "block" : "none";
  errorEl.textContent = type === "error" ? message : "";
  successEl.textContent = type === "success" ? message : "";
}

function persistAuthData(data) {
  localStorage.setItem("sessionId", data.sessionId);
  localStorage.setItem("userId", data.userId);
  localStorage.setItem("username", data.username);
  localStorage.setItem("isGuest", data.isGuest ? "true" : "false");
  if (data.guestId) localStorage.setItem("guestId", data.guestId);
}

async function persistPendingPreferences() {
  const sessionId = localStorage.getItem("sessionId");
  if (!sessionId) return;

  let interests = [];
  try {
    interests = JSON.parse(localStorage.getItem(PENDING_INTERESTS_KEY) || "[]");
  } catch {
    interests = [];
  }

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
        interests: Array.isArray(interests) ? interests : []
      })
    });
  } catch (error) {
    console.error("Failed saving pending preferences", error);
  }
}

async function finishAuth(data) {
  persistAuthData(data);
  await persistPendingPreferences();

  const mode = localStorage.getItem(PENDING_MODE_KEY) || "video";
  localStorage.removeItem(PENDING_MODE_KEY);
  showMessage("success", "Success! Redirecting...");

  setTimeout(() => {
    window.location.href = mode === "text" ? "/chat" : "/video";
  }, 650);
}

async function postJson(url, body) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.success === false) throw new Error(data.error || "Request failed");
  return data;
}

function setupLogin() {
  $("#loginForm")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    try {
      const data = await postJson("/api/login", {
        email: $("#email")?.value,
        password: $("#password")?.value
      });
      await finishAuth(data);
    } catch (error) {
      showMessage("error", error.message || "Login failed");
    }
  });

  $("#googleLogin")?.addEventListener("click", () => {
    window.location.href = "/api/auth/google";
  });

  $("#guestLogin")?.addEventListener("click", async () => {
    try {
      const data = await postJson("/api/guest-login");
      await finishAuth({ ...data, isGuest: true });
    } catch (error) {
      showMessage("error", error.message || "Guest login failed");
    }
  });
}

function setupSignup() {
  $("#signupForm")?.addEventListener("submit", async (event) => {
    event.preventDefault();

    const password = $("#password")?.value || "";
    const confirmPassword = $("#confirmPassword")?.value || "";
    if (password.length < 6) {
      showMessage("error", "Password must be at least 6 characters long");
      return;
    }
    if (password !== confirmPassword) {
      showMessage("error", "Passwords do not match");
      return;
    }

    try {
      const data = await postJson("/api/signup", {
        email: $("#email")?.value,
        username: $("#username")?.value,
        password
      });
      await finishAuth(data);
    } catch (error) {
      showMessage("error", error.message || "Signup failed");
    }
  });

  $("#googleSignup")?.addEventListener("click", () => {
    window.location.href = "/api/auth/google";
  });
}

function init() {
  if (localStorage.getItem("sessionId")) {
    showMessage("success", "You are already logged in. Redirecting...");
    setTimeout(() => {
      window.location.href = "/video";
    }, 650);
    return;
  }

  if (document.body.dataset.authPage === "signup") setupSignup();
  else setupLogin();
}

window.addEventListener("load", init);
