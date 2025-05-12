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
│   └── cpfHelper.ts/           # Ajuda a validar se o cpf pode ser valido
│   └── dateUtils.ts/           # Formata datas
│   └── exemplo Cron.txt/       # Exemplo de configuração para retornar o estoque dos pedidos nao pagos
│   └── phoneHelper.ts/         # Ajuda validar se o numero pode ser valido
│   └── revertStock.js/         # Reverte o estoque de pedidos nao pagos em 15 minutos
│   └── sanitizeText.ts/        # Ajuda validar se o numero celular pode ser valido
├── middlewares                 # Pasta de controle de autenticacao nivel de acesso e tratativa de erros
│   ├── checkAuth.ts/           # Checar autenticacao
│   ├── checkRole.ts/           # Checar nivel de acesso
│   ├── errorHandler.ts/        # Tratativa de erros
├── routes/                     # Pasta de rotas separada em arquivos
│   ├── @init.ts/               # Arquivo base das rotas importamos todas as rotas para esse arquivo
│   ├── addEventResult.ts/      # Rota de adicionar os resultados dos eventos
│   ├── ads.ts/                 # Rota que retorna os anuncios de 1 evento
│   ├── contact.ts/       # Rota gera link para whatsapp com campos prenchidos
│   ├── deleteContact.ts/       # Rota de apagar contato
│   ├── deleteCoupon.ts/       # Rota de apagar cupom
│   ├── deleteEvent.ts/       # Rota de apagar evento
│   ├── deleteNotes.ts/         # Rota de apagar notas sobre pedido
│   ├── deleteOrder.ts/         # Rota de apagar Pedido
│   ├── deleteUser.ts/         # Rota de apagar conta
│   ├── editContact.ts/           # Rota usuario editar seus contatos
│   ├── editCoupon.ts/           # Rota editar cupons de desconto
│   ├── editOrder.ts/           # Rota de editar order
│   ├── editUser.ts/           # Rota de editar usuario
│   ├── event.ts/             # Rota que dados de 1 evento retorna 1 evento mais detalhadamente
│   ├── events.ts/            # Rota que retorna todos mais sem detalhes
│   ├── eventsAddons.ts/         # Rota de adicionais que o usuario pode comprar 
│   ├── eventsEdit.ts/         # Rota de editar evento
│   ├── eventsFuture.ts/      # Rota que retorna todos os eventos futuros
│   ├── eventsPast.ts/        # Rota que retorna todos os eventos passados
│   ├── eventsTags.ts/        # Rota de editar tags do evento
│   ├── eventsVariations.ts/   # Rota de editar variacao do evento
│   ├── login.ts/              # Rota de login
│   ├── logout.ts/             # Rota de logout
│   ├── myContacts.ts/           # Rota get de contatos do usuario e 1 contato especifico do usuario
│   ├── newContact.ts/           # Rota do usuario criar contatos
│   ├── newCoupon.ts/       # Rota de criar cupom
│   ├── newEvent.ts/           # Rota de criar evento
│   ├── newOrder.ts/            # Rota de novo pedido sempre sao criados com status on_hold
│   ├── newUser.ts/            # Rota de novo usuario
│   ├── order.ts/              # Rota retorna 1 unica rota mas de forma completa com todos os dados
│   ├── orders.ts/              # Rota retorna todas as orders mas de forma simples sem todos os dados
│   ├── resetPassword.ts/       # Rota de recuperar senha
│   ├── roleUser.ts/           # Rota de mudar permissoes usuario
│   ├── search.ts/            # Rota de busca
│   ├── sponsors.ts/            # Rota que retorna os patrocinadores de 1 evento
│   ├── teams.ts/               # Rota de times
│   ├── userInformations.ts/    # Rota que retorna os dados de um usuario
├── types/                      # Pasta configuracao tipos
│   ├── express-session.d.ts/   # para configurar sessao
├── tsconfig.json/              # Configuracao do TypeScript
├── server.ts/                  # API da Aplicação
├── db.sql/                     # Banco de Dados da Aplicação Rode Ele No Maria DB Para Criar o Banco de Dados
├── Insomnia_2025-04-07.yaml/   # Arquivo para importar testes da api que foram feitos no insominia

```

## ⚡️ Instalando Dependências do Projeto

- [Cron]
Instalar cron de liberar o carrinho automatico a cada 15 minutos
#reverter estoque a cada 1 minutos
* * * * * cd /home/luis/Documentos/blackrun/Blackrun-Api/src/helpers && /usr/bin/node revertStock.js

- [DB]
├── database/                   # Pasta banco de dados
│   └── db.sql/                 # banco de dados

Executar db.sql no seu banco de dados para criar o banco de dados

- [Yarn]

Para iniciar o Projeto local:
    yarn install
    yarn start



Extensões necessárias:
    ESLint
    Prettier ESLint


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

# modelo de arquivo default.conf para hospedar na accuweb sem isso o f5 não funciona
index  index.php index.html index.htm;

error_page   500 502 503 504  /50x.html;
location = /50x.html {
    root   html;
}

location ~ ^/\.well-known { root /var/www/webroot/ROOT;  allow all;}
location ~ /\.well-known { root /var/www/webroot;  allow all;}
location ~ /\. { deny all; access_log off; log_not_found off; }

location ~ \.php$ {
    location ~ /\. { deny all; access_log off; log_not_found off; }
    include /etc/nginx/fastcgi_params;
    fastcgi_buffers 32 4k;
    fastcgi_buffer_size 16k;
    fastcgi_busy_buffers_size 32k;
    fastcgi_pass unix:/var/run/php-fpm.socket;
    fastcgi_param SCRIPT_FILENAME /var/www/webroot$fastcgi_script_name;
    fastcgi_param PATH_INFO $fastcgi_script_name;
    fastcgi_param DOCUMENT_ROOT /var/www/webroot;
}
