// FormaCerta · animações das páginas públicas (sem dependências).
{
  const parado=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const els=document.querySelectorAll('.surge');
  document.querySelectorAll('.passos,.recebe').forEach(g=>[...g.children].forEach((c,i)=>c.style.setProperty('--i',i)));
  if(!('IntersectionObserver' in window)||parado){els.forEach(e=>e.classList.add('vis'))}
  else{const io=new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting){e.target.classList.add('vis');io.unobserve(e.target)}}),{threshold:.12});els.forEach(e=>io.observe(e))}
  const barra=document.querySelector('.barra-rolagem');
  const vaz=document.querySelector('.banner .vazada');
  const ban=document.querySelector('.banner');
  if(ban){document.body.classList.add('no-topo');if('IntersectionObserver' in window)new IntersectionObserver(([e])=>document.body.classList.toggle('no-topo',e.isIntersecting),{threshold:.35}).observe(ban)}
  addEventListener('scroll',()=>{const h=document.documentElement;if(barra)barra.style.width=(h.scrollTop/Math.max(1,h.scrollHeight-h.clientHeight)*100)+'%';if(!parado&&vaz)vaz.style.translate='0 '+(h.scrollTop*.25)+'px'},{passive:true});
  const ws=[...document.querySelectorAll('.troca b')];let k=0;
  if(!parado&&ws.length>1)setInterval(()=>{const a=ws[k];a.classList.remove('on');a.classList.add('sai');k=(k+1)%ws.length;const b=ws[k];b.classList.remove('sai');b.classList.add('on');setTimeout(()=>a.classList.remove('sai'),500)},2000);
  document.querySelectorAll('.item,.passo').forEach(c=>c.addEventListener('pointermove',e=>{const r=c.getBoundingClientRect();c.style.setProperty('--x',(e.clientX-r.left)+'px');c.style.setProperty('--y',(e.clientY-r.top)+'px')}));
  // Vídeos do banner: pausa quando sai da tela e respeita quem pediu menos movimento.
  const vids=document.querySelectorAll('.parede video');
  if(parado)vids.forEach(v=>{v.removeAttribute('autoplay');v.pause()});
  else if(ban&&'IntersectionObserver' in window)new IntersectionObserver(([e])=>vids.forEach(v=>{if(e.isIntersecting){if(v.offsetParent)v.play().catch(()=>{})}else v.pause()})).observe(ban);
}
// Vídeos de seção (data-auto): tocam só quando aparecem na tela.
{
  const parado=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const vs=document.querySelectorAll('video[data-auto]');
  if(!parado&&'IntersectionObserver' in window){const io=new IntersectionObserver(es=>es.forEach(e=>{const v=e.target;if(e.isIntersecting){if(!v.src)v.src=v.dataset.auto;v.play().catch(()=>{})}else v.pause()}),{threshold:.25});vs.forEach(v=>io.observe(v))}
}
