const randomizer = require('./randomizer');
const cpfGenerator = require('./cpf');

module.exports = {
  generateUniqueEmail: randomizer.generateUniqueEmail,
  generateRandomName: randomizer.generateRandomName,
  generateValidCPF: cpfGenerator.generateValidCPF,

  beforeRequest: (next) => next(),
  afterResponse: (next) => next(),
  done: (result, done) => done()
};
