import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import bcrypt from 'bcryptjs';
import { pool } from './db.js';

const terminal = readline.createInterface({ input, output });
async function readHiddenPassword(prompt) {
  output.write(prompt);
  if (!input.isTTY) return terminal.question('');
  input.setRawMode(true);
  input.resume();
  let password = '';
  return new Promise((resolve) => {
    const onData = (chunk) => {
      const key = chunk.toString();
      if (key === '\r' || key === '\n') {
        input.setRawMode(false);
        input.pause();
        input.off('data', onData);
        output.write('\n');
        resolve(password);
      } else if (key === '\u0003') {
        process.exit(1);
      } else if (key === '\u007f') {
        password = password.slice(0, -1);
      } else {
        password += key;
      }
    };
    input.on('data', onData);
  });
}
try {
  const name = await terminal.question('Nombre del administrador: ');
  const email = (await terminal.question('Correo del administrador: ')).trim().toLowerCase();
  const password = await readHiddenPassword('Contraseña (no se mostrará): ');
  const passwordHash = await bcrypt.hash(password, 12);
  await pool.query(
    `INSERT INTO users (full_name, email, password_hash, role)
     VALUES (?, ?, ?, 'admin')`,
    [name.trim(), email, passwordHash]
  );
  console.log('Administrador creado correctamente.');
} finally {
  terminal.close();
  await pool.end();
}
