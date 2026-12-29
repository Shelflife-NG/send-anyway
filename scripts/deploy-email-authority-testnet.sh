#!/usr/bin/env bash
# Operator-run deployment helper. Testnet only. Run from the PR checkout.
set -euo pipefail
set +x
umask 077
die() { printf '\n%s\n' "$*" >&2; exit 1; }
for cmd in gcloud node npm curl; do command -v "$cmd" >/dev/null || die "Missing $cmd; use Google Cloud Shell."; done
[[ -f services/email-authority/Dockerfile && -f scripts/setup-email-authority-testnet.mjs && -f package-lock.json ]] || die "Open the root of the PR checkout first."
read -rp "Dedicated Google Cloud project ID (not your main production project): " project
[[ "$project" =~ ^[a-z][a-z0-9-]{4,28}[a-z0-9]$ ]] || die "Invalid project ID."
read -rp "Cloud region [europe-west1]: " region
region=${region:-europe-west1}
[[ "$region" =~ ^[a-z]+-[a-z]+[0-9]+$ ]] || die "Invalid region."
g() { gcloud --project="$project" "$@"; }
g projects describe "$project" --format='value(projectId)'
operator=$(g auth list --filter=status:ACTIVE --format='value(account)')
[[ "$operator" == *@* && "$operator" != *.gserviceaccount.com ]] || die "Use your own authorized Google Cloud Shell user account."
read -rp "Preview Testnet USDC issuer PUBLIC address (starts with G): " issuer
[[ "$issuer" =~ ^G[A-Z2-7]{55}$ ]] || die "Enter a public address, never the issuer secret."
read -rp "Verified Resend sender email (no display name): " from
[[ "$from" =~ ^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$ ]] || die "Enter a verified email address."
read -rsp "Separate Neon authority RUNTIME connection string: " db; echo
[[ "$db" == postgres://* || "$db" == postgresql://* ]] || die "Invalid database connection string."
read -rsp "Dedicated Resend sending-only API key: " resend; echo
[[ "$resend" == re_* ]] || die "Invalid Resend API key."
printf '\nThis will create billable Google Cloud resources in %s. It will not use real funds or change Vercel/main.\n' "$project"
read -rp "Type TESTNET to continue: " confirm
[[ "$confirm" == TESTNET ]] || die "Cancelled."
work=$(mktemp -d)
operator_granted=0
cleanup() {
  if [[ "$operator_granted" == 1 ]]; then
    g kms keys remove-iam-policy-binding "$key" --keyring="$ring" --location="$region" --member="user:$operator" --role=roles/cloudkms.signerVerifier --condition=None --quiet || printf "Check temporary operator key permissions manually.\n" >&2
  fi
  unset db resend api_token otp_key; rm -rf "$work"
}
trap cleanup EXIT
# Stage only the independent service; never upload repository secrets, .env,
# private Git metadata, user data, or the main app.
mkdir -p "$work/services/email-authority" "$work/experiments/managed-signer" "$work/scripts"
cp package.json package-lock.json "$work/"
cp services/email-authority/{server,validation,authority}.mjs "$work/services/email-authority/"
cp services/email-authority/schema.sql "$work/services/email-authority/"
cp experiments/managed-signer/{sign,authorize}.mjs "$work/experiments/managed-signer/"
cp scripts/setup-email-authority-testnet.mjs "$work/scripts/"
cp services/email-authority/Dockerfile "$work/Dockerfile"
printf 'node_modules/\n.gcloudignore\n' > "$work/.gcloudignore"
(
  cd "$work"
  npm ci --omit=dev --ignore-scripts --no-audit --no-fund
  AUTHORITY_DATABASE_URL="$db" AUTHORITY_USDC_ISSUER="$issuer" node --input-type=module <<'NODE'
    import {neon} from "@neondatabase/serverless";
    import {StrKey} from "@stellar/stellar-sdk";
    if(!StrKey.isValidEd25519PublicKey(process.env.AUTHORITY_USDC_ISSUER)) throw Error("Invalid public issuer.");
    const sql=neon(process.env.AUTHORITY_DATABASE_URL);
    const rows=await sql`select current_database() as db, current_user as role, to_regclass('public.email_escrows') is not null and to_regclass('public.authority_locks') is not null and to_regclass('public.authority_resend_proofs') is not null and to_regclass('public.sends') is null as ready`;
    if(!rows[0]?.ready) throw Error("Run authority schema in a separate database, not the app database.");
    console.log("Separate authority schema found.");
NODE
)
g services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com cloudkms.googleapis.com secretmanager.googleapis.com iam.googleapis.com
runtime="anyway-authority-testnet@$project.iam.gserviceaccount.com"
builder="anyway-builder-testnet@$project.iam.gserviceaccount.com"
ring="anyway-testnet"
key="email-signing"
service="anyway-email-authority-testnet"
# A first-deploy helper deliberately refuses existing resources, rather than
# replacing an escrow key or secret that may be processing payments.
if g iam service-accounts describe "$runtime" >/dev/null 2>&1 ||
   g iam service-accounts describe "$builder" >/dev/null 2>&1 ||
   g kms keyrings describe "$ring" --location="$region" >/dev/null 2>&1 ||
   g run services describe "$service" --region="$region" >/dev/null 2>&1; then
  die "Existing or partially created resources found. Do not rerun blindly; see README recovery instructions."
fi
for name in anyway-testnet-db anyway-testnet-api-token anyway-testnet-otp-key anyway-testnet-resend; do
  if g secrets describe "$name" >/dev/null 2>&1; then die "Existing secret $name; stop and inspect."; fi
done
g iam service-accounts create anyway-authority-testnet --display-name="Anyway Testnet authority"
g iam service-accounts create anyway-builder-testnet --display-name="Anyway Testnet builder"
g projects add-iam-policy-binding "$project" --member="serviceAccount:$builder" --role=roles/run.builder --condition=None --quiet
g kms keyrings create "$ring" --location="$region"
g kms keys create "$key" --keyring="$ring" --location="$region" --purpose=asymmetric-signing --default-algorithm=ec-sign-ed25519 --protection-level=software
g kms keys add-iam-policy-binding "$key" --keyring="$ring" --location="$region" --member="serviceAccount:$runtime" --role=roles/cloudkms.signerVerifier --condition=None --quiet
g kms keys add-iam-policy-binding "$key" --keyring="$ring" --location="$region" --member="user:$operator" --role=roles/cloudkms.signerVerifier --condition=None --quiet
operator_granted=1
export AUTHORITY_KMS_KEY_VERSION="projects/$project/locations/$region/keyRings/$ring/cryptoKeys/$key/cryptoKeyVersions/1"
export AUTHORITY_USDC_ISSUER="$issuer"
# This helper uses the currently authenticated operator to activate the
# public key via Friendbot; no private key is ever exported.
(
  cd "$work"
  for attempt in 1 2 3 4; do
    if node scripts/setup-email-authority-testnet.mjs --fund-testnet; then exit 0; fi
    [[ "$attempt" != 4 ]] || exit 1
    sleep 15
  done
)
escrow=$( cd "$work"; node scripts/setup-email-authority-testnet.mjs | sed -n 's/^AUTHORITY_ESCROW_PUBLIC_KEY=//p' )
[[ "$escrow" =~ ^G[A-Z2-7]{55}$ ]] || die "Could not derive the public signing address."
g kms keys remove-iam-policy-binding "$key" --keyring="$ring" --location="$region" --member="user:$operator" --role=roles/cloudkms.signerVerifier --condition=None --quiet
operator_granted=0
api_token=$(node -e 'process.stdout.write(require("node:crypto").randomBytes(32).toString("base64url"))')
otp_key=$(node -e 'process.stdout.write(require("node:crypto").randomBytes(32).toString("base64url"))')
secret() {
  local name="$1" value="$2"
  printf '%s' "$value" | g secrets create "$name" --replication-policy=automatic --data-file=-
  g secrets add-iam-policy-binding "$name" --member="serviceAccount:$runtime" --role=roles/secretmanager.secretAccessor --condition=None --quiet
}
secret anyway-testnet-db "$db"
secret anyway-testnet-api-token "$api_token"
secret anyway-testnet-otp-key "$otp_key"
secret anyway-testnet-resend "$resend"
unset db resend otp_key
printf '\nDeploying the Testnet service. IAM changes can take a few minutes.\n'
g run deploy "$service" --source="$work" --region="$region" \
  --service-account="$runtime" --build-service-account="projects/$project/serviceAccounts/$builder" \
  --allow-unauthenticated --min-instances=0 --max-instances=2 --memory=512Mi --cpu=1 --timeout=120 \
  --set-env-vars="AUTHORITY_ESCROW_PUBLIC_KEY=$escrow,AUTHORITY_KMS_KEY_VERSION=$AUTHORITY_KMS_KEY_VERSION,AUTHORITY_USDC_ISSUER=$issuer,AUTHORITY_EMAIL_FROM=$from" \
  --set-secrets="AUTHORITY_DATABASE_URL=anyway-testnet-db:1,AUTHORITY_API_TOKEN=anyway-testnet-api-token:1,AUTHORITY_OTP_KEY=anyway-testnet-otp-key:1,AUTHORITY_RESEND_KEY=anyway-testnet-resend:1"
url=$(g run services describe "$service" --region="$region" --format='value(status.url)')
[[ "$url" == https://* ]] || die "Cloud Run URL missing."
curl --fail --silent --show-error "$url/health"; echo
printf '\nAdd this URL to Vercel PREVIEW only:\nANYWAY_MANAGED_ESCROW_URL=%s\n' "$url"
printf 'Retrieve ANYWAY_MANAGED_ESCROW_TOKEN directly in Secret Manager (secret anyway-testnet-api-token, version 1). Do not share it in chat.\n'
printf 'Health proves liveness only. Perform an actual Testnet XLM and USDC email claim with your own inbox.\n'

