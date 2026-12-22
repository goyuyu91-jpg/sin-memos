CREATE TABLE `schedule_todo` (
  `id` VARCHAR(36) NOT NULL PRIMARY KEY,
  `owner_id` INT NOT NULL,
  `title` VARCHAR(256) NOT NULL,
  `notes` TEXT NOT NULL,
  `day` VARCHAR(10) NOT NULL,
  `start_time` VARCHAR(5) DEFAULT NULL,
  `end_time` VARCHAR(5) DEFAULT NULL,
  `completed` TINYINT NOT NULL DEFAULT 0,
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
