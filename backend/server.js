import express from 'express';
import cors from 'cors';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import path from 'node:path';
import fs from 'node:fs/promises';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import 'dotenv/config';
import { checkDatabase, pool } from './db.js';

const app = express();
const port = Number(process.env.PORT || 3001);
const projectRoot = path.dirname(fileURLToPath(import.meta.url));
const uploadsRoot = path.join(projectRoot, '..', 'uploads');

app.use(cors());
app.use(express.json({ limit: '20mb' }));
app.use(express.static(projectRoot + '/..'));
app.use('/uploads', express.static(uploadsRoot));

function createToken(user) {
  return jwt.sign(
    { sub: user.id, role: user.role, name: user.full_name },
    process.env.JWT_SECRET,
    { expiresIn: '8h' }
  );
}

function requireAuth(request, response, next) {
  const authorization = request.headers.authorization || '';
  const token = authorization.startsWith('Bearer ') ? authorization.slice(7) : null;
  if (!token) return response.status(401).json({ error: 'Sesión requerida.' });
  try {
    request.user = jwt.verify(token, process.env.JWT_SECRET);
    next();
  } catch {
    response.status(401).json({ error: 'Sesión vencida o inválida.' });
  }
}

app.post('/api/auth/login', async (request, response) => {
  const { email, password } = request.body || {};
  if (!email || !password) {
    return response.status(400).json({ error: 'El correo y la contraseña son obligatorios.' });
  }

  try {
    const [users] = await pool.query(
      'SELECT id, full_name, email, password_hash, role FROM users WHERE email = ? AND active = TRUE LIMIT 1',
      [email.trim().toLowerCase()]
    );
    const user = users[0];
    if (!user || !(await bcrypt.compare(password, user.password_hash))) {
      return response.status(401).json({ error: 'Correo o contraseña incorrectos.' });
    }

    response.json({
      token: createToken(user),
      user: { id: user.id, fullName: user.full_name, email: user.email, role: user.role }
    });
  } catch {
    response.status(500).json({ error: 'No se pudo iniciar sesión.' });
  }
});

app.get('/api/me', requireAuth, async (request, response) => {
  const [users] = await pool.query(
    'SELECT id, full_name, email, role FROM users WHERE id = ? AND active = TRUE LIMIT 1',
    [request.user.sub]
  );
  if (!users[0]) return response.status(404).json({ error: 'Usuario no encontrado.' });
  response.json(users[0]);
});

app.get('/api/health', async (_request, response) => {
  try {
    await checkDatabase();
    response.json({ ok: true, database: 'connected' });
  } catch {
    response.status(503).json({ ok: false, database: 'disconnected' });
  }
});

app.get('/api/dashboard', requireAuth, async (_request, response) => {
  try {
    const [[summary]] = await pool.query(`
      SELECT c.id, c.subject, c.name, c.year_level,
             COUNT(DISTINCT e.student_id) AS students,
             COUNT(DISTINCT a.student_id) AS recorded,
             COUNT(DISTINCT CASE WHEN a.status = 'present' THEN a.student_id END) AS present,
             COUNT(DISTINCT CASE WHEN a.status = 'absent' THEN a.student_id END) AS absent,
             COUNT(DISTINCT CASE WHEN a.status = 'late' THEN a.student_id END) AS late,
             COUNT(DISTINCT CASE WHEN a.status = 'excused' THEN a.student_id END) AS excused
      FROM courses c
      LEFT JOIN enrollments e ON e.course_id = c.id
      LEFT JOIN attendance a ON a.course_id = c.id AND a.attendance_date = CURRENT_DATE()
      WHERE c.subject = 'Cátedra de Entrenamiento' AND c.active = TRUE
      GROUP BY c.id
      LIMIT 1
    `);
    const [[schedule]] = await pool.query(`
      SELECT COALESCE(SUM(modules), 0) AS weekly_modules
      FROM course_schedules
      WHERE course_id = ?
    `, [summary?.id || 0]);
    const recorded = Number(summary?.recorded || 0);
    response.json({
      course: summary || null,
      weeklyModules: Number(schedule?.weekly_modules || 0),
      attendancePercent: recorded ? Math.round((Number(summary.present) / recorded) * 1000) / 10 : 0
    });
  } catch {
    response.status(500).json({ error: 'No se pudo cargar el resumen.' });
  }
});

