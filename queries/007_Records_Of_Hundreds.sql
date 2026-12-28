SELECT * 
    FROM india_cricket.`2026` 
    WHERE Format 
    IN ('ODI', 'T20', 'Test') 
    AND RunsScore >= 100 
    ORDER BY CASE 
    Format
WHEN 'Test' THEN 1 
WHEN 'ODI' THEN 2 
WHEN 'T20' THEN 3 
ELSE 4 
END;
