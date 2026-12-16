-- TakarKhobor schema (blueprint 4.1). Money = integer whole Taka. Moments = timestamptz (UTC).
-- Business dates = date in Asia/Dhaka. Every demo-capable table carries is_sample.

CREATE TYPE user_role AS ENUM ('officer', 'manager');
CREATE TYPE phone_type AS ENUM ('smartphone', 'feature_phone', 'none');
CREATE TYPE message_pref AS ENUM ('sms', 'voice', 'both');
CREATE TYPE loan_status AS ENUM ('active', 'closed');
CREATE TYPE entry_type AS ENUM ('instalment_payment', 'short_payment', 'missed_marker', 'savings_deposit', 'correction_offset');
CREATE TYPE entry_source AS ENUM ('tap', 'voice', 'text', 'seed', 'system');
CREATE TYPE conflict_status AS ENUM ('open', 'resolved');
CREATE TYPE conflict_resolution AS ENUM ('keep_committed', 'accept_incoming', 'keep_both');
CREATE TYPE flag_layer AS ENUM ('rules', 'model');
CREATE TYPE flag_status AS ENUM ('open', 'dismissed', 'corrected');
CREATE TYPE message_channel AS ENUM ('sms', 'voice', 'sms_inbound');
CREATE TYPE message_direction AS ENUM ('outbound', 'inbound');
CREATE TYPE disaster_kind AS ENUM ('flood', 'cyclone');
CREATE TYPE disaster_source AS ENUM ('manual', 'simulated_feed');
CREATE TYPE plan_status AS ENUM ('awaiting_review', 'approved', 'rejected');
CREATE TYPE visit_action AS ENUM ('gentle_reminder', 'home_visit', 'manager_reschedule_discussion', 'welfare_check', 'replan_verification');
CREATE TYPE risk_band AS ENUM ('support', 'watch', 'regular');
CREATE TYPE amendment_type AS ENUM ('deferral_voucher', 'step_down', 'disaster_hold', 'revocation');
CREATE TYPE replan_class AS ENUM ('temporary_shock', 'uncertain', 'chronic_overload', 'anomaly_review');
CREATE TYPE proposal_status AS ENUM ('proposed', 'queued_over_budget', 'field_verified', 'approved', 'rejected', 'expired');
CREATE TYPE loan_class AS ENUM ('regular', 'watchful', 'substandard', 'doubtful', 'bad');

CREATE TABLE branches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ref text UNIQUE NOT NULL,
  name_bn text NOT NULL,
  name_en text NOT NULL,
  district text NOT NULL,
  is_sample boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ref text UNIQUE NOT NULL,
  branch_id uuid NOT NULL REFERENCES branches(id),
  role user_role NOT NULL,
  login_id text UNIQUE NOT NULL,
  pin_hash text NOT NULL,
  full_name_bn text NOT NULL,
  full_name_en text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  is_sample boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE centres (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ref text UNIQUE NOT NULL,
  branch_id uuid NOT NULL REFERENCES branches(id),
  code text NOT NULL,
  name_bn text NOT NULL,
  name_en text NOT NULL,
  village_bn text NOT NULL,
  collection_weekday int NOT NULL CHECK (collection_weekday BETWEEN 0 AND 6), -- 0 = Saturday … 6 = Friday
  meeting_time text NOT NULL DEFAULT '09:00' CHECK (meeting_time ~ '^[0-2][0-9]:[0-5][0-9]$'),
  assigned_officer_id uuid NOT NULL REFERENCES users(id),
  flood_prone boolean NOT NULL DEFAULT false,
  gauge_station text,
  is_sample boolean NOT NULL DEFAULT true,
  UNIQUE (branch_id, code)
);

