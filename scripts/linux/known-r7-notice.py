#!/usr/bin/env python3
"""Только разрешённое Р-7 notice; --probe не подключается к UI и не нажимает кнопки.

Сигнатуры/transfer-full/GError проверены по официальному GNOME libatspi API:
https://gnome.pages.gitlab.gnome.org/at-spi2-core/libatspi/
method.Accessible.get_process_id.html, get_child_at_index/get_state_set/
get_action_iface/get_text_iface; method.Action.do_action/get_n_actions/get_name;
method.Text.get_character_count/get_text; enum.StateType.html.
GError: https://docs.gtk.org/glib/struct.Error.html (guint domain, gint code, gchar*).
Никаких глобальных Enter/фокуса, окон пользователя или установки пакетов.
"""
import argparse
import ctypes as C
import json
import os
from pathlib import Path, PurePosixPath
import re
import sys
import time


class Gap(Exception):
    """Неизвестный ownership/transport/tree не разрешает действие."""


class GError(C.Structure):
    _fields_ = [("domain", C.c_uint), ("code", C.c_int), ("message", C.c_char_p)]


ERROR = C.POINTER(C.POINTER(GError))
PTR = C.c_void_p
# ATSPI_STATE_* из официального enum.StateType; стабильные значения API2.0.
STATES = {"enabled": 8, "modal": 16, "sensitive": 24, "showing": 25}


class Atspi:
    def __init__(self):
        self.lib = C.CDLL("libatspi.so.0")
        self.glib = C.CDLL("libglib-2.0.so.0")
        self.gobject = C.CDLL("libgobject-2.0.so.0")
        self.refs = []
        self.initialized = False
        signatures = {
            "atspi_init": (C.c_int, []), "atspi_exit": (C.c_int, []),
            "atspi_get_desktop": (PTR, [C.c_int]),
            "atspi_accessible_get_child_count": (C.c_int, [PTR, ERROR]),
            "atspi_accessible_get_child_at_index": (PTR, [PTR, C.c_int, ERROR]),
            "atspi_accessible_get_process_id": (C.c_uint, [PTR, ERROR]),
            "atspi_accessible_get_name": (PTR, [PTR, ERROR]),
            "atspi_accessible_get_role_name": (PTR, [PTR, ERROR]),
            "atspi_accessible_get_state_set": (PTR, [PTR]),
            "atspi_state_set_contains": (C.c_int, [PTR, C.c_int]),
            "atspi_accessible_get_action_iface": (PTR, [PTR]),
            "atspi_action_get_n_actions": (C.c_int, [PTR, ERROR]),
            "atspi_action_get_name": (PTR, [PTR, C.c_int, ERROR]),
            "atspi_action_do_action": (C.c_int, [PTR, C.c_int, ERROR]),
            "atspi_accessible_get_text_iface": (PTR, [PTR]),
            "atspi_text_get_character_count": (C.c_int, [PTR, ERROR]),
            "atspi_text_get_text": (PTR, [PTR, C.c_int, C.c_int, ERROR]),
            "atspi_accessible_clear_cache": (None, [PTR])
        }
        for name, (result, arguments) in signatures.items():
            function = getattr(self.lib, name)
            function.restype, function.argtypes = result, arguments
        self.glib.g_free.argtypes, self.glib.g_free.restype = [PTR], None
        self.glib.g_error_free.argtypes, self.glib.g_error_free.restype = [C.POINTER(GError)], None
        self.gobject.g_object_unref.argtypes, self.gobject.g_object_unref.restype = [PTR], None

    def initialize(self):
        if self.lib.atspi_init() not in (0, 1):
            raise Gap("ATSPI_REGISTRY_UNAVAILABLE")
        self.initialized = True

    def call(self, name, *arguments):
        error = C.POINTER(GError)()  # NULL GError*, передаём настоящий GError**.
        result = getattr(self.lib, name)(*arguments, C.byref(error))
        if error:
            code = error.contents.code
            self.glib.g_error_free(error)
            raise Gap("ATSPI_RPC_ERROR:" + name + ":" + str(code))
        return result

    def hold(self, pointer):
        if pointer:
            self.refs.append(pointer)
        return pointer

    def string(self, name, *arguments):
        pointer = self.call(name, *arguments)
        if not pointer:
            raise Gap("ATSPI_STRING_UNKNOWN:" + name)
        try:
            value = C.string_at(pointer).decode("utf-8")
            if len(value) > 32768:
                raise Gap("ATSPI_TEXT_LIMIT")
            return value
        finally:
            self.glib.g_free(pointer)

    def children(self, node):
        count = self.call("atspi_accessible_get_child_count", node)
        if count < 0 or count > 512:
            raise Gap("ATSPI_CHILD_COUNT_UNKNOWN_OR_LIMIT")
        result = []
        for index in range(count):
            child = self.hold(self.call("atspi_accessible_get_child_at_index", node, index))
            if not child:
                raise Gap("ATSPI_CHILD_UNAVAILABLE")
            result.append(child)
        return result

    def states(self, node):
        state = self.hold(self.lib.atspi_accessible_get_state_set(node))
        if not state:
            raise Gap("ATSPI_STATE_UNKNOWN")
        return {name: bool(self.lib.atspi_state_set_contains(state, value)) for name, value in STATES.items()}

    def actions(self, node):
        action = self.hold(self.lib.atspi_accessible_get_action_iface(node))
        if not action:
            return [], None
        count = self.call("atspi_action_get_n_actions", action)
        if count < 0 or count > 8:
            raise Gap("ATSPI_ACTION_COUNT_UNKNOWN")
        return [self.string("atspi_action_get_name", action, index) for index in range(count)], action

    def text(self, node):
        interface = self.hold(self.lib.atspi_accessible_get_text_iface(node))
        if not interface:
            return self.string("atspi_accessible_get_name", node)
        count = self.call("atspi_text_get_character_count", interface)
        if count < 0 or count > 32768:
            raise Gap("ATSPI_TEXT_LIMIT")
        return self.string("atspi_text_get_text", interface, 0, count)

    def close(self):
        for reference in reversed(self.refs):
            self.gobject.g_object_unref(reference)
        self.refs.clear()
        if self.initialized:
            self.lib.atspi_exit()


