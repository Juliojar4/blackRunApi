# 🧾 API Blackrun – NodeJS

Este projeto é uma API moderna de vendas feita com **Node.js** e **TypeScript**, focada em performance, escalabilidade e organização. Utiliza arquitetura baseada em domínios (features) e segue as melhores práticas de desenvolvimento backend.

## 🚀 Tecnologias Utilizadas

- [Node.js](https://nodejs.org/en/): Ambiente de execução JavaScript.
- [TypeScript](https://www.typescriptlang.org/): Superset do JavaScript com tipagem estática.
- [MariaDB](https://mariadb.org/): Banco de dados relacional.
- [Http Errors](https://www.npmjs.com/package/http-errors/): Tratamento de erros HTTP.
- [Express Validator](https://express-validator.github.io/docs/): Validação de dados nas rotas.

---

## 📁 Estrutura de Pastas e Arquivos

```bash
src/
├── config/                   # Arquivos de configuração
│   └── database.ts           # Conexão com o banco (MySQL/MariaDB)
├── database/                   # Scripts e arquivos de banco                   │   ├── database.db             # Arquivo do banco de dados MariaDB (exemplo)
│   ├── db.sql                  # Script SQL para criar as tabelas do banco
│   └── db.ts                   # Reexporta conexão (legacy)
├── helpers/                    # Funções utilitárias e scripts auxiliares
│   ├── cpfHelper.ts            # Validação de CPF
│   ├── dateUtils.ts            # Utilidades para formatação de datas
│   ├── exemplo Cron.txt        # Exemplo de configuração de cron para reverter estoque
│   ├── phoneHelper.ts          # Validação de número de telefone
│   ├── revertStock.js          # Script para reverter estoque de pedidos não pagos
│   └── sanitizeText.ts         # Sanitização e validação de textos
├── middlewares/                # Middlewares de autenticação, autorização e erros
│   ├── checkAuth.ts            # Verifica autenticação do usuário
│   ├── checkRole.ts            # Verifica nível de acesso do usuário
│   └── errorHandler.ts         # Tratamento global de erros
├── modules/                  # Módulos da aplicação
│   └── users/                # Exemplo de módulo de usuários
│       ├── routes.ts         # Rotas do módulo
│       ├── controller.ts     # Controladores
│       ├── service.ts        # Regras de negócio
│       └── repository.ts     # Acesso a dados
├── routes/                     # Rotas da API separadas por funcionalidade
│   ├── @init.ts                # Importa e inicializa todas as rotas
│   ├── addEventResult.ts       # Adiciona resultados de eventos
│   ├── ads.ts                  # Retorna anúncios de um evento
│   ├── contact.ts              # Gera link para WhatsApp com campos preenchidos
│   ├── deleteContact.ts        # Apaga contato
│   ├── deleteCoupon.ts         # Apaga cupom
│   ├── deleteEvent.ts          # Apaga evento
│   ├── deleteNotes.ts          # Apaga notas sobre pedido
│   ├── deleteOrder.ts          # Apaga pedido
│   ├── deleteUser.ts           # Apaga conta de usuário
│   ├── editContact.ts          # Edita contatos do usuário
│   ├── editCoupon.ts           # Edita cupons de desconto
│   ├── editEvent.ts            # Edita evento
│   ├── editOrder.ts            # Edita pedido
│   ├── editUser.ts             # Edita usuário
│   ├── event.ts                # Retorna dados detalhados de um evento
│   ├── events.ts               # Retorna todos os eventos (resumido)
│   ├── eventsAddons.ts         # Gerencia adicionais de eventos
│   ├── eventsEdit.ts           # Edita evento (admin)
│   ├── eventsFuture.ts         # Retorna eventos futuros
│   ├── eventsPast.ts           # Retorna eventos passados
│   ├── eventsTags.ts           # Edita tags do evento
│   ├── eventsVariations.ts     # Edita variações do evento
│   ├── exportCsv.ts            # Exporta dados em formato CSV
│   ├── importCsv.ts            # Importa dados a partir de um arquivo CSV
│   ├── logout.ts               # Logout de usuário
│   ├── myContacts.ts           # Retorna contatos do usuário
│   ├── newContact.ts           # Cria novo contato
│   ├── newCoupon.ts            # Cria novo cupom
│   ├── newEvent.ts             # Cria novo evento
│   ├── newOrder.ts             # Cria novo pedido (status on_hold)
│   ├── newUser.ts              # Cria novo usuário
│   ├── order.ts                # Retorna detalhes completos de um pedido
│   ├── orders.ts               # Retorna todos os pedidos (resumido)
│   ├── resetPassword.ts        # Recuperação de senha
│   ├── roleUser.ts             # Altera permissões de usuário
│   ├── search.ts               # Busca geral
│   ├── sponsors.ts             # Retorna patrocinadores de um evento
│   ├── teams.ts                # Gerencia times
│   └── userInformations.ts     # Retorna dados de um usuário
├── types/                      # Tipos TypeScript e definições globais
│   └── express-session.d.ts    # Tipagem para sessão Express
├── tsconfig.json               # Configuração do TypeScript
├── server.ts                   # Inicialização da API
├── db.sql                      # Script SQL para criar o banco de dados
├── Insomnia_2025-04-07.yaml    # Arquivo de testes da API para importar no Insomnia
```

---

## ⚡️ Instalação e Configuração

### 1. Instalar Dependências

```bash
yarn install
```

### 2. Configurar Banco de Dados

- Execute o arquivo `db.sql` no seu banco MariaDB para criar as tabelas necessárias.
- Configure o acesso ao banco em `src/config/database.ts` conforme suas credenciais.

### 3. Configurar Cron para Reverter Estoque

- Exemplo de cron para reverter estoque de pedidos não pagos a cada minuto:

```cron
* * * * * cd /home/luis/Documentos/blackrun/Blackrun-Api/src/helpers && /usr/bin/node revertStock.js
```

### 4. Iniciar o Projeto

```bash
yarn start
```

---

## 🛠️ Extensões Recomendadas para Desenvolvimento

- ESLint
- Prettier ESLint

---

## 🌐 Exemplo de Configuração Nginx (Frontend)

```nginx
location / {
    root   /var/www/webroot/ROOT;
    index  index.html index.htm;
    try_files $uri $uri/ /index.html;

    location ~ \.php$ {
        location ~ /\. { deny all; access_log off; log_not_found off; }
        include /etc/nginx/fastcgi_params;
        fastcgi_buffers 32 4k;
        fastcgi_buffer_size 16k;
        fastcgi_busy_buffers_size 32k;
        fastcgi_pass unix:/var/run/php-fpm.socket;
        fastcgi_param SCRIPT_FILENAME $realpath_root$fastcgi_script_name;
        fastcgi_param DOCUMENT_ROOT $realpath_root;
        fastcgi_param PATH_INFO $fastcgi_script_name;
    }
}
```