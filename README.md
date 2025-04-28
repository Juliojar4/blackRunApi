# 🧾 API Blackrun – NodeJS

Este projeto é uma api moderno de vendas feito com **nodejs**, focado em performance, escalabilidade e organização. Ele utiliza uma arquitetura de pastas baseada em **domínios (features)**, seguindo as melhores práticas de desenvolvimento backend.

## 🚀 Tecnologias

- [Nodejs](https://nodejs.org/en/)
- [Typescript](https://www.typescriptlang.org/)
- [Maria DB](https://mariadb.org/)
- [Http Errors](https://www.npmjs.com/package/http-errors/)
- [Express Validator](https://express-validator.github.io/docs/)


---

## 📁 Estrutura de Pastas

```bash
src/
├── types/                      # Pasta configuração typesScript
│   └── express-session.d.ts/   # Sessão de login da api
├── database/                   # Banco de dados
│   └── database.db/            # arquivo para criar banco de dados maria db
│   └── db.sql/                 # banco de dados em arquivo nao usamos isso e so para teste
│   └── db.ts/                  # Configuracao de banco de dados mysql ou maria DB
├── helpers/                    # Helpers
│   └── dateUtils.ts/           # Formata datas
├── middlewares                 # Pasta de controle de autenticacao nivel de acesso e tratativa de erros
│   ├── checkAuth.ts/           # Checar autenticacao
│   ├── checkRole.ts/           # Checar nivel de acesso
│   ├── errorHandler.ts/        # Tratativa de erros
├── routes/                     # Pasta de rotas separada em arquivos
│   ├── 0rotas.ts/              # Arquivo base das rotas importamos todas as rotas para esse arquivo
│   ├── 1login.ts/              # Rota de login
│   ├── 2logout.ts/             # Rota de logout
│   ├── 3newuser.ts/            # Rota de novo usuario
│   ├── 4useredit.ts/           # Rota de editar usuario
│   ├── 5userrole.ts/           # Rota de mudar permissoes usuario
│   ├── 6userdelete.ts/         # Rota de apagar conta
│   ├── 7newevent.ts/           # Rota de criar evento
│   ├── 8eventsedit.ts/         # Rota de editar evento
│   ├── 9eventsvariations.ts/   # Rota de editar variacao do evento
│   ├── 10eventstags.ts/        # Rota de editar tags do evento
│   ├── 11deleteevent.ts/       # Rota de apagar evento
│   ├── 12search.ts/            # Rota de busca
│   ├── 13events.ts/            # Rota que retorna todos os eventos
│   ├── 14eventsfuture.ts/      # Rota que retorna todos os eventos futuros
│   ├── 15eventspast.ts/        # Rota que retorna todos os eventos passados
│   ├── 16event.ts/             # Rota que dados de 1 evento
│   ├── 17contact.ts/           # Rota que usuario prenche oque ele quer e a api gera um link pro whatsapp
│   ├── 18addeventresult.ts/    # Rota de adicionar os resultados dos eventos
│   ├── 19sponsors.ts/          # Rota que retorna os patrocinadores de 1 evento
│   ├── 20ads.ts/               # Rota que retorna os anuncios de 1 evento
│   ├── 21resetpassword.ts/     # Rota de recuperar senha
│   ├── 22userinformations.ts/  # Rota que retorna os dados de um usuario
├── types/                      # Pasta configuracao tipos
│   ├── express-session.d.ts/   # para configurar sessao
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
