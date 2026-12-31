/** Последовательная async очистка всех зарегистрированных ресурсов, без неявного Quit. */
export async function withResourceLifecycle<T>(body:()=>Promise<T>,cleanup:readonly (()=>void|Promise<void>)[],label='Ошибки выполнения и очистки ресурсов'):Promise<T>{
 let value:T|undefined,bodyFailed=false;const errors:unknown[]=[];
 try{value=await body();}catch(error){bodyFailed=true;errors.push(error);}finally{for(const release of cleanup){try{await release();}catch(error){errors.push(error);}}}
 if(errors.length>1)throw new AggregateError(errors,label,{cause:bodyFailed?errors[0]:undefined});
 if(errors.length===1)throw errors[0];return value as T;
}