app.get('/api/courses', async (_request, response) => {
  try {
    const [courses] = await pool.query(`
      SELECT c.id, c.name, c.subject, c.year_level, c.shift,
             u.full_name AS teacher_name,
             COALESCE((SELECT modules FROM course_schedules cs WHERE cs.course_id = c.id AND cs.weekday = 1), 0) AS monday_modules,
             COALESCE((SELECT modules FROM course_schedules cs WHERE cs.course_id = c.id AND cs.weekday = 5), 0) AS friday_modules
      FROM courses c
      LEFT JOIN users u ON u.id = c.teacher_id
      WHERE c.active = TRUE
      ORDER BY c.year_level, c.name
    `);
    response.json(courses);
  } catch {
    response.status(500).json({ error: 'No se pudieron cargar los cursos.' });
  }
});

app.get('/api/students/:studentId/course-history', requireAuth, async (request, response) => {
  const { courseId } = request.query;
  if (!courseId) return response.status(400).json({ error: 'La cátedra es obligatoria.' });
  try {
    const [history] = await pool.query(`
      SELECT s.id AS session_id, s.session_date, s.status AS session_status, s.topic,
             COALESCE(ss.physical_status, 'absent') AS attendance_status,
             COALESCE(ss.computed_modules, 0) AS computed_modules,
             ss.entry_at, ss.exit_at
      FROM attendance_sessions s
      LEFT JOIN attendance_session_students ss ON ss.session_id = s.id AND ss.student_id = ?
      WHERE s.course_id = ?
      ORDER BY s.session_date DESC, s.id DESC
    `, [request.params.studentId, courseId]);
    response.json(history);
  } catch (error) {
    response.status(error?.code === 'ER_NO_SUCH_TABLE' ? 503 : 500).json({ error: error?.code === 'ER_NO_SUCH_TABLE' ? 'Primero hay que aplicar la migración de sesiones.' : 'No se pudo cargar el historial del alumno.' });
  }
});

app.get('/api/courses/:courseId/students', requireAuth, async (request, response) => {
  try {
    const [students] = await pool.query(`
      SELECT u.id, u.full_name, u.email,
             SUBSTRING(SUBSTRING_INDEX(u.email, '@', 1), 7) AS student_code,
             COALESCE(ROUND(100 * SUM(CASE WHEN a.status = 'present' THEN 1 ELSE 0 END) / NULLIF(COUNT(a.id), 0), 1), 100) AS attendance_percent
      FROM enrollments e
      INNER JOIN users u ON u.id = e.student_id
      LEFT JOIN attendance a ON a.course_id = e.course_id AND a.student_id = u.id
      WHERE e.course_id = ? AND u.active = TRUE
      GROUP BY u.id, u.full_name, u.email
      ORDER BY u.id
    `, [request.params.courseId]);
    response.json(students);
  } catch {
    response.status(500).json({ error: 'No se pudieron cargar los alumnos.' });
  }
});

app.get('/api/courses/:courseId/materials', requireAuth, async (request, response) => {
  try {
    const [materials] = await pool.query('SELECT id, course_id, title, description, file_url, published_at FROM materials WHERE course_id = ? ORDER BY published_at DESC, title', [request.params.courseId]);
    response.json(materials);
  } catch {
    response.status(500).json({ error: 'No se pudieron cargar los materiales.' });
  }
});

app.get('/api/courses/:courseId/program', requireAuth, async (request, response) => {
  try {
    const [[program]] = await pool.query('SELECT id, course_id, title, description FROM course_programs WHERE course_id = ?', [request.params.courseId]);
    if (!program) return response.json({ program: null, topics: [] });
    let topics;
    try {
      [topics] = await pool.query('SELECT id, title, position, unit_number, unit_title, parent_topic_id FROM course_program_topics WHERE program_id = ? ORDER BY unit_number, position, id', [program.id]);
    } catch (error) {
      if (error?.code !== 'ER_BAD_FIELD_ERROR') throw error;
      [topics] = await pool.query('SELECT id, title, position FROM course_program_topics WHERE program_id = ? ORDER BY position, id', [program.id]);
      topics = topics.map((topic) => ({ ...topic, unit_number: 1, unit_title: 'Unidad 1', parent_topic_id: null }));
    }
    response.json({ program, topics });
  } catch (error) {
    response.status(error?.code === 'ER_NO_SUCH_TABLE' ? 503 : 500).json({ error: error?.code === 'ER_NO_SUCH_TABLE' ? 'Primero hay que aplicar la migración del programa.' : 'No se pudo cargar el programa.' });
  }
});

