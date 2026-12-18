import { configureTestDatabaseEnvironment } from '../config/testDatabase.js';

try {
  configureTestDatabaseEnvironment();
  // Load the existing migration runner only after the test URL has been
  // validated and assigned. The runner cannot fall back to a production URL.
  await import('./migrate.js');
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
