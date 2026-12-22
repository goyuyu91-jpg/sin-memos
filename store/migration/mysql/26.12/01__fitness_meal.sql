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
