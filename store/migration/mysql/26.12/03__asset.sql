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
