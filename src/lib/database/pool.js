import mysql from 'mysql2/promise';

const globalForPool = globalThis;

const pool =
  globalForPool.__rcscMysqlPool ||
  mysql.createPool({
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'rahat_city_scan_center',
    waitForConnections: true,
    connectionLimit: 20,
    maxIdle: 10,
    idleTimeout: 60000,
    queueLimit: 0,
    enableKeepAlive: true,
    keepAliveInitialDelay: 10000,
    decimalNumbers: true,
    dateStrings: false,
  });

if (process.env.NODE_ENV !== 'production') {
  globalForPool.__rcscMysqlPool = pool;
}

export default pool;
