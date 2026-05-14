FROM python:3.12-slim

RUN apt-get update -y && \
    DEBIAN_FRONTEND=noninteractive apt-get install -y \
    build-essential cmake git ca-certificates dnsutils libssl-dev && \
    rm -rf /var/lib/apt/lists/*

RUN git clone --depth=1 https://github.com/open-quantum-safe/liboqs /tmp/liboqs && \
    cmake -S /tmp/liboqs -B /tmp/liboqs/build \
    -DBUILD_SHARED_LIBS=ON \
    -DOQS_MINIMAL_BUILD="SIG_ml_dsa_65" && \
    cmake --build /tmp/liboqs/build --parallel && \
    cmake --build /tmp/liboqs/build --target install && \
    rm -rf /tmp/liboqs

RUN git clone --depth=1 --branch 0.12.0 https://github.com/open-quantum-safe/liboqs-python /tmp/liboqs-python && \
    pip install --no-cache-dir /tmp/liboqs-python && \
    rm -rf /tmp/liboqs-python

ENV LD_LIBRARY_PATH=/usr/local/lib

WORKDIR /app

COPY entrypoint.sh /app/entrypoint.sh
COPY pq_signer.py /app/pq_signer.py
COPY verify_manifests.py /app/verify_manifests.py
COPY hybrid_verifier.py /app/hybrid_verifier.py
COPY tamper_tests.py /app/tamper_tests.py
COPY final_report.py /app/final_report.py

RUN chmod +x /app/entrypoint.sh

CMD ["/app/entrypoint.sh"]
