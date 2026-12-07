-- Business operations use the existing public clients, projects, tasks and digital assets.
-- Composite references prevent assigning client inventory to a different client's project.
CREATE UNIQUE INDEX projects_business_client_key ON public.projects (id, client_id, owner_id);
CREATE UNIQUE INDEX clients_business_owner_key ON public.clients (id, owner_id);

CREATE TABLE pantheon.business_inventory (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    client_id uuid NOT NULL,
    owner_id uuid NOT NULL,
    name text NOT NULL CHECK (btrim(name) <> ''),
    category text NOT NULL CHECK (btrim(category) <> ''),
    location text,
    source_ref text,
    quantity numeric CHECK (quantity >= 0 AND quantity <> 'NaN'::numeric),
    unit text,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (id, client_id, owner_id),
    FOREIGN KEY (client_id, owner_id) REFERENCES public.clients(id, owner_id) ON DELETE CASCADE
);
CREATE INDEX business_inventory_client_idx ON pantheon.business_inventory(client_id);

CREATE TABLE pantheon.business_project_inventory (
    project_id uuid NOT NULL,
    inventory_id uuid NOT NULL,
    client_id uuid NOT NULL,
    owner_id uuid NOT NULL,
    PRIMARY KEY (project_id, inventory_id),
    FOREIGN KEY (project_id, client_id, owner_id)
        REFERENCES public.projects(id, client_id, owner_id) ON DELETE CASCADE,
    FOREIGN KEY (inventory_id, client_id, owner_id)
        REFERENCES pantheon.business_inventory(id, client_id, owner_id) ON DELETE CASCADE
);
CREATE INDEX project_inventory_item_idx ON pantheon.business_project_inventory(inventory_id);

CREATE TABLE pantheon.business_task_details (
    task_id uuid PRIMARY KEY REFERENCES public.tasks(id) ON DELETE CASCADE,
    assigned_to text,
    blocked_reason text,
    source_ref text
);

ALTER TABLE pantheon.business_inventory ENABLE ROW LEVEL SECURITY;
ALTER TABLE pantheon.business_project_inventory ENABLE ROW LEVEL SECURITY;
ALTER TABLE pantheon.business_task_details ENABLE ROW LEVEL SECURITY;

CREATE VIEW pantheon.business_project_overview WITH (security_invoker=true) AS
SELECT p.id AS project_id, p.owner_id, c.id AS client_id, c.name AS client_name,
       p.name AS project_name, p.status,
       (SELECT count(*) FROM public.tasks t WHERE t.project_id=p.id AND t.owner_id=p.owner_id) AS task_count,
       (SELECT count(*) FROM public.assets a WHERE a.project_id=p.id AND a.owner_id=p.owner_id) AS digital_asset_count,
       (SELECT count(*) FROM pantheon.business_project_inventory i WHERE i.project_id=p.id) AS linked_inventory_count
FROM public.projects p
LEFT JOIN public.clients c ON c.id=p.client_id AND c.owner_id=p.owner_id;

REVOKE ALL ON pantheon.business_inventory, pantheon.business_project_inventory,
    pantheon.business_task_details, pantheon.business_project_overview FROM PUBLIC, anon, authenticated;
