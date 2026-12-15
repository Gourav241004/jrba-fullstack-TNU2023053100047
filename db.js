const mysql = require('mysql2/promise');
const path = require('path');

require('dotenv').config({ path: path.join(__dirname, '.env') });

const host = process.env.DB_HOST || 'localhost';
const isLocalHost = ['localhost', '127.0.0.1', '::1'].includes(host.toLowerCase());
const password = process.env.DB_PASSWORD;

if (password === undefined) {
  throw new Error('DB_PASSWORD is required. Copy Backend/.env.example to Backend/.env and set it.');
}

const pool = mysql.createPool({
  host,
  user: process.env.DB_USER || 'root',
  password,
  database: process.env.DB_NAME || 'hostel_complaints',
  allowPublicKeyRetrieval: isLocalHost,
  waitForConnections: true,
  connectionLimit: 10
});

module.exports = pool;