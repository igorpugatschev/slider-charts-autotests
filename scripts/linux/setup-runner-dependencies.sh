#!/usr/bin/env bash
# Только Git для точного source receipt Linux qualification; продукт не обновляется.
set -euo pipefail
mode="${1:---dry-run}"
if [[ $# -gt 1 || ( "$mode" != "--dry-run" && "$mode" != "--apply" ) ]]; then
  printf '%s\n' 'Использование: setup-runner-dependencies.sh [--dry-run|--apply]' >&2
  exit 2
fi
if ! command -v apt-get >/dev/null 2>&1; then
  printf '%s\n' 'NOT_RUN: требуется Debian-совместимый apt-get; другие package managers не вызываются.' >&2
  exit 2
fi
if command -v git >/dev/null 2>&1; then
  git --version
  printf '%s\n' 'Git уже доступен; пакеты не менялись.'
  exit 0
fi
options=(--no-install-recommends --no-upgrade --no-remove install git)
plan="$(LC_ALL=C apt-get --simulate "${options[@]}")"
printf '%s\n' "$plan"
mapfile -t required_packages < <(printf '%s\n' "$plan" | awk '$1 == "Inst" { print $2 }')
for package in "${required_packages[@]}"; do
  if [[ "$package" != "git" && "$package" != "git-man" && "$package" != "liberror-perl" ]]; then
    printf 'NOT_RUN: план требует пакет вне ограниченного Git-набора: %s\n' "$package" >&2
    exit 2
  fi
done
if [[ ${#required_packages[@]} -eq 0 ]]; then printf '%s\n' 'NOT_RUN: Git недоступен, но apt не планирует новый пакет.' >&2; exit 2; fi
if [[ "$mode" == "--dry-run" ]]; then
  printf '%s\n' 'DRY_RUN: пакеты не изменялись. Apply использует download-only и точные dpkg targets без pending/triggers.'
else
  if [[ $EUID -ne 0 ]]; then
    printf '%s\n' 'Для --apply требуется root; тестовый раннер затем запускается обычным пользователем.' >&2
    exit 2
  fi
  setup_parent="${SLIDER_GIT_SETUP_EVIDENCE:-/var/tmp}"
  mkdir -p "$setup_parent"
  setup_evidence="$(mktemp -d "$setup_parent/slider-git-setup.XXXXXX")"
  mkdir -p "$setup_evidence/archives/partial"
  dpkg-query -W -f='${binary:Package}|${Version}|${db:Status-Abbrev}\n' > "$setup_evidence/packages-before.txt"
  nongit_before="$(awk -F'|' '$1 !~ /^(git|git-man|liberror-perl)(:[a-z0-9]+)?$/' "$setup_evidence/packages-before.txt")"
  pending_before="$(printf '%s\n' "$nongit_before" | awk -F'|' '$3 != "ii "')"
  printf 'SETUP_EVIDENCE=%s\nPENDING_BEFORE\n%s\n' "$setup_evidence" "$pending_before"
  shopt -s nullglob
  if [[ -n "${SLIDER_GIT_DEB_DIR:-}" ]]; then
    archives=("$SLIDER_GIT_DEB_DIR"/*.deb)
  else
    DEBIAN_FRONTEND=noninteractive apt-get --yes --download-only -o "Dir::Cache::archives=$setup_evidence/archives" "${options[@]}"
    archives=("$setup_evidence"/archives/*.deb)
  fi
  if [[ ${#archives[@]} -ne ${#required_packages[@]} ]]; then printf '%s\n' 'NOT_RUN: deb set не совпадает с необходимыми новыми Git-пакетами.' >&2; exit 2; fi
  declare -A seen_packages=()
  for archive in "${archives[@]}"; do
    package="$(dpkg-deb --field "$archive" Package)"
    case "$package" in git|git-man|liberror-perl) ;; *) printf 'NOT_RUN: неожиданный deb: %s\n' "$package" >&2; exit 2 ;; esac
    required=false
    for expected in "${required_packages[@]}"; do if [[ "$expected" == "$package" ]]; then required=true; fi; done
    if [[ "$required" != true ]]; then printf '%s\n' 'NOT_RUN: deb package не входит в apt Inst set.' >&2; exit 2; fi
    if [[ -n "${seen_packages[$package]:-}" ]]; then printf '%s\n' 'NOT_RUN: повторный deb package.' >&2; exit 2; fi
    seen_packages[$package]=1
    version="$(dpkg-deb --field "$archive" Version)"
    candidate="$(LC_ALL=C apt-cache policy "$package" | awk '$1 == "Candidate:" { print $2 }')"
    if [[ "$version" != "$candidate" ]]; then printf '%s\n' 'NOT_RUN: deb version не совпадает с apt candidate.' >&2; exit 2; fi
    expected_sha="$(apt-cache show "$package=$candidate" | awk '$1 == "SHA256:" { print $2; exit }')"
    if [[ ! "$expected_sha" =~ ^[a-f0-9]{64}$ ]]; then printf '%s\n' 'NOT_RUN: нет доверенного apt SHA256.' >&2; exit 2; fi
    printf '%s  %s\n' "$expected_sha" "$archive" | sha256sum --check --status
    dpkg-deb --field "$archive" Package Version Architecture
    sha256sum "$archive"
  done
  dpkg --no-triggers --unpack "${archives[@]}"
  configure_targets=()
  for candidate in liberror-perl git-man git; do
    if [[ -n "${seen_packages[$candidate]:-}" ]]; then configure_targets+=("$candidate"); fi
  done
  dpkg --no-triggers --configure "${configure_targets[@]}"
  dpkg-query -W -f='${binary:Package}|${Version}|${db:Status-Abbrev}\n' > "$setup_evidence/packages-after.txt"
  nongit_after="$(awk -F'|' '$1 !~ /^(git|git-man|liberror-perl)(:[a-z0-9]+)?$/' "$setup_evidence/packages-after.txt")"
  pending_after="$(printf '%s\n' "$nongit_after" | awk -F'|' '$3 != "ii "')"
  printf 'PENDING_AFTER\n%s\n' "$pending_after"
  if [[ "$nongit_before" != "$nongit_after" ]]; then printf '%s\n' 'FAIL: состояние посторонних пакетов изменилось; см. snapshots.' >&2; exit 1; fi
  git --version
  dpkg-query -W -f='${Package}=${Version}\n' git git-man liberror-perl
fi
