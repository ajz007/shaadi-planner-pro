-- Marks a task that someone else gave to its assignee and the assignee has not
-- acknowledged yet. Tasks assigned before this are not marked.
-- To undo this, run the earlier app version and:
--   ALTER TABLE wedding_tasks DROP COLUMN assignee_unseen;
--   DELETE FROM workspace_migrations WHERE version = 60;
ALTER TABLE wedding_tasks ADD COLUMN assignee_unseen boolean NOT NULL DEFAULT false;
