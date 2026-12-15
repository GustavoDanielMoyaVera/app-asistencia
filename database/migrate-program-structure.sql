USE app_asistencia;

SET @has_program_index = (SELECT COUNT(*) FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'course_program_topics' AND INDEX_NAME = 'idx_program_topics_program');
SET @sql = IF(@has_program_index = 0, 'ALTER TABLE course_program_topics ADD INDEX idx_program_topics_program (program_id)', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has_unique_topic = (SELECT COUNT(*) FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'course_program_topics' AND INDEX_NAME = 'uq_program_topic');
SET @sql = IF(@has_unique_topic = 0, 'SELECT 1', 'ALTER TABLE course_program_topics DROP INDEX uq_program_topic');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has_unit_number = (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'course_program_topics' AND COLUMN_NAME = 'unit_number');
SET @sql = IF(@has_unit_number = 0, 'ALTER TABLE course_program_topics ADD COLUMN unit_number SMALLINT UNSIGNED NOT NULL DEFAULT 1 AFTER title', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has_unit_title = (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'course_program_topics' AND COLUMN_NAME = 'unit_title');
SET @sql = IF(@has_unit_title = 0, 'ALTER TABLE course_program_topics ADD COLUMN unit_title VARCHAR(180) NOT NULL DEFAULT ''Unidad 1'' AFTER unit_number', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has_parent = (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'course_program_topics' AND COLUMN_NAME = 'parent_topic_id');
SET @sql = IF(@has_parent = 0, 'ALTER TABLE course_program_topics ADD COLUMN parent_topic_id INT UNSIGNED NULL AFTER unit_title', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has_program_topic = (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'attendance_session_topics' AND COLUMN_NAME = 'program_topic_id');
SET @sql = IF(@has_program_topic = 0, 'ALTER TABLE attendance_session_topics ADD COLUMN program_topic_id INT UNSIGNED NULL AFTER title', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

CREATE TABLE IF NOT EXISTS course_academic_rules (
  course_id INT UNSIGNED PRIMARY KEY,
  promotion_attendance DECIMAL(5,2) NOT NULL DEFAULT 90.00,
  regular_attendance DECIMAL(5,2) NOT NULL DEFAULT 75.00,
  prerequisite_name VARCHAR(160) NULL,
  promotion_prerequisite_deadline VARCHAR(120) NULL,
  regular_prerequisite_deadline VARCHAR(120) NULL,
  promotion_requirements TEXT NULL,
  regular_requirements TEXT NULL,
  CONSTRAINT fk_academic_rules_course FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE
);
