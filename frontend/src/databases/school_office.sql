-- School office database: the "before" and "after" of the Class XII Computer Science book (Chapter 8) (SQLite).
-- student_file and attendance_file are the two separate files kept by the office clerk and the class teacher: every
-- fact about a student is typed again in each row. guardian, student and attendance are the same facts as a database.
-- Every name, phone number and address is invented. In attendance_file the teacher typed Ali's name wrongly on the second
-- day ('Ali Sha') on purpose: that is data inconsistency. Rebuilt fresh for every lesson.
CREATE TABLE student_file (
  RollNumber INTEGER,
  SName TEXT,
  SDateofBirth TEXT,
  GName TEXT,
  GPhone TEXT,
  GAddress TEXT
);
INSERT INTO student_file VALUES
  (1, 'Atharv Ahuja', '2003-05-15', 'Amit Ahuja', '5711492685', 'G-35, Ashok Vihar, Delhi'),
  (2, 'Daizy Bhutia', '2002-02-28', 'Baichung Bhutia', '3612967082', 'Flat no. 5, Darjeeling Appt., Shimla'),
  (3, 'Taleem Shah', '2002-02-28', 'Himanshu Shah', '4726309212', '26/77, West Patel Nagar, Ahmedabad'),
  (4, 'John Dsouza', '2003-08-18', 'Danny Dsouza', NULL, 'S -13, Ashok Village, Daman'),
  (5, 'Ali Shah', '2003-07-05', 'Himanshu Shah', '4726309212', '26/77, West Patel Nagar, Ahmedabad'),
  (6, 'Manika P.', '2002-03-10', 'Sujata P.', '3801923168', 'HNO-13, B- block, Preet Vihar, Madurai');
CREATE TABLE attendance_file (
  AttendanceDate TEXT,
  RollNumber INTEGER,
  SName TEXT,
  AttendanceStatus TEXT
);
INSERT INTO attendance_file VALUES
  ('2018-09-01', 1, 'Atharv Ahuja', 'P'), ('2018-09-01', 2, 'Daizy Bhutia', 'P'), ('2018-09-01', 3, 'Taleem Shah', 'A'),
  ('2018-09-01', 4, 'John Dsouza', 'P'), ('2018-09-01', 5, 'Ali Shah', 'A'), ('2018-09-01', 6, 'Manika P.', 'P'),
  ('2018-09-02', 1, 'Atharv Ahuja', 'P'), ('2018-09-02', 2, 'Daizy Bhutia', 'P'), ('2018-09-02', 3, 'Taleem Shah', 'A'),
  ('2018-09-02', 4, 'John Dsouza', 'A'), ('2018-09-02', 5, 'Ali Sha', 'P'), ('2018-09-02', 6, 'Manika P.', 'P');
CREATE TABLE guardian (
  GUID TEXT PRIMARY KEY,
  GName TEXT NOT NULL,
  GPhone TEXT UNIQUE,
  GAddress TEXT
);
INSERT INTO guardian VALUES
  ('444444444444', 'Amit Ahuja', '5711492685', 'G-35, Ashok Vihar, Delhi'),
  ('111111111111', 'Baichung Bhutia', '3612967082', 'Flat no. 5, Darjeeling Appt., Shimla'),
  ('101010101010', 'Himanshu Shah', '4726309212', '26/77, West Patel Nagar, Ahmedabad'),
  ('333333333333', 'Danny Dsouza', NULL, 'S -13, Ashok Village, Daman'),
  ('466444444666', 'Sujata P.', '3801923168', 'HNO-13, B- block, Preet Vihar, Madurai');
CREATE TABLE student (
  RollNumber INTEGER PRIMARY KEY,
  SName TEXT NOT NULL,
  SDateofBirth TEXT,
  GUID TEXT,
  FOREIGN KEY (GUID) REFERENCES guardian(GUID)
);
INSERT INTO student VALUES
  (1, 'Atharv Ahuja', '2003-05-15', '444444444444'),
  (2, 'Daizy Bhutia', '2002-02-28', '111111111111'),
  (3, 'Taleem Shah', '2002-02-28', '101010101010'),
  (4, 'John Dsouza', '2003-08-18', '333333333333'),
  (5, 'Ali Shah', '2003-07-05', '101010101010'),
  (6, 'Manika P.', '2002-03-10', '466444444666');
CREATE TABLE attendance (
  AttendanceDate TEXT,
  RollNumber INTEGER,
  AttendanceStatus TEXT CHECK (AttendanceStatus IN ('P', 'A')),
  PRIMARY KEY (AttendanceDate, RollNumber),
  FOREIGN KEY (RollNumber) REFERENCES student(RollNumber)
);
INSERT INTO attendance VALUES
  ('2018-09-01', 1, 'P'), ('2018-09-01', 2, 'P'), ('2018-09-01', 3, 'A'),
  ('2018-09-01', 4, 'P'), ('2018-09-01', 5, 'A'), ('2018-09-01', 6, 'P'),
  ('2018-09-02', 1, 'P'), ('2018-09-02', 2, 'P'), ('2018-09-02', 3, 'A'),
  ('2018-09-02', 4, 'A'), ('2018-09-02', 5, 'P'), ('2018-09-02', 6, 'P');
