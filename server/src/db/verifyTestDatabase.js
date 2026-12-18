import { getTestDatabaseUrl } from '../config/testDatabase.js';

try {
  getTestDatabaseUrl();
  console.log(
    'TEST_DATABASE_URL passed local test-target validation. No database connection was made.'
  );
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
