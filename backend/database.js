const { Pool } = require('pg');
require('dotenv').config();

const isProduction = process.env.NODE_ENV === 'production';

function firstDefined(...values) {
  return values.find((value) => value !== undefined && value !== null && value !== '');
}

function parseBoolean(value, fallback = false) {
  if (value === undefined || value === null || value === '') return fallback;
  if (value === true || value === 'true' || value === '1') return true;
  if (value === false || value === 'false' || value === '0') return false;
  throw new Error('Invalid database boolean setting. Use true or false.');
}

const dbConfig = {
  host: firstDefined(process.env.PG_HOST, process.env.DB_HOST, isProduction ? undefined : '127.0.0.1'),
  port: Number(firstDefined(process.env.PG_PORT, process.env.DB_PORT, isProduction ? undefined : 5432)),
  user: firstDefined(process.env.PG_USER, process.env.DB_USER, isProduction ? undefined : 'postgres'),
  password: firstDefined(process.env.PG_PASSWORD, process.env.DB_PASSWORD),
  database: firstDefined(process.env.PG_DATABASE, process.env.DB_NAME, isProduction ? undefined : 'backupguard_dev'),
  max: Number(process.env.DB_POOL_MAX || 10),
  idleTimeoutMillis: Number(process.env.DB_IDLE_TIMEOUT_MS || 30000),
  connectionTimeoutMillis: Number(process.env.DB_CONNECTION_TIMEOUT_MS || 5000),
  application_name: process.env.DB_APPLICATION_NAME || 'BackupGuard',
};

const missingProductionSettings = ['host', 'port', 'user', 'password', 'database']
  .filter((key) => dbConfig[key] === undefined || dbConfig[key] === null || dbConfig[key] === '');

if (isProduction && missingProductionSettings.length > 0) {
  throw new Error(
    `Missing required production database settings: ${missingProductionSettings.join(', ')}. ` +
    'Set DB_* or PG_* environment variables before starting BackupGuard.'
  );
}

if (!Number.isInteger(dbConfig.port) || dbConfig.port < 1 || dbConfig.port > 65535) {
  throw new Error('Invalid PostgreSQL port. DB_PORT/PG_PORT must be an integer from 1 to 65535.');
}

if (!Number.isInteger(dbConfig.max) || dbConfig.max < 1) {
  throw new Error('Invalid DB_POOL_MAX. It must be a positive integer.');
}

const useSsl = parseBoolean(process.env.DB_SSL, false);
const rejectUnauthorized = parseBoolean(process.env.DB_SSL_REJECT_UNAUTHORIZED, true);

if (useSsl) {
  // Certificate verification stays enabled unless the company explicitly configures otherwise.
  dbConfig.ssl = { rejectUnauthorized };
}

const pool = new Pool(dbConfig);

pool.on('error', (error) => {
  console.error('Unexpected PostgreSQL pool error:', error.code || error.message);
});

async function testConnection() {
  let client;
  try {
    client = await pool.connect();
    const result = await client.query(
      'SELECT current_database() AS "databaseName", current_user AS "userName", version() AS "serverVersion"'
    );

    console.log(`PostgreSQL connected successfully: ${result.rows[0].databaseName}`);
    console.log(`PostgreSQL server: ${result.rows[0].serverVersion.split(' ').slice(0, 2).join(' ')}`);
    return true;
  } catch (error) {
    console.error('PostgreSQL connection failed:', error.code || error.message);
    return false;
  } finally {
    if (client) client.release();
  }
}

module.exports = pool;
module.exports.testConnection = testConnection;
