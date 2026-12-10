import bcrypt from 'bcryptjs';
import { pool } from '../backend/db.js';

const teachers = [
  ['Sergio Walde', 'sergio.walde@facdef.local'],
  ['Miguel Daez', 'miguel.daez@facdef.local'],
  ['Alberto Merglate', 'alberto.merglate@facdef.local']
];

try {
  await pool.query('START TRANSACTION');
  const passwordHash = await bcrypt.hash('Entrenamiento2026!', 10);
  const teacherIds = [];

  for (const [name, email] of teachers) {
    await pool.query(
      `INSERT INTO users (full_name, email, password_hash, role)
       VALUES (?, ?, ?, 'teacher')
       ON DUPLICATE KEY UPDATE full_name = VALUES(full_name), role = 'teacher'`,
      [name, email, passwordHash]
    );
    const [[teacher]] = await pool.query('SELECT id FROM users WHERE email = ?', [email]);
    teacherIds.push(teacher.id);
  }

  const [[course]] = await pool.query(
    "SELECT id FROM courses WHERE subject = 'Cátedra de Entrenamiento' LIMIT 1"
  );
  if (!course) throw new Error('No existe el curso de Entrenamiento para actualizar.');

  await pool.query(
    "UPDATE courses SET name = 'Única comisión', year_level = 'Cuarto año', teacher_id = ? WHERE id = ?",
    [teacherIds[0], course.id]
  );
  await pool.query('DELETE FROM course_teachers WHERE course_id = ?', [course.id]);
  for (const teacherId of teacherIds) {
    await pool.query('INSERT INTO course_teachers (course_id, teacher_id) VALUES (?, ?)', [course.id, teacherId]);
  }
  await pool.query('DELETE FROM course_schedules WHERE course_id = ?', [course.id]);
  await pool.query('INSERT INTO course_schedules (course_id, weekday, modules) VALUES (?, 1, 1), (?, 5, 2)', [course.id, course.id]);
  await pool.query('COMMIT');
  console.log(JSON.stringify({ course: 'Única comisión · Cuarto año', teachers: teachers.length, schedule: ['lunes: 1 módulo', 'viernes: 2 módulos'] }));
} catch (error) {
  await pool.query('ROLLBACK');
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
