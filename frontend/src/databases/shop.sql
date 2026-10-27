-- Shop database: Sunrise Stores, a made-up small shop with a category tree, products, customers, orders and order lines (SQLite).
-- Every name is invented. It has NULLs on purpose (no email, no city, a guest order, not shipped yet), a customer
-- who signed up twice, an order line entered twice, and a year of order dates for grouping by month. Rebuilt fresh for every lesson.
CREATE TABLE categories (
  category_id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  parent_id INTEGER,
  FOREIGN KEY (parent_id) REFERENCES categories(category_id)
);
CREATE TABLE products (
  product_id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  category_id INTEGER NOT NULL,
  price REAL NOT NULL,
  stock INTEGER NOT NULL,
  discontinued INTEGER NOT NULL DEFAULT 0,
  FOREIGN KEY (category_id) REFERENCES categories(category_id)
);
CREATE TABLE customers (
  customer_id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT,
  city TEXT,
  joined_on TEXT NOT NULL
);
CREATE TABLE orders (
  order_id INTEGER PRIMARY KEY,
  customer_id INTEGER,
  order_date TEXT NOT NULL,
  status TEXT NOT NULL,
  shipped_on TEXT,
  FOREIGN KEY (customer_id) REFERENCES customers(customer_id)
);
CREATE TABLE order_items (
  item_id INTEGER PRIMARY KEY,
  order_id INTEGER NOT NULL,
  product_id INTEGER NOT NULL,
  quantity INTEGER NOT NULL,
  unit_price REAL NOT NULL,
  FOREIGN KEY (order_id) REFERENCES orders(order_id),
  FOREIGN KEY (product_id) REFERENCES products(product_id)
);
INSERT INTO categories VALUES
  (1, 'Food', NULL),
  (2, 'Stationery', NULL),
  (3, 'Home', NULL),
  (4, 'Snacks', 1),
  (5, 'Drinks', 1),
  (6, 'Pens', 2),
  (7, 'Paper', 2),
  (8, 'Kitchen', 3),
  (9, 'Chips', 4),
  (10, 'Biscuits', 4);
INSERT INTO categories VALUES
  (11, 'Tea and coffee', 5),
  (12, 'Notebooks', 7);
INSERT INTO products VALUES
  (1, 'Salted chips', 9, 1.2, 120, 0),
  (2, 'Spicy chips', 9, 1.3, 80, 0),
  (3, 'Butter biscuits', 10, 0.9, 200, 0),
  (4, 'Oat biscuits', 10, 1.1, 60, 0),
  (5, 'Masala tea 250g', 11, 3.5, 45, 0),
  (6, 'Instant coffee', 11, 4.8, 30, 0),
  (7, 'Orange juice 1L', 5, 2.2, 70, 0),
  (8, 'Lemon soda', 5, 0.8, 150, 1),
  (9, 'Blue pen', 6, 0.4, 500, 0),
  (10, 'Black pen', 6, 0.4, 480, 0);
INSERT INTO products VALUES
  (11, 'Gel pen set', 6, 3.0, 90, 0),
  (12, 'A4 paper pack', 7, 5.5, 40, 0),
  (13, 'Sticky notes', 7, 1.7, 100, 0),
  (14, 'Spiral notebook', 12, 2.4, 150, 0),
  (15, 'Plain notebook', 12, 1.9, 0, 0),
  (16, 'Steel bowl', 8, 4.2, 25, 0),
  (17, 'Wooden spoon', 8, 1.5, 0, 1),
  (18, 'Lunch box', 8, 6.9, 35, 0),
  (19, 'Water bottle', 3, 5.2, 55, 0),
  (20, 'Desk lamp', 3, 12.5, 12, 0);
