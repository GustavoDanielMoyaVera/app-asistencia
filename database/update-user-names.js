import { pool } from '../backend/db.js';

try {
  const [result] = await pool.query(
    "UPDATE users SET full_name = 'Gustavo Moya' WHERE role = 'admin' ORDER BY id LIMIT 1"
  );
  console.log(JSON.stringify({ administrator: 'Gustavo Moya', updated: result.affectedRows }));
} finally {
  await pool.end();
}
