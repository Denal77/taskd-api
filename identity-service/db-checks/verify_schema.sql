-- =====================================================================
-- TaskD (IWEY School) - Vérification du schéma
-- Copyright (c) 2026 Charbel RUSTICO - https://github.com/charbelrustico
-- Usage : psql -v ON_ERROR_STOP=1 -d <base> -f verify_schema.sql
-- Tout est exécuté dans une transaction annulée à la fin (rien n'est conservé).
-- Chaque test négatif attend un code SQLSTATE précis ; s'il est accepté, le script s'arrête.
-- =====================================================================
BEGIN;

-- ============================ INSERTIONS VALIDES ============================
INSERT INTO identity.users (id, last_name, first_name, username, profession, phone_number, email, password_hash, accept_cgu, updated_at) VALUES
 ('00000000-0000-0000-0000-000000000001','Rustico','Charbel','charbel','Développeur','+22901020304','charbel@example.com','hash1',true,'2020-01-01'),
 ('00000000-0000-0000-0000-000000000002','Dosseh','David',NULL,'Enseignant','+22905060708','david@example.com','hash2',true,now()),
 ('00000000-0000-0000-0000-000000000003','Sans','Role',NULL,'Testeur','+22909090909','norole@example.com','hash3',true,now());

-- Un utilisateur dans les deux rôles (RG-05)
INSERT INTO identity.delegators (user_id) VALUES ('00000000-0000-0000-0000-000000000001'),('00000000-0000-0000-0000-000000000002');
INSERT INTO identity.collaborators (user_id) VALUES ('00000000-0000-0000-0000-000000000001');

-- Trigger updated_at : la ligne a été insérée avec updated_at = 2020, la mise à jour doit le changer
UPDATE identity.users SET is_suspended = true WHERE id = '00000000-0000-0000-0000-000000000001';
DO $$ BEGIN
  IF (SELECT updated_at FROM identity.users WHERE id='00000000-0000-0000-0000-000000000001') < '2024-01-01' THEN
    RAISE EXCEPTION 'ECHEC : updated_at non mis à jour par le déclencheur';
  END IF;
  RAISE NOTICE 'OK   trigger updated_at';
END $$;
UPDATE identity.users SET is_suspended = false WHERE id = '00000000-0000-0000-0000-000000000001';

INSERT INTO identity.login_attempts (id, user_id) VALUES ('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000001'),
                                                         ('10000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000001');
INSERT INTO identity.sessions (id, login_attempt_id, token_hash) VALUES ('11000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001',NULL);

INSERT INTO identity.job_profiles (id, title, rank, collaborator_id) VALUES ('12000000-0000-0000-0000-000000000001','Développeur web',1,'00000000-0000-0000-0000-000000000001');
INSERT INTO identity.cvs (id, function, biography, collaborator_id) VALUES ('13000000-0000-0000-0000-000000000001','Développeur fullstack','Bio courte','00000000-0000-0000-0000-000000000001');
INSERT INTO identity.experiences (cv_id, name, start_date, end_date, activity) VALUES
 ('13000000-0000-0000-0000-000000000001','Stage API','2025-01-01',NULL,'Backend'),
 ('13000000-0000-0000-0000-000000000001','Projet école','2024-01-01','2024-06-30',NULL);

INSERT INTO offer.skills (id, name) VALUES ('20000000-0000-0000-0000-000000000001','PostgreSQL'),('20000000-0000-0000-0000-000000000002','React');
INSERT INTO identity.cv_skills (cv_id, skill_id, function) VALUES ('13000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','Conception de schéma');

INSERT INTO offer.offers (id, name, min_budget, max_budget, description, delegator_id) VALUES
 ('30000000-0000-0000-0000-000000000001','Refonte du site',100000,500000,NULL,'00000000-0000-0000-0000-000000000002');
DO $$ BEGIN
  IF (SELECT currency FROM offer.offers WHERE id='30000000-0000-0000-0000-000000000001') <> 'XOF' THEN RAISE EXCEPTION 'ECHEC : devise par défaut'; END IF;
  RAISE NOTICE 'OK   devise XOF par défaut';
END $$;

INSERT INTO offer.tasks (id, name, description, deadline, status, min_budget, max_budget, required_level, offer_id) VALUES
 ('31000000-0000-0000-0000-000000000001','Maquette écrans','Concevoir les maquettes des écrans principaux du site vitrine.',now()+interval '7 days','published',50000,150000,'intermediate','30000000-0000-0000-0000-000000000001'),
 ('31000000-0000-0000-0000-000000000002','Tâche jetable','Tâche utilisée pour vérifier les suppressions en cascade ici.',now()+interval '7 days','draft',10000,20000,'beginner','30000000-0000-0000-0000-000000000001');
INSERT INTO offer.task_skills (task_id, skill_id) VALUES ('31000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000002'),
                                                       ('31000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000002');
INSERT INTO offer.files (name, type, size, path, task_id) VALUES ('brief.pdf','pdf',1024,'/stockage/brief.pdf','31000000-0000-0000-0000-000000000002');
INSERT INTO offer.files (name, type, size, path, task_id) VALUES ('orphelin.png','png',2048,'/stockage/orphelin.png',NULL); -- JOIN 0,1

INSERT INTO offer.applications (collaborator_id, task_id, motivation_message) VALUES ('00000000-0000-0000-0000-000000000001','31000000-0000-0000-0000-000000000001','Je suis motivé');

INSERT INTO offer.quizzes (id, title, task_id) VALUES ('40000000-0000-0000-0000-000000000001','Quiz maquettes','31000000-0000-0000-0000-000000000001');
INSERT INTO offer.questions (id, statement, quiz_id) VALUES ('41000000-0000-0000-0000-000000000001','Que signifie UX dans le design ?','40000000-0000-0000-0000-000000000001');
INSERT INTO offer.options (id, title, is_correct, question_id) VALUES
 ('42000000-0000-0000-0000-000000000001','User Experience',true,'41000000-0000-0000-0000-000000000001'),
 ('42000000-0000-0000-0000-000000000002','Ultra X',false,'41000000-0000-0000-0000-000000000001'),
 ('42000000-0000-0000-0000-000000000003','Unix',false,'41000000-0000-0000-0000-000000000001');
INSERT INTO offer.quiz_attempts (id, score, collaborator_id, quiz_id) VALUES ('43000000-0000-0000-0000-000000000001',100.00,'00000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001');
INSERT INTO offer.attempt_answers (quiz_attempt_id, option_id) VALUES ('43000000-0000-0000-0000-000000000001','42000000-0000-0000-0000-000000000001');

DO $$ BEGIN RAISE NOTICE 'OK   insertions valides'; END $$;

-- Cascade : supprimer la tâche jetable emporte ses fichiers et ses compétences exigées
DELETE FROM offer.tasks WHERE id='31000000-0000-0000-0000-000000000002';
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM offer.files WHERE task_id='31000000-0000-0000-0000-000000000002')
  OR EXISTS (SELECT 1 FROM offer.task_skills WHERE task_id='31000000-0000-0000-0000-000000000002') THEN
    RAISE EXCEPTION 'ECHEC : cascade tâche -> fichiers / compétences';
  END IF;
  RAISE NOTICE 'OK   cascade tâche -> files + task_skills';
