'use strict';

// Times belong to this device. They never travel with the diary or its backups.
(function (root) {
  const model = root.Retiro || require('./model.js');
  const validTime = time => typeof time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(time);
  function timeFor(id) {
    const value = localStorage.getItem('monk.reminder.' + id);
    return validTime(value) ? value : '';
  }
  function fields(id) {
    const time = timeFor(id);
    const device = root.AndroidRetiro ? 'celular' : 'Mac';
    if (time) {
      const native = root.AndroidRetiro || root.MacRetiro;
      Promise.resolve(native?.reminderMetrics?.(id)).then(result => {
        const output = document.querySelector('.reminder output');
        if (output?.dataset.habit !== id || !result) return;
        const [done,later] = result.split(',').map(Number);
        if (done || later) output.textContent = 'Neste aparelho · ' + done + ' conclusões pelo aviso · ' + later + ' adiamentos';
      }).catch(() => {});
    }
    return `<fieldset class="reminder"><label><input type="checkbox" name="notify" ${time ? 'checked' : ''}>Lembrar neste ${device}</label>
      <label ${time ? '' : 'hidden'}>Horário local<input type="time" name="reminder" required value="${time || '09:00'}" ${time ? '' : 'disabled'}></label>
      <small role="status">Opcional. Ative em apenas um aparelho para receber um aviso por dia.</small><output data-habit="${id}"></output></fieldset>`;
  }
  function permission(granted) {
    const form = document.querySelector('#habit-form');
    if (!form?.elements.notify.checked) return;
    const field = form.elements.reminder;
    field.disabled = !granted;
    field.closest('label').hidden = !granted;
    form.elements.notify.checked = granted;
    form.querySelector('.reminder small').textContent = granted ? 'Escolha a hora e salve para ativar.' :
      'Avisos desativados. Para usar, permita as notificações do Monk nos ajustes do sistema.';
  }
  async function toggle(input) {
    const field = input.form.elements.reminder;
    field.disabled = true;
    field.closest('label').hidden = true;
    if (!input.checked) return;
    try {
      if (root.AndroidRetiro?.requestReminders) root.AndroidRetiro.requestReminders();
      else permission(await root.MacRetiro?.requestReminders?.() || false);
    } catch { permission(false); }
  }
  function save(form,id) {
    const field = form.elements.reminder;
    if (form.elements.notify.checked && !field.disabled && validTime(field.value))
      localStorage.setItem('monk.reminder.' + id,field.value);
    else localStorage.removeItem('monk.reminder.' + id);
  }
  // macOS retains one-shot calendar requests while the application is closed.
  // Rebuild a rolling queue in time order. Never schedule a second time today.
  function calendar(map,now,lookup = timeFor,limit = 60) {
    const date = model.day(now);
    const jobs = [];
    const ids = model.routine(map,date).map(h => h.id).filter(id => validTime(lookup(id)));
    if (!ids.length) return jobs;
    const time = now.toTimeString().slice(0,5);
    for (let i = 0; i < 366 && jobs.length < limit; i++) {
      const day = model.offset(date,i);
      const daily = [];
      for (const id of ids) {
        const at = lookup(id);
        const h = model.definition(map,id,day);
        if (!h || h.archived || model.paused(h,day) || (i === 0 && at <= time)) continue;
        if (h.weekdays && !h.weekdays.includes(new Date(day + 'T12:00:00').getDay())) continue;
        const active = model.routine(map,date).find(a => a.id === id);
        if (i === 0 && active.total >= h.goal) continue;
        if (h.weeklyGoal && active.weeklyDone >= h.weeklyGoal &&
            day <= model.historyPeriod(date,'week',model.spaceProfile(map).weekStart).end) continue;
        daily.push({day,at,id,name:h.name});
      }
      jobs.push(...daily.sort((a,b) => a.at.localeCompare(b.at)));
    }
    return jobs.slice(0,limit);
  }
  function complete(map,device,id,date,session) {
    const h = model.habits(map,date).find(item => item.id === id);
    if (!h || h.total >= h.goal || map['voice/' + session + '/' + date]) return map;
    return model.change(map,device,'voice/' + session + '/' + date,
      {id,unit:h.unit,amount:h.goal,cancelled:false,floor:true});
  }
  const api = {fields,timeFor,permission,toggle,save,calendar,complete};
  if (typeof module !== 'undefined') module.exports = api;
  else root.MonkReminders = api;
})(globalThis);
