USE app_asistencia;

CREATE TABLE IF NOT EXISTS course_teachers (
  course_id INT UNSIGNED NOT NULL,
  teacher_id INT UNSIGNED NOT NULL,
  PRIMARY KEY (course_id, teacher_id),
  CONSTRAINT fk_course_teachers_course FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE,
  CONSTRAINT fk_course_teachers_teacher FOREIGN KEY (teacher_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS course_schedules (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  course_id INT UNSIGNED NOT NULL,
  weekday TINYINT UNSIGNED NOT NULL,
  modules TINYINT UNSIGNED NOT NULL,
  UNIQUE KEY uq_course_weekday (course_id, weekday),
  CONSTRAINT fk_course_schedules_course FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE
);
