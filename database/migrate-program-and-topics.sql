USE app_asistencia;

CREATE TABLE IF NOT EXISTS course_programs (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  course_id INT UNSIGNED NOT NULL UNIQUE,
  title VARCHAR(180) NOT NULL DEFAULT 'Programa de la materia',
  description TEXT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_course_programs_course FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS course_program_topics (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  program_id INT UNSIGNED NOT NULL,
  title VARCHAR(180) NOT NULL,
  position SMALLINT UNSIGNED NOT NULL DEFAULT 1,
  UNIQUE KEY uq_program_topic (program_id, title),
  CONSTRAINT fk_program_topics_program FOREIGN KEY (program_id) REFERENCES course_programs(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS attendance_session_topics (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  session_id INT UNSIGNED NOT NULL,
  title VARCHAR(180) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_session_topic (session_id, title),
  CONSTRAINT fk_session_topics_session FOREIGN KEY (session_id) REFERENCES attendance_sessions(id) ON DELETE CASCADE
);
