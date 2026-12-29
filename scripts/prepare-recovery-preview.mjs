// Build-time canary on the already-approved OAuth origin. Never bypasses authentication.
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

export function recoveryPublication(html, setting='') {
  if (!['','false','true'].includes(setting)) throw new Error('Invalid RECOVERY_PREVIEW_ONLY');
  if (!/const APP_VERSION = (230|231|232|233|234|235|236|237|238|239|240|241|242|243|244|245|246|247|248|249|250|251|252|253|254|255|256|257|258|259|260|261|262|263|264|265|266|267|268|269|270|271|272|273|274|275|276|277|278|279|280|281|282|283|284|285|286|287|288|289|290|291|292|293|294|295|296|297|298|299|300|301|302|303|304|305|306|307|308|309|310|311|312|313|314|315|316|317|318|319|320|321|322|323|324|325|326|327|328|329|330|331|332|333|334|335|336|337|338|339|340|341|342|343|344|345|346|347|348|349|350|351|352|353|354|355|356|357|358|359|360|361|362|363|364|365|366|367|368|369|370|371|372|373|374|375|376|377|378|379|380|381|382|383|384|385|386|387|388|389|390|391|392|393|394|395|396|397|398|399|400|401|402|403|404|405|406|407|408|409|410|411|412|413|414|415|416);/.test(html) || (html.match(/window\.NAGA_MAINTENANCE_MODE = false;/g)||[]).length!==1) {
    throw new Error('Expected the reviewed V230-V416 source');
  }
  return setting==='true'
    ? {main:html.replace('window.NAGA_MAINTENANCE_MODE = false;','window.NAGA_MAINTENANCE_MODE = true;'),preview:html}
    : {main:html,preview:null};
}

if (process.argv[1] && path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const publicDirectory=new URL('../public/',import.meta.url);
  const file=new URL('index.html',publicDirectory);
  const {main,preview}=recoveryPublication(await fs.readFile(file,'utf8'),process.env.RECOVERY_PREVIEW_ONLY||'');
  if (preview) {
    await fs.writeFile(new URL('recovery-check-v230.html',publicDirectory),preview);
    await fs.writeFile(file,main);
  }
  console.log(preview?'V230 canary prepared; ordinary URL retains maintenance':'V230 ordinary publication; no canary generated');
}