END $$;

-- ====================== INSERTIONS QUI DOIVENT ÉCHOUER ======================
-- 23505 = unique_violation ; 23514 = check_violation ; 23503 = foreign_key_violation

DO $$ BEGIN
  INSERT INTO identity.users (last_name, first_name, profession, phone_number, email, password_hash, accept_cgu)
  VALUES ('A','B','C','+22900000000','charbel@example.com','h',true);
  RAISE EXCEPTION 'ECHEC : doublon d''email accepté';
EXCEPTION WHEN unique_violation THEN RAISE NOTICE 'OK   doublon d''email refusé'; END $$;

DO $$ BEGIN
  INSERT INTO identity.users (last_name, first_name, profession, phone_number, email, password_hash, accept_cgu)
  VALUES ('A','B','C','+22900000000','Majuscule@Example.com','h',true);
  RAISE EXCEPTION 'ECHEC : email en majuscules accepté';
EXCEPTION WHEN check_violation THEN RAISE NOTICE 'OK   email en majuscules refusé'; END $$;

DO $$ BEGIN
  INSERT INTO identity.users (last_name, first_name, profession, phone_number, email, password_hash, accept_cgu)
  VALUES ('A','B','C','+22900000000','cgu@example.com','h',false);
  RAISE EXCEPTION 'ECHEC : accept_cgu faux accepté';
