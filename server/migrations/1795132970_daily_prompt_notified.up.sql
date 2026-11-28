-- When today's prompt was pushed to every subscriber, so the broadcast goes out once a day
ALTER TABLE daily_prompts ADD COLUMN notified_at TIMESTAMP;
