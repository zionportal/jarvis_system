CREATE TABLE pantheon.workbench_memory (
    kind text NOT NULL CHECK (kind IN ('pin','checkpoint')),
    scope text NOT NULL,
    item_key text NOT NULL,
    payload jsonb NOT NULL,
    changed_at timestamptz NOT NULL,
    PRIMARY KEY (kind, scope, item_key)
);
ALTER TABLE pantheon.workbench_memory ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON pantheon.workbench_memory FROM PUBLIC, anon, authenticated, service_role;
CREATE ROLE dot_brain_writer LOGIN;
GRANT USAGE ON SCHEMA pantheon TO dot_brain_writer;
GRANT SELECT, INSERT, UPDATE ON pantheon.workbench_memory TO dot_brain_writer;
CREATE POLICY jupiter_workbench ON pantheon.workbench_memory TO dot_brain_writer USING (true) WITH CHECK (true);
