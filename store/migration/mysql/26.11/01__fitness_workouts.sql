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
