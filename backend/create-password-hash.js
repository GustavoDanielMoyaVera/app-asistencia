import bcrypt from 'bcryptjs';

const password = process.argv[2];
if (!password) {
  console.error('Uso: node backend/create-password-hash.js "contraseña"');
  process.exit(1);
}

console.log(await bcrypt.hash(password, 12));
