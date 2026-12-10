import bcrypt from 'bcryptjs';
import { pool } from '../backend/db.js';

const teacherEmail = 'docente.entrenamiento@facdef.local';
const teacherPassword = 'Entrenamiento2026!';
const studentPassword = 'AlumnoDemo2026!';

try {
  await pool.query('START TRANSACTION');

  const teacherHash = await bcrypt.hash(teacherPassword, 10);
  await pool.query(
    `INSERT INTO users (full_name, email, password_hash, role)
     VALUES (?, ?, ?, 'teacher')
     ON DUPLICATE KEY UPDATE full_name = VALUES(full_name), role = 'teacher'`,
    ['Docente de Entrenamiento', teacherEmail, teacherHash]
  );
  const [[teacher]] = await pool.query('SELECT id FROM users WHERE email = ?', [teacherEmail]);

  await pool.query(
    `INSERT INTO courses (name, subject, year_level, shift, teacher_id)
     VALUES (?, ?, ?, 'morning', ?)
     ON DUPLICATE KEY UPDATE teacher_id = VALUES(teacher_id)`,
    ['1.º A', 'Cátedra de Entrenamiento', 'Primer año', teacher.id]
  );
  const [[course]] = await pool.query(
    'SELECT id FROM courses WHERE name = ? AND subject = ?',
    ['1.º A', 'Cátedra de Entrenamiento']
  );

  const studentHash = await bcrypt.hash(studentPassword, 10);
  for (let index = 1; index <= 100; index += 1) {
    const number = String(index).padStart(3, '0');
    const email = `alumno${number}@facdef.local`;
    await pool.query(
      `INSERT INTO users (full_name, email, password_hash, role)
       VALUES (?, ?, ?, 'student')
       ON DUPLICATE KEY UPDATE full_name = VALUES(full_name)`,
      [`Alumno Demo ${number}`, email, studentHash]
    );
    const [[student]] = await pool.query('SELECT id FROM users WHERE email = ?', [email]);
    await pool.query(
      'INSERT IGNORE INTO enrollments (course_id, student_id) VALUES (?, ?)',
      [course.id, student.id]
    );
    const status = index <= 88 ? 'present' : index <= 95 ? 'absent' : index <= 98 ? 'late' : 'excused';
    await pool.query(
      `INSERT INTO attendance (course_id, student_id, attendance_date, status, recorded_by)
       VALUES (?, ?, CURRENT_DATE(), ?, ?)
       ON DUPLICATE KEY UPDATE status = VALUES(status), recorded_by = VALUES(recorded_by)`,
      [course.id, student.id, status, teacher.id]
    );
  }

  await pool.query('COMMIT');
  console.log(JSON.stringify({ course: '1.º A · Cátedra de Entrenamiento', students: 100, attendance: 'loaded' }));
} catch (error) {
  await pool.query('ROLLBACK');
  console.error(error.code || error.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
