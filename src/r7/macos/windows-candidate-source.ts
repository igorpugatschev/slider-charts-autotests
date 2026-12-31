import path from "node:path";
import ts from "typescript";

type Edit = { start: number; end: number; text: string };

/** Позиционные AST-правки сохраняют исходные строки; prefix сдвигает их ровно на одну. */
export function transformWindowsCandidate(
  source: string, original: string, adapter: string, fixtures: string,
  relocatedModules: ReadonlyMap<string, string> = new Map()
): string {
  // Mac source paths остаются POSIX и при pure collection/unit на Windows.
  // Иначе path.resolve('/repo/...') добавляет drive host и ломает import remap.
  const filePath = original.startsWith("/") ? path.posix : path.win32.isAbsolute(original) ? path.win32 : path;
  const tree = ts.createSourceFile(original, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const edits: Edit[] = [];
  const replace = (node: ts.Node, text: string) => edits.push({ start: node.getStart(tree), end: node.end, text });
  const replaceCallee = (node: ts.Node, name: string) => {
    const start = node.getStart(tree);
    const scanner = ts.createScanner(ts.ScriptTarget.Latest, false, ts.LanguageVariant.Standard, source.slice(start, node.end));
    let first = true;
    for (let token = scanner.scan(); token !== ts.SyntaxKind.EndOfFileToken; token = scanner.scan()) {
      if (token >= ts.SyntaxKind.FirstTriviaToken && token <= ts.SyntaxKind.LastTriviaToken) continue;
      edits.push({ start: start + scanner.getTokenPos(), end: start + scanner.getTextPos(), text: first ? name : "" });
      first = false;
    }
  };
  function visit(node: ts.Node): void {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      const target = node.moduleSpecifier.text;
      if (target === "@playwright/test" && !node.importClause?.isTypeOnly &&
          node.importClause?.namedBindings && ts.isNamedImports(node.importClause.namedBindings) &&
          node.importClause.namedBindings.elements.some(item => !item.isTypeOnly && (item.propertyName ?? item.name).text === "test")) {
        replace(node.moduleSpecifier, JSON.stringify(filePath.resolve(filePath.dirname(adapter), "../../fixtures/macos-gui-fixtures.ts")));
      }
      if (target.startsWith(".")) {
        let resolved = filePath.resolve(filePath.dirname(original), target).replaceAll("\\", "/");
        if (resolved.endsWith(".js")) resolved = `${resolved.slice(0, -3)}.ts`;
        if (resolved.endsWith("/windows/r7-application.ts") || resolved.endsWith("/config/r7-options.ts")) resolved = adapter;
        else if (resolved.endsWith("/windows/process-backend.ts")) resolved = filePath.join(filePath.dirname(adapter), "candidate-process-backend.ts");
        else if (resolved.endsWith("/fixtures/r7-fixtures.ts")) resolved = fixtures;
        else if(resolved===filePath.resolve(filePath.dirname(adapter),"../slider/slider-diagram-driver.ts").replaceAll("\\", "/")&&
          !node.importClause?.isTypeOnly&&!node.importClause?.name&&node.importClause?.namedBindings&&ts.isNamedImports(node.importClause.namedBindings)&&
          node.importClause.namedBindings.elements.some(item=>!item.isTypeOnly&&(item.propertyName??item.name).text==="SliderDiagramDriver")) {
          resolved=filePath.join(filePath.dirname(adapter),"slider-diagram-driver.ts");
        }
        resolved = relocatedModules.get(resolved.replaceAll("\\", "/")) ?? resolved;
        replace(node.moduleSpecifier, JSON.stringify(resolved));
      }
    }
    if ((ts.isExportDeclaration(node) || ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword)) {
      const literal = ts.isExportDeclaration(node) ? node.moduleSpecifier : node.arguments[0];
      if (literal && ts.isStringLiteral(literal) && literal.text.startsWith(".")) {
        const resolved = filePath.resolve(filePath.dirname(original), literal.text).replace(/\.js$/, ".ts");
        replace(literal, JSON.stringify(relocatedModules.get(resolved.replaceAll("\\", "/")) ?? resolved));
      }
    }
    // Только точная Windows save-key последовательность; другие клавиши/assertions не меняются.
    if(ts.isForOfStatement(node)&&ts.isArrayLiteralExpression(node.expression)&&node.expression.elements.length===2&&
      node.expression.elements.every((item,index)=>ts.isStringLiteral(item)&&item.text===["keyDown","keyUp"][index])) {
      const statement=ts.isBlock(node.statement)&&node.statement.statements.length===1?node.statement.statements[0]:node.statement;
      if(statement&&ts.isExpressionStatement(statement)&&ts.isAwaitExpression(statement.expression)&&ts.isCallExpression(statement.expression.expression)) {
        const call=statement.expression.expression;
        const arg=call.arguments[1];
        if(ts.isPropertyAccessExpression(call.expression)&&call.expression.name.text==="call"&&call.arguments.length===2&&
          ts.isStringLiteral(call.arguments[0]!)&&call.arguments[0]!.text==="Input.dispatchKeyEvent"&&arg&&ts.isObjectLiteralExpression(arg)) {
          const props=new Map(arg.properties.filter(ts.isPropertyAssignment).map(prop=>[prop.name.getText(tree),prop.initializer.getText(tree).replace(/["']/g,"")]));
          if(props.get("key")==="s"&&props.get("code")==="KeyS"&&props.get("modifiers")==="2") {
            const original=source.slice(node.getStart(tree),node.end);
            replace(node,"await saveMacPresentation();"+"\n".repeat((original.match(/\n/g)??[]).length)); return;
          }
        }
      }
    }
    if (ts.isIdentifier(node) && node.text === "loadR7Options") replace(node, "loadMacCandidateOptions");
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
      const callee = node.expression;
      if(callee.name.text==="dispatchMouseContextClick"&&node.arguments.length===2&&
        /^(?:arrows-family-regression|bar-arrows-native|line-arrows-native)-release\.spec\.ts$/.test(filePath.basename(original))) {
        const originalCdp=callee.expression.getText(tree);
        replaceCallee(callee,"macPreselectedContextClick");
        const scanner=ts.createScanner(ts.ScriptTarget.Latest,true,ts.LanguageVariant.Standard,source);
        scanner.setTextPos(callee.end);
        if(scanner.scan()!==ts.SyntaxKind.OpenParenToken)throw new Error("MAC_CONTEXT_CALL_POSITION_UNKNOWN");
        edits.push({start:scanner.getTextPos(),end:scanner.getTextPos(),text:`${originalCdp}, `}); return;
      }
      if (callee.name.text === "savePresentation" && node.arguments.length === 0) {
        replaceCallee(callee, "saveMacPresentation");
        return;
      }
      if (ts.isIdentifier(callee.expression) && callee.expression.text === "test" && callee.name.text === "fail") {
        replaceCallee(callee, "recordWindowsExpectedFailure");
        const scanner = ts.createScanner(ts.ScriptTarget.Latest, true, ts.LanguageVariant.Standard, source);
        scanner.setTextPos(callee.end);
        if (scanner.scan() !== ts.SyntaxKind.OpenParenToken) throw new Error("WINDOWS_FAIL_CALL_POSITION_UNKNOWN");
        edits.push({ start: scanner.getTextPos(), end: scanner.getTextPos(), text: node.arguments.length ? "test.info(), " : "test.info(), true" });
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(tree);
  let result = source;
  for (const edit of edits.sort((a, b) => b.start - a.start)) result = result.slice(0, edit.start) + edit.text + result.slice(edit.end);
  return `import { saveMacPresentation, recordWindowsExpectedFailure, macPreselectedContextClick } from ${JSON.stringify(adapter)};\n${result}`;
}