def normalized(value):
    return " ".join(value.split())


def read_policy(file):
    data = json.loads(Path(file).read_text(encoding="utf-8"))
    rules = [rule for rule in data.get("notices", []) if rule.get("id") == "R7_REGISTRATION_WARNING" and "linux" in rule.get("platforms", [])]
    if data.get("version") != 1 or len(rules) != 1:
        raise Gap("POLICY_MISSING_OR_AMBIGUOUS")
    rule = rules[0]
    if rule.get("action") != "acknowledge-and-continue" or rule.get("comparison") != "trim-and-collapse-whitespace; case-sensitive":
        raise Gap("POLICY_ACTION_UNKNOWN")
    if not all(isinstance(rule.get(key), str) and rule[key] for key in ("title", "message", "button")):
        raise Gap("POLICY_INVALID")
    return rule


def validate_identity(identity):
    if set(identity) != {"pid", "executable", "startTicks", "display"}:
        raise Gap("IDENTITY_INVALID")
    if type(identity["pid"]) is not int or identity["pid"] <= 0:
        raise Gap("IDENTITY_INVALID_PID")
    if not isinstance(identity["executable"], str) or not identity["executable"].startswith("/") or "\0" in identity["executable"]:
        raise Gap("IDENTITY_INVALID_EXECUTABLE")
    if not re.fullmatch(r"[1-9]\d*", identity["startTicks"]) or not re.fullmatch(r":\d+(?:\.\d+)?", identity["display"]):
        raise Gap("IDENTITY_INVALID_START_OR_DISPLAY")


def process_record(pid):
    root = Path("/proc") / str(pid)
    stat = (root / "stat").read_text()
    fields = stat[stat.rfind(") ") + 2:].split()
    if root.stat().st_uid != os.geteuid() or len(fields) < 20:
        raise Gap("PROCESS_OWNER_OR_STAT_UNKNOWN")
    # Считываем только DISPLAY, остальные значения окружения не сохраняются.
    display = [value[8:].decode("utf-8") for value in (root / "environ").read_bytes().split(b"\0") if value.startswith(b"DISPLAY=")]
    if len(display) != 1:
        raise Gap("PROCESS_DISPLAY_UNKNOWN")
    return {"pid": pid, "parentPid": int(fields[1]), "executable": os.readlink(root / "exe"), "startTicks": fields[19], "display": display[0]}


def assert_main(identity):
    actual = process_record(identity["pid"])
    if any(actual[key] != value for key, value in identity.items()):
        raise Gap("OWN_PROCESS_IDENTITY_CHANGED")
    return actual


def lineage(pid, identity):
    records = []
    directory = str(PurePosixPath(identity["executable"]).parent) + "/"
    seen = set()
    while pid != identity["pid"]:
        if pid <= 1 or pid in seen or len(seen) >= 32:
            return None
        seen.add(pid)
        root = Path("/proc") / str(pid)
        stat = (root / "stat").read_text()
        fields = stat[stat.rfind(") ") + 2:].split()
        records.append(pid)
        pid = int(fields[1])
    proofs = [assert_main(identity)]
    for child in records:
        proof = process_record(child)
        if proof["display"] != identity["display"] or not proof["executable"].startswith(directory) or int(proof["startTicks"]) < int(identity["startTicks"]):
            return None
        proofs.append(proof)
    return proofs