EXCEPTION WHEN check_violation THEN RAISE NOTICE 'OK   accept_cgu faux refusé'; END $$;

DO $$ BEGIN
  INSERT INTO identity.users (last_name, first_name, username, profession, phone_number, email, password_hash, accept_cgu)
  VALUES ('A','B','charbel','C','+22900000000','autre@example.com','h',true);
  RAISE EXCEPTION 'ECHEC : doublon de username accepté';
EXCEPTION WHEN unique_violation THEN RAISE NOTICE 'OK   doublon de username refusé'; END $$;

-- plusieurs username nuls : autorisé
INSERT INTO identity.users (last_name, first_name, profession, phone_number, email, password_hash, accept_cgu)
VALUES ('N1','x','C','+22900000001','null1@example.com','h',true),('N2','x','C','+22900000002','null2@example.com','h',true);
DO $$ BEGIN RAISE NOTICE 'OK   plusieurs username nuls acceptés'; END $$;

DO $$ BEGIN
  INSERT INTO offer.offers (name, min_budget, max_budget, delegator_id)
  VALUES ('Offre budget égal',1000,1000,'00000000-0000-0000-0000-000000000002');
  RAISE EXCEPTION 'ECHEC : budget minimum = maximum accepté';
EXCEPTION WHEN check_violation THEN RAISE NOTICE 'OK   budget offre min >= max refusé'; END $$;

DO $$ BEGIN
  INSERT INTO offer.tasks (name, description, deadline, min_budget, max_budget, required_level, offer_id)
  VALUES ('Tâche budget inversé','Description de plus de trente caractères pour passer le CHECK.',now()+interval '3 days',900,100,'expert','30000000-0000-0000-0000-000000000001');
  RAISE EXCEPTION 'ECHEC : budget minimum > maximum accepté';
EXCEPTION WHEN check_violation THEN RAISE NOTICE 'OK   budget tâche min >= max refusé'; END $$;

DO $$ BEGIN
  INSERT INTO offer.tasks (name, description, deadline, min_budget, max_budget, required_level, offer_id)
  VALUES ('Tâche budget nul','Description de plus de trente caractères pour passer le CHECK.',now()+interval '3 days',0,100,'expert','30000000-0000-0000-0000-000000000001');
  RAISE EXCEPTION 'ECHEC : budget nul accepté';
EXCEPTION WHEN check_violation THEN RAISE NOTICE 'OK   budget nul refusé'; END $$;

DO $$ BEGIN
  INSERT INTO offer.applications (collaborator_id, task_id) VALUES ('00000000-0000-0000-0000-000000000001','31000000-0000-0000-0000-000000000001');
  RAISE EXCEPTION 'ECHEC : double candidature acceptée';
EXCEPTION WHEN unique_violation THEN RAISE NOTICE 'OK   double candidature refusée'; END $$;

-- repostuler après retrait : la ligne existe toujours, donc toujours refusé
UPDATE offer.applications SET status='withdrawn', withdrawn_at=now() WHERE collaborator_id='00000000-0000-0000-0000-000000000001';
DO $$ BEGIN
  INSERT INTO offer.applications (collaborator_id, task_id) VALUES ('00000000-0000-0000-0000-000000000001','31000000-0000-0000-0000-000000000001');
  RAISE EXCEPTION 'ECHEC : repostulation après retrait acceptée';
