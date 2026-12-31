import ts from 'typescript';

function bannedModule(value: string): boolean {
  return /^(?:@oai\/|@openai\/codex(?:\/|$)|@opencode-ai\/)/.test(value);
}
function importsAgentModule(node: ts.Node): boolean {
  return (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && Boolean(node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier) && bannedModule(node.moduleSpecifier.text));
}
function launchesAgent(name: string, first: ts.Expression | undefined): boolean {
  if (!first || !ts.isStringLiteral(first)) return false;
  if ((name === 'import' || name === 'require') && bannedModule(first.text)) return true;
  return /(?:spawn|exec|runSubprocess)/i.test(name) && /^(?:codex|opencode)(?:\.exe|\.cmd)?$/.test(first.text);
}
/** Статический guard прямых runtime зависимостей. Не заменяет исполнение и аудит dynamic code. */
export function executorDependencies(file: string, text: string): Array<{ line: number; reason: string }> {
  const ast = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true), found: Array<{ line: number; reason: string }> = [];
  const add = (node: ts.Node, reason: string) => found.push({ line: ast.getLineAndCharacterOfPosition(node.getStart(ast)).line + 1, reason });
  const visit = (node: ts.Node): void => {
    if (importsAgentModule(node)) add(node, 'AGENT_MODULE');
    if (ts.isIdentifier(node) && node.text === 'nodeRepl') add(node, 'AGENT_GLOBAL');
    if (ts.isCallExpression(node)) {
      const name = node.expression.getText(ast);
      if (launchesAgent(name, node.arguments[0])) add(node, 'AGENT_LAUNCH');
      if (/^mcp__/.test(name)) add(node, 'AGENT_TOOL_CALL');
    }
    if (ts.isStringLiteral(node) && /(?:^|[\\/])\.(?:codex|opencode)[\\/]/.test(node.text)) add(node, 'AGENT_HOME_PATH');
    ts.forEachChild(node, visit);
  };
  visit(ast);
  return found;
}