INSERT INTO customers VALUES
  (1, 'Asha Rao', 'asha.rao@mail.example', 'Kollam', '2024-11-30'),
  (2, 'Bilal Sheikh', 'bilal.sheikh@mail.example', 'Kochi', '2025-10-09'),
  (3, 'Chitra Nair', 'chitra.nair@mail.example', 'Thrissur', '2025-04-06'),
  (4, 'Dinesh Kumar', 'dinesh.kumar@mail.example', 'Kannur', '2024-08-31'),
  (5, 'Elena Costa', 'elena.costa@mail.example', 'Alappuzha', '2025-02-23'),
  (6, 'Farid Ali', NULL, 'Thrissur', '2025-05-09'),
  (7, 'Gauri Das', 'gauri.das@mail.example', 'Kollam', '2024-06-07'),
  (8, 'Hugo Martin', 'hugo.martin@mail.example', NULL, '2025-07-03'),
  (9, 'Indu Varma', 'indu.varma@mail.example', 'Kollam', '2025-02-03'),
  (10, 'Jaya Singh', 'jaya.singh@mail.example', 'Thrissur', '2025-07-06');
INSERT INTO customers VALUES
  (11, 'Meera Das', 'meera.das@mail.example', 'Kochi', '2025-04-22'),
  (12, 'Lata Menon', NULL, 'Kollam', '2025-01-22'),
  (13, 'Meena Das', 'meena.das@mail.example', 'Thrissur', '2025-01-27'),
  (14, 'Nikhil Pai', 'nikhil.pai@mail.example', 'Alappuzha', '2025-06-07'),
  (15, 'Olga Petrov', 'olga.petrov@mail.example', 'Alappuzha', '2025-01-31'),
  (16, 'Pooja Iyer', 'pooja.iyer@mail.example', 'Kochi', '2025-06-28'),
  (17, 'Qasim Raza', 'qasim.raza@mail.example', 'Kochi', '2025-09-18'),
  (18, 'Rhea Paul', NULL, 'Kochi', '2025-09-21'),
  (19, 'Sunil Thomas', 'sunil.thomas@mail.example', 'Kollam', '2024-07-28'),
  (20, 'Tina Joseph', 'tina.joseph@mail.example', 'Kochi', '2024-11-06');
INSERT INTO customers VALUES
  (21, 'Uma Devi', 'uma.devi@mail.example', NULL, '2025-09-24'),
  (22, 'Vikram Roy', 'vikram.roy@mail.example', 'Kochi', '2024-08-20'),
  (23, 'Wendy Lau', 'wendy.lau@mail.example', 'Alappuzha', '2025-01-15'),
  (24, 'Xavier Dsouza', NULL, 'Thrissur', '2024-10-30'),
  (25, 'Yasmin Khan', 'yasmin.khan@mail.example', 'Kollam', '2025-08-13'),
  (26, 'Zane Cole', 'zane.cole@mail.example', 'Thrissur', '2024-09-05'),
  (27, 'Meera Das', 'meera.das@mail.example', 'Thrissur', '2025-07-17'),
  (28, 'Arun Bhat', 'arun.bhat@mail.example', 'Kollam', '2025-05-12'),
  (29, 'Beena Mohan', 'beena.mohan@mail.example', 'Kochi', '2025-10-01'),
  (30, 'Carlos Ruiz', NULL, 'Kollam', '2024-06-28');
INSERT INTO orders VALUES
  (1, 25, '2025-01-08', 'delivered', '2025-01-11'),
  (2, 6, '2025-01-10', 'delivered', '2025-01-12'),
  (3, 15, '2025-01-13', 'delivered', '2025-01-15'),
  (4, 6, '2025-01-15', 'delivered', '2025-01-18'),
  (5, 28, '2025-01-20', 'pending', NULL),
  (6, 24, '2025-01-23', 'delivered', '2025-01-26'),
  (7, 21, '2025-01-25', 'delivered', '2025-01-28'),
  (8, 17, '2025-01-29', 'delivered', '2025-01-31'),
  (9, 28, '2025-02-01', 'delivered', '2025-02-04'),
  (10, 8, '2025-02-06', 'pending', NULL);
INSERT INTO orders VALUES
  (11, 17, '2025-02-11', 'delivered', '2025-02-13'),
  (12, 29, '2025-02-15', 'delivered', '2025-02-19'),
  (13, NULL, '2025-02-20', 'delivered', '2025-02-23'),
  (14, 16, '2025-02-23', 'pending', NULL),
  (15, 18, '2025-02-26', 'delivered', '2025-03-01'),
  (16, 16, '2025-03-01', 'delivered', '2025-03-05'),
  (17, 10, '2025-03-03', 'delivered', '2025-03-06'),
  (18, 26, '2025-03-06', 'cancelled', NULL),
  (19, 1, '2025-03-10', 'pending', NULL),
  (20, 3, '2025-03-13', 'delivered', '2025-03-17');
