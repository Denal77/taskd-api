#!/usr/bin/env bash
# Script de déploiement TaskD (groupe-10), adapté du kit taskd-kit-ci de Charbel RUSTICO.
# Le même fichier sert aux deux dépôts : COMPONENT, dans deploy/deploy.env, décide.
#   deploy.sh check                 contrôle les prérequis du dépôt et liste chaque écart
#   deploy.sh export <dev|prod>     affiche les valeurs calculées (utilisé par le pipeline)
#   deploy.sh remote <env> <tags>   lancé sur le serveur par le pipeline (ne pas lancer à la main)
#
# Différences avec le kit d'origine :
#   - backend = 3 conteneurs (db, identity-service, offer-service), jamais publiés sur Internet ;
#   - le front les joint par un réseau Docker partagé : groupe-10-dev ou groupe-10-prod ;
#   - ports attribués par l'administrateur : 3017 à 3020 ;
#   - le front reste en npm ; le backend utilise pnpm, un lockfile par service.
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd -- "$SCRIPT_DIR/.." && pwd)"
BACKEND_SERVICES=(identity-service offer-service)

fail() {
  echo "ERREUR : $1" >&2
  exit 1
}

# ---------------------------------------------------------------------------
# 1. deploy.env
# ---------------------------------------------------------------------------
declare -A VALUES=()
ENV_ERRORS=()