EXCEPTION WHEN unique_violation THEN RAISE NOTICE 'OK   repostulation après retrait refusée'; END $$;

DO $$ BEGIN
  INSERT INTO offer.tasks (name, description, deadline, status, min_budget, max_budget, required_level, offer_id)
  VALUES ('Tâche statut inconnu','Description de plus de trente caractères pour passer le CHECK.',now()+interval '3 days','brouillon',100,200,'expert','30000000-0000-0000-0000-000000000001');
  RAISE EXCEPTION 'ECHEC : statut de tâche hors liste accepté';
EXCEPTION WHEN check_violation THEN RAISE NOTICE 'OK   statut de tâche hors liste refusé'; END $$;

DO $$ BEGIN
  UPDATE offer.applications SET status='envoyée' WHERE collaborator_id='00000000-0000-0000-0000-000000000001';
  RAISE EXCEPTION 'ECHEC : statut de candidature hors liste accepté';
EXCEPTION WHEN check_violation THEN RAISE NOTICE 'OK   statut de candidature hors liste refusé'; END $$;

DO $$ BEGIN
  INSERT INTO offer.tasks (name, description, deadline, min_budget, max_budget, required_level, offer_id)
  VALUES ('Tâche niveau inconnu','Description de plus de trente caractères pour passer le CHECK.',now()+interval '3 days',100,200,'Expert','30000000-0000-0000-0000-000000000001');
  RAISE EXCEPTION 'ECHEC : niveau hors liste accepté';
EXCEPTION WHEN check_violation THEN RAISE NOTICE 'OK   niveau requis hors liste refusé'; END $$;

DO $$ BEGIN
  INSERT INTO offer.files (name, type, size, path) VALUES ('x.exe','exe',10,'/x');
  RAISE EXCEPTION 'ECHEC : type de fichier hors liste accepté';
EXCEPTION WHEN check_violation THEN RAISE NOTICE 'OK   type de fichier hors liste refusé'; END $$;

DO $$ BEGIN
  INSERT INTO offer.options (title, is_correct, question_id) VALUES ('Seconde bonne réponse',true,'41000000-0000-0000-0000-000000000001');
  RAISE EXCEPTION 'ECHEC : deux options correctes acceptées';
EXCEPTION WHEN unique_violation THEN RAISE NOTICE 'OK   deux options correctes refusées'; END $$;

DO $$ BEGIN
  INSERT INTO offer.options (title, is_correct, question_id) VALUES ('Unix',false,'41000000-0000-0000-0000-000000000001');
  RAISE EXCEPTION 'ECHEC : option en doublon acceptée';
EXCEPTION WHEN unique_violation THEN RAISE NOTICE 'OK   titre d''option en doublon refusé'; END $$;

DO $$ BEGIN
  INSERT INTO identity.sessions (login_attempt_id) VALUES ('10000000-0000-0000-0000-000000000001');
  RAISE EXCEPTION 'ECHEC : deux sessions pour une tentative acceptées';
EXCEPTION WHEN unique_violation THEN RAISE NOTICE 'OK   deux sessions pour une même tentative refusées'; END $$;

DO $$ BEGIN
  INSERT INTO identity.cvs (function, collaborator_id) VALUES ('Second CV','00000000-0000-0000-0000-000000000001');
  RAISE EXCEPTION 'ECHEC : deux CV acceptés';
EXCEPTION WHEN unique_violation THEN RAISE NOTICE 'OK   deux CV pour un collaborateur refusés'; END $$;

DO $$ BEGIN
  INSERT INTO identity.job_profiles (title, rank, collaborator_id) VALUES ('DÉVELOPPEUR WEB',2,'00000000-0000-0000-0000-000000000001');
  RAISE EXCEPTION 'ECHEC : profil métier en doublon (casse) accepté';
