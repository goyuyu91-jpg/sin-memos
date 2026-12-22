CREATE TABLE `fitness_group` (
  `id` VARCHAR(36) NOT NULL PRIMARY KEY,
  `owner_id` INT NOT NULL,
  `title` VARCHAR(256) NOT NULL,
  `seed_key` VARCHAR(32) DEFAULT NULL,
  `sort_order` INT NOT NULL DEFAULT 100,
  `created_ts` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY `idx_fitness_group_owner_title` (`owner_id`, `title`),
  UNIQUE KEY `idx_fitness_group_owner_seed` (`owner_id`, `seed_key`),
  KEY `idx_fitness_group_owner` (`owner_id`, `created_ts`)
);

CREATE TABLE `fitness_exercise` (
  `id` VARCHAR(36) NOT NULL PRIMARY KEY,
  `owner_id` INT NOT NULL,
  `group_id` VARCHAR(36) NOT NULL,
  `title` VARCHAR(256) NOT NULL,
  `created_ts` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY `idx_fitness_exercise_owner_group_title` (`owner_id`, `group_id`, `title`),
  KEY `idx_fitness_exercise_owner_group` (`owner_id`, `group_id`, `created_ts`)
);
