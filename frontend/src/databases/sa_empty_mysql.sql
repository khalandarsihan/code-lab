-- mysql: studentattendance
-- StudentAttendance as the book finishes building it (Chapter 9, Sections 9.4.2 to 9.4.4): all three tables, with every
-- key and constraint, and no rows yet. Lesson 9 fills it with INSERT. Rebuilt fresh for every lesson.
CREATE TABLE GUARDIAN (
  GUID CHAR(12) NOT NULL,
  GName VARCHAR(20) NOT NULL,
  GPhone CHAR(10) UNIQUE,
  GAddress VARCHAR(30) NOT NULL,
  PRIMARY KEY (GUID)
);
CREATE TABLE STUDENT (
  RollNumber INT NOT NULL,
  SName VARCHAR(20) NOT NULL,
  SDateofBirth DATE NOT NULL,
  GUID CHAR(12),
  PRIMARY KEY (RollNumber),
  FOREIGN KEY (GUID) REFERENCES GUARDIAN(GUID)
);
CREATE TABLE ATTENDANCE (
  AttendanceDate DATE NOT NULL,
  RollNumber INT NOT NULL,
  AttendanceStatus CHAR(1) NOT NULL,
  PRIMARY KEY (AttendanceDate, RollNumber),
  FOREIGN KEY (RollNumber) REFERENCES STUDENT(RollNumber)
);
