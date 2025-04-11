--criar eventos
CREATE TABLE events (
    id INT AUTO_INCREMENT PRIMARY KEY,

    -- Dados principais
    title VARCHAR(255) NOT NULL,
    status ENUM('publicado', 'rascunho') DEFAULT 'rascunho',
    description TEXT,
    highlight_image TEXT,

    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    owner_event INT NOT NULL,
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
    price DECIMAL(10,2),
    route_description TEXT,
    official_photo TEXT,            -- Link externo
    FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE
);


CREATE TABLE tags (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(50)
);

CREATE TABLE event_tags (
    event_id INT NOT NULL,
    tag_id INT NOT NULL,
    PRIMARY KEY (event_id, tag_id),
    FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE,
    FOREIGN KEY (tag_id) REFERENCES tags(id) ON DELETE CASCADE
);

--------------------------------------
CREATE TABLE events (
    id INT AUTO_INCREMENT PRIMARY KEY,

    -- Dados principais
    title VARCHAR(255) NOT NULL,
    description TEXT,
    highlight_image TEXT,
    start_date DATE,
    end_date DATE,
    start_time TIME,
    end_time TIME,
    opening_datetime DATETIME,
    closing_datetime DATETIME,

    -- Local
    location_name VARCHAR(255),
    full_address TEXT,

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
    status ENUM('publicado', 'rascunho') DEFAULT 'rascunho',
    visibility ENUM('publico', 'privado') DEFAULT 'publico',

    -- JSONs
    sponsors JSON,                 -- Array de {title, link, image}
    ads JSON,                      -- {image1, image2}
    results JSON                   -- {title, pdf}
);


CREATE TABLE modalities (
    id INT AUTO_INCREMENT PRIMARY KEY,
    event_id INT NOT NULL,
    title VARCHAR(255),
    price DECIMAL(10,2),
    route_description TEXT,
    official_photo TEXT,            -- Link externo
    FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE
);


CREATE TABLE tags (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(50)
);

CREATE TABLE event_tags (
    event_id INT NOT NULL,
    tag_id INT NOT NULL,
    PRIMARY KEY (event_id, tag_id),
    FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE,
    FOREIGN KEY (tag_id) REFERENCES tags(id) ON DELETE CASCADE
);

{
  "title": "Desafio das Trilhas",
  "description": "Corrida em trilha com diversos níveis.",
  "highlight_image": "https://site.com/img.jpg",
  "start_date": "2025-08-10",
  "end_date": "2025-08-10",
  "start_time": "07:00",
  "end_time": "12:00",
  "opening_datetime": "2025-08-01T08:00:00",
  "closing_datetime": "2025-08-09T18:00:00",
  "location_name": "Parque Natural",
  "full_address": "Estrada das Trilhas, KM 12 - Serra Verde",
  "organizer_name": "Trail Eventos",
  "organizer_site": "https://traileventos.com",
  "organizer_phone": "(31) 99999-8888",
  "general_info": "Use tênis apropriado.",
  "official_photos": "https://site.com/foto1.jpg,https://site.com/foto2.jpg",
  "rules": "É obrigatório o uso de número de peito.",
  "general_notice": "Evite deixar lixo na trilha.",
  "important_notice": "Chegar 1h antes do início.",
  "hide_price": false,
  "status": "publicado",
  "visibility": "publico",
  "sponsors": [
    {
      "title": "Montanha Co.",
      "link": "https://montanha.com",
      "image": "https://montanha.com/logo.png"
    }
  ],
  "ads": {
    "image1": "https://site.com/ads/ad1.jpg",
    "image2": "https://site.com/ads/ad2.jpg"
  },
  "results": {
    "title": "Resultados Gerais",
    "pdf": "https://site.com/resultados.pdf"
  },
  "modalities": [
    {
      "title": "Trilha Curta - 5KM",
      "price": 70,
      "route_description": "Trilha leve, terreno plano.",
      "official_photo": "https://site.com/percurso/5km.jpg"
    },
    {
      "title": "Trilha Longa - 10KM",
      "price": 100,
      "route_description": "Subidas, terreno irregular.",
      "official_photo": "https://site.com/percurso/10km.jpg"
    }
  ],
  "tags": ["corrida", "trilha", "aventura"]
}


-- Copiando estrutura para tabela blackrun.users
CREATE TABLE IF NOT EXISTS `users` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `role` varchar(20) DEFAULT 'usuario',
  `name` varchar(100) NOT NULL,
  `email` varchar(255) NOT NULL,
  `password` varchar(255) NOT NULL,
  `created_at` datetime DEFAULT current_timestamp(),
  `endereco` varchar(80) DEFAULT NULL,
  `numerocasa` int(11) DEFAULT NULL,
  `bairro` varchar(50) DEFAULT NULL,
  `cep` char(8) DEFAULT NULL,
  `cidade` varchar(50) DEFAULT NULL,
  `estado` char(2) DEFAULT NULL,
  `pais` varchar(50) DEFAULT NULL,
  `telefone` bigint(20) DEFAULT NULL,
  `contatoemergencia` bigint(20) DEFAULT NULL,
  `nomecontatodeemergencia` varchar(50) DEFAULT NULL,
  `datanascimento` date DEFAULT NULL,
  `sexo` enum('Masculino','Feminino','Outro','Prefiro não dizer') DEFAULT NULL,
  `aceitarecebermkt` tinyint(1) DEFAULT NULL,
  PRIMARY KEY (`id`) USING BTREE,
  UNIQUE KEY `email` (`email`) USING BTREE,
  KEY `idx_created_at` (`created_at`)
) ENGINE=InnoDB AUTO_INCREMENT=10 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- Exportação de dados foi desmarcado.

