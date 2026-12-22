-- system_setting
CREATE TABLE `system_setting` (
  `name` VARCHAR(256) NOT NULL PRIMARY KEY,
  `value` LONGTEXT NOT NULL,
  `description` TEXT NOT NULL
);

-- user
CREATE TABLE `user` (
  `id` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `created_ts` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_ts` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `row_status` VARCHAR(256) NOT NULL DEFAULT 'NORMAL',
  `username` VARCHAR(256) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL UNIQUE,
  `role` VARCHAR(256) NOT NULL DEFAULT 'USER',
  `email` VARCHAR(256) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL,
  `nickname` VARCHAR(256) NOT NULL DEFAULT '',
  `password_hash` VARCHAR(256) NOT NULL,
  `avatar_url` LONGTEXT NOT NULL,
  `description` VARCHAR(256) NOT NULL DEFAULT ''
);

CREATE UNIQUE INDEX `idx_user_email` ON `user` (`email`);

-- Sin fitness catalog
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

CREATE TABLE `fitness_workout` (
  `id` VARCHAR(36) NOT NULL PRIMARY KEY,
  `owner_id` INT NOT NULL,
  `workout_date` VARCHAR(10) NOT NULL,
  `exercise_id` VARCHAR(36) NOT NULL,
  `group_title` VARCHAR(256) NOT NULL,
  `exercise_title` VARCHAR(256) NOT NULL,
  `created_ts` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY `idx_fitness_workout_owner_date` (`owner_id`, `workout_date`, `created_ts`, `id`)
);

CREATE TABLE `fitness_workout_set` (
  `workout_id` VARCHAR(36) NOT NULL,
  `set_number` INT NOT NULL,
  `weight_grams` BIGINT NOT NULL,
  `reps` INT DEFAULT NULL,
  PRIMARY KEY (`workout_id`, `set_number`),
  CONSTRAINT `chk_fitness_weight` CHECK (`weight_grams` >= 0),
  CONSTRAINT `chk_fitness_reps` CHECK (`reps` > 0)
);

-- user_setting
CREATE TABLE `user_setting` (
  `user_id` INT NOT NULL,
  `key` VARCHAR(256) NOT NULL,
  `value` LONGTEXT NOT NULL,
  UNIQUE(`user_id`,`key`)
);

-- space
CREATE TABLE `space` (
  `id` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `uid` VARCHAR(256) NOT NULL UNIQUE,
  `title` TEXT NOT NULL,
  `description` TEXT NOT NULL,
  `payload` JSON NOT NULL
);

-- space membership
CREATE TABLE `space_member` (
  `space_id` INT NOT NULL,
  `user_id` INT NOT NULL,
  `status` VARCHAR(256) NOT NULL,
  `role` VARCHAR(256) NOT NULL CHECK (`role` IN ('ADMIN', 'USER')),
  PRIMARY KEY (`space_id`, `user_id`)
);

CREATE INDEX `idx_space_member_user_id` ON `space_member`(`user_id`, `space_id`);

-- memo
CREATE TABLE `memo` (
  `id` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `uid` VARCHAR(256) NOT NULL UNIQUE,
  `creator_id` INT NOT NULL,
  `created_ts` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_ts` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `row_status` VARCHAR(256) NOT NULL DEFAULT 'NORMAL',
  `content` TEXT NOT NULL,
  `visibility` VARCHAR(256) NOT NULL DEFAULT 'PRIVATE',
  `pinned` BOOLEAN NOT NULL DEFAULT FALSE,
  `payload` JSON NOT NULL,
  `space_id` INT DEFAULT NULL
);

CREATE INDEX `idx_memo_space_id` ON `memo`(`space_id`, `row_status`, `created_ts`, `id`);
CREATE INDEX `idx_memo_creator_id` ON `memo`(`creator_id`);

-- memo_relation
CREATE TABLE `memo_relation` (
  `memo_id` INT NOT NULL,
  `related_memo_id` INT NOT NULL,
  `type` VARCHAR(256) NOT NULL,
  UNIQUE(`memo_id`,`related_memo_id`,`type`)
);

CREATE INDEX `idx_memo_relation_related_type_memo`
  ON `memo_relation`(`related_memo_id`, `type`, `memo_id`);

