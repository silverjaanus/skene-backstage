// Ühine kujundus, skene.info brändi järgi (paber, tint, telliskivi, Anton). Lisatakse lehele inline'ina,
// et esimene vaade tuleks ühe päringuga.
export const CSS = `
@font-face{font-family:"Anton";font-style:normal;font-weight:400;font-display:swap;src:url(/static/fonts/anton-latin.woff2) format("woff2");unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD}
@font-face{font-family:"Anton";font-style:normal;font-weight:400;font-display:swap;src:url(/static/fonts/anton-latin-ext.woff2) format("woff2");unicode-range:U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF}
:root{--paber:#F3F0E7;--tint:#1A1A1A;--hall:#5A564C;--joon:#8F8A7C;--accent:#93392C;--bri:#D96A52;--hdrmuted:#A6A192;--sinep:#A8811F;--paatina:#2C5B54;
--sans:"Helvetica Neue",Helvetica,Arial,ui-sans-serif,sans-serif;--mono:ui-monospace,"SF Mono",Consolas,Menlo,monospace;--disp:"Anton",Impact,"Arial Narrow",sans-serif}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--paber);color:var(--tint);font:17px/1.55 var(--sans)}
a{color:inherit}
a:focus-visible,button:focus-visible{outline:3px solid var(--bri);outline-offset:2px}
.wrap{max-width:1040px;margin:0 auto;padding:0 18px}
.top{background:var(--tint);color:var(--paber)}
.top .wrap{display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:56px}
.top img{display:block;width:40px;height:40px}
.top .prod{font:13px/1 var(--mono);letter-spacing:.08em;text-transform:uppercase;color:var(--hdrmuted);text-decoration:none}
.top .prod:hover{color:var(--paber)}
.hero{background:var(--tint)}
.hero img{display:block;width:100%;height:auto;max-height:72vh;object-fit:cover;aspect-ratio:3/2;margin:0 auto;max-width:1040px}
.head{padding:22px 0 8px;border-bottom:3px solid var(--tint)}
h1,h2{font-family:var(--disp);font-weight:400;letter-spacing:.01em;margin:0}
h1{font-size:clamp(3.2rem,15vw,7.5rem);line-height:.95}
.tag{margin:10px 0 6px;font:14px/1.4 var(--mono);letter-spacing:.06em;text-transform:uppercase;color:var(--hall)}
section{padding:26px 0 6px}
h2{font-size:1.9rem;line-height:1;text-transform:uppercase;margin-bottom:14px}
.links{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.links a{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:52px;padding:12px 14px;border:2px solid var(--tint);text-decoration:none;font-weight:700;background:var(--paber)}
.links a::after{content:"↗";font-weight:400;color:var(--hall)}
.links a:hover{background:var(--tint);color:var(--paber)}
.links a:hover::after{color:var(--bri)}
.gigs{list-style:none;margin:0;padding:0;border-top:1px solid var(--joon)}
.gig{display:grid;grid-template-columns:64px 1fr;gap:14px;padding:14px 0;border-bottom:1px solid var(--joon)}
.date{text-align:center;border:2px solid var(--tint);padding:4px 0;align-self:start}
.date b{display:block;font:400 1.9rem/1 var(--disp)}
.date span{display:block;font:12px/1.4 var(--mono);text-transform:uppercase}
.gig h3{margin:0 0 2px;font-size:1.05rem}
.gig p{margin:0;color:var(--hall)}
.acts{margin-top:6px !important;display:flex;gap:14px;flex-wrap:wrap}
.acts a{font-weight:700;color:var(--accent)}
.muted{color:var(--hall)}
.small{font:13px/1.5 var(--mono);color:var(--hall)}
.rel{display:grid;grid-template-columns:120px 1fr;gap:16px;align-items:start}
.rel img{width:120px;height:120px;object-fit:cover;display:block;background:#ddd}
.rel h3{margin:0 0 4px;font-size:1.1rem}
.rel p{margin:0 0 4px}
.bio p{max-width:62ch;margin:0 0 14px}
.foot{margin-top:40px;background:var(--tint);color:var(--hdrmuted);font:13px/1.6 var(--mono)}
.foot .wrap{padding-top:22px;padding-bottom:28px}
.foot a{color:var(--paber)}
.box{max-width:640px;padding:48px 0}
.box h1{font-size:clamp(2.6rem,11vw,5rem)}
.box p{font-size:1.1rem}
.cta{display:inline-block;margin-top:8px;padding:12px 18px;background:var(--tint);color:var(--paber);text-decoration:none;font-weight:700}
.cta:hover{background:var(--accent)}
.banner{background:var(--sinep,#A8811F);color:var(--tint);font:14px/1.4 var(--mono);padding:10px 0}
.banner .wrap{display:flex;gap:14px;flex-wrap:wrap;align-items:center;justify-content:space-between}
.banner a{font-weight:700}
.adm{padding:28px 0 10px}
.adm h1{font-size:clamp(2.4rem,9vw,4rem)}
.adm h2{font-size:1.5rem;margin-top:8px}
.card{border:2px solid var(--tint);padding:16px;margin:0 0 18px;background:#FBF9F3}
.field{display:block;margin:0 0 14px}
.field>span{display:block;font-weight:700;margin-bottom:4px}
.field .addr{display:flex;align-items:center;gap:8px}
.field .addr input{flex:1;min-width:0;font-weight:400}
.field small{display:block;color:var(--hall);font-size:13px;margin-top:3px}
.shipres{list-style:none;margin:4px 0 8px;padding:0;border:2px solid var(--tint);border-top:0;background:#fff}
.shipres li{border-top:1px solid #E2DED2}
.shipres li:first-child{border-top:0}
.shipres button{display:block;width:100%;text-align:left;font:inherit;font-size:15px;padding:10px 12px;background:#fff;color:var(--tint);border:0;cursor:pointer}
.shipres button:hover,.shipres button:focus{background:var(--paber)}
.shipres .none{padding:10px 12px;color:var(--hall);font-size:14px}
.shipchosen{margin:6px 0 10px;padding:10px 12px;border-left:4px solid var(--paatina,#2C5B54);background:#fff;font-weight:700}
.shipor{margin:4px 0}
input[type=text],input[type=email],input[type=url],input[type=search],textarea,select{width:100%;font:inherit;font-size:16px;padding:10px 12px;border:2px solid var(--tint);background:#fff;color:var(--tint);border-radius:0}
textarea{min-height:140px;resize:vertical}
input:focus,textarea:focus,select:focus{outline:3px solid var(--bri);outline-offset:1px}
button,.btn{font:inherit;font-weight:700;padding:11px 16px;border:2px solid var(--tint);background:var(--tint);color:var(--paber);cursor:pointer;text-decoration:none;display:inline-block;border-radius:0}
button.small{padding:6px 10px;font-size:14px;font-weight:700;color:var(--paber)}
button.ghost,.btn.ghost{background:transparent;color:var(--tint)}
button:hover,.btn:hover{background:var(--accent);border-color:var(--accent);color:var(--paber)}
.row{display:flex;gap:10px;flex-wrap:wrap;align-items:center}
.lrow{display:grid;grid-template-columns:1fr;gap:6px;padding:10px 0;border-bottom:1px solid var(--joon)}
.lrow .ctl{display:flex;gap:6px}
.lrow[hidden]{display:none}
.note{padding:10px 12px;border-left:4px solid var(--accent);background:#fff;margin:0 0 16px}
.note.ok{border-color:var(--paatina,#2C5B54)}
.warn{color:#A4161A;font-weight:700}
.shiptext[hidden]{display:none}
.hp{position:absolute;left:-10000px;width:1px;height:1px;overflow:hidden}
.footlinks{margin-bottom:6px}
.legal h2{margin-top:1.6em}
.legal ul,.legal ol{padding-left:1.2em}
.legal li{margin:.3em 0}
.thumb{display:block;max-width:100%;height:auto;max-height:220px;border:2px solid var(--tint);margin:6px 0}
.blist{list-style:none;padding:0;margin:0 0 18px}
.blist li{display:flex;justify-content:space-between;gap:10px;align-items:center;padding:12px 0;border-bottom:1px solid var(--joon);flex-wrap:wrap}
.tagst{font:12px/1 var(--mono);text-transform:uppercase;padding:4px 6px;border:1px solid var(--tint)}
[data-slug-status][data-ok="1"]{color:var(--paatina,#2C5B54)}
[data-slug-status][data-ok="0"]{color:var(--accent)}
.prods{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}
.prods a{display:flex;flex-direction:column;gap:4px;text-decoration:none}
.prods img,.noimg{display:block;width:100%;height:auto;aspect-ratio:1/1;object-fit:cover;background:#E4E0D4;border:2px solid var(--tint)}
.prods b{font-size:1rem}
.prods span{color:var(--hall);font:14px/1.3 var(--mono)}
.prods a:hover b{color:var(--accent)}
.pgrid{display:grid;grid-template-columns:1fr;gap:20px}
.pimg{display:block;width:100%;height:auto;border:2px solid var(--tint);margin:0 0 10px}
.noimg.big{aspect-ratio:1/1}
.price{font:400 2rem/1 var(--disp);margin:6px 0 14px}
@media (min-width:720px){
 .pgrid{grid-template-columns:1fr 1fr;align-items:start}
 .prods{grid-template-columns:repeat(3,minmax(0,1fr))}
 .lrow{grid-template-columns:1fr 2fr auto;align-items:center}

 body{font-size:18px}
 .links{grid-template-columns:repeat(3,minmax(0,1fr))}
 .rel{grid-template-columns:160px 1fr}.rel img{width:160px;height:160px}
}
@media (prefers-reduced-motion:no-preference){.links a,.cta{transition:background .15s,color .15s}}
`;
