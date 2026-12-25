
const { Pool } = require('pg');

const companyWritePool = new Pool({
  host: process.env.COMPANY_DB_HOST,
  port: Number(process.env.COMPANY_DB_PORT || 5432),
  database: process.env.COMPANY_DB_NAME,
  user: process.env.COMPANY_DB_USER,
  password: process.env.COMPANY_DB_PASSWORD,

  ssl: process.env.COMPANY_DB_SSL === 'true'
    ? { rejectUnauthorized: true }
    : false,

  // ไม่ใส่ default_transaction_read_only
  connectionTimeoutMillis: 10000,
  idleTimeoutMillis: 30000,
  max: 2,
  application_name: 'BackupGuard-Company-Writer'
});

companyWritePool.on('error', (err) => {
  console.error('Company Write DB pool error:', err.message);
});

module.exports = companyWritePool;
