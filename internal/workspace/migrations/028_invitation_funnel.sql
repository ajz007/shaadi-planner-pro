-- Daily counts of steps in the invitation funnel, by campaign source.
-- No visitor, account or wedding is recorded, only how many sessions reached a step.
CREATE TABLE invitation_funnel_daily (
    day date NOT NULL,
    step text NOT NULL CHECK (step ~ '^[a-z_]{1,32}$'),
    source text NOT NULL DEFAULT '' CHECK (source ~ '^[a-z0-9_.-]{0,40}$'),
    sessions bigint NOT NULL CHECK (sessions > 0),
    PRIMARY KEY (day, step, source)
);
