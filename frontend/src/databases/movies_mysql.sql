-- mysql: movies
-- The MOVIE table of Exercise 3 of the Class XII Computer Science book (Chapter 9). The two movies not yet released
-- have no release date and no business cost (NULL) on purpose. Rebuilt fresh for every lesson.
CREATE TABLE MOVIE (
  MovieID CHAR(3) NOT NULL,
  MovieName VARCHAR(20) NOT NULL,
  Category VARCHAR(15),
  ReleaseDate DATE,
  ProductionCost INT,
  BusinessCost INT,
  PRIMARY KEY (MovieID)
);
INSERT INTO MOVIE VALUES
  ('001', 'Hindi_Movie', 'Musical', '2018-04-23', 124500, 130000),
  ('002', 'Tamil_Movie', 'Action', '2016-05-17', 112000, 118000),
  ('003', 'English_Movie', 'Horror', '2017-08-06', 245000, 360000),
  ('004', 'Bengali_Movie', 'Adventure', '2017-01-04', 72000, 100000),
  ('005', 'Telugu_Movie', 'Action', NULL, 100000, NULL),
  ('006', 'Punjabi_Movie', 'Comedy', NULL, 30500, NULL);