CREATE TABLE borrowers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ref text UNIQUE NOT NULL,
  centre_id uuid NOT NULL REFERENCES centres(id),
  member_no text NOT NULL,
  full_name_bn text NOT NULL,
  full_name_en text NOT NULL,
  guardian_name_bn text NOT NULL,
  guardian_name_en text NOT NULL DEFAULT '',
  name_search_keys text[] NOT NULL DEFAULT '{}',
  phone_msisdn text CHECK (phone_msisdn IS NULL OR phone_msisdn ~ '^\+8801[0-9]{9}$'),
  phone_type phone_type NOT NULL,
  message_pref message_pref NOT NULL,
  passbook_code text UNIQUE NOT NULL,
  passbook_token text UNIQUE NOT NULL CHECK (length(passbook_token) = 16),
  member_since date NOT NULL,
  is_sample boolean NOT NULL DEFAULT true,
  UNIQUE (centre_id, member_no)
);

CREATE TABLE loan_products (
  code text PRIMARY KEY,
  name_bn text NOT NULL,
  default_service_charge_rate numeric(5,4) NOT NULL,
  allowed_durations_weeks int[] NOT NULL,
  min_grace_days int NOT NULL,
  min_principal int NOT NULL,
  max_principal int NOT NULL,
  principal_step int NOT NULL
);

CREATE TABLE loans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  borrower_id uuid NOT NULL REFERENCES borrowers(id),
  product_code text NOT NULL REFERENCES loan_products(code),
  principal_bdt int NOT NULL CHECK (principal_bdt > 0),
  service_charge_rate numeric(5,4) NOT NULL CHECK (service_charge_rate > 0),
  total_payable_bdt int NOT NULL,
  weekly_instalment_bdt int NOT NULL CHECK (weekly_instalment_bdt > 0),
  final_instalment_bdt int NOT NULL CHECK (final_instalment_bdt > 0),
  duration_weeks int NOT NULL CHECK (duration_weeks > 1),
  disbursed_on date NOT NULL,
  first_due_date date NOT NULL CHECK (first_due_date > disbursed_on),
  status loan_status NOT NULL DEFAULT 'active',
  is_sample boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (total_payable_bdt = weekly_instalment_bdt * (duration_weeks - 1) + final_instalment_bdt),
  CHECK (final_instalment_bdt <= weekly_instalment_bdt)
);
CREATE UNIQUE INDEX loans_one_active_per_borrower ON loans (borrower_id) WHERE status = 'active';

-- Principal must respect the product's limits (checked against the product row).
CREATE FUNCTION tk_check_loan_product() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE p loan_products;
BEGIN
  SELECT * INTO p FROM loan_products WHERE code = NEW.product_code;
  IF NEW.principal_bdt < p.min_principal OR NEW.principal_bdt > p.max_principal OR NEW.principal_bdt % p.principal_step <> 0 THEN
    RAISE EXCEPTION 'loan principal % is outside product % limits', NEW.principal_bdt, p.code USING ERRCODE = 'check_violation';
  END IF;
  IF NOT (NEW.duration_weeks = ANY (p.allowed_durations_weeks)) THEN
    RAISE EXCEPTION 'loan duration % weeks is not allowed for product %', NEW.duration_weeks, p.code USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.first_due_date - NEW.disbursed_on < p.min_grace_days THEN
    RAISE EXCEPTION 'first instalment must be at least % days after disbursement', p.min_grace_days USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER loans_product_check BEFORE INSERT ON loans FOR EACH ROW EXECUTE FUNCTION tk_check_loan_product();

CREATE TABLE repayment_schedule (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  loan_id uuid NOT NULL REFERENCES loans(id),
  week_no int NOT NULL CHECK (week_no >= 1),
  due_date date NOT NULL,
  amount_due_bdt int NOT NULL CHECK (amount_due_bdt > 0),
  UNIQUE (loan_id, week_no)
);

