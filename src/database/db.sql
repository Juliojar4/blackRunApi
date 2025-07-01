CREATE DATABASE IF NOT EXISTS blackrun CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci;
USE blackrun;


CREATE TABLE events (
    id INT AUTO_INCREMENT PRIMARY KEY,

    title VARCHAR(255) NOT NULL,
    status ENUM('publicado', 'rascunho') DEFAULT 'rascunho',
    description TEXT,
    preview_image TEXT,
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
    postal_code VARCHAR(20),
    city VARCHAR(100) NULL,
    state VARCHAR(100) NULL,
    country VARCHAR(100) NULL,

    -- Organizador
    organizer_name VARCHAR(255),
    organizer_site VARCHAR(255),
    organizer_phone VARCHAR(20),

    -- Info adicionais
    general_info TEXT,
    cloud_photos TEXT,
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
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);


CREATE TABLE orders (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,        -- Quem comprou o pedido
  contact_id INT NULL,    -- contato inscrito no evento
  event_id INT NOT NULL,
  variation_id INT NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  status ENUM('on-hold', 'paid', 'cancelled', 'refund') DEFAULT 'on-hold' NOT NULL,
  addons JSON,
  partial_value DECIMAL(10, 2) NOT NULL,
  total_value DECIMAL(10, 2) NOT NULL,
  discount DECIMAL(10, 2) DEFAULT 0,
  final_value DECIMAL(10, 2) NOT NULL,
  team_name VARCHAR(255),
  discounts_applied JSON,
  stock_reverted BOOLEAN DEFAULT FALSE,
  reservation_expiry DATETIME,
  FOREIGN KEY (user_id) REFERENCES users(id),
  FOREIGN KEY (event_id) REFERENCES events(id),
  FOREIGN KEY (variation_id) REFERENCES variations(id)
);


CREATE TABLE order_meta (
  id INT AUTO_INCREMENT PRIMARY KEY,          -- ID da meta
  order_id INT NOT NULL,                      -- Referência ao pedido (foreign key)
  first_name VARCHAR(255),                    -- Nome do participante
  last_name VARCHAR(255),                     -- Sobrenome do participante
  cpf VARCHAR(20),                            -- CPF do participante
  birth_date DATE,                            -- Data de nascimento
  gender VARCHAR(10),                         -- Sexo do participante
  phone VARCHAR(15),                          -- Celular do participante
  email VARCHAR(255),                         -- Email do participante
  emergency_contact_name VARCHAR(255),        -- Nome do contato de emergência
  emergency_contact_phone VARCHAR(15),        -- Celular do contato de emergência
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP, -- Data de criação
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP, -- Data de atualização
  FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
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


CREATE TABLE carts (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  cart_hash VARCHAR(255) UNIQUE NOT NULL,
  event_id INT NOT NULL,
  variation_id INT NOT NULL,
  quantity INT NOT NULL DEFAULT 1,
  addon_ids JSON,  -- Armazena um array de IDs de addons
  discount_value DECIMAL(10, 2) DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  status BOOLEAN DEFAULT FALSE,
  
  -- Novos campos para valores
  partial_value DECIMAL(10, 2) NOT NULL,
  total_value DECIMAL(10, 2) NOT NULL,
  final_value DECIMAL(10, 2) NOT NULL,
  discounts_applied JSON

);



CREATE TABLE ceps (
  cep VARCHAR(8) PRIMARY KEY,
  logradouro VARCHAR(255) NOT NULL,
  bairro VARCHAR(255),
  localidade VARCHAR(255) NOT NULL,
  uf CHAR(2) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_cep (cep)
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

-- Tabela principal de check-ins
CREATE TABLE event_checkins (
  id INT AUTO_INCREMENT PRIMARY KEY,
  event_id INT NOT NULL,
  created_by INT NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  gifts_quantity INT NULL,
  FOREIGN KEY (event_id) REFERENCES events(id),
  FOREIGN KEY (created_by) REFERENCES users(id),
  UNIQUE KEY unique_event_checkin (event_id)
);

-- Tabela de registros de check-in
CREATE TABLE event_checkin_records (
  id INT AUTO_INCREMENT PRIMARY KEY,
  checkin_id INT NOT NULL,
  event_id INT NOT NULL,
  order_id INT NOT NULL,
  user_id INT NOT NULL,
  order_created_at DATE,
  order_status VARCHAR(20),
  discount DECIMAL(10,2),
  final_value DECIMAL(10,2),
  checked_in BOOLEAN DEFAULT FALSE,
  retrieved_by VARCHAR(100) NULL,
  has_gift BOOLEAN DEFAULT FALSE,
  first_name VARCHAR(100),
  last_name VARCHAR(100),
  cpf VARCHAR(14),
  birth_date DATE,
  gender VARCHAR(20),
  phone VARCHAR(20),
  email VARCHAR(100),
  emergency_contact_name VARCHAR(100),
  emergency_contact_phone VARCHAR(20),
  team_name VARCHAR(255),
  checked_at TIMESTAMP NULL,
  FOREIGN KEY (checkin_id) REFERENCES event_checkins(id),
  FOREIGN KEY (event_id) REFERENCES events(id),
  FOREIGN KEY (order_id) REFERENCES orders(id),
  FOREIGN KEY (user_id) REFERENCES users(id),
  UNIQUE KEY unique_order_checkin (order_id, event_id)
);


-- Tabela principal de check-ins
CREATE TABLE event_checkins (
  id INT AUTO_INCREMENT PRIMARY KEY,
  event_id INT NOT NULL,
  created_by INT NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  gifts_quantity INT NULL,
  FOREIGN KEY (event_id) REFERENCES events(id),
  FOREIGN KEY (created_by) REFERENCES users(id),
  UNIQUE KEY unique_event_checkin (event_id)
);

-- Tabela de registros de check-in final
CREATE TABLE event_checkin_records (
  id INT AUTO_INCREMENT PRIMARY KEY,
  checkin_id INT NOT NULL,
  event_id INT NOT NULL,
  registration_number INT,       -- NUMERO
  full_name VARCHAR(255),        -- Nome completo
  cpf VARCHAR(14),               -- CPF
  birth_date DATE,               -- Data de nascimento
  gender VARCHAR(20),            -- Sexo
  modality VARCHAR(50),          -- Modalidade
  phone VARCHAR(20),             -- Celular
  tshirt_size VARCHAR(50),       -- Camisetas (mudei addons para tshirt_size)
  team_name VARCHAR(255),        -- EQUIPE
  has_gift BOOLEAN DEFAULT FALSE,-- BRINDE
  email VARCHAR(100),            -- EMAIL (adicional)
  extra_data JSON,               -- Campos adicionais que possam surgir no futuro
  checked_in BOOLEAN DEFAULT FALSE,
  retrieved_by VARCHAR(100) NULL,
  checked_at TIMESTAMP NULL,
  FOREIGN KEY (checkin_id) REFERENCES event_checkins(id),
  FOREIGN KEY (event_id) REFERENCES events(id)
);


  stock_reverted BOOLEAN DEFAULT FALSE,
  reservation_expiry DATETIME,