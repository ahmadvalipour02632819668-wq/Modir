(function (window) {
const { normalizeJalaliDigits, jalaliToGregorianDate, gregorianToJalaliDate, jalaliMonthDays } = window.ModirJalaliDate;

async function viewUnits(el) {
  const units = await T('app_get_units');
  el.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap"><div><h1>واحدها</h1><p class="sub">حساب‌های کاربری و تعیین وضعیت سکونت هر واحد</p></div><button class="btn sf" id="add-account-outside-unit">+ افزودن حساب</button></div>${(!units.length || units.some(u=>u.residency_issue)) ? `<div class="card" style="margin:14px 0;border-color:var(--danger);background:var(--bg)"><b style="color:var(--danger)">ثبت تراکنش‌ها تا تعیین تکلیف واحدهای زیر مسدود است.</b><p class="sub" style="margin:8px 0 0">${units.length ? 'تعداد واحدهای نیازمند تعیین تکلیف: '+fa(units.filter(u=>u.residency_issue).length) : 'ابتدا تعداد و مشخصات واحدهای ساختمان را ثبت کنید.'}</p>${units.length ? `<details style="margin-top:8px"><summary style="cursor:pointer;color:var(--accent)">مشاهده فهرست واحدها و علت مشکل</summary><div class="sub" style="margin-top:8px;max-height:220px;overflow:auto">${units.filter(u=>u.residency_issue).map(u=>'<div style="padding:5px 0;border-bottom:1px solid var(--line)">واحد '+fa(u.unit_no)+': '+esc(u.residency_issue)+'</div>').join('')}</div></details>` : ''}</div>` : '<div class="card" style="margin:14px 0;border-color:var(--accent)">وضعیت سکونت همه واحدها تأیید شده است؛ ثبت تراکنش‌ها فعال است.</div>'}<div class="grid g3">${units.map(u => { const activeAccs = u.accounts.filter(a => a.is_active !== false); const owners = activeAccs.filter(a => a.occupancy !== 'مستأجر'); const tenants = activeAccs.filter(a => a.occupancy === 'مستأجر'); const statusLabel = ({owner_occupied:'مالک ساکن',tenant_occupied:'مالک + مستأجر',vacant_confirmed:'واحد خالی',pending:'تعیین‌نشده'})[u.residency_status] || 'تعیین‌نشده'; return `<div class="card"><div style="display:flex;justify-content:space-between;margin-bottom:8px"><h2 style="margin:0">واحد ${fa(u.unit_no)}</h2><button class="btn lt sm" data-u="${u.unit_no}">مدیریت</button></div><div style="display:flex;gap:6px;margin-bottom:8px;flex-wrap:wrap"><span class="chip ${u.residency_issue?'no':'ok'}">${statusLabel}</span><span class="chip ex">${activeAccs.length} حساب فعال</span><span class="chip ex">${fa(u.persons || 0)} نفر</span>${u.has_parking ? '<span class="chip pd">پارکینگ</span>' : ''}</div>${owners.length ? `<div style="font-size:13px;margin-top:6px"><b>مالک:</b> ${owners.map(a => esc(a.full_name)).join(' و ')}</div>` : ''}${tenants.length ? `<div style="font-size:13px;margin-top:4px;color:var(--accent)"><b>مستأجر:</b> ${tenants.map(a => esc(a.full_name)).join(' و ')}</div>` : ''}</div>`; }).join('')}</div>`;
  $('#add-account-outside-unit').addEventListener('click', () => addAccountStandalone(units));
  // Delegate unit-card clicks to the units view; this also handles taps on nested card content.
  el.addEventListener('click', event => {
    const b = event.target instanceof Element ? event.target.closest('button[data-u]') : null;
    if (!b || !el.contains(b)) return;
    event.preventDefault();
    const u = units.find(x => Number(x.unit_no) === Number(b.dataset.u));
    if (!u) return;
    try { unitModal(u); }
    catch (error) {
      console.error('Could not open management unit details:', error);
      toast('باز کردن جزئیات واحد ناموفق بود: ' + (error?.message || 'خطای نامشخص'), true);
    }
  });
}

function addAccountStandalone(units) {
  const today = jalaliToday();
  const defaultDate = `${today.y}/${String(today.m).padStart(2,'0')}/${String(today.d).padStart(2,'0')}`;
  const m = window.ModirModal.open(`<h2>افزودن حساب جدید</h2><p class="sub">اطلاعات این فرم مطابق ضوابط ثبت‌نام کاربران است.</p>
    <form id="manager-add-account-form" class="grid g2">
      <label class="f">واحد<select name="unit_no" required><option value="">انتخاب واحد</option>${units.map(u=>`<option value="${u.unit_no}">واحد ${fa(u.unit_no)}</option>`).join('')}</select></label>
      <label class="f">نوع عضویت<select name="occupancy" required><option value="مالک ساکن">مالک ساکن</option><option value="مالک">مالک غیرساکن</option><option value="مستأجر">مستأجر</option></select></label>
      <label class="f">نام و نام خانوادگی<input name="full_name" required maxlength="150"></label>
      <label class="f">شماره موبایل<input name="phone" dir="ltr" required></label>
      <label class="f">ایمیل (اختیاری)<input name="email" type="email" dir="ltr"></label>
      <label class="f">نام کاربری<input name="username" dir="ltr" required pattern="[A-Za-z][A-Za-z0-9_]{2,31}" minlength="3" maxlength="32"></label>
      <label class="f">رمز اولیه<input name="password" type="password" inputmode="numeric" required pattern="[0-9]{4,8}" minlength="4" maxlength="8" autocomplete="new-password" autocorrect="off" autocapitalize="off" spellcheck="false"></label>
      <label class="f">متراژ واحد (مترمربع)<input name="area" type="number" min="1" step="0.01" required></label>
      <label class="f" id="manager-add-persons-wrap">تعداد نفرات<input name="persons" type="number" min="1" max="30"></label>
      <div>${jalaliDatePicker('تاریخ شروع','start_date_jalali',defaultDate)}<small class="sub" id="manager-add-date-label">تاریخ شروع پرداخت هزینه‌های ساختمان</small></div>
      <div style="grid-column:1/-1;display:flex;gap:8px;justify-content:flex-end"><button type="button" class="btn lt" data-close-modal>انصراف</button><button class="btn sf" type="submit">ایجاد حساب</button></div>
      <p id="manager-add-account-error" class="sub" style="grid-column:1/-1;color:var(--danger)"></p>
    </form>`);
  const form=$('#manager-add-account-form',m), occ=form.elements.occupancy, personsWrap=$('#manager-add-persons-wrap',m), dateLabel=$('#manager-add-date-label',m);
  const sync=()=>{const owner=occ.value==='مالک';personsWrap.classList.toggle('hidden',owner);form.elements.persons.required=!owner;if(owner)form.elements.persons.value='';dateLabel.textContent=owner?'تاریخ خرید ملک':occ.value==='مستأجر'?'تاریخ شروع قرارداد اجاره':'تاریخ شروع پرداخت هزینه‌های ساختمان';};
  occ.addEventListener('change',sync); sync();
  $('[data-close-modal]',m).addEventListener('click',()=>window.ModirModal.close(m));
  form.addEventListener('submit',async e=>{
    e.preventDefault();const d=new FormData(form),v=k=>String(d.get(k)||'').trim().replace(/[۰-۹]/g,x=>'۰۱۲۳۴۵۶۷۸۹'.indexOf(x)).replace(/[٠-٩]/g,x=>'٠١٢٣٤٥٦٧٨٩'.indexOf(x));
    const date=v('start_date_jalali');
    if(!/^[0-9]{4}\/(0[1-9]|1[0-2])\/(0[1-9]|[12][0-9]|3[01])$/.test(date)){ $('#manager-add-account-error',m).textContent='تاریخ را به صورت سال/ماه/روز شمسی وارد کنید.';return; }
    const btn=form.querySelector('button[type="submit"]');btn.disabled=true;btn.textContent='در حال ایجاد...';
    try{
      const result=await T('app_admin_create_account',{p_unit_no:Number(v('unit_no')),p_occupancy:v('occupancy'),p_username:v('username'),p_password:v('password'),p_full_name:v('full_name'),p_phone:v('phone'),p_email:v('email'),p_area:Number(v('area')),p_persons:v('occupancy')==='مالک'?null:Number(v('persons')),p_start_date_jalali:date});
      if(!result?.ok)throw new Error(result?.error||'ایجاد حساب ناموفق بود');
      window.ModirModal.close(m);toast('حساب با موفقیت ایجاد شد');go('units');
    }catch(err){$('#manager-add-account-error',m).textContent=err.message||'خطا در ایجاد حساب';}
    finally{btn.disabled=false;btn.textContent='ایجاد حساب';}
  });
}

async function settleTenantAccountModal(acc){
 const td=jalaliToday(),today=td.y+'/'+String(td.m).padStart(2,'0')+'/'+String(td.d).padStart(2,'0');
 const m=window.ModirModal.open('<h2>تعیین بدهی و آرشیو مستأجر</h2><p class="sub">'+esc(acc.full_name)+' · واحد '+fa(acc.unit_no)+' · مستأجر</p><div class="grid g2">'+jalaliDatePicker('تاریخ خروج (شمسی)','',''+today+'','exit-date')+'</div><p class="sub">بدهی‌ها جداگانه نمایش داده می‌شوند. فقط با انتخاب مدیر به حساب مالک منتقل خواهند شد. تا تعیین تکلیف همه ردیف‌ها، آرشیو امکان‌پذیر نیست.</p><div id="exit-preview"><p class="sub">برای مشاهده بدهی‌ها، پیش‌نمایش را محاسبه کنید.</p></div><div style="display:flex;gap:8px;margin-top:16px"><button class="btn sf" id="exit-calc" style="flex:1">محاسبه بدهی‌ها</button><button class="btn lt" id="exit-close">انصراف</button></div>');
 const q=s=>$(s,m);let args=null,lastPreview=null;
 q('#exit-close').addEventListener('click',()=>window.ModirModal.close(m));
 const normalizeDate=()=>q('#exit-date').value.trim().replace(/[۰-۹]/g,d=>'۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d));
 const render= r=>{
   lastPreview=r;const t=r.totals||{},items=r.debt_items||[],remaining=Number(r.debt_remaining_total)||0;
   const rows=items.map(x=>'<div style="display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 0;border-bottom:1px solid var(--line)"><div style="min-width:0"><b>'+esc(x.title)+'</b><div class="sub" style="margin-top:4px">بدهی اولیه: '+fmt(x.amount)+' · منتقل‌شده: '+fmt(x.transferred)+'</div><div style="font-weight:800;color:'+(Number(x.remaining)>0?'var(--danger)':'var(--success)')+';margin-top:4px">مانده: '+fmt(x.remaining)+' تومان</div></div>'+(Number(x.remaining)>0?'<button type="button" class="btn sf sm" data-transfer-debt="'+esc(x.category)+'">انتقال به مالک</button>':'<span class="chip">تعیین تکلیف شد</span>')+'</div>').join('');
   q('#exit-preview').innerHTML='<div class="card" style="background:var(--bg)"><h3>خلاصه تسویه</h3><div class="grid g2"><div>شارژ: <b>'+fmt(t.charge)+'</b></div><div>آب: <b>'+fmt(t.water)+'</b></div><div>گاز: <b>'+fmt(t.gas)+'</b></div><div>پس‌انداز: <b>'+fmt(t.saving)+'</b></div><div>پارکینگ: <b>'+fmt(t.parking)+'</b></div><div>سایر هزینه‌های ثابت: <b>'+fmt(t.fixed)+'</b></div><div>کل بدهی محاسبه‌شده: <b>'+fmt(r.total_due)+'</b></div><div>پرداخت‌های ثبت‌شده: <b>'+fmt(r.total_paid)+'</b></div></div><section style="margin-top:16px"><h3>بدهی‌های فعال مستأجر</h3>'+(rows||'<p class="sub">بدهی فعالی برای این حساب ثبت نشده است.</p>')+'</section><div style="margin-top:14px;padding:12px;border-radius:10px;background:var(--card);display:flex;justify-content:space-between;align-items:center"><b>مانده تعیین‌تکلیف‌نشده</b><b style="font-size:18px;color:'+(remaining>0?'var(--danger)':'var(--success)')+'">'+fmt(remaining)+' تومان</b></div>'+(r.legacy_payment_ambiguity?'<p style="color:var(--danger);font-size:12px">هشدار: بعضی پرداخت‌های قدیمی به حساب مشخصی متصل نیستند و برای تعیین تکلیف نهایی باید بررسی شوند.</p>':'')+(r.water_gas_population_estimate?'<p style="color:var(--danger);font-size:12px">توجه: سهم آب و گاز با تعداد نفرات ثبت‌شده فعلی سایر واحدها برآورد شده است.</p>':'')+'<div id="exit-confirm-error" role="alert" style="display:none;color:var(--danger);background:rgba(220,38,38,.08);padding:10px 12px;border-radius:8px;margin-top:10px;white-space:pre-wrap;font-size:13px"></div><button class="btn '+(remaining>0?'lt':'sf')+'" id="exit-confirm" '+(remaining>0?'disabled':'')+' style="width:100%;margin-top:12px">'+(remaining>0?'ابتدا تمام بدهی‌ها را تعیین تکلیف کنید':'تأیید و آرشیو حساب مستأجر')+'</button></div>';
   q('#exit-confirm').addEventListener('click',async()=>{
     if(!lastPreview||Number(lastPreview.debt_remaining_total)>0)return;
     if(!await window.ModirModal.confirm('همه بدهی‌ها پرداخت یا به حساب مالک منتقل شده‌اند. حساب مستأجر آرشیو شود؟'))return;
     const z=q('#exit-confirm');z.disabled=true;z.textContent='در حال آرشیو...';
     try{const v=await T('app_confirm_account_exit',args);if(!v?.ok)throw new Error(v?.error||'آرشیو ناموفق بود');window.ModirModal.close(m);toast('حساب مستأجر با موفقیت آرشیو شد');go('units');}
     catch(e){z.disabled=false;z.textContent='تأیید و آرشیو حساب مستأجر';const box=q('#exit-confirm-error');if(box){box.style.display='block';box.textContent='آرشیو انجام نشد: '+(e?.message||String(e));}console.error('tenant exit archive failed:',e);}
   });
 };
 q('#exit-preview').addEventListener('click',async e=>{
   const btn=e.target.closest('[data-transfer-debt]');if(!btn||!args)return;
   const category=btn.getAttribute('data-transfer-debt');
   const item=(lastPreview?.debt_items||[]).find(x=>x.category===category);if(!item||Number(item.remaining)<=0)return;
   if(!await window.ModirModal.confirm('مبلغ '+fmt(item.remaining)+' تومان بابت «'+item.title+'» به حساب مالک همین واحد منتقل شود؟'))return;
   btn.disabled=true;btn.textContent='در حال انتقال...';
   try{const tr=await T('app_transfer_tenant_exit_debt',{p_account_id:acc.id,p_category:category,p_exit_date_jalali:args.p_exit_date_jalali,p_exit_date:args.p_exit_date,p_month_days:args.p_month_days});if(!tr?.ok)throw new Error(tr?.error||'انتقال انجام نشد');toast('بدهی به حساب مالک منتقل شد');const r=await T('app_preview_tenant_exit_debts',args);if(!r?.ok)throw new Error(r?.error||'به‌روزرسانی پیش‌نمایش ناموفق بود');render(r);}
   catch(err){btn.disabled=false;btn.textContent='انتقال به مالک';const box=q('#exit-confirm-error');if(box){box.style.display='block';box.textContent='انتقال انجام نشد: '+(err?.message||String(err));}console.error('tenant debt transfer failed:',err);}
 });
 q('#exit-calc').addEventListener('click',async()=>{
   const b=q('#exit-calc');b.disabled=true;b.textContent='در حال محاسبه...';
   try{const date=normalizeDate(),p=date.split('/').map(Number);if(!/^[0-9]{4}\/(0[1-9]|1[0-2])\/(0[1-9]|[12][0-9]|3[01])$/.test(date))throw new Error('تاریخ خروج شمسی معتبر نیست');
     args={p_account_id:acc.id,p_exit_date_jalali:date,p_exit_date:jalaliToGregorianDate(date),p_month_days:jalaliMonthDays(p[0],p[1]),p_next_occupancy:null,p_next_start_date_jalali:null,p_next_start_date:null,p_next_persons:null};
     const r=await T('app_preview_tenant_exit_debts',args);if(!r?.ok)throw new Error(r?.error||'محاسبه انجام نشد');render(r);
   }catch(e){showErr(e);}finally{b.disabled=false;b.textContent='محاسبه بدهی‌ها';}
 });
}

async function settleAccountModal(acc){
 if(acc.occupancy==='مستأجر'){await settleTenantAccountModal(acc);return;}
 const td=jalaliToday();const today=td.y+'/'+String(td.m).padStart(2,'0')+'/'+String(td.d).padStart(2,'0');
 const m=window.ModirModal.open('<h2>تسویه و آرشیو حساب</h2><p class="sub">'+esc(acc.full_name)+' · واحد '+fa(acc.unit_no)+' · '+esc(acc.occupancy)+'</p><div class="grid g2">'+jalaliDatePicker('تاریخ خروج (شمسی)','',''+today+'','exit-date')+'</div><p class="sub">شارژ، آب، گاز و پس‌انداز فقط در ماه خروج تا روز خروج محاسبه می‌شوند. پارکینگ و هزینه تعمیرات روزشمار نمی‌شوند.</p><div id="exit-preview"></div><div style="display:flex;gap:8px;margin-top:16px"><button class="btn sf" id="exit-calc" style="flex:1">محاسبه پیش‌نمایش</button><button class="btn lt" id="exit-close">انصراف</button></div>');
 const q=s=>$(s,m);let args=null;
  q('#exit-close').addEventListener('click',()=>window.ModirModal.close(m));
 q('#exit-calc').addEventListener('click',async()=>{const b=q('#exit-calc');b.disabled=true;b.textContent='در حال محاسبه...';try{
 const date=q('#exit-date').value.trim().replace(/[۰-۹]/g,d=>'۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d)),p=date.split('/').map(Number);
 args={p_account_id:acc.id,p_exit_date_jalali:date,p_exit_date:jalaliToGregorianDate(date),p_month_days:jalaliMonthDays(p[0],p[1]),p_next_occupancy:null,p_next_start_date_jalali:null,p_next_start_date:null,p_next_persons:null};
 const r=await T('app_preview_account_exit',args);if(!r?.ok)throw new Error(r?.error||'محاسبه انجام نشد');const t=r.totals||{};
 const repairItems=(r.repair_items||[]).map(x=>'<div style="display:flex;justify-content:space-between;gap:12px;padding:7px 0;border-bottom:1px solid var(--line)"><span>'+esc(x.title||'هزینه تعمیرات مشترک')+'</span><b>'+fmt(x.amount)+' تومان</b></div>').join('');
 const transferDebt=Math.max(Number(r.balance)||0,0);
 const transferColor=transferDebt>0?'var(--danger)':'var(--muted)';
 q('#exit-preview').innerHTML='<div class="card" style="background:var(--bg)"><h3>نتیجه پیش‌نمایش</h3><div class="grid g2"><div>شارژ: <b>'+fmt(t.charge)+'</b></div><div>آب: <b>'+fmt(t.water)+'</b></div><div>گاز: <b>'+fmt(t.gas)+'</b></div><div>پس‌انداز: <b>'+fmt(t.saving)+'</b></div><div>پارکینگ (کامل): <b>'+fmt(t.parking)+'</b></div><div>سایر هزینه‌های ثابت: <b>'+fmt(t.fixed)+'</b></div><div>کل سهم: <b>'+fmt(r.total_due)+'</b></div><div>پرداخت‌های قبلی: <b>'+fmt(r.total_paid)+'</b></div></div>'+(repairItems?'<section style="margin-top:14px;padding:12px;border:1px solid var(--line);border-radius:10px"><b>هزینه‌های ثبت‌شده به نام مستأجر</b>'+repairItems+'<div style="display:flex;justify-content:space-between;padding-top:9px"><b>جمع هزینه‌های فوق</b><b>'+fmt(r.repair_expenses_total||0)+' تومان</b></div></section>':'')+(transferDebt>0?'<section style="margin-top:14px;padding:14px;border:2px solid '+transferColor+';border-radius:12px;background:var(--card)"><div style="font-size:13px;color:var(--muted)">بدهی قابل انتقال به حساب مالک</div><div style="font-size:23px;font-weight:900;color:'+transferColor+';margin-top:6px">'+fmt(transferDebt)+' تومان</div></section>':'<p class="sub" style="margin-top:14px">بدهی باقی‌مانده‌ای برای انتقال به مالک وجود ندارد.</p>')+(r.legacy_payment_ambiguity?'<p style="color:var(--danger);font-size:12px">هشدار: بعضی پرداخت‌های قدیمی به حساب مشخصی متصل نیستند و تفکیک قطعی آن‌ها ممکن نیست؛ بنابراین برای جلوگیری از بازپرداخت اشتباه، سیستم بازپرداخت خودکار را در این تسویه غیرفعال کرده است.</p>':'')+(r.water_gas_population_estimate?'<p style="color:var(--danger);font-size:12px">توجه: سهم آب و گاز با تعداد نفرات ثبت‌شده فعلی سایر واحدها برآورد می‌شود؛ چون تاریخچه روزانه تغییر تعداد نفرات تمام واحدهای ساختمان موجود نیست، در صورت جابه‌جایی هم‌زمان در واحدهای دیگر ممکن است رقم دقیق نباشد.</p>':'')+'<details><summary>جزئیات ماه‌ها</summary><div>'+(r.months||[]).map(x=>'<div style="padding:6px 0;border-bottom:1px solid var(--line)">'+fa(x.ym)+' · شارژ '+fmt(x.charge)+' · آب '+fmt(x.water)+' · گاز '+fmt(x.gas)+' · پس‌انداز '+fmt(x.saving)+' · پارکینگ '+fmt(x.parking)+' · سایر هزینه‌های ثابت '+fmt(x.fixed)+(x.repair_items&&x.repair_items.length?' · '+x.repair_items.map(y=>esc(y.title)+' '+fmt(y.amount)).join('، '):'')+'</div>').join('')+'</div></details></div><div id="exit-confirm-error" role="alert" style="display:none;color:var(--danger);background:rgba(220,38,38,.08);padding:10px 12px;border-radius:8px;margin-top:10px;white-space:pre-wrap;font-size:13px"></div><button class="btn sf" id="exit-confirm" style="width:100%;margin-top:12px">تأیید تسویه و آرشیو حساب</button>';
 q('#exit-confirm').addEventListener('click',async()=>{if(!await window.ModirModal.confirm('تسویه نهایی ثبت و حساب آرشیو شود؟ در صورت تغییر مالکیت، مانده مالک به‌صورت خودکار به حساب مالک جدید منتقل می‌شود. تاریخ شروع حساب جدید هنگام ثبت همان حساب دریافت خواهد شد.'))return;const z=q('#exit-confirm');z.disabled=true;z.textContent='در حال ثبت تسویه...';try{const v=await T('app_confirm_account_exit',args);if(!v?.ok)throw new Error(v?.error||'ثبت تسویه ناموفق بود');window.ModirModal.close(m);toast('تسویه ثبت و حساب آرشیو شد');go('units');}catch(e){z.disabled=false;z.textContent='تأیید تسویه و آرشیو حساب';const box=q('#exit-confirm-error');if(box){box.style.display='block';box.textContent='ثبت تسویه انجام نشد: '+(e?.message||String(e)||'خطای نامشخص');}console.error('app_confirm_account_exit failed:',e);}});
 }catch(e){showErr(e);}finally{b.disabled=false;b.textContent='محاسبه پیش‌نمایش';}});
}

async function openingBalanceModal(acc, edit=false) {
  const td=jalaliToday(), today=td.y+'/'+String(td.m).padStart(2,'0')+'/'+String(td.d).padStart(2,'0');
  let current=null;
  if(edit){
    try{current=await T('app_admin_get_opening_balance',{p_account_id:acc.id});if(!current?.ok)throw new Error(current?.error||'دریافت مانده ناموفق بود');if(!current.exists){toast('برای این حساب هنوز مانده اولیه ثبت نشده است',true);return;}}
    catch(err){showErr(err);return;}
  }
  const date=current?String(current.year)+'/'+String(current.month).padStart(2,'0')+'/'+String(current.day).padStart(2,'0'):today;
  const m=window.ModirModal.open(`<h2>${edit?'ویرایش مانده اولیه':'ثبت مانده اولیه'}</h2>
    <p class="sub">${esc(acc.full_name||'—')} · واحد ${fa(acc.unit_no)} · ${esc(acc.occupancy)}</p>
    <div class="card" style="background:var(--bg);margin-bottom:14px;font-size:12px">این سند مربوط به بدهی یا بستانکاری قبل از ثبت حساب در سامانه است و در موجودی صندوق ساختمان اثر ندارد.</div>
    <form id="opening-balance-form" class="grid g2">
      <label class="f">نوع مانده<select name="balance_type" required><option value="debit" ${current?.balance_type==='debit'?'selected':''}>بدهکار (مبلغ به بدهی اضافه می‌شود)</option><option value="credit" ${current?.balance_type==='credit'?'selected':''}>بستانکار (از بدهی کسر می‌شود)</option></select></label>
      <label class="f">مبلغ (تومان)<input name="amount" inputmode="numeric" required placeholder="مثلاً ۵۰۰۰۰۰" value="${current?fmt(current.amount):''}"></label>
      <div style="grid-column:1/-1">${jalaliDatePicker('تاریخ مربوط به مانده (شمسی)','date',date)}</div>
      <label class="f" style="grid-column:1/-1">بابت / توضیحات<input name="note" maxlength="250" placeholder="مثلاً بدهی شارژ ماه‌های قبل" value="${current?esc(current.note||''):''}"></label>
      <div style="grid-column:1/-1;display:flex;gap:8px;justify-content:flex-end"><button type="button" class="btn lt" data-opening-close>انصراف</button><button type="submit" class="btn sf">${edit?'ذخیره ویرایش':'ثبت مانده'}</button></div>
      <p id="opening-balance-error" class="sub" style="grid-column:1/-1;color:var(--danger)"></p>
    </form>`);
  const form=$('#opening-balance-form',m);attachNumericInputIn(m,'[name="amount"]');
  $('[data-opening-close]',m).addEventListener('click',()=>window.ModirModal.close(m));
  form.addEventListener('submit',async e=>{
    e.preventDefault();const date=normalizeJalaliDigits(form.elements.date.value);
    if(!/^[0-9]{4}\/(0[1-9]|1[0-2])\/(0[1-9]|[12][0-9]|3[01])$/.test(date)){$('#opening-balance-error',m).textContent='تاریخ را به صورت سال/ماه/روز شمسی وارد کنید.';return;}
    const parts=date.split('/').map(Number),amount=toNum(form.elements.amount.value);
    if(amount<=0){$('#opening-balance-error',m).textContent='مبلغ باید بیشتر از صفر باشد.';return;}
    const btn=form.querySelector('button[type="submit"]');btn.disabled=true;btn.textContent='در حال ذخیره...';
    try{
      const args={p_account_id:acc.id,p_balance_type:form.elements.balance_type.value,p_amount:amount,p_year:parts[0],p_month:parts[1],p_day:parts[2],p_note:form.elements.note.value.trim()||null};
      const r=await T(edit?'app_admin_update_opening_balance':'app_admin_register_opening_balance',args);
      if(!r?.ok)throw new Error(r?.error||(edit?'ویرایش مانده اولیه ناموفق بود':'ثبت مانده اولیه ناموفق بود'));
      window.ModirModal.close(m);toast(edit?'مانده اولیه اصلاح شد':'مانده اولیه ثبت شد؛ صندوق ساختمان تغییری نکرد');go('units');
    }catch(err){$('#opening-balance-error',m).textContent=err.message||'خطا در ذخیره مانده اولیه';}
    finally{btn.disabled=false;btn.textContent=edit?'ذخیره ویرایش':'ثبت مانده';}
  });
}

function unitModal(u) {
  const activeAccounts = u.accounts.filter(a => a.is_active !== false); const archivedAccounts = u.accounts.filter(a => a.is_active === false);
  const m = window.ModirModal.open(`<h2>واحد ${fa(u.unit_no)}</h2>${u.residency_issue ? `<div class="card" style="margin:12px 0 18px;background:var(--bg)"><label class="f">وضعیت سکونت واحد<select id="unit-residency-status"><option value="" disabled ${u.residency_status==='pending'?'selected':''}>انتخاب وضعیت...</option><option value="owner_occupied" ${u.residency_status==='owner_occupied'?'selected':''}>مالک ساکن</option><option value="tenant_occupied" ${u.residency_status==='tenant_occupied'?'selected':''}>مالک + مستأجر</option><option value="vacant_confirmed" ${u.residency_status==='vacant_confirmed'?'selected':''}>واحد خالی (مالک غیرساکن)</option></select></label><p class="sub" style="margin:8px 0">${esc(u.residency_issue || 'وضعیت فعلی این واحد تأیید شده است.')}</p><button type="button" class="btn sf" id="unit-residency-save">ثبت و تأیید وضعیت</button></div>` : ''}<div style="display:flex;gap:10px;margin-bottom:20px;flex-wrap:wrap"><button class="btn sf" id="quick-change">🔄 تغییر وضعیت واحد</button></div><h3 style="margin:24px 0 12px;font-size:16px">حساب‌های فعال (${fa(activeAccounts.length)})</h3><div id="active-acc">${activeAccounts.map(a => `<form class="acc grid g3" data-id="${a.id}" data-name="${esc(a.full_name)}" data-occ="${esc(a.occupancy)}" style="background:var(--bg);padding:16px;border-radius:12px;margin-bottom:12px"><label class="f">نام<input name="full_name" value="${esc(a.full_name || '')}" required></label><label class="f">موبایل<input name="phone" dir="ltr" value="${esc(a.phone || '')}"></label>${jalaliDatePicker('تاریخ شروع محاسبات','start_date_jalali',esc(a.start_date_jalali || ''))}<label class="f">سکونت<select name="occupancy">${OCC.map(o => `<option ${a.occupancy === o ? 'selected' : ''}>${o}</option>`).join('')}</select></label><label class="f">نام کاربری<input name="username" dir="ltr" value="${esc(a.username || '')}"></label><label class="f">رمز جدید<input name="pass" type="password" placeholder="بدون تغییر" autocomplete="new-password" autocorrect="off" autocapitalize="off" spellcheck="false" inputmode="numeric"></label>${a.occupancy === 'مالک' ? '' : '<label class="f">تعداد نفرات<input name="persons" type="number" min="1" max="30" step="1" value="' + Number(u.persons ?? a.persons_at_start ?? 1) + '" required></label>'}<div style="align-self:end;display:flex;gap:8px;flex-wrap:wrap"><button class="btn sm" type="submit">ذخیره</button>${a.occupancy === 'مالک' ? '' : '<button type="button" class="btn sf sm" data-save-persons="' + a.id + '">ذخیره تعداد نفرات</button>'}<button type="button" class="btn lt sm" data-reset="${a.id}">ریست رمز</button><button type="button" class="btn lt sm" data-opening="${a.id}">ثبت مانده اولیه</button><button type="button" class="btn lt sm" data-opening-edit="${a.id}">ویرایش</button><button type="button" class="btn rd sm" data-archive="${a.id}">آرشیو</button></div></form>`).join('') || '<p class="sub">حسابی برای این واحد ثبت نشده.</p>'}</div>${archivedAccounts.length ? `<details style="margin-top:20px"><summary style="cursor:pointer;color:var(--muted);font-size:13px;padding:8px 0">📦 سابقه (${fa(archivedAccounts.length)} حساب آرشیو شده — دائمی)</summary><div style="margin-top:12px;opacity:.7"><p style="font-size:11px;color:var(--muted);margin:0 0 8px;background:#fef3c7;padding:6px 10px;border-radius:6px">⚠️ این حساب‌ها غیرفعال دائمی هستند. تراکنش‌هایشان حفظ شده، ولی دسترسی ورود ندارند.</p>${archivedAccounts.map(a => `<div style="background:var(--bg);padding:12px;border-radius:8px;margin-bottom:8px;font-size:13px"><b>${esc(a.full_name || '—')}</b> · ${esc(a.occupancy)} · ${esc(a.phone || '—')}<div style="font-size:12px;color:var(--muted);margin-top:4px">شروع محاسبات: ${esc(a.start_date_jalali || 'ثبت نشده')} · تاریخ خروج: ${esc(a.exit_date_jalali || '—')}</div><div style="margin-top:8px"><span class="chip ex">آرشیو</span></div></div>`).join('')}</div></details>` : ''}`);

  $('#unit-residency-save',m)?.addEventListener('click',async()=>{const b=$('#unit-residency-save',m),status=$('#unit-residency-status',m)?.value;if(!status||status==='pending'){toast('یکی از سه وضعیت سکونت را انتخاب کنید',true);return;}b.disabled=true;b.textContent='در حال بررسی و ثبت...';try{await T('app_admin_set_unit_residency',{p_unit_no:u.unit_no,p_residency_status:status});toast('وضعیت سکونت واحد تأیید شد');window.ModirModal.close(m);go('units');}catch(err){showErr(err);}finally{b.disabled=false;b.textContent='ثبت و تأیید وضعیت';}});
  $$('form.acc', m).forEach(f => {
    f.addEventListener('submit', async e => { e.preventDefault(); try { const startDate=normalizeJalaliDigits(f.elements.start_date_jalali.value); const dateParts=startDate.split('/'); if(dateParts.length!==3 || dateParts[0].length!==4 || dateParts[1].length!==2 || dateParts[2].length!==2 || dateParts.some(part=>!/^[0-9]+$/.test(part)) || Number(dateParts[1])<1 || Number(dateParts[1])>12 || Number(dateParts[2])<1 || Number(dateParts[2])>31) throw new Error('تاریخ شروع را به صورت سال/ماه/روز شمسی وارد کنید'); const startYm=Number(dateParts[0]+dateParts[1]); await T('app_admin_save_account', { p_id: f.dataset.id, p_unit_no: u.unit_no, p_username: f.elements.username.value, p_full_name: f.elements.full_name.value, p_phone: f.elements.phone.value, p_occupancy: f.elements.occupancy.value, p_is_primary: true, p_is_active: true, p_new_password: f.elements.pass.value || null, p_start_ym: startYm, p_start_date_jalali: startDate }); toast('اطلاعات و تاریخ شروع محاسبات ذخیره شد'); go('units'); } catch (err) { showErr(err); } });
    $('[data-save-persons]', f)?.addEventListener('click', async () => {
       const input=f.elements.persons; const count=Number(input?.value);
       if(!Number.isInteger(count)||count<1||count>30){toast('تعداد نفرات باید عدد صحیح بین ۱ تا ۳۰ باشد',true);return;}
       const td=jalaliToday(), today=td.y+'/'+String(td.m).padStart(2,'0')+'/'+String(td.d).padStart(2,'0');
       const dateModal=window.ModirModal.open('<h2>تاریخ شروع اعمال تغییر</h2><p class="sub">تعداد نفرات از ماهی که انتخاب می‌کنید در محاسبه سهم آب و گاز لحاظ می‌شود.</p>'+jalaliDatePicker('تاریخ شروع اعمال تغییر (شمسی)','persons_effective_date',today,'persons-effective-date')+'<div style="display:flex;gap:8px;margin-top:16px"><button type="button" class="btn sf" id="persons-effective-confirm">تأیید و ذخیره</button><button type="button" class="btn lt" id="persons-effective-cancel">انصراف</button></div>');
       $('#persons-effective-cancel',dateModal)?.addEventListener('click',()=>window.ModirModal.close(dateModal));
       $('#persons-effective-confirm',dateModal)?.addEventListener('click',async()=>{
         const raw=normalizeJalaliDigits($('#persons-effective-date',dateModal)?.value||'');
         const parts=raw.split('/');
         if(parts.length!==3||parts[0].length!==4||parts[1].length!==2||parts[2].length!==2||parts.some(x=>!/^[0-9]+$/.test(x))){toast('تاریخ را به صورت سال/ماه/روز شمسی وارد کنید',true);return;}
         const y=Number(parts[0]), mo=Number(parts[1]), day=Number(parts[2]);
         if(mo<1||mo>12||day<1||day>jalaliMonthDays(y,mo)){toast('تاریخ شمسی معتبر نیست',true);return;}
         const saveBtn=$('#persons-effective-confirm',dateModal); saveBtn.disabled=true;
         try {
           const result=await T('app_admin_set_account_persons',{p_account_id:f.dataset.id,p_persons:count,p_effective_ym:y*100+mo});
           if(result?.ok===false)throw new Error(result.error||'ذخیره تعداد نفرات ناموفق بود');
           window.ModirModal.close(dateModal); toast('تعداد نفرات از ماه انتخاب‌شده اعمال شد'); go('units');
         } catch(err){showErr(err);saveBtn.disabled=false;}
       });
     });
    $('[data-reset]', f)?.addEventListener('click', async () => { if (!await window.ModirModal.confirm('رمز عبور این کاربر بازنشانی شود؟')) return; try { const newPass = await T('app_admin_reset_password', { p_id: f.dataset.id }); await window.ModirModal.alert('رمز جدید: ' + newPass + '\n\nلطفاً به ساکن اطلاع دهید.'); toast('رمز بازنشانی شد'); } catch (err) { showErr(err); } });
    $('[data-archive]', f)?.addEventListener('click', async () => { const acc = activeAccounts.find(a => a.id == f.dataset.id); if (acc) await settleAccountModal(acc); });
  });
  Array.from(m.querySelectorAll('[data-opening]')).forEach(b => b.addEventListener('click', () => { const acc=u.accounts.find(a=>a.id===b.dataset.opening); if(acc) openingBalanceModal(acc); }));
  Array.from(m.querySelectorAll('[data-opening-edit]')).forEach(b => b.addEventListener('click', () => { const acc=u.accounts.find(a=>a.id===b.dataset.openingEdit); if(acc) openingBalanceModal(acc,true); }));
  $('#quick-change', m)?.addEventListener('click', () => quickChangeModal(u, activeAccounts));
}

function addAccountForm(m, u) {
  const list = $('#active-acc', m); const form = document.createElement('form');
  form.className = 'acc grid g3'; form.style.cssText = 'background:var(--bg);padding:16px;border-radius:12px;margin-bottom:12px;border:2px dashed var(--accent)';
  form.innerHTML = `<label class="f">نام<input name="full_name" required></label><label class="f">موبایل<input name="phone" dir="ltr" required></label><label class="f">سکونت<select name="occupancy">${OCC.map(o => `<option>${o}</option>`).join('')}</select></label><label class="f">تعداد نفرات<input name="persons" type="number" min="1" max="30" value="1" required></label>${jalaliDatePicker('تاریخ شروع سکونت','start_date',(()=>{const d=jalaliToday();return d.y+'/'+String(d.m).padStart(2,'0')+'/'+String(d.d).padStart(2,'0')})())}<label class="f">نام کاربری<input name="username" dir="ltr" required></label><label class="f">رمز اولیه<input name="pass" type="password" required autocomplete="new-password" autocorrect="off" autocapitalize="off" spellcheck="false" inputmode="numeric"></label><div style="align-self:end;display:flex;gap:8px"><button class="btn sm" type="submit">ایجاد</button><button type="button" class="btn lt sm" data-cancel>انصراف</button></div>`;
  list.appendChild(form); form.querySelector('[data-cancel]').onclick = () => forwindow.ModirModal.close(m);
  form.addEventListener('submit', async e => { e.preventDefault(); try { const occ=form.elements.occupancy.value, jt=jalaliToday(), start=jt.y+'/'+String(jt.m).padStart(2,'0')+'/'+String(jt.d).padStart(2,'0'); const created=await T('app_admin_create_account',{p_unit_no:u.unit_no,p_occupancy:occ,p_username:form.elements.username.value.trim(),p_password:form.elements.pass.value,p_full_name:form.elements.full_name.value.trim(),p_phone:form.elements.phone.value.trim(),p_email:null,p_area:Number(u.area||1),p_persons:occ==='مالک'?0:Number(form.elements.persons.value),p_start_date_jalali:normalizeJalaliDigits(form.elements.start_date.value)}); if(!created?.ok)throw new Error(created?.error||'ساخت حساب انجام نشد'); toast('حساب ایجاد شد'); go('units'); } catch (err) { showErr(err); } });
}

function quickChangeModal(u, activeAccounts) {
  window.ModirModal.open('<h2>تغییر وضعیت واحد '+fa(u.unit_no)+'</h2><p class="sub">برای جلوگیری از آرشیو بدون تسویه، ابتدا از مقابل هر حساب فعال دکمه «آرشیو» را بزنید و پیش‌نمایش تسویه همان حساب را تأیید کنید.</p><p>حساب‌های فعال این واحد: <b>'+fa(activeAccounts.length)+'</b></p><p class="sub">پس از تسویه، حساب ساکن بعدی را از بخش افزودن حساب ایجاد کنید. آرشیو گروهی بدون تسویه غیرفعال شده است.</p>');
}
function renderScenarioForm(scenario, m, u, activeAccounts) {
  const container = $('#sc-form', m); const tenant = activeAccounts.find(a => a.occupancy === 'مستأجر'); const owner = activeAccounts.find(a => a.occupancy === 'مالک'); const ownerResident = activeAccounts.find(a => a.occupancy === 'مالک ساکن');
  if (scenario === 'remove-tenant') {
    container.innerHTML = `<div class="card" style="background:#fef3c7;margin-bottom:16px;font-size:13px"><b>📋 خلاصه:</b><ul style="margin:8px 0 0;padding-right:20px"><li>حساب «${esc(tenant?.full_name || 'مستأجر')}» آرشیو می‌شود (دائمی)</li><li>«${esc(owner?.full_name || 'مالک')}» به «مالک ساکن» تغییر می‌کند</li><li>✅ همه تراکنش‌های قبلی حفظ می‌شوند</li></ul></div><button class="btn sf" id="apply-btn">✅ تایید و اعمال</button>`;
    $('#apply-btn', container)?.addEventListener('click', async () => { try { if (tenant) await archiveAccount(tenant); if (owner) { await T('app_admin_save_account', { p_id: owner.id, p_unit_no: u.unit_no, p_username: owner.username, p_full_name: owner.full_name, p_phone: owner.phone, p_occupancy: 'مالک ساکن', p_is_primary: true, p_is_active: true, p_new_password: null, p_start_ym: owner.start_ym || 140406 }); } window.ModirModal.close(m); toast('تغییرات اعمال شد'); go('units'); } catch (err) { showErr(err); } });
  } else if (scenario === 'owner-to-absent') {
    container.innerHTML = `<div class="card" style="background:#fef3c7;margin-bottom:16px;font-size:13px"><b>📋 خلاصه:</b><ul style="margin:8px 0 0;padding-right:20px"><li>«${esc(ownerResident?.full_name || 'مالک ساکن')}» به «مالک» تغییر می‌کند</li><li>مستأجر جدید با فرم زیر اضافه می‌شود</li></ul></div><form id="sc-f" class="grid g2"><label class="f">نام مستأجر<input name="tenant_name" required></label><label class="f">موبایل<input name="tenant_phone" dir="ltr" required></label><label class="f">نام کاربری<input name="tenant_username" dir="ltr" required></label><label class="f">رمز اولیه<input name="tenant_pass" type="password" required autocomplete="new-password" autocorrect="off" autocapitalize="off" spellcheck="false" inputmode="numeric"></label><button class="btn sf" style="grid-column:1/-1" type="submit">✅ اعمال</button></form>`;
    $('#sc-f', container).addEventListener('submit', async e => { e.preventDefault(); try { if (ownerResident) { await T('app_admin_save_account', { p_id: ownerResident.id, p_unit_no: u.unit_no, p_username: ownerResident.username, p_full_name: ownerResident.full_name, p_phone: ownerResident.phone, p_occupancy: 'مالک', p_is_primary: false, p_is_active: true, p_new_password: null, p_start_ym: ownerResident.start_ym || 140406 }); } await T('app_admin_save_account', { p_id: null, p_unit_no: u.unit_no, p_username: e.target.tenant_username.value, p_full_name: e.target.tenant_name.value, p_phone: e.target.tenant_phone.value, p_occupancy: 'مستأجر', p_is_primary: true, p_is_active: true, p_new_password: e.target.tenant_pass.value, p_start_ym: 140406 }); window.ModirModal.close(m); toast('تغییرات اعمال شد'); go('units'); } catch (err) { showErr(err); } });
  } else if (scenario === 'replace-tenant') {
    container.innerHTML = `<div class="card" style="background:#fef3c7;margin-bottom:16px;font-size:13px"><b>📋 خلاصه:</b><ul style="margin:8px 0 0;padding-right:20px"><li>مستأجر فعلی «${esc(tenant?.full_name || '—')}» آرشیو می‌شود (دائمی)</li><li>مستأجر جدید با یوزر/پس جدید اضافه می‌شود</li></ul></div><form id="sc-f" class="grid g2"><label class="f">نام مستأجر جدید<input name="tenant_name" required></label><label class="f">موبایل<input name="tenant_phone" dir="ltr" required></label><label class="f">نام کاربری<input name="tenant_username" dir="ltr" required></label><label class="f">رمز اولیه<input name="tenant_pass" type="password" required autocomplete="new-password" autocorrect="off" autocapitalize="off" spellcheck="false" inputmode="numeric"></label><button class="btn sf" style="grid-column:1/-1" type="submit">✅ اعمال</button></form>`;
    $('#sc-f', container).addEventListener('submit', async e => { e.preventDefault(); try { if (tenant) await archiveAccount(tenant); await T('app_admin_save_account', { p_id: null, p_unit_no: u.unit_no, p_username: e.target.tenant_username.value, p_full_name: e.target.tenant_name.value, p_phone: e.target.tenant_phone.value, p_occupancy: 'مستأجر', p_is_primary: true, p_is_active: true, p_new_password: e.target.tenant_pass.value, p_start_ym: 140406 }); window.ModirModal.close(m); toast('مستأجر تعویض شد'); go('units'); } catch (err) { showErr(err); } });
  } else if (scenario === 'replace-all') {
    container.innerHTML = `<div class="card" style="background:#fee2e2;margin-bottom:16px;font-size:13px"><b>⚠️ هشدار:</b><ul style="margin:8px 0 0;padding-right:20px"><li>همه‌ی ${fa(activeAccounts.length)} حساب فعال آرشیو می‌شوند (دائمی)</li><li>✅ تراکنش‌های قبلی حفظ می‌شوند</li></ul></div><form id="sc-f" class="grid g2"><label class="f">نام<input name="name" required></label><label class="f">موبایل<input name="phone" dir="ltr" required></label><label class="f">سکونت<select name="occupancy">${OCC.map(o => `<option>${o}</option>`).join('')}</select></label><label class="f">نام کاربری<input name="username" dir="ltr" required></label><label class="f">رمز اولیه<input name="pass" type="password" required autocomplete="new-password" autocorrect="off" autocapitalize="off" spellcheck="false" inputmode="numeric"></label><button class="btn rd" style="grid-column:1/-1" type="submit">⚠️ آرشیو همه و ساخت جدید</button></form>`;
    $('#sc-f', container).addEventListener('submit', async e => { e.preventDefault(); if (!await window.ModirModal.confirm('مطمئنید؟ همه حساب‌ها آرشیو می‌شوند (دائمی).')) return; try { for (const acc of activeAccounts) await archiveAccount(acc); await T('app_admin_save_account', { p_id: null, p_unit_no: u.unit_no, p_username: e.target.username.value, p_full_name: e.target.name.value, p_phone: e.target.phone.value, p_occupancy: e.target.occupancy.value, p_is_primary: true, p_is_active: true, p_new_password: e.target.pass.value, p_start_ym: 140406 }); window.ModirModal.close(m); toast('تغییرات اعمال شد'); go('units'); } catch (err) { showErr(err); } });
  } else if (scenario === 'vacant') {
    container.innerHTML = `<div class="card" style="background:#fee2e2;margin-bottom:16px;font-size:13px"><b>⚠️ همه‌ی حساب‌های این واحد آرشیو می‌شوند (دائمی).</b><p style="margin:8px 0 0">تراکنش‌های قبلی حفظ می‌شوند.</p></div><button class="btn rd" id="apply-vacant">🗑️ تایید خالی شدن</button>`;
    $('#apply-vacant', container)?.addEventListener('click', async () => { if (!await window.ModirModal.confirm('مطمئنید؟ همه حساب‌های این واحد آرشیو می‌شوند (دائمی).')) return; try { for (const acc of activeAccounts) await archiveAccount(acc); window.ModirModal.close(m); toast('واحد خالی شد'); go('units'); } catch (err) { showErr(err); } });
  }
}

async function viewRates(el) {
  const [rates, rateGuardUnits, st, baleCfg, fixedObligations] = await Promise.all([
    T('app_get_rates'),
    T('app_get_units'),
    S.view === 'charge' ? Promise.resolve({}) : T('app_get_settings'),
    S.view === 'charge' ? Promise.resolve(null) : T('app_admin_get_bale_config'),
    T('app_get_fixed_obligations')
  ]);
  const rateGuardIssues = rateGuardUnits.length ? rateGuardUnits.filter(u=>u.residency_issue) : [{unit_no:null,residency_issue:'هنوز واحدی برای ساختمان ثبت نشده است'}];
  const rateGuardWarning = rateGuardIssues.length ? `<div class="card" style="margin-bottom:16px;border-color:var(--danger)"><b style="color:var(--danger)">ثبت، ویرایش و حذف نرخ شارژ و پس‌انداز تا تعیین تکلیف تمام واحدها مسدود است.</b><p class="sub" style="margin:8px 0 0">${rateGuardIssues.map(u=>(u.unit_no?'واحد '+fa(u.unit_no)+': ':'')+esc(u.residency_issue)).join(' · ')}</p><button class="btn sf sm" style="margin-top:10px" type="button" data-go="units">تعیین وضعیت واحدها</button></div>` : '';
  const getPayers = arr => !arr ? 'همه' : arr.length === 0 ? 'هیچ‌کس' : arr.map(o => esc(String(o).replace('مالک ساکن', 'ساکن'))).join('، ');
  let retainedParking = 0, retainedPayerParking = [...OCC], retainedPayerWater = ['مالک ساکن','مستأجر'], retainedPayerGas = ['مالک ساکن','مستأجر'];
  el.innerHTML = `<h1>${S.view === 'charge' ? 'ثبت شارژ' : 'تنظیمات ساختمان'}</h1>${rateGuardWarning}<div class="grid g2"><div><h2 style="margin-bottom:16px">لیست نرخ‌های ثبت شده</h2><div id="rates-accordion">${rates.map(r => `<div class="accordion-item"><div class="accordion-header"><span>📅 ${MONTHS[r.month - 1]} ${fa(r.year)}</span><span class="chip ex" style="font-size:11px">مشاهده ▼</span></div><div class="accordion-body"><table style="margin-bottom:16px"><tbody><tr><td style="border:0"><b>شارژ:</b> ${money(r.charge)}<br><small style="color:var(--muted)">${getPayers(r.payer_charge)}</small></td><td style="border:0"><b>پس‌انداز:</b> ${money(r.repair)}<br><small style="color:var(--muted)">${getPayers(r.payer_repair)}</small></td></tr></tbody></table><div style="display:flex;gap:8px"><button class="btn lt sm" data-er="${r.year}-${r.month}" ${rateGuardIssues.length?'disabled title="ابتدا وضعیت تمام واحدها را تأیید کنید"':''}>ویرایش</button><button class="btn rd sm" data-dr="${r.year}-${r.month}" ${rateGuardIssues.length?'disabled title="ابتدا وضعیت تمام واحدها را تأیید کنید"':''}>حذف</button></div></div></div>`).join('') || '<p class="sub">هیچ نرخی ثبت نشده است.</p>'}</div></div><div class="grid" style="align-content:start"><form id="rf" class="card grid g3"><h2 style="grid-column:1/-1;margin:0">ثبت / ویرایش نرخ</h2><label class="f">سال<select id="r-y">${ModirPeriodUi.yearOptions(TODAY.y)}</select></label><label class="f">ماه<select id="r-m">${ModirPeriodUi.monthOptions(TODAY.m)}</select></label><label class="f">شارژ<input id="r-c" inputmode="numeric"></label><div style="grid-column:1/-1;font-size:12px;color:var(--muted);display:flex;align-items:center;gap:8px;flex-wrap:wrap">پرداخت‌کننده شارژ: ${OCC.map(o => `<label style="display:flex;align-items:center;gap:3px;cursor:pointer"><input type="checkbox" value="${o}" class="r-pch" checked> ${o.replace('مالک ساکن','ساکن')}</label>`).join('')}</div><label class="f">پس‌انداز<input id="r-r" inputmode="numeric"></label><div style="grid-column:1/-1;font-size:12px;color:var(--muted);display:flex;align-items:center;gap:8px;flex-wrap:wrap">پرداخت‌کننده پس‌انداز: ${OCC.map(o => `<label style="display:flex;align-items:center;gap:3px;cursor:pointer"><input type="checkbox" value="${o}" class="r-prp" checked> ${o.replace('مالک ساکن','ساکن')}</label>`).join('')}</div><div style="grid-column:1/-1"><button class="btn sf" type="submit" ${rateGuardIssues.length?'disabled title="ابتدا وضعیت تمام واحدها را تأیید کنید"':''}>ذخیره نرخ</button></div></form><form id="sf" class="card grid g3"><h2 style="grid-column:1/-1;margin:0">تنظیمات کلی</h2><label class="f" style="grid-column:1/-1">نام ساختمان<input id="s-n" value="${esc(st.building_name || '')}"></label><label class="f">موجودی اولیه صندوق<input id="s-o" inputmode="numeric" value="${fmt(st.opening_balance)}"></label><label class="f">سال شروع محاسبه<select id="s-s-y">${ModirPeriodUi.yearOptions(Number(String(st.start_ym || '').slice(0,4)) || TODAY.y)}</select></label><label class="f">ماه شروع محاسبه<select id="s-s-m">${ModirPeriodUi.monthOptions(Number(String(st.start_ym || '').slice(4)) || TODAY.m)}</select></label><div style="align-self:end"><button class="btn" type="submit">ذخیره تنظیمات</button></div></form><form id="bale-settings-form" class="card grid" style="gap:12px"><h2 style="margin:0">اتصال به پیام‌رسان بله</h2><p class="sub" style="margin:0">با ذخیره این اطلاعات، تمام اعلان‌های همین ساختمان به گروه یا چت انتخاب‌شده ارسال می‌شود. توکن ربات به‌صورت محرمانه در سرور نگهداری می‌شود.</p><label class="f">توکن ربات بله<input id="bale-bot-token" dir="ltr" autocomplete="off" type="password" placeholder="${baleCfg?.configured ? 'توکن ثبت شده؛ برای تغییر، توکن جدید را وارد کنید' : 'توکن ربات را وارد کنید'}" autocorrect="off" autocapitalize="off" spellcheck="false"></label><label class="f">شناسه گروه / چت مقصد<input id="bale-chat-id" dir="ltr" value="${esc(baleCfg?.chat_id || '')}" placeholder="شناسه گروه یا چت مقصد"></label><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><button class="btn" type="submit">ذخیره اتصال بله</button><button class="btn lt" type="button" id="bale-discover">پیدا کردن خودکار گروه</button>${baleCfg?.configured ? '<button class="btn rd" type="button" id="bale-disconnect">قطع اتصال بله</button>' : ''}<span class="chip ${baleCfg?.configured ? 'ok' : 'pd'}">${baleCfg?.configured ? 'اتصال تنظیم شده' : 'هنوز متصل نشده'}</span></div><div id="bale-discovery-result" class="sub" style="margin:0"></div><p class="sub" style="margin:0">برای ویرایش، توکن یا شناسه مقصد را تغییر دهید و ذخیره کنید. خالی گذاشتن توکن، توکن قبلی را حفظ می‌کند. برای پیدا کردن خودکار گروه، اگر اتصال قبلی ندارید توکن ربات را وارد کنید؛ سپس گروهی را که ربات در آن پیام دریافت کرده انتخاب کنید.</p></form></div></div>`;

  // Recurring fixed obligations are separate from receipts/expenses and never alter the cash balance.
  const fixedCard = document.createElement('section');
  fixedCard.className = 'card';
  fixedCard.id = 'fixed-obligations-card';
  fixedCard.style.marginTop = '14px';
  const activeFixed = (fixedObligations || []).filter(x => !x.end_ym);
  const fixedUnitsHtml = rateGuardUnits.map(u => '<label style="display:inline-flex;align-items:center;gap:5px;margin:4px 10px 4px 0"><input type="checkbox" class="fo-unit" value="' + u.unit_no + '"> واحد ' + fa(u.unit_no) + '</label>').join('');
  const fixedPayersHtml = ['مالک ساکن','مالک','مستأجر'].map(o => '<label style="display:inline-flex;align-items:center;gap:5px;margin:4px 10px 4px 0"><input type="checkbox" class="fo-payer" value="' + esc(o) + '" checked> ' + esc(o) + '</label>').join('');
  fixedCard.innerHTML = '<h2 style="margin:0 0 6px">سایر هزینه‌های ثابت ماهانه</h2>' +
    '<p class="sub" style="margin:0 0 12px">این مبالغ فقط بدهی واحدها را ایجاد می‌کنند و تا زمان دریافت وجه، موجودی صندوق را تغییر نمی‌دهند. تغییر هزینه از ماه مؤثر جدید اعمال می‌شود و ماه‌های قبلی حفظ می‌شوند.</p>' +
    '<form id="fixed-obligation-form" class="grid g2" novalidate>' +
    '<input type="hidden" id="fo-id">' +
    '<label class="f">عنوان هزینه<input id="fo-title" maxlength="100" required placeholder="مثلاً اجاره پارکینگ مهمان"></label>' +
    '<label class="f">مبلغ کل (تومان)<input id="fo-amount" inputmode="numeric" required placeholder="مثلاً ۵۰۰۰۰۰"></label>' +
    '<label class="f">سال شروع<select id="fo-year">' + ModirPeriodUi.yearOptions(TODAY.y) + '</select></label>' +
    '<label class="f">ماه شروع<select id="fo-month">' + ModirPeriodUi.monthOptions(TODAY.m) + '</select></label>' +
    '<div style="grid-column:1/-1"><b style="font-size:13px">واحدهای مشمول</b><div style="margin-top:6px">' + fixedUnitsHtml + '</div></div>' +
    '<label class="f" style="grid-column:1/-1">روش محاسبه<select id="fo-method"><option value="equal">تقسیم مساوی مبلغ کل بین واحدها</option><option value="per_unit">مبلغ کامل از هر واحد انتخاب‌شده</option><option value="persons">تقسیم بر اساس تعداد نفرات</option><option value="area">تقسیم بر اساس متراژ</option></select></label>' +
    '<div style="grid-column:1/-1"><b style="font-size:13px">مسئول پرداخت در هر واحد</b><div style="margin-top:6px">' + fixedPayersHtml + '</div><small class="sub">اگر چند حساب در یک واحد فعال باشند، هزینه فقط به حساب اصلیِ واجد شرایط همان واحد تعلق می‌گیرد.</small></div>' +
    '<div id="fo-feedback" role="status" aria-live="polite" style="grid-column:1/-1;display:none;padding:10px;border-radius:8px;font-size:13px;white-space:pre-wrap"></div>' +
    '<div style="grid-column:1/-1;display:flex;gap:8px;flex-wrap:wrap"><button class="btn sf" type="submit">ذخیره هزینه ثابت</button><button class="btn lt" type="button" id="fo-cancel">پاک‌کردن فرم</button></div>' +
    '</form><div style="margin-top:16px"><b>هزینه‌های فعال</b><div id="fo-list" style="margin-top:8px">' +
    (activeFixed.map(x => '<div class="card" style="background:var(--bg);margin:7px 0;padding:10px"><div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap"><b>' + esc(x.title) + '</b><b>' + money(x.amount) + '</b></div><div class="sub">واحدها: ' + (x.unit_nos||[]).map(n=>'واحد '+fa(n)).join('، ') + ' · شروع: ' + fa(x.start_ym) + ' · روش: ' + ({equal:'مساوی',per_unit:'مبلغ کامل برای هر واحد',persons:'بر اساس نفرات',area:'بر اساس متراژ'}[x.allocation_method]||x.allocation_method) + '</div><div style="display:flex;gap:7px;margin-top:8px"><button type="button" class="btn lt sm" data-fo-edit="' + x.id + '">ویرایش</button><button type="button" class="btn rd sm" data-fo-delete="' + x.id + '">حذف از ماه بعد</button></div></div>').join('') || '<p class="sub">هزینه ثابت فعالی ثبت نشده است.</p>') +
    '</div></div>';
  $('#sf')?.insertAdjacentElement('beforebegin', fixedCard);
  attachNumericInput('#fo-amount');
  const clearFixedForm = () => {
    $('#fo-id').value = ''; $('#fo-title').value = ''; $('#fo-amount').value = '';
    $('#fo-year').value = TODAY.y; $('#fo-month').value = TODAY.m; $('#fo-method').value = 'equal';
    Array.from(fixedCard.querySelectorAll('.fo-unit')).forEach(x => x.checked = false);
    Array.from(fixedCard.querySelectorAll('.fo-payer')).forEach(x => x.checked = true);
    const submit = $('#fixed-obligation-form button[type="submit"]'); if (submit) submit.textContent = 'ذخیره هزینه ثابت';
  };
  $('#fo-cancel')?.addEventListener('click', clearFixedForm);
  $('#fixed-obligation-form')?.addEventListener('submit', async e => {
    e.preventDefault();
    const feedback=$('#fo-feedback');
    const report=(message,isError=true)=>{if(feedback){feedback.style.display='block';feedback.style.color=isError?'var(--danger)':'var(--success)';feedback.style.background=isError?'rgba(220,38,38,.08)':'rgba(22,163,74,.08)';feedback.textContent=message;}};
    const unitNos = Array.from(fixedCard.querySelectorAll('.fo-unit:checked')).map(x=>Number(x.value));
    const payers = Array.from(fixedCard.querySelectorAll('.fo-payer:checked')).map(x=>x.value);
    const title=$('#fo-title').value.trim(), amount = toNum($('#fo-amount').value);
    const startYm = Number($('#fo-year').value)*100+Number($('#fo-month').value);
    if(!title){report('عنوان هزینه را وارد کنید.');$('#fo-title').focus();return;}
    if(amount<=0){report('مبلغ باید بیشتر از صفر باشد.');$('#fo-amount').focus();return;}
    if(!unitNos.length){report('حداقل یک واحد را انتخاب کنید.');return;}
    if(!payers.length){report('حداقل یک مسئول پرداخت را انتخاب کنید.');return;}
    if ($('#fo-id').value && startYm <= TODAY.y*100+TODAY.m) { report('تغییر هزینه فقط از ماه آینده یا ماه‌های بعد قابل اعمال است.'); return; }
    const button = $('#fixed-obligation-form button[type="submit"]'); button.disabled = true; button.textContent='در حال ذخیره...'; report('در حال ارسال اطلاعات...',false);
    try {
      const result = await T('app_admin_save_fixed_obligation', {
        p_id: $('#fo-id').value ? Number($('#fo-id').value) : null,
        p_title: title, p_amount: amount, p_unit_nos: unitNos,
        p_allocation_method: $('#fo-method').value, p_payer_occupancies: payers, p_start_ym: startYm
      });
      if (result?.ok === false) throw new Error(result.error || 'ذخیره هزینه ثابت ناموفق بود');
      report('هزینه ثابت ذخیره شد. موجودی صندوق تغییری نکرد.',false);
      toast('هزینه ثابت ماهانه ذخیره شد؛ موجودی صندوق تغییر نکرد');
      go(S.view === 'charge' ? 'charge' : 'settings');
    } catch(err) { report('ذخیره انجام نشد: '+(err?.message||String(err))); showErr(err); }
    finally { button.disabled = false; button.textContent=$('#fo-id').value?'ذخیره نسخه جدید از ماه انتخاب‌شده':'ذخیره هزینه ثابت'; }
  });
  Array.from(fixedCard.querySelectorAll('[data-fo-edit]')).forEach(button => button.addEventListener('click', () => {
    const x = activeFixed.find(v=>Number(v.id)===Number(button.dataset.foEdit)); if (!x) return;
    $('#fo-id').value=x.id; $('#fo-title').value=x.title; $('#fo-amount').value=fmt(x.amount);
    const nextYm = ym => ym%100===12 ? (Math.floor(ym/100)+1)*100+1 : Math.floor(ym/100)*100+(ym%100)+1;
    const effectiveYm=Math.max(nextYm(Number(x.start_ym)),nextYm(TODAY.y*100+TODAY.m));
    $('#fo-year').value=Math.floor(effectiveYm/100);
    $('#fo-month').value=effectiveYm%100;
    $('#fo-method').value=x.allocation_method;
    Array.from(fixedCard.querySelectorAll('.fo-unit')).forEach(cb=>cb.checked=(x.unit_nos||[]).includes(Number(cb.value)));
    Array.from(fixedCard.querySelectorAll('.fo-payer')).forEach(cb=>cb.checked=(x.payer_occupancies||[]).includes(cb.value));
    const submit=$('#fixed-obligation-form button[type="submit"]'); if(submit)submit.textContent='ذخیره نسخه جدید از ماه انتخاب‌شده';
    fixedCard.scrollIntoView({behavior:'smooth',block:'start'});
  }));
  Array.from(fixedCard.querySelectorAll('[data-fo-delete]')).forEach(button => button.addEventListener('click', async () => {
    const x=activeFixed.find(v=>Number(v.id)===Number(button.dataset.foDelete)); if(!x)return;
    if(!await window.ModirModal.confirm('این هزینه از پایان ماه جاری متوقف شود؟ بدهی ماه‌های قبلی حفظ می‌شود.'))return;
    const currentYm=TODAY.y*100+TODAY.m, endYm=currentYm;
    try { await T('app_admin_delete_fixed_obligation',{p_id:Number(x.id),p_end_ym:endYm}); toast('هزینه از ماه بعد متوقف شد؛ بدهی‌های قبلی حفظ شدند'); go(S.view==='charge'?'charge':'settings'); }
    catch(err){showErr(err);}
  }));

  if (S.view === 'charge') {
    $('#sf')?.style.setProperty('display','none');
    $('#bale-settings-form')?.style.setProperty('display','none');
    $('#rf')?.style.setProperty('display','block');
  } else {
    $('#rf')?.style.setProperty('display','none');
    $('#sf')?.style.setProperty('display','grid');
    $('#bale-settings-form')?.style.setProperty('display','grid');
  }
  $('#rates-accordion')?.addEventListener('click', e => { if (e.target.closest('.accordion-header')) e.target.closest('.accordion-header')?.nextElementSibling?.classList.toggle('open'); });
  attachNumericInput('#r-c', '#r-r', '#s-o');
  $$('[data-er]').forEach(b => b.addEventListener('click', () => { if (rateGuardIssues.length) { toast('تا تعیین تکلیف تمام واحدها امکان ویرایش نرخ وجود ندارد'); return; } const [y, mo] = b.dataset.er.split('-').map(Number); const r = rates.find(x => x.year === y && x.month === mo); if (!r) return; $('#r-y').value = y; $('#r-m').value = mo; $('#r-c').value = fmt(r.charge); $('#r-r').value = fmt(r.repair); retainedParking = Number(r.parking) || 0; retainedPayerParking = Array.isArray(r.payer_parking) ? r.payer_parking : [...OCC]; retainedPayerWater = Array.isArray(r.payer_water) ? r.payer_water : [...OCC]; retainedPayerGas = Array.isArray(r.payer_gas) ? r.payer_gas : [...OCC]; $$('.r-pch').forEach(cb => cb.checked = (r.payer_charge || OCC).includes(cb.value)); $$('.r-prp').forEach(cb => cb.checked = (r.payer_repair || OCC).includes(cb.value)); $('#rf')?.scrollIntoView({ behavior: 'smooth' }); }));
  $$('[data-dr]').forEach(b => b.addEventListener('click', async () => { if (rateGuardIssues.length) { toast('تا تعیین تکلیف تمام واحدها امکان حذف نرخ وجود ندارد'); return; } if (!await window.ModirModal.confirm('حذف شود؟')) return; const [y, mo] = b.dataset.dr.split('-').map(Number); try { await T('app_admin_delete_rate', { p_year: y, p_month: mo }); go('charge'); } catch (e) { showErr(e); } }));
  $('#rf')?.addEventListener('submit', async e => { e.preventDefault(); if (rateGuardIssues.length) { toast('تا تعیین تکلیف تمام واحدها امکان ثبت نرخ وجود ندارد'); return; } const getChecked = cls => $$('.' + cls).filter(x => x.checked).map(x => x.value); try { const y = +$('#r-y').value; const m = +$('#r-m').value; const charge = toNum($('#r-c').value); const repair = toNum($('#r-r').value); await T('app_admin_save_rate', { p_year: y, p_month: m, p_charge: charge, p_repair: repair, p_parking: retainedParking, p_payer_charge: getChecked('r-pch'), p_payer_repair: getChecked('r-prp'), p_payer_parking: retainedPayerParking, p_payer_water: retainedPayerWater, p_payer_gas: retainedPayerGas }); const baleSent = await window.ModirBale?.send?.(`📊 نرخ‌های ماه ${MONTHS[m-1]} ${y} ثبت/ویرایش شد:\n\n🔹 شارژ: ${fmt(charge)} تومان\n🔹 پس‌انداز: ${fmt(repair)} تومان`); toast(baleSent ? 'نرخ با موفقیت ذخیره و اعلان به بله ارسال شد' : 'نرخ با موفقیت ذخیره شد؛ ارسال اعلان بله انجام نشد'); go('charge'); } catch (err) { showErr(err); } });
  $('#sf')?.addEventListener('submit', async e => { e.preventDefault(); const s = Number($('#s-s-y').value + String($('#s-s-m').value).padStart(2,'0')); try { await T('app_admin_save_settings', { p_building_name: $('#s-n').value, p_opening_balance: toNum($('#s-o').value), p_start_ym: s }); toast('ذخیره شد'); go('settings'); } catch (err) { showErr(err); } });
  $('#bale-settings-form')?.addEventListener('submit', async e => {
    e.preventDefault();
    const button = $('#bale-settings-form button[type="submit"]');
    if (button) { button.disabled = true; button.textContent = 'در حال ذخیره...'; }
    try {
      await T('app_admin_save_bale_config', {
        p_bot_token: $('#bale-bot-token').value.trim(),
        p_chat_id: $('#bale-chat-id').value.trim()
      });
      toast('تنظیمات اتصال بله ذخیره شد');
      go('settings');
    } catch (err) { showErr(err); }
    finally { if (button) { button.disabled = false; button.textContent = 'ذخیره اتصال بله'; } }
  });
  $('#bale-disconnect')?.addEventListener('click', async () => {
    if (!await window.ModirModal.confirm('اتصال بله برای این ساختمان قطع شود؟ توکن و شناسه ذخیره‌شده حذف می‌شوند و اعلان‌ها دیگر به بله ارسال نمی‌شوند.')) return;
    const b = $('#bale-disconnect'); if (b) { b.disabled = true; b.textContent = 'در حال قطع اتصال...'; }
    try { await T('app_admin_delete_bale_config'); toast('اتصال بله قطع شد'); go('settings'); }
    catch (err) { showErr(err); if (b) { b.disabled = false; b.textContent = 'قطع اتصال بله'; } }
  });
  $('#bale-discover')?.addEventListener('click', async () => {
    const b = $('#bale-discover'), out = $('#bale-discovery-result');
    const botToken = $('#bale-bot-token')?.value.trim() || '';
    if (b) { b.disabled = true; b.textContent = 'در حال جست‌وجوی گروه‌ها...'; }
    if (out) out.textContent = 'در حال بررسی پیام‌های دریافتی ربات...';
    try {
      const { data, error } = await sb.functions.invoke('send-bale', { body: { action: 'discover', app_token: S.token, building_id: Number(S.me?.building_id), bot_token: botToken } });
      if (error) throw error;
      if (!data?.success) throw new Error(data?.error || 'امکان دریافت گروه‌ها وجود ندارد');
      const chats = Array.isArray(data.chats) ? data.chats : [];
      if (!chats.length) { if (out) out.textContent = data.message || 'هنوز پیامی از گروه دریافت نشده است. در گروه یک پیام بفرستید و دوباره تلاش کنید.'; return; }
      if (out) out.innerHTML = '<label class="f">گروه‌های شناسایی‌شده<select id="bale-discovered-chat"><option value="">انتخاب گروه...</option>' + chats.map(x => '<option value="' + esc(String(x.id)) + '">' + esc(x.title || ('گروه ' + x.id)) + ' — ' + esc(String(x.id)) + '</option>').join('') + '</select></label><small>گروه موردنظر را انتخاب کنید؛ شناسه مقصد به‌صورت خودکار در فیلد بالا قرار می‌گیرد.</small>';
      $('#bale-discovered-chat')?.addEventListener('change', e => { if (e.target.value) $('#bale-chat-id').value = e.target.value; });
    } catch (err) { if (out) out.textContent = err?.message || 'جست‌وجوی گروه ناموفق بود'; }
    finally { if (b) { b.disabled = false; b.textContent = 'پیدا کردن خودکار گروه'; } }
  });
}

async function viewSettings(el) {
  const theme = localStorage.getItem('bm_theme') || 'default';
  const items = [
    { id: 'profile', title: 'پروفایل' },
    { id: 'sessions', title: 'مدیریت نشست‌ها' },
    S.me?.is_admin ? { id: 'activity', title: 'گزارش فعالیت‌ها' } : null,
    S.me?.is_admin ? { id: 'rates', title: 'نرخ‌ها و تنظیمات مالی' } : null,
    { id: 'theme', title: 'ظاهر و تم برنامه' }
  ].filter(Boolean);
  el.innerHTML = `<h1>تنظیمات</h1>
    <div id="settings-options" style="margin:12px 0;border-top:1px solid var(--line)">
      ${items.map(item => `<button type="button" data-settings-open="${item.id}" style="display:flex;align-items:center;justify-content:space-between;gap:12px;text-align:right;width:100%;min-height:48px;padding:11px 4px;background:transparent;border:0;border-bottom:1px solid var(--line);color:var(--text);cursor:pointer;font:inherit"><span>${item.title}</span><span aria-hidden="true" style="font-size:20px;color:var(--muted)">‹</span></button>`).join('')}
    </div><div id="settings-detail" hidden></div>`;
  const options = $('#settings-options', el);
  const detail = $('#settings-detail', el);
  options.querySelectorAll('[data-settings-open]').forEach(button => button.addEventListener('click', async () => {
    const key = button.dataset.settingsOpen;
    if (key === 'profile' || key === 'sessions' || key === 'activity') { go(key); return; }
    options.hidden = true;
    detail.hidden = false;
    detail.innerHTML = '<button type="button" class="btn lt sm" id="settings-back">بازگشت به تنظیمات</button><div id="settings-detail-content" style="margin-top:14px"><p class="sub">در حال بارگذاری...</p></div>';
    $('#settings-back', detail)?.addEventListener('click', () => { detail.hidden = true; options.hidden = false; });
    const content = $('#settings-detail-content', detail);
    if (key === 'rates') {
      await viewRates(content);
      const h = $('h1', content); if (h) h.textContent = 'نرخ‌ها و تنظیمات مالی';
    } else if (key === 'theme') {
      content.innerHTML = `<h2 style="margin:0 0 14px">ظاهر و تم برنامه</h2><section class="card" style="margin:0"><div class="theme-picker" style="display:flex;gap:14px;flex-wrap:wrap"><button type="button" class="theme-dot default ${theme==='default'?'active':''}" data-settings-theme="default" title="سرمه‌ای" aria-label="تم سرمه‌ای"></button><button type="button" class="theme-dot emerald ${theme==='emerald'?'active':''}" data-settings-theme="emerald" title="زمردی" aria-label="تم زمردی"></button><button type="button" class="theme-dot dark ${theme==='dark'?'active':''}" data-settings-theme="dark" title="تیره" aria-label="تم تیره"></button><button type="button" class="theme-dot ocean ${theme==='ocean'?'active':''}" data-settings-theme="ocean" title="اقیانوسی" aria-label="تم اقیانوسی"></button></div></section>`;
      content.querySelectorAll('[data-settings-theme]').forEach(b => b.addEventListener('click', () => {
        window.ModirTheme.setTheme(b.dataset.settingsTheme);
        content.querySelectorAll('[data-settings-theme]').forEach(x => x.classList.toggle('active', x === b));
      }));
    }
  }));
}

async function viewSessions(el) {
  const formatSessionTimestamp = value => {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '—';
    return new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
      timeZone: 'Asia/Tehran', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
    }).format(date);
  };
  const render = async () => {
    el.innerHTML = '<h1>مدیریت نشست‌ها</h1><p class="sub">در حال دریافت نشست‌های فعال...</p>';
    const sessions = await T('app_list_my_sessions');
    if (!Array.isArray(sessions)) throw new Error('پاسخ سرور برای نشست‌ها معتبر نیست');
    const others = sessions.filter(s => !s.is_current);
    const ambiguousSameLabel = sessions.some(s => !s.is_current && !s.same_device && sessions.some(c => c.is_current && c.device_label === s.device_label));
    el.innerHTML = `<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap"><div><h1>مدیریت نشست‌ها</h1><p class="sub">دستگاه‌هایی که با حساب شما وارد سامانه شده‌اند</p></div><button type="button" class="btn lt sm" id="sessions-refresh">به‌روزرسانی</button></div>
      <div class="card" style="margin:14px 0"><div style="font-weight:800">نشست‌های فعال: ${fa(sessions.length)} از ۲</div><p class="sub" style="margin:5px 0 0">برای امنیت حساب، می‌توانید نشست دستگاه‌های دیگر را جداگانه یا یکجا خارج کنید.</p></div>
      ${ambiguousSameLabel ? '<div class="card" style="margin:12px 0;border-color:var(--accent)"><b>احتمال نشست تکراری روی همین گوشی</b><p class="sub" style="margin:6px 0 0">مشخصات ظاهری این نشست با دستگاه فعلی یکسان است، اما شناسه فنی ذخیره‌شده متفاوت است. ممکن است برنامه و مرورگر یا دو فضای ذخیره‌سازی جداگانه باعث آن شده باشند؛ سامانه برای جلوگیری از خروج اشتباه، آن‌ها را خودکار یکی نمی‌کند.</p></div>' : ''}
      ${others.length ? '<div style="display:flex;justify-content:flex-start;margin:12px 0"><button type="button" class="btn rd sm" id="sessions-revoke-all">خروج از همه دستگاه‌های دیگر</button></div>' : ''}
      <div class="grid" style="gap:10px">${sessions.map(s => `<div class="card" style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap"><div style="min-width:0;flex:1"><div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap"><b>${esc(s.device_label || 'دستگاه ناشناس')}</b>${s.is_current ? '<span class="chip ok">این نشست فعلی</span>' : s.same_device ? '<span class="chip ex">همین دستگاه · نشست قبلی</span>' : ''}</div><div class="sub" style="margin:5px 0 0">شروع: ${esc(formatSessionTimestamp(s.created_at))}</div><div class="sub" style="margin:3px 0 0">انقضا: ${esc(formatSessionTimestamp(s.expires_at))}</div></div>${s.is_current ? '' : `<button type="button" class="btn rd sm" data-session-revoke="${esc(s.session_id)}">خروج از این نشست</button>`}</div>`).join('') || '<div class="card sub" style="text-align:center">نشست فعالی پیدا نشد.</div>'}</div>`;
    $('#sessions-refresh', el)?.addEventListener('click', () => render().catch(showErr));
    $('#sessions-revoke-all', el)?.addEventListener('click', async e => {
      if (!window.confirm('از همه دستگاه‌های دیگر خارج شوید؟ نشست فعلی شما فعال می‌ماند.')) return;
      e.currentTarget.disabled = true;
      try {
        const result = await T('app_revoke_my_session', { p_session_id: null });
        if (!result?.ok) throw new Error(result?.error || 'خروج از نشست‌ها انجام نشد');
        toast(`از ${fa(result.revoked_count || 0)} نشست خارج شدید`);
        await render();
      } catch (err) { showErr(err); e.currentTarget.disabled = false; }
    });
    Array.from(el.querySelectorAll('[data-session-revoke]')).forEach(button => button.addEventListener('click', async () => {
      if (!window.confirm('از این دستگاه خارج شوید؟')) return;
      button.disabled = true;
      try {
        const result = await T('app_revoke_my_session', { p_session_id: button.dataset.sessionRevoke });
        if (!result?.ok) throw new Error(result?.error || 'خروج از نشست انجام نشد');
        toast('نشست دستگاه انتخاب‌شده باطل شد');
        await render();
      } catch (err) { showErr(err); button.disabled = false; }
    }));
  };
  await render();
}

async function viewActivity(el) {
  const logs = await T('app_admin_get_activity_logs');
  const today = new Date().toDateString();
  const todayLogins = logs.filter(l => l.action === 'ورود' && new Date(l.created_at).toDateString() === today).length;
  el.innerHTML = `<h1>گزارش فعالیت‌ها</h1><p class="sub">آخرین رویدادهای ثبت شده</p><div class="grid g3" style="margin-bottom:20px"><div class="card" style="background:var(--accent);color:#fff"><small>ورودهای امروز</small><div style="font-size:28px;font-weight:900">${fa(todayLogins)} نفر</div></div><div class="card"><small>کل فعالیت‌ها</small><div style="font-size:28px;font-weight:900">${fa(logs.length)} مورد</div></div></div><div class="tbl-wrap"><table><thead><tr><th>کاربر</th><th>واحد</th><th>نوع فعالیت</th><th>جزئیات</th><th>زمان</th></tr></thead><tbody>${logs.map(l => `<tr><td><b>${esc(l.full_name || 'ناشناس')}</b></td><td>${l.unit_no ? 'واحد ' + fa(l.unit_no) : '—'}</td><td><span class="chip ${l.action.includes('ورود') ? 'ok' : 'ex'}">${esc(l.action)}</span></td><td>${esc(l.details || '—')}</td><td dir="ltr" style="text-align:right;font-size:12px">${new Date(l.created_at).toLocaleString('fa-IR')}</td></tr>`).join('') || '<tr><td colspan="5" style="text-align:center">موردی نیست</td></tr>'}</tbody></table></div>`;
}

async function viewProfile(el) {
  const a = S.me;
  el.innerHTML = `${ModirAccountUi.mustChangeBanner()}<h1>پروفایل</h1>
  <div class="card" style="margin:14px 0 18px;display:flex;align-items:center;gap:16px;flex-wrap:wrap">
    <div id="profile-avatar-preview" style="width:92px;height:92px;border-radius:50%;overflow:hidden;background:var(--bg);border:3px solid var(--line);display:grid;place-items:center;flex:none">${S.avatarData ? `<img src="${esc(S.avatarData)}" alt="عکس پروفایل" style="width:100%;height:100%;object-fit:cover">` : window.ModirIcons.ICONS.profile.replace('<svg','<svg width="46" height="46"')}</div>
    <div style="flex:1;min-width:180px"><b style="display:block;margin-bottom:8px">عکس پروفایل</b><input id="profile-avatar-input" type="file" accept="image/jpeg,image/png,image/webp" hidden><div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="btn sf sm" id="profile-avatar-change">انتخاب یا تغییر عکس</button><button type="button" class="btn rd sm" id="profile-avatar-remove" ${S.avatarData ? '' : 'disabled'}>حذف عکس</button></div><p class="sub" style="margin:8px 0 0">تصویر از گالری انتخاب می‌شود و به حساب کاربری شما متصل می‌ماند.</p></div>
  </div>
  <div class="card" style="margin:14px 0 18px;border-color:var(--accent)"><h2 style="margin:0 0 6px">🔔 اعلان‌های موبایلی</h2><p class="sub" style="margin:0 0 12px">با فعال‌کردن این گزینه، اعلان‌های مهم ساختمان حتی هنگام بسته‌بودن صفحه برنامه روی گوشی نمایش داده می‌شوند.</p><button type="button" class="btn sf" id="enable-push-btn">فعال‌سازی اعلان‌ها</button><p id="push-status" class="sub" style="margin:8px 0 0"></p></div><p class="sub">واحد ${fa(a.unit_no)} · ${esc(a.occupancy || '')}</p><form id="pf2" class="card grid g2" style="max-width:760px"><label class="f">نام<input id="p-n" value="${esc(a.full_name || '')}"></label><label class="f">شماره موبایل<input id="p-ph" dir="ltr" value="${esc(a.phone || '')}"></label><label class="f" style="grid-column:1/-1">ایمیل<input id="p-e" dir="ltr" type="email" value="${esc(a.email || '')}"></label><h2 style="grid-column:1/-1;margin:12px 0 0">نام کاربری و رمز</h2><label class="f">نام کاربری<input id="p-u" dir="ltr" value="${esc(a.username || '')}"></label><label class="f">رمز فعلی<input id="p-c" dir="ltr" type="password" autocomplete="current-password" autocorrect="off" autocapitalize="off" spellcheck="false" inputmode="numeric"></label><label class="f">رمز جدید<input id="p-np" dir="ltr" type="password" autocomplete="new-password" autocorrect="off" autocapitalize="off" spellcheck="false" inputmode="numeric"></label><label class="f">تکرار رمز<input id="p-np2" dir="ltr" type="password" autocomplete="new-password" autocorrect="off" autocapitalize="off" spellcheck="false" inputmode="numeric"></label><div style="grid-column:1/-1"><button class="btn sf">ذخیره</button></div></form>`;
  if (a.is_admin) {
    try {
      const info = await T('app_management_transfer_info');
      const outgoing = info?.outgoing;
      const panel = document.createElement('section');
      panel.id = 'manager-transfer-panel';
      panel.style.margin = '14px 0 18px';
      if (outgoing?.status === 'pending') {
        panel.innerHTML = `<div class="card" style="border-color:var(--accent)">
          <h2 style="margin:0 0 8px">🔁 تحویل مدیریت ساختمان</h2>
          <p class="sub">درخواست انتقال برای ${esc(outgoing.target_name)} · واحد ${fa(outgoing.target_unit)} ارسال شده است. تا زمان پذیرش، اختیارات شما حفظ می‌شود.</p>
          <button type="button" class="btn rd sm" id="profile-transfer-cancel">لغو درخواست انتقال</button>
        </div>`;
      } else {
        const statusText = outgoing ? ({accepted:'آخرین درخواست پذیرفته شد',rejected:'آخرین درخواست رد شد',cancelled:'آخرین درخواست لغو شد'}[outgoing.status] || '') : '';
        panel.innerHTML = `<div class="card" style="border-color:var(--accent)">
          <h2 style="margin:0 0 8px">🔁 تحویل مدیریت ساختمان</h2>
          ${statusText ? `<p class="sub">${statusText}</p>` : ''}
          <p class="sub">یکی از ساکنان فعال ساختمان را به‌عنوان مدیر بعدی انتخاب کنید. تا زمان پذیرش درخواست، مدیریت و تمام اختیارات شما باقی می‌ماند.</p>
          <form id="profile-transfer-create" class="grid" style="gap:10px">
            <label class="f">انتخاب جانشین
              <select id="profile-transfer-target" required>
                <option value="">انتخاب کنید</option>
                ${(info?.candidates || []).map(x => `<option value="${x.id}">${esc(x.name)} · واحد ${fa(x.unit_no)}</option>`).join('')}
              </select>
            </label>
            <button class="btn" type="submit">ارسال درخواست انتقال</button>
          </form>
        </div>`;
      }
      const profileForm = $('#pf2');
      profileForm?.parentNode?.insertBefore(panel, profileForm);
      $('#profile-transfer-create')?.addEventListener('submit', async e => {
        e.preventDefault();
        const target = $('#profile-transfer-target')?.value;
        if (!target) { toast('جانشین را انتخاب کنید', true); return; }
        const submit = $('#profile-transfer-create button[type="submit"]');
        if (submit) submit.disabled = true;
        try {
          await T('app_management_transfer_create', { p_target_account_id: target });
          toast('درخواست انتقال برای جانشین ارسال شد');
          viewProfile(el);
        } catch (err) { if (submit) submit.disabled = false; showErr(err); }
      });
      $('#profile-transfer-cancel')?.addEventListener('click', async () => {
        if (!await window.ModirModal.confirm('درخواست انتقال مدیریت لغو شود؟')) return;
        try {
          await T('app_management_transfer_cancel');
          toast('درخواست انتقال لغو شد');
          viewProfile(el);
        } catch (err) { showErr(err); }
      });
    } catch (err) {
      const panel = document.createElement('div');
      panel.className = 'card';
      panel.style.margin = '14px 0';
      panel.textContent = 'بخش تحویل مدیریت فعلاً بارگذاری نشد: ' + (err.message || 'خطای نامشخص');
      $('#pf2')?.parentNode?.insertBefore(panel, $('#pf2'));
    }
  } else {
    try {
      const info = await T('app_management_transfer_info');
      if (info?.incoming) {
        const panel = document.createElement('section');
        panel.style.margin = '14px 0 18px';
        panel.innerHTML = `<div class="card" style="border-color:var(--accent)">
          <h2 style="margin:0 0 8px">🔔 درخواست پذیرش مدیریت ساختمان</h2>
          <p class="sub">${esc(info.incoming.manager_name)} · مدیر فعلی، شما را برای انتقال مدیریت انتخاب کرده است. با پذیرش، نقش شما به مدیر ساختمان تغییر می‌کند و مدیر فعلی به ساکن تبدیل می‌شود.</p>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button type="button" class="btn" data-profile-transfer-respond="accept" data-transfer-id="${info.incoming.id}">پذیرش انتقال</button>
            <button type="button" class="btn rd" data-profile-transfer-respond="reject" data-transfer-id="${info.incoming.id}">رد درخواست</button>
          </div>
        </div>`;
        $('#pf2')?.parentNode?.insertBefore(panel, $('#pf2'));
        $$('[data-profile-transfer-respond]', panel).forEach(btn => btn.addEventListener('click', async () => {
          const accept = btn.dataset.profileTransferRespond === 'accept';
          if (!await window.ModirModal.confirm(accept ? 'با پذیرش، مدیریت ساختمان به حساب شما منتقل و مدیر فعلی به نقش ساکن برمی‌گردد. ادامه می‌دهید؟' : 'درخواست انتقال مدیریت رد شود؟')) return;
          $$('[data-profile-transfer-respond]', panel).forEach(x => x.disabled = true);
          try {
            await T('app_management_transfer_respond', { p_request_id: Number(btn.dataset.transferId), p_accept: accept });
            if (accept) {
              S.me = await T('app_me');
              sessionStorage.setItem('bm_me', JSON.stringify(S.me));
              toast('مدیریت ساختمان با موفقیت به شما منتقل شد');
              renderShell();
            } else {
              toast('درخواست انتقال رد شد');
              viewProfile(el);
            }
          } catch (err) {
            $$('[data-profile-transfer-respond]', panel).forEach(x => x.disabled = false);
            showErr(err);
          }
        }));
      }
    } catch (err) { console.warn('Transfer info unavailable in profile:', err); }
  }
  $('#profile-avatar-change')?.addEventListener('click', () => $('#profile-avatar-input')?.click());
  $('#profile-avatar-input')?.addEventListener('change', async e => {
    const file = e.target.files?.[0]; if (!file) return;
    if (!/^image\/(jpeg|png|webp)$/i.test(file.type)) { toast('فقط تصویر JPG، PNG یا WEBP قابل قبول است', true); e.target.value = ''; return; }
    const button = $('#profile-avatar-change'); if (button) { button.disabled = true; button.textContent = 'در حال آماده‌سازی...'; }
    try {
      const image = await new Promise((resolve, reject) => {
        const url = URL.createObjectURL(file); const img = new Image();
        img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
        img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('خواندن تصویر ناموفق بود')); };
        img.src = url;
      });
      const size = 256, canvas = document.createElement('canvas'); canvas.width = size; canvas.height = size;
      const ctx = canvas.getContext('2d'); const crop = Math.min(image.width, image.height);
      ctx.drawImage(image, (image.width-crop)/2, (image.height-crop)/2, crop, crop, 0, 0, size, size);
      const dataUrl = canvas.toDataURL('image/jpeg', .78);
      if (dataUrl.length > 400000) throw new Error('حجم تصویر پس از فشرده‌سازی هنوز زیاد است');
      await T('app_profile_avatar_set', { p_image_data: dataUrl });
      S.avatarData = dataUrl;
      const preview = $('#profile-avatar-preview'); if (preview) preview.innerHTML = `<img src="${esc(dataUrl)}" alt="عکس پروفایل" style="width:100%;height:100%;object-fit:cover">`;
      const topAvatar = $('#who-btn'); if (topAvatar) topAvatar.innerHTML = `<img src="${esc(dataUrl)}" alt="عکس پروفایل" style="width:100%;height:100%;object-fit:cover;border-radius:50%">`;
      const remove = $('#profile-avatar-remove'); if (remove) remove.disabled = false;
      toast('عکس پروفایل ذخیره شد');
    } catch (err) { showErr(err); }
    finally { if (button) { button.disabled = false; button.textContent = 'انتخاب یا تغییر عکس'; } e.target.value = ''; }
  });
  $('#profile-avatar-remove')?.addEventListener('click', async () => {
    if (!S.avatarData || !await window.ModirModal.confirm('عکس پروفایل حذف شود؟')) return;
    const button = $('#profile-avatar-remove'); if (button) button.disabled = true;
    try {
      await T('app_profile_avatar_set', { p_image_data: null }); S.avatarData = null;
      const preview = $('#profile-avatar-preview'); if (preview) preview.innerHTML = window.ModirIcons.ICONS.profile.replace('<svg','<svg width="46" height="46"');
      const topAvatar = $('#who-btn'); if (topAvatar) topAvatar.innerHTML = window.ModirIcons.ICONS.profile.replace('<svg','<svg width="26" height="26"');
      toast('عکس پروفایل حذف شد');
    } catch (err) { showErr(err); if (button) button.disabled = false; }
  });
  $('#enable-push-btn')?.addEventListener('click', async e => {
    const btn = e.currentTarget; const status = $('#push-status');
    btn.disabled = true; btn.textContent = 'در حال فعال‌سازی...';
    try { await window.ModirPush.enable(); btn.textContent = 'اعلان‌ها فعال هستند'; if (status) status.textContent = 'اعلان‌های این ساختمان روی این دستگاه فعال شد.'; toast('اعلان‌های موبایلی فعال شد'); }
    catch (err) { btn.textContent = 'تلاش دوباره برای فعال‌سازی'; if (status) status.textContent = err.message || 'فعال‌سازی اعلان‌ها ناموفق بود'; showErr(err); }
    finally { btn.disabled = false; }
  });
  $('#go-profile')?.addEventListener('click', e => e.preventDefault());
  $('#pf2').addEventListener('submit', async e => {
    e.preventDefault();
    if ($('#p-np').value !== $('#p-np2').value) { toast('تکرار رمز یکسان نیست', true); return; }
    const passwordChanged = !!$('#p-np').value;
    let hadPushSubscription = false;
    if (passwordChanged && 'Notification' in window && Notification.permission === 'granted' && 'serviceWorker' in navigator) {
      try {
        const registration = await window.ModirPush.getServiceWorker();
        hadPushSubscription = !!(await registration.pushManager.getSubscription());
      } catch (_) {}
    }
    try {
      const updated = await T('app_update_profile', {
        p_full_name: $('#p-n').value,
        p_phone: $('#p-ph').value,
        p_email: $('#p-e').value,
        p_username: $('#p-u').value,
        p_current_password: $('#p-c').value || null,
        p_new_password: $('#p-np').value || null
      });
      if (updated?.ok === false) throw new Error(updated.error || 'ذخیره مشخصات انجام نشد');
      S.me = updated;
      sessionStorage.setItem('bm_me', JSON.stringify(S.me));
      let pushWarning = '';
      if (passwordChanged && hadPushSubscription) {
        try {
          await window.ModirPush.enable();
        } catch (pushErr) {
          const message = String(pushErr?.message || '');
          pushWarning = message.includes('این اشتراک اعلان قبلاً به حساب دیگری متصل شده است')
            ? 'اعلان‌های این گوشی برای حساب دیگری فعال است.'
            : 'فعال‌سازی دوباره اعلان‌ها انجام نشد؛ صفحه را تازه‌سازی کنید.';
        }
      }
      toast(pushWarning ? `ذخیره شد؛ ${pushWarning}` : 'ذخیره شد', !!pushWarning);
      renderShell();
    } catch (err) { showErr(err); }
  });
}

window.addEventListener('online', () => toast('اتصال اینترنت برقرار شد'));
window.addEventListener('offline', () => toast('اتصال اینترنت قطع شد', true));

  // Public management API: views and shared Jalali date utilities.
  window.ModirManagement = Object.freeze({
    viewUnits,
    viewRates,
    viewSettings,
    viewSessions,
    viewActivity,
    viewProfile,
    normalizeJalaliDigits,
    jalaliToGregorianDate,
    gregorianToJalaliDate,
    jalaliMonthDays
  });
})(window);
