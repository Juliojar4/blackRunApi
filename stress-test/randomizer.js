module.exports = {
    generateUniqueEmail: function (userContext, events, done) {
      const uniqueId = `${Date.now()}_${Math.floor(Math.random() * 100000)}`;
      const email = `teste_${uniqueId}@example.com`;
      userContext.vars.email = email;
      return done();
    }
  };
  