const path = require('path');
const http = require('http');
require('dotenv').config({ path: path.resolve(__dirname, '.env') });
const express = require('express');

const FRONTEND_PORT = Number(process.env.FRONTEND_PORT || 3000);
const BACKEND_URL = process.env.BACKEND_URL || 'http://127.0.0.1:5000';
const parsedBackend = new URL(BACKEND_URL);

const ROLE_REDIRECTS = {
  COORDINATOR: '/coordinator.html',
  HOD: '/hod.html',
  FACULTY: '/faculty.html',
  LAB_INCHARGE: '/lab-incharge.html',
  STUDENT: '/student.html'
};
const PROTECTED_PAGES = new Set(Object.values(ROLE_REDIRECTS));

const app = express();

function fetchCurrentUser(cookieHeader) {
  return new Promise((resolve) => {
    const req = http.request(
      {
        hostname: parsedBackend.hostname,
        port: Number(parsedBackend.port || 5000),
        path: '/api/auth/me',
        method: 'GET',
        headers: cookieHeader ? { Cookie: cookieHeader } : {}
      },
      (res) => {
        let body = '';
        res.on('data', (chunk) => {
          body += chunk;
        });
        res.on('end', () => {
          if (res.statusCode !== 200) {
            resolve(null);
            return;
          }
          try {
            const parsed = JSON.parse(body);
            resolve(parsed && parsed.success && parsed.data ? parsed.data.user : null);
          } catch (_err) {
            resolve(null);
          }
        });
      }
    );
    req.on('error', () => resolve(null));
    req.end();
  });
}

// Proxy /api/* requests to the backend server (preserves httpOnly cookies)
app.use('/api', (req, res) => {
  const headers = {
    ...req.headers,
    host: parsedBackend.host
  };

  const proxyReq = http.request(
    {
      hostname: parsedBackend.hostname,
      port: Number(parsedBackend.port || 5000),
      path: req.originalUrl,
      method: req.method,
      headers
    },
    (proxyRes) => {
      res.writeHead(proxyRes.statusCode || 500, proxyRes.headers);
      proxyRes.pipe(res, { end: true });
    }
  );

  proxyReq.on('error', () => {
    if (!res.headersSent) {
      res.status(502).json({
        success: false,
        data: null,
        error: {
          code: 'BACKEND_UNAVAILABLE',
          message: `Backend server is not reachable at ${BACKEND_URL}. Start it with: cd backend && npm start`,
          details: null
        }
      });
    }
  });

  req.pipe(proxyReq, { end: true });
});

// Guard role dashboard HTML pages so unauthenticated users only see the login page
app.use(async (req, res, next) => {
  if (req.method === 'GET' && PROTECTED_PAGES.has(req.path)) {
    const user = await fetchCurrentUser(req.headers.cookie);
    if (!user) {
      return res.redirect('/index.html');
    }
    const expectedPage = ROLE_REDIRECTS[user.role];
    if (expectedPage && req.path !== expectedPage) {
      return res.redirect(expectedPage);
    }
  }
  return next();
});

app.use(express.static(path.resolve(__dirname, 'public')));

app.listen(FRONTEND_PORT, () => {
  console.log(`Frontend running at http://localhost:${FRONTEND_PORT} (proxying /api -> ${BACKEND_URL})`);
});
