-- =====================================================================
-- TaskD (IWEY School) - Backend PostgreSQL
-- Migration 003 : schéma offer (compétences, offres, tâches, fichiers, candidatures)
-- Copyright (c) 2026 Charbel RUSTICO - https://github.com/charbelrustico
-- Dépend de : 001, 002. Clés étrangères inter-schémas : offers.delegator_id
-- et applications.collaborator_id vers identity.
-- =====================================================================
BEGIN;

-- ---------------------------------------------------------------------
-- skills (SKILLS) : référentiel partagé (REQUIRE et MASTER)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS offer.skills (
  id          uuid        NOT NULL DEFAULT gen_random_uuid(),
  name        text        NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pk_skills PRIMARY KEY (id)
);
CREATE OR REPLACE TRIGGER trg_skills_set_updated_at
  BEFORE UPDATE ON offer.skills
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
COMMENT ON TABLE offer.skills IS 'Référentiel de compétences géré par l''administrateur (US-51).';

-- ---------------------------------------------------------------------
-- offers (OFFERS) : pas de statut propre, il se déduit des tâches
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS offer.offers (
  id            uuid        NOT NULL DEFAULT gen_random_uuid(),
  name          text        NOT NULL,
  min_budget    bigint      NOT NULL,
  max_budget    bigint      NOT NULL,
  currency      text        NOT NULL DEFAULT 'XOF',
  description   text,
  delegator_id  uuid        NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pk_offers PRIMARY KEY (id),
  CONSTRAINT fk_offers_delegator FOREIGN KEY (delegator_id)
    REFERENCES identity.delegators (user_id) ON DELETE RESTRICT,
  CONSTRAINT ck_offers_name_length CHECK (char_length(name) BETWEEN 5 AND 120),
  CONSTRAINT ck_offers_min_budget_positive CHECK (min_budget > 0),
  CONSTRAINT ck_offers_max_budget_positive CHECK (max_budget > 0),
  CONSTRAINT ck_offers_budget_range CHECK (min_budget < max_budget)
);
CREATE OR REPLACE TRIGGER trg_offers_set_updated_at
  BEFORE UPDATE ON offer.offers
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
COMMENT ON TABLE offer.offers IS 'Offre publiée par un délégueur (PUBLISH). Statut non stocké : dérivé des tâches (§6 règle 11).';
COMMENT ON COLUMN offer.offers.min_budget IS 'Budget général minimum, en francs CFA (entier).';
COMMENT ON COLUMN offer.offers.max_budget IS 'Budget général maximum, en francs CFA (entier).';
COMMENT ON COLUMN offer.offers.currency IS 'Devise de l''offre, XOF par défaut ; celle des tâches (US-13).';
COMMENT ON COLUMN offer.offers.created_at IS 'Remplace aussi created_at_offer du MCD (même donnée).';

-- ---------------------------------------------------------------------
-- tasks (TASKS)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS offer.tasks (
  id              uuid        NOT NULL DEFAULT gen_random_uuid(),
  name            text        NOT NULL,
  description     text        NOT NULL,
  deadline        timestamptz NOT NULL,
  status          text        NOT NULL DEFAULT 'draft',
  min_budget      bigint      NOT NULL,
  max_budget      bigint      NOT NULL,
  required_level  text        NOT NULL,
  places_count    smallint    NOT NULL DEFAULT 1,
  offer_id        uuid        NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pk_tasks PRIMARY KEY (id),
  CONSTRAINT uq_tasks_offer_name UNIQUE (offer_id, name),
  CONSTRAINT fk_tasks_offer FOREIGN KEY (offer_id)
    REFERENCES offer.offers (id) ON DELETE RESTRICT,
  CONSTRAINT ck_tasks_name_length CHECK (char_length(name) BETWEEN 5 AND 120),
  CONSTRAINT ck_tasks_description_length CHECK (char_length(description) BETWEEN 30 AND 5000),
  CONSTRAINT ck_tasks_min_budget_positive CHECK (min_budget > 0),
  CONSTRAINT ck_tasks_max_budget_positive CHECK (max_budget > 0),
  CONSTRAINT ck_tasks_budget_range CHECK (min_budget < max_budget),
  CONSTRAINT ck_tasks_places_count_min CHECK (places_count >= 1),
  CONSTRAINT ck_tasks_required_level CHECK (required_level IN ('beginner','intermediate','confirmed','expert')),
  CONSTRAINT ck_tasks_status CHECK (status IN
    ('draft','published','selecting','assigned','in_progress','delivered','validated','closed','disputed','cancelled'))
);
CREATE OR REPLACE TRIGGER trg_tasks_set_updated_at
  BEFORE UPDATE ON offer.tasks
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
COMMENT ON TABLE offer.tasks IS 'Tâche d''une offre (CONTAIN). La devise est celle de l''offre (pas de colonne, 3FN).';
COMMENT ON COLUMN offer.tasks.deadline IS 'MCD : deadline_task. Au plus tôt le lendemain de la saisie (RG-17, application).';
COMMENT ON COLUMN offer.tasks.status IS 'Cycle de vie : 10 valeurs de la figure 1 du §6 du CDC (RG-22).';
COMMENT ON COLUMN offer.tasks.places_count IS 'Nombre de collaborateurs à retenir, 1 par défaut (RG-23).';

