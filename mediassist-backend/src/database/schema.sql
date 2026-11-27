-- ============================================================
-- MEDIASSIST AI - PostgreSQL Database Schema
-- ============================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================
-- TABLE 1: users
-- ============================================================
CREATE TABLE IF NOT EXISTS users (
    id                UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    email             VARCHAR(255) NOT NULL UNIQUE,
    password_hash     TEXT        NOT NULL,
    first_name        VARCHAR(100) NOT NULL,
    last_name         VARCHAR(100) NOT NULL,
    date_of_birth     DATE,
    phone             VARCHAR(30),
    role              VARCHAR(20) NOT NULL DEFAULT 'patient'
                          CHECK (role IN ('patient', 'admin', 'provider')),
    is_active         BOOLEAN     NOT NULL DEFAULT TRUE,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_email     ON users (email);
CREATE INDEX IF NOT EXISTS idx_users_role      ON users (role);
CREATE INDEX IF NOT EXISTS idx_users_is_active ON users (is_active);

DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM pg_class WHERE oid = to_regclass('public.user_profiles') AND relkind = 'v'
    ) THEN
        DROP VIEW user_profiles;
    END IF;
    IF to_regclass('public.user_profiles') IS NULL AND to_regclass('public.health_profiles') IS NOT NULL THEN
        DROP TRIGGER IF EXISTS trg_health_profiles_updated_at ON health_profiles;
        DROP TRIGGER IF EXISTS trg_health_profiles_audit ON health_profiles;
        ALTER TABLE health_profiles RENAME TO user_profiles;
    END IF;

    IF EXISTS (
        SELECT 1 FROM pg_class WHERE oid = to_regclass('public.health_records') AND relkind = 'v'
    ) THEN
        DROP VIEW health_records;
    END IF;
    IF to_regclass('public.health_records') IS NULL AND to_regclass('public.medical_history') IS NOT NULL THEN
        DROP TRIGGER IF EXISTS trg_medical_history_updated_at ON medical_history;
        DROP TRIGGER IF EXISTS trg_medical_history_audit ON medical_history;
        ALTER TABLE medical_history RENAME TO health_records;
    END IF;
END;
$$;