INSERT INTO orders VALUES
  (21, 20, '2025-03-17', 'delivered', '2025-03-21'),
  (22, 26, '2025-03-20', 'delivered', '2025-03-22'),
  (23, 16, '2025-03-23', 'pending', NULL),
  (24, 29, '2025-03-28', 'delivered', '2025-04-01'),
  (25, 18, '2025-04-01', 'delivered', '2025-04-04'),
  (26, 10, '2025-04-06', 'delivered', '2025-04-10'),
  (27, 10, '2025-04-10', 'delivered', '2025-04-11'),
  (28, 25, '2025-04-15', 'delivered', '2025-04-19'),
  (29, 4, '2025-04-20', 'delivered', '2025-04-21'),
  (30, 3, '2025-04-25', 'delivered', '2025-04-28');
INSERT INTO orders VALUES
  (31, 17, '2025-04-28', 'delivered', '2025-04-29'),
  (32, 1, '2025-05-02', 'delivered', '2025-05-03'),
  (33, 28, '2025-05-05', 'delivered', '2025-05-07'),
  (34, 27, '2025-05-07', 'pending', NULL),
  (35, 12, '2025-05-09', 'delivered', '2025-05-13'),
  (36, 26, '2025-05-12', 'delivered', '2025-05-13'),
  (37, 16, '2025-05-14', 'delivered', '2025-05-18'),
  (38, 19, '2025-05-18', 'delivered', '2025-05-19'),
  (39, 9, '2025-05-22', 'delivered', '2025-05-26'),
  (40, 6, '2025-05-25', 'delivered', '2025-05-29');
INSERT INTO orders VALUES
  (41, 28, '2025-05-28', 'cancelled', NULL),
  (42, 9, '2025-05-30', 'delivered', '2025-06-03'),
  (43, 25, '2025-06-04', 'delivered', '2025-06-08'),
  (44, 19, '2025-06-07', 'delivered', '2025-06-11'),
  (45, 11, '2025-06-11', 'delivered', '2025-06-12'),
  (46, 18, '2025-06-14', 'delivered', '2025-06-18'),
  (47, 8, '2025-06-19', 'delivered', '2025-06-23'),
  (48, 27, '2025-06-24', 'delivered', '2025-06-28'),
  (49, 3, '2025-06-26', 'delivered', '2025-06-29'),
  (50, 27, '2025-06-28', 'cancelled', NULL);
INSERT INTO orders VALUES
  (51, 21, '2025-07-02', 'delivered', '2025-07-04'),
  (52, 4, '2025-07-06', 'delivered', '2025-07-07'),
  (53, 15, '2025-07-08', 'delivered', '2025-07-10'),
  (54, 8, '2025-07-12', 'delivered', '2025-07-16'),
  (55, 29, '2025-07-14', 'pending', NULL),
  (56, 4, '2025-07-19', 'pending', NULL),
  (57, NULL, '2025-07-24', 'delivered', '2025-07-25'),
  (58, 4, '2025-07-29', 'delivered', '2025-08-02'),
  (59, 27, '2025-08-02', 'delivered', '2025-08-03'),
  (60, 27, '2025-08-07', 'cancelled', NULL);
INSERT INTO orders VALUES
  (61, 1, '2025-08-10', 'delivered', '2025-08-11'),
  (62, 11, '2025-08-14', 'delivered', '2025-08-17'),
  (63, 20, '2025-08-16', 'pending', NULL),
  (64, 28, '2025-08-21', 'delivered', '2025-08-23'),
  (65, 6, '2025-08-23', 'cancelled', NULL),
  (66, 29, '2025-08-27', 'delivered', '2025-08-31'),
  (67, 3, '2025-09-01', 'delivered', '2025-09-02'),
  (68, 17, '2025-09-05', 'delivered', '2025-09-07'),
  (69, 6, '2025-09-10', 'delivered', '2025-09-13'),
  (70, 8, '2025-09-12', 'delivered', '2025-09-13');
