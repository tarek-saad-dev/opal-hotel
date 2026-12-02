# Opal Poolside — VPS operations

The existing production frontend runs as `opal-hotel.service` on 127.0.0.1:3418 behind Nginx at https://opalpoolside.com. Laravel is independently operated at https://api.opalpoolside.com. Do not modify it from this repository.

## Existing production updates

Do **not** run `ops/deploy-vps.sh` on an existing deployment. It is a first-install helper only. Review the [release runbook](../docs/POOL_SIDE_RELEASE_RUNBOOK.md) and verify all CI workflows for the exact intended revision. Build an isolated SHA-pinned candidate as the unprivileged `opalhotel` user using `ops/prepare-poolside-release.sh`, then run `ops/check-poolside-candidate.sh <reviewed SHA>` as root. The latter checks the existing healthy release, candidate markers, closed runtime flags, public HTTP endpoints, protected CMS and backend liveness without switching services.

A preflight PASS is not an authorization to enable payments or delete rollback releases. Use the existing managed service override for an approved switch; record its original configuration, verify the new process working directory and HTTP health, and restore the previous release if verification fails. Preserve CMS data, uploads, secrets and other services. Run the read-only release inventory after verification and retain the prior release until a recovery method is tested. Record storage before and after cleanup.

## Initial installation only

For a genuinely new isolated host, review `ops/deploy-vps.sh` before invoking it with an owned domain. It refuses an existing service or checkout. Node 22+, Git, npm, Nginx, systemd and curl are required. TLS configuration and DNS ownership must be verified independently.

## Boundaries

Production booking and agency flags remain closed pending real catalog, permissions, payment and ticket acceptance. Never paste production credentials or private keys into logs or the repository. No database or backend changes are performed by the frontend scripts.
