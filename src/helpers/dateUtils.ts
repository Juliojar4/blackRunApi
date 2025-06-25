export const formatDate = (date: string): string | null => {
  if (!date) return null;

  const d = new Date(date);
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0'); // Meses começam do 0
  const year = d.getFullYear();
  const hours = String(d.getHours()).padStart(2, '0');
  const minutes = String(d.getMinutes()).padStart(2, '0');

  return `${day}/${month}/${year} ${hours}:${minutes}`;
};

// Nova função no formato dd-MM-yyyy HH:mm
export const formatDateWithHyphen = (date: string): string | null => {
  if (!date) return null;

  const d = new Date(date);
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();
  const hours = String(d.getHours()).padStart(2, '0');
  const minutes = String(d.getMinutes()).padStart(2, '0');

  return `${day}-${month}-${year} ${hours}:${minutes}`;
};

// Função para converter data de dd-MM-yyyy para yyyy-MM-dd (para salvar no banco)
export const convertToDatabaseFormat = (date: string): string => {
  const [day, month, year] = date.split('-');
  return `${year}-${month}-${day}`;
};

// Função para converter data de yyyy-MM-dd para dd-MM-yyyy (para exibir no formato brasileiro)
export const convertToBrazilianFormat = (date: string): string => {
  const [year, month, day] = date.split('-');
  return `${day}-${month}-${year}`;
};

export const convertDateCsv = (dateStr: string): Date | null => {
  if (!dateStr) return null;
  
  const [day, month, year] = dateStr.split('/');
  if (!day || !month || !year) return null;

  const isoDate = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
  const date = new Date(isoDate);
  
  return isNaN(date.getTime()) ? null : date;
};