CREATE TABLE ledger_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_tx_id uuid NOT NULL UNIQUE,
  loan_id uuid NOT NULL REFERENCES loans(id),
  borrower_id uuid NOT NULL REFERENCES borrowers(id),
  centre_id uuid NOT NULL REFERENCES centres(id),
  officer_id uuid NOT NULL REFERENCES users(id),
  week_no int NOT NULL CHECK (week_no >= 1),
  entry_type entry_type NOT NULL,
  amount_bdt int NOT NULL,
  offset_of_type entry_type,
  parent_entry_id uuid REFERENCES ledger_entries(id),
  stated_remaining_bdt int CHECK (stated_remaining_bdt IS NULL OR stated_remaining_bdt >= 0),
  source entry_source NOT NULL,
  recorded_at_device timestamptz NOT NULL,
  received_at_server timestamptz NOT NULL DEFAULT now(),
  collection_date date NOT NULL,
  device_id text NOT NULL DEFAULT 'server',
  note text CHECK (note IS NULL OR length(note) <= 200),
  is_sample boolean NOT NULL DEFAULT true,
  CHECK (
    (entry_type = 'correction_offset' AND parent_entry_id IS NOT NULL AND amount_bdt <= 0 AND offset_of_type IS NOT NULL AND offset_of_type <> 'correction_offset')
    OR (entry_type <> 'correction_offset' AND parent_entry_id IS NULL AND offset_of_type IS NULL AND amount_bdt >= 0)
  ),
  CHECK (entry_type <> 'missed_marker' OR amount_bdt = 0),
  CHECK (entry_type <> 'savings_deposit' OR amount_bdt > 0)
);
CREATE UNIQUE INDEX ledger_one_reversal_per_entry ON ledger_entries (parent_entry_id) WHERE entry_type = 'correction_offset';
CREATE INDEX ledger_loan_week ON ledger_entries (loan_id, week_no);
CREATE INDEX ledger_officer_day ON ledger_entries (officer_id, collection_date);
CREATE INDEX ledger_centre_day ON ledger_entries (centre_id, collection_date);
CREATE INDEX ledger_borrower ON ledger_entries (borrower_id);

-- A correction must point at an entry of the same loan and week, and fully reverse it.
CREATE FUNCTION tk_check_correction() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE parent ledger_entries;
BEGIN
  IF NEW.entry_type = 'correction_offset' THEN
    SELECT * INTO parent FROM ledger_entries WHERE id = NEW.parent_entry_id;
    IF parent.entry_type = 'correction_offset' THEN
      RAISE EXCEPTION 'a correction cannot reverse another correction' USING ERRCODE = 'check_violation';
    END IF;
    IF parent.loan_id <> NEW.loan_id OR parent.week_no <> NEW.week_no OR NEW.offset_of_type <> parent.entry_type OR NEW.amount_bdt <> -parent.amount_bdt THEN
      RAISE EXCEPTION 'a correction must fully reverse its parent entry' USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM loans WHERE id = NEW.loan_id AND borrower_id = NEW.borrower_id) THEN
    RAISE EXCEPTION 'ledger entry borrower does not match the loan' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER ledger_correction_check BEFORE INSERT ON ledger_entries FOR EACH ROW EXECUTE FUNCTION tk_check_correction();

CREATE TABLE replan_proposals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  loan_id uuid NOT NULL REFERENCES loans(id),
  borrower_id uuid NOT NULL REFERENCES borrowers(id),
  branch_id uuid NOT NULL REFERENCES branches(id),
  as_of_date date NOT NULL,
  replan_class replan_class NOT NULL,
  shock_probability numeric(5,4),
  reasons_bn text[] NOT NULL DEFAULT '{}',
  reasons_en text[] NOT NULL DEFAULT '{}',
  proposed_type amendment_type,
  proposed_weeks int,
  recovery_option text CHECK (recovery_option IS NULL OR recovery_option IN ('catch_up_1_5x', 'tail_weeks')),
  alternatives jsonb NOT NULL DEFAULT '[]',
  cash_cost_by_week jsonb NOT NULL DEFAULT '{}',
  priority_score numeric NOT NULL DEFAULT 0,
  provision_estimate jsonb NOT NULL DEFAULT '{}',
  status proposal_status NOT NULL,
  field_reason text,
  field_note text,
  verified_by uuid REFERENCES users(id),
  verified_at timestamptz,
  decided_by uuid REFERENCES users(id),
  decided_at timestamptz,
  decision_note text,
  model_version text NOT NULL,
  is_sample boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX replan_one_open_per_loan ON replan_proposals (loan_id) WHERE status IN ('proposed', 'queued_over_budget', 'field_verified');

