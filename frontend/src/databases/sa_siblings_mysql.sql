-- mysql: studentattendance
-- StudentAttendance as it stands in Section 9.7 of the Class XII Computer Science book: guardians and students are filled in,
-- Taleem Shah (roll 3) still has no GUID, and ATTENDANCE is empty.
-- Lesson 12 updates and deletes rows here. Every name, phone number and address is invented. Rebuilt fresh for every lesson.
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
  (3, 'Taleem Shah', '2002-02-28', NULL),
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
