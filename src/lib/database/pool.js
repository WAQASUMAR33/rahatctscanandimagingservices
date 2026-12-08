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
    connectionLimit: Number(process.env.DB_CONNECTION_LIMIT || 2),
    maxIdle: Number(process.env.DB_CONNECTION_LIMIT || 2),
    idleTimeout: 300000,
    connectTimeout: 15000,
    queueLimit: 0,
    enableKeepAlive: true,
    keepAliveInitialDelay: 10000,
    decimalNumbers: true,
    dateStrings: false,
  });

globalForPool.__rcscMysqlPool = pool;

export default pool;
