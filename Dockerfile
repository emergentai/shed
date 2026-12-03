FROM node:24-alpine
WORKDIR /app
COPY package.json ./
COPY bin ./bin
COPY src ./src
COPY sdk ./sdk
ENV SHED_DATA=/data PORT=8080 NODE_NO_WARNINGS=1
VOLUME /data
EXPOSE 8080
USER node
CMD ["node", "bin/shed.js", "serve", "--host", "0.0.0.0"]
