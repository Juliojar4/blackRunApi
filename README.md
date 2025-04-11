# 🧾 API Blackrun – NodeJS

Este projeto é uma api moderno de vendas feito com **nodejs**, focado em performance, escalabilidade e organização. Ele utiliza uma arquitetura de pastas baseada em **domínios (features)**, seguindo as melhores práticas de desenvolvimento backend.

## 🚀 Tecnologias

- [Nodejs](https://nodejs.org/en/)
- [Typescript](https://www.typescriptlang.org/)
- [Maria DB](https://mariadb.org/)
- [Http Errors](https://www.npmjs.com/package/http-errors/)




---

## 📁 Estrutura de Pastas

```bash
src/
├── types/                      # Pasta Configuração TypesScript
│   └── express-session.d.ts/   # Sessão de Login da API
├── database/                   # Banco de Dados
│   └── db.ts/                  # Configuracao de Banco de dados Mysql ou Maria DB
│   └── db.sql/                  # Exemplo de Banco de Dados Para Rodar API
├── helpers/                   # Helpers
│   └── dateUtils.ts/                  # Converte Padrao Brasileiro Para Padrao do Banco de dados e vice versa
├── middlewares                      # Pasta de Controle de autenticacao nivel de acesso e tratativa de erros
│   ├── checkAuth.ts/        # Checar Autenticacao
│   ├── checkRole.ts/           # Checar Nivel de Acesso
│   ├── errorHandler.ts/        # Tratativa de Erros
├── routes/                      # Rotas
│   ├── apiRoutes.ts/               # Rotas Json
│   ├── htmlRoutes/               # Rotas Html e so para teste 
├── views/                      # Interface basica para teste
│   ├── partials/               # Partes da Interface basica para teste da API
│   └── create-point.html/      # Pagina Teste Para Cadastrar Nova Corrida
│   └── index.html/             # Pagina Teste Inicial
│   └── layout.html/            # Pagina Teste Layout
│   └── login.html/             # Pagina Teste Login
│   └── search-results.html/    # Pagina Teste Busca
├── tsconfig.json/              # Configuracao do TypeScript
├── server.ts/                  # API da Aplicação
├── db.sql/                     # Banco de Dados da Aplicação Rode Ele No Maria DB Para Criar o Banco de Dados
├── Insomnia_2025-04-07.yaml/   # Arquivo para importar testes da api que foram feitos no insominia

```

## ⚡️ Instalando Dependências do Projeto

- [Yarn]

Para iniciar o Projeto local:
    yarn install
    yarn start

Extensões necessárias:
    ESLint
    Prettier ESLint
