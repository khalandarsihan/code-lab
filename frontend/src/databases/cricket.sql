-- Cricket database: a six-team Kerala league (SQLite). Rebuilt fresh for every lesson.
CREATE TABLE teams (
  team_id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  city TEXT NOT NULL,
  coach TEXT
);
CREATE TABLE players (
  player_id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  team_id INTEGER NOT NULL,
  role TEXT NOT NULL,
  age INTEGER,
  FOREIGN KEY (team_id) REFERENCES teams(team_id)
);
CREATE TABLE matches (
  match_id INTEGER PRIMARY KEY,
  match_date TEXT NOT NULL,
  venue TEXT NOT NULL,
  home_team_id INTEGER NOT NULL,
  away_team_id INTEGER NOT NULL,
  winner_team_id INTEGER,
  FOREIGN KEY (home_team_id) REFERENCES teams(team_id),
  FOREIGN KEY (away_team_id) REFERENCES teams(team_id),
  FOREIGN KEY (winner_team_id) REFERENCES teams(team_id)
);
CREATE TABLE scores (
  score_id INTEGER PRIMARY KEY,
  match_id INTEGER NOT NULL,
  player_id INTEGER NOT NULL,
  runs INTEGER NOT NULL,
  balls_faced INTEGER NOT NULL,
  wickets INTEGER NOT NULL DEFAULT 0,
  FOREIGN KEY (match_id) REFERENCES matches(match_id),
  FOREIGN KEY (player_id) REFERENCES players(player_id)
);
INSERT INTO teams VALUES (1, 'Kochi Tuskers', 'Kochi', 'Ravi Shankar');
INSERT INTO teams VALUES (2, 'Thrissur Titans', 'Thrissur', 'Biju Thomas');
INSERT INTO teams VALUES (3, 'Calicut Challengers', 'Kozhikode', 'Naseer Ahmed');
INSERT INTO teams VALUES (4, 'Trivandrum Royals', 'Thiruvananthapuram', 'Sanjeev Pillai');
INSERT INTO teams VALUES (5, 'Kannur Strikers', 'Kannur', 'Vinod Kurup');
INSERT INTO teams VALUES (6, 'Alleppey Warriors', 'Alappuzha', 'Mathew Chacko');
INSERT INTO players VALUES (1, 'Sanju Varghese', 1, 'Batter', 27);
INSERT INTO players VALUES (2, 'Rohan Menon', 1, 'Wicketkeeper', 29);
INSERT INTO players VALUES (3, 'Akhil Das', 1, 'All-rounder', 25);
INSERT INTO players VALUES (4, 'Vishnu Nair', 1, 'Bowler', 26);
INSERT INTO players VALUES (5, 'Salman Basheer', 1, 'Bowler', 25);
INSERT INTO players VALUES (6, 'Jithin Thomas', 2, 'Batter', 22);
INSERT INTO players VALUES (7, 'Anoop Krishnan', 2, 'Wicketkeeper', 28);
INSERT INTO players VALUES (8, 'Nikhil Raj', 2, 'All-rounder', 34);
INSERT INTO players VALUES (9, 'Basil Mathew', 2, 'Bowler', 26);
INSERT INTO players VALUES (10, 'Shafeeq Ali', 2, 'Bowler', 23);
INSERT INTO players VALUES (11, 'Adarsh Pillai', 3, 'Batter', 19);
INSERT INTO players VALUES (12, 'Fazil Rahman', 3, 'Wicketkeeper', 27);
INSERT INTO players VALUES (13, 'Sreejith Kumar', 3, 'All-rounder', 19);
INSERT INTO players VALUES (14, 'Midhun Babu', 3, 'Bowler', 34);
INSERT INTO players VALUES (15, 'Rijas Muhammed', 3, 'Bowler', 24);
INSERT INTO players VALUES (16, 'Arun Warrier', 4, 'Batter', 25);
INSERT INTO players VALUES (17, 'Kevin Joseph', 4, 'Wicketkeeper', 31);
INSERT INTO players VALUES (18, 'Deepak Menon', 4, 'All-rounder', 24);
INSERT INTO players VALUES (19, 'Abdul Rasheed', 4, 'Bowler', 29);
INSERT INTO players VALUES (20, 'Hemanth Nambiar', 4, 'Bowler', 29);
INSERT INTO players VALUES (21, 'Jishnu Prasad', 5, 'Batter', 22);
INSERT INTO players VALUES (22, 'Anand Sivan', 5, 'Wicketkeeper', 21);
INSERT INTO players VALUES (23, 'Mohit Verma', 5, 'All-rounder', 27);
INSERT INTO players VALUES (24, 'Sijo Paul', 5, 'Bowler', 34);
INSERT INTO players VALUES (25, 'Ashwin Chandran', 5, 'Bowler', 25);
INSERT INTO players VALUES (26, 'Tijo Mathew', 6, 'Batter', 26);
INSERT INTO players VALUES (27, 'Jerin Shaji', 6, 'Wicketkeeper', 25);
INSERT INTO players VALUES (28, 'Naveen Gopal', 6, 'All-rounder', 21);
INSERT INTO players VALUES (29, 'Rahul Das', 6, 'Bowler', 21);
INSERT INTO players VALUES (30, 'Sandeep Varma', 6, 'Bowler', 25);
INSERT INTO matches VALUES (1, '2025-01-11', 'Thrissur Stadium', 2, 1, 2);
INSERT INTO matches VALUES (2, '2025-01-18', 'Alappuzha Stadium', 6, 1, 6);
INSERT INTO matches VALUES (3, '2025-01-25', 'Kochi Stadium', 1, 3, 3);
INSERT INTO matches VALUES (4, '2025-02-01', 'Kozhikode Stadium', 3, 4, 4);
INSERT INTO matches VALUES (5, '2025-02-08', 'Kannur Stadium', 5, 4, 4);
INSERT INTO matches VALUES (6, '2025-02-15', 'Kochi Stadium', 1, 2, 2);
INSERT INTO matches VALUES (7, '2025-02-24', 'Kochi Stadium', 1, 5, 5);
INSERT INTO matches VALUES (8, '2025-03-03', 'Thrissur Stadium', 2, 3, 2);
INSERT INTO matches VALUES (9, '2025-03-09', 'Thiruvananthapuram Stadium', 4, 5, 5);
INSERT INTO matches VALUES (10, '2025-03-15', 'Thrissur Stadium', 2, 6, 6);
INSERT INTO matches VALUES (11, '2025-03-24', 'Kochi Stadium', 1, 4, 1);
INSERT INTO matches VALUES (12, '2025-04-02', 'Kozhikode Stadium', 3, 5, 5);
INSERT INTO matches VALUES (13, '2025-04-11', 'Kannur Stadium', 5, 3, 3);
INSERT INTO matches VALUES (14, '2025-04-18', 'Thrissur Stadium', 2, 5, 2);
INSERT INTO matches VALUES (15, '2025-04-25', 'Thiruvananthapuram Stadium', 4, 6, 4);
INSERT INTO matches VALUES (16, '2025-05-04', 'Kozhikode Stadium', 3, 6, 3);
INSERT INTO matches VALUES (17, '2025-05-13', 'Kannur Stadium', 5, 6, 6);
INSERT INTO matches VALUES (18, '2025-05-22', 'Kochi Stadium', 1, 6, 6);
INSERT INTO matches VALUES (19, '2025-05-29', 'Thiruvananthapuram Stadium', 4, 2, 4);
INSERT INTO matches VALUES (20, '2025-06-05', 'Thrissur Stadium', 2, 4, 4);
INSERT INTO scores VALUES (1, 1, 6, 33, 22, 0);
INSERT INTO scores VALUES (2, 1, 7, 38, 24, 0);
INSERT INTO scores VALUES (3, 1, 8, 54, 41, 1);
INSERT INTO scores VALUES (4, 1, 9, 27, 20, 4);
INSERT INTO scores VALUES (5, 1, 10, 18, 13, 2);
INSERT INTO scores VALUES (6, 1, 1, 63, 80, 0);
INSERT INTO scores VALUES (7, 1, 2, 51, 36, 0);
INSERT INTO scores VALUES (8, 1, 3, 24, 20, 0);
INSERT INTO scores VALUES (9, 1, 4, 8, 9, 0);
INSERT INTO scores VALUES (10, 1, 5, 16, 14, 2);
INSERT INTO scores VALUES (11, 2, 26, 41, 48, 0);
INSERT INTO scores VALUES (12, 2, 27, 66, 71, 0);
INSERT INTO scores VALUES (13, 2, 28, 42, 37, 0);
INSERT INTO scores VALUES (14, 2, 29, 20, 17, 1);
INSERT INTO scores VALUES (15, 2, 30, 3, 2, 1);
INSERT INTO scores VALUES (16, 2, 1, 19, 17, 0);
INSERT INTO scores VALUES (17, 2, 2, 35, 31, 0);
INSERT INTO scores VALUES (18, 2, 3, 50, 61, 1);
INSERT INTO scores VALUES (19, 2, 4, 21, 24, 1);
INSERT INTO scores VALUES (20, 2, 5, 3, 6, 0);
INSERT INTO scores VALUES (21, 3, 1, 16, 14, 0);
INSERT INTO scores VALUES (22, 3, 2, 37, 41, 0);
INSERT INTO scores VALUES (23, 3, 3, 38, 25, 0);
INSERT INTO scores VALUES (24, 3, 4, 14, 11, 0);
INSERT INTO scores VALUES (25, 3, 5, 23, 17, 1);
INSERT INTO scores VALUES (26, 3, 11, 87, 68, 0);
INSERT INTO scores VALUES (27, 3, 12, 28, 26, 0);
INSERT INTO scores VALUES (28, 3, 13, 43, 31, 0);
INSERT INTO scores VALUES (29, 3, 14, 16, 12, 0);
INSERT INTO scores VALUES (30, 3, 15, 7, 6, 1);
INSERT INTO scores VALUES (31, 4, 11, 73, 62, 0);
INSERT INTO scores VALUES (32, 4, 12, 17, 20, 0);
INSERT INTO scores VALUES (33, 4, 13, 58, 65, 0);
INSERT INTO scores VALUES (34, 4, 14, 9, 5, 2);
INSERT INTO scores VALUES (35, 4, 15, 4, 6, 0);
INSERT INTO scores VALUES (36, 4, 16, 78, 93, 0);
INSERT INTO scores VALUES (37, 4, 17, 48, 36, 0);
INSERT INTO scores VALUES (38, 4, 18, 58, 66, 1);
INSERT INTO scores VALUES (39, 4, 19, 12, 11, 0);
INSERT INTO scores VALUES (40, 4, 20, 12, 8, 1);
INSERT INTO scores VALUES (41, 5, 21, 69, 53, 0);
INSERT INTO scores VALUES (42, 5, 22, 0, 1, 0);
INSERT INTO scores VALUES (43, 5, 23, 50, 34, 1);
INSERT INTO scores VALUES (44, 5, 24, 6, 5, 1);
INSERT INTO scores VALUES (45, 5, 25, 0, 3, 1);
INSERT INTO scores VALUES (46, 5, 16, 48, 45, 0);
INSERT INTO scores VALUES (47, 5, 17, 54, 52, 0);
INSERT INTO scores VALUES (48, 5, 18, 33, 41, 0);
INSERT INTO scores VALUES (49, 5, 19, 3, 4, 0);
INSERT INTO scores VALUES (50, 5, 20, 3, 7, 3);
INSERT INTO scores VALUES (51, 6, 1, 48, 45, 0);
INSERT INTO scores VALUES (52, 6, 2, 18, 13, 0);
INSERT INTO scores VALUES (53, 6, 3, 13, 13, 0);
INSERT INTO scores VALUES (54, 6, 4, 7, 5, 3);
INSERT INTO scores VALUES (55, 6, 5, 0, 1, 2);
INSERT INTO scores VALUES (56, 6, 6, 98, 80, 0);
INSERT INTO scores VALUES (57, 6, 7, 22, 22, 0);
INSERT INTO scores VALUES (58, 6, 8, 13, 8, 1);
INSERT INTO scores VALUES (59, 6, 9, 4, 6, 0);
INSERT INTO scores VALUES (60, 6, 10, 2, 5, 1);
INSERT INTO scores VALUES (61, 7, 1, 7, 12, 0);
INSERT INTO scores VALUES (62, 7, 2, 46, 46, 0);
INSERT INTO scores VALUES (63, 7, 3, 0, 1, 1);
INSERT INTO scores VALUES (64, 7, 4, 2, 3, 1);
INSERT INTO scores VALUES (65, 7, 5, 4, 4, 0);
INSERT INTO scores VALUES (66, 7, 21, 37, 28, 0);
INSERT INTO scores VALUES (67, 7, 22, 40, 45, 0);
INSERT INTO scores VALUES (68, 7, 23, 15, 11, 0);
INSERT INTO scores VALUES (69, 7, 24, 10, 9, 1);
INSERT INTO scores VALUES (70, 7, 25, 6, 5, 1);
INSERT INTO scores VALUES (71, 8, 6, 38, 27, 0);
INSERT INTO scores VALUES (72, 8, 7, 5, 8, 0);
INSERT INTO scores VALUES (73, 8, 8, 36, 44, 0);
INSERT INTO scores VALUES (74, 8, 9, 3, 3, 1);
INSERT INTO scores VALUES (75, 8, 10, 0, 1, 1);
INSERT INTO scores VALUES (76, 8, 11, 21, 14, 0);
INSERT INTO scores VALUES (77, 8, 12, 1, 5, 0);
INSERT INTO scores VALUES (78, 8, 13, 33, 21, 0);
INSERT INTO scores VALUES (79, 8, 14, 9, 9, 0);
INSERT INTO scores VALUES (80, 8, 15, 1, 1, 0);
INSERT INTO scores VALUES (81, 9, 16, 18, 19, 0);
INSERT INTO scores VALUES (82, 9, 17, 25, 19, 0);
INSERT INTO scores VALUES (83, 9, 18, 23, 21, 1);
INSERT INTO scores VALUES (84, 9, 19, 13, 14, 0);
INSERT INTO scores VALUES (85, 9, 20, 5, 4, 2);
INSERT INTO scores VALUES (86, 9, 21, 50, 64, 0);
INSERT INTO scores VALUES (87, 9, 22, 29, 33, 0);
INSERT INTO scores VALUES (88, 9, 23, 31, 21, 0);
INSERT INTO scores VALUES (89, 9, 24, 8, 11, 0);
INSERT INTO scores VALUES (90, 9, 25, 0, 1, 1);
INSERT INTO scores VALUES (91, 10, 6, 27, 22, 0);
INSERT INTO scores VALUES (92, 10, 7, 13, 11, 0);
INSERT INTO scores VALUES (93, 10, 8, 39, 47, 0);
INSERT INTO scores VALUES (94, 10, 9, 11, 13, 1);
INSERT INTO scores VALUES (95, 10, 10, 9, 12, 3);
INSERT INTO scores VALUES (96, 10, 26, 0, 4, 0);
INSERT INTO scores VALUES (97, 10, 27, 52, 36, 0);
INSERT INTO scores VALUES (98, 10, 28, 69, 60, 1);
INSERT INTO scores VALUES (99, 10, 29, 13, 12, 2);
INSERT INTO scores VALUES (100, 10, 30, 10, 13, 0);
INSERT INTO scores VALUES (101, 11, 1, 44, 44, 0);
INSERT INTO scores VALUES (102, 11, 2, 43, 40, 0);
INSERT INTO scores VALUES (103, 11, 3, 30, 25, 1);
INSERT INTO scores VALUES (104, 11, 4, 13, 8, 1);
INSERT INTO scores VALUES (105, 11, 5, 10, 10, 1);
INSERT INTO scores VALUES (106, 11, 16, 34, 30, 0);
INSERT INTO scores VALUES (107, 11, 17, 21, 13, 0);
INSERT INTO scores VALUES (108, 11, 18, 50, 55, 0);
INSERT INTO scores VALUES (109, 11, 19, 4, 6, 1);
INSERT INTO scores VALUES (110, 11, 20, 19, 27, 2);
INSERT INTO scores VALUES (111, 12, 11, 66, 76, 0);
INSERT INTO scores VALUES (112, 12, 12, 34, 27, 0);
INSERT INTO scores VALUES (113, 12, 13, 20, 14, 0);
INSERT INTO scores VALUES (114, 12, 14, 7, 8, 0);
INSERT INTO scores VALUES (115, 12, 15, 0, 1, 2);
INSERT INTO scores VALUES (116, 12, 21, 53, 50, 0);
INSERT INTO scores VALUES (117, 12, 22, 58, 69, 0);
INSERT INTO scores VALUES (118, 12, 23, 50, 36, 3);
INSERT INTO scores VALUES (119, 12, 24, 2, 2, 0);
INSERT INTO scores VALUES (120, 12, 25, 13, 9, 2);
INSERT INTO scores VALUES (121, 13, 21, 46, 34, 0);
INSERT INTO scores VALUES (122, 13, 22, 32, 29, 0);
INSERT INTO scores VALUES (123, 13, 23, 41, 26, 0);
INSERT INTO scores VALUES (124, 13, 24, 2, 3, 2);
INSERT INTO scores VALUES (125, 13, 25, 20, 24, 0);
INSERT INTO scores VALUES (126, 13, 11, 46, 35, 0);
INSERT INTO scores VALUES (127, 13, 12, 38, 25, 0);
INSERT INTO scores VALUES (128, 13, 13, 55, 59, 2);
INSERT INTO scores VALUES (129, 13, 14, 2, 3, 4);
INSERT INTO scores VALUES (130, 13, 15, 14, 19, 1);
INSERT INTO scores VALUES (131, 14, 6, 59, 39, 0);
INSERT INTO scores VALUES (132, 14, 7, 38, 34, 0);
INSERT INTO scores VALUES (133, 14, 8, 55, 36, 2);
INSERT INTO scores VALUES (134, 14, 9, 17, 13, 0);
INSERT INTO scores VALUES (135, 14, 10, 10, 9, 3);
INSERT INTO scores VALUES (136, 14, 21, 41, 30, 0);
INSERT INTO scores VALUES (137, 14, 22, 30, 39, 0);
INSERT INTO scores VALUES (138, 14, 23, 8, 9, 2);
INSERT INTO scores VALUES (139, 14, 24, 0, 2, 1);
INSERT INTO scores VALUES (140, 14, 25, 15, 17, 1);
INSERT INTO scores VALUES (141, 15, 16, 69, 50, 0);
INSERT INTO scores VALUES (142, 15, 17, 28, 25, 0);
INSERT INTO scores VALUES (143, 15, 18, 54, 45, 0);
INSERT INTO scores VALUES (144, 15, 19, 13, 8, 3);
INSERT INTO scores VALUES (145, 15, 20, 17, 19, 2);
INSERT INTO scores VALUES (146, 15, 26, 40, 29, 0);
INSERT INTO scores VALUES (147, 15, 27, 54, 38, 0);
INSERT INTO scores VALUES (148, 15, 28, 13, 9, 2);
INSERT INTO scores VALUES (149, 15, 29, 2, 2, 2);
INSERT INTO scores VALUES (150, 15, 30, 20, 26, 2);
INSERT INTO scores VALUES (151, 16, 11, 42, 30, 0);
INSERT INTO scores VALUES (152, 16, 12, 21, 17, 0);
INSERT INTO scores VALUES (153, 16, 13, 68, 76, 3);
INSERT INTO scores VALUES (154, 16, 14, 0, 1, 1);
INSERT INTO scores VALUES (155, 16, 15, 1, 4, 2);
INSERT INTO scores VALUES (156, 16, 26, 45, 41, 0);
INSERT INTO scores VALUES (157, 16, 27, 8, 6, 0);
INSERT INTO scores VALUES (158, 16, 28, 20, 19, 0);
INSERT INTO scores VALUES (159, 16, 29, 18, 19, 2);
INSERT INTO scores VALUES (160, 16, 30, 0, 1, 4);
INSERT INTO scores VALUES (161, 17, 21, 34, 40, 0);
INSERT INTO scores VALUES (162, 17, 22, 24, 20, 0);
INSERT INTO scores VALUES (163, 17, 23, 29, 27, 3);
INSERT INTO scores VALUES (164, 17, 24, 3, 5, 0);
INSERT INTO scores VALUES (165, 17, 25, 13, 10, 1);
INSERT INTO scores VALUES (166, 17, 26, 49, 41, 0);
INSERT INTO scores VALUES (167, 17, 27, 34, 28, 0);
INSERT INTO scores VALUES (168, 17, 28, 17, 16, 0);
INSERT INTO scores VALUES (169, 17, 29, 6, 7, 2);
INSERT INTO scores VALUES (170, 17, 30, 12, 16, 2);
INSERT INTO scores VALUES (171, 18, 1, 30, 21, 0);
INSERT INTO scores VALUES (172, 18, 2, 8, 10, 0);
INSERT INTO scores VALUES (173, 18, 3, 41, 38, 0);
INSERT INTO scores VALUES (174, 18, 4, 0, 4, 4);
INSERT INTO scores VALUES (175, 18, 5, 4, 2, 1);
INSERT INTO scores VALUES (176, 18, 26, 67, 48, 0);
INSERT INTO scores VALUES (177, 18, 27, 24, 29, 0);
INSERT INTO scores VALUES (178, 18, 28, 35, 26, 0);
INSERT INTO scores VALUES (179, 18, 29, 19, 17, 2);
INSERT INTO scores VALUES (180, 18, 30, 13, 13, 1);
INSERT INTO scores VALUES (181, 19, 16, 76, 91, 0);
INSERT INTO scores VALUES (182, 19, 17, 51, 47, 0);
INSERT INTO scores VALUES (183, 19, 18, 39, 29, 0);
INSERT INTO scores VALUES (184, 19, 19, 0, 3, 1);
INSERT INTO scores VALUES (185, 19, 20, 24, 28, 2);
INSERT INTO scores VALUES (186, 19, 6, 72, 70, 0);
INSERT INTO scores VALUES (187, 19, 7, 20, 20, 0);
INSERT INTO scores VALUES (188, 19, 8, 49, 40, 0);
INSERT INTO scores VALUES (189, 19, 9, 0, 4, 1);
INSERT INTO scores VALUES (190, 19, 10, 5, 8, 3);
INSERT INTO scores VALUES (191, 20, 6, 51, 58, 0);
INSERT INTO scores VALUES (192, 20, 7, 73, 63, 0);
INSERT INTO scores VALUES (193, 20, 8, 28, 25, 0);
INSERT INTO scores VALUES (194, 20, 9, 1, 4, 2);
INSERT INTO scores VALUES (195, 20, 10, 2, 1, 0);
INSERT INTO scores VALUES (196, 20, 16, 66, 82, 0);
INSERT INTO scores VALUES (197, 20, 17, 67, 71, 0);
INSERT INTO scores VALUES (198, 20, 18, 47, 48, 0);
INSERT INTO scores VALUES (199, 20, 19, 2, 5, 3);
INSERT INTO scores VALUES (200, 20, 20, 10, 8, 1);
