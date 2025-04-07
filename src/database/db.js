// importar a dependencia do sqlite3
// const sqlite3 = require("sqlite3").verbose()

// criar o objeto que irá fazer operações no banco de dados
// const db = new sqlite3.Database("./src/database/database.db")

// module.exports = db

const mysql = require("mysql2")

const db = mysql.createPool({
    host: "localhost",
    user: "root",
    password: "",
    database: "blackrun"
})

module.exports = db

