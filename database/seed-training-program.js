import { pool } from '../backend/db.js';

const units = [
  ['Unidad 1', 'El entrenamiento', [
    'El entrenamiento: filosofía, conceptos y principios',
    'La persona como un ser integrado',
    'Rendimiento humano',
    'Aportes desde la física, psicología, anatomía, fisiología y antropología a la formación del entrenador',
    'Herencia genética y movimiento',
    'Ley de adaptación y supercompensación',
    'Leyes del entrenamiento',
    'Concepto de estímulo o carga'
  ]],
  ['Unidad 2', 'Planificación y periodización', [
    'Componentes de la carga: volumen, intensidad, duración, pausa, frecuencia y densidad',
    'Ciclos del entrenamiento: megaciclo, macrociclos, mesociclos y microciclos',
    'La sesión de entrenamiento',
    'Orden de administración de las capacidades',
    'Método, medios y contenidos: ejercicios',
    'Desarrollo deportivo y planificación a largo plazo'
  ]],
  ['Unidad 3', 'Capacidades condicionales', [
    'Movilidad y flexibilidad', 'Estabilidad', 'Fuerza', 'Potencia', 'Resistencia', 'Velocidad',
    'Sistemas energéticos y mecanismos neurofisiológicos involucrados',
    'Diferentes manifestaciones y clasificaciones de cada capacidad',
    'Adaptaciones sobre el organismo',
    'Metodología, medios e instrumentos de administración',
    'Principios y leyes',
    'Relación entre las diferentes capacidades',
    'Secuencia y orden de administración en la periodización',
    'Utilización de los componentes de la carga en el plan de trabajo',
    'Entrenamiento multiplanar',
    'Desarrollo de las diferentes capacidades con métodos emergentes'
  ]],
  ['Unidad 4', 'Habilidades y capacidades coordinativas', [
    'Control motor', 'Agilidad', 'Coordinación general y específica',
    'Velocidad de reacción compleja y toma de decisión', 'Entrenamiento multiplanar',
    'Sistemas energéticos y mecanismos neurofisiológicos involucrados',
    'Diferentes manifestaciones y clasificaciones de cada capacidad', 'Adaptaciones sobre el organismo',
    'Metodología, medios e instrumentos de administración', 'Principios y leyes',
    'Relación entre las diferentes capacidades', 'Secuencia y orden de administración en la periodización',
    'Utilización de los componentes de la carga en el plan de trabajo'
  ]],
  ['Unidad 5', 'Procesos de recuperación, descanso y nutrición', [
    'Fatiga: definición, componentes fisiológicos y psicológicos', 'Clasificación de los procesos de recuperación',
    'Over-training', 'Técnicas para mejorar el sueño', 'Masajes', 'Liberación miofascial', 'Oxigenoterapia',
    'Crioterapia', 'Hidratación', 'Termorregulación e hidratación', 'Recuperación de lesiones',
    'Problemas posturales', 'Recomposición de valores hormonales para una vida funcional',
    'Nutrición en el deporte', 'Metabolismo calórico',
    'Procesos y mecanismos de combustión celular con grasas, hidratos de carbono y proteínas',
    'Micro y macronutrientes', 'Dietas tradicionales y nuevas tendencias',
    'Manipulación de la dieta antes, durante y después de la competencia',
    'El estímulo y la alimentación adecuada', 'Suplementación deportiva', 'Cetosis, ayuno y ayunos intermitentes'
  ]],
  ['Unidad 6', 'Entrenamiento para la salud y el bienestar general', [
    'Evolución histórica de los conceptos de salud', 'Bienestar general y actividad física',
    'Factores influyentes sobre la adhesión y permanencia en los programas de actividad física',
    'Principios para producir adherencia en actividad física y hábitos saludables',
    'Consideraciones generales y particulares que determinan los niveles de adhesión',
    'Análisis de diferentes programas de promoción de salud'
  ]],
  ['Unidad 7', 'Simposio sobre entrenamiento para el rendimiento y la salud', [
    'Temática anual del simposio y formación continua',
    'Profundización de los contenidos del programa de Entrenamiento y Evaluación de las capacidades bimotoras',
    'Taller de Sobrecarga'
  ]],
  ['Unidad 8', 'Uso de tecnologías en programas de prescripción', [
    'Monitores de actividad física: Garmin, Polar y Cateyes', 'Escáner antropométrico', 'Analizadores de gases',
    'Test químicos: lactato y glucemia', 'Aplicaciones para teléfonos móviles', 'Alfombras de contacto',
    'Tecnología en los procesos de recuperación'
  ]],
  ['Unidad 9', 'Coaching y trabajo en equipo', [
    'Liderazgo', 'Procesos de comunicación', 'Inteligencia emocional', 'Los grupos de los seres humanos',
    'Metodología de trabajo en equipo', 'Relaciones interpersonales',
    'Dinámicas de grupos: rol del coordinador y monitor', 'Metodología para el planteamiento de metas y objetivos'
  ]]
];

try {
  const [[course]] = await pool.query("SELECT id FROM courses WHERE subject = 'Cátedra de Entrenamiento' ORDER BY id LIMIT 1");
  if (!course) throw new Error('No existe la cátedra de Entrenamiento.');
  await pool.query('START TRANSACTION');
  await pool.query("INSERT INTO course_programs (course_id, title, description) VALUES (?, 'Programa de prueba de Entrenamiento', 'Programa ficticio basado en el documento de referencia. Reemplazable por el programa real.') ON DUPLICATE KEY UPDATE title = VALUES(title), description = VALUES(description)", [course.id]);
  const [[program]] = await pool.query('SELECT id FROM course_programs WHERE course_id = ?', [course.id]);
  await pool.query('DELETE FROM course_program_topics WHERE program_id = ?', [program.id]);
  let position = 1;
  for (const [unitNumber, [_label, unitTitle, topics]] of units.entries()) {
    for (const title of topics) {
      await pool.query('INSERT INTO course_program_topics (program_id, title, position, unit_number, unit_title) VALUES (?, ?, ?, ?, ?)', [program.id, title, position++, unitNumber + 1, `Unidad ${unitNumber + 1}: ${unitTitle}`]);
    }
  }
  await pool.query(`INSERT INTO course_academic_rules (course_id, promotion_attendance, regular_attendance, prerequisite_name, promotion_prerequisite_deadline, regular_prerequisite_deadline, promotion_requirements, regular_requirements) VALUES (?, 90, 75, 'Fisiología II', 'Hasta mesas de mayo', 'Durante el cursado; aprobación hasta mesas de mayo', '90% de trabajos prácticos aprobados; 90% de parciales aprobados; trabajo final aprobado; participación del simposio', '75% de trabajos prácticos aprobados; 75% de parciales aprobados; participación del simposio') ON DUPLICATE KEY UPDATE promotion_attendance = VALUES(promotion_attendance), regular_attendance = VALUES(regular_attendance), prerequisite_name = VALUES(prerequisite_name), promotion_prerequisite_deadline = VALUES(promotion_prerequisite_deadline), regular_prerequisite_deadline = VALUES(regular_prerequisite_deadline), promotion_requirements = VALUES(promotion_requirements), regular_requirements = VALUES(regular_requirements)`, [course.id]);
  await pool.query('COMMIT');
  console.log(JSON.stringify({ courseId: course.id, units: units.length, topics: units.reduce((total, unit) => total + unit[2].length, 0) }));
} catch (error) {
  await pool.query('ROLLBACK').catch(() => {});
  console.error(error.message);
  process.exitCode = 1;
} finally { await pool.end(); }