app.post('/api/courses/:courseId/program', requireAuth, async (request, response) => {
  const { title = 'Programa de la materia', description = '', topics = [] } = request.body || {};
  const cleanTopics = (Array.isArray(topics) ? topics : []).map((item) => typeof item === 'string' ? { title: item.trim(), unitNumber: 1, unitTitle: 'Unidad 1' } : item).filter((item) => String(item.title || '').trim());
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    await connection.query('INSERT INTO course_programs (course_id, title, description) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE title = VALUES(title), description = VALUES(description)', [request.params.courseId, title.trim() || 'Programa de la materia', description.trim() || null]);
    const [[program]] = await connection.query('SELECT id FROM course_programs WHERE course_id = ?', [request.params.courseId]);
    await connection.query('DELETE FROM course_program_topics WHERE program_id = ?', [program.id]);
    for (const [index, topic] of cleanTopics.entries()) await connection.query('INSERT INTO course_program_topics (program_id, title, position, unit_number, unit_title, parent_topic_id) VALUES (?, ?, ?, ?, ?, ?)', [program.id, String(topic.title).trim(), index + 1, Number(topic.unitNumber || 1), String(topic.unitTitle || `Unidad ${topic.unitNumber || 1}`).trim(), topic.parentTopicId || null]);
    await connection.commit();
    response.json({ ok: true, topics: cleanTopics });
  } catch (error) {
    await connection.rollback();
    response.status(error?.code === 'ER_NO_SUCH_TABLE' ? 503 : 500).json({ error: error?.code === 'ER_NO_SUCH_TABLE' ? 'Primero hay que aplicar la migración del programa.' : 'No se pudo guardar el programa.' });
  } finally { connection.release(); }
});

app.post('/api/materials', requireAuth, async (request, response) => {
  const { courseId, title, description = null, fileName = null, fileData = null, mimeType = null } = request.body || {};
  if (!courseId || !title) return response.status(400).json({ error: 'La cátedra y el título del material son obligatorios.' });
  try {
    let fileUrl = null;
    if (fileData) {
      const match = String(fileData).match(/^data:[^;]+;base64,(.+)$/);
      if (!match) return response.status(400).json({ error: 'El archivo no tiene un formato válido.' });
      await fs.mkdir(uploadsRoot, { recursive: true });
      const safeName = String(fileName || 'material').replace(/[^a-zA-Z0-9._-]/g, '_');
      const storedName = `${crypto.randomUUID()}-${safeName}`;
      await fs.writeFile(path.join(uploadsRoot, storedName), Buffer.from(match[1], 'base64'));
      fileUrl = `/uploads/${storedName}`;
    }
    const [result] = await pool.query('INSERT INTO materials (course_id, title, description, file_url) VALUES (?, ?, ?, ?)', [courseId, title, description, fileUrl]);
    response.status(201).json({ id: result.insertId, courseId: Number(courseId), title, description, fileUrl });
  } catch {
    response.status(500).json({ error: 'No se pudo guardar el material.' });
  }
});

app.get('/api/attendance-sessions/:sessionId/materials', requireAuth, async (request, response) => {
  try {
    const [materials] = await pool.query(`
      SELECT m.id, m.course_id, m.title, m.description, m.file_url, m.published_at
      FROM session_materials sm
      INNER JOIN materials m ON m.id = sm.material_id
      WHERE sm.session_id = ? ORDER BY m.title
    `, [request.params.sessionId]);
    response.json(materials);
  } catch (error) {
    response.status(error?.code === 'ER_NO_SUCH_TABLE' ? 503 : 500).json({ error: error?.code === 'ER_NO_SUCH_TABLE' ? 'Primero hay que aplicar la migración de materiales por sesión.' : 'No se pudieron cargar los materiales de la sesión.' });
  }
});