read_deploy_env() {
  local file="${DEPLOY_ENV_FILE:-$SCRIPT_DIR/deploy.env}" line key value
  [[ -f "$file" ]] || { ENV_ERRORS+=("deploy/deploy.env est introuvable"); return; }

  VALUES=([HEALTH_PATH]=/api/health [FRONT_PORT_DEV]="" [FRONT_PORT_PROD]="" [PORT_DEV]="" [PORT_PROD]="")
  while IFS= read -r line || [[ -n "$line" ]]; do
    line="${line%$'\r'}"
    if [[ "$line" =~ ^[[:space:]]*$ ]] || [[ "$line" =~ ^[[:space:]]*# ]]; then continue; fi
    if ! [[ "$line" =~ ^[[:space:]]*([A-Z_]+)[[:space:]]*=[[:space:]]*(.*)$ ]]; then
      ENV_ERRORS+=("deploy.env : ligne invalide : $line"); continue
    fi
    key="${BASH_REMATCH[1]}"
    value="$(printf '%s' "${BASH_REMATCH[2]}" | sed 's/[[:space:]]*$//')"
    case "$key" in
      GROUPE | COMPONENT | PORT_DEV | PORT_PROD | FRONT_PORT_DEV | FRONT_PORT_PROD | HEALTH_PATH) VALUES["$key"]="$value" ;;
      *) ENV_ERRORS+=("deploy.env : variable inconnue : $key") ;;
    esac
  done < "$file"

  [[ "${VALUES[GROUPE]:-}" =~ ^groupe-[0-9]+$ ]] \
    || ENV_ERRORS+=("deploy.env : GROUPE doit ressembler à groupe-10 (valeur lue : ${VALUES[GROUPE]:-})")
  [[ "${VALUES[COMPONENT]:-}" =~ ^(frontend|backend)$ ]] \
    || ENV_ERRORS+=("deploy.env : COMPONENT doit valoir frontend ou backend (valeur lue : ${VALUES[COMPONENT]:-})")
  [[ ${#ENV_ERRORS[@]} -eq 0 ]] || return 0

  local port_keys=(PORT_DEV PORT_PROD)
  [[ "${VALUES[COMPONENT]}" == "backend" ]] && port_keys=(FRONT_PORT_DEV FRONT_PORT_PROD)
  for key in "${port_keys[@]}"; do
    # Plage attribuée à groupe-10 par l'administrateur : 3017 à 3020
    [[ "${VALUES[$key]}" =~ ^30(1[7-9]|20)$ ]] \
      || ENV_ERRORS+=("deploy.env : $key doit être un port entre 3017 et 3020 (valeur lue : ${VALUES[$key]})")
  done
  [[ "${VALUES[HEALTH_PATH]}" =~ ^/[A-Za-z0-9/_.-]*$ ]] \
    || ENV_ERRORS+=("deploy.env : HEALTH_PATH doit commencer par / (valeur lue : ${VALUES[HEALTH_PATH]})")
}

require_deploy_env() {
  read_deploy_env
  if [[ ${#ENV_ERRORS[@]} -gt 0 ]]; then
    printf 'ERREUR : %s\n' "${ENV_ERRORS[@]}" >&2
    exit 1
  fi
}

# ---------------------------------------------------------------------------
# 2. Mode check
# ---------------------------------------------------------------------------
PROBLEMS=()
WARNINGS=()
problem() { PROBLEMS+=("$1"); }
warn() { WARNINGS+=("$1"); }

json_value() {
  # $1 : fichier package.json, $2 : expression JavaScript sur p
  node -e "const p=JSON.parse(require('fs').readFileSync('$1','utf8'));const v=($2);process.stdout.write(v===undefined||v===null?'':String(v));" 2> /dev/null
}

check_frontend() {
  [[ -f package.json ]] || { problem "package.json est absent à la racine du dépôt"; return; }
  [[ -f package-lock.json ]] || problem "package-lock.json est absent → lancez : npm install"
  [[ -f Dockerfile ]] || problem "Dockerfile est absent à la racine du dépôt"
  local script
  for script in lint build; do
    [[ -n "$(json_value package.json "p.scripts&&p.scripts['$script']")" ]] || problem "script \"$script\" absent de package.json"
  done
  [[ -n "$(json_value package.json "p.scripts&&p.scripts['test:coverage']")" ]] \
    || warn "aucun script test:coverage : les tests du front ne sont pas encore lancés par la pipeline"
  [[ -f src/app/api/health/route.ts ]] || problem "route de santé absente : créez src/app/api/health/route.ts"
}

check_backend() {
  local s
  for s in "${BACKEND_SERVICES[@]}"; do
    [[ -d "$s" ]] || { problem "dossier $s absent"; continue; }
    [[ -f "$s/package.json" ]] || problem "$s/package.json est absent"
    [[ -f "$s/pnpm-lock.yaml" ]] || problem "$s/pnpm-lock.yaml est absent → lancez : pnpm install dans $s"
    [[ ! -f "$s/package-lock.json" ]] || problem "$s/package-lock.json présent → supprimez-le, le backend utilise pnpm"
    [[ -f "$s/Dockerfile" ]] || problem "$s/Dockerfile est absent"
    [[ -f "$s/.env.example" ]] || problem "$s/.env.example est absent"
    for script in lint build test test:cov; do
      [[ -n "$(json_value "$s/package.json" "p.scripts&&p.scripts['$script']")" ]] || problem "script \"$script\" absent de $s/package.json"
    done
    grep -q -E 'thresholds' "$s"/vitest.config.* 2> /dev/null \
      || warn "$s : aucun seuil de couverture (objectif du guide : 80 % lignes, 75 % branches, 80 % fonctions)"
    [[ -n "$(grep -R -l -i 'health' "$s/src" 2> /dev/null || true)" ]] || warn "$s : aucune route de santé trouvée"
  done
  [[ -f docker/postgres-init/00-taskd.sh ]] || problem "docker/postgres-init/00-taskd.sh est absent (initialisation de la base)"
}

check_conventions() {
  [[ -f .nvmrc ]] || problem ".nvmrc est absent → créez-le avec 24.13.0"
  local compose="deploy/compose.yml"
  [[ -f "$compose" ]] || { problem "deploy/compose.yml est absent"; return; }
  if grep -n -E -- '^[[:space:]]*container_name:' "$compose" > /dev/null; then
    problem "container_name est interdit dans deploy/compose.yml"
  fi
  # Aucun port publié côté backend : seul le front est joignable depuis Internet
  if [[ "${VALUES[COMPONENT]}" == "backend" ]] && grep -n -E '^[[:space:]]+ports:' "$compose" > /dev/null; then
    problem "deploy/compose.yml du backend ne doit publier aucun port"
  fi

  local secret_pattern='-----BEGIN (RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----|gh[pousr]_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}'
  if grep -R -n -I -E \
    --exclude-dir=.git --exclude-dir=node_modules --exclude-dir=dist --exclude-dir=.next --exclude-dir=coverage \
    --exclude=deploy.sh --exclude='*.md' -- "$secret_pattern" . > /dev/null 2>&1; then
    problem "un secret ou une clé privée semble présent dans le dépôt → supprimez-le et révoquez-le"
  fi

  local tracked_env
  tracked_env="$(git ls-files 2> /dev/null | grep -E '(^|/)\.env($|\.)' | grep -v -E '\.example$' || true)"
  [[ -z "$tracked_env" ]] || problem "fichier .env suivi par Git ($tracked_env) → git rm --cached <fichier>"
}

# Conventions de tests du guide : signalées en avertissement pour l'instant (choix « déployer d'abord »).
check_tests() {
  local files=()
  while IFS= read -r f; do files+=("$f"); done < <(
    find . \( -name node_modules -o -name dist -o -name .next -o -name coverage -o -name .git \) -prune -o \
      -type f \( -name '*.test.ts' -o -name '*.test.tsx' -o -name '*.spec.ts' -o -name '*.spec.tsx' \) \
      ! -name '*.e2e-spec.ts' -print | sort)
  if [[ ${#files[@]} -eq 0 ]]; then
    warn "aucun test unitaire trouvé (*.test.ts ou *.spec.ts)"
    return
  fi
  local bad
  bad="$(grep -L -E "^describe\(['\"\`][A-Z]+-[0-9]+" "${files[@]}" || true)"
  [[ -z "$bad" ]] || warn "$(printf '%s' "$bad" | wc -l | tr -d ' ') fichier(s) de test sans describe préfixé par une user story (ex. US-12)"
}

run_check() {
  cd "$ROOT_DIR"
  require_deploy_env
  echo "OK deploy.env (${VALUES[GROUPE]}, ${VALUES[COMPONENT]})"
  if [[ "${VALUES[COMPONENT]}" == "frontend" ]]; then check_frontend; else check_backend; fi
  check_conventions
  check_tests

  local w p
  for w in "${WARNINGS[@]+"${WARNINGS[@]}"}"; do echo "AVERTISSEMENT : $w" >&2; done
  if [[ ${#PROBLEMS[@]} -gt 0 ]]; then
    for p in "${PROBLEMS[@]}"; do echo "ERREUR : $p" >&2; done
    echo "${#PROBLEMS[@]} écart(s) à corriger." >&2
    exit 1
  fi
  echo "OK tous les prérequis bloquants sont respectés"
}

# ---------------------------------------------------------------------------
# 3. Mode export
# ---------------------------------------------------------------------------
run_export() {
  local target_env="${1:-}"
  [[ "$target_env" == "dev" || "$target_env" == "prod" ]] || fail "usage : deploy.sh export <dev|prod>"
  require_deploy_env
  local front_port
  if [[ "${VALUES[COMPONENT]}" == "frontend" ]]; then
    if [[ "$target_env" == "prod" ]]; then front_port="${VALUES[PORT_PROD]}"; else front_port="${VALUES[PORT_DEV]}"; fi
  else
    if [[ "$target_env" == "prod" ]]; then front_port="${VALUES[FRONT_PORT_PROD]}"; else front_port="${VALUES[FRONT_PORT_DEV]}"; fi
  fi
  printf '%s=%s\n' \
    GROUPE "${VALUES[GROUPE]}" COMPONENT "${VALUES[COMPONENT]}" TARGET_ENV "$target_env" \
    FRONT_PORT "$front_port" HEALTH_PATH "${VALUES[HEALTH_PATH]}" \
    NETWORK "${VALUES[GROUPE]}-${target_env}" \
    PROJECT "${VALUES[GROUPE]}-${VALUES[COMPONENT]}-${target_env}" \
    REMOTE_DIR "${VALUES[GROUPE]}/${VALUES[COMPONENT]}/${target_env}"
}

# ---------------------------------------------------------------------------
# 4. Mode remote (sur le serveur)
# ---------------------------------------------------------------------------
backup_database() {
  local backup_dir="$SCRIPT_DIR/backups" stamp file
  stamp="$(date +%Y%m%d-%H%M%S)"
  file="$backup_dir/${1}-${stamp}.sql.gz"
  mkdir -p "$backup_dir"; chmod 700 "$backup_dir"
  if ! "${compose[@]}" ps --status running --services 2> /dev/null | grep -qx db; then
    echo "Pas de base en cours d'exécution (premier déploiement) : aucune sauvegarde"
    return
  fi
  # shellcheck disable=SC2016
  "${compose[@]}" exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" "$POSTGRES_DB"' | gzip > "$file" || true
  if [[ "$(gzip -dc "$file" 2> /dev/null | wc -c)" -lt 100 ]]; then
    rm -f "$file"
    fail "la sauvegarde de la base est vide ou a échoué : déploiement de prod annulé"
  fi
  chmod 600 "$file"
  echo "Sauvegarde : $file"
  find "$backup_dir" -maxdepth 1 -name '*.sql.gz' -type f | sort -r | tail -n +8 | while IFS= read -r old; do rm -f "$old"; done
}

health_ok() {
  # Le backend n'est pas publié : on teste la santé depuis l'intérieur des conteneurs.
  if [[ "$component" == "backend" ]]; then
    "${compose[@]}" exec -T identity-service node -e "fetch('http://localhost:3000/api/v1/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" \
      && "${compose[@]}" exec -T offer-service node -e "fetch('http://localhost:3002/api/v1/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
  else
    curl -fsS --max-time 3 "http://127.0.0.1:${FRONT_PORT}${VALUES[HEALTH_PATH]}" > /dev/null 2>&1 \
      || wget -q -O /dev/null "http://127.0.0.1:${FRONT_PORT}${VALUES[HEALTH_PATH]}" 2> /dev/null
  fi
}

run_remote() {
  # backend : deploy.sh remote <env> <image identity> <image offer>
  # frontend : deploy.sh remote <env> <image front>
  [[ $# -ge 2 ]] || fail "usage : deploy.sh remote <env> <tag-image> [<tag-image-2>]"
  local target_env="$1"
  [[ "$target_env" == "dev" || "$target_env" == "prod" ]] || fail "environnement invalide"
  require_deploy_env
  component="${VALUES[COMPONENT]}"
  eval "$(run_export "$target_env" | sed 's/^/export /')"

  local previous_file="$SCRIPT_DIR/.previous-tags" previous=""
  [[ -f "$previous_file" ]] && previous="$(cat "$previous_file")"

  # Réseau partagé entre le front et le backend du même environnement
  docker network inspect "$NETWORK" > /dev/null 2>&1 || docker network create "$NETWORK" > /dev/null
  export NETWORK FRONT_PORT

  if [[ "$component" == "backend" ]]; then
    [[ $# -eq 3 ]] || fail "le backend attend 2 images (identity-service, offer-service)"
    export IDENTITY_IMAGE="$2" OFFER_IMAGE="$3"
    grep -q -E '^POSTGRES_PASSWORD=.+' "$SCRIPT_DIR/.env" || fail "POSTGRES_PASSWORD absent du fichier .env distant"
  else
    export FRONT_IMAGE="$2"
  fi

  compose=(docker compose --project-directory "$SCRIPT_DIR" --file "$SCRIPT_DIR/compose.yml" --project-name "$PROJECT")

  rollback() {
    echo "Retour arrière vers les images précédentes" >&2
    if [[ -n "$previous" ]]; then
      # shellcheck disable=SC2086
      env $previous "${compose[@]}" up -d --wait --remove-orphans || true
    else
      echo "Aucune image précédente : rien à restaurer" >&2
    fi
  }

  if [[ "$component" == "backend" ]]; then
    [[ "$target_env" != "prod" ]] || backup_database "$PROJECT"
    "${compose[@]}" up -d --wait db || fail "la base ne démarre pas"
  fi

  if ! "${compose[@]}" up -d --wait --remove-orphans; then
    rollback
    exit 1
  fi

  local healthy=false
  for _ in {1..10}; do
    if health_ok; then healthy=true; break; fi
    sleep 3
  done
  if [[ "$healthy" != true ]]; then
    echo "La route de santé ne répond pas" >&2
    rollback
    exit 1
  fi

  if [[ "$component" == "backend" ]]; then
    printf 'IDENTITY_IMAGE=%s OFFER_IMAGE=%s\n' "$IDENTITY_IMAGE" "$OFFER_IMAGE" > "$previous_file"
  else
    printf 'FRONT_IMAGE=%s\n' "$FRONT_IMAGE" > "$previous_file"
  fi

  # Garde les 3 images les plus récentes de chaque dépôt d'images
  local repo
  for repo in $(printf '%s\n' "${IDENTITY_IMAGE:-}" "${OFFER_IMAGE:-}" "${FRONT_IMAGE:-}" | sed '/^$/d; s/:.*//'); do
    docker image ls --format '{{.CreatedAt}}\t{{.Repository}}:{{.Tag}}' --filter "reference=${repo}:*" \
      | sort -r | tail -n +4 | cut -f2- \
      | while IFS= read -r old; do [[ -n "$old" ]] && docker image rm "$old" > /dev/null 2>&1 || true; done
  done

  echo "Déploiement de ${PROJECT} (${target_env}) en bonne santé"
}

case "${1:-}" in
  check) run_check ;;
  export) shift; run_export "$@" ;;
  remote) shift; run_remote "$@" ;;
  *) fail "usage : deploy.sh check | export <dev|prod> | remote <env> <tags>" ;;
esac