/*!40103 SET TIME_ZONE=IFNULL(@OLD_TIME_ZONE, 'system') */;
/*!40101 SET SQL_MODE=IFNULL(@OLD_SQL_MODE, '') */;
/*!40014 SET FOREIGN_KEY_CHECKS=IFNULL(@OLD_FOREIGN_KEY_CHECKS, 1) */;
/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*novo criar*/;

-- --------------------------------------------------------
-- Servidor:                     192.168.5.13
-- Versão do servidor:           10.11.11-MariaDB-0ubuntu0.24.04.2 - Ubuntu 24.04
-- OS do Servidor:               debian-linux-gnu
-- HeidiSQL Versão:              12.8.0.6908
-- --------------------------------------------------------

/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET NAMES utf8 */;
/*!50503 SET NAMES utf8mb4 */;
/*!40103 SET @OLD_TIME_ZONE=@@TIME_ZONE */;
/*!40103 SET TIME_ZONE='+00:00' */;
/*!40014 SET @OLD_FOREIGN_KEY_CHECKS=@@FOREIGN_KEY_CHECKS, FOREIGN_KEY_CHECKS=0 */;
/*!40101 SET @OLD_SQL_MODE=@@SQL_MODE, SQL_MODE='NO_AUTO_VALUE_ON_ZERO' */;
/*!40111 SET @OLD_SQL_NOTES=@@SQL_NOTES, SQL_NOTES=0 */;


CREATE TABLE IF NOT EXISTS `users` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `role` varchar(20) DEFAULT 'usuario',
  `name` varchar(100) NOT NULL,
  `email` varchar(255) NOT NULL,
  `password` varchar(255) NOT NULL,
  `created_at` datetime DEFAULT current_timestamp(),
  `endereco` varchar(80) DEFAULT NULL,
  `numerocasa` int(11) DEFAULT NULL,
  `bairro` varchar(50) DEFAULT NULL,
  `cep` char(8) DEFAULT NULL,
  `cidade` varchar(50) DEFAULT NULL,
  `estado` char(2) DEFAULT NULL,
  `pais` varchar(50) DEFAULT NULL,
  `telefone` bigint(20) DEFAULT NULL,
  `contatoemergencia` bigint(20) DEFAULT NULL,
  `nomecontatodeemergencia` varchar(50) DEFAULT NULL,
  `datanascimento` date DEFAULT NULL,
  `sexo` enum('Masculino','Feminino','Outro','Prefiro não dizer') DEFAULT NULL,
  `aceitarecebermkt` tinyint(1) DEFAULT NULL,
  PRIMARY KEY (`id`) USING BTREE,
  UNIQUE KEY `email` (`email`) USING BTREE,
  KEY `idx_created_at` (`created_at`)
) ENGINE=InnoDB AUTO_INCREMENT=1 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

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
  `address` varchar(80) DEFAULT NULL,
  `house_number` int(11) DEFAULT NULL,
  `neighborhood` varchar(50) DEFAULT NULL,
  `postal_code` varchar(10) DEFAULT NULL,
  `city` varchar(50) DEFAULT NULL,
  `state` char(2) DEFAULT NULL,
  `country` varchar(50) DEFAULT NULL,
  `phone` bigint(20) DEFAULT NULL,
  `emergency_contact_phone` bigint(20) DEFAULT NULL,
  `emergency_contact_name` varchar(50) DEFAULT NULL,
  `birth_date` date DEFAULT NULL,
  `gender` enum('Male','Female','Other','Prefer not to say') DEFAULT NULL,
  `marketing_opt_in` tinyint(1) DEFAULT NULL,
  PRIMARY KEY (`id`) USING BTREE,
  UNIQUE KEY `email` (`email`) USING BTREE,
  KEY `idx_created_at` (`created_at`),
  KEY `FK_updated_by` (`updated_by`),
  CONSTRAINT `FK_updated_by` FOREIGN KEY (`updated_by`) REFERENCES `users` (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=1 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- Exportação de dados foi desmarcado.

/*!40103 SET TIME_ZONE=IFNULL(@OLD_TIME_ZONE, 'system') */;
/*!40101 SET SQL_MODE=IFNULL(@OLD_SQL_MODE, '') */;
/*!40014 SET FOREIGN_KEY_CHECKS=IFNULL(@OLD_FOREIGN_KEY_CHECKS, 1) */;
/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40111 SET SQL_NOTES=IFNULL(@OLD_SQL_NOTES, 1) */;

