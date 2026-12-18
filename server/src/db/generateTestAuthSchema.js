import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { configureTestDatabaseEnvironment } from '../config/testDatabase.js';

const serverDirectory = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../..'
);

try {
  configureTestDatabaseEnvironment();

  // The CLI imports the auth config. Give that process test-only auth settings
  // and keep dotenv pointed away from the project's regular .env file.
  process.env.BETTER_AUTH_SECRET = `spendwise-test-${randomUUID()}`;
  process.env.BETTER_AUTH_URL = 'http://localhost:5000';
  process.env.CLIENT_URL = 'http://localhost:5173';

  const cli = process.platform === 'win32' ? 'npx.cmd' : 'npx';
  const result = spawnSync(
    cli,
    [
      '--yes',
      'auth@1.7.29',
      'generate',
      '--yes',
      '--config',
      './src/config/auth.js',
      '--output',
      './test/database/better-auth-schema.sql',
    ],
    {
      cwd: serverDirectory,
      env: process.env,
      encoding: 'utf8',
      shell: process.platform === 'win32',
    }
  );

  if (result.error || result.status !== 0) {
    console.error(
      'Better Auth test schema generation failed. CLI output was suppressed to protect environment values.'
    );
    process.exitCode = 1;
  } else {
    console.log('Generated Better Auth schema from the guarded test configuration.');
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
