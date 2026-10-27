-- Family database: the Verma family, a made-up family tree of 25 people over four generations (SQLite).
-- Every name is invented. parent_id points at the person's parent in the same table (NULL = no parent recorded), so the
-- table is a tree: use it for self joins and recursive queries. Some people are alive (died is NULL). Rebuilt fresh for every lesson.
CREATE TABLE people (
  person_id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  born INTEGER NOT NULL,
  died INTEGER,
  parent_id INTEGER,
  FOREIGN KEY (parent_id) REFERENCES people(person_id)
);
INSERT INTO people VALUES
  (1, 'Gopal Verma', 1931, 2009, NULL),
  (2, 'Kamala Verma', 1935, NULL, NULL),
  (3, 'Ravi Verma', 1958, NULL, 1),
  (4, 'Sheela Verma', 1960, NULL, 1),
  (5, 'Anand Verma', 1963, 2020, 1),
  (6, 'Lakshmi Pai', 1959, NULL, NULL),
  (7, 'Dev Verma', 1984, NULL, 3),
  (8, 'Nisha Verma', 1987, NULL, 3),
  (9, 'Omar Haddad', 1985, NULL, NULL),
  (10, 'Tara Menon', 1986, NULL, 4);
INSERT INTO people VALUES
  (11, 'Joel Menon', 1990, NULL, 4),
  (12, 'Ishaan Verma', 1992, NULL, 5),
  (13, 'Rina Verma', 1995, NULL, 5),
  (14, 'Aria Verma', 2012, NULL, 7),
  (15, 'Kabir Verma', 2015, NULL, 7),
  (16, 'Zara Haddad', 2014, NULL, 8),
  (17, 'Samir Haddad', 2017, NULL, 8),
  (18, 'Leela Menon', 2016, NULL, 10),
  (19, 'Arjun Menon', 2019, NULL, 10),
  (20, 'Maya Verma', 2020, NULL, 12);
INSERT INTO people VALUES
  (21, 'Noel Menon', 2018, NULL, 11),
  (22, 'Pia Verma', 2022, NULL, 14),
  (23, 'Rohan Verma', 2024, NULL, 15),
  (24, 'Uma Verma', 1961, NULL, NULL),
  (25, 'Vivek Verma', 1989, NULL, 24);
