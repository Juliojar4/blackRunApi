module.exports = {
    generateValidCPF: function (userContext, events, done) {
      const generateCPF = () => {
        const randomDigits = [];
  
        // Gera os 9 primeiros dígitos aleatórios
        for (let i = 0; i < 9; i++) {
          randomDigits.push(Math.floor(Math.random() * 10));
        }
  
        // Calcula o primeiro dígito verificador
        let sum = 0;
        for (let i = 0; i < 9; i++) {
          sum += randomDigits[i] * (10 - i);
        }
        let firstDigit = 11 - (sum % 11);
        if (firstDigit >= 10) firstDigit = 0;
        randomDigits.push(firstDigit);
  
        // Calcula o segundo dígito verificador
        sum = 0;
        for (let i = 0; i < 10; i++) {
          sum += randomDigits[i] * (11 - i);
        }
        let secondDigit = 11 - (sum % 11);
        if (secondDigit >= 10) secondDigit = 0;
        randomDigits.push(secondDigit);
  
        return randomDigits.join('');
      };
  
      const cpf = generateCPF();
      userContext.vars.cpf = cpf;
      return done();
    }
  };
  