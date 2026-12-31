#!/usr/bin/env bash
# Безопасные controls: PATH содержит только собственные apt/dpkg stubs и coreutils.
set -euo pipefail
if [[ $EUID -ne 0 ]]; then printf '%s\n' 'NOT_RUN: apply-path controls требуют root; apt/dpkg заменены stubs.' >&2; exit 2; fi
script_root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
task_tmp_base="${TMPDIR:-/tmp}"
fixture_root="$(mktemp -d "$task_tmp_base/slider-git-controls.XXXXXX")"
trap 'case "$fixture_root" in "$task_tmp_base"/slider-git-controls.*) rm -rf -- "$fixture_root" ;; *) exit 1 ;; esac' EXIT
passed=0
prepare_case() {
  case_root="$fixture_root/$1"; mkdir -p "$case_root/bin" "$case_root/debs" "$case_root/tmp"
  for tool in bash mktemp mkdir awk sha256sum; do ln -s "$(command -v "$tool")" "$case_root/bin/$tool"; done
  printf '%s' 'synthetic-deb' > "$case_root/debs/git_1.0_amd64.deb"
  printf '%s' 'synthetic-deb' > "$case_root/debs/git-man_1.0_all.deb"
  fixture_hash="$(sha256sum "$case_root/debs/git_1.0_amd64.deb" | awk '{print $1}')"
  cat > "$case_root/bin/apt-get" <<'STUB'
#!/usr/bin/env bash
printf 'apt-get %s\n' "$*" >> "$STUB_LOG"
printf 'Inst git (1.0 Debian [amd64])\nInst git-man (1.0 Debian [all])\n'
if [[ "$STUB_FOREIGN" == 1 ]]; then printf 'Inst curl (1.0 Debian [amd64])\n'; fi
STUB
  cat > "$case_root/bin/dpkg-deb" <<'STUB'
#!/usr/bin/env bash
package=git; [[ "$2" == *git-man_* ]] && package=git-man
case "$3" in Package) printf '%s\n' "$package" ;; Version) printf '1.0\n' ;; *) printf 'Package: %s\nVersion: 1.0\n' "$package" ;; esac
STUB
  cat > "$case_root/bin/apt-cache" <<'STUB'
#!/usr/bin/env bash
if [[ "$1" == policy ]]; then printf 'Candidate: 1.0\n'; else printf 'SHA256: %s\n' "$STUB_HASH"; fi
STUB
  cat > "$case_root/bin/dpkg-query" <<'STUB'
#!/usr/bin/env bash
printf 'other-lib|2.0|ii \npending-lib|2.0|iU \nliberror-perl|1.0|ii \n'
STUB
  cat > "$case_root/bin/dpkg" <<'STUB'
#!/usr/bin/env bash
printf 'dpkg %s\n' "$*" >> "$STUB_LOG"
if [[ "$*" == *--configure* ]]; then
  printf '#!/usr/bin/env bash\nprintf "git version synthetic\\n"\n' > "$STUB_BIN/git"
  chmod +x "$STUB_BIN/git"
fi
STUB
  ln -s "$(command -v chmod)" "$case_root/bin/chmod"
  chmod +x "$case_root/bin/apt-get" "$case_root/bin/apt-cache" "$case_root/bin/dpkg-query" "$case_root/bin/dpkg-deb" "$case_root/bin/dpkg"
}
run_case() {
  local mode="$1" foreign="${2:-0}" hash="${3:-$fixture_hash}"
  PATH="$case_root/bin" TMPDIR="$case_root/tmp" SLIDER_GIT_SETUP_EVIDENCE="$case_root/tmp" STUB_LOG="$case_root/calls.log" STUB_BIN="$case_root/bin" STUB_FOREIGN="$foreign" STUB_HASH="$hash" SLIDER_GIT_DEB_DIR="$case_root/debs" \
    /bin/bash "$script_root/setup-runner-dependencies.sh" "$mode" > "$case_root/output.log" 2>&1
}
prepare_case dry-run; run_case --dry-run
if grep -q '^dpkg ' "$case_root/calls.log"; then exit 1; fi; passed=$((passed+1))
prepare_case two-new-no-man-db; run_case --apply
grep -q 'dpkg --no-triggers --configure git-man git$' "$case_root/calls.log"
if grep '^dpkg .*--configure ' "$case_root/calls.log" | grep -q 'liberror-perl\|man-db\|x11-apps'; then exit 1; fi; passed=$((passed+1))
prepare_case foreign-plan; if run_case --apply 1; then exit 1; fi
if grep -q '^dpkg ' "$case_root/calls.log"; then exit 1; fi; passed=$((passed+1))
prepare_case missing-deb; rm "$case_root/debs/git-man_1.0_all.deb"
if run_case --apply; then exit 1; fi
if grep -q '^dpkg ' "$case_root/calls.log"; then exit 1; fi; passed=$((passed+1))
prepare_case changed-hash; if run_case --apply 0 aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa; then exit 1; fi
if grep -q '^dpkg ' "$case_root/calls.log"; then exit 1; fi; passed=$((passed+1))
printf '{"status":"PASS","expected":5,"passed":%s,"failed":0,"skipped":0,"cleanup":{"status":"PASS"},"scope":"BASH_STUBS_ONLY_NO_APT_DPKG_EFFECTS"}\n' "$passed"
