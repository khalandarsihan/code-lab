# SQL gap audit

What the SQL Beginner course (`sql-fundamentals`) teaches today, what is thin or missing, and which topics follow in the Intermediate and Advanced courses.
This describes the content, read from the lesson files and the two databases. It makes no claim about any curriculum, syllabus or exam board.
Beginner is not edited by this job.

## What Beginner covers

`sql-fundamentals`: Grades 9-12, 8 lessons, 32 code tasks (4 each), about 6 hours. Every task is SQL run in the browser (sql.js) and checked against the result set or the database afterwards. The databases are `school` (5 tables) and `cricket` (4 tables).

| Lesson | Grade | Database | Ideas met (read from the canonical solutions) |
| --- | --- | --- | --- |
| SELECT and columns | 9 | school | `SELECT *`, named columns, `DISTINCT` |
| WHERE | 9 | cricket | `=`, `>=`, `AND`/`OR` with brackets, `LIKE 'A%'` |
| ORDER BY and LIMIT | 9 | school | `ORDER BY` (`DESC`), `LIMIT`, filter then sort then limit |
| Aggregates | 10 | cricket | `COUNT(*)`, `SUM`, `AVG`, `MAX`, `MIN`, `AS` |
| GROUP BY and HAVING | 10 | school | `GROUP BY`, `HAVING COUNT(*) > n` |
| INNER JOIN | 10 | school | `INNER JOIN ... ON`, two joins in one query, join plus `GROUP BY` |
| INSERT, UPDATE, DELETE | 11 | cricket | `INSERT ... VALUES`, `UPDATE ... WHERE`, `DELETE ... WHERE` |
| CREATE TABLE | 11 | school | `CREATE TABLE`, `PRIMARY KEY`, a two-column primary key, `FOREIGN KEY`, multi-row `INSERT` |

Task checks used today: `resultEquals`, `columnsEqual`, `rowCount`, `sourceIncludes`/`sourceExcludes`, and `afterQuery` (one read-only query after the student's statements). Every task is "write a statement"; there is no "predict the rows", no "find the bug" and no non-code task in the SQL lessons.

## What is thin or missing

Nothing in the 32 solutions uses any of these:

* **`LEFT JOIN`**, joining a table to itself, and what an unmatched row looks like.
* **`NULL` handling.** The databases contain NULLs (10 in `school.sql`, 14 in `cricket.sql`) but no task asks `IS NULL`, `COALESCE` or how `COUNT(col)` differs from `COUNT(*)`.
* **`CASE`**, string functions (`UPPER`, `LENGTH`, `SUBSTR`, `||`) and date functions (`strftime`, `date`).
* **Subqueries** (`IN`, scalar, correlated) and **set operations** (`UNION`, `INTERSECT`, `EXCEPT`).
* **Safe changes.** DML tasks run straight away; there is no "what would this change?" preview with `SELECT`, and no deliberate missing-`WHERE` mistake to learn from.
* **Constraints beyond keys**: `NOT NULL`, `UNIQUE`, `CHECK`, `DEFAULT`; `ALTER TABLE`; `DROP`.
* **Views, indexes, transactions, triggers** and table design (normalisation).
* **Window functions and CTEs.**
* **Debugging and reading queries.** No broken query to fix, no "how many rows will this return?" question.
* **Data shape.** Both databases are small and fairly clean: `marks` has NULL scores, but there are no duplicate people, no tree-shaped data, and the tables do not suit orders, stock or hierarchy topics.

## What follows naturally

Intermediate starts from "can SELECT, filter, sort, group, INNER JOIN, and insert/update/delete a row". Because Beginner has only touched joins and grouping once each, Intermediate revisits them briefly before going further. New datasets (a school with enrolments and attendance, a small shop, and a family tree with categories) hold the NULLs, duplicates, dates and hierarchies those topics need.

**SQL Intermediate (Grades 9-11)** `sql-intermediate`

1. Joins again: `INNER JOIN` and `LEFT JOIN`, and why rows go missing
2. `GROUP BY`, `HAVING` and aggregates across joined tables
3. Subqueries
4. `NULL`, `COALESCE` and `CASE`
5. String and date functions (SQLite versions)
6. `INSERT`, `UPDATE` and `DELETE` safely, with a "what would this change?" preview
7. Creating tables with keys and constraints
8. Set operations: `UNION`, `INTERSECT`, `EXCEPT`
9. Mini-project in checkpoints: answer the school's questions (two lessons)

**SQL Advanced (Grades 10-12)** `sql-advanced`, which assumes the Intermediate topics:

1. CTEs (`WITH`)
2. Recursive CTEs (family tree, category tree) with runaway protection
3. Window functions: `ROW_NUMBER`, `RANK`, running totals, partitions
4. `LAG` and `LEAD`
5. Views
6. Indexes and `EXPLAIN QUERY PLAN`
7. Transactions: `BEGIN`, `COMMIT`, `ROLLBACK`
8. Triggers
9. Normalisation (1NF to 3NF) with a table-design task
10. Final project in checkpoints, with a rubric

## SQLite and MySQL/MariaDB

The courses teach **SQLite** (that is what runs in the browser and in the marker). The Frappe framework that hosts Code Lab uses MariaDB, so the courses do not cover MySQL/MariaDB; the lessons say where the two differ, and the README has a short teacher note.
