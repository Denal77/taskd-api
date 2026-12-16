-- =====================================================================
-- TaskD (IWEY School) - Backend PostgreSQL
-- Migration 005 : quiz (lot 2) dans le schéma offer
-- Copyright (c) 2026 Charbel RUSTICO - https://github.com/charbelrustico
-- Dépend de : 002, 003. Clé étrangère inter-schémas : quiz_attempts.collaborator_id
-- vers identity.collaborators.
-- =====================================================================
BEGIN;

CREATE TABLE IF NOT EXISTS offer.quizzes (
  id          uuid        NOT NULL DEFAULT gen_random_uuid(),
  title       text        NOT NULL,
  task_id     uuid        NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pk_quizzes PRIMARY KEY (id),
  CONSTRAINT uq_quizzes_task UNIQUE (task_id),
  CONSTRAINT fk_quizzes_task FOREIGN KEY (task_id)
    REFERENCES offer.tasks (id) ON DELETE RESTRICT
);
CREATE OR REPLACE TRIGGER trg_quizzes_set_updated_at
  BEFORE UPDATE ON offer.quizzes
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
COMMENT ON TABLE offer.quizzes IS 'Quiz facultatif d''une tâche (CONCERN : au plus un par tâche). 1 à 30 questions : application.';

CREATE TABLE IF NOT EXISTS offer.questions (
  id                uuid        NOT NULL DEFAULT gen_random_uuid(),
  statement         text        NOT NULL,
  duration_seconds  integer     NOT NULL DEFAULT 60,
  quiz_id           uuid        NOT NULL,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pk_questions PRIMARY KEY (id),
  CONSTRAINT fk_questions_quiz FOREIGN KEY (quiz_id)
    REFERENCES offer.quizzes (id) ON DELETE CASCADE,
  CONSTRAINT ck_questions_statement_length CHECK (char_length(statement) BETWEEN 10 AND 500)
);
CREATE OR REPLACE TRIGGER trg_questions_set_updated_at
  BEFORE UPDATE ON offer.questions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
COMMENT ON TABLE offer.questions IS 'Question d''un quiz (BELONG). Composition : supprimée avec le quiz.';
COMMENT ON COLUMN offer.questions.statement IS 'MCD : enonce.';
COMMENT ON COLUMN offer.questions.duration_seconds IS 'MCD : duree_question. Durée en secondes, 60 par défaut (US-23).';

CREATE TABLE IF NOT EXISTS offer.options (
  id           uuid        NOT NULL DEFAULT gen_random_uuid(),
  title        text        NOT NULL,
  is_correct   boolean     NOT NULL DEFAULT false,
  question_id  uuid        NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pk_options PRIMARY KEY (id),
  CONSTRAINT uq_options_question_title UNIQUE (question_id, title),
  CONSTRAINT fk_options_question FOREIGN KEY (question_id)
    REFERENCES offer.questions (id) ON DELETE CASCADE
);
-- Au plus une option correcte par question (US-14).
CREATE UNIQUE INDEX IF NOT EXISTS uq_options_one_correct_per_question
  ON offer.options (question_id) WHERE is_correct;
CREATE OR REPLACE TRIGGER trg_options_set_updated_at
  BEFORE UPDATE ON offer.options
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
COMMENT ON TABLE offer.options IS 'Option de réponse (CAN_HAVE). 2 à 6 par question, exactement une correcte : le « au moins une » reste côté application.';
COMMENT ON COLUMN offer.options.title IS 'MCD : titled_option.';

CREATE TABLE IF NOT EXISTS offer.quiz_attempts (
  id               uuid          NOT NULL DEFAULT gen_random_uuid(),
  started_at       timestamptz   NOT NULL DEFAULT now(),
  submitted_at     timestamptz,
  score            numeric(5,2),
  collaborator_id  uuid          NOT NULL,
  quiz_id          uuid          NOT NULL,
  created_at       timestamptz   NOT NULL DEFAULT now(),
  updated_at       timestamptz   NOT NULL DEFAULT now(),
  CONSTRAINT pk_quiz_attempts PRIMARY KEY (id),
  CONSTRAINT fk_quiz_attempts_collaborator FOREIGN KEY (collaborator_id)
    REFERENCES identity.collaborators (user_id) ON DELETE RESTRICT,
  CONSTRAINT fk_quiz_attempts_quiz FOREIGN KEY (quiz_id)
    REFERENCES offer.quizzes (id) ON DELETE RESTRICT,
  CONSTRAINT ck_quiz_attempts_score_range CHECK (score BETWEEN 0 AND 100)
);
CREATE OR REPLACE TRIGGER trg_quiz_attempts_set_updated_at
  BEFORE UPDATE ON offer.quiz_attempts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
COMMENT ON TABLE offer.quiz_attempts IS 'Passage d''un quiz par un collaborateur (PASS, CAN_CONCERN). MCD : ATTEMPTS.';
COMMENT ON COLUMN offer.quiz_attempts.score IS 'Pourcentage de bonnes réponses, 0 à 100 (§6 règle 6).';

CREATE TABLE IF NOT EXISTS offer.attempt_answers (
  quiz_attempt_id  uuid        NOT NULL,
  option_id        uuid        NOT NULL,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pk_attempt_answers PRIMARY KEY (quiz_attempt_id, option_id),
  CONSTRAINT fk_attempt_answers_quiz_attempt FOREIGN KEY (quiz_attempt_id)
    REFERENCES offer.quiz_attempts (id) ON DELETE CASCADE,
  CONSTRAINT fk_attempt_answers_option FOREIGN KEY (option_id)
    REFERENCES offer.options (id) ON DELETE RESTRICT
);
CREATE OR REPLACE TRIGGER trg_attempt_answers_set_updated_at
  BEFORE UPDATE ON offer.attempt_answers
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
COMMENT ON TABLE offer.attempt_answers IS 'Options cochées lors d''une tentative (ANSWER). Une seule option par question : application (US-23).';

-- Index (justifiés dans le MPD §7)
CREATE INDEX IF NOT EXISTS ix_questions_quiz ON offer.questions (quiz_id);
CREATE INDEX IF NOT EXISTS ix_quiz_attempts_collaborator_quiz ON offer.quiz_attempts (collaborator_id, quiz_id);
CREATE INDEX IF NOT EXISTS ix_quiz_attempts_quiz ON offer.quiz_attempts (quiz_id);
CREATE INDEX IF NOT EXISTS ix_attempt_answers_option ON offer.attempt_answers (option_id);

COMMIT;
