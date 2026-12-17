document.addEventListener('DOMContentLoaded', async () => {
  const form = document.getElementById('login-form');
  const emailInput = document.getElementById('email');
  const passwordInput = document.getElementById('password');
  const errorBox = document.getElementById('login-error');
  const loginBtn = document.getElementById('login-btn');

  // If already logged in, redirect straight to role dashboard
  try {
    const me = await apiFetch('/api/auth/me', { suppressAuthRedirect: true });
    if (me && me.user && ROLE_PAGES[me.user.role]) {
      window.location.href = ROLE_PAGES[me.user.role];
      return;
    }
  } catch (_err) {
    // Not logged in; stay on login page
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    errorBox.classList.add('hidden');
    errorBox.textContent = '';

    const email = emailInput.value.trim();
    const password = passwordInput.value;

    if (!email || !password) {
      errorBox.textContent = 'Please enter both email and password.';
      errorBox.classList.remove('hidden');
      return;
    }

    loginBtn.disabled = true;
    loginBtn.textContent = 'Signing in...';

    try {
      const data = await apiFetch('/api/auth/login', {
        method: 'POST',
        suppressAuthRedirect: true,
        body: JSON.stringify({ email, password })
      });
      window.location.href = data.redirectTo || ROLE_PAGES[data.user.role] || '/index.html';
    } catch (err) {
      errorBox.textContent = err.message || 'Invalid email or password.';
      errorBox.classList.remove('hidden');
      loginBtn.disabled = false;
      loginBtn.textContent = 'Sign In';
    }
  });
});
