window.ModirServiceContacts={view:async function(el){
if(!S.me?.is_admin)throw Error('دسترسی فقط برای مدیر ساختمان');
const api=(action,id=null,data={})=>T('app_admin_service_contacts',{p_action:action,p_id:id,p_data:data});
const normalize=s=>String(s||'').replace(/[۰-۹]/g,c=>'۰۱۲۳۴۵۶۷۸۹'.indexOf(c)).replace(/[٠-٩]/g,c=>'٠١٢٣٤٥٦٧٨٩'.indexOf(c)).replace(/[\s()-]/g,'');
const draw=async()=>{
const rows=await api('list');if(!Array.isArray(rows))throw Error('دریافت مخاطبان ناموفق بود');
el.innerHTML='<h1>خدمات ساختمان</h1><div class="card"><button class="btn sf" id="svc-add">+ افزودن خدمات</button></div><div id="svc-form"></div><div id="svc-list"></div>';
const list=el.querySelector('#svc-list'),box=el.querySelector('#svc-form');
function form(r={}){
box.innerHTML='<form class="card grid"><h2>ثبت / ویرایش خدمات</h2>'+[['name','نام شخص یا شرکت',true],['service_type','نوع خدمات',true],['phone','شماره تلفن اصلی',true],['phone2','شماره تلفن دوم',false]].map(([k,l,req])=>'<label class="f">'+l+'<input name="'+k+'" '+(req?'required':'')+'></label>').join('')+['notes','history'].map((k,i)=>'<label class="f">'+(i?'سوابق همکاری':'توضیحات')+'<textarea name="'+k+'"></textarea></label>').join('')+'<label><input type="checkbox" name="active"> فعال</label><p class="sub" role="alert"></p><button class="btn sf">ذخیره</button><button type="button" class="btn lt cancel">انصراف</button></form>';
const f=box.querySelector('form');Object.entries(r).forEach(([k,v])=>{if(f.elements[k])f.elements[k].value=v??''});f.elements.active.checked=r.active??true;f.elements.phone.type=f.elements.phone2.type='tel';box.querySelector('.cancel').onclick=()=>box.innerHTML='';
f.onsubmit=async e=>{e.preventDefault();const data=Object.fromEntries(new FormData(f));data.active=f.elements.active.checked;data.phone=normalize(data.phone);data.phone2=normalize(data.phone2);if(!/^\+?\d{7,15}$/.test(data.phone)||(data.phone2&&!/^\+?\d{7,15}$/.test(data.phone2))){f.querySelector('[role=alert]').textContent='شماره تلفن معتبر نیست';return}const b=f.querySelector('button');b.disabled=true;try{await api('save',r.id||null,data);await draw()}catch(err){f.querySelector('[role=alert]').textContent=err.message||'خطا در ذخیره';b.disabled=false}};
}
el.querySelector('#svc-add').onclick=()=>form();
if(!rows.length){list.innerHTML='<p class="sub">هنوز خدماتی ثبت نشده است.</p>';return}
rows.forEach(r=>{const card=document.createElement('div');card.className='card grid';card.innerHTML='<h2>'+esc(r.name)+'</h2><p>'+esc(r.service_type)+' · '+(r.active?'فعال':'غیرفعال')+'</p>'+[r.phone,r.phone2].filter(Boolean).map(p=>'<div dir="ltr">'+esc(p)+' <a href="tel:'+esc(p)+'">تماس</a> · <a href="sms:'+esc(p)+'">پیامک</a></div>').join('')+(r.social_url?'<a target="_blank" rel="noopener noreferrer" href="'+esc(r.social_url)+'">'+esc(({eitaa:'ایتا',bale:'بله',whatsapp:'واتساپ',telegram:'تلگرام'})[r.social_network]||'پیام در شبکه اجتماعی')+'</a>':'')+(r.notes?'<p>توضیحات: '+esc(r.notes)+'</p>':'')+(r.history?'<p>سوابق همکاری: '+esc(r.history)+'</p>':'')+'<div><button class="btn lt edit">ویرایش</button> <button class="btn lt del">حذف</button></div>';card.querySelector('.edit').onclick=()=>form(r);card.querySelector('.del').onclick=async()=>{if(!confirm('این مخاطب حذف شود؟'))return;try{await api('delete',r.id);await draw()}catch(e){alert(e.message)}};list.append(card)});
};await draw();
}};