EXCEPTION WHEN unique_violation THEN RAISE NOTICE 'OK   profil métier en doublon (casse ignorée) refusé'; END $$;

DO $$ BEGIN
  INSERT INTO offer.tasks (name, description, deadline, min_budget, max_budget, required_level, offer_id)
  VALUES ('Maquette écrans','Description de plus de trente caractères pour passer le CHECK.',now()+interval '3 days',100,200,'expert','30000000-0000-0000-0000-000000000001');
  RAISE EXCEPTION 'ECHEC : nom de tâche en doublon dans l''offre accepté';
EXCEPTION WHEN unique_violation THEN RAISE NOTICE 'OK   nom de tâche en doublon dans l''offre refusé'; END $$;

DO $$ BEGIN
  INSERT INTO offer.quizzes (title, task_id) VALUES ('Second quiz','31000000-0000-0000-0000-000000000001');
  RAISE EXCEPTION 'ECHEC : deux quiz pour une tâche acceptés';
EXCEPTION WHEN unique_violation THEN RAISE NOTICE 'OK   deux quiz pour une tâche refusés'; END $$;

DO $$ BEGIN
  INSERT INTO identity.experiences (cv_id, name, start_date, end_date) VALUES ('13000000-0000-0000-0000-000000000001','Fin avant début','2025-05-01','2025-04-01');
  RAISE EXCEPTION 'ECHEC : fin d''expérience antérieure au début acceptée';
EXCEPTION WHEN check_violation THEN RAISE NOTICE 'OK   fin d''expérience < début refusée'; END $$;

DO $$ BEGIN
  UPDATE offer.quiz_attempts SET score = 101 WHERE id='43000000-0000-0000-0000-000000000001';
  RAISE EXCEPTION 'ECHEC : score > 100 accepté';
EXCEPTION WHEN check_violation THEN RAISE NOTICE 'OK   score hors 0-100 refusé'; END $$;

-- Rôles : une offre doit venir d'un délégueur ; une candidature, d'un collaborateur
DO $$ BEGIN
  INSERT INTO offer.offers (name, min_budget, max_budget, delegator_id)
  VALUES ('Offre sans rôle',100,200,'00000000-0000-0000-0000-000000000003');
  RAISE EXCEPTION 'ECHEC : offre publiée par un non-délégueur acceptée';
EXCEPTION WHEN foreign_key_violation THEN RAISE NOTICE 'OK   offre par un non-délégueur refusée'; END $$;

DO $$ BEGIN
  INSERT INTO offer.applications (collaborator_id, task_id) VALUES ('00000000-0000-0000-0000-000000000002','31000000-0000-0000-0000-000000000001');
  RAISE EXCEPTION 'ECHEC : candidature par un non-collaborateur acceptée';
EXCEPTION WHEN foreign_key_violation THEN RAISE NOTICE 'OK   candidature par un non-collaborateur refusée'; END $$;

-- RESTRICT : un compte ou une offre référencés ne se suppriment pas
DO $$ BEGIN
  DELETE FROM identity.users WHERE id='00000000-0000-0000-0000-000000000001';
  RAISE EXCEPTION 'ECHEC : suppression d''un compte référencé acceptée';
EXCEPTION WHEN foreign_key_violation THEN RAISE NOTICE 'OK   suppression de compte refusée (RESTRICT)'; END $$;

DO $$ BEGIN
  DELETE FROM offer.offers WHERE id='30000000-0000-0000-0000-000000000001';
  RAISE EXCEPTION 'ECHEC : suppression d''une offre avec tâches acceptée';
EXCEPTION WHEN foreign_key_violation THEN RAISE NOTICE 'OK   suppression d''offre avec tâches refusée (RESTRICT)'; END $$;

DO $$ BEGIN RAISE NOTICE '=== VERIFICATION TERMINEE : tous les tests ont réussi ==='; END $$;
ROLLBACK;
