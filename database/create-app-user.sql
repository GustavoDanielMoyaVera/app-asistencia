-- Ejecutar conectado como root en MySQL.
-- Reemplazar SOLO el valor entre comillas por una clave nueva y segura.
CREATE USER IF NOT EXISTS 'app_asistencia'@'localhost'
  IDENTIFIED BY 'CAMBIAR_POR_UNA_CLAVE_SEGURA';

GRANT SELECT, INSERT, UPDATE, DELETE
  ON app_asistencia.*
  TO 'app_asistencia'@'localhost';

FLUSH PRIVILEGES;