CREATE TABLE disaster_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  centre_id uuid NOT NULL REFERENCES centres(id),
  kind disaster_kind NOT NULL,
  source disaster_source NOT NULL,
  starts_on date NOT NULL,
  ends_on date,
  active boolean NOT NULL DEFAULT true,
  note_bn text,
  station text,
  level_cm int,
  created_by uuid REFERENCES users(id),
  is_sample boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_on IS NULL OR ends_on >= starts_on)
);
CREATE UNIQUE INDEX disaster_one_active_per_centre ON disaster_events (centre_id) WHERE active;

CREATE TABLE schedule_amendments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  loan_id uuid NOT NULL REFERENCES loans(id),
  type amendment_type NOT NULL,
  from_week_no int NOT NULL CHECK (from_week_no >= 1),
  weeks int NOT NULL CHECK (weeks BETWEEN 1 AND 4),
  reduced_amount_bdt int CHECK (reduced_amount_bdt IS NULL OR reduced_amount_bdt > 0),
  recovery_option text CHECK (recovery_option IS NULL OR recovery_option IN ('catch_up_1_5x', 'tail_weeks')),
  revokes_amendment_id uuid REFERENCES schedule_amendments(id),
  proposal_id uuid REFERENCES replan_proposals(id),
  disaster_event_id uuid REFERENCES disaster_events(id),
  reason text NOT NULL,
  approved_by uuid NOT NULL REFERENCES users(id),
  approved_at timestamptz NOT NULL DEFAULT now(),
  is_sample boolean NOT NULL DEFAULT true,
  CHECK ((type = 'revocation') = (revokes_amendment_id IS NOT NULL)),
  CHECK (type <> 'step_down' OR (reduced_amount_bdt IS NOT NULL AND recovery_option IS NOT NULL))
);
CREATE UNIQUE INDEX amendment_one_revocation ON schedule_amendments (revokes_amendment_id) WHERE type = 'revocation';

CREATE FUNCTION tk_check_revocation() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE target schedule_amendments;
BEGIN
  IF NEW.type = 'revocation' THEN
    SELECT * INTO target FROM schedule_amendments WHERE id = NEW.revokes_amendment_id;
    IF target.loan_id <> NEW.loan_id OR target.type = 'revocation' THEN
      RAISE EXCEPTION 'a revocation must point to an earlier amendment of the same loan' USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER amendment_revocation_check BEFORE INSERT ON schedule_amendments FOR EACH ROW EXECUTE FUNCTION tk_check_revocation();

CREATE TABLE branch_liquidity_inputs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id uuid NOT NULL REFERENCES branches(id),
  as_of_date date NOT NULL,
  bank_reserve_bdt int NOT NULL CHECK (bank_reserve_bdt >= 0),
  entered_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE sync_conflicts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  loan_id uuid NOT NULL REFERENCES loans(id),
  week_no int NOT NULL,
  committed_entry_id uuid NOT NULL REFERENCES ledger_entries(id),
  incoming_payload jsonb NOT NULL,
  incoming_client_tx_id uuid NOT NULL UNIQUE,
  incoming_officer_id uuid NOT NULL REFERENCES users(id),
  amounts_differ boolean NOT NULL,
  reason_code text NOT NULL,
  status conflict_status NOT NULL DEFAULT 'open',
  resolution conflict_resolution,
  resolution_note text,
  resolved_by uuid REFERENCES users(id),
  resolved_at timestamptz,
  resulting_entry_id uuid REFERENCES ledger_entries(id),
  is_sample boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((status = 'resolved') = (resolution IS NOT NULL))
);

CREATE TABLE entry_guard_flags (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ledger_entry_id uuid NOT NULL REFERENCES ledger_entries(id),
  layer flag_layer NOT NULL,
  rule_code text NOT NULL,
  score numeric,
  reason_bn text NOT NULL,
  reason_en text NOT NULL,
  status flag_status NOT NULL DEFAULT 'open',
  review_note text,
  reviewed_by uuid REFERENCES users(id),
  reviewed_at timestamptz,
  correction_entry_id uuid REFERENCES ledger_entries(id),
  is_sample boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (ledger_entry_id, rule_code)
);
CREATE INDEX guard_flags_status ON entry_guard_flags (status);

