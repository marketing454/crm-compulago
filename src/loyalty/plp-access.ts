export const plpSections: readonly string[] = ['aprobaciones', 'catalogo', 'noticias'];

export function isPlpHibernating() {
  return (process.env.CRM_LOYALTY_HIBERNATION ?? process.env.PLP_HIBERNATION) !== 'false';
}

export function isPlpOperation(key: string, form: Record<string, unknown>) {
  const action = typeof form.action === 'string' ? form.action.trim() : '';
  return plpSections.includes(key) || (key === 'clientes' &&
    (action === 'ajuste' || Object.keys(form).some((name) => name.startsWith('beneficio_'))));
}
