# Opal Poolside — VPS operations

The existing production frontend runs as `opal-hotel.service` on 127.0.0.1:3418 behind Nginx at https://opalpoolside.com. Laravel is independently operated at https://api.opalpoolside.com. Do not modify it from this repository.

## Existing production updates

Do **not** run `ops/deploy-vps.sh` on an existing deployment. It is a first-install helper only. Review the [release runbook](../docs/POOL_SIDE_RELEASE_RUNBOOK.md) and verify all CI workflows for the exact intended revision. Build an isolated SHA-pinned candidate as the unprivileged `opalhotel` user using `ops/prepare-poolside-release.sh`, then run `ops/check-poolside-candidate.sh <reviewed SHA>` as root. The latter checks the existing healthy release, candidate markers, closed runtime flags, public HTTP endpoints, protected CMS and backend liveness without switching services.

A preflight PASS is not an authorization to enable payments or delete rollback releases. Use the existing managed service override for an approved switch; record its original configuration, verify the new process working directory and HTTP health, and restore the previous release if verification fails. Preserve CMS data, uploads, secrets and other services. Run the read-only release inventory after verification and retain the prior release until a recovery method is tested. Record storage before and after cleanup.

## Release retention

Serialize production build, switch and cleanup operations with the same root-owned deployment lock (`/run/lock/opal-poolside-deploy.lock`). The operator must hold the lock for the entire operation, including the unprivileged build.

Keep the active release and one explicitly designated rollback release until a recovery method is verified. A third directory is permitted only while a new candidate is being prepared or accepted. The preparation script refuses further production builds if more than two release directories already exist or unexpected root entries are found. This is a retention guard, not a deletion mechanism.

After successful switch and health/functional acceptance, run `bash ops/audit-poolside-releases.sh <rollback SHA>` as root; source checks execute as `opalhotel`. Resolve incomplete builds and excess releases before the next deployment. Retain any unverified or referenced directory until ownership, source integrity, open files, mounts, services, timers/cron, symlinks and recoverability have been checked. Record storage before and after cleanup. Review retained rollback within seven days; remove it only if a verified recovery method exists. Never automatically delete a release by age alone.

CMS and guest-inbox data, secrets, and uploads are excluded from release retention. Temporary rollback configuration files must have a purpose and expiry; review existing files without printing contents. Do not remove any until their dependencies and recovery value have been verified.

## Initial installation only

For a genuinely new isolated host, review `ops/deploy-vps.sh` before invoking it with an owned domain. It refuses an existing service or checkout. Node 22+, Git, npm, Nginx, systemd and curl are required. TLS configuration and DNS ownership must be verified independently.

## Boundaries

Production booking and agency flags remain closed pending real catalog, permissions, payment and ticket acceptance. Never paste production credentials or private keys into logs or the repository. No database or backend changes are performed by the frontend scripts.

## Reusable candidate runtime probe

After preparing the reviewed non-active release, the existing authorized operator can run `bash ops/test-poolside-candidate-runtime.sh <reviewed SHA>` as a **standalone** step (it takes the existing deployment lock itself). It copies only the reviewed source and build/dependency directories to a disposable workspace, starts a bounded transient DynamicUser service (distinct from the production UID) with read-only copied artifacts, a private network and a temporary runtime directory containing only dummy CMS data, and checks EN/AR, admin and the unauthenticated CMS response. It reports the tested SHA, distinct UID, state isolation, cleanup, and unchanged live service identity. The transient systemd sandbox must be verified on the actual host before operational adoption. A nonzero exit, including incomplete cleanup, is a failed probe. It does not change the running service, release retention, runtime flags, or acceptance gates. A closed fixture boot is not proof of open booking/payment readiness or live rollback. Do not invoke the legacy closed-cutover gate with relaxed flags merely to pass it.