-- ============================================================
-- TABLE 2: user_profiles
-- ============================================================
CREATE TABLE IF NOT EXISTS user_profiles (
    id                        UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id                   UUID        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    blood_type                VARCHAR(5)  CHECK (blood_type IN ('A+','A-','B+','B-','AB+','AB-','O+','O-')),
    height_cm                 NUMERIC(5,2),
    weight_kg                 NUMERIC(5,2),
    emergency_contact_name    VARCHAR(200),
    emergency_contact_phone   VARCHAR(30),
    insurance_provider        VARCHAR(200),
    insurance_policy_number   VARCHAR(100),
    primary_care_physician    VARCHAR(200),
    notes                     TEXT,
    created_at                TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at                TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_user_profiles_user_id ON user_profiles (user_id);

-- ============================================================
-- TABLE 3: health_records
-- ============================================================
CREATE TABLE IF NOT EXISTS health_records (
    id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    condition_name  VARCHAR(300) NOT NULL,
    diagnosed_date  DATE,
    status          VARCHAR(20) NOT NULL DEFAULT 'active'
                        CHECK (status IN ('active', 'resolved', 'chronic')),
    notes           TEXT,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_health_records_user_id ON health_records (user_id);
CREATE INDEX IF NOT EXISTS idx_health_records_status  ON health_records (status);

-- ============================================================
-- TABLE 4: allergies
-- ============================================================
CREATE TABLE IF NOT EXISTS allergies (
    id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     UUID        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    allergen    VARCHAR(300) NOT NULL,
    reaction    TEXT,
    severity    VARCHAR(20) NOT NULL DEFAULT 'mild'
                    CHECK (severity IN ('mild', 'moderate', 'severe')),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_allergies_user_id  ON allergies (user_id);
CREATE INDEX IF NOT EXISTS idx_allergies_severity ON allergies (severity);

-- ============================================================
-- TABLE 5: medications
-- ============================================================
CREATE TABLE IF NOT EXISTS medications (
    id                  UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id             UUID        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    name                VARCHAR(300) NOT NULL,
    dosage              VARCHAR(100),
    frequency           VARCHAR(100),
    start_date          DATE,
    end_date            DATE,
    prescribing_doctor  VARCHAR(200),
    notes               TEXT,
    is_active           BOOLEAN     NOT NULL DEFAULT TRUE,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_medications_dates CHECK (end_date IS NULL OR end_date >= start_date)
);

CREATE INDEX IF NOT EXISTS idx_medications_user_id   ON medications (user_id);
CREATE INDEX IF NOT EXISTS idx_medications_is_active ON medications (is_active);

-- ============================================================
-- TABLE 6: medical_documents
-- ============================================================
CREATE TABLE IF NOT EXISTS medical_documents (
    id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    filename        VARCHAR(500) NOT NULL,
    original_name   VARCHAR(500) NOT NULL,
    file_type       VARCHAR(100),
    file_size       BIGINT,
    file_path       TEXT        NOT NULL,
    document_type   VARCHAR(30) NOT NULL DEFAULT 'other'
                        CHECK (document_type IN ('lab_result','prescription','imaging','discharge_summary','other')),
    description     TEXT,
    upload_date     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_medical_documents_user_id       ON medical_documents (user_id);
CREATE INDEX IF NOT EXISTS idx_medical_documents_document_type ON medical_documents (document_type);
CREATE INDEX IF NOT EXISTS idx_medical_documents_upload_date   ON medical_documents (upload_date DESC);

-- ============================================================
-- TABLE 7: document_analyses
-- ============================================================
CREATE TABLE IF NOT EXISTS document_analyses (
    id                        UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    document_id               UUID        NOT NULL REFERENCES medical_documents (id) ON DELETE CASCADE,
    user_id                   UUID        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    analysis_text             TEXT        NOT NULL,
    key_findings              JSONB,
    terminology_explanations  JSONB,
    suggested_questions       JSONB,
    ai_model_used             VARCHAR(100),
    created_at                TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_document_analyses_document_id ON document_analyses (document_id);
CREATE INDEX IF NOT EXISTS idx_document_analyses_user_id     ON document_analyses (user_id);

-- ============================================================
-- TABLE 8: appointments
-- ============================================================
CREATE TABLE IF NOT EXISTS appointments (
    id                  UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id             UUID        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    doctor_name         VARCHAR(200) NOT NULL,
    specialty           VARCHAR(200),
    clinic_name         VARCHAR(300),
    appointment_date    TIMESTAMPTZ NOT NULL,
    duration_minutes    INT         NOT NULL DEFAULT 30,
    status              VARCHAR(20) NOT NULL DEFAULT 'scheduled'
                            CHECK (status IN ('scheduled','completed','cancelled','no_show')),
    notes               TEXT,
    preparation_notes   TEXT,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_appointments_user_id          ON appointments (user_id);
CREATE INDEX IF NOT EXISTS idx_appointments_appointment_date ON appointments (appointment_date);
CREATE INDEX IF NOT EXISTS idx_appointments_status           ON appointments (status);

-- ============================================================
-- TABLE 9: reminders
-- ============================================================
CREATE TABLE IF NOT EXISTS reminders (
    id                      UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id                 UUID        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    type                    VARCHAR(20) NOT NULL
                                CHECK (type IN ('medication','appointment','health_check','custom')),
    title                   VARCHAR(300) NOT NULL,
    description             TEXT,
    remind_at               TIMESTAMPTZ NOT NULL,
    is_recurring            BOOLEAN     NOT NULL DEFAULT FALSE,
    recurrence_pattern      VARCHAR(20) NOT NULL DEFAULT 'none'
                                CHECK (recurrence_pattern IN ('daily','weekly','monthly','none')),
    is_active               BOOLEAN     NOT NULL DEFAULT TRUE,
    related_appointment_id  UUID        REFERENCES appointments (id) ON DELETE SET NULL,
    related_medication_id   UUID        REFERENCES medications (id) ON DELETE SET NULL,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_reminders_user_id    ON reminders (user_id);
CREATE INDEX IF NOT EXISTS idx_reminders_remind_at  ON reminders (remind_at);
CREATE INDEX IF NOT EXISTS idx_reminders_is_active  ON reminders (is_active);
CREATE INDEX IF NOT EXISTS idx_reminders_type       ON reminders (type);

-- ============================================================
-- TABLE 10: ai_conversations
-- ============================================================
CREATE TABLE IF NOT EXISTS ai_conversations (
    id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    title           VARCHAR(500),
    is_active       BOOLEAN     NOT NULL DEFAULT TRUE,
    memory_enabled  BOOLEAN     NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ai_conversations_user_id   ON ai_conversations (user_id);
CREATE INDEX IF NOT EXISTS idx_ai_conversations_is_active ON ai_conversations (is_active);

-- ============================================================
-- TABLE 11: ai_messages
-- ============================================================
CREATE TABLE IF NOT EXISTS ai_messages (
    id               UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id  UUID        NOT NULL REFERENCES ai_conversations (id) ON DELETE CASCADE,
    user_id          UUID        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    role             VARCHAR(20) NOT NULL
                         CHECK (role IN ('user','assistant','system')),
    content          TEXT        NOT NULL,
    metadata         JSONB,
    tokens_used      INT,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ai_messages_conversation_id ON ai_messages (conversation_id);
CREATE INDEX IF NOT EXISTS idx_ai_messages_user_id         ON ai_messages (user_id);
CREATE INDEX IF NOT EXISTS idx_ai_messages_created_at      ON ai_messages (created_at);
CREATE INDEX IF NOT EXISTS idx_ai_messages_role            ON ai_messages (role);

-- ============================================================
-- TABLE 12: health_reports
-- ============================================================
CREATE TABLE IF NOT EXISTS health_reports (
    id            UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id       UUID        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    title         VARCHAR(500) NOT NULL,
    report_type   VARCHAR(30) NOT NULL
                      CHECK (report_type IN ('comprehensive','medication','appointment_history','document_summary')),
    content       JSONB       NOT NULL,
    summary       TEXT,
    generated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_health_reports_user_id      ON health_reports (user_id);
CREATE INDEX IF NOT EXISTS idx_health_reports_report_type  ON health_reports (report_type);
CREATE INDEX IF NOT EXISTS idx_health_reports_generated_at ON health_reports (generated_at DESC);

-- ============================================================
-- TABLE 13: notifications
-- ============================================================
CREATE TABLE IF NOT EXISTS notifications (
    id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     UUID        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    title       VARCHAR(300) NOT NULL,
    message     TEXT        NOT NULL,
    type        VARCHAR(20) NOT NULL
                    CHECK (type IN ('reminder','appointment','system','report')),
    is_read     BOOLEAN     NOT NULL DEFAULT FALSE,
    related_id  UUID,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notifications_user_id   ON notifications (user_id);
CREATE INDEX IF NOT EXISTS idx_notifications_is_read   ON notifications (is_read);
CREATE INDEX IF NOT EXISTS idx_notifications_type      ON notifications (type);
CREATE INDEX IF NOT EXISTS idx_notifications_created_at ON notifications (created_at DESC);

-- ============================================================
-- TABLE 14: audit_logs
-- ============================================================
CREATE TABLE IF NOT EXISTS audit_logs (
    id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     UUID        REFERENCES users (id) ON DELETE SET NULL,
    action      VARCHAR(20) NOT NULL CHECK (action IN ('INSERT','UPDATE','DELETE','SELECT')),
    table_name  VARCHAR(100) NOT NULL,
    record_id   UUID,
    old_values  JSONB,
    new_values  JSONB,
    ip_address  INET,
    user_agent  TEXT,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_user_id    ON audit_logs (user_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_table_name ON audit_logs (table_name);
CREATE INDEX IF NOT EXISTS idx_audit_logs_record_id  ON audit_logs (record_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_action     ON audit_logs (action);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON audit_logs (created_at DESC);

-- ============================================================
-- TRIGGER FUNCTION: updated_at auto-update
-- ============================================================
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Apply updated_at trigger to all tables that have the column
DO $$
DECLARE
    tbl TEXT;
    tbls TEXT[] := ARRAY[
        'users', 'user_profiles', 'health_records', 'allergies',
        'medications', 'medical_documents', 'appointments', 'reminders',
        'ai_conversations', 'health_reports'
    ];
BEGIN
    FOREACH tbl IN ARRAY tbls LOOP
        EXECUTE format('
            DROP TRIGGER IF EXISTS trg_%I_updated_at ON %I;
            CREATE TRIGGER trg_%I_updated_at
                BEFORE UPDATE ON %I
                FOR EACH ROW EXECUTE FUNCTION set_updated_at();
        ', tbl, tbl, tbl, tbl);
    END LOOP;
END;
$$;

-- Legacy API/schema compatibility views; canonical tables are user_profiles and health_records.
CREATE OR REPLACE VIEW health_profiles AS SELECT * FROM user_profiles;
CREATE OR REPLACE VIEW medical_history AS SELECT * FROM health_records;

-- ============================================================
-- TRIGGER FUNCTION: audit_log
-- ============================================================
CREATE OR REPLACE FUNCTION audit_log_trigger()
RETURNS TRIGGER AS $$
DECLARE
    v_old_values JSONB;
    v_new_values JSONB;
    v_action     TEXT;
    v_record_id  UUID;
BEGIN
    v_action := TG_OP;

    IF TG_OP = 'DELETE' THEN
        v_old_values := to_jsonb(OLD);
        v_new_values := NULL;
        v_record_id  := OLD.id;
    ELSIF TG_OP = 'UPDATE' THEN
        v_old_values := to_jsonb(OLD);
        v_new_values := to_jsonb(NEW);
        v_record_id  := NEW.id;
    ELSIF TG_OP = 'INSERT' THEN
        v_old_values := NULL;
        v_new_values := to_jsonb(NEW);
        v_record_id  := NEW.id;
    END IF;

    IF TG_TABLE_NAME = 'users' THEN
        v_old_values := v_old_values - 'password_hash';
        v_new_values := v_new_values - 'password_hash';
    END IF;

    INSERT INTO audit_logs (
        action, table_name, record_id, old_values, new_values, created_at
    ) VALUES (
        v_action, TG_TABLE_NAME, v_record_id, v_old_values, v_new_values, NOW()
    );

    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Apply audit triggers to key tables
DO $$
DECLARE
    tbl TEXT;
    tbls TEXT[] := ARRAY[
        'users', 'user_profiles', 'health_records', 'allergies',
        'medications', 'medical_documents', 'document_analyses',
        'appointments', 'reminders', 'ai_conversations'
    ];
BEGIN
    FOREACH tbl IN ARRAY tbls LOOP
        EXECUTE format('
            DROP TRIGGER IF EXISTS trg_%I_audit ON %I;
            CREATE TRIGGER trg_%I_audit
                AFTER INSERT OR UPDATE OR DELETE ON %I
                FOR EACH ROW EXECUTE FUNCTION audit_log_trigger();
        ', tbl, tbl, tbl, tbl);
    END LOOP;
END;
$$;
