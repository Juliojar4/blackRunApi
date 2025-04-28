--criar eventos
CREATE TABLE events (
    id INT AUTO_INCREMENT PRIMARY KEY,

    title VARCHAR(255) NOT NULL,
    status ENUM('publicado', 'rascunho') DEFAULT 'rascunho',
    description TEXT,
    highlight_image TEXT,
    maximum_capacity INT DEFAULT NULL,

    owner_event INT NOT NULL,

    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    updated_by INT DEFAULT NULL,

    eventstart_datetime DATETIME,
    eventend_datetime DATETIME,

    opening_datetime DATETIME,
    closing_datetime DATETIME,

    -- Local
    location_name VARCHAR(255),
    address VARCHAR(255) NULL,
    address_number VARCHAR(50) NULL,
    address_neighborhood VARCHAR(255) NULL,
    city VARCHAR(100) NULL,
    state VARCHAR(100) NULL,
    country VARCHAR(100) NULL,

    -- Organizador
    organizer_name VARCHAR(255),
    organizer_site VARCHAR(255),
    organizer_phone VARCHAR(20),

    -- Info adicionais
    general_info TEXT,
    official_photos TEXT,           -- String separada por vírgula ou JSON
    rules TEXT,
    general_notice TEXT,
    important_notice TEXT,

    -- Flags
    hide_price BOOLEAN DEFAULT FALSE,

    visibility ENUM('publico', 'privado') DEFAULT 'publico',

    -- JSONs
    sponsors JSON,                 -- Array de {title, link, image}
    ads JSON,                      -- {image1, image2}
    results JSON                   -- {title, pdf}
);


CREATE TABLE variations (
  id INT AUTO_INCREMENT PRIMARY KEY,
  event_id INT NOT NULL,
  title VARCHAR(255),
  price DECIMAL(10, 2),
  route_description TEXT,
  tickets_available INT DEFAULT NULL,
  official_photo TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  updated_by INT DEFAULT NULL,
  FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE
);


CREATE TABLE addons (
  id INT AUTO_INCREMENT PRIMARY KEY,
  variation_id INT NOT NULL,
  name VARCHAR(255),
  price DECIMAL(10, 2),
  quantity_available INT DEFAULT NULL,
  FOREIGN KEY (variation_id) REFERENCES variations(id) ON DELETE CASCADE
);




CREATE TABLE tags (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(50),
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    updated_by INT DEFAULT NULL
);

CREATE TABLE events_tags (
    event_id INT NOT NULL,
    tag_id INT NOT NULL,
    PRIMARY KEY (event_id, tag_id),
    FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE,
    FOREIGN KEY (tag_id) REFERENCES tags(id) ON DELETE CASCADE
);

