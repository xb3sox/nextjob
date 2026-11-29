# Throwaway GitHub Actions runner image for the shared agent-ci runner.
# One container = one job (JIT config), removed afterwards. No Docker socket,
# no host mounts, non-root user. Build it with install.sh, which tags it
# agent-ci-runner:<RUNNER_VERSION>-<IMAGE_REV>. See README.md.
FROM ubuntu:24.04@sha256:562111b88caa79c71391c0c4d3c2114a7d5c35915c20561fd893cb1e07929e6b

ARG RUNNER_VERSION=2.338.2
ARG RUNNER_SHA256=baebf204307bac6193480852732f0aba2ae97b6c5597c244f4d5558390147c40

ENV DEBIAN_FRONTEND=noninteractive
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates curl git jq gh tar gzip unzip xz-utils \
 && useradd -m -u 1001 -s /bin/bash runner \
 && mkdir -p /home/runner/actions-runner \
 && cd /home/runner/actions-runner \
 && curl -fsSLo runner.tgz "https://github.com/actions/runner/releases/download/v${RUNNER_VERSION}/actions-runner-linux-x64-${RUNNER_VERSION}.tar.gz" \
 && echo "${RUNNER_SHA256}  runner.tgz" | sha256sum -c - \
 && tar xzf runner.tgz && rm runner.tgz \
 && ./bin/installdependencies.sh \
 && chown -R runner:runner /home/runner \
 && rm -rf /var/lib/apt/lists/*

USER runner
WORKDIR /home/runner/actions-runner
# The JIT config arrives as an env var and is single-use.
ENTRYPOINT ["/bin/bash", "-c", "exec ./run.sh --jitconfig \"$JIT\""]
