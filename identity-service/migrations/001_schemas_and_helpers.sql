-- =====================================================================
-- TaskD (IWEY School) - Backend PostgreSQL
-- Migration 001 : schémas et fonction utilitaire
-- Copyright (c) 2026 Charbel RUSTICO - https://github.com/charbelrustico
-- Migration expansive : aucune suppression, aucun renommage (CDC §12).
-- Compatible PostgreSQL 14 ou plus. Rejouable (IF NOT EXISTS / OR REPLACE).
-- =====================================================================
BEGIN;

-- Un schéma par domaine (CDC §8.3). Seuls identity et offer sont utilisés
-- par le périmètre actuel ; execution, payment et communication seront
-- créés par les migrations de leurs lots respectifs.
CREATE SCHEMA IF NOT EXISTS identity;
CREATE SCHEMA IF NOT EXISTS offer;

COMMENT ON SCHEMA identity IS 'Domaine identité : comptes, rôles, sessions, profils métier et CV. (c) Charbel RUSTICO - https://github.com/charbelrustico';
COMMENT ON SCHEMA offer IS 'Domaine offre : offres, tâches, compétences, fichiers, candidatures et quiz. (c) Charbel RUSTICO - https://github.com/charbelrustico';

-- Fonction partagée par tous les déclencheurs updated_at.
-- Placée dans public car elle sert à tous les schémas.
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.set_updated_at() IS 'Déclencheur BEFORE UPDATE : met updated_at à now(). (c) Charbel RUSTICO - https://github.com/charbelrustico';

COMMIT;