class SnapshotReader:
    def __init__(self, api, identity):
        self.api, self.identity = api, identity
        self.processes = {identity["pid"]: assert_main(identity)}
        self.buttons, self.count = {}, 0

    def owner(self, node):
        pid = self.api.call("atspi_accessible_get_process_id", node)
        proofs = lineage(pid, self.identity)
        if proofs is None:
            return None
        for proof in proofs:
            self.processes[proof["pid"]] = proof
        return pid

    def check_budget(self, depth):
        self.count += 1
        if self.count > 512 or depth > 12:
            raise Gap("ATSPI_TREE_LIMIT")

    def body(self, node, identifier, depth=0):
        self.check_budget(depth)
        pid = self.owner(node)
        if pid is None:
            raise Gap("FOREIGN_DIALOG_DESCENDANT")
        role = self.api.string("atspi_accessible_get_role_name", node)
        texts, buttons = [], []
        if role == "push button":
            actions, interface = self.api.actions(node)
            state = self.api.states(node)
            buttons.append({"id": identifier, "pid": pid, "role": role, "name": self.api.string("atspi_accessible_get_name", node), "actions": actions, **{key: state[key] for key in ("enabled", "sensitive", "showing")}})
            self.buttons[identifier] = interface
        elif role in ("label", "text", "static"):
            value = self.api.text(node)
            if normalized(value):
                texts.append(normalized(value))
        for index, child in enumerate(self.api.children(node)):
            child_texts, child_buttons = self.body(child, identifier + "/" + str(index), depth + 1)
            texts.extend(child_texts)
            buttons.extend(child_buttons)
        return texts, buttons

    def dialogs(self, node, identifier, depth=0):
        self.check_budget(depth)
        pid = self.owner(node)
        if pid is None:
            raise Gap("FOREIGN_APPLICATION_DESCENDANT")
        role = self.api.string("atspi_accessible_get_role_name", node)
        if role in ("frame", "window") and self.api.states(node)["modal"]:
            raise Gap("UNKNOWN_MODAL_ROLE")
        if role in ("dialog", "alert"):
            state = self.api.states(node)
            if not state["showing"]:
                return []
            texts, buttons = self.body(node, identifier)
            return [{"id": identifier, "pid": pid, "role": role, "title": self.api.string("atspi_accessible_get_name", node), "message": " ".join(dict.fromkeys(texts)), "modal": state["modal"], "showing": state["showing"], "buttons": buttons}]
        result = []
        for index, child in enumerate(self.api.children(node)):
            result.extend(self.dialogs(child, identifier + "/" + str(index), depth + 1))
        return result

    def read(self):
        desktop = self.api.hold(self.api.lib.atspi_get_desktop(0))
        if not desktop:
            raise Gap("ATSPI_DESKTOP_UNAVAILABLE")
        dialogs, applications = [], 0
        for index, application in enumerate(self.api.children(desktop)):
            if self.owner(application) is None:
                continue
            applications += 1
            self.api.lib.atspi_accessible_clear_cache(application)
            dialogs.extend(self.dialogs(application, str(index)))
        if not applications:
            raise Gap("OWN_APPLICATION_NOT_EXPOSED_BY_ATSPI")
        assert_main(self.identity)
        return {"schemaVersion": 1, "identity": self.identity, "treeRead": True, "processes": sorted(self.processes.values(), key=lambda value: value["pid"]), "dialogs": dialogs}


def owns_snapshot_pid(pid, snapshot, identity):
    processes = {item["pid"]: item for item in snapshot["processes"]}
    if len(processes) != len(snapshot["processes"]):
        return False
    main = processes.get(identity["pid"], {})
    if any(main.get(key) != value for key, value in identity.items()):
        return False
    seen = set()
    while pid != identity["pid"]:
        item = processes.get(pid)
        if not item or pid in seen:
            return False
        seen.add(pid)
        if item["display"] != identity["display"] or not item["executable"].startswith(str(PurePosixPath(identity["executable"]).parent) + "/") or int(item["startTicks"]) < int(identity["startTicks"]):
            return False
        pid = item["parentPid"]
    return True


