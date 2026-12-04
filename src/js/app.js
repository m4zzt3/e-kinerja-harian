// ============================================================================
// APP BOOTSTRAP — GABUNGKAN SELURUH MODUL ALPINE DENGAN PROPERTY DESCRIPTORS
// (File ini selalu dimuat paling akhir oleh build.js)
// ============================================================================

function mergeDescriptors(target) {
  for (let i = 1; i < arguments.length; i++) {
    const src = arguments[i];
    if (src) {
      Object.defineProperties(target, Object.getOwnPropertyDescriptors(src));
    }
  }
  return target;
}

function appData() {
  return mergeDescriptors(
    createInitialState(),
    coreMethods,
    routerMethods,
    ekinerjaGetters,
    authActions,
    activityActions,
    profilePdfActions,
    usersAndPickerActions
  );
}
