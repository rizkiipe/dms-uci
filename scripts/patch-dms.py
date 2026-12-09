#!/usr/bin/env python3
"""Patch DMS index.html: (1) TCODE/hari di tengah, (2) semua comment di Generate laporan, (3) PDF bulanan.
Pemakaian:  python3 patch_dms.py www/index.html      (file asli dicadangkan ke index.html.bak)"""
import sys, shutil

path = sys.argv[1] if len(sys.argv) > 1 else 'index.html'
s = open(path, encoding='utf-8').read()
if 'mpdfBtn' in s:
    sys.exit('Sudah pernah dipatch (tombol mpdfBtn ada). Tidak ada yang diubah.')

def once(old, new, name):
    global s
    if s.count(old) != 1:
        sys.exit('GAGAL di bagian "%s": potongan kode tidak ditemukan tepat 1 kali (ditemukan %d). File tidak diubah.' % (name, s.count(old)))
    s = s.replace(old, new)

# 1) CSS: TCODE dan header hari di tengah
once(".tc{display:flex;justify-content:space-between;gap:10px}.tc span:last-child{color:var(--mut)}",
 ".tc{display:flex;justify-content:center;align-items:baseline;gap:10px}.tc span:last-child{color:var(--mut)}\n"
 "#top th,#top td,#topP th,#topP td,#m1 th,#m1 td,#m2 th,#m2 td{text-align:center}\n"
 "#top th:first-child,#top td:first-child,#topP th:first-child,#topP td:first-child{text-align:left}", 'css-tengah')

# 2a) Laporan per mesin: semua catatan
once("list.slice(0, 2).forEach(function (e) {\n",
 "list.forEach(function (e, li) {\n                if (list.length > 1) { T('CATATAN ' + (li + 1) + ' DARI ' + list.length, bx0 + 4, yy + 16, '700 14px ' + FF, C.mut); yy += 26; }\n", 'laporan-semua-catatan')
once("            if (list.length > 2) { T('+' + (list.length - 2) + ' catatan lainnya', bx0 + 4, yy + 14, '500 16px ' + FF, C.mut); yy += 26; }\n",
 "", 'laporan-hapus-lainnya')

# 2b) Laporan per sterilizer (kolom ringkas): semua catatan
i = s.index("            var e = list[0];\n            var box = function (label, col, bg, text) {")
j = s.index("            if (list.length > 1) { T('+' + (list.length - 1) + ' catatan lainnya'")
k = s.index("\n", j) + 1
body = s[i:j].replace("            var e = list[0];\n", "")
body = "\n".join(("  " + ln if ln.strip() else ln) for ln in body.split("\n"))
s = (s[:i] + "            list.forEach(function (e, li) {\n"
     "              if (list.length > 1) { T('CATATAN ' + (li + 1) + ' DARI ' + list.length, x0 + 2, yy + 12, '700 12px ' + FF, C.mut); yy += 20; }\n"
     + body.rstrip() + "\n            });\n" + s[k:])

# 3a) Tombol di tampilan bulanan
once('<section id="mv" hidden style="display:grid;gap:16px">\n<section class="kpis" id="mk"></section>',
 '<section id="mv" hidden style="display:grid;gap:16px">\n'
 '<div class="rp-bar" style="margin:0"><button id="mpdfBtn" class="pri" type="button">📄 Generate laporan (PDF)</button>'
 '<span class="note">Laporan bulanan 1 halaman sesuai bulan, week, dan mesin/sterilizer yang dipilih: KPI, Top 5 unplanned downtime, trend performance, dan komposisi waktu per hari.</span></div>\n'
 '<section class="kpis" id="mk"></section>', 'tombol-bulanan')

# 3b) Simpan data bulanan untuk PDF (di dalam rm())
once("mch.forEach(c=>c.destroy());const gr=",
 "let _sp=null;try{_sp=one?spec(D,mc):null}catch(e){}\n"
 " const _per=(lo===hi?MN[lo]:MN[lo]+' - '+MN[hi])+' '+YEAR+(w1>wa||w2<wb?' (W'+w1+' - W'+w2+')':'');\n"
 " const _scope=one?'Mesin '+mc+(_sp?' ('+_sp.type+' '+_sp.size+' ml)':''):(SC.kind==='st'?'Sterilizer ':'Jenis ')+curGroup().name+' (Mesin '+ms.join(', ')+')';\n"
 " window.DMSM={all,T,n,perfM,W,multi:lo!==hi,tgt:curTarget(),periode:_per,scope:_scope,tag:(one?'M'+mc:(SC.kind==='st'?'ST-':'JN-')+curGroup().name.replace(/[^A-Za-z0-9]+/g,'-'))+'-'+(lo===hi?MN[lo]:MN[lo]+'-'+MN[hi])+'-'+YEAR};\n "
 "mch.forEach(c=>c.destroy());const gr=", 'data-bulanan')

