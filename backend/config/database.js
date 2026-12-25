
require('dotenv').config();

// Central database selector
const target = String(
  process.env.BACKUPGUARD_DATABASE_TARGET || 'local'
).toLowerCase();

let pool;

if (target === 'company') {
  pool = require('./companyWriteDatabase');
} else if (target === 'local') {
  pool = require('../database');
} else {
  throw new Error(
    `Invalid BACKUPGUARD_DATABASE_TARGET "${target}". Use "local" or "company".`
  );
}

// Test the database selected by the application
async function testConnection() {
  let client;

  try {
    client = await pool.connect();

    const result = await client.query(`
      SELECT
        current_database() AS "databaseName",
        current_user AS "userName",
        current_setting('transaction_read_only') AS "readOnly"
    `);

    const db = result.rows[0];

    console.log('Database connection successful');
    console.log(`Target: ${target}`);
    console.log(`Database: ${db.databaseName}`);
    console.log(`User: ${db.userName}`);
    console.log(`Read-only: ${db.readOnly}`);

    if (target === 'company' && db.readOnly === 'on') {
      throw new Error('Company database is unexpectedly read-only.');
    }

    return true;
  } catch (error) {
    console.error('Database connection failed:', error.message);
    return false;
  } finally {
    if (client) client.release();
  }
}

module.exports = pool;
module.exports.testConnection = testConnection;