INSERT INTO orders VALUES
  (71, 24, '2025-09-14', 'pending', NULL),
  (72, 28, '2025-09-16', 'delivered', '2025-09-17'),
  (73, 11, '2025-09-19', 'delivered', '2025-09-22'),
  (74, 1, '2025-09-21', 'delivered', '2025-09-25'),
  (75, 25, '2025-09-23', 'delivered', '2025-09-25'),
  (76, 23, '2025-09-26', 'delivered', '2025-09-30'),
  (77, 1, '2025-09-28', 'delivered', '2025-09-30'),
  (78, 11, '2025-09-30', 'pending', NULL),
  (79, 28, '2025-10-03', 'delivered', '2025-10-07'),
  (80, 23, '2025-10-05', 'pending', NULL);
INSERT INTO orders VALUES
  (81, 27, '2025-10-08', 'delivered', '2025-10-12'),
  (82, 29, '2025-10-10', 'pending', NULL),
  (83, 20, '2025-10-13', 'delivered', '2025-10-17'),
  (84, 1, '2025-10-15', 'delivered', '2025-10-17'),
  (85, 16, '2025-10-18', 'delivered', '2025-10-19'),
  (86, 1, '2025-10-21', 'delivered', '2025-10-22'),
  (87, 13, '2025-10-24', 'delivered', '2025-10-28'),
  (88, 1, '2025-10-29', 'delivered', '2025-11-01'),
  (89, 8, '2025-11-02', 'delivered', '2025-11-03'),
  (90, 17, '2025-11-07', 'delivered', '2025-11-09');
INSERT INTO order_items VALUES
  (1, 1, 20, 1, 12.5),
  (2, 1, 8, 5, 0.8),
  (3, 2, 2, 5, 1.3),
  (4, 3, 14, 1, 2.4),
  (5, 3, 12, 3, 5.5),
  (6, 3, 3, 2, 0.9),
  (7, 3, 18, 3, 6.9),
  (8, 4, 6, 1, 4.8),
  (9, 5, 3, 5, 0.9),
  (10, 6, 8, 1, 0.8);
INSERT INTO order_items VALUES
  (11, 6, 19, 5, 5.2),
  (12, 7, 20, 1, 12.5),
  (13, 7, 5, 1, 3.5),
  (14, 8, 8, 1, 0.8),
  (15, 9, 9, 2, 0.4),
  (16, 9, 18, 2, 6.9),
  (17, 9, 3, 1, 0.9),
  (18, 10, 3, 2, 0.9),
  (19, 10, 7, 1, 2.2),
  (20, 10, 20, 1, 12.5);
INSERT INTO order_items VALUES
  (21, 11, 19, 5, 5.2),
  (22, 12, 16, 1, 4.2),
  (23, 12, 3, 1, 0.9),
  (24, 12, 10, 1, 0.4),
  (25, 13, 9, 5, 0.4),
  (26, 13, 1, 2, 1.2),
  (27, 13, 14, 2, 2.4),
  (28, 13, 18, 3, 6.9),
  (29, 14, 1, 5, 1.2),
  (30, 14, 19, 2, 5.2);
INSERT INTO order_items VALUES
  (31, 14, 2, 1, 1.3),
  (32, 14, 18, 3, 6.9),
  (33, 15, 20, 1, 12.5),
  (34, 15, 2, 3, 1.3),
  (35, 16, 6, 1, 4.8),
  (36, 17, 2, 5, 1.3),
  (37, 17, 19, 1, 5.2),
  (38, 17, 8, 1, 0.8),
  (39, 18, 20, 2, 12.5),
  (40, 18, 2, 1, 1.3);
INSERT INTO order_items VALUES
  (41, 18, 1, 1, 1.2),
  (42, 19, 5, 1, 3.5),
  (43, 20, 4, 2, 1.1),
  (44, 20, 18, 3, 6.9),
  (45, 21, 9, 1, 0.4),
  (46, 21, 13, 5, 1.7),
  (47, 22, 19, 3, 5.2),
  (48, 22, 3, 3, 0.9),
  (49, 23, 19, 3, 5.2),
  (50, 23, 10, 3, 0.4);
