# OmniRoute on a free Hugging Face Space (Docker SDK, CPU basic).
# Official image (MIT). Its defaults already require a client API key (REQUIRE_API_KEY=true).
FROM cheaperinference/omniroute:latest
# The free Space disk is wiped on restart; keep data somewhere always writable and rebuild it at boot.
ENV DATA_DIR=/tmp/omniroute-data \
    REQUIRE_API_KEY=true \
    PORT=20128 \
    HOSTNAME=0.0.0.0
COPY bootstrap.mjs /app/omniroute-bootstrap.mjs
CMD ["sh", "-c", "mkdir -p \"$DATA_DIR\" && (node /app/omniroute-bootstrap.mjs &) && exec node dev/run-standalone.mjs"]
