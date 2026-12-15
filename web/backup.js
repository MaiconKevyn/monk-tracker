'use strict';

// The native file readers enforce this limit in bytes. A local recovery
// snapshot is not a file import and must remain available at any size.
const backupLimit = 16 * 1024 * 1024;
const largeBackup = 512 * 1024;

function fileSize(bytes) {
  if (bytes < 1024) return number(bytes) + ' bytes';
  const unit = bytes < 1024 * 1024 ? 1024 : 1024 * 1024;
  return number(Math.ceil(bytes / unit * 10) / 10) + (unit === 1024 ? ' KiB' : ' MiB');
}

function backupError(title, message, exporting = false) {
  modal(title, 'backup-error', '<p role="alert">' + esc(message) + '</p>' +
    (exporting ? btn('exportDiary','Tentar novamente','primary') :
      btn('importDiary','Escolher outro arquivo','primary')));
  $('#backup-error .primary').focus();
}

function fileTooLarge() {
  backupError('Arquivo acima de 16 MiB',
    'Seu diário não mudou. Guarde este arquivo e escolha uma cópia menor de até 16 MiB.');
}

// Leave a frame for feedback before validating or merging a large file.
const backupFrame = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));

async function readBackup(raw) {
  if (raw?.tooLarge) return fileTooLarge();
  if (typeof raw !== 'string') return;
  const slow = raw.length >= largeBackup;
  if (slow) {
    modal('Conferindo cópia', 'backup-review', '<p role="status">Verificando os registros do arquivo…</p>');
    const panel = $('#backup-review');
    await backupFrame();
    if (!dialog.open || !panel.isConnected) return;
  }
  try {
    const restored = merge(JSON.parse(raw));
    const count = Object.keys(restored).length;
    if (!count) throw Error();
    pendingRestore = {restored, slow};
    modal('Restaurar histórico', 'restore-diary',
      '<div class="backup-details"><strong>' + number(count) + (count === 1 ? ' registro' : ' registros') +
      '</strong><span>' + fileSize(new Blob([raw]).size) + '</span></div>' +
      '<p>O Monk reúne os históricos e mantém a versão mais recente de cada registro.</p>' +
      '<button class="primary" aria-live="polite">Restaurar histórico</button>');
    if (slow) $('#dialog [data-act="close"]').focus();
  } catch {
    backupError('Cópia inválida ou vazia',
      'Escolha um arquivo JSON exportado pelo Monk que contenha registros. Seu diário não mudou.');
  }
}

window.monkBackupResult = (kind, value) => {
  if (kind === 'import') return readBackup(value ?? AndroidRetiro.takeSelectedDiary());
  if (kind === 'tooLarge') return fileTooLarge();
  if (kind === 'saved') return toast('Cópia do histórico exportada.');
  if (kind === 'exportError') {
    backupError('Não foi possível exportar', 'Confira o espaço disponível e escolha uma pasta onde possa salvar a cópia.', true);
  } else {
    backupError('Não foi possível abrir', 'Confira se o arquivo está disponível neste aparelho. Seu diário não mudou.');
  }
};

async function backupAction(exporting, confirmed = false) {
  if ($('#backup-error') && dialog.open) dialog.close();
  try {
    const text = exporting ? (recoveryState ? recoveryState.raw : JSON.stringify(data)) : null;
    if (exporting && !confirmed && typeof text === 'string' && text.length > backupLimit / 3) {
      const size = new Blob([text]).size;
      if (size > backupLimit) {
        modal('Cópia acima de 16 MiB', 'backup-archive',
          '<p>O arquivo de ' + fileSize(size) + ' ultrapassa o limite de restauração. Guarde o diário original neste aparelho.</p>' +
          btn('exportArchive','Guardar mesmo assim','primary'));
        return;
      }
    }
    if (isMac) {
      if (!exporting) return await readBackup(await MacRetiro.importDiary());
      if (await MacRetiro.exportDiary(text, !!recoveryState)) window.monkBackupResult('saved');
    } else if (isAndroid) {
      if (exporting) AndroidRetiro.exportDiary(text ?? JSON.stringify(data));
      else AndroidRetiro.importDiary();
    }
  } catch {
    window.monkBackupResult(exporting ? 'exportError' : 'error');
  }
}

async function restoreDiary(form) {
  const backup = pendingRestore;
  const button = form.querySelector('button.primary');
  if (!backup || button.disabled) return;
  button.disabled = true;
  form.querySelector('.save-error')?.remove();
  if (backup.slow || recoveryState) {
    button.textContent = 'Restaurando…';
    form.setAttribute('aria-busy','true');
    await backupFrame();
    if (!dialog.open || !form.isConnected || pendingRestore !== backup) return;
  }
  try {
    // Use live data, including edits received while the preview was open.
    if (recoveryState) {
      let restored = merge(data, backup.restored);
      if (recoveryState.raw != null) localStorage.setItem('monk.original.' + Date.now(), recoveryState.raw);
      if (recoveryState.widget && !AndroidRetiro.isolateWidgetData()) throw Error('Falha ao preservar a fila.');
      if (isMac) restored = merge(await MacRetiro.restoreDiary(restored));
      if (recoveryState.snapshot && !AndroidRetiro.isolateDiarySnapshot()) throw Error('Falha ao preservar a cópia.');
      diaryStorage.persist(restored);
      data = restored;
      recoveryState = null;
      importWidgetTaps(true);
      if (isMac) updateWidgets();
      void initCloud().catch(()=>cloudStatus('Confira o código de recuperação.'));
    } else {
      store(merge(data, backup.restored));
    }
  } catch (error) {
    button.disabled = false;
    form.removeAttribute('aria-busy');
    button.textContent = 'Tentar novamente';
    if (error.name === 'QuotaExceededError' || error.cause?.name === 'QuotaExceededError') {
      showSaveError('O histórico não cabe neste aparelho. Guarde a cópia e tente restaurá-la em outro dispositivo.');
    } else {
      showSaveError('Não foi possível restaurar. Preserve o arquivo e confira o espaço livre antes de tentar novamente.');
    }
    return;
  }
  pendingRestore = null;
  dialog.close();
  render();
  void sync();
  queueCloud();
  toast('Histórico restaurado.');
}
