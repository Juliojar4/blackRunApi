"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.convertToBrazilianFormat = exports.convertToDatabaseFormat = exports.formatDate = void 0;
const formatDate = (date) => {
    if (!date)
        return null;
    const d = new Date(date);
    const day = String(d.getDate()).padStart(2, '0');
    const month = String(d.getMonth() + 1).padStart(2, '0'); // Meses começam do 0
    const year = d.getFullYear();
    const hours = String(d.getHours()).padStart(2, '0');
    const minutes = String(d.getMinutes()).padStart(2, '0');
    return `${day}/${month}/${year} ${hours}:${minutes}`;
};
exports.formatDate = formatDate;
//
// Função para converter data de dd-MM-yyyy para yyyy-MM-dd (para salvar no banco)
const convertToDatabaseFormat = (date) => {
    const [day, month, year] = date.split("-");
    return `${year}-${month}-${day}`;
};
exports.convertToDatabaseFormat = convertToDatabaseFormat;
// Função para converter data de yyyy-MM-dd para dd-MM-yyyy (para exibir no formato brasileiro)
const convertToBrazilianFormat = (date) => {
    const [year, month, day] = date.split("-");
    return `${day}-${month}-${year}`;
};
exports.convertToBrazilianFormat = convertToBrazilianFormat;
