-- mysql: carshowroom
-- The CARSHOWROOM database of the Class XII Computer Science book (Chapter 9, Tables 9.9 to 9.12):
-- INVENTORY, CUSTOMER, EMPLOYEE and SALE. Names, phone numbers and e-mail addresses are from the book (invented).
-- Rebuilt fresh for every lesson.
CREATE TABLE INVENTORY (
  CarId CHAR(4) NOT NULL,
  CarName VARCHAR(20) NOT NULL,
  Price DECIMAL(10,2),
  Model VARCHAR(20),
  YearManufacture INT,
  FuelType VARCHAR(10),
  PRIMARY KEY (CarId)
);
INSERT INTO INVENTORY VALUES
  ('D001', 'Dzire', 582613.00, 'LXI', 2017, 'Petrol'),
  ('D002', 'Dzire', 673112.00, 'VXI', 2018, 'Petrol'),
  ('B001', 'Baleno', 567031.00, 'Sigma1.2', 2019, 'Petrol'),
  ('B002', 'Baleno', 647858.00, 'Delta1.2', 2018, 'Petrol'),
  ('E001', 'EECO', 355205.00, '5 STR STD', 2017, 'CNG'),
  ('E002', 'EECO', 654914.00, 'CARE', 2018, 'CNG'),
  ('S001', 'SWIFT', 514000.00, 'LXI', 2017, 'Petrol'),
  ('S002', 'SWIFT', 614000.00, 'VXI', 2018, 'Petrol');
CREATE TABLE CUSTOMER (
  CustId CHAR(5) NOT NULL,
  CustName VARCHAR(20) NOT NULL,
  CustAdd VARCHAR(30),
  Phone CHAR(10),
  Email VARCHAR(30),
  PRIMARY KEY (CustId)
);
INSERT INTO CUSTOMER VALUES
  ('C0001', 'Amit Saha', 'L-10, Pitampura', '4564587852', 'amitsaha2@gmail.com'),
  ('C0002', 'Rehnuma', 'J-12, SAKET', '5527688761', 'rehnuma@hotmail.com'),
  ('C0003', 'Charvi Nayyar', '10/9, FF, Rohini', '6811635425', 'charvi123@yahoo.com'),
  ('C0004', 'Gurpreet', 'A-10/2, SF, Mayur Vihar', '3511056125', 'gur_singh@yahoo.com');
CREATE TABLE EMPLOYEE (
  EmpID CHAR(4) NOT NULL,
  EmpName VARCHAR(20) NOT NULL,
  DOB DATE,
  DOJ DATE,
  Designation VARCHAR(20),
  Salary INT,
  PRIMARY KEY (EmpID)
);
INSERT INTO EMPLOYEE VALUES
  ('E001', 'Rushil', '1994-07-10', '2017-12-12', 'Salesman', 25550),
  ('E002', 'Sanjay', '1990-03-12', '2016-06-05', 'Salesman', 33100),
  ('E003', 'Zohar', '1975-08-30', '1999-01-08', 'Peon', 20000),
  ('E004', 'Arpit', '1989-06-06', '2010-12-02', 'Salesman', 39100),
  ('E006', 'Sanjucta', '1985-11-03', '2012-07-01', 'Receptionist', 27350),
  ('E007', 'Mayank', '1993-04-03', '2017-01-01', 'Salesman', 27352),
  ('E010', 'Rajkumar', '1987-02-26', '2013-10-23', 'Salesman', 31111);
CREATE TABLE SALE (
  InvoiceNo CHAR(6) NOT NULL,
  CarId CHAR(4),
  CustId CHAR(5),
  SaleDate DATE,
  PaymentMode VARCHAR(15),
  EmpID CHAR(4),
  SalePrice DECIMAL(10,2),
  PRIMARY KEY (InvoiceNo),
  FOREIGN KEY (CarId) REFERENCES INVENTORY(CarId),
  FOREIGN KEY (CustId) REFERENCES CUSTOMER(CustId),
  FOREIGN KEY (EmpID) REFERENCES EMPLOYEE(EmpID)
);
INSERT INTO SALE VALUES
  ('I00001', 'D001', 'C0001', '2019-01-24', 'Credit Card', 'E004', 613248.00),
  ('I00002', 'S001', 'C0002', '2018-12-12', 'Online', 'E001', 590321.00),
  ('I00003', 'S002', 'C0004', '2019-01-25', 'Cheque', 'E010', 604000.00),
  ('I00004', 'D002', 'C0001', '2018-10-15', 'Bank Finance', 'E007', 659982.00),
  ('I00005', 'E001', 'C0003', '2018-12-20', 'Credit Card', 'E002', 369310.00),
  ('I00006', 'S002', 'C0002', '2019-01-30', 'Bank Finance', 'E007', 620214.00);
