CREATE SCHEMA IF NOT EXISTS tams;
REVOKE ALL ON SCHEMA tams FROM PUBLIC;
SET search_path TO tams,public;
CREATE TABLE IF NOT EXISTS migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE users (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), email text NOT NULL UNIQUE, name text NOT NULL,
 password_hash text NOT NULL, role text NOT NULL CHECK(role IN ('ADMIN','TRAINER','STUDENT')),
 code text UNIQUE, phone text NOT NULL DEFAULT '', photo_url text NOT NULL DEFAULT '', specialization text NOT NULL DEFAULT '',
 active boolean NOT NULL DEFAULT true, must_change_password boolean NOT NULL DEFAULT true,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE batches (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL UNIQUE, course text NOT NULL,
 start_date date NOT NULL, end_date date NOT NULL CHECK(end_date>=start_date), status text NOT NULL DEFAULT 'ACTIVE' CHECK(status IN ('ACTIVE','CLOSED')),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE batch_members (
 batch_id uuid REFERENCES batches(id), user_id uuid REFERENCES users(id), is_primary boolean NOT NULL DEFAULT false,
 joined_on date NOT NULL DEFAULT CURRENT_DATE, left_on date, PRIMARY KEY(batch_id,user_id), CHECK(left_on IS NULL OR left_on>=joined_on)
);
CREATE UNIQUE INDEX one_primary_trainer ON batch_members(batch_id) WHERE is_primary AND left_on IS NULL;
CREATE TABLE sessions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), batch_id uuid NOT NULL REFERENCES batches(id), trainer_id uuid NOT NULL REFERENCES users(id),
 topic text NOT NULL, description text NOT NULL DEFAULT '', session_date date NOT NULL, start_time time NOT NULL, end_time time NOT NULL CHECK(end_time>start_time),
 status text NOT NULL DEFAULT 'PLANNED' CHECK(status IN ('PLANNED','COMPLETED','CANCELLED')), covered_notes text NOT NULL DEFAULT '',created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE attendance (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),batch_id uuid NOT NULL REFERENCES batches(id),student_id uuid NOT NULL REFERENCES users(id),
 session_date date NOT NULL,status text NOT NULL CHECK(status IN ('PRESENT','ABSENT','LEAVE')),marked_by uuid NOT NULL REFERENCES users(id),marked_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(batch_id,student_id,session_date)
);
CREATE TABLE leaves (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid NOT NULL REFERENCES users(id),leave_type text NOT NULL,
 from_date date NOT NULL,to_date date NOT NULL CHECK(to_date>=from_date),reason text NOT NULL,
 status text NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','APPROVED','REJECTED','CANCELLED')),
 decided_by uuid REFERENCES users(id),decided_at timestamptz,decision_comment text NOT NULL DEFAULT '',created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE feedback (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),from_user_id uuid NOT NULL REFERENCES users(id),target_type text NOT NULL CHECK(target_type IN ('TRAINER','STUDENT','SESSION')),
 target_id uuid NOT NULL,rating integer NOT NULL CHECK(rating BETWEEN 1 AND 5),comment text NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),UNIQUE(from_user_id,target_type,target_id)
);
CREATE TABLE announcements (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),title text NOT NULL,body text NOT NULL,audience text NOT NULL CHECK(audience IN ('ALL','ADMIN','TRAINER','STUDENT','BATCH')),
 batch_id uuid REFERENCES batches(id),created_by uuid NOT NULL REFERENCES users(id),created_at timestamptz NOT NULL DEFAULT now(),CHECK((audience='BATCH')=(batch_id IS NOT NULL))
);
CREATE TABLE problems (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),batch_id uuid NOT NULL REFERENCES batches(id),created_by uuid NOT NULL REFERENCES users(id),title text NOT NULL,statement text NOT NULL,
 sample_input text NOT NULL DEFAULT '',sample_output text NOT NULL DEFAULT '',languages text[] NOT NULL,due_at timestamptz NOT NULL,created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE test_cases (id uuid PRIMARY KEY DEFAULT gen_random_uuid(),problem_id uuid NOT NULL REFERENCES problems(id),input text NOT NULL,expected_output text NOT NULL);
CREATE TABLE submissions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),problem_id uuid NOT NULL REFERENCES problems(id),student_id uuid NOT NULL REFERENCES users(id),language text NOT NULL,source_code text NOT NULL,
 verdict text NOT NULL,passed_count integer NOT NULL,score numeric NOT NULL CHECK(score BETWEEN 0 AND 100),is_late boolean NOT NULL,
 reviewer_comment text NOT NULL DEFAULT '',reviewed_by uuid REFERENCES users(id),created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE stock_items (id uuid PRIMARY KEY DEFAULT gen_random_uuid(),name text NOT NULL,category text NOT NULL,unit text NOT NULL,opening_qty integer NOT NULL CHECK(opening_qty>=0),available_qty integer NOT NULL CHECK(available_qty>=0),min_level integer NOT NULL CHECK(min_level>=0),created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE stock_transactions (id uuid PRIMARY KEY DEFAULT gen_random_uuid(),item_id uuid NOT NULL REFERENCES stock_items(id),type text NOT NULL CHECK(type IN ('RECEIVED','ISSUED')),quantity integer NOT NULL CHECK(quantity>0),txn_date date NOT NULL,party text NOT NULL,remarks text NOT NULL,recorded_by uuid NOT NULL REFERENCES users(id),created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE audit_logs (id uuid PRIMARY KEY DEFAULT gen_random_uuid(),actor_id uuid REFERENCES users(id),action text NOT NULL,entity text NOT NULL,entity_id text,old_value jsonb,new_value jsonb,created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE auth_sessions (id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid NOT NULL REFERENCES users(id),token_hash text NOT NULL UNIQUE,expires_at timestamptz NOT NULL,created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE password_resets (token_hash text PRIMARY KEY,user_id uuid NOT NULL REFERENCES users(id),expires_at timestamptz NOT NULL);
CREATE TABLE rate_limits (key text PRIMARY KEY,count integer NOT NULL,reset_at timestamptz NOT NULL);
CREATE INDEX ON attendance(batch_id,session_date);
CREATE INDEX ON attendance(student_id);
CREATE INDEX ON sessions(batch_id,session_date);
CREATE INDEX ON leaves(status);
CREATE INDEX ON leaves(user_id,from_date,to_date);
CREATE INDEX ON submissions(problem_id,student_id);
CREATE INDEX ON audit_logs(entity,entity_id);
CREATE INDEX ON batch_members(user_id);
-- Private schema is never exposed through Supabase's public Data API.
DO $$ DECLARE t record; BEGIN FOR t IN SELECT tablename FROM pg_tables WHERE schemaname='tams' LOOP EXECUTE format('ALTER TABLE tams.%I ENABLE ROW LEVEL SECURITY',t.tablename); END LOOP; END $$;
REVOKE ALL ON ALL TABLES IN SCHEMA tams FROM PUBLIC;
