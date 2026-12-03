#!/bin/sh
set -e
mkdir -p "$SHED_DATA"
chown -R node:node "$SHED_DATA"
exec su-exec node "$@"
