import assert from 'node:assert/strict';
import fs from 'node:fs';

// Called from the existing authenticated browser fixture. No password is saved
// or reset here: we inspect the real management/replacement dialogs only.
export async function runHomeCellAccountThemes(page, origin) {
  const saved = await page.evaluate(() => localStorage.getItem('hco-reference-theme'));
  const savedGlobal = await page.evaluate(() => document.documentElement.dataset.theme);
  const originalURL = page.url();
  const target = {
    id:'00000000-0000-4000-8000-000000000088',
    user_id:'00000000-0000-4000-8000-000000000099',
    role:'coordinator',area_id:null,cell_id:null,
    name:'Theme Fixture Leader',email:'theme@example.test',
    suspended:false,lastSignIn:null,
  };
  const handler = route => route.fulfill({json:{leaders:[target],churchAdmin:true,actorId:'11111111-1111-4111-8111-111111111111'}});
  await page.route('**/api/home-cell/leaders',handler);
  try {
    for (const classic of [false,true]) for (const theme of ['light','dark']) {
      await page.evaluate(theme => localStorage.setItem('hco-reference-theme',theme),theme);
      await page.setViewportSize({width:1440,height:1000});
      await page.goto(origin+(classic?'/home-cell/leaders?full=1':'/home-cell'));
      if(!classic) await page.locator('.cx-side').getByRole('button',{name:'Leaders & access',exact:true}).click();
      await page.getByRole('button',{name:'Manage Theme Fixture Leader',exact:true}).click();
      await page.getByRole('button',{name:'Security & access',exact:true}).click();
      await page.getByRole('button',{name:'Generate replacement password',exact:true}).click();
      await page.setViewportSize({width:390,height:844});
      // Intentionally put the Church Office into the OTHER theme.
      await page.evaluate(theme=>{document.documentElement.dataset.theme=theme==='dark'?'light':'dark'},theme);
      const dialog = page.locator('dialog.la-dialog[open]').last();
      const metrics = await dialog.evaluate(dialog => {
        const rgb = value => (value.match(/[\d.]+/g)||[]).slice(0,3).map(Number);
        const luminance = value => rgb(value).map(x=>{x/=255;return x<=.04045?x/12.92:((x+.055)/1.055)**2.4}).reduce((sum,x,i)=>sum+x*[.2126,.7152,.0722][i],0);
        const contrast = (a,b) => {const x=luminance(a),y=luminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)};
        const background = node => {for(let el=node;el;el=el.parentElement){const bg=getComputedStyle(el).backgroundColor;if(bg!=='transparent'&&bg!=='rgba(0, 0, 0, 0)')return bg}return 'rgb(255, 255, 255)'};
        const visible = el => {const r=el.getBoundingClientRect();return r.width>0&&r.height>0};
        const controls=[...dialog.querySelectorAll('button,input:not([type=checkbox]),select,textarea')].filter(el=>visible(el)&&!el.disabled);
        const text=[...dialog.querySelectorAll('h2,label,p,b,button,input:not([type=checkbox]),textarea,select')].filter(el=>visible(el)&&!el.disabled);
        return {
          bg:getComputedStyle(dialog).backgroundColor,
          head:getComputedStyle(dialog.querySelector('header')).backgroundColor,
          scheme:getComputedStyle(dialog).colorScheme,
          tokens:['--hc-ink','--hc-surface','--hc-muted','--hc-line'].map(k=>getComputedStyle(dialog).getPropertyValue(k).trim()),
          targets:controls.map(el=>el.getBoundingClientRect().height),
          contrast:text.map(el=>({text:(el.textContent||el.getAttribute('aria-label')||el.tagName).slice(0,60),ratio:contrast(getComputedStyle(el).color,background(el))})),
          overflow:dialog.scrollWidth>dialog.clientWidth+1,
        };
      });
      assert.equal(metrics.bg,metrics.head,'Dialog and sticky header share a surface');
      assert.equal(metrics.scheme,theme,'Home Cell preference owns the native form scheme');
      assert(metrics.tokens.every(Boolean),'Embedded tools inherit all Home Cell tokens');
      assert(metrics.targets.every(height=>height>=48),'Interactive targets stay at least 48px');
      assert(!metrics.overflow,'390px dialog has no sideways scrolling');
      for(const sample of metrics.contrast) assert(sample.ratio>=4.5,`${classic?'Classic':'Coordinator'} ${theme}: ${sample.text} has ${sample.ratio.toFixed(2)} contrast`);
      const directory=process.env.HCO_SCREENSHOT_DIR;
      if(directory){fs.mkdirSync(directory,{recursive:true});await page.screenshot({path:directory+`/password-${classic?'classic':'coordinator'}-${theme}-390.png`,animations:'disabled'})}
      console.log(`PASS Home Cell ${classic?'classic':'coordinator'} ${theme} password dialog: independent theme, AA text contrast, 48px targets and phone layout`);
      await page.getByRole('button',{name:'Close dialog',exact:true}).click();
    }
  } finally {
    await page.unroute('**/api/home-cell/leaders',handler);
    await page.evaluate(({saved,savedGlobal})=>{if(saved===null)localStorage.removeItem('hco-reference-theme');else localStorage.setItem('hco-reference-theme',saved);document.documentElement.dataset.theme=savedGlobal},{saved,savedGlobal});
    await page.setViewportSize({width:1440,height:1000});
    await page.goto(originalURL);
  }
}
