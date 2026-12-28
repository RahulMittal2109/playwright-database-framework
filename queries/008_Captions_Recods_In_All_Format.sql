SELECT 
PlayerName, 
CEIL(COUNT(Inning) / 2.0) AS MatchCount, 
COUNT(Inning) AS Innings,
SUM(RunsScore) AS TotalRuns, 
SUM(BallFaced) AS BallsFaced, 
SUM(`4s`) AS Fours, 
SUM(`6s`) AS Sixes, 
AVG(StrikeRate) AS AverageStrikeRate,
MAX(RunsScore) AS HighestScore 
FROM india_cricket.`2026` 
WHERE PlayerName 
LIKE '%(c)%'
AND Format = 'Test' 
GROUP BY PlayerName 
ORDER BY SUM(RunsScore) 
DESC;