INSERT INTO order_items VALUES
  (51, 23, 17, 5, 1.5),
  (52, 24, 15, 5, 1.9),
  (53, 24, 14, 3, 2.4),
  (54, 24, 3, 5, 0.9),
  (55, 24, 12, 1, 5.5),
  (56, 25, 6, 2, 4.8),
  (57, 25, 2, 3, 1.3),
  (58, 25, 15, 1, 1.9),
  (59, 25, 1, 2, 1.2),
  (60, 26, 7, 1, 2.2);
INSERT INTO order_items VALUES
  (61, 26, 4, 2, 1.1),
  (62, 26, 9, 1, 0.4),
  (63, 27, 9, 1, 0.4),
  (64, 27, 5, 1, 3.5),
  (65, 27, 4, 3, 1.1),
  (66, 27, 17, 3, 1.5),
  (67, 28, 19, 2, 5.2),
  (68, 28, 7, 1, 2.2),
  (69, 29, 3, 2, 0.9),
  (70, 29, 11, 5, 3.0);
INSERT INTO order_items VALUES
  (71, 29, 13, 5, 1.7),
  (72, 30, 19, 5, 5.2),
  (73, 31, 13, 1, 1.7),
  (74, 31, 16, 1, 4.2),
  (75, 31, 11, 1, 3.0),
  (76, 31, 5, 5, 3.5),
  (77, 32, 18, 5, 6.9),
  (78, 32, 19, 2, 5.2),
  (79, 33, 8, 5, 0.8),
  (80, 33, 11, 2, 3.0);
INSERT INTO order_items VALUES
  (81, 33, 6, 3, 4.8),
  (82, 33, 13, 3, 1.7),
  (83, 34, 1, 5, 1.2),
  (84, 35, 18, 5, 6.9),
  (85, 35, 6, 1, 4.8),
  (86, 35, 8, 2, 0.8),
  (87, 35, 7, 5, 2.2),
  (88, 36, 12, 5, 5.5),
  (89, 36, 17, 2, 1.5),
  (90, 37, 8, 2, 0.8);
INSERT INTO order_items VALUES
  (91, 37, 3, 1, 0.9),
  (92, 37, 5, 1, 3.5),
  (93, 37, 18, 1, 6.9),
  (94, 38, 15, 2, 1.9),
  (95, 38, 11, 1, 3.0),
  (96, 38, 1, 1, 1.2),
  (97, 38, 19, 5, 5.2),
  (98, 39, 19, 3, 5.2),
  (99, 40, 18, 3, 6.9),
  (100, 40, 17, 5, 1.5);
INSERT INTO order_items VALUES
  (101, 40, 13, 1, 1.7),
  (102, 40, 9, 3, 0.4),
  (103, 41, 14, 2, 2.4),
  (104, 41, 20, 1, 12.5),
  (105, 41, 17, 2, 1.5),
  (106, 41, 4, 2, 1.1),
  (107, 42, 17, 2, 1.5),
  (108, 42, 9, 5, 0.4),
  (109, 43, 1, 2, 1.2),
  (110, 44, 20, 1, 12.5);
INSERT INTO order_items VALUES
  (111, 45, 4, 3, 1.1),
  (112, 46, 9, 1, 0.4),
  (113, 46, 12, 1, 5.5),
  (114, 46, 11, 3, 3.0),
  (115, 46, 1, 1, 1.2),
  (116, 47, 15, 2, 1.9),
  (117, 47, 18, 1, 6.9),
  (118, 47, 14, 1, 2.4),
  (119, 47, 13, 1, 1.7),
  (120, 48, 1, 3, 1.2);
INSERT INTO order_items VALUES
  (121, 48, 4, 1, 1.1),
  (122, 49, 6, 3, 4.8),
  (123, 49, 5, 1, 3.5),
  (124, 50, 2, 2, 1.3),
  (125, 50, 13, 3, 1.7),
  (126, 51, 17, 1, 1.5),
  (127, 51, 11, 3, 3.0),
  (128, 51, 10, 1, 0.4),
  (129, 52, 18, 5, 6.9),
  (130, 52, 15, 3, 1.9);
INSERT INTO order_items VALUES
  (131, 52, 19, 2, 5.2),
  (132, 52, 2, 3, 1.3),
  (133, 53, 13, 1, 1.7),
  (134, 54, 11, 2, 3.0),
  (135, 54, 9, 1, 0.4),
  (136, 55, 5, 1, 3.5),
  (137, 55, 10, 3, 0.4),
  (138, 56, 15, 1, 1.9),
  (139, 56, 1, 5, 1.2),
  (140, 56, 17, 3, 1.5);
