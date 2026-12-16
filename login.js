const form = document.querySelector('#login-form');
const errorBox = document.querySelector('#login-error');
const passwordInput = document.querySelector('#login-password');
const passwordToggle = document.querySelector('#toggle-password');

passwordToggle?.addEventListener('click', () => {
  const visible = passwordInput.type === 'text';
  passwordInput.type = visible ? 'password' : 'text';
  passwordToggle.textContent = visible ? '◉' : '◌';
  passwordToggle.setAttribute('aria-label', visible ? 'Mostrar contraseña' : 'Ocultar contraseña');
  passwordToggle.title = visible ? 'Mostrar contraseña' : 'Ocultar contraseña';
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  errorBox.classList.remove('show');
  const data = Object.fromEntries(new FormData(form));

  try {
    const response = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'No se pudo iniciar sesión.');
    sessionStorage.setItem('app_asistencia_token', result.token);
    sessionStorage.setItem('app_asistencia_user', JSON.stringify(result.user));
    window.location.href = '/';
  } catch (error) {
    errorBox.textContent = error.message;
    errorBox.classList.add('show');
  }
});