app.post('/api/attendance-sessions/:sessionId/materials', requireAuth, async (request, response) => {
  const { materialId } = request.body || {};
  if (!materialId) return response.status(400).json({ error: 'El material es obligatorio.' });
  try {
    await pool.query('INSERT IGNORE INTO session_materials (session_id, material_id) VALUES (?, ?)', [request.params.sessionId, materialId]);
    response.status(201).json({ ok: true });
  } catch (error) {
    response.status(error?.code === 'ER_NO_SUCH_TABLE' ? 503 : 500).json({ error: error?.code === 'ER_NO_SUCH_TABLE' ? 'Primero hay que aplicar la migración de materiales por sesión.' : 'No se pudo asociar el material.' });
  }
});

app.post('/api/attendance-sessions', requireAuth, async (request, response) => {
  const { courseId, sessionDate = null, modules = 1, topic = null, highlighted = false, attendanceRegime = 'normal' } = request.body || {};
  const moduleCount = Math.max(1, Math.min(6, Number(modules) || 1));
  if (!courseId) return response.status(400).json({ error: 'La cátedra es obligatoria.' });
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [result] = await connection.query(`
      INSERT INTO attendance_sessions (course_id, session_date, status, topic, highlighted, attendance_regime, created_by)
      VALUES (?, COALESCE(?, CURRENT_DATE()), 'scheduled', ?, ?, ?, ?)
      ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id), topic = COALESCE(VALUES(topic), topic), highlighted = VALUES(highlighted), attendance_regime = VALUES(attendance_regime)
    `, [courseId, sessionDate, topic, Boolean(highlighted), attendanceRegime, request.user.sub]);
    const sessionId = result.insertId;
    for (let moduleNumber = 1; moduleNumber <= moduleCount; moduleNumber += 1) {
      await connection.query(`
        INSERT INTO attendance_session_modules (session_id, module_number)
        VALUES (?, ?)
        ON DUPLICATE KEY UPDATE selected = TRUE
      `, [sessionId, moduleNumber]);
    }
    await connection.commit();
    response.status(201).json({ ok: true, sessionId });
  } catch (error) {
    await connection.rollback();
    const missingTables = error?.code === 'ER_NO_SUCH_TABLE';
    response.status(missingTables ? 503 : 500).json({ error: missingTables ? 'Primero hay que aplicar la migración de sesiones de asistencia.' : 'No se pudo crear la sesión.' });
  } finally {
    connection.release();
  }
});

app.get('/api/attendance-sessions/:sessionId', requireAuth, async (request, response) => {
  try {
    const [[session]] = await pool.query(`
      SELECT s.*, c.subject, c.name AS course_name, c.year_level
      FROM attendance_sessions s
      INNER JOIN courses c ON c.id = s.course_id
      WHERE s.id = ?
    `, [request.params.sessionId]);
    if (!session) return response.status(404).json({ error: 'Sesión no encontrada.' });
    const [modules] = await pool.query('SELECT * FROM attendance_session_modules WHERE session_id = ? ORDER BY module_number', [request.params.sessionId]);
    const [students] = await pool.query(`
      SELECT ss.*, u.full_name, u.email
      FROM attendance_session_students ss
      INNER JOIN users u ON u.id = ss.student_id
      WHERE ss.session_id = ?
      ORDER BY u.full_name
    `, [request.params.sessionId]);
    let topics;
    try {
      [topics] = await pool.query('SELECT id, title, program_topic_id FROM attendance_session_topics WHERE session_id = ? ORDER BY id', [request.params.sessionId]);
    } catch (error) {
      if (error?.code !== 'ER_BAD_FIELD_ERROR') throw error;
      [topics] = await pool.query('SELECT id, title FROM attendance_session_topics WHERE session_id = ? ORDER BY id', [request.params.sessionId]);
      topics = topics.map((topic) => ({ ...topic, program_topic_id: null }));
    }
    response.json({ session, modules, students, topics });
  } catch (error) {
    response.status(error?.code === 'ER_NO_SUCH_TABLE' ? 503 : 500).json({ error: error?.code === 'ER_NO_SUCH_TABLE' ? 'Primero hay que aplicar la migración de sesiones de asistencia.' : 'No se pudo cargar la sesión.' });
  }
});

