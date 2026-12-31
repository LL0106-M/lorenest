// Physical, user-triggered motion. No timers or decorative autoplay loops.
export function setupCollectionWindow({openCollection,openNote,openChat}){
 const host=document.querySelector('.daily-card');if(!host)return null;
 host.classList.add('collection-window-host');
 const frame=document.createElement('section');frame.className='collection-window';frame.setAttribute('aria-label','互动收藏窗');
 const room=document.createElement('div');room.className='window-room';room.id='window-room';room.inert=true;
 const caption=document.createElement('p');caption.className='window-caption';caption.textContent='把喜欢的，慢慢收好。';
 function object(label,kind,icon,action){const b=document.createElement('button');b.type='button';b.className='window-object '+kind;const img=document.createElement('img');img.src=icon;img.alt='';const name=document.createElement('span');name.textContent=label;b.append(img,name);b.onclick=action;return b;}
 const collection=object('重读一篇','window-book','/assets/lorenest-reading.webp',()=>openCollection());
 const note=object('留个想法','window-envelope','/assets/note-pencil.svg',()=>openNote());
 const ori=object('和 Ori 聊聊','window-orbit','/assets/chat-circle.svg',()=>openChat());
 const shelf=document.createElement('div');shelf.className='window-shelf';shelf.append(collection,note,ori);room.append(caption,shelf);
 const blinds=document.createElement('div');blinds.className='window-blinds';blinds.setAttribute('aria-hidden','true');
 for(let i=0;i<10;i++){const slat=document.createElement('i');slat.className='window-slat';slat.style.setProperty('--slat',String(i));slat.style.backgroundPosition=`center ${i*100/9}%`;blinds.append(slat);}
 const toggle=document.createElement('button');toggle.type='button';toggle.className='window-cord';toggle.setAttribute('aria-expanded','false');toggle.setAttribute('aria-controls','window-room');toggle.setAttribute('aria-label','拉开收藏窗');
 const tip=document.createElement('span');tip.className='window-cord-tip';tip.textContent='轻点拉开';toggle.append(tip);
 let opened=false;
 toggle.onclick=()=>{opened=!opened;frame.classList.toggle('is-open',opened);toggle.setAttribute('aria-expanded',String(opened));toggle.setAttribute('aria-label',opened?'合上收藏窗':'拉开收藏窗');tip.textContent=opened?'轻点合上':'轻点拉开';room.inert=!opened;};
 frame.append(room,blinds,toggle);host.append(frame);
 return {update(items){collection.querySelector('span').textContent=items.length?'重读一篇':'收下第一篇';collection.setAttribute('aria-label',items.length?'重读最近一篇收藏':'添加第一篇收藏');}};
}
export function animatePaper(node){
 if(!node||globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches||!node.animate)return;
 node.animate([{opacity:0,transform:'translateY(-24px) rotate(-3deg)',clipPath:'inset(0 0 100% 0)'},{opacity:1,transform:'translateY(3px) rotate(1deg)',clipPath:'inset(0)'},{opacity:1,transform:'translateY(0) rotate(0)',clipPath:'inset(0)'}],{duration:650,easing:'cubic-bezier(.2,.75,.25,1)'});
}
