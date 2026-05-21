const $ = (x) => document.querySelector(x);
const $$ = (x) => document.querySelectorAll(x);
const esc = (x) => {
    const txt = document.createTextNode(x);
    const p = document.createElement("p");
    p.appendChild(txt);
    return p.innerHTML;
};
let base = Math.floor(Math.random() * 50 + 30);
const noise = Math.floor(Math.random() * 10 - 5);
let allTags = [];

if (!sessionStorage.getItem("peopleOnline")) {
    sessionStorage.setItem("peopleOnline", base);
} else {
    base = +sessionStorage.getItem("peopleOnline");
}

function updateURL(tags) {
    const url = new URL(window.location.href);
    url.searchParams.set("tags", tags.join(","));
    window.history.pushState({}, "", url);
}

function initTagsFromURL() {
    const url = new URL(window.location.href);
    const tags = url.searchParams.get("tags");
    const $tags = $("#tag-container");
    if (tags) {
        let t = tags.split(",");
        allTags = t;
        t.forEach((value) => {
            const tag = document.createElement("div");
            tag.id = "tag";
            tag.innerHTML = `<p><span>${esc(value)}</span> ×</p>`;
            tag.style = "cursor: pointer";

            tag.onclick = () => {
                tag.remove();
                allTags = allTags.filter((x) => x !== tag.getElementsByTagName("span")[0].innerText);
                updateURL(allTags);
            };
            $tags.appendChild(tag);
        });
    }
}

function configureTags() {
    const $input = $("#interest-container input");
    const $tags = $("#tag-container");
    const $textBtn = $("#text-btn");
    const $videoBtn = $("#video-btn");

    $input.addEventListener("keydown", (e) => {
        if (e.key !== "Enter" && e.key !== ",") return;

        const value = $input.value.trim();
        if (!value) return;

        allTags.push(value);
        updateURL(allTags);
        const tag = document.createElement("div");
        tag.id = "tag";
        tag.innerHTML = `<p><span>${esc(value)}</span> ×</p>`;
        tag.style = "cursor: pointer";

        tag.onclick = () => {
            tag.remove();
            allTags = allTags.filter((x) => x !== tag.getElementsByTagName("span")[0].innerText);
            updateURL(allTags);
        };
        $tags.appendChild(tag);

        $input.value = "";

        e.preventDefault();
    });

    // Store pending action (text or video) to execute after login
    let pendingAction = null;
    let pendingInterests = [];

    $textBtn.addEventListener("click", () => {
        const sessionId = localStorage.getItem('sessionId');
        const interests = Array.from($$("#tag p span")).map((x) => x.innerText);
        
        if (!sessionId) {
            // Show login popup
            pendingAction = 'text';
            pendingInterests = interests;
            showLoginModal();
            return;
        }
        
        // User is logged in, proceed directly to chat
        proceedToChat('text', interests);
    });

    $videoBtn.addEventListener("click", () => {
        const sessionId = localStorage.getItem('sessionId');
        const interests = Array.from($$("#tag p span")).map((x) => x.innerText);
        
        if (!sessionId) {
            // Show login popup
            pendingAction = 'video';
            pendingInterests = interests;
            showLoginModal();
            return;
        }
        
        // User is logged in, proceed directly to video
        proceedToChat('video', interests);
    });
}

// Show login modal
function showLoginModal() {
    const modal = document.getElementById('loginModal');
    if (modal) {
        modal.style.display = 'block';
        // Switch to login tab by default
        switchTab('login');
    }
}

// Hide login modal
function hideLoginModal() {
    const modal = document.getElementById('loginModal');
    if (modal) {
        modal.style.display = 'none';
    }
}

