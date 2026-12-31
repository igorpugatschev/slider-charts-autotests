interface RecoveryInput {
  flag:boolean; mode:string; enabled:boolean; after?:{status:string;pids:number[]};
  isolationError:boolean; report:unknown;
}

function list(value:unknown): unknown[] {
  if (!Array.isArray(value)) throw Error('Неполный отчёт');
  return value;
}

function field(value:unknown, key:string) {
  if (!value || typeof value!=='object') throw Error('Неверный элемент отчёта');
  return (value as Record<string,unknown>)[key];
}

function visitSuite(suite:unknown): boolean {
  let failed=false;
  const nested=field(suite,'suites'), specs=field(suite,'specs');
  for (const child of nested===undefined ? [] : list(nested))
    if (visitSuite(child)) failed=true;
  for (const spec of specs===undefined ? [] : list(specs))
    for (const test of list(field(spec,'tests')))
      for (const result of list(field(test,'results')))
        if (['failed','timedOut'].some(status=>field(result,'status')===status)) failed=true;
  return failed;
}

export function candidateHangRecoveryEligible(input:RecoveryInput):boolean {
  const {after,report}=input;
  if (!input.flag || input.mode!=='execution' || !input.enabled || input.isolationError ||
      after?.status!=='blocked' || after.pids.length!==1 ||
      !Number.isSafeInteger(after.pids[0]) || after.pids[0]!<=0) return false;
  try {
    list(field(report,'errors'));
    // Проверяем и оставшиеся ветви после первого сбоя.
    return list(field(report,'suites')).map(visitSuite).includes(true);
  } catch { return false; }
}
