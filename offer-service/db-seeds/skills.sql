-- =====================================================================
-- RÉFÉRENTIEL DE COMPÉTENCES INITIAL (décision 3A de la tâche 5b).
-- Référentiel de compétences provisoire, pour tester l'étape 3 (US-13).
-- À REMPLACER par le référentiel géré par l'administrateur (US-51).
-- Chargé aussi en production (décision du 16/12/2026) : sans compétence,
-- aucune tâche ne peut être créée tant que l'écran admin (US-51) n'existe pas.
-- Rejouable sans risque : une compétence déjà présente (même nom, sans
-- tenir compte des majuscules) n'est pas insérée une seconde fois.
-- =====================================================================
BEGIN;

INSERT INTO offer.skills (name)
SELECT candidate.name
FROM (VALUES
  ('Développement web'),
  ('Développement mobile'),
  ('Design graphique'),
  ('UI/UX design'),
  ('Rédaction web'),
  ('Traduction'),
  ('Montage vidéo'),
  ('Photographie'),
  ('Marketing digital'),
  ('Community management'),
  ('Référencement SEO'),
  ('Saisie de données'),
  ('Comptabilité'),
  ('Gestion de projet'),
  ('Assistance virtuelle')
) AS candidate(name)
WHERE NOT EXISTS (
  SELECT 1 FROM offer.skills s WHERE lower(s.name) = lower(candidate.name)
);

COMMIT;

-- Contrôle : affiche le référentiel.
SELECT name FROM offer.skills ORDER BY name;
