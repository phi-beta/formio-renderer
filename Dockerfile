# The formio-renderer service.
#
# This is the LOCAL-FIRST bundle: one command brings up a service that
# hosts the studio, serves published forms and receives submissions.
#
# The image is deliberately small and deliberately has no build
# toolchain in it. The build happens in one stage and the runtime is
# another, so what ships is the compiled output and Node - nothing else.
#
# The published forms and the submissions live on VOLUMES, not in the
# image. A `docker compose down` must not take your submissions with
# it.

# ---------------------------------------------------------------- build

FROM node:22-bookworm-slim AS build

WORKDIR /build

# The dependencies, copied first so the layer is cached until they
# actually change.
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

# The sources.
COPY tsconfig.json tsconfig.lib.json vite.studio.config.ts ./
COPY src ./src
COPY scripts ./scripts
# The studio's entry point and its HTML shell.
COPY studio.html ./studio.html
COPY examples ./examples

# The compiled library and the studio bundle.
RUN npm run build:lib
RUN npx vite build --config vite.studio.config.ts --outDir dist/studio

# ---------------------------------------------------------------- runtime

FROM node:22-bookworm-slim AS runtime

# The service runs as a user that is not root. It writes to two
# directories, and both are owned by that user.
RUN groupadd --system --gid 1001 formio \
 && useradd --system --uid 1001 --gid formio --home /app formio

WORKDIR /app

# The runtime dependencies ONLY.
#
# The obvious thing here is `npm ci --omit=dev`, and it does NOT work:
# `npm ci` installs the tree the LOCK FILE records, and `--omit=dev`
# only prunes when the tree is rebuilt. npm 10 installs all 326 locked
# packages - the whole vitest/jsdom/formiojs/vite toolchain - even
# with the flag. The image then carries 17 top-level packages where
# the service needs ONE.
#
# So the runtime stage installs from `package.json` with the
# devDependencies REMOVED, and with no lock file. That resolves the
# production tree from the registry, which is 1 package: json-logic-js.
#
# The lock is not consulted, and that is deliberate: the lock pins the
# DEV tree, and the dev tree is not what ships. The build stage above
# uses the lock, so the compiled output is still built against exactly
# the pinned versions.
COPY package.json ./
RUN node -e "const fs=require('fs');const p=JSON.parse(fs.readFileSync('package.json','utf8'));delete p.devDependencies;delete p.scripts;fs.writeFileSync('package.json',JSON.stringify(p,null,2));" \
 && npm install --omit=dev --no-package-lock --no-audit --no-fund \
 && npm cache clean --force

# The compiled output.
COPY --from=build /build/dist/lib ./dist/lib
COPY --from=build /build/dist/studio ./dist/studio

# The two directories the service writes to.
RUN mkdir -p /app/published /app/data && chown -R formio:formio /app

USER formio
WORKDIR /app

ENV NODE_ENV=production \
    FORMIO_PORT=8080 \
    FORMIO_PUBLISHED_DIR=/app/published \
    FORMIO_DATA_DIR=/app/data

EXPOSE 8080

# The service's own health check. It asks for the submissions WITHOUT a
# token, so it works whether or not one is configured - a 401 means the
# service is up and guarding itself, which is a healthy answer.
HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.FORMIO_PORT||8080)+'/api/submissions').then(r=>process.exit(r.status<500?0:1)).catch(()=>process.exit(1))"

CMD ["node", "dist/lib/server/cli.js", "--port", "8080"]
