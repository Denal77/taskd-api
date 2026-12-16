# Image Docker de offer-service (build en 2 étapes : compilation, puis image légère d'exécution)
# Node 24 « slim » (Debian) : compatible avec les binaires précompilés (@node-rs/argon2...)
ARG NODE_VERSION=24-slim
# Même version de pnpm que sur le poste de développement
ARG PNPM_VERSION=12.26.0

# ---------- Étape 1 : compilation TypeScript ----------
FROM node:${NODE_VERSION} AS build
ARG PNPM_VERSION
RUN npm install -g pnpm@${PNPM_VERSION}
WORKDIR /app
# Dépendances d'abord : Docker garde ce calque en cache tant que le lockfile ne change pas
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile
# Puis le code
COPY nest-cli.json tsconfig.json tsconfig.build.json ./
COPY src ./src
RUN pnpm build

# ---------- Étape 2 : image d'exécution ----------
FROM node:${NODE_VERSION} AS runtime
ARG PNPM_VERSION
RUN npm install -g pnpm@${PNPM_VERSION}
WORKDIR /app
# Seulement les dépendances de production
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile --prod && npm uninstall -g pnpm
# Le code compilé
COPY --from=build /app/dist ./dist
# Dossier des pièces jointes (monté sur un volume Docker par le docker-compose)
RUN mkdir -p /app/storage && chown node:node /app/storage
# Ne tourne pas en root
USER node
EXPOSE 3002
# Le .env pointe la base sur « localhost » (usage hors Docker).
# Dans Docker, la base s'appelle « postgres » : on remplace l'hôte au démarrage, sans toucher au .env.
CMD ["sh", "-c", "if [ -n \"$DB_HOST\" ]; then export DATABASE_URL=\"$(printf '%s' \"$DATABASE_URL\" | sed -E \"s#@(localhost|127\\.0\\.0\\.1):#@$DB_HOST:#\")\"; fi; exec node dist/main.js"]
