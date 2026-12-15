const bcrypt = require('bcryptjs');
const pool = require('./db');

function promptPassword() {
  return new Promise((resolve, reject) => {
    const input = process.stdin;
    if (!input.isTTY) {
      reject(new Error('Run this command in an interactive terminal.'));
      return;
    }

    let password = '';
    const finish = (error) => {
      input.setRawMode(false);
      input.pause();
      input.removeListener('data', onKey);
      process.stdout.write('\n');
      if (error) reject(error);
      else resolve(password);
    };
    const onKey = (key) => {
      if (key === '\u0003') return finish(new Error('Password setup cancelled.'));
      if (key === '\r' || key === '\n') return finish();
      if (key === '\u0008' || key === '\u007f') {
        password = password.slice(0, -1);
      } else {
        password += key;
      }
    };

    process.stdout.write('New password (input hidden): ');
    input.setRawMode(true);
    input.setEncoding('utf8');
    input.resume();
    input.on('data', onKey);
  });
}

async function main() {
  const email = process.argv[2];
  if (!email) {
    throw new Error('Usage: npm run set-password -- user@example.com');
  }

  const password = await promptPassword();
  if (!password || Buffer.byteLength(password, 'utf8') > 72) {
    throw new Error('Password must contain 1-72 UTF-8 bytes.');
  }

  const [accounts] = await pool.query('SELECT id FROM users WHERE email = ?', [email]);
  if (!accounts.length) {
    throw new Error(`No account found for ${email}.`);
  }

  const passwordHash = await bcrypt.hash(password, 12);
  await pool.query('UPDATE users SET password_hash = ? WHERE id = ?', [passwordHash, accounts[0].id]);
  console.log(`Password updated for ${email}.`);
}

main()
  .catch(err => {
    console.error(err.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
