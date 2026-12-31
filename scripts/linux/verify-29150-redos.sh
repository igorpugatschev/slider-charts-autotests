#!/usr/bin/env bash
set -euo pipefail

if [[ ${1:-} != --session ]]; then
    out=$1
    grep -q '^RED OS release' /etc/redos-release
    [[ $(id -u) != 0 ]]
    [[ $(systemctl show slider-server -p ActiveState --value) == active ]]
    [[ $(systemctl show slider-server -p User --value) == "$(id -un)" ]]
    rpm -q r7-office slider-diagram | tee "$out/packages.txt"
    cat /etc/redos-release | tee "$out/os.txt"
    server=$(systemctl show slider-server -p MainPID --value)
    sha256sum "/proc/$server/exe" | tee "$out/server-sha256.txt"

    # Р-7 использует фиксированный порт CDP. Не занимать чужой экземпляр.
    exec 9>"${XDG_RUNTIME_DIR:-/tmp}/slider-verify-29150-$UID.lock"
    flock -n 9
    if [[ -n $(ss -ltnH 'sport = :8080') ]]; then
        echo 'Порт Р-7 CDP 8080 занят' >&2
        exit 2
    fi

    bus_dir=$(mktemp -d /tmp/slider-29150-bus.XXXXXX)
    export DBUS_SESSION_BUS_ADDRESS="unix:path=$bus_dir/bus"
    setsid systemd-socket-activate --listen="$bus_dir/bus" /usr/bin/dbus-broker-launch --scope user >"$out/bus.log" 2>&1 &
    bus=$!
    trap 'kill -TERM -- "-$bus" 2>/dev/null || true; wait "$bus" 2>/dev/null || true; rmdir "$bus_dir" 2>/dev/null || true' EXIT
    for ((attempt=0; attempt<25; attempt++)); do
        [[ ! -S $bus_dir/bus ]] || break
        sleep .2
    done
    [[ -S $bus_dir/bus ]]
    xvfb-run -a -s '-screen 0 1440x900x24' bash "$0" --session "$out"
    exit
fi

out=$2
scripts=$(dirname "$0")
scratch=$(mktemp -d /tmp/slider-29150.XXXXXX)
document="verify-29150-$$.pptx"
cp "$out/input.pptx" "$scratch/$document"

setsid r7-office-desktopeditors --ascdesktop-support-debug-info "$scratch/$document" >"$out/launch.log" 2>&1 &
host=$!
cleanup() {
    local result=$?
    trap - EXIT
    local close_status=0 host_status=0
    if kill -0 -- "-$host" 2>/dev/null; then
        python3 "$scripts/verify-29150-save.py" "$scratch" "$document" close >>"$out/cleanup.txt" 2>&1 || close_status=$?
        for ((attempt=0; attempt<40; attempt++)); do
            if ! kill -0 -- "-$host" 2>/dev/null; then break; fi
            sleep .25
        done
    fi
    if kill -0 -- "-$host" 2>/dev/null; then
        echo 'Р-7 не закрылся штатно. Отправлен TERM собственной группе' >>"$out/cleanup.txt"
        close_status=3
        kill -TERM -- "-$host" 2>/dev/null || true
        for ((attempt=0; attempt<20; attempt++)); do
            if ! kill -0 -- "-$host" 2>/dev/null; then break; fi
            sleep .25
        done
        if kill -0 -- "-$host" 2>/dev/null; then
            echo 'Группа процессов Р-7 не завершилась' >>"$out/cleanup.txt"
            exit 3
        fi
    fi
    wait "$host" 2>/dev/null || host_status=$?
    printf 'Статус закрытия Р-7: %s, код процесса: %s\n' "$close_status" "$host_status" >>"$out/cleanup.txt"
    chmod u+w "$scratch/locked" 2>/dev/null || true
    rm -f "$scratch/$document" "$scratch/versions.zip" "$scratch/locked/rejected.zip"
    if [[ -d $scratch/locked ]]; then rmdir "$scratch/locked"; fi
    rmdir "$scratch"
    if ((result == 0 && (close_status != 0 || host_status != 0))); then result=3; fi
    exit "$result"
}
trap cleanup EXIT
trap 'exit 143' TERM INT

python3 "$scripts/verify-29150-registration.py" "$host" >"$out/registration.log"
cdp() {
    node "$scripts/verify-29150-cdp.mjs" "$1" "$document"
}
ready=false
for ((attempt=0; attempt<60; attempt++)); do
    if cdp probe >"$out/cdp-probe.json" 2>"$out/probe-error.log" && grep -q Слайдер "$out/cdp-probe.json"; then
        ready=true
        break
    fi
    sleep 1
done
if ! $ready; then
    cat "$out/probe-error.log" >&2
    exit 4
fi
for action in tab open select watch submit; do
    cdp "$action" >"$out/cdp-$action.json"
    sleep .6
done
python3 "$scripts/verify-29150-save.py" "$scratch" "$document" denied | tee "$out/save.log"
cdp status >"$out/status-during-denied.json"
cdp submit >"$out/cdp-recovery-submit.json"
python3 "$scripts/verify-29150-save.py" "$scratch" "$document" recovery | tee "$out/recovery-save.log"
cp "$scratch/versions.zip" "$out/versions.zip"
