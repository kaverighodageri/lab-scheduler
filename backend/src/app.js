const express = require('express');
const cookieParser = require('cookie-parser');

const errorMiddleware = require('./middleware/errorMiddleware');
const { sendError } = require('./engines/e4/responseHelper');

const { router: authRoutes } = require('./routes/authRoutes');
const userRoutes = require('./routes/userRoutes');
const masterDataRoutes = require('./routes/masterDataRoutes');
const availabilityRoutes = require('./routes/availabilityRoutes');
const settingsRoutes = require('./routes/settingsRoutes');
const timetableRoutes = require('./routes/timetableRoutes');
const reportRoutes = require('./routes/reportRoutes');

const app = express();

app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());

// API Routes (E4 REST endpoints)
app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api', masterDataRoutes);
app.use('/api/availability', availabilityRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/timetables', timetableRoutes);
app.use('/api', reportRoutes);

// 404 for unknown API routes
app.use('/api', (_req, res) => {
  return sendError(res, 404, 'NOT_FOUND', 'API endpoint not found');
});

app.use(errorMiddleware);

module.exports = app;
