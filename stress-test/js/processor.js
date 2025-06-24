const randomizer = require('./randomizer');
const cpfGenerator = require('./cpf');

module.exports = {
  generateUniqueEmail: randomizer.generateUniqueEmail,
  generateValidCPF: cpfGenerator.generateValidCPF,

  beforeRequest: (next) => {
    return next();
  },

  afterResponse: (next) => {
    return next();
  },

  done: (result, done) => {
    done();
  }
};