INSERT INTO order_items VALUES
  (141, 56, 4, 1, 1.1),
  (142, 57, 7, 2, 2.2),
  (143, 57, 20, 1, 12.5),
  (144, 58, 12, 1, 5.5),
  (145, 58, 3, 5, 0.9),
  (146, 58, 18, 5, 6.9),
  (147, 58, 19, 5, 5.2),
  (148, 59, 15, 5, 1.9),
  (149, 60, 6, 1, 4.8),
  (150, 60, 17, 5, 1.5);
INSERT INTO order_items VALUES
  (151, 60, 5, 2, 3.5),
  (152, 60, 2, 1, 1.3),
  (153, 61, 20, 3, 12.5),
  (154, 61, 12, 2, 5.5),
  (155, 61, 2, 5, 1.3),
  (156, 62, 4, 2, 1.1),
  (157, 62, 8, 3, 0.8),
  (158, 63, 12, 5, 5.5),
  (159, 64, 19, 1, 5.2),
  (160, 65, 11, 3, 3.0);
INSERT INTO order_items VALUES
  (161, 65, 15, 5, 1.9),
  (162, 65, 5, 5, 3.5),
  (163, 66, 10, 5, 0.4),
  (164, 66, 17, 5, 1.5),
  (165, 67, 2, 2, 1.3),
  (166, 67, 9, 1, 0.4),
  (167, 68, 11, 1, 3.0),
  (168, 68, 4, 1, 1.1),
  (169, 68, 13, 2, 1.7),
  (170, 69, 10, 1, 0.4);
INSERT INTO order_items VALUES
  (171, 70, 1, 1, 1.2),
  (172, 70, 5, 2, 3.5),
  (173, 70, 11, 3, 3.0),
  (174, 71, 17, 1, 1.5),
  (175, 72, 19, 1, 5.2),
  (176, 72, 8, 5, 0.8),
  (177, 73, 15, 2, 1.9),
  (178, 74, 3, 2, 0.9),
  (179, 74, 15, 5, 1.9),
  (180, 75, 19, 1, 5.2);
INSERT INTO order_items VALUES
  (181, 75, 7, 5, 2.2),
  (182, 75, 17, 2, 1.5),
  (183, 76, 4, 3, 1.1),
  (184, 76, 6, 1, 4.8),
  (185, 76, 2, 1, 1.3),
  (186, 77, 8, 1, 0.8),
  (187, 77, 3, 2, 0.9),
  (188, 78, 15, 3, 1.9),
  (189, 79, 15, 1, 1.9),
  (190, 79, 9, 2, 0.4);
INSERT INTO order_items VALUES
  (191, 80, 3, 2, 0.9),
  (192, 81, 7, 2, 2.2),
  (193, 81, 4, 3, 1.1),
  (194, 82, 2, 2, 1.3),
  (195, 82, 11, 2, 3.0),
  (196, 82, 10, 1, 0.4),
  (197, 82, 18, 1, 6.9),
  (198, 83, 11, 1, 3.0),
  (199, 83, 2, 5, 1.3),
  (200, 84, 16, 5, 4.2);
INSERT INTO order_items VALUES
  (201, 84, 7, 2, 2.2),
  (202, 84, 18, 5, 6.9),
  (203, 84, 14, 1, 2.4),
  (204, 85, 4, 1, 1.1),
  (205, 85, 16, 1, 4.2),
  (206, 86, 20, 2, 12.5),
  (207, 86, 13, 5, 1.7),
  (208, 86, 4, 3, 1.1),
  (209, 87, 5, 1, 3.5),
  (210, 88, 16, 1, 4.2);
INSERT INTO order_items VALUES
  (211, 89, 2, 1, 1.3),
  (212, 89, 12, 3, 5.5),
  (213, 90, 17, 1, 1.5),
  (214, 90, 5, 5, 3.5),
  (215, 90, 18, 5, 6.9),
  (216, 90, 10, 2, 0.4),
  (217, 6, 19, 5, 5.2);
