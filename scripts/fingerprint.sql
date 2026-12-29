-- One line per table (rows and a hash of every row) and per sequence (its last value).
-- Two databases that print the same lines hold the same data. Sequences matter as much as
-- rows: a reset one would hand out an article code a second time.
SET TIME ZONE 'UTC';
SET datestyle = 'ISO, YMD';
SET extra_float_digits = 1;

SELECT line FROM (
SELECT format('table %I.%I rows=%s hash=%s', schemaname, tablename,
         (xpath('/row/rows/text()', found))[1], (xpath('/row/hash/text()', found))[1]) AS line
FROM (
  SELECT schemaname, tablename,
         query_to_xml(format(
           'SELECT count(*) AS rows, md5(coalesce(string_agg(h, '''' ORDER BY h), '''')) AS hash
              FROM (SELECT md5(t::text) AS h FROM %I.%I t) hashed',
           schemaname, tablename), false, true, '') AS found
  FROM pg_tables
  WHERE schemaname NOT IN ('pg_catalog', 'information_schema')
) counted
UNION ALL
SELECT format('sequence %I.%I last=%s', schemaname, sequencename, coalesce(last_value::text, 'unused'))
FROM pg_sequences
) lines
ORDER BY line COLLATE "C";
