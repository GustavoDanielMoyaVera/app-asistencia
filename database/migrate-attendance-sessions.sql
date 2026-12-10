USE app_asistencia;

-- Nueva capa de asistencia por sesión y por módulo.
-- No elimina ni modifica la tabla attendance histórica.

CREATE TABLE IF NOT EXISTS attendance_sessions (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  course_id INT UNSIGNED NOT NULL,
  session_date DATE NOT NULL,
  status ENUM('scheduled', 'attendance_open', 'in_progress', 'finished') NOT NULL DEFAULT 'scheduled',
  initial_attendance_closed BOOLEAN NOT NULL DEFAULT FALSE,
  topic VARCHAR(180) NULL,
  highlighted BOOLEAN NOT NULL DEFAULT FALSE,
  attendance_regime ENUM('normal', 'double', 'triple', 'custom') NOT NULL DEFAULT 'normal',
  regime_multiplier DECIMAL(5,2) NOT NULL DEFAULT 1.00,
  created_by INT UNSIGNED NOT NULL,
  opened_at DATETIME NULL,
  initial_attendance_closed_at DATETIME NULL,
  finished_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_course_session_day (course_id, session_date),
  CONSTRAINT fk_attendance_sessions_course FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE,
  CONSTRAINT fk_attendance_sessions_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS attendance_session_modules (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  session_id INT UNSIGNED NOT NULL,
  module_number TINYINT UNSIGNED NOT NULL,
  starts_at DATETIME NULL,
  ends_at DATETIME NULL,
  duration_minutes SMALLINT UNSIGNED NOT NULL DEFAULT 40,
  selected BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_session_module (session_id, module_number),
  CONSTRAINT fk_session_modules_session FOREIGN KEY (session_id) REFERENCES attendance_sessions(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS attendance_session_students (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  session_id INT UNSIGNED NOT NULL,
  student_id INT UNSIGNED NOT NULL,
  physical_status ENUM('pending', 'present', 'late', 'absent', 'excused') NOT NULL DEFAULT 'pending',
  entry_at DATETIME NULL,
  exit_at DATETIME NULL,
  computed_modules DECIMAL(5,2) NULL,
  exit_reason VARCHAR(120) NULL,
  notes VARCHAR(500) NULL,
  last_event_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_session_student (session_id, student_id),
  CONSTRAINT fk_session_students_session FOREIGN KEY (session_id) REFERENCES attendance_sessions(id) ON DELETE CASCADE,
  CONSTRAINT fk_session_students_student FOREIGN KEY (student_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS attendance_events (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  session_id INT UNSIGNED NOT NULL,
  module_id INT UNSIGNED NULL,
  student_id INT UNSIGNED NOT NULL,
  event_type ENUM('entry', 'duplicate_scan', 'early_exit', 'manual_adjustment', 'absence') NOT NULL,
  source ENUM('scanner', 'manual', 'camera', 'sync') NOT NULL DEFAULT 'manual',
  occurred_at DATETIME NOT NULL,
  computed_modules DECIMAL(5,2) NULL,
  reason VARCHAR(120) NULL,
  notes VARCHAR(500) NULL,
  client_event_id VARCHAR(80) NULL,
  recorded_by INT UNSIGNED NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_client_event (client_event_id),
  KEY idx_session_student_events (session_id, student_id, occurred_at),
  CONSTRAINT fk_attendance_events_session FOREIGN KEY (session_id) REFERENCES attendance_sessions(id) ON DELETE CASCADE,
  CONSTRAINT fk_attendance_events_module FOREIGN KEY (module_id) REFERENCES attendance_session_modules(id) ON DELETE SET NULL,
  CONSTRAINT fk_attendance_events_student FOREIGN KEY (student_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_attendance_events_recorder FOREIGN KEY (recorded_by) REFERENCES users(id) ON DELETE RESTRICT
);
