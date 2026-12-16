-- =====================================================================
-- TaskD (IWEY School) - Backend PostgreSQL
-- Migration 004 : identity.cv_skills (MASTER)
-- Copyright (c) 2026 Charbel RUSTICO - https://github.com/charbelrustico
-- Dépend de : 002 (identity.cvs) et 003 (offer.skills).
-- Fichier séparé pour éviter une dépendance circulaire identity <-> offer.
-- Clé étrangère inter-schémas : cv_skills.skill_id vers offer.skills.
-- =====================================================================
BEGIN;

CREATE TABLE IF NOT EXISTS identity.cv_skills (
  cv_id       uuid        NOT NULL,
  skill_id    uuid        NOT NULL,
  function    text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pk_cv_skills PRIMARY KEY (cv_id, skill_id),
  CONSTRAINT fk_cv_skills_cv FOREIGN KEY (cv_id)
    REFERENCES identity.cvs (id) ON DELETE CASCADE,
  CONSTRAINT fk_cv_skills_skill FOREIGN KEY (skill_id)
    REFERENCES offer.skills (id) ON DELETE RESTRICT
);
CREATE OR REPLACE TRIGGER trg_cv_skills_set_updated_at
  BEFORE UPDATE ON identity.cv_skills
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
COMMENT ON TABLE identity.cv_skills IS 'Compétences d''un CV (MASTER). Pas de niveau de maîtrise (hors périmètre). Au moins une par CV : application.';
COMMENT ON COLUMN identity.cv_skills.function IS 'MCD : function_skill. Contexte d''usage de la compétence dans le CV (US-08).';

CREATE INDEX IF NOT EXISTS ix_cv_skills_skill
  ON identity.cv_skills (skill_id);

COMMIT;
