SELECT PlayerName, COUNT(Matches), COUNT(Inning), SUM(RunsScore), 
SUM(BallFaced), SUM(`4s`), SUM(`6s`), AVG(StrikeRate), MAX(RunsScore) 
FROM india_cricket.`2026` WHERE Formate = 'ODI' GROUP BY PlayerName 
ORDER BY SUM(RunsScore) DESC;
