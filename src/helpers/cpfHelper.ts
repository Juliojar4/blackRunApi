// Função para validar CPF
export const isValidCPF = (cpf: string): boolean => {
    // Remove caracteres não numéricos
    cpf = cpf.replace(/[^\d]+/g, '');
  
    // Verifica se o CPF possui 11 dígitos
    if (cpf.length !== 11) {
      return false;
    }
  
    // Verifica se todos os números são iguais, o que é um CPF inválido
    if (/^(\d)\1{10}$/.test(cpf)) {
      return false;
    }
  
    // Cálculo do primeiro dígito verificador
    let sum = 0;
    let weight = 10;
    for (let i = 0; i < 9; i++) {
      sum += parseInt(cpf.charAt(i)) * weight--;
    }
    let firstCheckDigit = 11 - (sum % 11);
    if (firstCheckDigit === 10 || firstCheckDigit === 11) {
      firstCheckDigit = 0;
    }
  
    // Cálculo do segundo dígito verificador
    sum = 0;
    weight = 11;
    for (let i = 0; i < 10; i++) {
      sum += parseInt(cpf.charAt(i)) * weight--;
    }
    let secondCheckDigit = 11 - (sum % 11);
    if (secondCheckDigit === 10 || secondCheckDigit === 11) {
      secondCheckDigit = 0;
    }
  
    // Compara os dígitos calculados com os fornecidos
    return firstCheckDigit === parseInt(cpf.charAt(9)) && secondCheckDigit === parseInt(cpf.charAt(10));
  };
  