SELECT
  Format,
  COUNT(*) AS MatchesPlayed,

  SUM(CASE WHEN MatchStatus = 'Won' THEN 1 ELSE 0 END) AS Wins,
  ROUND(
    100.0 * SUM(CASE WHEN MatchStatus = 'Won' THEN 1 ELSE 0 END)
    / NULLIF(COUNT(*), 0),
    2
  ) AS WinPercentage,

  SUM(CASE WHEN MatchStatus = 'Lost' THEN 1 ELSE 0 END) AS Losses,
  ROUND(
    100.0 * SUM(CASE WHEN MatchStatus = 'Lost' THEN 1 ELSE 0 END)
    / NULLIF(COUNT(*), 0),
    2
  ) AS LossPercentage,

  SUM(CASE WHEN MatchStatus = 'Draw' THEN 1 ELSE 0 END) AS Draws,
  ROUND(
    100.0 * SUM(CASE WHEN MatchStatus = 'Draw' THEN 1 ELSE 0 END)
    / NULLIF(COUNT(*), 0),
    2
  ) AS DrawPercentage,

  SUM(
    CASE
      WHEN MatchStatus IS NULL
        OR MatchStatus NOT IN ('Won', 'Lost', 'Draw')
      THEN 1 ELSE 0
    END
  ) AS NoResultOrOther
FROM india_cricket.schedule_and_result
WHERE Format IN ('Test', 'ODI', 'T20')
GROUP BY Format
ORDER BY CASE Format
  WHEN 'Test' THEN 1
  WHEN 'ODI' THEN 2
  WHEN 'T20' THEN 3
  ELSE 4
END;