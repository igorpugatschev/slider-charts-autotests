export interface CommandResult {
  code: number;
  stdout: string;
  stderr: string;
}

export interface Tunnel {
  localPort: number;
  close(): Promise<void>;
}

/**
 * Общий транспорт Linux-среды. Реализации: SSH (VM) и локальный bash (WSL
 * или раннер внутри гостя). Сценарии и драйвер от реализации не зависят.
 */
export interface LinuxHost {
  exec(command: string, options?: { timeoutMs?: number }): Promise<CommandResult>;
  copyTo(localPath: string, remotePath: string): Promise<void>;
  copyFrom(remotePath: string, localPath: string): Promise<void>;
}