-- ---------------------------------------------------------------------
-- task_skills (REQUIRE) : table de liaison pure
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS offer.task_skills (
  task_id     uuid        NOT NULL,
  skill_id    uuid        NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pk_task_skills PRIMARY KEY (task_id, skill_id),
  CONSTRAINT fk_task_skills_task FOREIGN KEY (task_id)
    REFERENCES offer.tasks (id) ON DELETE CASCADE,
  CONSTRAINT fk_task_skills_skill FOREIGN KEY (skill_id)
    REFERENCES offer.skills (id) ON DELETE RESTRICT
);
CREATE OR REPLACE TRIGGER trg_task_skills_set_updated_at
  BEFORE UPDATE ON offer.task_skills
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
COMMENT ON TABLE offer.task_skills IS 'Compétences exigées par une tâche (REQUIRE). 1 à 8 par tâche : application (RG-19).';

-- ---------------------------------------------------------------------
-- files (FILES) : métadonnées seulement, le fichier est stocké hors base
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS offer.files (
  id          uuid        NOT NULL DEFAULT gen_random_uuid(),
  name        text        NOT NULL,
  type        text        NOT NULL,
  size        bigint      NOT NULL,
  path        text        NOT NULL,
  task_id     uuid,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pk_files PRIMARY KEY (id),
  CONSTRAINT fk_files_task FOREIGN KEY (task_id)
    REFERENCES offer.tasks (id) ON DELETE CASCADE,
  CONSTRAINT ck_files_type CHECK (type IN ('jpg','png','pdf','docx','ppt','pptx')),
  CONSTRAINT ck_files_size_positive CHECK (size > 0)
);
CREATE OR REPLACE TRIGGER trg_files_set_updated_at
  BEFORE UPDATE ON offer.files
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
COMMENT ON TABLE offer.files IS 'Métadonnées d''une pièce jointe de tâche (JOIN 0,1). ATTENTION : supprimer une ligne n''efface pas le fichier stocké hors base ; l''application doit le faire.';
COMMENT ON COLUMN offer.files.size IS 'Taille en octets.';
COMMENT ON COLUMN offer.files.path IS 'Chemin de stockage hors base.';

-- ---------------------------------------------------------------------
-- applications (APPLY) : PK composite (collaborator_id, task_id)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS offer.applications (
  collaborator_id     uuid        NOT NULL,
  task_id             uuid        NOT NULL,
  motivation_message  text,
  status              text        NOT NULL DEFAULT 'sent',
  applied_at          timestamptz NOT NULL DEFAULT now(),
  decided_at          timestamptz,
  rejection_reason    text,
  agreed_amount       bigint,
  responded_at        timestamptz,
  withdrawn_at        timestamptz,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pk_applications PRIMARY KEY (collaborator_id, task_id),
  CONSTRAINT fk_applications_collaborator FOREIGN KEY (collaborator_id)
    REFERENCES identity.collaborators (user_id) ON DELETE RESTRICT,
  CONSTRAINT fk_applications_task FOREIGN KEY (task_id)
    REFERENCES offer.tasks (id) ON DELETE RESTRICT,
  CONSTRAINT ck_applications_status CHECK (status IN
    ('sent','selected','rejected','declined','withdrawn','expired')),
  CONSTRAINT ck_applications_motivation_length CHECK (char_length(motivation_message) <= 1000),
  CONSTRAINT ck_applications_agreed_amount_positive CHECK (agreed_amount IS NULL OR agreed_amount > 0)
);
CREATE OR REPLACE TRIGGER trg_applications_set_updated_at
  BEFORE UPDATE ON offer.applications
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
COMMENT ON TABLE offer.applications IS 'Candidature d''un collaborateur à une tâche (APPLY). PK sur le couple : une seule candidature, pas de repostulation après retrait (RG-24).';
COMMENT ON COLUMN offer.applications.status IS 'MCD : application_status. sent, selected, rejected, declined, withdrawn, expired (RG-26).';
COMMENT ON COLUMN offer.applications.applied_at IS 'MCD : application_date.';
COMMENT ON COLUMN offer.applications.decided_at IS 'MCD : application_decision_date. Vide tant qu''aucune décision.';
COMMENT ON COLUMN offer.applications.rejection_reason IS 'MCD : reason_for_rejection. Facultatif (US-17).';
COMMENT ON COLUMN offer.applications.agreed_amount IS 'Montant convenu en francs CFA, figé à l''acceptation du collaborateur (RG-30).';
COMMENT ON COLUMN offer.applications.responded_at IS 'MCD : employee_response_date. Délai de 48 h (RG-28).';
COMMENT ON COLUMN offer.applications.withdrawn_at IS 'MCD : application_withdrawal_date.';

-- ---------------------------------------------------------------------
-- Index (justifiés dans le MPD §7)
-- ---------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS ix_offers_delegator_created_at
  ON offer.offers (delegator_id, created_at DESC);
CREATE INDEX IF NOT EXISTS ix_tasks_status_deadline
  ON offer.tasks (status, deadline);
CREATE INDEX IF NOT EXISTS ix_task_skills_skill
  ON offer.task_skills (skill_id);
CREATE INDEX IF NOT EXISTS ix_files_task
  ON offer.files (task_id);
CREATE INDEX IF NOT EXISTS ix_applications_task_status
  ON offer.applications (task_id, status);
CREATE INDEX IF NOT EXISTS ix_applications_selected_pending
  ON offer.applications (decided_at) WHERE status = 'selected';

COMMIT;
