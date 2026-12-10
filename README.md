# App Asistencia FACDEF

Primera versión navegable del panel institucional de asistencia.

## Estado actual

- Interfaz responsive con estética FACDEF.
- Escudo institucional incorporado.
- Panel principal con métricas, cursos, actividad y asistencia semanal.
- Navegación inicial entre Inicio, Asistencia, Cursos y Reportes.
- Servidor local sin dependencias externas.
- Esquema inicial de MySQL en `database/schema.sql`.
- Backend inicial con comprobación de conexión y listado de cursos.
- Inicio de sesión preparado con contraseñas cifradas y tokens de sesión.
- Pantalla de ingreso institucional en `login.html`.
- Datos ficticios de Entrenamiento en `database/seed-training.js`.
- Configuración de la cátedra en `database/update-training-course.js`.
- Flujo de toma inicial, tardanzas posteriores, doble escaneo y salida anticipada en la vista docente.
- Previsualización del alumno con estado visual verde, naranja o rojo y lector continuo.
- Migración preparada en `database/migrate-attendance-sessions.sql` para sesiones, módulos, estados individuales y eventos auditables, sin alterar la asistencia histórica.
- Script para crear un usuario MySQL limitado en `database/create-app-user.sql`.

## Próximas etapas

1. Aplicar la migración de sesiones y módulos en MySQL.
2. Adaptar el backend para registrar eventos reales y calcular el estado por módulo.
3. Conectar la interfaz docente con sesiones, módulos e historial.
4. Agregar tema de clase, clases destacadas y regímenes especiales configurables.
5. Consolidar la vista informativa del alumno con las cuatro etapas de la clase.
6. Agregar notificaciones, solicitudes de revisión y sincronización offline.
7. Aplicar permisos por rol, privacidad y luego calificaciones, materiales, comunicaciones y estadísticas.