# 3c) Kode PDF bulanan
CODE = r'''
/* Laporan bulanan (PDF): KPI, Top 5 unplanned, trend performance, komposisi waktu per hari */
(function(){
 const btn=$('#mpdfBtn');if(!btn)return;
 let pdfP=null;
 const loadScript=src=>new Promise((res,rej)=>{const e=document.createElement('script');e.src=src;e.onload=res;e.onerror=()=>rej(new Error('Gagal memuat library PDF (cek koneksi internet).'));document.head.appendChild(e)});
 const loadPdf=()=>{
  if(window.jspdf&&window.jspdf.jsPDF&&(new window.jspdf.jsPDF()).autoTable)return Promise.resolve();
  if(!pdfP)pdfP=loadScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js').then(()=>loadScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js')).catch(e=>{pdfP=null;throw e});
  return pdfP;
 };
 const CW=1800,CH=606;
 const bg={id:'bg',beforeDraw(c){const x=c.ctx;x.save();x.globalCompositeOperation='destination-over';x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.restore()}};
 function chartImg(type,labels,datasets,opt){
  const box=document.createElement('div');box.style.cssText='position:fixed;left:-99999px;top:0;width:'+CW+'px;height:'+CH+'px;pointer-events:none';
  const cv=document.createElement('canvas');cv.width=CW;cv.height=CH;box.appendChild(cv);document.body.appendChild(box);
  try{
   const f=n=>({size:n,family:'Roboto, Arial, sans-serif'}),gc='rgba(20,33,61,.15)',tc='#14213d';
   const sc=opt.scales||{};
   const ch=new Chart(cv,{type,data:{labels,datasets},plugins:[bg],options:{responsive:false,animation:false,devicePixelRatio:1,layout:{padding:{top:6,right:14,bottom:4,left:6}},
    plugins:{legend:{position:'top',labels:{font:f(26),color:tc,boxWidth:34,boxHeight:14,padding:22}}},
    scales:{x:Object.assign({grid:{color:gc},ticks:{font:f(22),color:tc,maxRotation:60,minRotation:0,autoSkip:true}},sc.x||{}),
            y:Object.assign({grid:{color:gc},ticks:{font:f(24),color:tc}},sc.y||{})}}});
   const url=cv.toDataURL('image/png');ch.destroy();return url;
  }finally{box.remove()}
 }
 const pf=v=>v==null||!isFinite(v)?null:+(v*100).toFixed(1);
 function make(){
  const M=window.DMSM;if(!M||!M.all||!M.all.length){alert('Belum ada data untuk periode ini.');return}
  const old=btn.textContent;btn.disabled=true;btn.textContent='Membuat PDF…';
  loadPdf().then(()=>{
   const doc=new window.jspdf.jsPDF({orientation:'portrait',unit:'mm',format:'a4'}),W=doc.internal.pageSize.getWidth(),H=doc.internal.pageSize.getHeight(),T=M.T,n=M.all.length;
   const BL=[11,42,94],COL={ok:[22,163,74],warn:[217,119,6],bad:[220,38,38]};
   const lbl=M.all.map(x=>dl(x.d));
   doc.setFillColor(BL[0],BL[1],BL[2]);doc.rect(0,0,W,24,'F');
   doc.setFont('helvetica','bold');doc.setFontSize(15);doc.setTextColor(255,255,255);doc.text('Laporan Bulanan - Daily Management System',10,11);
   doc.setFont('helvetica','normal');doc.setFontSize(9);doc.text(M.scope+'   |   '+M.periode,10,18);
   doc.setFontSize(8);doc.text('Ultrajaya Continuous Improvement (UCI)',W-10,11,{align:'right'});
   const lvl=perfLevel(M.perfM,M.tgt),pc=COL[lvl]||BL,dark=[20,33,61];
   const card=(x,y,w,h,label,val,sub,col)=>{
    doc.setDrawColor(200,208,224);doc.setFillColor(246,248,253);doc.roundedRect(x,y,w,h,2,2,'FD');
    doc.setFont('helvetica','bold');doc.setFontSize(8);doc.setTextColor(90,100,125);doc.text(label,x+3,y+6);
    doc.setFontSize(17);doc.setTextColor(col[0],col[1],col[2]);doc.text(val,x+3,y+16);
    doc.setFont('helvetica','normal');doc.setFontSize(6.5);doc.setTextColor(100,110,135);doc.text(doc.splitTextToSize(sub,w-6).slice(0,2),x+3,y+20.5);
   };
   const cw=(190-3*4)/4,ky=29,kh=26;
   card(10,ky,cw,kh,M.multi?'PERF / PERIODE':'PERF / MONTH',pct(M.perfM),'NPT '+hm(T.npt)+' ÷ Prod. Time '+hm(T.pt)+(M.tgt==null?'':' · Target KPI '+pct(M.tgt,0)),pc);
   card(10+(cw+4),ky,cw,kh,'PT / DAY',hm(T.pt/n,false),'rata-rata '+n+' hari',dark);
   card(10+2*(cw+4),ky,cw,kh,'NPT / DAY',hm(T.npt/n),'rata-rata net productive time',dark);
   card(10+3*(cw+4),ky,cw,kh,'PPIC VS ACT',pct(T.ppicV,0),n0(T.aLt)+' lt aktual dari '+n0(T.ppic)+' lt rencana',dark);
   const sec=(t,y)=>{doc.setFont('helvetica','bold');doc.setFontSize(10.5);doc.setTextColor(BL[0],BL[1],BL[2]);doc.text(t,10,y)};
   sec('Top 5 Unplanned Downtime',ky+kh+8);
   const top=topOf(T.by,c=>!EX.has(c)),tot=T.by.reduce((a,v,i)=>a+(EX.has(TC[i])?0:v),0);
   const body=top.length?top.map(([c,v],i)=>[String(i+1),{content:c,styles:{halign:'left',fontStyle:'bold'}},n0(v),hm(v/1440),pct(tot?v/tot:null,1)]):[[{content:'Tidak ada unplanned downtime pada periode ini.',colSpan:5,styles:{halign:'left',fontStyle:'italic',textColor:[130,130,130]}}]];
   doc.autoTable({head:[['#','TCODE','Menit','Jam','% dari unplanned']],body,startY:ky+kh+10.5,margin:{left:10,right:10},theme:'grid',
    styles:{fontSize:9,cellPadding:1.5,halign:'center',valign:'middle',lineColor:[200,208,224],lineWidth:.2},
    headStyles:{fillColor:[11,58,130],textColor:255,fontStyle:'bold',halign:'center'},
    columnStyles:{0:{cellWidth:14},1:{cellWidth:70},2:{cellWidth:34},3:{cellWidth:34},4:{cellWidth:38}}});
   let y=doc.lastAutoTable.finalY+4;
   doc.setFont('helvetica','normal');doc.setFontSize(7);doc.setTextColor(100,110,135);
   doc.text('Total unplanned downtime: '+n0(tot)+' menit ('+hm(tot/1440)+' jam). Unplanned = semua TCODE di luar '+[...EX].join(', ')+'.',10,y);
   y+=7;
   const need=h=>{if(y+h>H-14){doc.addPage();y=14}};
   const trend=[{label:'Performance',data:M.all.map(x=>pf(x.perf)),borderColor:'#0369a1',backgroundColor:'#0369a1',tension:.3,pointRadius:5,borderWidth:5},
                {label:'Plan PPIC vs Act',data:M.all.map(x=>pf(x.ppicV)),borderColor:'#059669',backgroundColor:'#059669',tension:.3,pointRadius:5,borderWidth:5}];
   if(M.tgt!=null)trend.push({label:'Target KPI '+pct(M.tgt,0),data:M.all.map(()=>pf(M.tgt)),borderColor:'#dc2626',backgroundColor:'#dc2626',borderDash:[16,10],pointRadius:0,borderWidth:4});
   need(70);sec('Trend Performance Harian',y);
   doc.addImage(chartImg('line',lbl,trend,{scales:{y:{ticks:{callback:v=>v+'%'}}}}),'PNG',10,y+2,190,64);y+=70;
   const comp=[['NPT','npt','#0d9488'],['Undoc. DT','und','#7c3aed'],['Unplanned DT','unp','#e11d48'],['Planned DT','pl','#d97706']].map(([nm,f,c])=>({label:nm,data:M.all.map(x=>+(x[f]*24).toFixed(2)),backgroundColor:c}));
   need(70);sec('Komposisi Waktu per Hari (jam)',y);
   doc.addImage(chartImg('bar',lbl,comp,{scales:{x:{stacked:true},y:{stacked:true}}}),'PNG',10,y+2,190,64);y+=70;
   const st=new Date().toLocaleString('id-ID',{day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'}),np=doc.internal.getNumberOfPages();
   for(let p=1;p<=np;p++){doc.setPage(p);doc.setFont('helvetica','normal');doc.setFontSize(8);doc.setTextColor(120,130,150);doc.text('Daily Management System - UCI  |  Dicetak: '+st,10,H-6);doc.text('Halaman '+p+' dari '+np,W-10,H-6,{align:'right'})}
   doc.save('laporan-bulanan-'+M.tag+'.pdf');
  }).catch(e=>{console.error(e);alert('⚠️ '+(e.message||e))}).then(()=>{btn.disabled=false;btn.textContent=old});
 }
 btn.onclick=make;
})();
'''
once("\nrender();\n</script><script type=\"text/plain\" id=\"dms-rep\">",
     "\nrender();\n" + CODE + "</script><script type=\"text/plain\" id=\"dms-rep\">", 'kode-pdf-bulanan')

shutil.copy(path, path + '.bak')
open(path, 'w', encoding='utf-8').write(s)
print('Berhasil. Cadangan asli: ' + path + '.bak')
