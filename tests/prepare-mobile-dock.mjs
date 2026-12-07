import { readFile, writeFile, unlink } from 'node:fs/promises';
import ts from 'typescript';
export async function prepareMobileDock(tag){
 const name=`.mobile-dock-${tag}-${process.pid}.mjs`;
 const file=new URL('../'+name,import.meta.url);
 const code=ts.transpileModule(await readFile('src/components/mobile/MobileDock.tsx','utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;
 await writeFile(file,code);
 return {specifier:'./'+name,cleanup:()=>unlink(file)};
}
