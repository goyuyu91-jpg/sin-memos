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
