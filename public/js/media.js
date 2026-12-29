'use strict';
const $=id=>document.getElementById(id);
$('file').onchange=async()=>{
  try{
    const img=await createImageBitmap($('file').files[0]);
    const scale=Math.min(1,1600/Math.max(img.width,img.height)), c=$('view');
    c.width=Math.round(img.width*scale); c.height=Math.round(img.height*scale);
    const x=c.getContext('2d'); x.drawImage(img,0,0,c.width,c.height);
    const d=x.getImageData(0,0,c.width,c.height), p=d.data, hist=new Array(256).fill(0);
    for(let i=0;i<p.length;i+=4)hist[Math.round((p[i]+p[i+1]+p[i+2])/3)]++;
    const edge=share=>{let n=0;for(let v=0;v<256;v++){n+=hist[v];if(n>=share*c.width*c.height)return v;}return 255;};
    const low=edge(.01), span=Math.max(64,edge(.99)-low);
    for(let i=0;i<p.length;i+=4)for(let k=0;k<3;k++)p[i+k]=(p[i+k]-low)*255/span;
    x.putImageData(d,0,0);
    $('save').href=c.toDataURL('image/jpeg',.9); $('save').hidden=false; $('msg').textContent='Done. Compare it with your item before using it.';
  }catch{$('msg').textContent='That file could not be read. Try a JPG or PNG photo.';}
};
