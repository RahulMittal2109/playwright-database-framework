SELECT PlayerName, COUNT(MatchCount), COUNT(Matches), COUNT(Inning), 
SUM(RunsScore), SUM(BallFaced), SUM(`4s`), SUM(`6s`), AVG(StrikeRate), 
MAX(RunsScore) FROM india_cricket.`2026` WHERE PlayerName LIKE '%(c)%' 
AND Formate IN ('ODI', 'Test', 'T20') GROUP BY PlayerName 
ORDER BY SUM(RunsScore) DESC;
