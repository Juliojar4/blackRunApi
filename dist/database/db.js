"use strict";
// importar a dependencia do sqlite3
// const sqlite3 = require("sqlite3").verbose()
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// criar o objeto que irá fazer operações no banco de dados
// const db = new sqlite3.Database("./src/database/database.db")
// module.exports = db
const mysql2_1 = __importDefault(require("mysql2"));
const db = mysql2_1.default.createPool({
    host: "127.0.0.1",
    user: "root",
    password: "",
    database: "blackrun"
});
exports.default = db;
