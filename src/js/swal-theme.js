// ============================================================================
// SWEETALERT2 GLOBAL THEME HELPER — E-KINERJA HARIAN
// ============================================================================

async function confirmDialog(options) {
  const opts = options || {};
  const title = opts.title || 'Konfirmasi';
  const text = opts.text || '';
  const confirmText = opts.confirmText || 'Ya, Lanjutkan';
  const cancelText = opts.cancelText || 'Batal';
  const isDanger = Boolean(opts.danger);

  if (typeof Swal === 'undefined') {
    return window.confirm(title + (text ? '\n' + text : ''));
  }

  const res = await Swal.fire({
    title: title,
    text: text,
    icon: isDanger ? 'warning' : 'question',
    iconColor: isDanger ? '#dc2626' : '#195242',
    showCancelButton: true,
    confirmButtonText: confirmText,
    cancelButtonText: cancelText,
    confirmButtonColor: isDanger ? '#dc2626' : '#195242',
    reverseButtons: true,
    focusCancel: isDanger,
    customClass: {
      popup: 'ekh-swal-popup',
      title: 'ekh-swal-title',
      htmlContainer: 'ekh-swal-html',
      confirmButton: 'ekh-swal-confirm',
      cancelButton: 'ekh-swal-cancel',
    },
  });

  return Boolean(res && res.isConfirmed);
}