def match_button(dialog, rule):
    button = dialog["buttons"][0]
    if button["pid"] != dialog["pid"] or button["role"] != "push button" or normalized(button["name"]) != normalized(rule["button"]) or not all(button[key] for key in ("enabled", "sensitive", "showing")):
        raise Gap("BUTTON_OWNERSHIP_OR_STATE")
    if len(button["actions"]) != 1 or button["actions"][0].lower() not in ("click", "press", "activate"):
        raise Gap("BUTTON_ACTION_UNKNOWN")
    return {"status": "MATCHED", "dialogId": dialog["id"], "buttonId": button["id"]}


def match_snapshot(snapshot, identity, rule):
    if snapshot.get("schemaVersion") != 1 or snapshot.get("identity") != identity or snapshot.get("treeRead") is not True or not owns_snapshot_pid(identity["pid"], snapshot, identity):
        raise Gap("IDENTITY_OR_TREE_UNKNOWN")
    dialogs = snapshot["dialogs"]
    if not dialogs:
        return {"status": "NOT_OBSERVED"}
    if len(dialogs) != 1:
        raise Gap("AMBIGUOUS_DIALOGS")
    dialog = dialogs[0]
    if not owns_snapshot_pid(dialog["pid"], snapshot, identity) or dialog["role"] not in ("dialog", "alert") or not dialog["modal"] or not dialog["showing"]:
        raise Gap("DIALOG_OWNERSHIP_OR_STATE")
    if normalized(dialog["title"]) != normalized(rule["title"]) or normalized(dialog["message"]) != normalized(rule["message"]) or len(dialog["buttons"]) != 1:
        raise Gap("UNKNOWN_DIALOG_OR_BUTTONS")
    return match_button(dialog, rule)


def acknowledge(api, identity, rule, first, matched, result):
    reader = SnapshotReader(api, identity)
    verified = reader.read()
    target = match_snapshot(verified, identity, rule)
    if verified != first or target != matched:
        raise Gap("ACTION_TARGET_CHANGED")
    assert_main(identity)
    button_pid = verified["dialogs"][0]["buttons"][0]["pid"]
    if lineage(button_pid, identity) is None:
        raise Gap("ACTION_OWNER_CHANGED")
    action = reader.buttons.get(target["buttonId"])
    if not action:
        raise Gap("BUTTON_ACTION_UNKNOWN")
    result["verifiedSnapshot"] = verified
    # После этого вызова UNKNOWN никогда автоматически не повторяется.
    result["actionCount"] = 1
    if not api.call("atspi_action_do_action", action, 0):
        raise Gap("ACTION_FAILED_OR_OUTCOME_UNKNOWN")
    deadline = time.monotonic() + 2
    while time.monotonic() < deadline:
        after = SnapshotReader(api, identity).read()
        after_match = match_snapshot(after, identity, rule)
        if after_match["status"] == "NOT_OBSERVED":
            result.update(status="ACKNOWLEDGED", afterSnapshot=after)
            return
        time.sleep(0.1)
    raise Gap("NOTICE_DISMISS_NOT_CONFIRMED")


def run(args, result):
    rule = read_policy(args.policy)
    if args.mode == "match":
        identity, snapshot = json.loads(args.identity_json), json.loads(args.snapshot_json)
        validate_identity(identity)
        result.update(match_snapshot(snapshot, identity, rule), snapshot=snapshot)
        return
    api = Atspi()
    try:
        if args.mode == "probe":
            result.update(status="READY", scope="CAPABILITY_ONLY; registry/tree/action NOT_RUN")
            return
        identity = json.loads(args.identity_json)
        validate_identity(identity)
        assert_main(identity)
        os.environ["DISPLAY"] = identity["display"]
        api.initialize()
        first = SnapshotReader(api, identity).read()
        matched = match_snapshot(first, identity, rule)
        result.update(matched, snapshot=first)
        if args.mode == "acknowledge" and matched["status"] == "MATCHED":
            acknowledge(api, identity, rule, first, matched, result)
    finally:
        api.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--mode", choices=("probe", "snapshot", "acknowledge", "match"), default="probe")
    parser.add_argument("--policy", default=str(Path(__file__).resolve().parents[2] / "configs/known-ui-notices.json"))
    parser.add_argument("--identity-json")
    parser.add_argument("--snapshot-json")
    args = parser.parse_args()
    result = {"schemaVersion": 1, "status": "TESTABILITY_GAP", "actionCount": 0}
    try:
        if sys.platform != "linux" and args.mode != "match":
            raise Gap("LINUX_REQUIRED")
        run(args, result)
    except Exception as error:
        result.update(status="TESTABILITY_GAP", reason=type(error).__name__ + ": " + str(error))
    print(json.dumps(result, ensure_ascii=False))


if __name__ == "__main__":
    main()
