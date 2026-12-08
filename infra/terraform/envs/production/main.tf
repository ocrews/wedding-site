# Production. Until launch it serves only next.<domain> (behind Access) so the static landing page
# on the apex keeps working. At cutover: move "@" and "www" into public_hostnames, drop "next",
# and remove the apex/www custom domains from the landing-page Worker first.

terraform {
  required_version = ">= 1.10"

  backend "s3" {
    key                         = "production/terraform.tfstate"
    region                      = "auto"
    use_path_style              = true
    use_lockfile                = true
    skip_credentials_validation = true
    skip_region_validation      = true
    skip_requesting_account_id  = true
    skip_metadata_api_check     = true
    skip_s3_checksum            = true
  }

  required_providers {
    digitalocean = {
      source  = "digitalocean/digitalocean"
      version = "~> 2.106"
    }
    cloudflare = {
      source  = "cloudflare/cloudflare"
      version = "~> 5.28"
    }
  }
}

provider "digitalocean" {}
provider "cloudflare" {}

module "stack" {
  source = "../../modules/stack"

  name    = "production"
  domain  = var.domain
  region  = var.region
  size    = "s-1vcpu-2gb"
  backups = true

  ssh_public_key        = var.ssh_public_key
  cloudflare_account_id = var.cloudflare_account_id
  cloudflare_zone_id    = var.cloudflare_zone_id

  public_hostnames    = var.launched ? ["@", "www"] : []
  protected_hostnames = var.launched ? [] : ["next"]
  # Admin is protected in the app (GitHub sign-in + allowlist, ADR-0003), not by Access.

  access_emails = var.access_emails
  alert_emails  = var.alert_emails
}

# Nightly encrypted database backups (ADR-0010). The host's token can write but, thanks to the
# lock, can't delete or overwrite a backup until it's 28 days old; the lifecycle rule removes it
# at 30 days. API tokens for the bucket are created by hand in the dashboard (scoped to it).
resource "cloudflare_r2_bucket" "backups" {
  account_id = var.cloudflare_account_id
  name       = "wedding-db-backups"
  location   = "enam"
}

resource "cloudflare_r2_bucket_lifecycle" "backups" {
  account_id  = var.cloudflare_account_id
  bucket_name = cloudflare_r2_bucket.backups.name
  rules = [{
    id         = "expire-after-30-days"
    enabled    = true
    conditions = { prefix = "" }
    delete_objects_transition = {
      condition = { type = "Age", max_age = 2592000 }
    }
    abort_multipart_uploads_transition = {
      condition = { type = "Age", max_age = 86400 }
    }
  }]
}

resource "cloudflare_r2_bucket_lock" "backups" {
  account_id  = var.cloudflare_account_id
  bucket_name = cloudflare_r2_bucket.backups.name
  rules = [{
    id        = "keep-28-days"
    enabled   = true
    condition = { type = "Age", max_age_seconds = 2419200 }
  }]
}

output "backup_bucket" {
  value = cloudflare_r2_bucket.backups.name
}

# Photo wall (ADR-0013): a private bucket. Nothing reads it directly; the api streams photos to
# signed-in households after checking their session. Its read/write token is created by hand in
# the dashboard, scoped to this bucket only.
resource "cloudflare_r2_bucket" "photos" {
  account_id = var.cloudflare_account_id
  name       = "wedding-photos"
  location   = "enam"
}

resource "cloudflare_r2_bucket_lifecycle" "photos" {
  account_id  = var.cloudflare_account_id
  bucket_name = cloudflare_r2_bucket.photos.name
  rules = [{
    id                                 = "abort-stale-uploads"
    enabled                            = true
    conditions                         = { prefix = "" }
    abort_multipart_uploads_transition = { condition = { type = "Age", max_age = 86400 } }
  }]
}

output "photo_bucket" {
  value = cloudflare_r2_bucket.photos.name
}

output "ipv4" {
  value = module.stack.ipv4
}

output "tunnel_id" {
  value = module.stack.tunnel_id
}

output "tunnel_token" {
  value     = module.stack.tunnel_token
  sensitive = true
}