app.post('/api/attendance-sessions/:sessionId/status', requireAuth, async (request, response) => {
  const { status, topic = null } = request.body || {};
  const validStatuses = ['scheduled', 'attendance_open', 'in_progress', 'finished'];
  if (!validStatuses.includes(status)) return response.status(400).json({ error: 'Estado de sesión inválido.' });
  try {
    await pool.query(`
      UPDATE attendance_sessions
      SET status = ?,
          topic = COALESCE(?, topic),
          initial_attendance_closed = IF(? = 'attendance_open', FALSE, IF(? IN ('in_progress', 'finished'), TRUE, initial_attendance_closed)),
          opened_at = IF(? = 'attendance_open' AND opened_at IS NULL, NOW(), opened_at),
          initial_attendance_closed_at = IF(? IN ('in_progress', 'finished') AND initial_attendance_closed_at IS NULL, NOW(), initial_attendance_closed_at),
          finished_at = IF(? = 'finished', NOW(), finished_at)
      WHERE id = ?
    `, [status, topic, status, status, status, status, status, request.params.sessionId]);
    response.json({ ok: true, status });
  } catch (error) {
    response.status(error?.code === 'ER_NO_SUCH_TABLE' ? 503 : 500).json({ error: error?.code === 'ER_NO_SUCH_TABLE' ? 'Primero hay que aplicar la migración de sesiones de asistencia.' : 'No se pudo actualizar la sesión.' });
  }
});

app.post('/api/attendance-sessions/:sessionId/topics', requireAuth, async (request, response) => {
  const title = String(request.body?.title || '').trim();
  const programTopicId = request.body?.programTopicId || null;
  if (!title) return response.status(400).json({ error: 'El tema es obligatorio.' });
  try {
    let result;
    try {
      [result] = await pool.query('INSERT INTO attendance_session_topics (session_id, title, program_topic_id) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id), program_topic_id = VALUES(program_topic_id)', [request.params.sessionId, title, programTopicId]);
    } catch (error) {
      if (error?.code !== 'ER_BAD_FIELD_ERROR') throw error;
      [result] = await pool.query('INSERT INTO attendance_session_topics (session_id, title) VALUES (?, ?) ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id)', [request.params.sessionId, title]);
    }
    response.status(201).json({ id: result.insertId, title });
  } catch (error) { response.status(error?.code === 'ER_NO_SUCH_TABLE' ? 503 : 500).json({ error: 'No se pudo guardar el tema.' }); }
});

app.post('/api/attendance-sessions/:sessionId/events', requireAuth, async (request, response) => {
  const { studentId, moduleId = null, eventType, source = 'manual', occurredAt = null, physicalStatus = null, computedModules = null, reason = null, notes = null, clientEventId = null } = request.body || {};
  const validEvents = ['entry', 'duplicate_scan', 'early_exit', 'manual_adjustment', 'absence'];
  const validSources = ['scanner', 'manual', 'camera', 'sync'];
  if (!studentId || !validEvents.includes(eventType) || !validSources.includes(source)) return response.status(400).json({ error: 'Alumno, tipo de evento y origen son obligatorios.' });
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    await connection.query(`
      INSERT INTO attendance_events (session_id, module_id, student_id, event_type, source, occurred_at, computed_modules, reason, notes, client_event_id, recorded_by)
      VALUES (?, ?, ?, ?, ?, COALESCE(?, NOW()), ?, ?, ?, ?, ?)
    `, [request.params.sessionId, moduleId, studentId, eventType, source, occurredAt, computedModules, reason, notes, clientEventId, request.user.sub]);
    const status = physicalStatus || (eventType === 'early_exit' ? 'present' : eventType === 'absence' ? 'absent' : 'present');
    await connection.query(`
      INSERT INTO attendance_session_students (session_id, student_id, physical_status, entry_at, exit_at, computed_modules, exit_reason, notes, last_event_at)
      VALUES (?, ?, ?, IF(? IN ('entry', 'manual_adjustment'), COALESCE(?, NOW()), NULL), IF(? = 'early_exit', COALESCE(?, NOW()), NULL), ?, ?, ?, COALESCE(?, NOW()))
      ON DUPLICATE KEY UPDATE
        physical_status = VALUES(physical_status),
        entry_at = COALESCE(VALUES(entry_at), entry_at),
        exit_at = COALESCE(VALUES(exit_at), exit_at),
        computed_modules = COALESCE(VALUES(computed_modules), computed_modules),
        exit_reason = COALESCE(VALUES(exit_reason), exit_reason),
        notes = COALESCE(VALUES(notes), notes),
        last_event_at = VALUES(last_event_at)
    `, [request.params.sessionId, studentId, status, eventType, occurredAt, eventType, occurredAt, computedModules, reason, notes, occurredAt]);
    await connection.commit();
    response.status(201).json({ ok: true });
  } catch (error) {
    await connection.rollback();
    response.status(error?.code === 'ER_NO_SUCH_TABLE' ? 503 : 500).json({ error: error?.code === 'ER_NO_SUCH_TABLE' ? 'Primero hay que aplicar la migración de sesiones de asistencia.' : 'No se pudo registrar el evento.' });
  } finally {
    connection.release();
  }
});

