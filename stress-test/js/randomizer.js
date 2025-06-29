const firstNames = [
  "Lucas", "Ana", "João", "Mariana", "Pedro",
  "Camila", "Felipe", "Juliana", "Carlos", "Fernanda"
];

const lastNames = [
  "Silva", "Souza", "Oliveira", "Santos", "Costa",
  "Lima", "Pereira", "Ferreira", "Rodrigues", "Almeida"
];

module.exports = {
  generateUniqueEmail: function (userContext, events, done) {
    const uniqueId = `${Date.now()}_${Math.floor(Math.random() * 100000)}`;
    const email = `teste_${uniqueId}@example.com`;
    userContext.vars.email = email;
    return done();
  },

  generateRandomName: function (userContext, events, done) {
    const firstName = firstNames[Math.floor(Math.random() * firstNames.length)];
    let lastName;
    do {
      lastName = lastNames[Math.floor(Math.random() * lastNames.length)];
    } while (lastName === firstName);

    userContext.vars.first_name = firstName;
    userContext.vars.last_name = lastName;
    return done();
  }
};
