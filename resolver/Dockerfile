FROM ubuntu:22.04

RUN apt-get update -y && \
    DEBIAN_FRONTEND=noninteractive apt-get install -y \
    bind9 bind9-utils bind9-dnsutils dnsutils iputils-ping \
    net-tools vim curl && \
    rm -rf /var/lib/apt/lists/*

COPY root.hints /etc/bind/root.hints
COPY start-resolver.sh /usr/local/bin/start-resolver.sh

RUN chmod +x /usr/local/bin/start-resolver.sh

CMD ["/usr/local/bin/start-resolver.sh"]
