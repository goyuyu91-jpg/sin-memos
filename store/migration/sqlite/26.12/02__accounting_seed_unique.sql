UPDATE accounting_entry SET category_id = (
  SELECT MIN(c2.id) FROM accounting_category c2
  JOIN accounting_category old ON old.id = accounting_entry.category_id
  WHERE c2.owner_id = old.owner_id AND c2.seed_key = old.seed_key
)
WHERE category_id IN (SELECT id FROM accounting_category WHERE seed_key IS NOT NULL);

DELETE FROM accounting_category
WHERE seed_key IS NOT NULL AND id NOT IN (
  SELECT MIN(id) FROM accounting_category WHERE seed_key IS NOT NULL GROUP BY owner_id, seed_key
);

CREATE UNIQUE INDEX ux_accounting_category_seed ON accounting_category(owner_id, seed_key);
