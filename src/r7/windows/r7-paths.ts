import path from "node:path";

export function isR7Executable(executable: string): boolean {
  return ["desktopeditors.exe", "editors.exe"].includes(
    path.win32.basename(executable).toLowerCase()
  );
}