app.delete('/api/attendance-sessions/:sessionId/students/:studentId', requireAuth, async (request, response) => {
  const { sessionId, studentId } = request.params;
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    await connection.query('DELETE FROM attendance_events WHERE session_id = ? AND student_id = ?', [sessionId, studentId]);
    await connection.query('DELETE FROM attendance_session_students WHERE session_id = ? AND student_id = ?', [sessionId, studentId]);
    const [[session]] = await connection.query('SELECT course_id FROM attendance_sessions WHERE id = ?', [sessionId]);
    if (session) await connection.query('DELETE FROM attendance WHERE course_id = ? AND student_id = ? AND attendance_date = CURRENT_DATE()', [session.course_id, studentId]);
    await connection.commit();
    response.json({ ok: true });
  } catch (error) {
    await connection.rollback();
    response.status(error?.code === 'ER_NO_SUCH_TABLE' ? 503 : 500).json({ error: error?.code === 'ER_NO_SUCH_TABLE' ? 'Primero hay que aplicar la migración de sesiones de asistencia.' : 'No se pudo borrar el registro.' });
  } finally {
    connection.release();
  }
});

app.get('/api/attendance/today', requireAuth, async (request, response) => {
  try {
    const [records] = await pool.query(`
      SELECT a.id, a.course_id, a.student_id, a.attendance_date, a.status, a.notes,
             u.full_name AS student_name, c.name AS course_name
      FROM attendance a
      INNER JOIN users u ON u.id = a.student_id
      INNER JOIN courses c ON c.id = a.course_id
      WHERE a.attendance_date = CURRENT_DATE()
      ORDER BY c.name, u.full_name
    `);
    response.json(records);
  } catch {
    response.status(500).json({ error: 'No se pudo cargar la asistencia.' });
  }
});

app.post('/api/attendance', requireAuth, async (request, response) => {
  const { courseId, studentId, status, notes = null } = request.body || {};
  const validStatuses = ['present', 'absent', 'late', 'excused'];
  if (!courseId || !studentId || !validStatuses.includes(status)) {
    return response.status(400).json({ error: 'Curso, alumno y estado son obligatorios.' });
  }
  try {
    await pool.query(`
      INSERT INTO attendance (course_id, student_id, attendance_date, status, notes, recorded_by)
      VALUES (?, ?, CURRENT_DATE(), ?, ?, ?)
      ON DUPLICATE KEY UPDATE status = VALUES(status), notes = VALUES(notes), recorded_by = VALUES(recorded_by)
    `, [courseId, studentId, status, notes, request.user.sub]);
    response.status(201).json({ ok: true });
  } catch {
    response.status(500).json({ error: 'No se pudo guardar la asistencia.' });
  }
});

app.listen(port, () => {
  console.log(`API de App Asistencia disponible en http://localhost:${port}`);
});
