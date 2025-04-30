// importar a dependencia do sqlite3
// const sqlite3 = require("sqlite3").verbose()

// criar o objeto que irá fazer operações no banco de dados
// const db = new sqlite3.Database("./src/database/database.db")

// module.exports = db

import mysql from 'mysql2';
import dotenv from 'dotenv';

dotenv.config();

const db = mysql.createPool({
  host: process.env.DB_HOST,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
});

export default db;
