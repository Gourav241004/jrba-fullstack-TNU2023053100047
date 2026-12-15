const crypto = require('crypto');
const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const path = require('path');
const pool = require('./db');

const app = express();
const sessions = new Map();
const sessionDurationMs = 8 * 60 * 60 * 1000;
const sessionCookie = 'complaint_session';

app.use(cors({
  origin: (origin, callback) => {
    const isLocalOrigin = !origin || /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
    callback(null, isLocalOrigin);
  },
  credentials: true
}));
app.use(express.json());
app.use(express.static(path.join(__dirname, '..', 'Frontend')));

function setSessionCookie(res, token) {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  res.setHeader(
    'Set-Cookie',
    `${sessionCookie}=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${sessionDurationMs / 1000}${secure}`
  );
}

function clearSessionCookie(res) {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  res.setHeader(
    'Set-Cookie',
    `${sessionCookie}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secure}`
  );
}

function requireAuth(req, res, next) {
  const cookie = (req.headers.cookie || '')
    .split(';')
    .map(value => value.trim())
    .find(value => value.startsWith(`${sessionCookie}=`));
  const token = cookie && cookie.slice(sessionCookie.length + 1);
  const session = token && sessions.get(token);

  if (!session || session.expiresAt <= Date.now()) {
    if (token) sessions.delete(token);
    return res.status(401).json({ error: 'Please sign in to continue.' });
  }

  req.user = session.user;
  next();
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'You do not have permission to perform this action.' });
    }
    next();
  };
}

app.post('/api/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body || {};
    if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password) {
      return res.status(400).json({ error: 'Enter your email and password.' });
    }

    const [rows] = await pool.query(
      'SELECT id, name, email, role, room_number, password_hash FROM users WHERE email = ?',
      [email.trim()]
    );
    const account = rows[0];
    if (!account || !account.password_hash || !(await bcrypt.compare(password, account.password_hash))) {
      return res.status(401).json({
        error: 'Invalid email or password. If this account is new to sign-in, contact your administrator.'
      });
    }

    const user = {
      id: account.id,
      name: account.name,
      email: account.email,
      role: account.role,
      room_number: account.room_number
    };
    const token = crypto.randomBytes(32).toString('hex');
    sessions.set(token, { user, expiresAt: Date.now() + sessionDurationMs });
    setSessionCookie(res, token);
    res.json({ user });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/auth/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});

app.post('/api/auth/logout', requireAuth, (req, res) => {
  const cookie = (req.headers.cookie || '')
    .split(';')
    .map(value => value.trim())
    .find(value => value.startsWith(`${sessionCookie}=`));
  if (cookie) sessions.delete(cookie.slice(sessionCookie.length + 1));
  clearSessionCookie(res);
  res.json({ message: 'Signed out.' });
});

