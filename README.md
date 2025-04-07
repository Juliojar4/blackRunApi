# 🧾 API Blackrun – NodeJS

Este projeto é uma api moderno de vendas feito com **nodejs**, focado em performance, escalabilidade e organização. Ele utiliza uma arquitetura de pastas baseada em **domínios (features)**, seguindo as melhores práticas de desenvolvimento backend.

## 🚀 Tecnologias

- [Nodejs](https://nodejs.org/en/)
- [Maria DB](https://mariadb.org/)

---

## 📁 Estrutura de Pastas

```bash
src/
├── database/              # Imagens, ícones, fontes, estilos globais
│   └── db.js/              # Configuracao de Banco de dados Mysql ou Maria DB
├── views/            # Interface basica para teste
│   ├── partials/           # Partes da Interface basica para teste da API
│   │   ├── modal.html/  # Barra Busca
│   │   ├── page-header.html/    # Cabeçalho
│   │   ├── point-created.html/  # Corridas Criadas
│   └── create-point.html/           # Pagina Teste Para Cadastrar Nova Corrida
│   └── index.html/           # Pagina Teste Inicial
│   └── layout.html/           # Pagina Teste Layout
│   └── login.html/           # Pagina Teste Login
│   └── search-results.html/           # Pagina Teste Busca
├── server.js/             # API da Aplicação
```

## ⚡️ Instalando Dependências do Projeto

- [Yarn]

Para iniciar o Projeto local:
    yarn install
    yarn start

Extensões necessárias:
    ESLint
    Prettier ESLint
