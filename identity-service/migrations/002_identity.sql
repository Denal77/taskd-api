-- =====================================================================
-- TaskD (IWEY School) - Backend PostgreSQL
-- Migration 002 : schéma identity (comptes, sessions, profils métier, CV)
-- Copyright (c) 2026 Charbel RUSTICO - https://github.com/charbelrustico
-- Dépend de : 001. Table cv_skills (MASTER) : voir 004 (dépend de offer.skills).
-- =====================================================================
BEGIN;

-- ---------------------------------------------------------------------
-- users (USERS)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS identity.users (
  id             uuid        NOT NULL DEFAULT gen_random_uuid(),
  last_name      text        NOT NULL,
  first_name     text        NOT NULL,
  username       text,
  profession     text        NOT NULL,
  phone_number   text        NOT NULL,
  email          text        NOT NULL,
  password_hash  text        NOT NULL,
  accept_cgu     boolean     NOT NULL,
  is_suspended   boolean     NOT NULL DEFAULT false,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pk_users PRIMARY KEY (id),
  CONSTRAINT uq_users_email UNIQUE (email),
  CONSTRAINT uq_users_username UNIQUE (username),
  CONSTRAINT ck_users_email_lowercase CHECK (email = lower(email)),
  CONSTRAINT ck_users_accept_cgu CHECK (accept_cgu IS TRUE)
);
CREATE OR REPLACE TRIGGER trg_users_set_updated_at
  BEFORE UPDATE ON identity.users
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

COMMENT ON TABLE identity.users IS 'Compte utilisateur (USERS). Jamais supprimé physiquement : anonymisation (US-41).';
COMMENT ON COLUMN identity.users.username IS 'Nom d''utilisateur facultatif, unique quand renseigné.';
COMMENT ON COLUMN identity.users.email IS 'Email de connexion, unique, enregistré en minuscules (RG-01).';
COMMENT ON COLUMN identity.users.password_hash IS 'Mot de passe haché (bcrypt ou argon2), jamais en clair.';
COMMENT ON COLUMN identity.users.accept_cgu IS 'Doit être vrai pour créer le compte (RG-02).';
COMMENT ON COLUMN identity.users.is_suspended IS 'Compte suspendu par un administrateur : connexion refusée (RG-04).';

-- ---------------------------------------------------------------------
-- delegators / collaborators (sous-entités de USERS, héritage sans XT)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS identity.delegators (
  user_id     uuid        NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pk_delegators PRIMARY KEY (user_id),
  CONSTRAINT fk_delegators_user FOREIGN KEY (user_id)
    REFERENCES identity.users (id) ON DELETE RESTRICT
);
CREATE OR REPLACE TRIGGER trg_delegators_set_updated_at
  BEFORE UPDATE ON identity.delegators
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
COMMENT ON TABLE identity.delegators IS 'Rôle délégueur (DELEGATORS). Un utilisateur peut aussi être collaborateur (RG-05).';

CREATE TABLE IF NOT EXISTS identity.collaborators (
  user_id     uuid        NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pk_collaborators PRIMARY KEY (user_id),
  CONSTRAINT fk_collaborators_user FOREIGN KEY (user_id)
    REFERENCES identity.users (id) ON DELETE RESTRICT
);
CREATE OR REPLACE TRIGGER trg_collaborators_set_updated_at
  BEFORE UPDATE ON identity.collaborators
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
COMMENT ON TABLE identity.collaborators IS 'Rôle collaborateur (COLLABORATORS). Un utilisateur peut aussi être délégueur (RG-05).';

-- ---------------------------------------------------------------------
-- login_attempts (LOGIN_ATTEMPTS)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS identity.login_attempts (
  id            uuid        NOT NULL DEFAULT gen_random_uuid(),
  attempted_at  timestamptz NOT NULL DEFAULT now(),
  user_id       uuid        NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pk_login_attempts PRIMARY KEY (id),
  CONSTRAINT fk_login_attempts_user FOREIGN KEY (user_id)
    REFERENCES identity.users (id) ON DELETE RESTRICT
);
CREATE OR REPLACE TRIGGER trg_login_attempts_set_updated_at
  BEFORE UPDATE ON identity.login_attempts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
COMMENT ON TABLE identity.login_attempts IS 'Tentative de connexion d''un compte existant (TRY, RG-07). Sans session ouverte = échec.';

-- ---------------------------------------------------------------------
-- sessions (SESSIONS) : rattachée à la tentative qui l'a ouverte (OPEN)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS identity.sessions (
  id                 uuid        NOT NULL DEFAULT gen_random_uuid(),
  last_activity_at   timestamptz NOT NULL DEFAULT now(),
  invalidated_at     timestamptz,
  token_hash         text,
  login_attempt_id   uuid        NOT NULL,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pk_sessions PRIMARY KEY (id),
  CONSTRAINT uq_sessions_login_attempt UNIQUE (login_attempt_id),
  CONSTRAINT fk_sessions_login_attempt FOREIGN KEY (login_attempt_id)
    REFERENCES identity.login_attempts (id) ON DELETE RESTRICT
);
CREATE OR REPLACE TRIGGER trg_sessions_set_updated_at
  BEFORE UPDATE ON identity.sessions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
