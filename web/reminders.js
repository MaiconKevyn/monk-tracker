'use strict';

// Times belong to this device. They never travel with the diary or its backups.
(function (root) {
  const model = root.Retiro || require('./model.js');
  const validTime = time => typeof time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(time);
  function timeFor(id) {
    const value = localStorage.getItem('monk.reminder.' + id);
    return validTime(value) ? value : '';
  }
  const hint = 'Ative em apenas um aparelho para evitar avisos repetidos.';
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
    return `<fieldset class="reminder"><label><input type="checkbox" name="notify" aria-describedby="reminder-status" ${time ? 'checked' : ''}>Lembrar neste ${device}</label>
      <label ${time ? '' : 'hidden'}>Horário local<input type="time" name="reminder" required value="${time || '09:00'}" ${time ? '' : 'disabled'}></label>
      <small id="reminder-status" role="status">${hint}</small><output data-habit="${id}"></output></fieldset>`;
  }
  // Android replies via the bridge. Only one system prompt may be in flight.
  let answerAndroid, pending;
  function permission(granted) {
    answerAndroid?.(granted);
    answerAndroid = null;
  }
  async function requestPermission() {
    if (!root.AndroidRetiro?.requestReminders) return await root.MacRetiro?.requestReminders?.() || false;
    return new Promise(resolve => {
      answerAndroid = resolve;
      root.AndroidRetiro.requestReminders();
    });
  }
  async function toggle(input) {
    const form = input.form;
    const field = form.elements.reminder;
    const status = form.querySelector('.reminder small');
    field.disabled = true;
    field.closest('label').hidden = true;
    status.textContent = input.checked ? 'Aguardando permissão para enviar avisos…' : hint;
    if (!input.checked) return;
    pending ??= requestPermission().catch(() => false).finally(() => { pending = null; });
    const granted = await pending;
    // The user can dismiss the editor or switch habits while the prompt is open.
    if (!form.isConnected || input.form !== form || !input.checked) return;
    field.disabled = !granted;
    field.closest('label').hidden = !granted;
    input.checked = granted;
    status.textContent = granted ? 'Escolha a hora e salve para ativar.' :
      'Avisos desativados. Para usar, permita as notificações do Monk nos ajustes do sistema.';
  }
  function save(form,id,commitDiary) {
    const field = form.elements.reminder;
    const key = 'monk.reminder.' + id;
    const previous = localStorage.getItem(key);
    const next = form.elements.notify.checked && !field.disabled && validTime(field.value) ? field.value : null;
    if (previous === next) return commitDiary();
    const put = value => value === null ? localStorage.removeItem(key) : localStorage.setItem(key,value);
    put(next);
    try { return commitDiary(); }
    catch (error) {
      // Revert this device's preference if the corresponding diary write failed.
      put(previous);
      throw error;
    }
  }
  // macOS retains one-shot calendar requests while the application is closed.
  // Rebuild a rolling queue in time order. Never schedule a second time today.
  function calendar(map,now,lookup = timeFor,limit = 60) {
    const date = model.day(now);
    const jobs = [];
    const reminders = model.routine(map,date)
      .map(active => ({active,at:lookup(active.id)})).filter(item => validTime(item.at));
    if (!reminders.length) return jobs;
    const time = now.toTimeString().slice(0,5);
    for (let i = 0; i < 366 && jobs.length < limit; i++) {
      const day = model.offset(date,i);
      const daily = [];
      for (const {active,at} of reminders) {
        const id = active.id;
        const h = model.definition(map,id,day);
        if (!h || h.archived || model.paused(h,day) || (i === 0 && at <= time)) continue;
        if (h.weekdays && !h.weekdays.includes(new Date(day + 'T12:00:00').getDay())) continue;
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
