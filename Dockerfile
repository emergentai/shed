FROM node:24-alpine
RUN apk add --no-cache su-exec
WORKDIR /app
COPY package.json package-lock.json ./
# Runtime dependencies only (Better Auth, for Google sign-in); dev tools like the sims stay out.
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force
COPY bin ./bin
COPY src ./src
COPY sdk ./sdk
COPY site ./site
COPY docs/*.md ./docs/
COPY deploy/entrypoint.sh /entrypoint.sh
ENV SHED_DATA=/data PORT=8080 NODE_NO_WARNINGS=1
VOLUME /data
EXPOSE 8080
# Starts as root only to hand the (possibly root-owned) volume to the node user, then drops privileges.
ENTRYPOINT ["/entrypoint.sh"]
CMD ["node", "bin/shed.js", "serve", "--host", "0.0.0.0"]
