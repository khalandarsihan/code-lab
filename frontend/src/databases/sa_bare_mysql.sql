-- mysql: studentattendance
-- StudentAttendance as it stands after Chapter 9, Activity 9.4: the three tables exist and are empty, with no keys yet
-- (only STUDENT has its primary key, Example 9.1). Lesson 8 adds the keys and constraints with ALTER TABLE.
CREATE TABLE STUDENT (
  RollNumber INT,
  SName VARCHAR(20),
  SDateofBirth DATE,
  GUID CHAR(12),
  PRIMARY KEY (RollNumber)
);
CREATE TABLE GUARDIAN (
  GUID CHAR(12),
  GName VARCHAR(20),
  GPhone CHAR(10),
  GAddress VARCHAR(30)
);
CREATE TABLE ATTENDANCE (
  AttendanceDate DATE,
  RollNumber INT,
  AttendanceStatus CHAR(1)
);
