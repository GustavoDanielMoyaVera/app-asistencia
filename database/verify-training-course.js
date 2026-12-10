import { pool } from '../backend/db.js';

try {
  const [[course]] = await pool.query(`
    SELECT c.name, c.subject, c.year_level,
           COUNT(DISTINCT ct.teacher_id) AS teachers,
           COUNT(DISTINCT e.student_id) AS students
    FROM courses c
    LEFT JOIN course_teachers ct ON ct.course_id = c.id
    LEFT JOIN enrollments e ON e.course_id = c.id
    WHERE c.subject = 'Cátedra de Entrenamiento'
    GROUP BY c.id
  `);
  const [schedule] = await pool.query(`
    SELECT weekday, modules
    FROM course_schedules cs
    JOIN courses c ON c.id = cs.course_id
    WHERE c.subject = 'Cátedra de Entrenamiento'
    ORDER BY weekday
  `);
  console.log(JSON.stringify({ course, schedule }));
} finally {
  await pool.end();
}
