export const isValidPhone = (phone: string): boolean => {
    const digits = phone.replace(/\D/g, '');
  
    if (digits.length !== 10 && digits.length !== 11) return false;
    const ddd = parseInt(digits.substring(0, 2));
    if (ddd < 11 || ddd > 99) return false;
    if (/^(\d)\1{9,10}$/.test(digits)) return false;
    if (digits.length === 11 && digits[2] !== '9') return false;
    if (digits.length === 10 && !/[2-5]/.test(digits[2])) return false;
  
    return true;
  };
  
  export const validatePhone = (phone: string) => {
    const digits = phone.replace(/\D/g, '');
    
    if (digits.length !== 10 && digits.length !== 11) {
      return 'Número inválido. O número deve ter 10 ou 11 dígitos.';
    }
  
    const ddd = parseInt(digits.substring(0, 2));
    if (ddd < 11 || ddd > 99) {
      return 'DDD inválido. O DDD deve ser entre 11 e 99.';
    }
  
    if (/^(\d)\1{9,10}$/.test(digits)) {
      return 'Número inválido. Não é permitido números com todos os dígitos iguais.';
    }
  
    if (digits.length === 11 && digits[2] !== '9') {
      return 'Número de celular inválido. O terceiro dígito de um número de celular deve ser 9.';
    }
  
    if (digits.length === 10 && !/[2-5]/.test(digits[2])) {
      return 'Número fixo inválido. O terceiro dígito de um número fixo deve ser entre 2 e 5.';
    }
  
    return null; // Retorna null se o número for válido
  };
  