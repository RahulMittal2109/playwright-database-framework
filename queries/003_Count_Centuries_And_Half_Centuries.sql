SELECT 
PlayerName, 
CEIL(COUNT(Inning) / 2.0) AS MatchCount, 
COUNT(Inning) AS Innings, 
SUM(RunsScore) AS TotalRuns,
SUM(BallFaced) AS BallsFaced, 
SUM(`4s`) AS Fours, 
SUM(`6s`) AS Sixes, 
AVG(StrikeRate) AS AverageStrikeRate, 
MAX(RunsScore) AS HighestScore,
SUM(CASE WHEN RunsScore >= 100 
THEN 1 ELSE 0 END) 
AS Centuries, 
SUM
(CASE WHEN RunsScore BETWEEN 50 AND 99 
THEN 1 
ELSE 0 
END) 
AS Fifties 
FROM india_cricket.`2026` 
WHERE PlayerName = 'Virat Kohli' 
AND Format = 'ODI' 
GROUP BY PlayerName 
ORDER BY TotalRuns 
DESC;