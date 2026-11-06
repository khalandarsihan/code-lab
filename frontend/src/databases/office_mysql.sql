-- mysql: office
-- The OFFICE database of the Class XII Computer Science book (Chapter 9, Table 9.8): one EMPLOYEE table.
-- Three employees have no bonus (NULL) on purpose. All names are from the book. Rebuilt fresh for every lesson.
CREATE TABLE EMPLOYEE (
  EmpNo INT NOT NULL,
  Ename VARCHAR(20) NOT NULL,
  Salary INT,
  Bonus INT,
  DeptId CHAR(3),
  PRIMARY KEY (EmpNo)
);
INSERT INTO EMPLOYEE VALUES
  (101, 'Aaliya', 10000, 234, 'D02'),
  (102, 'Kritika', 60000, 123, 'D01'),
  (103, 'Shabbir', 45000, 566, 'D01'),
  (104, 'Gurpreet', 19000, 565, 'D04'),
  (105, 'Joseph', 34000, 875, 'D03'),
  (106, 'Sanya', 48000, 695, 'D02'),
  (107, 'Vergese', 15000, NULL, 'D01'),
  (108, 'Nachaobi', 29000, NULL, 'D05'),
  (109, 'Daribha', 42000, NULL, 'D04'),
  (110, 'Tanya', 50000, 467, 'D05');
