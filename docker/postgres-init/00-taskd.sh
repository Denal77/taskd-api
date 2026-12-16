#!/bin/sh
# Exécuté UNE SEULE FOIS par PostgreSQL, au premier démarrage (volume vide).
# 1. Les migrations d'identity-service, dans l'ordre (001, 002...)
# 2. Les données de développement (référentiel de compétences provisoire)
set -e
for f in /taskd/migrations/*.sql /taskd/seeds/*.sql; do
  [ -f "$f" ] || continue
  echo "TaskD : exécution de $f"
  psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" -f "$f"
done