-- attachment
CREATE TABLE `attachment` (
  `id` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `uid` VARCHAR(256) NOT NULL UNIQUE,
  `creator_id` INT NOT NULL,
  `created_ts` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_ts` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `filename` TEXT NOT NULL,
  `blob` MEDIUMBLOB,
  `type` VARCHAR(256) NOT NULL DEFAULT '',
  `size` INT NOT NULL DEFAULT '0',
  `memo_id` INT DEFAULT NULL,
  `storage_type` VARCHAR(256) NOT NULL DEFAULT '',
  `reference` TEXT NOT NULL DEFAULT (''),
  `payload` TEXT NOT NULL
);

CREATE INDEX `idx_attachment_creator_id` ON `attachment`(`creator_id`);

-- idp
CREATE TABLE `idp` (
  `id` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `uid` VARCHAR(256) NOT NULL UNIQUE,
  `name` TEXT NOT NULL,
  `type` TEXT NOT NULL,
  `identifier_filter` VARCHAR(256) NOT NULL DEFAULT '',
  `config` TEXT NOT NULL
);

-- inbox
CREATE TABLE `inbox` (
  `id` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `created_ts` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `sender_id` INT NOT NULL,
  `receiver_id` INT NOT NULL,
  `status` TEXT NOT NULL,
  `message` TEXT NOT NULL
);

-- memo reaction
CREATE TABLE `reaction` (
  `id` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `created_ts` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `creator_id` INT NOT NULL,
  `memo_id` INT NOT NULL,
  `reaction_type` VARCHAR(256) NOT NULL,
  UNIQUE(`creator_id`,`memo_id`,`reaction_type`)
);

-- memo_share
CREATE TABLE `memo_share` (
  `id`         INT          NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `uid`        VARCHAR(255) NOT NULL UNIQUE,
  `memo_id`    INT          NOT NULL,
  `creator_id` INT          NOT NULL,
  `created_ts` BIGINT       NOT NULL DEFAULT (UNIX_TIMESTAMP()),
  `expires_ts` BIGINT       DEFAULT NULL,
  FOREIGN KEY (`memo_id`) REFERENCES `memo`(`id`) ON DELETE CASCADE
);

CREATE INDEX `idx_memo_share_memo_id` ON `memo_share`(`memo_id`);

-- user_identity
CREATE TABLE `user_identity` (
  `id`         INT          NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `user_id`    INT          NOT NULL,
  `provider`   VARCHAR(256) NOT NULL,
  `extern_uid` VARCHAR(256) NOT NULL,
  `created_ts` BIGINT       NOT NULL DEFAULT (UNIX_TIMESTAMP()),
  `updated_ts` BIGINT       NOT NULL DEFAULT (UNIX_TIMESTAMP()),
  UNIQUE (`provider`, `extern_uid`),
  UNIQUE (`user_id`, `provider`)
);

CREATE INDEX `idx_user_identity_user_id` ON `user_identity`(`user_id`);

CREATE TABLE `schedule_todo` (
  `id` VARCHAR(36) NOT NULL PRIMARY KEY,
  `owner_id` INT NOT NULL,
  `title` VARCHAR(256) NOT NULL,
  `notes` TEXT NOT NULL,
  `day` VARCHAR(10) NOT NULL,
  `start_time` VARCHAR(5) DEFAULT NULL,
  `end_time` VARCHAR(5) DEFAULT NULL,
  `completed` TINYINT NOT NULL DEFAULT 0,
  `priority` INT NOT NULL DEFAULT 0,
  `created_ts` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY `idx_schedule_todo_owner_day` (`owner_id`, `day`, `created_ts`, `id`)
);

CREATE TABLE `schedule_event` (
  `id` VARCHAR(36) NOT NULL PRIMARY KEY,
  `owner_id` INT NOT NULL,
  `title` VARCHAR(256) NOT NULL,
  `notes` TEXT NOT NULL,
  `day` VARCHAR(10) NOT NULL,
  `start_time` VARCHAR(5) NOT NULL,
  `end_time` VARCHAR(5) NOT NULL,
  `created_ts` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY `idx_schedule_event_owner_day` (`owner_id`, `day`, `start_time`, `id`)
);

CREATE TABLE `accounting_category` (
  `id` VARCHAR(36) NOT NULL PRIMARY KEY,
  `owner_id` INT NOT NULL,
  `title` VARCHAR(80) NOT NULL,
  `direction` VARCHAR(3) NOT NULL,
  `seed_key` VARCHAR(64) DEFAULT NULL,
  `created_ts` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY `idx_accounting_category_owner` (`owner_id`, `direction`, `created_ts`, `id`),
  CONSTRAINT `chk_accounting_category_direction` CHECK (`direction` IN ('in', 'out'))
);

CREATE TABLE `accounting_entry` (
  `id` VARCHAR(36) NOT NULL PRIMARY KEY,
  `owner_id` INT NOT NULL,
  `entry_date` VARCHAR(10) NOT NULL,
  `direction` VARCHAR(3) NOT NULL,
  `amount_cents` BIGINT NOT NULL,
  `category_id` VARCHAR(36) NOT NULL,
  `category_title` VARCHAR(80) NOT NULL,
  `account_title` VARCHAR(80) NOT NULL DEFAULT '',
  `notes` TEXT NOT NULL,
  `created_ts` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY `idx_accounting_entry_owner_date` (`owner_id`, `entry_date`, `created_ts`, `id`),
  CONSTRAINT `chk_accounting_entry_direction` CHECK (`direction` IN ('in', 'out')),
  CONSTRAINT `chk_accounting_entry_amount` CHECK (`amount_cents` > 0)
);

CREATE TABLE `fitness_meal` (
  `id` VARCHAR(36) NOT NULL PRIMARY KEY,
  `owner_id` INT NOT NULL,
  `meal_date` VARCHAR(10) NOT NULL,
  `meal_type` VARCHAR(12) NOT NULL,
  `title` VARCHAR(160) NOT NULL,
  `kcal` INT DEFAULT NULL,
  `notes` TEXT NOT NULL,
  `created_ts` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY `idx_fitness_meal_owner_date` (`owner_id`, `meal_date`, `created_ts`, `id`),
  CONSTRAINT `chk_fitness_meal_type` CHECK (`meal_type` IN ('breakfast', 'lunch', 'dinner', 'snack')),
  CONSTRAINT `chk_fitness_meal_kcal` CHECK (`kcal` >= 0)
);

CREATE UNIQUE INDEX ux_accounting_category_seed ON accounting_category(owner_id, seed_key);

CREATE TABLE `asset_account` (
  `id` VARCHAR(36) NOT NULL PRIMARY KEY,
  `owner_id` INT NOT NULL,
  `title` VARCHAR(80) NOT NULL,
  `kind` VARCHAR(8) NOT NULL,
  `notes` VARCHAR(500) NOT NULL DEFAULT '',
  `created_ts` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY `idx_asset_account_owner` (`owner_id`, `created_ts`, `id`),
  CONSTRAINT `chk_asset_account_kind` CHECK (`kind` IN ('cash', 'bank', 'invest', 'property', 'other'))
);
CREATE TABLE `asset_snapshot` (
  `id` VARCHAR(36) NOT NULL PRIMARY KEY,
  `owner_id` INT NOT NULL,
  `account_id` VARCHAR(36) NOT NULL,
  `snap_date` VARCHAR(10) NOT NULL,
  `amount_cents` BIGINT NOT NULL,
  `created_ts` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY `ux_asset_snapshot_day` (`owner_id`, `account_id`, `snap_date`),
  KEY `idx_asset_snapshot_owner_account` (`owner_id`, `account_id`, `snap_date`, `id`)
);
CREATE TABLE `habit` (
  `id` VARCHAR(36) NOT NULL PRIMARY KEY,
  `owner_id` INT NOT NULL,
  `title` VARCHAR(80) NOT NULL,
  `notes` VARCHAR(500) NOT NULL DEFAULT '',
  `archived` BOOLEAN NOT NULL DEFAULT FALSE,
  `created_ts` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY `idx_habit_owner` (`owner_id`, `created_ts`, `id`)
);

CREATE TABLE `habit_log` (
  `id` VARCHAR(36) NOT NULL PRIMARY KEY,
  `owner_id` INT NOT NULL,
  `habit_id` VARCHAR(36) NOT NULL,
  `log_date` VARCHAR(10) NOT NULL,
  `created_ts` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY `ux_habit_log_day` (`owner_id`, `habit_id`, `log_date`),
  KEY `idx_habit_log_owner` (`owner_id`, `habit_id`, `log_date`)
);

CREATE TABLE `body_metric` (
  `id` VARCHAR(36) NOT NULL PRIMARY KEY,
  `owner_id` INT NOT NULL,
  `metric_date` VARCHAR(10) NOT NULL,
  `weight_grams` INT DEFAULT NULL,
  `body_fat_x10` INT DEFAULT NULL,
  `sleep_minutes` INT DEFAULT NULL,
  `steps` INT DEFAULT NULL,
  `notes` VARCHAR(500) NOT NULL DEFAULT '',
  `created_ts` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY `ux_body_metric_day` (`owner_id`, `metric_date`),
  KEY `idx_body_metric_owner` (`owner_id`, `metric_date`)
);


CREATE TABLE sin_preference (
  owner_id INT NOT NULL,
  pref_key VARCHAR(100) NOT NULL,
  pref_value TEXT NOT NULL,
  updated_ts BIGINT NOT NULL DEFAULT (UNIX_TIMESTAMP()),
  PRIMARY KEY (owner_id, pref_key)
);
