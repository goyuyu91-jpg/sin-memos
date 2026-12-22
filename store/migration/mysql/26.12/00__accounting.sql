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
