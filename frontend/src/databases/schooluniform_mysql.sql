-- mysql: schooluniform
-- Two small databases of the Class XII Computer Science book in one lab: the DANCE and MUSIC club lists (Tables 9.18 and 9.19,
-- for UNION and the Cartesian product) and the SchoolUniform tables UNIFORM and COST (Tables 9.25 and 9.26, for JOIN).
-- Names are from the book. Rebuilt fresh for every lesson.
CREATE TABLE DANCE (
  SNo INT NOT NULL,
  Name VARCHAR(20),
  Class CHAR(2),
  PRIMARY KEY (SNo)
);
INSERT INTO DANCE VALUES (1, 'Aastha', '7A'), (2, 'Mahira', '6A'), (3, 'Mohit', '7B'), (4, 'Sanjay', '7A');
CREATE TABLE MUSIC (
  SNo INT NOT NULL,
  Name VARCHAR(20),
  Class CHAR(2),
  PRIMARY KEY (SNo)
);
INSERT INTO MUSIC VALUES (1, 'Mehak', '8A'), (2, 'Mahira', '6A'), (3, 'Lavanya', '7A'), (4, 'Sanjay', '7A'), (5, 'Abhay', '8A');
CREATE TABLE UNIFORM (
  UCode INT NOT NULL,
  UName VARCHAR(20),
  UColor VARCHAR(10),
  PRIMARY KEY (UCode)
);
INSERT INTO UNIFORM VALUES (1, 'Shirt', 'White'), (2, 'Pant', 'Grey'), (3, 'Tie', 'Blue');
CREATE TABLE COST (
  UCode INT NOT NULL,
  Size CHAR(1) NOT NULL,
  Price INT,
  PRIMARY KEY (UCode, Size),
  FOREIGN KEY (UCode) REFERENCES UNIFORM(UCode)
);
INSERT INTO COST VALUES (1, 'L', 580), (1, 'M', 500), (2, 'L', 890), (2, 'M', 810);