// Switch between login/signup tabs
function switchTab(tab) {
    const loginForm = document.getElementById('loginForm');
    const signupForm = document.getElementById('signupForm');
    const loginTab = document.getElementById('tab-login');
    const signupTab = document.getElementById('tab-signup');
    
    if (tab === 'login') {
        loginForm.style.display = 'block';
        signupForm.style.display = 'none';
        loginTab.classList.add('active');
        loginTab.style.borderBottom = '2px solid #f48936';
        signupTab.classList.remove('active');
        signupTab.style.borderBottom = 'none';
    } else {
        loginForm.style.display = 'none';
        signupForm.style.display = 'block';
        signupTab.classList.add('active');
        signupTab.style.borderBottom = '2px solid #6c757d';
        loginTab.classList.remove('active');
        loginTab.style.borderBottom = 'none';
    }
}

// Proceed to chat/video after authentication
async function proceedToChat(type, interests) {
    const sessionId = localStorage.getItem('sessionId');
    const gender = document.getElementById('gender-filter')?.value || 'everyone';
    const country = document.getElementById('country-filter')?.value || 'any';
    if (sessionId) {
        try {
            await fetch('/api/matching-preferences', {
                method: 'PUT',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${sessionId}`
                },
                body: JSON.stringify({
                    gender,
                    country,
                    interests: interests || []
                })
            });
        } catch (error) {
            console.error('Failed to save matching preferences:', error);
        }
    }
    window.location.href = type === 'text' ? '/chat' : '/video';
}

// Check authentication status and update UI
function updateAuthUI() {
    const sessionId = localStorage.getItem('sessionId');
    const username = localStorage.getItem('username');
    const isGuest = localStorage.getItem('isGuest') === 'true';
    
    const authStatusText = document.getElementById('auth-status-text');
    const userActions = document.getElementById('user-actions');
    
    if (authStatusText && userActions) {
        if (sessionId) {
            const userType = isGuest ? 'Guest' : 'User';
            const displayName = username || 'User';
            authStatusText.textContent = `Hello, ${displayName} (${userType})`;
            userActions.style.display = 'inline';
        } else {
            authStatusText.textContent = 'Sign in for better experience';
            userActions.style.display = 'none';
        }
    }
}

// Handle login
async function handleLogin(email, password) {
    try {
        const response = await fetch('/api/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, password })
        });
        
        if (response.ok) {
            const data = await response.json();
            localStorage.setItem('sessionId', data.sessionId);
            localStorage.setItem('userId', data.userId);
            localStorage.setItem('username', data.username);
            localStorage.setItem('isGuest', data.isGuest ? 'true' : 'false');
            
            updateAuthUI();
            hideLoginModal();
            
            // Execute pending action if any
            if (window.pendingAction && window.pendingInterests) {
                proceedToChat(window.pendingAction, window.pendingInterests);
                window.pendingAction = null;
                window.pendingInterests = [];
            }
            
            return { success: true };
        } else {
            const error = await response.json();
            return { success: false, error: error.error || 'Login failed' };
        }
    } catch (error) {
        return { success: false, error: 'Network error' };
    }
}

// Handle signup
async function handleSignup(username, email, password) {
    try {
        const response = await fetch('/api/signup', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username, email, password })
        });
        
        if (response.ok) {
            // Auto-login after signup
            return await handleLogin(email, password);
        } else {
            const error = await response.json();
            return { success: false, error: error.error || 'Signup failed' };
        }
    } catch (error) {
        return { success: false, error: 'Network error' };
    }
}

// Handle guest login
async function handleGuestLogin() {
    try {
        const response = await fetch('/api/guest-login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        });
        
        if (response.ok) {
            const data = await response.json();
            localStorage.setItem('sessionId', data.sessionId);
            localStorage.setItem('userId', data.userId);
            localStorage.setItem('username', data.username);
            localStorage.setItem('isGuest', 'true');
            localStorage.setItem('guestId', data.guestId);
            
            updateAuthUI();
            hideLoginModal();
            
            // Execute pending action if any
            if (window.pendingAction && window.pendingInterests) {
                proceedToChat(window.pendingAction, window.pendingInterests);
                window.pendingAction = null;
                window.pendingInterests = [];
            }
            
            return { success: true };
        } else {
            return { success: false, error: 'Guest login failed' };
        }
    } catch (error) {
        return { success: false, error: 'Network error' };
    }
}

// Handle Google login
function handleGoogleLogin() {
    // Redirect to Google OAuth
    window.location.href = '/api/auth/google';
}

// Handle logout
async function handleLogout() {
    const sessionId = localStorage.getItem('sessionId');
    
    if (sessionId) {
        try {
            await fetch('/api/logout', {
                method: 'POST',
                headers: { 'Authorization': `Bearer ${sessionId}` }
            });
        } catch (error) {
            console.error('Logout error:', error);
        }
    }
    
    localStorage.clear();
    updateAuthUI();
}

// Setup login modal event listeners
function setupLoginModal() {
    const modal = document.getElementById('loginModal');
    const closeBtn = document.getElementById('closeLogin');
    const loginTab = document.getElementById('tab-login');
    const signupTab = document.getElementById('tab-signup');
    const loginForm = document.getElementById('loginForm');
    const signupForm = document.getElementById('signupForm');
    const googleLoginBtn = document.getElementById('googleLoginBtn');
    const guestLoginBtn = document.getElementById('guestLoginBtn');
    
    // Close modal
    if (closeBtn) {
        closeBtn.addEventListener('click', hideLoginModal);
    }
    
    // Close when clicking outside
    window.addEventListener('click', (event) => {
        if (event.target === modal) {
            hideLoginModal();
        }
    });
    
    // Tab switching
    if (loginTab) {
        loginTab.addEventListener('click', () => switchTab('login'));
    }
    
    if (signupTab) {
        signupTab.addEventListener('click', () => switchTab('signup'));
    }
    
    // Login form submission
    if (loginForm) {
        loginForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const email = document.getElementById('login-email').value;
            const password = document.getElementById('login-password').value;
            
            const result = await handleLogin(email, password);
            if (!result.success) {
                alert('Login failed: ' + result.error);
            }
        });
    }
    
    // Signup form submission
    if (signupForm) {
        signupForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const username = document.getElementById('signup-username').value;
            const email = document.getElementById('signup-email').value;
            const password = document.getElementById('signup-password').value;
            
            const result = await handleSignup(username, email, password);
            if (!result.success) {
                alert('Signup failed: ' + result.error);
            }
        });
    }
    
    // Google login
    if (googleLoginBtn) {
        googleLoginBtn.addEventListener('click', handleGoogleLogin);
    }
    
    // Guest login
    if (guestLoginBtn) {
        guestLoginBtn.addEventListener('click', async () => {
            const result = await handleGuestLogin();
            if (!result.success) {
                alert('Guest login failed: ' + result.error);
            }
        });
    }
}

// Setup logout link
function setupLogoutLink() {
    const logoutLink = document.getElementById('logout-link');
    if (logoutLink) {
        logoutLink.addEventListener('click', async (e) => {
            e.preventDefault();
            await handleLogout();
        });
    }
}

async function getPeopleOnline() {
    try {
        const response = await fetch("/online");
        const data = await response.json();
        const onlineSpan = $("#peopleOnline p span");
        if (onlineSpan) {
            const base = 30;
            const noise = Math.floor(Math.random() * 10 - 5);
            onlineSpan.textContent = base + noise + data.online;
        }
    } catch (error) {
        console.error("Failed to fetch online count:", error);
    }
}

// Initialize everything
function init() {
    initTagsFromURL();
    configureTags();
    updateAuthUI();
    setupLoginModal();
    setupLogoutLink();
    getPeopleOnline();
    
    // Set interval to update online count
    setInterval(getPeopleOnline, 10000);
}

// Initialize when page loads
window.addEventListener('load', init);

// Export for module if needed
export { init, updateAuthUI, handleLogin, handleLogout };