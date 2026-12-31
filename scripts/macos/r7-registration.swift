import ApplicationServices
import AppKit
import Foundation

// Native-действия только для указанного принадлежащего тесту PID: регистрация, Save menu, quit.
guard (2...4).contains(CommandLine.arguments.count), let pid = Int32(CommandLine.arguments[1]), pid > 0 else {
    fputs("R7_PID_REQUIRED\n", stderr); exit(2)
}
let action = CommandLine.arguments.count >= 3 ? CommandLine.arguments[2] : "continue"
guard ["continue", "probe-continue", "save", "quit"].contains(action) else {
    fputs("R7_ACTION_UNKNOWN\n", stderr); exit(7)
}
guard (action == "save" && CommandLine.arguments.count == 4) || (action != "save" && CommandLine.arguments.count <= 3) else {
    fputs("R7_SAVE_EXPECTED_DOCUMENT_REQUIRED\n", stderr); exit(14)
}
guard AXIsProcessTrusted() else {
    fputs("AX_PERMISSION_REQUIRED: разрешите helper управление Р-7 в Универсальном доступе\n", stderr); exit(3)
}
func attribute(_ item: AXUIElement, _ name: CFString) -> CFTypeRef? {
    var value: CFTypeRef?
    guard AXUIElementCopyAttributeValue(item, name, &value) == .success else { return nil }
    return value
}
func elements(_ root: AXUIElement, _ depth: Int = 0) -> [AXUIElement] {
    guard depth < 10 else { return [] }
    let children = attribute(root, kAXChildrenAttribute as CFString) as? [AXUIElement] ?? []
    return [root] + children.flatMap { elements($0, depth + 1) }
}
// Открытый native CEF context menu блокирует штатный Quit; отменяется только AXMenu своего PID.
func cancelOpenMenus(_ app: AXUIElement) -> Int {
    let windows = attribute(app, kAXWindowsAttribute as CFString) as? [AXUIElement] ?? []
    var count = 0
    for item in windows.flatMap({ elements($0) }) {
        guard (attribute(item, kAXRoleAttribute as CFString) as? String) == (kAXMenuRole as String) else { continue }
        var actions: CFArray?
        guard AXUIElementCopyActionNames(item, &actions) == .success,
              (actions as? [String] ?? []).contains(kAXCancelAction as String) else { continue }
        if AXUIElementPerformAction(item, kAXCancelAction as CFString) == .success { count += 1 }
    }
    return count
}
let app = AXUIElementCreateApplication(pid)
if action == "quit" {
    let cancelledMenus = cancelOpenMenus(app)
    guard let application = NSRunningApplication(processIdentifier: pid), application.terminate() else {
        fputs("R7_QUIT_FAILED\n", stderr); exit(6)
    }
    let deadline = Date().addingTimeInterval(8)
    var discarded = false
    while Date() < deadline {
        if NSRunningApplication(processIdentifier: pid) == nil {
            print((discarded ? "quit-discarded-one-test-document" : "quit-completed") + "-menus-cancelled-\(cancelledMenus)"); exit(0)
        }
        let windows = attribute(app, kAXWindowsAttribute as CFString) as? [AXUIElement] ?? []
        for window in windows {
            let tree = elements(window)
            let text = tree.flatMap { element in
                [kAXValueAttribute, kAXTitleAttribute].compactMap { attribute(element, $0 as CFString) as? String }
            }.joined(separator: " ")
            // Только подтверждённый Mac dialog одного документа в принадлежащем тесту PID.
            guard text.contains("с неподтвержденными изменениями"),
                  text.contains("У Вас 1 документ Р7-Офис Профессиональный") else { continue }
            let buttons = tree.filter {
                (attribute($0, kAXRoleAttribute as CFString) as? String) == (kAXButtonRole as String) &&
                (attribute($0, kAXTitleAttribute as CFString) as? String) == "Отменить изменения"
            }
            guard !discarded, buttons.count == 1,
                  AXUIElementPerformAction(buttons[0], kAXPressAction as CFString) == .success else {
                fputs("R7_DISCARD_ONE_DOCUMENT_FAILED\n", stderr); exit(13)
            }
            discarded = true
        }
        Thread.sleep(forTimeInterval: 0.1)
    }
    print(discarded ? "quit-discarded-one-test-document" : "quit-requested"); exit(0)
}
if action == "save" {
    let expectedPath = CommandLine.arguments[3]
    let expectedURL = URL(fileURLWithPath: expectedPath).standardizedFileURL.resolvingSymlinksInPath()
    guard expectedPath.hasPrefix("/"), expectedURL.path == expectedPath,
          ["pptx", "xlsx"].contains(expectedURL.pathExtension.lowercased()),
          FileManager.default.fileExists(atPath: expectedPath) else {
        fputs("R7_SAVE_EXPECTED_DOCUMENT_INVALID\n", stderr); exit(15)
    }
    // AXDocument при наличии имеет приоритет: wrong/unknown metadata не заменяется title.
    func focusedDocumentProof() -> String? {
        guard let rawWindow = attribute(app, kAXFocusedWindowAttribute as CFString),
              CFGetTypeID(rawWindow) == AXUIElementGetTypeID() else { return nil }
        let window = rawWindow as! AXUIElement
        var rawDocument: CFTypeRef?
        let status = AXUIElementCopyAttributeValue(window, kAXDocumentAttribute as CFString, &rawDocument)
        if status == .success {
            let documentURL: URL?
            if let text = rawDocument as? String { documentURL = URL(string: text) }
            else { documentURL = rawDocument as? URL }
            guard let url = documentURL, url.isFileURL, (url.host ?? "").isEmpty || url.host == "localhost",
                  url.standardizedFileURL.resolvingSymlinksInPath().path == expectedPath else { return nil }
            return "AXDocument"
        }
        guard status == .attributeUnsupported || status == .noValue,
              let windows = attribute(app, kAXWindowsAttribute as CFString) as? [AXUIElement],
              windows.count == 1, CFEqual(windows[0], window),
              (attribute(window, kAXTitleAttribute as CFString) as? String) == expectedURL.lastPathComponent else { return nil }
        return "unique-window-exact-title"
    }
    _ = cancelOpenMenus(app)
    guard let application = NSRunningApplication(processIdentifier: pid), application.activate(options: []),
          let rawMenu = attribute(app, kAXMenuBarAttribute as CFString),
          CFGetTypeID(rawMenu) == AXUIElementGetTypeID() else {
        fputs("R7_NATIVE_MENU_UNAVAILABLE\n", stderr); exit(8)
    }
    let focusDeadline = Date().addingTimeInterval(2)
    var focusProof: String?
    while Date() < focusDeadline {
        focusProof = focusedDocumentProof()
        if focusProof != nil { break }
        Thread.sleep(forTimeInterval: 0.05)
    }
    guard focusProof != nil else {
        fputs("R7_SAVE_FOCUSED_DOCUMENT_MISMATCH\n", stderr); exit(16)
    }
    let menuBar = rawMenu as! AXUIElement
    guard let fileMenu = elements(menuBar).first(where: {
        (attribute($0, kAXRoleAttribute as CFString) as? String) == (kAXMenuBarItemRole as String) &&
        (attribute($0, kAXTitleAttribute as CFString) as? String) == "Файл"
    }), AXUIElementPerformAction(fileMenu, kAXPressAction as CFString) == .success else {
        fputs("R7_FILE_MENU_UNAVAILABLE\n", stderr); exit(9)
    }
    let until = Date().addingTimeInterval(2)
    while Date() < until {
        if let save = elements(fileMenu).first(where: {
            (attribute($0, kAXRoleAttribute as CFString) as? String) == (kAXMenuItemRole as String) &&
            (attribute($0, kAXTitleAttribute as CFString) as? String) == "Сохранить"
        }) {
            guard (attribute(save, kAXEnabledAttribute as CFString) as? Bool) == true else {
                fputs("R7_NATIVE_SAVE_DISABLED\n", stderr); exit(10)
            }
            let character = attribute(save, kAXMenuItemCmdCharAttribute as CFString) as? String ?? ""
            let modifiers = attribute(save, kAXMenuItemCmdModifiersAttribute as CFString) as? Int ?? -1
            guard focusedDocumentProof() != nil else {
                fputs("R7_SAVE_FOCUSED_DOCUMENT_CHANGED\n", stderr); exit(17)
            }
            guard AXUIElementPerformAction(save, kAXPressAction as CFString) == .success else {
                fputs("R7_NATIVE_SAVE_FAILED\n", stderr); exit(11)
            }
            let report: [String: Any] = ["action": "native-menu-save", "menu": "Файл → Сохранить",
                "enabled": true, "shortcutCharacter": character, "shortcutModifiers": modifiers,
                "keyboardExecuted": false, "expectedDocument": expectedURL.lastPathComponent,
                "focusedDocumentMatched": true, "focusProof": focusProof!]
            let data = try JSONSerialization.data(withJSONObject: report, options: [.sortedKeys])
            print(String(data: data, encoding: .utf8)!); exit(0)
        }
        Thread.sleep(forTimeInterval: 0.05)
    }
    fputs("R7_NATIVE_SAVE_ITEM_MISSING\n", stderr); exit(12)
}
let deadline = Date().addingTimeInterval(action == "probe-continue" ? 0.25 : 10)
while Date() < deadline {
    let windows = attribute(app, kAXWindowsAttribute as CFString) as? [AXUIElement] ?? []
    for window in windows {
        let tree = elements(window)
        let text = tree.compactMap { attribute($0, kAXValueAttribute as CFString) as? String }.joined(separator: " ")
        guard text.contains("Незарегистрированная версия приложения") else { continue }
        guard let button = tree.first(where: {
            (attribute($0, kAXRoleAttribute as CFString) as? String) == (kAXButtonRole as String) &&
            (attribute($0, kAXTitleAttribute as CFString) as? String) == "Продолжить"
        }) else { fputs("R7_CONTINUE_BUTTON_MISSING\n", stderr); exit(4) }
        guard AXUIElementPerformAction(button, kAXPressAction as CFString) == .success else {
            fputs("R7_CONTINUE_FAILED\n", stderr); exit(5)
        }
        print("registration-continued"); exit(0)
    }
    Thread.sleep(forTimeInterval: 0.2)
}
print("registration-dialog-not-observed")
