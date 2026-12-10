USE app_asistencia;

CREATE TABLE IF NOT EXISTS session_materials (
  session_id INT UNSIGNED NOT NULL,
  material_id INT UNSIGNED NOT NULL,
  assigned_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (session_id, material_id),
  CONSTRAINT fk_session_materials_session FOREIGN KEY (session_id) REFERENCES attendance_sessions(id) ON DELETE CASCADE,
  CONSTRAINT fk_session_materials_material FOREIGN KEY (material_id) REFERENCES materials(id) ON DELETE CASCADE
);

CREATE INDEX idx_session_materials_material ON session_materials(material_id);