app.get('/api/users', requireAuth, requireRole('warden'), async (req, res) => {
  try {
    if (req.query.role !== 'technician') {
      return res.status(400).json({ error: 'Only technician accounts can be listed here.' });
    }
    const [rows] = await pool.query(
      'SELECT id, name, email, role, room_number FROM users WHERE role = ? ORDER BY name',
      ['technician']
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/complaints', requireAuth, async (req, res) => {
  try {
    const { status } = req.query;
    let sql = `
      SELECT c.*, s.name AS student_name, t.name AS technician_name
      FROM complaints c
      JOIN users s ON c.student_id = s.id
      LEFT JOIN users t ON c.technician_id = t.id
      WHERE 1=1
    `;
    const params = [];

    if (req.user.role === 'student') {
      sql += ' AND c.student_id = ?';
      params.push(req.user.id);
    } else if (req.user.role === 'technician') {
      sql += ' AND c.technician_id = ?';
      params.push(req.user.id);
    } else if (req.query.student_id) {
      sql += ' AND c.student_id = ?';
      params.push(req.query.student_id);
    }

    if (req.user.role === 'warden' && req.query.technician_id) {
      sql += ' AND c.technician_id = ?';
      params.push(req.query.technician_id);
    }
    if (status) {
      sql += ' AND c.status = ?';
      params.push(status);
    }

    sql += ' ORDER BY c.created_at DESC';
    const [rows] = await pool.query(sql, params);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/complaints', requireAuth, requireRole('student'), async (req, res) => {
  try {
    const { room_number, category, description } = req.body || {};
    if (!room_number || !category || !description) {
      return res.status(400).json({ error: 'All fields are required.' });
    }
    const [result] = await pool.query(
      'INSERT INTO complaints (student_id, room_number, category, description) VALUES (?, ?, ?, ?)',
      [req.user.id, room_number, category, description]
    );
    res.status(201).json({ id: result.insertId, message: 'Complaint raised successfully.' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.patch('/api/complaints/:id/assign', requireAuth, requireRole('warden'), async (req, res) => {
  try {
    const technicianId = Number(req.body && req.body.technician_id);
    if (!Number.isInteger(technicianId) || technicianId <= 0) {
      return res.status(400).json({ error: 'A valid technician_id is required.' });
    }

    const [technicians] = await pool.query(
      'SELECT id FROM users WHERE id = ? AND role = ?',
      [technicianId, 'technician']
    );
    if (!technicians.length) {
      return res.status(400).json({ error: 'Select a valid technician.' });
    }

    const [result] = await pool.query(
      'UPDATE complaints SET technician_id = ?, status = ? WHERE id = ? AND status <> ?',
      [technicianId, 'Assigned', req.params.id, 'Resolved']
    );
    if (!result.affectedRows) {
      const [complaints] = await pool.query(
        'SELECT id, status FROM complaints WHERE id = ?',
        [req.params.id]
      );
      if (!complaints.length) return res.status(404).json({ error: 'Complaint not found.' });
      if (complaints[0].status === 'Resolved') {
        return res.status(409).json({ error: 'Resolved complaints cannot be reassigned.' });
      }
    }

    res.json({ message: 'Technician assigned. Complaint status set to Assigned.' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.patch('/api/complaints/:id/status', requireAuth, requireRole('technician'), async (req, res) => {
  try {
    const { status, remarks } = req.body || {};
    const validStatuses = ['In Progress', 'Resolved'];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({ error: 'Choose In Progress or Resolved.' });
    }
    const [complaints] = await pool.query(
      'SELECT id, status FROM complaints WHERE id = ? AND technician_id = ?',
      [req.params.id, req.user.id]
    );
    if (!complaints.length) {
      return res.status(404).json({ error: 'Assigned complaint not found.' });
    }
    const currentStatus = complaints[0].status;
    if (currentStatus === 'Resolved') {
      return res.status(409).json({ error: 'Resolved complaints cannot be changed.' });
    }
    if (!['Assigned', 'In Progress'].includes(currentStatus)) {
      return res.status(409).json({ error: 'Only assigned complaints can be updated.' });
    }

    const [result] = await pool.query(
      'UPDATE complaints SET status = ?, remarks = ? WHERE id = ? AND technician_id = ? AND status = ?',
      [status, remarks || null, req.params.id, req.user.id, currentStatus]
    );
    if (!result.affectedRows) {
      const [currentComplaints] = await pool.query(
        'SELECT status FROM complaints WHERE id = ? AND technician_id = ?',
        [req.params.id, req.user.id]
      );
      if (!currentComplaints.length) {
        return res.status(404).json({ error: 'Assigned complaint not found.' });
      }
      if (currentComplaints[0].status === 'Resolved') {
        return res.status(409).json({ error: 'Resolved complaints cannot be changed.' });
      }
      if (currentComplaints[0].status !== currentStatus) {
        return res.status(409).json({ error: 'The complaint changed while you were editing. Refresh and try again.' });
      }
    }
    res.json({ message: 'Status updated.' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

const PORT = 5000;
app.listen(PORT, '0.0.0.0', () => console.log(`Server running on http://localhost:${PORT}`));
