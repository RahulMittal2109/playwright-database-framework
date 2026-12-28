SELECT
  Format,
  PlayerName,
  CASE
    WHEN Format = 'Test' THEN CEIL(COUNT(Inning) / 2.0)
    ELSE COUNT(Matches)
  END AS MatchCount,
  COUNT(Inning) AS Innings,
  SUM(RunsScore) AS TotalRuns,
  SUM(BallFaced) AS BallsFaced,
  SUM(`4s`) AS Fours,
  SUM(`6s`) AS Sixes,
  AVG(StrikeRate) AS AverageStrikeRate,
  MAX(RunsScore) AS HighestScore,
  SUM(CASE WHEN RunsScore >= 100 THEN 1 ELSE 0 END) AS Centuries,
  SUM(CASE WHEN RunsScore BETWEEN 50 AND 99 THEN 1 ELSE 0 END) AS HalfCenturies
FROM india_cricket.`2026`
WHERE PlayerName LIKE '%(c)%'
  AND Format IN ('Test', 'ODI', 'T20')
GROUP BY Format, PlayerName
ORDER BY
  CASE Format
    WHEN 'Test' THEN 1
    WHEN 'ODI' THEN 2
    WHEN 'T20' THEN 3
    ELSE 4
  END,
  SUM(RunsScore) DESC;