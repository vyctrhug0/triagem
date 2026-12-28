import asyncio, json, pathlib
from playwright.async_api import async_playwright
MOCK = r"""
(()=>{const cols=['#8a5a3c','#3c6e8a','#6b8a3c','#8a3c5e','#c08a3a','#4a4a7a'];
const ss=window.sessionStorage;let st=ss.getItem('st')||'';window.__p='full';window.__answer=true;window.__calls=[];
let G=[];const D=Date.UTC(2026,11,20);const add=(k,n,b,p,s,d=0)=>G.push([k,n,b,p,s,D-G.length*7e7,d]);
for(let i=1;i<=260;i++)add('i'+i,'2026_'+i+'.jpg','Camera','DCIM/Camera/',3e6+i*1000);
for(let i=301;i<=340;i++)add('i'+i,'IMG-WA'+i+'.jpg','WhatsApp Images','Android/media/com.whatsapp/WhatsApp/Media/WhatsApp Images/',2e5+i);
for(let i=401;i<=420;i++)add('i'+i,'Screenshot_'+i+'.png','Screenshots','DCIM/Screenshots/',9e5+i);
add('v501','obra.mp4','Camera','DCIM/Camera/',4.2e8,95000);add('v502','<img src=x onerror=window.XSS=1>.mp4','<b>x</b>','Movies/',9e7,12000);
let T=new Set();window.__G=()=>G;window.__T=T;window.__set=g=>G=g;
const later=f=>setTimeout(f,15);
window.Android={perm:()=>__p,askPerm(){__p='full';later(()=>onPerm())},openSettings(){},scan(){later(()=>onScan(''))},takeScan:()=>JSON.stringify(G.filter(r=>!T.has(r[0]))),
thumb(k,s,t){later(()=>{const c=document.createElement('canvas');const n=+k.slice(1);c.width=s*.75;c.height=s;const x=c.getContext('2d');x.fillStyle=cols[n%6];x.fillRect(0,0,s,s);x.fillStyle='rgba(255,255,255,.25)';x.beginPath();x.moveTo(0,s);x.lineTo(s*.35,s*.45);x.lineTo(s*.75,s);x.fill();onThumb(t,c.toDataURL('image/jpeg'))})},
media(op,j){const ks=JSON.parse(j);__calls.push([op,ks]);later(()=>{const a=Array.isArray(__answer)?__answer.shift():__answer;if(a){ks.forEach(k=>op=='trash'?T.add(k):T.delete(k));if(op=='delete')G=G.filter(r=>!ks.includes(r[0]))}onMediaResult(a,'')})},
ready(){window.__ready=1},version:()=>'{"versao":'+(ss.getItem('ver')||2)+',"novidades":"Teste."}',checkNow(){},applyUpdate(){ss.setItem('ver',3);location.reload()},open:()=>true,load:()=>st,save(s){st=s;ss.setItem('st',s);return true}};})();
"""
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); c=await b.new_context(viewport=dict(width=384,height=780),device_scale_factor=2,has_touch=True)
        pg=await c.new_page(); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e))); pg.on('console',lambda m:errs.append(m.text) if m.type=='error' and 'favicon' not in m.location.get('url','') else None)
        await pg.add_init_script(MOCK); url='http://triagem.test/index.html'
        # origem http: em file:// o sessionStorage do Chrome some de vez em quando ao recarregar
        await c.route('http://triagem.test/**',lambda r:r.fulfill(path=pathlib.Path('app')/r.request.url.split('/')[-1]) if 'favicon' not in r.request.url else r.fulfill(status=204))
        await pg.goto(url); w=lambda:pg.wait_for_timeout(250); ev=pg.evaluate; shot=lambda n:pg.screenshot(path=f'test/{n}.png')
        ok=lambda n,v:print('OK  ' if v else 'FALHA',n)
        async def swipe(dx,dy):
            bx=await pg.locator('.ph').bounding_box(); x=bx['x']+bx['width']/2; y=bx['y']+bx['height']*.6
            await pg.mouse.move(x,y); await pg.mouse.down(); await pg.mouse.move(x+dx,y+dy,steps=4); return pg.mouse.up
        await w(); await pg.click('[data-v=cam]'); await w()
        u=await swipe(-150,0); await shot('deck'); await u(); await w()
        u=await swipe(30,0); await u(); await w(); ok('arrasto curto nao decide', len(await ev('Object.keys(S.queue)'))==1)
        u=await swipe(150,0); await u(); await w()
        u=await swipe(0,-180); await u(); await w(); await pg.fill('input[type=text]','Galpão Silva'); await shot('picker'); await pg.click('.new .btn'); await w()
        ok('apagar/manter/obra', await ev("!!S.queue.i1&&!!S.kept.i2&&!!S.tags.i3"))
        await pg.click('.acts [data-a=u]'); await pg.click('.acts [data-a=u]'); ok('desfazer 2x', await ev("!S.tags.i3&&!S.kept.i2&&scr.list[0].key=='i2'"))
        await pg.click('.acts .k'); await pg.click('.acts .o'); await pg.click('.list .row'); await w()
        for _ in range(8): await pg.click('.acts .d')
        await ev("onBack()"); await w(); await shot('home')
        ok('obra protegida fora de Tudo', await ev("!media.filter(m=>inCat(m,'todas')&&pend(m)).some(m=>m.key=='i3')"))
        await ev("S.queue.i3=[byKey.get('i3').name,byKey.get('i3').size];draw()")
        await pg.click('[data-a=rev]'); await w(); await shot('review'); ok('obra na fila e ignorada', await ev("queueList().length")==9)
        await pg.click('.cell >> nth=0'); await w(); await shot('view'); await pg.click('[data-a=act]'); await w(); ok('desistir na revisao', await ev("queueList().length")==8)
        await ev("__answer=false"); await pg.click('[data-a=go]'); await w(); ok('recusar no Android nao altera nada', await ev("queueList().length==8&&trashList().length==0&&__T.size==0"))
        await ev("__answer=true"); await pg.click('[data-a=go]'); await w(); ok('lixeira so com os marcados', await ev("__T.size==8&&!__T.has('i3')&&trashList().length==8"))
        await pg.click('[data-a=trash]'); await w(); await shot('trash'); await pg.click('.cell >> nth=0'); await pg.click('#view [data-a=act]'); await w(); ok('recuperar uma', await ev("__T.size==7&&trashList().length==7"))
        await pg.click('[data-a=del]'); await w(); await pg.click('.sheet .alt'); ok('cancelar apagar de vez', await ev("__calls.every(c=>c[0]!='delete')"))
        await pg.click('.foot [data-a=del]'); await pg.click('.sheet .del'); await w(); ok('apagar de vez', await ev("trashList().length==0&&scr.name=='home'"))
        # lotes: 1100 itens, terceiro lote recusado
        await ev("""(()=>{const g=__G();for(let i=1000;i<2100;i++)g.push(['i'+i,'L'+i,'x','Download/',1000+i,1e12+i,0]);scan()})()"""); await w()
        await ev("media.filter(m=>m.name[0]=='L').forEach(m=>S.queue[m.key]=[m.name,m.size]);__answer=[true,true,false];__calls=[];run('trash',queueList().map(m=>m.key))"); await w(); await w()
        ok('lotes de 500 e recusa parcial', await ev("__calls.map(c=>c[1].length).join()=='500,500,100'&&trashList().length==1000&&queueList().length==100"))
        # android renumera: outra foto assume a chave de uma marcada; a da obra troca de chave
        await ev("""(()=>{__T.clear();__set([['i2000','OUTRA.jpg','x','Download/',777,1e12,0],['i9003','2026_3.jpg','Camera','DCIM/Camera/',3003000,1e12,0]]);scan()})()"""); await w()
        ok('renumeracao: nao apaga foto trocada', await ev("queueList().length==0")); ok('renumeracao: obra segue protegida', await ev("obraList(S.obras[0].id).length==1"))
        await pg.wait_for_timeout(400); await pg.reload(); await w(); ok('escolhas persistem', await ev("S.obras.length==1&&!!S.tags.i3"))
        await pg.click('[data-v=zap]'); await w(); await ev("onUpdate(3,false,'')"); await w(); ok('atualizacao espera a triagem acabar', await ev("scr.name=='deck'&&VER.versao==2"))
        await ev("onBack()"); await w(); await w(); ok('atualiza no inicio e mantem escolhas', await ev("VER.versao==3&&!!S.tags.i3&&!$('#toast').hidden&&__ready==1")); await shot('update')
        n=await ev("(onUpdate(0,true,''),1)"); await w(); await w(); ok('procurar atualizacao sempre reabre a mais recente', await ev("!avisado&&!$('#toast').hidden&&$('#toast').textContent.includes('mais recente')&&!!S.tags.i3"))
        ok('sem repetir sozinho dentro de 1 hora', await ev("recarregar(false)===false"))
        await pg.click('[data-v=video]'); await w(); await shot('video'); await pg.click('.acts .k'); await w(); ok('nome malicioso inofensivo', not await ev("window.XSS"))
        await ev("onBack();onBack()"); await pg.click('[data-a=obra]'); await w(); await pg.click('[data-a=rm]'); await w(); await pg.click('.sheet .del'); await w(); ok('remover obra', await ev("S.obras.length==0&&__G().length>0"))
        await ev("Android.load=()=>'{quebrado';novo=false;blocked=false;loadState();var n=0;Android.save=()=>{n++;return true};flush()"); ok('estado corrompido nao e sobrescrito', await ev("blocked&&n==0"))
        await ev("scr={name:'perm',denied:true};draw()"); await shot('perm')
        print('erros:',errs); await b.close()
asyncio.run(main())
