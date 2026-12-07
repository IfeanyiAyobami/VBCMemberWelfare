// Local rendered-component test loader. Uses existing TypeScript, no build dependency.
import {readFile} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import path from 'node:path';
import {pathToFileURL,fileURLToPath} from 'node:url';
import ts from 'typescript';
export async function resolve(specifier,context,next){
 if(specifier.endsWith('.css'))return {url:'data:text/javascript,export default {}',shortCircuit:true};
 if(specifier.startsWith('@/')||specifier.startsWith('.')){
  const base=specifier.startsWith('@/')?path.resolve('src',specifier.slice(2)):fileURLToPath(new URL(specifier,context.parentURL));
  for(const file of [base,base+'.ts',base+'.tsx',base+'.js'])if(existsSync(file))return {url:pathToFileURL(file).href,shortCircuit:true};
 }
 return next(specifier,context);
}
export async function load(url,context,next){
 if(/\.tsx?$/.test(url)){const source=await readFile(fileURLToPath(url),'utf8');return {format:'module',shortCircuit:true,source:ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText}}
 return next(url,context);
}