COMMENT ON TABLE identity.sessions IS 'Session ouverte par une tentative réussie (OPEN 1,1). Expire après 7 jours d''inactivité (RG-09, application).';
COMMENT ON COLUMN identity.sessions.invalidated_at IS 'MCD : invalidate_session_at. Renseignée à la déconnexion ou à l''expiration.';
COMMENT ON COLUMN identity.sessions.token_hash IS 'MCD : token_hash_session. Haché du jeton ; nul si JWT avec identifiant de session.';

-- ---------------------------------------------------------------------
-- job_profiles (JOB_PROFILES)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS identity.job_profiles (
  id               uuid        NOT NULL DEFAULT gen_random_uuid(),
  title            text        NOT NULL,
  rank             smallint    NOT NULL,
  collaborator_id  uuid        NOT NULL,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pk_job_profiles PRIMARY KEY (id),
  CONSTRAINT fk_job_profiles_collaborator FOREIGN KEY (collaborator_id)
    REFERENCES identity.collaborators (user_id) ON DELETE RESTRICT,
  CONSTRAINT ck_job_profiles_title_length CHECK (char_length(title) BETWEEN 3 AND 80)
);
-- UNIQUE avec expression : une contrainte de table ne l'accepte pas, c'est donc un index unique.
CREATE UNIQUE INDEX IF NOT EXISTS uq_job_profiles_collaborator_lower_title
  ON identity.job_profiles (collaborator_id, lower(title));
CREATE OR REPLACE TRIGGER trg_job_profiles_set_updated_at
  BEFORE UPDATE ON identity.job_profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
COMMENT ON TABLE identity.job_profiles IS 'Profil métier d''un collaborateur (5 au plus, RG-10 côté application).';
COMMENT ON COLUMN identity.job_profiles.rank IS 'Rang dans la liste ; le premier profil est le titre affiché.';

-- ---------------------------------------------------------------------
-- cvs (CVS) et experiences (EXPERIENCES)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS identity.cvs (
  id               uuid        NOT NULL DEFAULT gen_random_uuid(),
  function         text        NOT NULL,
  biography        text,
  collaborator_id  uuid        NOT NULL,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pk_cvs PRIMARY KEY (id),
  CONSTRAINT uq_cvs_collaborator UNIQUE (collaborator_id),
  CONSTRAINT fk_cvs_collaborator FOREIGN KEY (collaborator_id)
    REFERENCES identity.collaborators (user_id) ON DELETE RESTRICT,
  CONSTRAINT ck_cvs_biography_length CHECK (char_length(biography) <= 2000)
);
CREATE OR REPLACE TRIGGER trg_cvs_set_updated_at
  BEFORE UPDATE ON identity.cvs
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
COMMENT ON TABLE identity.cvs IS 'CV d''un collaborateur (HAVE 0,1 : au plus un CV).';
COMMENT ON COLUMN identity.cvs.function IS 'MCD : function_cv. Fonction exercée (US-08).';

CREATE TABLE IF NOT EXISTS identity.experiences (
  id          uuid        NOT NULL DEFAULT gen_random_uuid(),
  name        text        NOT NULL,
  start_date  date        NOT NULL,
  end_date    date,
  activity    text,
  cv_id       uuid        NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pk_experiences PRIMARY KEY (id),
  CONSTRAINT fk_experiences_cv FOREIGN KEY (cv_id)
    REFERENCES identity.cvs (id) ON DELETE CASCADE,
  CONSTRAINT ck_experiences_end_after_start CHECK (end_date IS NULL OR end_date >= start_date)
);
CREATE OR REPLACE TRIGGER trg_experiences_set_updated_at
  BEFORE UPDATE ON identity.experiences
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
COMMENT ON TABLE identity.experiences IS 'Expérience d''un CV (POSSESS). Composition : supprimée avec le CV.';
COMMENT ON COLUMN identity.experiences.end_date IS 'Vide = expérience en cours (RG-12).';

-- ---------------------------------------------------------------------
-- Index sur clés étrangères et filtres (justifiés dans le MPD §7)
-- ---------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS ix_login_attempts_user_attempted_at
  ON identity.login_attempts (user_id, attempted_at DESC);
CREATE INDEX IF NOT EXISTS ix_sessions_active_last_activity
  ON identity.sessions (last_activity_at) WHERE invalidated_at IS NULL;
CREATE INDEX IF NOT EXISTS ix_experiences_cv
  ON identity.experiences (cv_id);

COMMIT;
