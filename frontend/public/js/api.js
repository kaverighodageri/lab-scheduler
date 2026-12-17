/**
 * Shared frontend API helper, auth guard, toast notifications, and confirmation modal
 */

const ROLE_PAGES = {
  COORDINATOR: '/coordinator.html',
  HOD: '/hod.html',
  FACULTY: '/faculty.html',
  LAB_INCHARGE: '/lab-incharge.html',
  STUDENT: '/student.html'
};

function escapeHtml(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function showToast(message, type = 'info') {
  const container = document.getElementById('toast-container');
  if (!container) return;

  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  toast.textContent = message;
  container.appendChild(toast);

  setTimeout(() => {
    toast.remove();
  }, 4200);
}

async function apiFetch(url, options = {}) {
  const { suppressAuthRedirect = false, ...fetchOpts } = options;
  const headers = {
    ...(fetchOpts.body ? { 'Content-Type': 'application/json' } : {}),
    ...(fetchOpts.headers || {})
  };

  const response = await fetch(url, {
    credentials: 'same-origin',
    ...fetchOpts,
    headers
  });

  let payload = null;
  try {
    payload = await response.json();
  } catch (_err) {
    payload = null;
  }

  if (response.status === 401 && !suppressAuthRedirect) {
    window.location.href = '/index.html';
    throw new Error('Authentication required');
  }

  if (!response.ok || !payload || !payload.success) {
    const err = new Error(
      (payload && payload.error && payload.error.message) ||
      `Request failed (${response.status})`
    );
    err.status = response.status;
    err.code = payload && payload.error ? payload.error.code : 'REQUEST_ERROR';
    err.details = payload && payload.error ? payload.error.details : null;
    throw err;
  }

  return payload.data;
}

function formatDateTime(value) {
  if (!value) return '-';
  const d = new Date(String(value).replace(' ', 'T'));
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleString();
}

function confirmAction(title, message) {
  return new Promise((resolve) => {
    const modal = document.getElementById('confirm-modal');
    const titleEl = document.getElementById('confirm-title');
    const msgEl = document.getElementById('confirm-message');
    const okBtn = document.getElementById('confirm-ok');
    const cancelBtn = document.getElementById('confirm-cancel');

    if (!modal || !okBtn || !cancelBtn) {
      resolve(window.confirm(message));
      return;
    }

    titleEl.textContent = title;
    msgEl.textContent = message;
    modal.classList.remove('hidden');

    function cleanup(result) {
      modal.classList.add('hidden');
      okBtn.removeEventListener('click', onOk);
      cancelBtn.removeEventListener('click', onCancel);
      resolve(result);
    }

    function onOk() { cleanup(true); }
    function onCancel() { cleanup(false); }

    okBtn.addEventListener('click', onOk);
    cancelBtn.addEventListener('click', onCancel);
  });
}

async function initDashboard({ expectedRoles, onReady }) {
  let user = null;
  try {
    const data = await apiFetch('/api/auth/me', { suppressAuthRedirect: true });
    user = data.user;
  } catch (_err) {
    window.location.href = '/index.html';
    return;
  }

  if (!user || !expectedRoles.includes(user.role)) {
    window.location.href = ROLE_PAGES[user && user.role] || '/index.html';
    return;
  }

  const userDisplay = document.getElementById('user-display');
  if (userDisplay) {
    const extra = user.batch_name ? ` (${user.batch_name})` : '';
    userDisplay.textContent = `${user.name}${extra} — ${user.role}`;
  }

  const logoutBtn = document.getElementById('logout-btn');
  if (logoutBtn) {
    logoutBtn.addEventListener('click', async () => {
      try {
        await apiFetch('/api/auth/logout', { method: 'POST', suppressAuthRedirect: true });
      } catch (_err) {
        // Ignore logout API errors and redirect to login
      }
      window.location.href = '/index.html';
    });
  }

  const navItems = document.querySelectorAll('.nav-item[data-section]');
  const sections = document.querySelectorAll('.panel-section');
  const pageTitle = document.getElementById('page-title');

  navItems.forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetId = btn.getAttribute('data-section');
      navItems.forEach((n) => n.classList.remove('active'));
      btn.classList.add('active');
      sections.forEach((sec) => {
        sec.classList.toggle('hidden', sec.id !== targetId);
      });
      if (pageTitle) {
        pageTitle.textContent = btn.textContent.trim();
      }
    });
  });

  if (onReady) {
    await onReady(user);
  }
}
