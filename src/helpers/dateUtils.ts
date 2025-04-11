// Função para converter data de dd-MM-yyyy para yyyy-MM-dd (para salvar no banco)
export const convertToDatabaseFormat = (date: string): string => {
    const [day, month, year] = date.split("-");
    return `${year}-${month}-${day}`;
};

// Função para converter data de yyyy-MM-dd para dd-MM-yyyy (para exibir no formato brasileiro)
export const convertToBrazilianFormat = (date: string): string => {
    const [year, month, day] = date.split("-");
    return `${day}-${month}-${year}`;
};