-- Copiando estrutura para tabela blackrun.users
CREATE TABLE IF NOT EXISTS `users` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `role` varchar(20) DEFAULT 'user',
  `first_name` varchar(100) NOT NULL,
  `last_name` varchar(100) NOT NULL,
  `email` varchar(255) NOT NULL,
  `password` varchar(255) NOT NULL,
  `created_at` datetime DEFAULT current_timestamp(),
  `updated_at` datetime DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  `updated_by` int(11) DEFAULT NULL,
  `cpf` varchar(11) UNIQUE DEFAULT NULL,
  `address` varchar(80) DEFAULT NULL,
  `house_number` int(11) DEFAULT NULL,
  `neighborhood` varchar(50) DEFAULT NULL,
  `postal_code` varchar(10) DEFAULT NULL,
  `city` varchar(50) DEFAULT NULL,
  `state` char(2) DEFAULT NULL,
  `country` varchar(50) DEFAULT NULL,
  `phone` VARCHAR(20) DEFAULT NULL,
  `emergency_contact_phone` VARCHAR(20) DEFAULT NULL,
  `emergency_contact_name` varchar(50) DEFAULT NULL,
  `birth_date` date DEFAULT NULL,
  `gender` enum('M','F') DEFAULT NULL,
  `marketing_opt_in` tinyint(1) DEFAULT NULL,
  PRIMARY KEY (`id`) USING BTREE,
  UNIQUE KEY `email` (`email`) USING BTREE,
  KEY `idx_created_at` (`created_at`),
  KEY `FK_updated_by` (`updated_by`),
  CONSTRAINT `FK_updated_by` FOREIGN KEY (`updated_by`) REFERENCES `users` (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=1 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE contacts (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,  -- ID do usuário dono desse contato
  is_self BOOLEAN NOT NULL DEFAULT FALSE,  -- TRUE para o próprio usuário, FALSE para terceiros
  first_name VARCHAR(100) NOT NULL,
  last_name VARCHAR(100) NOT NULL,
  cpf VARCHAR(11) NOT NULL,  -- CPF não será mais único
  birth_date DATE,
  gender ENUM('M', 'F') NOT NULL,
  phone VARCHAR(20),
  email VARCHAR(255),
  emergency_contact_name VARCHAR(100),
  emergency_contact_phone VARCHAR(20),
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  
  -- Criando um índice único composto para garantir que o CPF só possa ser marcado como is_self = true uma vez
  UNIQUE INDEX unique_self_contact ON contacts(cpf, is_self, user_id);-- Isso garante que o mesmo CPF não pode ser usado com is_self = true em mais de um registro
);



CREATE TABLE orders (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,        -- Quem comprou o pedido
  participant_id INT NOT NULL,     -- Quem vai participar do evento
  event_id INT NOT NULL,
  variation_id INT NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  status ENUM('on-hold', 'paid', 'cancelled', 'refund') DEFAULT 'on-hold',
  addons JSON,
  reservation_expiry DATETIME,
  partial_value DECIMAL(10, 2) NOT NULL,
  total_value DECIMAL(10, 2) NOT NULL,
  discount DECIMAL(10, 2) DEFAULT 0,
  final_value DECIMAL(10, 2) NOT NULL,
  team_name VARCHAR(255),
  coupons_used JSON,
  FOREIGN KEY (user_id) REFERENCES users(id),
  FOREIGN KEY (participant_id) REFERENCES contacts(id),
  FOREIGN KEY (event_id) REFERENCES events(id),
  FOREIGN KEY (variation_id) REFERENCES variations(id)
);

CREATE TABLE orders (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL, -- ID do usuário que fez o pedido (pode ser útil para associar o dono do pedido)
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  status ENUM('on-hold', 'paid', 'cancelled', 'refund') DEFAULT 'on-hold',
  event_id INT NOT NULL, -- ID do evento
  variation_id INT NOT NULL, -- ID da modalidade (variação do evento)
  addons JSON, -- Lista dos addons escolhidos (array de objetos)
  reservation_expiry DATETIME,
  partial_value DECIMAL(10, 2) NOT NULL, -- Valor parcial (valor do produto)
  total_value DECIMAL(10, 2) NOT NULL, -- Valor total (soma total + addons)
  discount DECIMAL(10, 2) DEFAULT 0, -- Valor do desconto aplicado
  final_value DECIMAL(10, 2) NOT NULL, -- Valor final (após o desconto)
  team_name VARCHAR(255), -- Nome da equipe, se houver
  coupons_used JSON, -- Cupons usados no pedido (array de objetos)
  user_data JSON, -- Dados do inscrito como um JSON (nome, cpf, nascimento, etc)
  FOREIGN KEY (user_id) REFERENCES users(id), -- Associa o pedido ao usuário
  FOREIGN KEY (event_id) REFERENCES events(id), -- Associa o pedido ao evento
  FOREIGN KEY (variation_id) REFERENCES variations(id) -- Associa o pedido à variação do evento
);

CREATE TABLE order_notes (
  id INT AUTO_INCREMENT PRIMARY KEY,
  order_id INT NOT NULL, -- ID do pedido associado
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  description TEXT NOT NULL, -- Conteúdo da nota
  type ENUM('private', 'customer', 'system') DEFAULT 'system', -- Tipo da nota
  FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
);




CREATE TABLE coupons (
  id INT AUTO_INCREMENT PRIMARY KEY,
  event_id INT NOT NULL, -- Atrelado a um evento
  code VARCHAR(50) NOT NULL UNIQUE, -- Código único
  discount_type ENUM('percentage', 'fixed') NOT NULL, -- Tipo de desconto
  discount_value DECIMAL(10, 2) NOT NULL, -- Valor do desconto
  expiration_date DATETIME,
  usage_limit INT DEFAULT NULL, -- Quantidade máxima de usos
  usage_count INT DEFAULT 0, -- Quantas vezes já foi usado
  status BOOLEAN DEFAULT TRUE, -- TRUE = ativo, FALSE = inativo
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  created_by INT NOT NULL, -- ID do usuário que criou o cupom
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  updated_by INT NOT NULL -- ID do usuário que atualizou o cupom
);


CREATE TABLE teams (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(255) NOT NULL UNIQUE,  -- Tornando o nome único
  owner_id INT NOT NULL,  -- Usuário responsável pela equipe
  manager_name VARCHAR(255) NOT NULL,  -- Nome do responsável
  manager_email VARCHAR(255) NOT NULL,  -- Email do responsável
  manager_phone VARCHAR(20) NOT NULL,  -- Telefone do responsável
  members JSON,  -- Lista de IDs de usuários que fazem parte da equipe
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (owner_id) REFERENCES users(id)
);




CREATE TABLE tokens (
  id INT AUTO_INCREMENT PRIMARY KEY,           -- Identificador único do token
  user_id INT NOT NULL,                        -- ID do usuário associado ao token
  token VARCHAR(255) NOT NULL,                 -- O token JWT
  type VARCHAR(50) NOT NULL,                   -- Tipo do token (login, reset_password, etc.)
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP, -- Data de criação do token
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP -- Data da última atualização
);

-- Exportação de dados foi desmarcado.

/*!40103 SET TIME_ZONE=IFNULL(@OLD_TIME_ZONE, 'system') */;
/*!40101 SET SQL_MODE=IFNULL(@OLD_SQL_MODE, '') */;
/*!40014 SET FOREIGN_KEY_CHECKS=IFNULL(@OLD_FOREIGN_KEY_CHECKS, 1) */;
/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40111 SET SQL_NOTES=IFNULL(@OLD_SQL_NOTES, 1) */;