CREATE TABLE cash_reconciliations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_tx_id uuid NOT NULL UNIQUE,
  officer_id uuid NOT NULL REFERENCES users(id),
  collection_date date NOT NULL,
  denomination_counts jsonb NOT NULL,
  coins_and_small_bdt int NOT NULL CHECK (coins_and_small_bdt >= 0),
  counted_bdt int NOT NULL CHECK (counted_bdt >= 0),
  client_expected_bdt int NOT NULL,
  server_expected_bdt int NOT NULL,
  variance_bdt int NOT NULL,
  status text NOT NULL CHECK (status IN ('matched', 'short', 'over')),
  note text,
  is_sample boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX cash_officer_day ON cash_reconciliations (officer_id, collection_date, created_at DESC);

CREATE TABLE simulated_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  borrower_id uuid REFERENCES borrowers(id),
  branch_id uuid REFERENCES branches(id),
  channel message_channel NOT NULL,
  direction message_direction NOT NULL,
  template_code text NOT NULL,
  body_bn text NOT NULL,
  spoken_script_bn text,
  audio_data_uri text,
  audio_provider text,
  related_entry_id uuid REFERENCES ledger_entries(id),
  target_due_date date,
  from_msisdn text,
  to_msisdn text,
  label text NOT NULL DEFAULT 'সিমুলেটেড — আসল SMS পাঠানো হয়নি',
  is_sample boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX messages_no_duplicate_reminder ON simulated_messages (borrower_id, template_code, channel, target_due_date) WHERE target_due_date IS NOT NULL;
CREATE UNIQUE INDEX messages_one_receipt_per_entry ON simulated_messages (related_entry_id, channel) WHERE related_entry_id IS NOT NULL;
CREATE INDEX messages_created ON simulated_messages (created_at DESC);

CREATE TABLE risk_scores (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  loan_id uuid NOT NULL REFERENCES loans(id),
  borrower_id uuid NOT NULL REFERENCES borrowers(id),
  as_of_date date NOT NULL,
  probability numeric(5,4) NOT NULL,
  band risk_band NOT NULL,
  features jsonb NOT NULL,
  contributions jsonb NOT NULL,
  reasons_bn text[] NOT NULL DEFAULT '{}',
  reasons_en text[] NOT NULL DEFAULT '{}',
  disaster_adjusted boolean NOT NULL DEFAULT false,
  model_version text NOT NULL,
  computed_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (loan_id, as_of_date, model_version)
);

CREATE TABLE visit_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  officer_id uuid NOT NULL REFERENCES users(id),
  plan_date date NOT NULL,
  thread_id text NOT NULL UNIQUE,
  status plan_status NOT NULL,
  draft_plan jsonb NOT NULL,
  final_plan jsonb,
  officer_edits jsonb,
  generator text NOT NULL,
  errors jsonb NOT NULL DEFAULT '[]',
  created_at timestamptz NOT NULL DEFAULT now(),
  decided_at timestamptz
);

CREATE TABLE weekly_briefs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id uuid NOT NULL REFERENCES branches(id),
  week_start date NOT NULL,
  kpi_json jsonb NOT NULL,
  text_bn text NOT NULL,
  sentences jsonb NOT NULL DEFAULT '[]',
  generator text NOT NULL,
  verifier_result jsonb NOT NULL,
  is_sample boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE ai_call_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  feature text NOT NULL,
  provider text NOT NULL,
  model text NOT NULL,
  latency_ms int NOT NULL,
  input_tokens int,
  output_tokens int,
  outcome text NOT NULL CHECK (outcome IN ('ok', 'rate_limited', 'unavailable', 'invalid_output', 'timeout', 'error', 'skipped_real_data')),
  error_detail text,
  all_sample boolean NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ai_call_log_created ON ai_call_log (created_at DESC);
