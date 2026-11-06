-- mysql: studentattendance
-- StudentAttendance in MySQL words: the school database of the Class XII Computer Science book (Chapters 8 and 9).
-- The database is already chosen, as if USE StudentAttendance; had been typed. Every name, phone number and address is invented.
-- John Dsouza's guardian has no phone number recorded (NULL) on purpose. Rebuilt fresh for every lesson.
CREATE TABLE GUARDIAN (
  GUID CHAR(12) NOT NULL,
  GName VARCHAR(20) NOT NULL,
  GPhone CHAR(10) UNIQUE,
  GAddress VARCHAR(30) NOT NULL,
  PRIMARY KEY (GUID)
);
INSERT INTO GUARDIAN VALUES
  ('444444444444', 'Amit Ahuja', '5711492685', 'G-35, Ashok Vihar, Delhi'),
  ('111111111111', 'Baichung Bhutia', '3612967082', 'Flat no. 5, Darjeeling Appt., Shimla'),
  ('101010101010', 'Himanshu Shah', '4726309212', '26/77, West Patel Nagar, Ahmedabad'),
  ('333333333333', 'Danny Dsouza', NULL, 'S -13, Ashok Village, Daman'),
  ('466444444666', 'Sujata P.', '3801923168', 'HNO-13, B- block, Preet Vihar, Madurai');
CREATE TABLE STUDENT (
  RollNumber INT NOT NULL,
  SName VARCHAR(20) NOT NULL,
  SDateofBirth DATE NOT NULL,
  GUID CHAR(12),
  PRIMARY KEY (RollNumber),
  FOREIGN KEY (GUID) REFERENCES GUARDIAN(GUID)
);
INSERT INTO STUDENT VALUES
  (1, 'Atharv Ahuja', '2003-05-15', '444444444444'),
  (2, 'Daizy Bhutia', '2002-02-28', '111111111111'),
  (3, 'Taleem Shah', '2002-02-28', '101010101010'),
  (4, 'John Dsouza', '2003-08-18', '333333333333'),
  (5, 'Ali Shah', '2003-07-05', '101010101010'),
  (6, 'Manika P.', '2002-03-10', '466444444666');
CREATE TABLE ATTENDANCE (
  AttendanceDate DATE NOT NULL,
  RollNumber INT NOT NULL,
  AttendanceStatus CHAR(1) NOT NULL,
  PRIMARY KEY (AttendanceDate, RollNumber),
  FOREIGN KEY (RollNumber) REFERENCES STUDENT(RollNumber)
);
INSERT INTO ATTENDANCE VALUES
  ('2018-09-01', 1, 'P'), ('2018-09-01', 2, 'P'), ('2018-09-01', 3, 'A'),
  ('2018-09-01', 4, 'P'), ('2018-09-01', 5, 'A'), ('2018-09-01', 6, 'P'),
  ('2018-09-02', 1, 'P'), ('2018-09-02', 2, 'P'), ('2018-09-02', 3, 'A'),
  ('2018-09-02', 4, 'A'), ('2018-09-02', 5, 'P'), ('2018-09-02', 6, 'P');
