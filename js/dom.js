// Ayudas de DOM comunes a todos los módulos.
export const $ = id => document.getElementById(id);
// Escapa texto de usuario antes de pintarlo en HTML (constitución, regla 16).
export const esc = s => String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
