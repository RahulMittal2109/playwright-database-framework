CREATE TABLE schedule_and_result (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  Format VARCHAR(10) NOT NULL,
  MatchStatus VARCHAR(20)
);

INSERT INTO schedule_and_result (Format, MatchStatus) VALUES
  ('Test', 'Won'),
  ('Test', 'Draw'),
  ('ODI', 'Lost'),
  ('ODI', 'Won'),
  ('T20', 'Won'),
  ('T20', 'No Result');

CREATE TABLE `2026` (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  PlayerName VARCHAR(100) NOT NULL,
  Format VARCHAR(10) NOT NULL,
  Matches INT NOT NULL,
  Inning INT NOT NULL,
  RunsScore INT NOT NULL,
  BallFaced INT NOT NULL,
  `4s` INT NOT NULL,
  `6s` INT NOT NULL,
  StrikeRate DECIMAL(6, 2) NOT NULL
);

INSERT INTO `2026` (PlayerName, Format, Matches, Inning, RunsScore, BallFaced, `4s`, `6s`, StrikeRate) VALUES
  ('Virat Kohli', 'ODI', 1, 1, 120, 110, 10, 2, 109.09),
  ('Virat Kohli', 'ODI', 1, 2, 76, 80, 7, 1, 95.00),
  ('Virat Kohli (c)', 'Test', 1, 1, 102, 140, 12, 0, 72.86),
  ('Virat Kohli (c)', 'Test', 1, 2, 58, 90, 6, 0, 64.44),
  ('Virat Kohli (c)', 'ODI', 1, 1, 88, 75, 8, 1, 117.33),
  ('Rohit Sharma (c)', 'ODI', 1, 1, 135, 105, 13, 4, 128.57),
  ('Rohit Sharma (c)', 'T20', 1, 1, 64, 38, 5, 3, 168.42),
  ('Shubman Gill', 'ODI', 1, 1, 48, 52, 5, 0, 92.31);
