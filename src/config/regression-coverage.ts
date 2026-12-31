import {readFile} from 'node:fs/promises';

const fields=['caseId','platform','product','sourceHost','targetHost','build'];
function key(row:Record<string,unknown>) {
  const values=fields.map(field=>row[field]);
  if(!values.every(value=>typeof value==='string'&&value.trim()))throw Error('INVALID_PROFILE');
  return JSON.stringify(values);
}

export async function expectedProfiles(file:string) {
  const rows=JSON.parse(await readFile(file,'utf8'));
  if(!Array.isArray(rows)||!rows.length)throw Error('EMPTY_MATRIX');
  const expected=new Set(rows.map(key));
  if(expected.size!==rows.length)throw Error('DUPLICATE_PROFILE');
  return expected;
}

export function coverageGaps(expected:ReadonlySet<string>,rows:unknown) {
  const missing=new Set(expected),issues:string[]=[];
  if(!Array.isArray(rows))return ['MISSING_COVERAGE'];
  for(const row of rows) {
    try {
      const id=key(row);
      if(row.status!=='PASS'||!missing.delete(id))issues.push(`UNCONFIRMED: ${id}`);
    } catch { issues.push('INVALID_PROFILE'); }
  }
  return issues.concat([...missing].map(id=>`MISSING: ${id}`));
}
